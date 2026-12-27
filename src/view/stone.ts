/** Layer offset: higher layers shift up and left, in stone widths. */
export const K = 0.09;
/** Visible stone edge on the right and bottom, in stone widths. */
export const E = 0.09;
/** Stone height per stone width. */
export const RATIO = 4 / 3;
/** Radius of a stone's corners as in table.css, in stone widths. */
export const RADIUS = 0.09;

/** How much of its brightness a stone's side loses for every layer it lies below the top one. A share of what is left, so that no stack turns black. */
export const DARKER = 0.21;

export type Side = 'face' | 'back';

/** A stone and its shadow, a sibling placed under it. Both always get the same style and animations. */
export interface Piece {
  el: HTMLElement;
  shadow: HTMLElement;
}

/**
 * The nearest whole device pixel. Browsers may draw a resting stone on whole pixels but a moving one in between,
 * so a stone that rests on a whole pixel is in the same place when an animation starts.
 */
export function snap(px: number): number {
  return Math.round(px * devicePixelRatio) / devicePixelRatio;
}

/**
 * The height of a stone's face and the visible edge of its side, in whole device pixels, as its width already is (see measure in table.ts).
 * The browser draws the stone like that anyway, but cuts its shades at the exact size: a light line would stay between the layers.
 * The edge is rounded up: the layers of a pile are up to that far apart, and in a gap the shadow of a neighbour would show on the lower face, as a dark line.
 */
export function size(w: number): { height: number; edge: number } {
  return { height: snap(RATIO * w), edge: Math.ceil(E * w * devicePixelRatio - 0.01) / devicePixelRatio };
}

export function translate(left: number, top: number): string {
  return `translate(${left}px, ${top}px)`;
}

/** Sets the same style on a stone and its shadow. */
export function style(p: Piece, css: Record<string, string>) {
  Object.assign(p.el.style, css);
  Object.assign(p.shadow.style, css);
}

/** Sets the z-index of a stone and of its shadow. */
export function layer(p: Piece, z: number, shadowZ: number) {
  p.el.style.zIndex = String(z);
  p.shadow.style.zIndex = String(shadowZ);
}

export function drop(p: Piece) {
  p.el.remove();
  p.shadow.remove();
}

/** A stone showing `faceUrl` on its front, or no face at all when null. `s` names it in data-stone. */
export function createPiece(s: number, faceUrl: string | null, side: Side): Piece {
  const shadow = document.createElement('div');
  shadow.className = 'shadow';
  const cast = document.createElement('div');
  cast.className = 'cast';
  const tight = document.createElement('div');
  tight.className = 'tight';
  const wide = document.createElement('div');
  const close = document.createElement('div');
  wide.className = 'soft wide';
  close.className = 'soft close';
  tight.append(close);
  cast.append(wide, tight);
  shadow.append(cast);
  const el = document.createElement('div');
  el.className = 'stone';
  el.dataset.stone = String(s);
  el.dataset.side = side;
  const body = document.createElement('div');
  body.className = 'body';
  if (faceUrl !== null) {
    const face = document.createElement('img');
    face.className = 'face';
    face.src = faceUrl;
    face.alt = '';
    face.draggable = false;
    body.append(face);
  }
  const back = document.createElement('div');
  back.className = 'back';
  body.append(back);
  const edge = document.createElement('div');
  edge.className = 'side';
  edge.dataset.depth = '0';
  el.append(edge, body);
  return { el, shadow };
}

/** Where a resting stone's face is, in px, its layer, and its z-index. */
export interface Lying {
  stone: number;
  left: number;
  top: number;
  layer: number;
  z: number;
}

type Point = readonly [number, number];
/** A convex shape, clockwise on the screen. */
type Shape = readonly Point[];

/** A resting stone with how many stones are piled on it, and how many layers it lies below the top one. */
export interface Rest extends Lying {
  pile: number;
  depth: number;
}

