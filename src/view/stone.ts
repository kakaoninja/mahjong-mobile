/** Layer offset: higher layers shift up and left, in stone widths. */
export const K = 0.09;
/** Visible stone edge on the right and bottom, in stone widths. */
export const E = 0.09;
/** Stone height per stone width. */
export const RATIO = 4 / 3;
/** Radius of a stone's corners as in table.css, in stone widths. */
export const RADIUS = 0.09;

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
  cast.append(tight);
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
  el.append(body);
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

/** The visible part of a stone's side, in convex pieces, and how many stones are piled on it. */
export interface VisibleSide extends Lying {
  pieces: Shape[];
  depth: number;
  /** Everything the pieces follow from. */
  key: string;
}

/** A stone's face, swept right and down by `depth`: with 0 the face alone, otherwise with the side. */
function outline({ left, top }: Lying, w: number, depth: number): Shape {
  const r = RADIUS * w;
  const h = RATIO * w;
  const points: Point[] = [];
  const arc = (x: number, y: number, from: number, to: number, shift: number) => {
    for (let a = from; a <= to; a += 22.5) {
      const t = (a * Math.PI) / 180;
      points.push([left + x + shift + r * Math.cos(t), top + y + shift + r * Math.sin(t)]);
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

/** What is left of a shape outside another one: every edge of `b` cuts off the part of `a` beyond it. */
function minus(a: Shape, b: Shape): Shape[] {
  const out: Shape[] = [];
  let rest = a;
  for (let i = 0; i < b.length; i++) {
    const [p, q] = [b[i], b[(i + 1) % b.length]];
    const beyond: Point[] = [];
    const within: Point[] = [];
    // Beyond the edge (< 0), within it (> 0), or on it: shapes often share an edge, so rounding errors count as on it.
    const side = ([x, y]: Point) => {
      const n = (q[0] - p[0]) * (y - p[1]) - (q[1] - p[1]) * (x - p[0]);
      return Math.abs(n) < 1e-6 ? 0 : n;
    };
    const sides = rest.map(side);
    if (!sides.some((n) => n < 0)) continue;
    if (!sides.some((n) => n > 0)) return [a];
    rest.forEach((c, k) => {
      const d = rest[(k + 1) % rest.length];
      const [sc, sd] = [sides[k], sides[(k + 1) % rest.length]];
      if (sc <= 0) beyond.push(c);
      if (sc >= 0) within.push(c);
      if (sc * sd < 0) {
        const t = sc / (sc - sd);
        const cut: Point = [c[0] + t * (d[0] - c[0]), c[1] + t * (d[1] - c[1])];
        beyond.push(cut);
        within.push(cut);
      }
    });
    out.push(beyond);
    rest = within;
  }
  return out;
}

/** For each stone, the height of the highest pile on top of it: 0 for a stone with nothing on it. */
function depths(stones: readonly Lying[], w: number): number[] {
  const depth = stones.map(() => 0);
  const order = stones.map((_, i) => i).sort((a, b) => stones[b].layer - stones[a].layer);
  // From the top layer down, so a stone's own depth is known before it counts for the stones under it.
  for (const i of order) {
    const s = stones[i];
    stones.forEach((o, k) => {
      // Without the shift of one layer (and with 1 px for rounding), stones that lie on each other overlap.
      const on = o.layer === s.layer + 1 && Math.abs(o.left + K * w - s.left) < w - 1 && Math.abs(o.top + K * w - s.top) < RATIO * w - 1;
      if (on) depth[i] = Math.max(depth[i], depth[k] + 1);
    });
  }
  return depth;
}

/** False when the shape is clear of the box of a whole stone (its side included) at `o`. */
function meets(shape: Shape, o: Lying, w: number, depth: number): boolean {
  const [right, bottom] = [o.left + w + depth, o.top + RATIO * w + depth];
  return (
    shape.some(([x]) => x > o.left) && shape.some(([x]) => x < right) && shape.some(([, y]) => y > o.top) && shape.some(([, y]) => y < bottom)
  );
}

/**
 * The sides of the stones that are not hidden by other stones, each with the 1 px outline round it. `w` is the stone width in px.
 * A move changes few of them, so all others are taken over from `before`, the last result.
 */
export function visibleSides(stones: readonly Lying[], w: number, before: readonly VisibleSide[] = []): VisibleSide[] {
  const depth = E * w + 1;
  const piled = depths(stones, w);
  const known = new Map(before.map((s) => [s.stone, s]));
  const highest = Math.max(...stones.map((s) => s.layer));
  return stones.map((s, i) => {
    const over = stones.filter((o) => o.z > s.z && Math.abs(o.left - s.left) < w + depth && Math.abs(o.top - s.top) < RATIO * w + depth);
    const key = `${w} ${s.layer < highest} ${[s, ...over].map((o) => `${o.left} ${o.top}`).join()}`;
    const last = known.get(s.stone);
    let pieces = last?.key === key ? last.pieces : [];
    // Nothing casts a shadow on the highest layer.
    if (last?.key !== key && s.layer < highest) {
      pieces = minus(outline(s, w, depth), outline(s, w, 0));
      for (const o of over) {
        if (pieces.length === 0) break;
        const cover = outline(o, w, depth);
        pieces = pieces.flatMap((piece) => (meets(piece, o, w, depth) ? minus(piece, cover) : [piece]));
      }
    }
    return { ...s, pieces, key, depth: piled[i] };
  });
}

const px = (n: number) => Math.round(n * 100) / 100;

/** What the soft shadow of a stone was last cut by. */
const cuts = new WeakMap<Piece, readonly unknown[]>();

/**
 * Shades a stone's side round the corners of the neighbours of its layer that lie against it (--crease):
 * the notch between two rounded corners would look flat otherwise. The shade is clipped to the side and its outline (--ring).
 */
function crease(p: Piece, own: Omit<Lying, 'z'>, sides: readonly VisibleSide[], w: number) {
  const me = sides.find((s) => s.stone === own.stone);
  const shades: string[] = [];
  // A lifted stone lies against no other.
  if (me && me.left === own.left && me.top === own.top) {
    const r = RADIUS * w;
    const [right, bottom] = [w + E * w, RATIO * w + E * w];
    for (const o of sides) {
      if (o.layer !== me.layer || o.z <= me.z) continue;
      for (const [dx, inX] of [[0, r], [w, -r]]) {
        for (const [dy, inY] of [[0, r], [RATIO * w, -r]]) {
          const [x, y] = [o.left + dx - me.left, o.top + dy - me.top];
          if (x < -1 || y < -1 || x > right || y > bottom) continue;
          shades.push(`radial-gradient(circle at ${px(x + inX)}px ${px(y + inY)}px, rgba(0, 0, 0, 0.42) ${px(r)}px, transparent ${px(r * 2.6)}px)`);
        }
      }
    }
  }
  if (shades.length === 0) {
    p.el.style.removeProperty('--crease');
    return;
  }
  const at = { stone: 0, left: 0, top: 0, layer: 0, z: 0 };
  const ring = [outline(at, w, E * w + 1), outline(at, w, 0)].map((shape) => `M${shape.map(([x, y]) => `${px(x)} ${px(y)}`).join('L')}Z`);
  p.el.style.setProperty('--ring', `path(evenodd, "${ring.join('')}")`);
  p.el.style.setProperty('--crease', shades.join());
}

/**
 * Darkens a stone's side by its depth in the stack (--depth) and beside its neighbours, and cuts the visible sides of all lower stones out of its soft shadow (--lit),
 * so that it only falls on faces and on the table.
 * A stack is flush: only the slight offset of its layers on the screen puts the lower sides beside the upper stone.
 */
export function shadeSides(p: Piece, own: Omit<Lying, 'z'>, sides: readonly VisibleSide[], w: number) {
  const depth = String(sides.find((s) => s.stone === own.stone)?.depth ?? 0);
  p.el.style.setProperty('--depth', depth);
  p.shadow.style.setProperty('--depth', depth);
  crease(p, own, sides, w);
  /** How far apart two stones are when the shadow of one cannot reach the other: the shadows in table.css reach less than 20 px beyond a stone. */
  const far = E * w + 20;
  const near = sides.filter(
    (s) => s.pieces.length > 0 && s.layer < own.layer && Math.abs(s.left - own.left) <= w + far && Math.abs(s.top - own.top) <= RATIO * w + far,
  );
  if (near.length === 0) {
    cuts.delete(p);
    p.shadow.style.removeProperty('--lit');
    return;
  }
  const cut = [own.left, own.top, w, ...near.map((s) => s.pieces)];
  const last = cuts.get(p);
  if (last && last.length === cut.length && cut.every((c, i) => c === last[i])) return;
  cuts.set(p, cut);
  let path = '';
  for (const s of near) {
    for (const piece of s.pieces) path += `M${piece.map(([x, y]) => `${px(x - own.left)} ${px(y - own.top)}`).join('L')}Z`;
  }
  p.shadow.style.setProperty('--lit', `path(evenodd, "M${-w} ${-w}H${3 * w}V${3 * w}H${-w}Z${path}")`);
}

/** Makes the soft shadow of a stone whole again and takes the shade of its neighbours off its side, for a stone that leaves its place. */
export function uncut(p: Piece) {
  p.el.style.removeProperty('--crease');
  cuts.delete(p);
  p.shadow.style.removeProperty('--lit');
}
