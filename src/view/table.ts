import './table.css';
import '../art/backs';
import { canTap, fallOrder } from '../game/rules';
import type { Deal, GameEvent, GameState, MoveResult, Position } from '../game/types';
import { type Ease, type Key, type Keys, type Values, bezier, createMotions, neverSlower, timeOf } from './motion';
import { type Pose, type StageLook, THICK, createStage } from './stage';
import { E, K, RATIO, type Side, size, snap, translate } from './stone';

export interface Table {
  /** Draws a state from scratch, without animation. */
  show(state: GameState): void;
  /** Animates from the current state to the result of a move. Returns the ms until the last animation of this and earlier moves has finished. */
  play(result: MoveResult): number;
  /** A lost game: after the last glide, all stones fall off the screen. Returns the ms until the last one is gone. */
  fall(): number;
  /** A new game: every stone flies in from a random direction, most at once and the last ones one by one. Blocks input until all have landed. Call after show(). */
  flyIn(): void;
  /** The backs of the stones, and whether a selected one is outlined. */
  setLook(look: StageLook): void;
}

/** Holder slot pitch, in stone widths. */
const PITCH = 1.1;
const HOLDER_WIDTH = 3 * PITCH + 1;
/** px kept free around the table, and between holder and board. */
const MARGIN = 8;
const GAP = 14;
/** px at the top of the screen where the holder must not reach: 44 px menu button plus a gap. */
const CORNER = 52;
/** A press is a tap as long as it is shorter than this time and moves at most this way (in stone widths). Past either limit it becomes a drag. */
const DEAD_MS = 150;
const DEAD_WAY = 0.5;
/** Length of an animation in ms, unless it follows from the distance. */
export const MS = 300;
/** Most animations start fast and settle softly. */
const EASE = bezier(0.22, 1, 0.36, 1);
/** A released stone never gets slower than this on its way back, in stone widths per ms: the end of EASE would creep. */
const RETURN_SPEED = 0.002;
/** A glide to the holder eases in and out. */
const IN_OUT_EASE = bezier(0.45, 0, 0.55, 1);
/** A flip eases out gently. With EASE it would be past its side after two or three frames. */
const FLIP_EASE = bezier(0, 0, 0.58, 1);
/** A glide takes longer for a longer way, but less than in proportion: ms for one stone width, times the square root of the widths. */
const GLIDE_MS = 120;
/** In px. */
const wayOf = (from: Pixel, to: Pixel) => Math.hypot(to.left - from.left, to.top - from.top);
const glideTime = (from: Pixel, to: Pixel, g: Geo) => GLIDE_MS * Math.sqrt(wayOf(from, to) / g.w);
/** Shelf: both stones of a pair rest this long in their slots before they clank. */
const HOLD_MS = 50;
/** Shelf: a pair speeds up until it touches, so that it clanks. */
const CLANK_EASE = bezier(0.55, 0, 1, 0.45);
/**
 * Classic: the approach speeds up until it clanks, hardest at the start. With these x values the curve is a plain cubic of the time:
 * the acceleration falls evenly from 2.6 to 0.8 way / time². A last y of 1/3 would keep it constant, 1/2 would let it reach 0.
 */
const APPROACH_EASE = bezier(1 / 3, 0, 2 / 3, 0.4333);
/** After the clank, the stones bounce off with a gentle ease-out. With EASE they would jump apart and be gone at once. */
const BOUNCE_EASE = FLIP_EASE;
/** The fade eases in, so the stones stay visible as they bounce, then go. In every mode. */
const FADE_EASE = bezier(0.42, 0, 1, 1);
/** A stone turns over faster than the other animations. */
const FLIP_MS = 200;
/** A pair always moves together at the same speed, so the time follows from the distance: MS from the first to the last slot, less for nearer slots. */
const meetTime = (slotsApart: number) => (MS * (slotsApart * PITCH - 1)) / (3 * PITCH - 1);
/** Gap between the two stones after the clank, in stone widths. Each stone bounces off by half of it: Classic scales this from 1x to 2x (see clankPlan). */
const CLANK_GAP = 0.2;
/** Classic: a selected stone lifts by half a layer in this time. */
const LIFT_MS = 100;
/** Classic: how high a selected stone lies above its place, in layers. */
const LIFT = 0.5;
/** Classic: a removed pair rises to one layer above the board in this time. */
const RISE_MS = 200;
/** Classic: two stones closer than this (edge to edge, in stone widths) move apart first, in APART_MS. */
const APART_GAP = 0.4;
const APART_MS = 120;
/**
 * Classic: time of the approach over a way, in stone widths. It grows as the square root of the way, so every pair starts with the same
 * acceleration (2.6 / 0.15² = 116 widths/s²), and a pair further apart is never slower than a near one at the same moment, and clanks faster.
 */