/**
 * The face of a stone at 0, 0, swept right and down by `depth`: with 0 the face alone, otherwise with the side.
 * With `less` px taken off the radius, its corners and slants reach 0.41 times as far further out. A clip for a shade needs that: ending right on the edge of the stone, it would leave light pixels there.
 */
function outline(w: number, depth: number, less = 0): Shape {
  const r = Math.max(RADIUS * w - less, 0);
  const h = size(w).height;
  const points: Point[] = [];
  const arc = (x: number, y: number, from: number, to: number, shift: number) => {
    for (let a = from; a <= to; a += 22.5) {
      const t = (a * Math.PI) / 180;
      points.push([x + shift + r * Math.cos(t), y + shift + r * Math.sin(t)]);
    }
  };
  arc(r, r, 180, 270, 0);
  arc(w - r, r, 270, 315, 0);
  arc(w - r, r, 315, 360, depth);
  arc(w - r, h - r, 0, 90, depth);
  arc(r, h - r, 90, 135, depth);
  arc(r, h - r, 135, 180, 0);
  return points;
}

/**
 * The outline of a whole stone, with the dark line under its side where the side goes on in that of a stone below.
 * On the ground (see groundOf), nothing of the stone is drawn beyond its edge: a line there looks like the edge, one pixel too far out.
 */
function whole(w: number, ground: readonly boolean[], less = 0): Shape {
  const { height: h, edge } = size(w);
  const lined = outline(w, edge + 1, less);
  const bare = outline(w, edge, less);
  const half = ([x, y]: Point) => [w - h / 2, w - h, w / 2 - h].filter((at) => x - y < at).length;
  const points = lined.map((p, i) => (ground[half(p)] ? bare[i] : p));
  // Where the two halves of a side differ, the line ends in its middle.
  const deep = (i: number) => (ground[i] ? edge : edge + 1);
  const step = (from: number, to: number, at: (depth: number) => Point) => {
    if (ground[from] === ground[to]) return;
    const after = points.findIndex((p) => half(p) >= to && p[0] > w / 2 === (to === 1));
    points.splice(after, 0, at(deep(from)), at(deep(to)));
  };
  step(0, 1, (depth) => [w + depth, h / 2 + depth]);
  step(2, 3, (depth) => [w / 2 + depth, h + depth]);
  return points;
}

/** The part of a convex shape where x - y is at least `from` and at most `to`. */
function between(shape: Shape, from: number, to: number): Shape {
  const cut = (points: Shape, inside: (p: Point) => number) =>
    points.flatMap((p, i) => {
      const q = points[(i + 1) % points.length];
      const [a, b] = [inside(p), inside(q)];
      const kept: Point[] = a >= 0 ? [p] : [];
      if (a * b < 0) kept.push([p[0] + ((q[0] - p[0]) * a) / (a - b), p[1] + ((q[1] - p[1]) * a) / (a - b)]);
      return kept;
    });
  return cut(cut(shape, ([x, y]) => x - y - from), ([x, y]) => to - x + y);
}

/** How far a stone lies right of another one, without the shift of their layers on the screen. */
const across = (a: Lying, b: Lying, w: number) => a.left - b.left + K * w * (a.layer - b.layer);
/** How far it lies below it. */
const down = (a: Lying, b: Lying, w: number) => a.top - b.top + K * w * (a.layer - b.layer);

/** Whether a stone lies on another one, at least with a part of it. 1 px is for rounding. */
function liesOn(upper: Lying, lower: Lying, w: number): boolean {
  return upper.layer === lower.layer + 1 && Math.abs(across(upper, lower, w)) < w - 1 && Math.abs(down(upper, lower, w)) < RATIO * w - 1;
}

/**
 * Whether a stone, of any layer, sticks out at the right end of another stone's bottom side, or at the lower end of its right side:
 * a whole stone further one way and half a stone the other way. In line with it, their sides would be one flat wall.
 * At the other ends, the sides have a band of crease.
 */
