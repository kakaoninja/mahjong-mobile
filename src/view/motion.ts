/** How far a movement is, 0 to 1, after a share of its time, 0 to 1. */
export type Ease = (time: number) => number;

/** The point of a Bezier curve from 0 to 1 at parameter s, for one axis. */
const bezierAt = (s: number, p1: number, p2: number) => ((1 + 3 * (p1 - p2)) * s + 3 * p2 - 6 * p1) * s * s + 3 * p1 * s;

/** The same curve as cubic-bezier() in CSS. */
export function bezier(x1: number, y1: number, x2: number, y2: number): Ease {
  return (time) => {
    if (time <= 0) return 0;
    if (time >= 1) return 1;
    let [low, high] = [0, 1];
    for (let i = 0; i < 24; i++) {
      const s = (low + high) / 2;
      if (bezierAt(s, x1, x2) < time) low = s;
      else high = s;
    }
    return bezierAt((low + high) / 2, y1, y2);
  };
}

/** When an ease that never goes back has come this far: a share of its time. */
export function timeOf(ease: Ease, far: number): number {
  let [low, high] = [0, 1];
  for (let i = 0; i < 24; i++) {
    const t = (low + high) / 2;
    if (ease(t) < far) low = t;
    else high = t;
  }
  return (low + high) / 2;
}

/** An ease over `ms` that slows down, but never below `slowest` (share of the way per ms): from there on it keeps that speed, so it arrives earlier. */
export function neverSlower(ease: Ease, ms: number, slowest: number): { ms: number; ease: Ease } {
  let from = 0;
  while (from < ms && ease((from + 1) / ms) - ease(from / ms) > slowest) from++;
  const far = ease(from / ms);
  const total = from + (1 - far) / slowest;
  return { ms: total, ease: (time) => (time * total < from ? ease((time * total) / ms) : Math.min(1, far + (time * total - from) * slowest)) };
}

/** All that can move of a stone. Each value has a course of its own, so that a new movement of one leaves the others alone. */
export interface Values {
  /** Screen position of its face where it lies or is on its way to, in px. */
  left: number;
  top: number;
  /** Height of its base there, in layers. */
  layer: number;
  /** Radians. */
  turn: number;
  opacity: number;
  /** See Pose in stage.ts. */
  bias: number;
  /** What a drag, a flight or a fall adds to the screen position and to the height. The place below may change meanwhile, for example with the size of the screen. */
  dx: number;
  dy: number;
  up: number;
}
export type Name = keyof Values;

const REST: Values = { left: 0, top: 0, layer: 0, turn: 0, opacity: 1, bias: 0, dx: 0, dy: 0, up: 0 };
const NAMES = Object.keys(REST) as Name[];

/** At `ms` after the start the value is `to`. `ease` leads there from the key before; without one, evenly. */
export type Key = readonly [ms: number, to: number, ease?: Ease];
export type Keys = Partial<Record<Name, readonly Key[]>>;

interface Course {
  readonly from: number;
  readonly keys: readonly Key[];
  /** Null until the next frame: that shows the first picture, so a long wait before it skips nothing. */
  start: number | null;
}

function valueAt({ from, keys }: Course, ms: number): number {
  let [since, value] = [0, from];
  for (const [until, to, ease] of keys) {
    if (ms < until) {
      const time = Math.max(0, ms - since) / (until - since);
      return value + (to - value) * (ease ? ease(time) : time);
    }
    [since, value] = [until, to];
  }
  return value;
}
const lengthOf = (c: Course) => c.keys.at(-1)?.[0] ?? 0;

/** The movements of the stones. They know nothing of the screen: `tick` tells them the time of a frame, and between two frames it stands still. */
export function createMotions() {
  const stones = new Map<number, Record<Name, Course>>();
  /** Stones that moved since the last tick, or still do. */
  const active = new Set<number>();
  const waiting: Course[] = [];
  let now = 0;

  const msOf = (c: Course) => (c.start === null ? 0 : now - c.start);
  const moves = (c: Course) => lengthOf(c) > msOf(c);

  function coursesOf(stone: number): Record<Name, Course> {
    let courses = stones.get(stone);
    if (!courses) {
      courses = {} as Record<Name, Course>;
      for (const name of NAMES) courses[name] = { from: REST[name], keys: [], start: 0 };
      stones.set(stone, courses);
    }
    return courses;
  }

  /** The values as last drawn. */
  function values(stone: number): Values {
    const courses = coursesOf(stone);
    const v = { ...REST };
    for (const name of NAMES) v[name] = valueAt(courses[name], msOf(courses[name]));
    return v;
  }

  return {
    values,
    /** Puts a stone somewhere at once. */
    rest(stone: number, to: Partial<Values>) {
      const courses = coursesOf(stone);
      for (const name of NAMES) if (to[name] !== undefined) courses[name] = { from: to[name], keys: [], start: 0 };
      active.add(stone);
    },
    /** Moves the values named in `keys`, from where they are now. */
    start(stone: number, keys: Keys) {
      const courses = coursesOf(stone);
      for (const name of NAMES) {
        const own = keys[name];
        if (!own) continue;
        const course = { from: valueAt(courses[name], msOf(courses[name])), keys: own, start: null };
        courses[name] = course;
        waiting.push(course);
      }
      active.add(stone);
    },
    /** Where a value ends when all is over. */
    goal(stone: number, name: Name): number {
      const c = coursesOf(stone)[name];
      return c.keys.at(-1)?.[1] ?? c.from;
    },
    /** A new frame at this time, in ms. Returns the stones to draw. */
    tick(time: number): number[] {
      now = Math.max(now, time);
      for (const c of waiting) c.start = now;
      waiting.length = 0;
      const changed = [...active];
      for (const s of changed) {
        const courses = stones.get(s);
        if (!courses || !NAMES.some((name) => moves(courses[name]))) active.delete(s);
      }
      return changed;
    },
    /** The stones that the next tick returns. */
    changed: (): Iterable<number> => active,
    /** Whether a stone still moves, or any does. */
    busy: (stone?: number) => (stone === undefined ? active.size > 0 : active.has(stone)),
    /** Whether a stone does not simply lie in its place, as last drawn. One that only waits there for its fall still does. */
    onItsWay(stone: number): boolean {
      const courses = coursesOf(stone);
      const { dx, dy, up } = values(stone);
      return dx !== 0 || dy !== 0 || up !== 0 || (['left', 'top', 'layer', 'turn', 'opacity'] as const).some((name) => moves(courses[name]));
    },
    remove(stone: number) {
      stones.delete(stone);
      active.delete(stone);
    },
    clear() {
      stones.clear();
      active.clear();
      waiting.length = 0;
    },
    /** The movement a stone makes now, for tests: later movements do not change it. Its time begins with the value that began last. */
    course(stone: number) {
      const courses = { ...coursesOf(stone) };
      const begun = (c: Course) => c.start ?? Infinity;
      const last = Math.max(...NAMES.map((name) => begun(courses[name])));
      const newest = NAMES.filter((name) => begun(courses[name]) === last);
      const ahead = NAMES.map((name) => (newest.includes(name) ? 0 : last === Infinity ? msOf(courses[name]) : last - courses[name].start!));
      return {
        length: Math.max(...newest.map((name) => lengthOf(courses[name]))),
        /** ms from its first frame to the last drawn one. */
        now: () => msOf(courses[newest[0]!]),
        at: (ms: number) => Object.fromEntries(NAMES.map((name, i) => [name, valueAt(courses[name], ahead[i]! + ms)])) as unknown as Values,
      };
    },
  };
}