const APPROACH_MS = 150;
const approachTime = (way: number) => APPROACH_MS * Math.sqrt(way);
const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
/** Every stone falls the same way: a clear ease-in (t cubed), over the same distance and time. */
const FALL_MS = 800;
const FALL_EASE: Ease = (t) => t ** 3;
/** The fall in reverse: a new game's stones fly in fast and land softly, the mirror of the fall. */
const FLY_EASE: Ease = (t) => 1 - (1 - t) ** 3;
/** The number of fallen stones doubles in this time. */
const FALL_DOUBLING_MS = 250;
/**
 * Falling and flying stones pass over those of their own layer, but under those of the next: they are this much higher, in layers.
 * The first to fall is the highest, as it passes over the others while they fall too. `share`: its place in the order, 0 to 1.
 */
const passing = (share: number) => 0.9 - 0.6 * share;
/** Time in which a falling stone rises by that, and a flying one comes down. Meanwhile it moves only a few px. */
const PASS_MS = 160;
/** A peeked stone rises above all others in this time. */
const PEEK_MS = 100;
/** It is drawn above all others at once, also above a pair that is just leaving: this many layers higher than it will be. */
const PEEK_BIAS = 1.2;
/** A released stone comes down within this time per layer. It must not take less than 0.09 / RETURN_SPEED: it would sink into a higher pile beside its place. */
const LAND_MS = 25;
const LAND_MOST_MS = 150;
/** Like something that drops. */
const LAND_EASE: Ease = (t) => t * t;
/** Shelf: the share of a glide to the holder in which the stone rises. It has to clear a high pile right beside it. */
const RISE_SHARE = 0.25;
const RISE_EASE: Ease = (t) => Math.sin((t * Math.PI) / 2);
/** Stones that cross at the same height must not flicker: each lies higher than the one before by this many layers. */
const APART_BIAS = 2e-4;
/** Z-indexes decide which stone a tap hits. A layer is 1000 (x + y within it is at most 28 for a 7x9 board), and the holder lies above 100 layers. */
const HOLDER_Z = 100000;

type Place = 'board' | 'holder';

/** Where a stone is drawn. Board: x, y, z in half stones. Holder: slot. */
interface Spot {
  place: Place;
  side: Side;
  x: number;
  y: number;
  z: number;
  slot: number;
}

/** Pixel geometry for one deal at the current root size. */
export interface Geo {
  w: number;
  /** How far a layer shifts up and left. */
  shift: number;
  holderLeft: number;
  holderTop: number;
  /** From one holder slot to the next. */
  pitch: number;
  boardLeft: number;
  boardTop: number;
}

interface Pixel {
  left: number;
  top: number;
}

/** One step of a leaving stone: at `ms` it is here. `ease` leads there from the step before. */
interface Step extends Pixel {
  ms: number;
  layer: number;
  ease?: Ease;
}

/** What makes up a place: its position on the screen and its height. They move together, so a stone rises straight up. */
const AXES = ['left', 'top', 'layer'] as const;
const keysOf = (steps: readonly Step[]): Record<(typeof AXES)[number], Key[]> => {
  const of = (name: (typeof AXES)[number]): Key[] => steps.map((s) => [s.ms, s[name], s.ease]);
  return { left: of('left'), top: of('top'), layer: of('layer') };
};

interface Press {
  id: number;
  x: number;
  y: number;
  kind: 'board' | 'holder' | 'outside';
  stone: number;
  tappable: boolean;
  /** When it began, as an event's timeStamp. */
  since: number;
  /** The way it has moved so far. */
  dx: number;
  dy: number;
  /** It is a drag, and no longer a tap. */
  dragged: boolean;
  /** The drag has been drawn. */
  peeked: boolean;
  /** Ends the time in which it may still be a tap, also when the finger rests. */
  timer: number;
}

function spotOf(state: GameState, s: number): Spot | null {
  const slot = state.holder.indexOf(s);
  if (slot >= 0) return { place: 'holder', side: 'face', x: 0, y: 0, z: 0, slot };
  if (state.gone[s]) return null;
  const [z, x, y] = state.deal.positions[s];
  const back = state.deal.upsideDown[s] && state.flipped !== s;
  return { place: 'board', side: back ? 'back' : 'face', x, y, z, slot: 0 };
}

/** Classic: the stone that is selected, or null. Shelf has none: its flipped stone looks as it always did. */
function selectedOf(state: GameState): number | null {
  return state.deal.mode === 'classic' ? (state.selected ?? state.flipped) : null;
}

function sameSpot(a: Spot | null, b: Spot | null): boolean {
  if (a === b) return true;
  return !!a && !!b && a.place === b.place && a.side === b.side && a.x === b.x && a.y === b.y && a.z === b.z && a.slot === b.slot;
}

/** Within a layer, x + y puts each stone over its left and upper neighbours: they show their sides beside it. A selected stone lies half a layer higher. */
function zOf(sp: Spot, lifted: boolean): number {
  return sp.place === 'holder' ? HOLDER_Z + sp.slot : (sp.z + (lifted ? LIFT : 0)) * 1000 + sp.x + sp.y;
}

/** Height of the highest stone on the board, in layers; -1 without any. */
const topLayer = (state: GameState) => Math.max(-1, ...state.deal.positions.map(([z], s) => (state.gone[s] ? -1 : z)));

/**
 * How high a turning stone hops, in layers. Its lowest edge must stay above the stone below, on which it lay before,
 * and when it stands upright also above its neighbours, one layer more.
 */