function cornered(o: Lying, s: Lying, w: number): boolean {
  const x = across(o, s, w) / w;
  const y = down(o, s, w) / (RATIO * w);
  const near = Math.min(x, y);
  const far = Math.max(x, y);
  return near > 0.1 && near < 0.9 && far > 0.9 && far < 1.1;
}

/**
 * Whether a stone shades the side of `s`, a stone of a pile, in such a corner.
 * One stone of the neighbouring pile shades all layers, so the shades do not add up: the highest one, up to one layer above the shaded pile.
 * The top stone of a pile gets the shadow of a higher neighbour anyway. One of its own layer shades it only if it shades the pile below too.
 */
function shadesPile(o: Lying, s: Rest, stones: readonly Lying[], w: number): boolean {
  const highest = s.layer + s.pile + 1;
  if (o.layer < s.layer || o.layer > highest || !cornered(o, s, w)) return false;
  if (o.layer < highest && stones.some((higher) => liesOn(higher, o, w) && cornered(higher, s, w))) return false;
  return s.pile > 0 || (o.layer === s.layer && stones.some((under) => liesOn(s, under, w) && cornered(o, under, w)));
}

/** Whether a stone, of any layer, touches the lower right corner of another one with its upper left corner. */
function diagonal(o: Lying, s: Lying, w: number): boolean {
  return Math.abs(across(o, s, w) - w) < 0.1 * w && Math.abs(down(o, s, w) - RATIO * w) < 0.1 * w;
}

/** Whether a stone one layer above a pile throws its full shadow on the sides at the pile's lower right corner, where the two meet diagonally. It falls on the top stone anyway, and goes on like that below. */
function shadesCorner(o: Lying, s: Rest, w: number): boolean {
  return s.pile > 0 && o.layer === s.layer + s.pile + 1 && diagonal(o, s, w);
}

/** For each stone, the height of the highest pile on top of it: 0 for a stone with nothing on it. */
function piles(stones: readonly Lying[], w: number): number[] {
  const pile = stones.map(() => 0);
  const order = stones.map((_, i) => i).sort((a, b) => stones[b].layer - stones[a].layer);
  // From the top layer down, so a stone's own pile is known before it counts for the stones under it.
  for (const i of order) {
    const s = stones[i];
    stones.forEach((o, k) => {
      if (liesOn(o, s, w)) pile[i] = Math.max(pile[i], pile[k] + 1);
    });
  }
  return pile;
}

/** Works out what the shades of the stones follow from. `w` is the stone width in px, `top` the highest layer. */
export function atRest(stones: readonly Lying[], w: number, top: number): Rest[] {
  const piled = piles(stones, w);
  return stones.map((s, i) => ({ ...s, pile: piled[i], depth: top - s.layer }));
}

const px = (n: number) => Math.round(n * 100) / 100;

/** A shape as a part of a CSS path, moved right and down by x, y. */
const pathOf = (shape: Shape, x = 0, y = 0) => `M${shape.map(([a, b]) => `${px(a + x)} ${px(b + y)}`).join('L')}Z`;

/** A clip to the whole stone with its side, whose face lies x, y from the clipped element. */
export const footprint = (w: number, x: number, y: number) => `path("${pathOf(outline(w, size(w).edge), x, y)}")`;

/**
 * The parts of the shades that are the same for many stones, as they follow from the stone width and the pixel ratio alone: written once, as that is most of the work of a reshade.
 * `made` holds those that also follow from a few numbers, named by them.
 */
interface Parts {
  w: number;
  dpr: number;
  face: Shape;
  covered: Shape;
  made: Map<string, string>;
}
let parts: Parts | undefined;
function partsFor(w: number): Parts {
  if (parts?.w !== w || parts.dpr !== devicePixelRatio) {
    parts = { w, dpr: devicePixelRatio, face: outline(w, 0, 1.5), covered: outline(w, 0), made: new Map() };
  }
  return parts;
}
function once({ made }: Parts, name: string, make: () => string): string {
  let part = made.get(name);
  if (part === undefined) made.set(name, (part = make()));
  return part;
}

/** What put() last wrote. */
const written = new WeakMap<HTMLElement, Map<string, string>>();

/**
 * Whether a value differs from the last one under this name; it then takes its place.
 * The shades of all stones are worked out anew when one stone leaves or comes back, but only a few change. To draw all of them again would take Firefox 0.2 s or more.
 */
function changed(el: HTMLElement, name: string, value: string): boolean {
  let values = written.get(el);
  if (!values) written.set(el, (values = new Map()));
  if (values.get(name) === value) return false;
  values.set(name, value);
  return true;
}

/** Sets a CSS property, if it changes. Empty removes it. */
function put(el: HTMLElement, name: string, value: string) {
  if (changed(el, name, value)) el.style.setProperty(name, value);
}

/**
 * Cuts the soft shadows of a stone to `clip`, or makes them whole again when it is empty.
 * It is set on the shadows themselves: as an inherited variable, a long path makes the browser style every part of every stone on its own.
 */
export function clipSoft(shadow: HTMLElement, clip: string) {
  for (const soft of shadow.querySelectorAll<HTMLElement>('.soft')) put(soft, 'clip-path', clip);
}

/** How much of a shade a lifted stone gets: it is only half a layer up. The same share as in table.css. */
const LIFTED = 2 / 3;

/** Where the visible part of a side starts, behind a rounded corner. */
const edgeOf = (w: number) => RADIUS * w * 0.6;

/**
 * A band along the slant through the points where x - y is `at`, like ambient occlusion: it starts softly `wide` px inside the side and gets steadily darker, up to as far behind the edge of the rounded corner.
 * `into` is 1 when x - y grows into the side, -1 when it shrinks. With `both`, it is darkest at `at` and fades to both sides.
 * On a lifted stone, a little of the part behind the corner shows too: it fades there as it does in front.
 */
function band(w: number, at: number, into: number, wide: number, dark: number, both: boolean, lifted: boolean): string {
  const edge = edgeOf(w);
  const most = lifted ? dark * LIFTED : dark;
  const stop = (share: number, s: number) => `rgba(0, 0, 0, ${px(most * share)}) calc(50% + ${px((into * (at - (w - RATIO * w) / 2) + s) / Math.SQRT2)}px)`;
  const [deep, long] = both ? [0, edge + wide] : [edge - wide, 2 * wide];
  const back = Math.min(-RADIUS * w, deep);
  const fade = [[1, 0], [0.65, 0.25], [0.35, 0.5], [0.12, 0.75], [0, 1]];
  const behind = both || lifted ? fade.map(([share, s]) => stop(share, deep - long * s)).reverse() : [stop(0, back), stop(1, back)];
  const stops = [...behind, ...fade.map(([share, s]) => stop(share, deep + long * s))];
  return `linear-gradient(${into > 0 ? 45 : 225}deg, ${stops.join()})`;
}

/**
 * Shades the corners of a stone's side (--crease), where it meets other stones of its layer. Each side is looked at in two halves, the length of the grid's steps.
 * At both ends of a half that shows, the next stone either lies level with this one or sticks out beside the side:
 * - level: the gap between the two rounded corners is dark, and so are the first 2 to 3 px of the side after it;
 * - sticking out at the left or upper end: the two sides meet in an inner corner, and both are darker there, the bottom side more.
 * A stone that starts in the middle of a side shades it like a level one, from the gap at its rounded corner on.
 * A stone that only touches the lower right corner shades both sides from there on.
 * The shades are bands along the slant of the sides, so they run on down a pile by themselves. The shade is clipped to the side (--ring).
 * They lie on the same slant on a lifted stone, as it moves along it. The other stones reach only half way up its side, so there the shades end (--fade): they stay down where they are at rest, only lighter.
 */