function hop(turn: number): number {
  const [upright, flat] = [Math.abs(Math.sin(turn)), Math.abs(Math.cos(turn))];
  return (upright / THICK + flat - 1) / 2 + upright;
}

/** What is drawn. A turning stone turns in place: its middle stays where it is on the screen, however high it hops. */
function poseOf(v: Values, selected: boolean): Pose {
  return {
    left: v.left + v.dx,
    top: v.top + v.dy,
    layer: v.layer + v.up + hop(v.turn),
    turn: v.turn,
    opacity: v.opacity,
    bias: v.bias,
    selected,
  };
}

/** The hit area of a stone. The stage draws the stone itself. */
function createHit(s: number): HTMLElement {
  const el = document.createElement('div');
  el.className = 'stone';
  el.dataset.stone = String(s);
  return el;
}

export function createSlots(root: HTMLElement): HTMLElement[] {
  return [0, 1, 2, 3].map((i) => {
    const d = document.createElement('div');
    d.className = 'slot';
    d.dataset.slot = String(i);
    root.append(d);
    return d;
  });
}

/** Largest stone that fits: holder row, board with its offsets and edges, the corner and the margins. */
export function measure(root: HTMLElement, deal: Pick<Deal, 'mode' | 'positions'>): Geo {
  const cs = getComputedStyle(root);
  const padL = parseFloat(cs.paddingLeft);
  const padT = parseFloat(cs.paddingTop);
  const W = root.clientWidth - padL - parseFloat(cs.paddingRight);
  const H = root.clientHeight - padT - parseFloat(cs.paddingBottom);
  const classic = deal.mode === 'classic';

  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const [z, x, y] of deal.positions) {
    const l = x / 2 - z * K;
    const t = (y * RATIO) / 2 - z * K;
    minX = Math.min(minX, l);
    minY = Math.min(minY, t);
    maxX = Math.max(maxX, l + 1 + E);
    maxY = Math.max(maxY, t + RATIO + E);
  }
  const bw = maxX - minX;
  const bh = maxY - minY;

  const byWidth = classic ? (W - 2 * MARGIN) / bw : Math.min((W - 2 * MARGIN) / bw, (W - 2 * MARGIN) / HOLDER_WIDTH);
  // Classic has no holder: the board takes its place, from the top of the free area down.
  const byHeight = (band: number) => (classic ? (H - band - MARGIN) / bh : (H - band - GAP - MARGIN) / (RATIO + bh));
  const layout = (band: number): Geo => {
    // Whole device pixels, see size in stone.ts.
    const w = Math.floor(Math.min(byWidth, byHeight(band)) * devicePixelRatio) / devicePixelRatio;
    const holderTop = snap(padT + band);
    const areaTop = classic ? padT + band : holderTop + RATIO * w + GAP;
    const areaH = padT + H - MARGIN - areaTop;
    return {
      w,
      shift: size(w).shift,
      holderLeft: snap(padL + W / 2 - (HOLDER_WIDTH / 2) * w),
      holderTop,
      pitch: snap(PITCH * w),
      boardLeft: padL + (W - bw * w) / 2 - minX * w,
      boardTop: areaTop + (areaH - bh * w) / 2 - minY * w,
    };
  };
  // The top strip stays free only where a stone would reach the menu button's corner.
  let g = layout(MARGIN);
  const reachesCorner = (c: Geo) =>
    deal.positions.some(([z, x, y]) => {
      const right = c.boardLeft + (x / 2 - z * K + 1 + E) * c.w;
      const top = c.boardTop + ((y * RATIO) / 2 - z * K) * c.w;
      return right > padL + W - CORNER && top < padT + CORNER;
    });
  if (classic ? reachesCorner(g) : padL + W / 2 + (HOLDER_WIDTH / 2) * g.w > padL + W - CORNER) g = layout(CORNER);
  return g;
}

function holderPixel(g: Geo, slot: number): { left: number; top: number } {
  return { left: g.holderLeft + slot * g.pitch, top: g.holderTop };
}

/** Sizes and moves the holder slots. Their visibility is up to the caller. */
export function placeSlots(slots: readonly HTMLElement[], g: Geo) {
  slots.forEach((d, i) => {
    const { left, top } = holderPixel(g, i);
    d.style.width = `${g.w}px`;
    d.style.height = `${size(g.w).height}px`;
    d.style.transform = translate(left + g.shift, top + g.shift);
  });
}