function crease(p: Piece, own: Omit<Lying, 'z'>, me: Rest | undefined, stones: readonly Rest[], w: number) {
  const shades: string[] = [];
  const shared = partsFor(w);
  const [r, h] = [RADIUS * w, RATIO * w];
  if (me) {
    const lifted = me.layer !== own.layer;
    const near = stones.filter((o) => o.layer === me.layer && Math.abs(o.left - me.left) < 1.5 * w && Math.abs(o.top - me.top) < 1.5 * h);
    /** The stone of this layer that lies at a point, at most a quarter of a stone beside this one. */
    const stoneAt = (x: number, y: number) =>
      near.find((o) => {
        const dx = x - (o.left - me.left);
        const dy = y - (o.top - me.top);
        return dx > 0 && dx < w && dy > 0 && dy < h;
      });
    const add = (at: number, into: number, wide: number, dark: number, both = false) =>
      shades.push(once(shared, `band ${at} ${into} ${wide} ${dark} ${both} ${lifted}`, () => band(w, at, into, wide, dark, both, lifted)));
    for (const bottom of [true, false]) {
      const half = (bottom ? w : h) / 2;
      /** The stone at half `i` of the side: beside it, or level with this stone. */
      const cell = (i: number, beside: boolean) => {
        const [along, across] = [(i + 0.5) * half, (beside ? 0.25 : -0.25) * w];
        return bottom ? stoneAt(along, h + across) : stoneAt(w + across, along);
      };
      for (const i of [0, 1]) {
        const here = cell(i, true);
        for (const step of [-1, 1]) {
          const next = i + step;
          const out = cell(next, true);
          const level = (next < 0 || next > 1) && cell(next, false);
          if (!out && !level) continue;
          // A hidden half still shows in the gap between rounded corners: in the middle where two stones meet, and at the ends next to a level stone.
          if (here && (next === 0 || (next === 1 ? out === here : !level))) continue;
          const end = (step > 0 ? i + 1 : i) * half;
          const at = bottom ? end - h : w - end;
          const into = bottom ? -step : step;
          // At the lower right corner, both sides are hidden: one band for the two.
          if (here && next > 1) {
            if (bottom) add(at, into, edgeOf(w), 0.7, true);
          } else if (step < 0 && out) {
            // Where only the rounded corners of the two stones meet, there is a gap between them: the shade starts at the edge of the side, and reaches a tenth of a stone.
            if (next < 0 && !level) add(at + into * 0.05 * w, into, 0.05 * w, 0.6);
            else add(at, into, r * (bottom ? 2.2 : 1.5), bottom ? 0.95 : 0.6);
          } else if (level || next === 1) add(at, into, step > 0 ? r : 3, step > 0 ? 0.6 : 0.5);
        }
      }
    }
    // A stone that meets the lower right corner diagonally: the shade starts at that corner and reaches a fifth of a stone along both sides.
    // Not next to a higher pile, which throws its shadow there. Between two stones beside the sides, the corner has its shade already.
    const higher = stones.some((o) => o.layer === me.layer + me.pile + 1 && diagonal(o, me, w));
    if (!higher && near.some((o) => diagonal(o, me, w)) && !(stoneAt(0.75 * w, h + 0.25 * w) && stoneAt(1.25 * w, 0.75 * h))) {
      add(w - h, 1, 0.2 * w - edgeOf(w), 0.45, true);
    }
  }
  if (shades.length === 0) {
    put(p.el, '--crease', '');
    return;
  }
  put(p.el, '--fade', me && me.layer !== own.layer ? once(shared, 'fade', () => fadeAbove(w, me.left - own.left)) : '');
  // The side: between the outline of the whole stone and that of the face.
  const ground = me && me.layer === own.layer ? groundOf(me, stones, w) : ALL_GROUND;
  put(p.el, '--ring', once(shared, `ring ${ground}`, () => `path(evenodd, "${pathOf(whole(w, ground, 0.6))}${pathOf(outline(w, 0))}")`));
  put(p.el, '--crease', shades.join());
}

/** A mask that hides what lies on a lifted stone's side above the outline its face has at rest, `up` px right and down of it now. Softly, or it would be a line along the side. */
function fadeAbove(w: number, up: number): string {
  const r = RADIUS * w;
  const [x, y] = [w - r + up, RATIO * w - r + up];
  const stops = `transparent ${px(r - 0.4 * up)}px, #000 ${px(r + 0.1 * up)}px`;
  // Straight along the two sides, and round the corner between them.
  return [
    `linear-gradient(to right, ${stops}) ${px(x)}px 0 / 100% ${px(y)}px`,
    `linear-gradient(to bottom, ${stops}) 0 ${px(y)}px / ${px(x)}px 100%`,
    `radial-gradient(circle at 0 0, ${stops}) ${px(x)}px ${px(y)}px / 100% 100%`,
  ].map((part) => `${part} no-repeat`).join();
}

const ALL_GROUND: readonly boolean[] = [true, true, true, true];

/** What groundOf found for the stones at rest. */
const grounds = new WeakMap<Rest, readonly boolean[]>();

/**
 * Where a resting stone has ground beside it. In a pile it has none: the side goes on in that of the stone below.
 * The table is ground everywhere, a face where a stone one layer below reaches further out.
 * Each side is looked at in two halves, as in crease, from the upper end of the right side to the left end of the bottom side.
 */
function groundOf(s: Rest, stones: readonly Rest[], w: number): readonly boolean[] {
  if (s.layer === 0) return ALL_GROUND;
  let ground = grounds.get(s);
  if (!ground) {
    const h = RATIO * w;
    /** Whether a stone of a layer lies at a point beside this one. */
    const covered = (layer: number, x: number, y: number) =>
      stones.some((o) => {
        if (o.layer !== layer) return false;
        const [dx, dy] = [across(o, s, w), down(o, s, w)];
        return x > dx && x < dx + w && y > dy && y < dy + h;
      });
    const beside: Point[] = [[1.25 * w, h / 4], [1.25 * w, (3 * h) / 4], [(3 * w) / 4, h + w / 4], [w / 4, h + w / 4]];
    const hidden = beside.map(([x, y]) => covered(s.layer, x, y));
    const open = beside.map(([x, y], i) => !hidden[i] && covered(s.layer - 1, x, y));
    // Next to a hidden half, the ground goes on up to the stone that hides it.
    ground = open.map((on, i) => on || (hidden[i] && open[i ^ 1]));
    grounds.set(s, ground);
  }
  return ground;
}

/**
 * Lets a shade climb up a stone's side from the ground (--climbs, see .stone::before in table.css), and leaves it out where there is no ground (--ground).
 * There, the stone has a dark line under its side instead (--line, see .tight::after).
 * All halves of the sides are one gradient along the slant, which runs round the lower right corner.
 * A lifted stone stands over the one it lay on, so it has the lighter shade everywhere.
 */
function climb(p: Piece, own: Omit<Lying, 'z'>, me: Rest | undefined, stones: readonly Rest[], w: number) {
  const h = RATIO * w;
  const lifted = !!me && me.layer !== own.layer;
  const ground = me && !lifted ? groundOf(me, stones, w) : ALL_GROUND;
  const none = !ground.includes(true);
  const all = !ground.includes(false);
  // Where x - y is on the slants between the halves. The shade ends softly there, over the length of a rounded corner to both sides.
  const along = (dark: (on: boolean) => number) => {
    const stops = [w - h / 2, w - h, w / 2 - h].flatMap((at, i) =>
      [RADIUS * w, -RADIUS * w].map((s, k) => `rgba(0, 0, 0, ${px(dark(ground[i + k]))}) calc(50% + ${px(((w - h) / 2 - at - s) / Math.SQRT2)}px)`),
    );
    return `linear-gradient(225deg, ${stops.join()})`;
  };
  put(p.el, '--climbs', none ? '' : "''");
  put(p.shadow, '--lined', all ? 'none' : '');
  put(p.el, '--ground', none || (all && !lifted) ? '' : along((on) => (on ? (lifted ? LIFTED : 1) : 0)));
  put(p.shadow, '--line', none || all ? '' : along((on) => (on ? 0 : 1)));
}