export function createTable(
  root: HTMLElement,
  /** time: when the finger or mouse button went up, in ms. */
  on: { tapStone(stone: number, time: number): void; tapOutside(): void },
): Table {
  root.classList.add('table');
  const slots = createSlots(root);
  const stage = createStage();
  root.append(stage.canvas);
  const motions = createMotions();
  const els = new Map<number, HTMLElement>();
  /** Stones of a pair that is leaving. */
  const fading = new Map<number, HTMLElement>();
  let shown: GameState | null = null;
  /** The measures of the last update. */
  let geo: Geo | undefined;
  /** All sizes then: of the table, of a pixel, and the measures. */
  let sizes = '';
  let diagonal = 0;
  const sizesOf = (g: Geo) => [root.clientWidth, root.clientHeight, devicePixelRatio, ...Object.values(g)].join();
  /** The grabbed stone. */
  let peek: number | null = null;
  let press: Press | null = null;
  /** The stone of a new game that lands last. Input is ignored until it has. */
  let landing: number | null = null;
  /** When the animations of all moves so far are over. */
  let settled = 0;
  /** The requested frame, or 0. */
  let frame = 0;
  /** A new board waits for its faces and shows all at once. Its flight does not begin before. */
  let held: Promise<void> | null = null;

  function draw(s: number) {
    const el = els.get(s) ?? fading.get(s);
    if (!el) return;
    const pose = poseOf(motions.values(s), el.dataset.selected !== undefined);
    el.style.transform = translate(pose.left, pose.top);
    pose.bias += s * APART_BIAS;
    stage.setPose(s, pose);
  }

  /** Runs only while something moves or is dragged. The first frame after a change comes with the next picture of the browser. */
  function wake() {
    if (frame || held) return;
    root.dataset.moving = '';
    frame = requestAnimationFrame(step);
  }
  function step() {
    frame = 0;
    if (held) return;
    // Not the time that the browser passes: on a slow device it falls behind the real one.
    for (const s of motions.tick(performance.now())) {
      draw(s);
      if (fading.has(s) && !motions.busy(s)) remove(s);
    }
    if (landing !== null && !motions.busy(landing)) landing = null;
    const moving = motions.busy() || peek !== null;
    stage.render();
    if (moving) wake();
    else delete root.dataset.moving;
  }
  /** Moves the hit areas and tells the stage at once; the picture follows with the next frame. */
  function refresh() {
    for (const s of motions.changed()) draw(s);
    wake();
  }

  function remove(s: number) {
    (els.get(s) ?? fading.get(s))?.remove();
    els.delete(s);
    fading.delete(s);
    motions.remove(s);
    stage.setPose(s, null);
  }

  /** Where a stone rests: always on whole device pixels. Lifted, it is half a layer higher, up and left. */
  function pixel(g: Geo, sp: Spot, lifted = false): Pixel {
    if (sp.place === 'holder') return holderPixel(g, sp.slot);
    const up = snap((sp.z + (lifted ? LIFT : 0)) * g.shift);
    return { left: snap(g.boardLeft + (sp.x / 2) * g.w) - up, top: snap(g.boardTop + ((sp.y * RATIO) / 2) * g.w) - up };
  }

  /** Where a stone is on the screen right now. */
  function current(s: number): Pixel {
    const v = motions.values(s);
    return { left: v.left + v.dx, top: v.top + v.dy };
  }

  /** Ends the way back of a released stone where it is now, so that it can go somewhere else from there. Returns where that is. */
  function halt(s: number): Pixel & { layer: number } {
    const at = { ...current(s), layer: motions.values(s).layer + motions.values(s).up };
    motions.rest(s, { ...at, dx: 0, dy: 0, up: 0, bias: 0 });
    return at;
  }

  /**
   * Turns a stone over in place, always in the same direction. `delay` holds the turn back, so that a stone can lift first;
   * it shows its starting side meanwhile.
   */
  function flip(s: number, to: Side, delay = 0) {
    const from = motions.values(s).turn % (2 * Math.PI);
    const end = to === 'back' ? Math.PI : 2 * Math.PI;
    motions.rest(s, { turn: from });
    motions.start(s, { turn: [[delay, from], [delay + FLIP_MS, end > from ? end : end + 2 * Math.PI, FLIP_EASE]] });
  }

  /**
   * The height of a stone that glides from the board to the holder between `begin` and `begin + ms`: up above all stones, and down again
   * once it is past `edge`, the upper edge of the board on the screen.
   */
  function arc(from: Pixel & { layer: number }, to: Pixel & { layer: number }, begin: number, ms: number, over: { layer: number; edge: number }, g: Geo): Key[] {
    const peak = Math.max(over.layer + 1, from.layer, to.layer);
    const rise = ms * RISE_SHARE;
    const past = timeOf(IN_OUT_EASE, clamp01((from.top + size(g.w).height - over.edge) / (from.top - to.top)));
    return [[begin, from.layer], [begin + rise, peak, RISE_EASE], [begin + Math.max(rise, ms * past), peak], [begin + ms, to.layer, IN_OUT_EASE]];
  }

  /** A paired stone moves as `keys` say, touches its partner at `contact`, and fades out until `end`. Then it is gone. */
  function leave(s: number, el: HTMLElement, keys: Keys, contact: number, end: number) {
    delete el.dataset.place;
    delete el.dataset.selected;
    el.classList.add('fading');
    els.delete(s);
    fading.set(s, el);
    motions.start(s, { ...keys, opacity: [[contact, 1], [end, 0, FADE_EASE]] });
  }

  function beginPeek(s: number) {
    if (!shown || !els.has(s)) return;
    peek = s;
    const v = motions.values(s);
    const up = topLayer(shown) + 1 - v.layer;
    // It is as high as the highest others at once, or they would throw their shadows on it for a moment. The rest is smooth.
    const from = Math.max(v.up, up - 1);
    motions.rest(s, { up: from, bias: up - from + PEEK_BIAS });
    motions.start(s, { up: [[PEEK_MS, up, EASE]], bias: [[PEEK_MS, PEEK_BIAS, EASE]] });
  }

  /** Ends a peek. The stone glides straight back into its place, above all others until it is nearly there. */
  function endPeek() {
    const s = peek;
    if (s === null) return;
    peek = null;
    const v = motions.values(s);
    const way = Math.hypot(v.dx, v.dy) / geo!.w;
    const back = way > 0 ? neverSlower(EASE, MS, RETURN_SPEED / way) : { ms: 0, ease: EASE };
    const up = motions.goal(s, 'up');
    const land = Math.min(LAND_MOST_MS, LAND_MS * up);
    const end = Math.max(back.ms, land);
    const above = end - land;
    motions.start(s, {
      dx: [[back.ms, 0, back.ease]],
      dy: [[back.ms, 0, back.ease]],
      up: [...(above > 0 ? [[above, up, FLIP_EASE] as const] : []), [end, 0, LAND_EASE]],
      bias: [[above > 0 ? above : end, 0, FLIP_EASE]],
    });
    wake();
  }

  /** A slot marks where the base of a stone lies: one stone edge to the right of and below its face. Classic has none. */
  function positionSlots(g: Geo, classic: boolean) {
    slots.forEach((d) => (d.hidden = classic));
    placeSlots(slots, g);
  }

  /**
   * Classic: the way of a removed pair. Both rise straight up to one layer above the highest stone on the board, move apart
   * if their facing edges are closer than APART_GAP, then speed up, hardest at the start, and clank at their midpoint.
   * The clank axis is the longer one: sideways for side-by-side stones, vertical for stones above each other.
   * The bounce is mirrored at the touching edges: the movement along the clank axis reverses, the movement across it continues.
   * It is 1x as strong as in Shelf for the slowest clank on this board, and 2x for the fastest.
   */
  function clankPlan(prev: GameState, pair: readonly [number, number], g: Geo, flipping: boolean) {
    const L = topLayer(prev) + 1;
    const pos = (s: number): Position => prev.deal.positions[s];
    const [a, b] = pair;
    const horizontal = Math.abs(pos(a)[1] - pos(b)[1]) >= Math.abs(pos(a)[2] - pos(b)[2]);
    const size = horizontal ? 1 : RATIO;
    // Along the clank axis and across it, in stone widths, one layer up. Layers shift both alike, so the gaps are the board's.
    const risen = (L * g.shift) / g.w;
    const along = (s: number) => (horizontal ? pos(s)[1] / 2 : (pos(s)[2] * RATIO) / 2) - risen;
    const across = (s: number) => (horizontal ? (pos(s)[2] * RATIO) / 2 : pos(s)[1] / 2) - risen;
    const place = (m: number, c: number): Pixel =>
      horizontal ? { left: g.boardLeft + m * g.w, top: g.boardTop + c * g.w } : { left: g.boardLeft + c * g.w, top: g.boardTop + m * g.w };
    // The right or lower stone.
    const hi = along(a) > along(b) ? a : b;
    const side = (s: number) => (s === hi ? 1 : -1);
    const gap = along(hi) - along(a === hi ? b : a) - size;
    const apart = gap < APART_GAP;
    const apartBy = apart ? (APART_GAP - gap) / 2 : 0;
    const mid = (along(a) + along(b)) / 2;
    const crossMid = (across(a) + across(b)) / 2;
    const closing = Math.max(gap, APART_GAP);
    const way = Math.hypot(closing, across(a) - across(b));
    const clankMs = approachTime(way);

    // The bounce strength: 1x for the shortest way, 2x for the longest the board allows, linear in the impact speed between them.
    // All stones count, also gone ones, so the strength stays the same during a game.
    const xs = prev.deal.positions.map(([, x]) => x);
    const ys = prev.deal.positions.map(([, , y]) => y);
    const spanX = (Math.max(...xs) - Math.min(...xs)) / 2;
    const spanY = ((Math.max(...ys) - Math.min(...ys)) * RATIO) / 2;
    const longest = Math.max(Math.hypot(Math.max(spanX - 1, 0), spanY), Math.hypot(spanX, Math.max(spanY - RATIO, 0)));
    const speed = (w: number) => w / approachTime(w);
    const slowest = speed(APART_GAP);
    const fastest = speed(longest);
    const strength = fastest > slowest ? 1 + clamp01((speed(way) - slowest) / (fastest - slowest)) : 1;

    const start = flipping ? LIFT_MS + FLIP_MS : 0;
    const arrival = start + RISE_MS;
    const approachFrom = arrival + (apart ? APART_MS : 0);
    const contact = approachFrom + clankMs;
    const total = contact + MS;

    /** The steps of one stone of the pair. A stone that turns over lifts first, then flips where it lies (it turns: `turns`). */
    const stepsOf = (s: number, from: Pixel & { layer: number }, turns: boolean): Step[] => {
      const lift = turns ? LIFT : 0;
      const steps: Step[] = [{ ms: 0, ...from }];
      const up = (ms: number, at: Pixel, ease: Ease) => steps.push({ ms, ...at, layer: L, ease });
      if (start > 0) {
        const lifted = { left: from.left - lift * g.shift, top: from.top - lift * g.shift, layer: from.layer + lift };
        steps.push({ ms: LIFT_MS, ...lifted, ease: EASE }, { ms: start, ...lifted });
      }
      up(arrival, place(along(s), across(s)), IN_OUT_EASE);
      if (apart) up(approachFrom, place(along(s) + side(s) * apartBy, across(s)), EASE);
      up(contact, place(mid + (side(s) * size) / 2, crossMid), APPROACH_EASE);
      // Mirrored at the touching edge: the way back along the clank axis is the approach reversed, and the way across it goes on.
      // Each stone moves strength * CLANK_GAP / 2 along the vector (side * closing, across of the other - across of this one), of length `way`.
      const other = s === a ? b : a;
      const out = (strength * CLANK_GAP) / 2 / way;
      up(total, place(mid + side(s) * (size / 2 + out * closing), crossMid + out * (across(other) - across(s))), BOUNCE_EASE);
      return steps;
    };
    return { total, contact, stepsOf };
  }
  /** Returns the ms until the last animation of this move has finished. `pair` is [tapped, partner] when the move paired them. */
  function update(next: GameState, animated: boolean, pair?: readonly [number, number]): number {
    const prev = shown;
    shown = next;
    const g = measure(root, next.deal);
    geo = g;
    const now = sizesOf(g);
    const resized = sizes !== now;
    if (resized) {
      sizes = now;
      diagonal = Math.hypot(root.clientWidth, root.clientHeight);
      stage.resize(root.clientWidth, root.clientHeight, g.w);
    }
    const classic = next.deal.mode === 'classic';
    root.style.setProperty('--stone', `${g.w}px`);
    positionSlots(g, classic);
    if (peek !== null && prev && !sameSpot(spotOf(prev, peek), spotOf(next, peek))) peek = null;

    const sel = selectedOf(next);
    const wasSel = prev ? selectedOf(prev) : null;
    // Shelf: the tapped stone glides to the first open slot, its partner (if it comes from the board) to the next one.
    // A partner in the holder stays where it is. They clank together around the midpoint of their slots.
    const holderPair = classic ? undefined : pair;
    const slotOf = new Map<number, number>();
    if (holderPair && prev) {
      let free = prev.holder.length;
      for (const s of holderPair) slotOf.set(s, prev.holder.includes(s) ? prev.holder.indexOf(s) : free++);
    }
    const mid = holderPair && prev ? (slotOf.get(holderPair[0])! + slotOf.get(holderPair[1])!) / 2 : 0;
    const flipMs = holderPair && holderPair.some((s) => els.get(s)?.dataset.side === 'back') ? FLIP_MS : 0;
    const meetMs = holderPair && prev ? meetTime(Math.abs(slotOf.get(holderPair[0])! - slotOf.get(holderPair[1])!)) : 0;
    // The pair clanks one layer above the holder: up and left, as on the board.
    const aboveSlot = (slot: number) => {
      const { left, top } = holderPixel(g, slot);
      return { left: left - g.shift, top: top - g.shift };
    };
    const glideMs = new Map<number, number>();
    for (const [s, slot] of slotOf) {
      glideMs.set(s, els.has(s) ? glideTime(current(s), aboveSlot(slot), g) : 0);
    }
    // They meet once both have arrived and rested a moment. Other holder stones close their gap when the pair fades out.
    const longest = Math.max(0, ...glideMs.values());
    const meetFrom = flipMs + longest + HOLD_MS;
    const pairMs = meetFrom + meetMs;
    // Classic: the lifts and flips of this move, and its pair.
    const flipping = !!pair && pair.some((s) => els.get(s)?.dataset.side === 'back');
    const clank = classic && pair && prev ? clankPlan(prev, pair, g, flipping) : null;
    let moveMs = classic ? (clank ? clank.total : 0) : holderPair ? pairMs + MS : MS;

    // What a stone on its way to the holder has to pass.
    const resting = prev && !classic ? next.deal.positions.flatMap((_, s) => spotOf(next, s) ?? []).filter((sp) => sp.place === 'board') : [];
    const over = { layer: Math.max(-1, ...resting.map((sp) => sp.z)), edge: Math.min(Infinity, ...resting.map((sp) => pixel(g, sp).top)) };

    next.deal.positions.forEach((_, s) => {
      const sp = spotOf(next, s);
      let el = els.get(s);
      if (!sp) {
        if (!el) return;
        // A paired stone that is still upside-down was flipped by the move.
        const turns = el.dataset.side === 'back';
        if (turns) {
          el.dataset.side = 'face';
          flip(s, 'face', clank ? LIFT_MS : 0);
        }
        if (clank && pair!.includes(s)) {
          leave(s, el, keysOf(clank.stepsOf(s, halt(s), turns)), clank.contact, clank.total);
          return;
        }
        const slot = slotOf.get(s);
        if (slot === undefined || !prev) {
          remove(s);
          return;
        }
        // One layer above the holder. A stone that lies in it rises straight up while the other one comes.
        const inHolder = prev.holder.includes(s);
        const ownMs = inHolder ? longest : glideMs.get(s)!;
        const beside = (gap: number) => {
          const { left, top } = aboveSlot(mid);
          return { left: left + (((slot < mid ? -1 : 1) * (1 + gap)) / 2) * g.w, top, layer: 1 };
        };
        const from = halt(s);
        const above = { ...aboveSlot(slot), layer: 1 };
        const keys = keysOf([
          { ms: flipMs, ...from },
          { ms: flipMs + ownMs, ...above, ease: IN_OUT_EASE },
          { ms: meetFrom, ...above },
          { ms: pairMs, ...beside(0), ease: CLANK_EASE },
          { ms: pairMs + MS, ...beside(CLANK_GAP), ease: BOUNCE_EASE },
        ]);
        if (!inHolder) keys.layer = arc(from, above, flipMs, ownMs, over, g);
        leave(s, el, keys, pairMs, pairMs + MS);
        return;
      }
      const fresh = !el;
      if (!el) {
        el = createHit(s);
        els.set(s, el);
        root.append(el);
        motions.rest(s, { turn: sp.side === 'back' ? Math.PI : 0 });
      }
      const turned = !fresh && el.dataset.side !== sp.side;
      el.dataset.side = sp.side;
      el.dataset.place = sp.place;
      if (fresh || resized) Object.assign(el.style, { width: `${g.w}px`, height: `${size(g.w).height}px` });
      // Classic: a selected stone is lifted. It lifts before it flips, and an upside-down one comes down only after it has turned back.
      const lifted = sel === s;
      const lifting = lifted !== (wasSel === s);
      if (turned) flip(s, sp.side, lifted && lifting ? LIFT_MS : 0);
      if (classic && animated) moveMs = Math.max(moveMs, turned ? FLIP_MS + LIFT_MS : lifting ? LIFT_MS : 0);
      el.style.zIndex = String(zOf(sp, lifted));
      if (lifted) el.dataset.selected = '';
      else delete el.dataset.selected;

      const goal = { ...pixel(g, sp, lifted), layer: sp.z + (lifted ? LIFT : 0) };
      if (!animated || fresh) {
        motions.rest(s, goal);
        return;
      }
      if (AXES.every((name) => motions.goal(s, name) === goal[name])) return;
      const before = prev && spotOf(prev, s);
      if (sp.place === 'holder' && before) {
        const from = halt(s);
        const was = pixel(g, before);
        // The holder closes its gap only once the pair has met there. A stone still on its way does not stop for that: it arrives with the others.
        const onItsWay = before.place === 'board' || wayOf(from, was) > 1;
        if (onItsWay) {
          const ms = before.place === 'board' ? glideTime(from, goal, g) : pairMs + MS;
          moveMs = Math.max(moveMs, ms);
          motions.start(s, { ...keysOf([{ ms, ...goal, ease: IN_OUT_EASE }]), layer: arc(from, goal, 0, ms, over, g) });
        } else {
          const delay = holderPair ? pairMs : 0;
          motions.start(s, keysOf([{ ms: delay, ...from }, { ms: delay + MS, ...goal, ease: EASE }]));
        }
        return;
      }
      // Selected or no longer so.
      const { left, top, layer } = motions.values(s);
      const delay = !lifted && turned ? FLIP_MS : 0;
      motions.start(s, keysOf([{ ms: delay, left, top, layer }, { ms: delay + LIFT_MS, ...goal, ease: EASE }]));
    });
    refresh();
    return moveMs;
  }
  /** Follows a press to where it is at this time. Past the dead zone it becomes a drag. */
  function follow(p: Press, x: number, y: number, time: number) {
    p.dx = x - p.x;
    p.dy = y - p.y;
    if (time - p.since >= DEAD_MS || Math.hypot(p.dx, p.dy) > DEAD_WAY * geo!.w) p.dragged = true;
  }

  /** Draws the stone of a drag where the finger is. */
  function drawDrag(p: Press) {
    if (!p.dragged) return;
    if (!p.peeked) {
      p.peeked = true;
      if (p.kind === 'board' && p.tappable) beginPeek(p.stone);
    }
    if (peek === null) return;
    // On whole device pixels, or its face blurs.
    motions.rest(peek, { dx: snap(p.dx), dy: snap(p.dy) });
    refresh();
  }

  root.addEventListener('pointerdown', (e) => {
    const state = shown;
    if (press || !state || e.button !== 0 || landing !== null) return;
    const target = e.target instanceof Element ? e.target.closest<HTMLElement>('[data-stone]') : null;
    const stone = target ? Number(target.dataset.stone) : -1;
    const board = target?.dataset.place === 'board';
    const p: Press = {
      id: e.pointerId,
      x: e.clientX,
      y: e.clientY,
      kind: board ? 'board' : target ? 'holder' : 'outside',
      stone,
      tappable: board && canTap(state, stone),
      since: e.timeStamp,
      dx: 0,
      dy: 0,
      dragged: false,
      peeked: false,
      timer: window.setTimeout(() => {
        follow(p, p.x + p.dx, p.y + p.dy, p.since + DEAD_MS);
        drawDrag(p);
      }, DEAD_MS),
    };
    press = p;
    root.setPointerCapture(e.pointerId);
  });

  root.addEventListener('pointermove', (e) => {
    if (!press || e.pointerId !== press.id) return;
    follow(press, e.clientX, e.clientY, e.timeStamp);
    drawDrag(press);
  });

  root.addEventListener('pointerup', (e) => {
    if (!press || e.pointerId !== press.id) return;
    const p = press;
    press = null;
    clearTimeout(p.timer);
    follow(p, e.clientX, e.clientY, e.timeStamp);
    if (peek !== null) {
      endPeek();
      return;
    }
    if (p.dragged) return;
    if (p.kind === 'board') on.tapStone(p.stone, e.timeStamp);
    else on.tapOutside();
  });

  root.addEventListener('pointercancel', (e) => {
    if (!press || e.pointerId !== press.id) return;
    clearTimeout(press.timer);
    press = null;
    endPeek();
  });

  root.addEventListener('contextmenu', (e) => e.preventDefault());
  root.addEventListener('dragstart', (e) => e.preventDefault());

  /** Draws the table for another size of the screen or of its pixels. */
  function resize() {
    // A hidden table has no size. It is drawn anew when it shows again.
    if (!shown || root.clientWidth === 0) return;
    if (peek !== null) motions.rest(peek, { dx: 0, dy: 0, up: 0, bias: 0 });
    peek = null;
    update(shown, false);
  }
  new ResizeObserver(() => {
    // It also reports when the table is first shown, right after show() has drawn it at this size.
    if (shown && sizes !== sizesOf(measure(root, shown.deal))) resize();
  }).observe(root);
  // The size stays the same when only the pixels change, for example on another screen.
  const watchPixels = () =>
    matchMedia(`(resolution: ${devicePixelRatio}dppx)`).addEventListener(
      'change',
      () => {
        watchPixels();
        resize();
      },
      { once: true },
    );
  watchPixels();

  // For the browser tests: the movement that a stone makes now, with its pose at any time of it.
  Object.assign(root, {
    motionOf(s: number) {
      const { length, now, at } = motions.course(s);
      return { length, now, at: (ms: number) => poseOf(at(ms), els.get(s)?.dataset.selected !== undefined) };
    },
  });

  return {
    show(state) {
      for (const s of [...els.keys(), ...fading.keys()]) remove(s);
      motions.clear();
      peek = null;
      landing = null;
      settled = 0;
      shown = null;
      stage.setStones(state.deal.stoneSet, state.deal.faces);
      update(state, false);
      const ready = (held = stage.ready);
      root.dataset.moving = '';
      void ready.finally(() => {
        if (held !== ready) return;
        held = null;
        wake();
      });
    },
    play(result) {
      const paired = result.events.find((e): e is Extract<GameEvent, { type: 'pair' }> => e.type === 'pair');
      const now = performance.now();
      settled = Math.max(settled, now + update(result.state, true, paired?.stones));
      return settled - now;
    },
    fall() {
      const state = shown;
      if (!state) return 0;
      endPeek();
      const wait = Math.max(0, settled - performance.now());
      const top = topLayer(state);
      const down = 1.1 * innerHeight;
      let end = wait;
      const order = fallOrder(state);
      order.forEach((s, i) => {
        const delay = wait + FALL_DOUBLING_MS * Math.log2(i + 1);
        // A stone that was just released comes home first.
        const home: Key[] = [[Math.min(delay, MS), 0, EASE], [delay, 0]];
        // Each stone falls in its own layer, those of the holder in front of all.
        const up = state.holder.includes(s) ? top + 2 : passing(i / order.length);
        motions.start(s, { dy: [...home, [delay + FALL_MS, down, FALL_EASE]], up: [...home, [delay + PASS_MS, up, IN_OUT_EASE]] });
        end = delay + FALL_MS;
      });
      wake();
      return end;
    },
    flyIn() {
      const state = shown;
      if (!state) return;
      // Farther than any two points of the table, plus the stone's own diagonal: the stone starts off the screen whatever the direction.
      // It follows the update that put the stones there, so the size is known.
      const reach = diagonal + Math.hypot(1, RATIO) * geo!.w;
      const falling = fallOrder(state);
      const top = Math.log2(falling.length);
      falling.forEach((s, i) => {
        const angle = Math.random() * 2 * Math.PI;
        // Mirror of fall(): the stone that falls last starts first, so a stone always lands after the stones under it.
        const delay = FALL_DOUBLING_MS * (top - Math.log2(i + 1));
        const land = delay + FALL_MS;
        const up = passing(i / falling.length);
        const [dx, dy] = [reach * Math.cos(angle), reach * Math.sin(angle)];
        motions.rest(s, { dx, dy, up });
        motions.start(s, {
          dx: [[delay, dx], [land, 0, FLY_EASE]],
          dy: [[delay, dy], [land, 0, FLY_EASE]],
          up: [[land - PASS_MS, up], [land, 0, IN_OUT_EASE]],
        });
      });
      landing = falling[0] ?? null;
      refresh();
    },
    setLook(look) {
      stage.setLook(look);
      wake();
    },
  };
}