/**
 * Shades a stone beside its neighbours (.shade), where their own shadows do not reach it.
 * A resting stone: its side, in the corners with other piles (see shadesPile and shadesCorner). A lifted stone gets lighter shades, as it is only half a layer up:
 * - It is drawn over the soft shadows of the stones one layer up, so they are drawn on its face and side again.
 * - The stones of its own layer reach half way up its side. They shade the side along the line where they meet it, over the shades of its corners (see crease).
 * The shadow of a box is not drawn inside the box itself, so the box lies far to the left of the stone.
 */
function shadeOver(p: Piece, own: Omit<Lying, 'z'>, me: Rest | undefined, stones: readonly Rest[], w: number) {
  if (!me) {
    unshade(p);
    return;
  }
  const lifted = own.layer !== me.layer;
  const [h, e, away] = [RATIO * w, size(w).edge, 4 * w];
  const shared = partsFor(w);
  /** The outline of the stone where the box lies: see outline. */
  const path = (depth: number) => once(shared, `box ${depth}`, () => pathOf(outline(w, depth), away));
  const [wide, faceClose, close] = [0.35, 0.45, 0.6].map((dark) => `rgba(0, 0, 0, ${px(dark * (lifted ? LIFTED : 1))})`);
  const shades = (o: Rest, layer: number) =>
    lifted ? o.layer === layer && Math.abs(o.left - me.left) <= w + e + SHADE_PX && Math.abs(o.top - me.top) <= h + e + SHADE_PX : shadesPile(o, me, stones, w) || shadesCorner(o, me, w);
  // No further than the stone itself: the layer below has its own shade from there on.
  const ground = lifted ? ALL_GROUND : groundOf(me, stones, w);
  const side = [me.layer, once(shared, `box ${ground}`, () => pathOf(whole(w, ground), away)) + path(0)] as const;
  const drawn: { shadow: string; clip: string }[] = [];
  for (const [layer, clip] of lifted ? [[me.layer + 1, path(e)] as const, side] : [side]) {
    const shadows: string[] = [];
    for (const o of stones) {
      if (o.stone === me.stone || !shades(o, layer)) continue;
      // The face where it is on the screen, and the base as it lies beside the stone at rest: half a layer up, the stone still touches it.
      const face = `${px(o.left - own.left + away)}px ${px(o.top - own.top)}px`;
      const base = `${px(o.left - me.left + e + away)}px ${px(o.top - me.top + e)}px`;
      shadows.push(`${face} 14px 3px ${wide}`, `${base} 14px 3px ${wide}`, `${face} 5px 1px ${faceClose}`, `${base} 5px 2px ${close}`);
    }
    if (shadows.length > 0) drawn.push({ shadow: shadows.join(), clip: `path(evenodd, "${clip}")` });
  }
  if (!changed(p.el, 'shades', drawn.map((d) => d.shadow + d.clip).join())) return;
  p.el.querySelectorAll('.shade').forEach((shade) => shade.remove());
  for (const { shadow, clip } of drawn) {
    const shade = document.createElement('div');
    shade.className = 'shade';
    shade.style.left = `${-away}px`;
    shade.style.boxShadow = shadow;
    shade.style.clipPath = clip;
    p.el.querySelector('.body')!.append(shade);
  }
}

function unshade(p: Piece) {
  if (changed(p.el, 'shades', '')) p.el.querySelectorAll('.shade').forEach((shade) => shade.remove());
}

/** The soft shadows in table.css reach less than this beyond a stone and its side. */
const SHADE_PX = 20;

/** Darkens a stone's side by its layer (--dark-top to --dark, and data-depth for the pictures): `depth` layers below the highest one. */
export function darken(p: Piece, depth: number) {
  const dark = (d: number) => `${px(100 * (1 - (1 - DARKER) ** d))}%`;
  // A side starts as dark as the layer above it ends, so the gradient runs on down a stack.
  put(p.el, '--dark-top', dark(Math.max(depth - 1, 0)));
  put(p.el, '--dark', dark(depth));
  put(p.shadow, '--dark', dark(depth));
  const side = p.el.querySelector<HTMLElement>('.side')!;
  if (changed(side, 'depth', String(depth))) side.dataset.depth = String(depth);
}

/**
 * Darkens a stone's side (see darken), shades it beside its neighbours, and lets its soft shadows fall on the layer directly below only.
 * The lower layers get theirs from the stones that lie on them, so the shadows of a pile do not add up. The bottom layer shades the table.
 * A shadow leaves out the sides of the stones with others on them: a stack is flush, only the slight offset of its layers on the screen puts the lower sides beside the upper stone.
 * Where a neighbour does shade them, shadeOver draws that.
 */
export function shadeSides(p: Piece, own: Omit<Lying, 'z'>, stones: readonly Rest[], w: number) {
  const me = stones.find((s) => s.stone === own.stone);
  darken(p, me?.depth ?? 0);
  crease(p, own, me, stones, w);
  climb(p, own, me, stones, w);
  shadeOver(p, own, me, stones, w);
  const layer = me?.layer ?? 0;
  if (!me || layer === 0) {
    clipSoft(p.shadow, '');
    return;
  }
  const h = RATIO * w;
  const far = size(w).edge + SHADE_PX;
  const shared = partsFor(w);
  let path = '';
  for (const s of stones) {
    // A lifted stone lies one layer higher than its place: it also shades the stones beside it.
    if (s.stone === own.stone || s.layer < layer - 1 || s.layer >= own.layer) continue;
    const [dx, dy] = [s.left - own.left, s.top - own.top];
    if (Math.abs(dx) > w + far || Math.abs(dy) > h + far) continue;
    if (s.pile > 0 || shadesPile(me, s, stones, w)) {
      // With a stone right on top, its face only shows once that one is lifted. At its corners, the shadow would stick out between two piles as dark dots.
      const covered = stones.some((o) => o.layer === s.layer + 1 && Math.abs(across(o, s, w)) < 1 && Math.abs(down(o, s, w)) < 1);
      path += once(shared, `${covered ? 'covered' : 'face'} ${dx} ${dy}`, () => pathOf(covered ? shared.covered : shared.face, dx, dy));
      continue;
    }
    // In an inner corner, its side ends at the slant where that of the neighbouring pile starts, and that one gets no shadow.
    let [from, to] = [-Infinity, Infinity];
    const slant = w - 0.586 * RADIUS * w;
    for (const n of stones) {
      if (n.layer !== s.layer || n.pile === 0) continue;
      const [nx, ny] = [n.left - s.left, n.top - s.top];
      if (Math.abs(nx - w) < 1.5 && ny < h / 4 && ny > -h - 1.5) to = Math.min(to, nx - ny - h + w - slant);
      if (Math.abs(ny - h) < 1.5 && nx < w / 4 && nx > -w - 1.5) from = Math.max(from, nx - ny + slant);
    }
    const ground = groundOf(s, stones, w);
    path += once(shared, `whole ${dx} ${dy} ${from} ${to} ${ground}`, () => {
      const all = whole(w, ground, 1.5);
      if (from === -Infinity && to === Infinity) return pathOf(all, dx, dy);
      const side = between(all, from, to);
      return pathOf(shared.face, dx, dy) + (side.length > 0 ? pathOf(side, dx, dy) : '');
    });
  }
  clipSoft(p.shadow, `path("${path}")`);
}

/** Takes the shades of its neighbours off a stone. */
export function bare(p: Piece) {
  put(p.el, '--crease', '');
  unshade(p);
}

/** Makes the soft shadow of a stone whole again and takes the shade of its neighbours off its side, for a stone that leaves its place. */
export function uncut(p: Piece) {
  bare(p);
  clipSoft(p.shadow, '');
}
