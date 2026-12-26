/** Layer offset: higher layers shift up and left, in stone widths. */
export const K = 0.09;
/** Visible stone edge on the right and bottom, in stone widths. */
export const E = 0.09;
/** Stone height per stone width. */
export const RATIO = 4 / 3;
/** Radius of a stone's corners as in table.css, in stone widths. */
export const RADIUS = 0.09;

/** How much of its brightness a stone's side loses for every layer it lies below the top one. A share of what is left, so that no stack turns black. */
const DARKER = 0.21;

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

/** The visible part of a stone's side, in convex pieces, how many stones are piled on it, and how many layers it lies below the top one. */
export interface VisibleSide extends Lying {
  pieces: Shape[];
  pile: number;
  depth: number;
  /** Everything the pieces follow from. */
  key: string;
}

/** A stone's face, swept right and down by `depth`: with 0 the face alone, otherwise with the side. `grow` px larger all round. */
function outline({ left, top }: Lying, w: number, depth: number, grow = 0): Shape {
  const r = RADIUS * w;
  const reach = r + grow;
  const h = RATIO * w;
  const points: Point[] = [];
  const arc = (x: number, y: number, from: number, to: number, shift: number) => {
    for (let a = from; a <= to; a += 22.5) {
      const t = (a * Math.PI) / 180;
      points.push([left + x + shift + reach * Math.cos(t), top + y + shift + reach * Math.sin(t)]);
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
function piles(stones: readonly Lying[], w: number): number[] {
  const pile = stones.map(() => 0);
  const order = stones.map((_, i) => i).sort((a, b) => stones[b].layer - stones[a].layer);
  // From the top layer down, so a stone's own pile is known before it counts for the stones under it.
  for (const i of order) {
    const s = stones[i];
    stones.forEach((o, k) => {
      // Without the shift of one layer (and with 1 px for rounding), stones that lie on each other overlap.
      const on = o.layer === s.layer + 1 && Math.abs(o.left + K * w - s.left) < w - 1 && Math.abs(o.top + K * w - s.top) < RATIO * w - 1;
      if (on) pile[i] = Math.max(pile[i], pile[k] + 1);
    });
  }
  return pile;
}

/** False when the shape is clear of the box of a whole stone (its side included) at `o`. */
function meets(shape: Shape, o: Lying, w: number, depth: number): boolean {
  const [right, bottom] = [o.left + w + depth, o.top + RATIO * w + depth];
  return (
    shape.some(([x]) => x > o.left) && shape.some(([x]) => x < right) && shape.some(([, y]) => y > o.top) && shape.some(([, y]) => y < bottom)
  );
}

/**
 * The sides of the stones that are not hidden by other stones, each with the 1 px outline round it. `w` is the stone width in px, `top` the highest layer.
 * A move changes few of them, so all others are taken over from `before`, the last result.
 */
export function visibleSides(stones: readonly Lying[], w: number, top: number, before: readonly VisibleSide[] = []): VisibleSide[] {
  const depth = E * w + 1;
  const piled = piles(stones, w);
  const known = new Map(before.map((s) => [s.stone, s]));
  return stones.map((s, i) => {
    const over = stones.filter((o) => o.z > s.z && Math.abs(o.left - s.left) < w + depth && Math.abs(o.top - s.top) < RATIO * w + depth);
    const key = `${w} ${[s, ...over].map((o) => `${o.left} ${o.top}`).join()}`;
    const last = known.get(s.stone);
    let pieces = last?.key === key ? last.pieces : [];
    if (last?.key !== key) {
      pieces = minus(outline(s, w, depth), outline(s, w, 0));
      for (const o of over) {
        if (pieces.length === 0) break;
        // The corners are drawn rounder than these shapes: a cut beside a neighbour must not reach its face, where it would show as a bright line.
        const cover = outline(o, w, depth, o.layer === s.layer ? 0.2 : 0);
        pieces = pieces.flatMap((piece) => (meets(piece, o, w, depth) ? minus(piece, cover) : [piece]));
      }
    }
    return { ...s, pieces, key, pile: piled[i], depth: top - s.layer };
  });
}

const px = (n: number) => Math.round(n * 10000) / 10000;

/** What the soft shadow of a stone was last cut by. */
const cuts = new WeakMap<Piece, readonly unknown[]>();

/**
 * Shades a stone's side round the corners of the neighbours that lie against it (--crease): the notch between two rounded corners would look flat otherwise.
 * Every notch gets the same shade once, centred where the corners would meet if they were not rounded, however many stones meet there.
 * In a pile, a higher neighbour can hide the notches further down. Its corners then shade the lower sides too, so that the shade runs on down the pile. The shade is clipped to the side and its outline (--ring).
 */
function crease(p: Piece, own: Omit<Lying, 'z'>, sides: readonly VisibleSide[], w: number) {
  const me = sides.find((s) => s.stone === own.stone);
  const notches: Point[] = [];
  const r = RADIUS * w;
  // A lifted stone lies against no other.
  if (me && me.left === own.left && me.top === own.top) {
    const [right, bottom] = [w + E * w, RATIO * w + E * w];
    for (const o of sides) {
      // The stones on top of this one lie in its own pile, those above its pile cast a soft shadow instead.
      const up = o.layer - me.layer;
      if (up < 0 || up > me.pile || o.z <= me.z) continue;
      // A higher neighbour only counts when it hides the notch at the bottom right corner of this stone.
      if (up > 0 && (o.left > me.left + w || o.left < me.left || o.top > me.top + RATIO * w || o.top < me.top)) continue;
      if (up > 0 && Math.abs(o.left + up * K * w - me.left) < w - 1 && Math.abs(o.top + up * K * w - me.top) < RATIO * w - 1) continue;
      for (const dx of [0, w]) {
        for (const dy of [0, RATIO * w]) {
          const [x, y] = [o.left + dx - me.left, o.top + dy - me.top];
          if (x < -1 || y < -1 || x > right || y > bottom) continue;
          // Corners that meet share one notch, and rounding to device pixels can put them up to 1 px apart.
          if (!notches.some(([nx, ny]) => Math.abs(nx - x) <= 1 && Math.abs(ny - y) <= 1)) notches.push([x, y]);
        }
      }
    }
  }
  if (notches.length === 0) {
    p.el.style.removeProperty('--crease');
    return;
  }
  const at = { stone: 0, left: 0, top: 0, layer: 0, z: 0 };
  const ring = [outline(at, w, E * w + 1), outline(at, w, 0)].map((shape) => `M${shape.map(([x, y]) => `${px(x)} ${px(y)}`).join('L')}Z`);
  p.el.style.setProperty('--ring', `path(evenodd, "${ring.join('')}")`);
  const shades = notches.map(([x, y]) => `radial-gradient(circle at ${px(x)}px ${px(y)}px, rgba(0, 0, 0, 0.45) ${px(r * 0.4)}px, transparent ${px(r * 1.8)}px)`);
  p.el.style.setProperty('--crease', shades.join());
}

/**
 * Darkens a stone's side by its layer (--dark-top to --dark) and beside its neighbours, and cuts sides of lower stones out of its soft shadow (--lit):
 * those of every pile at least as high as the stone, its own among them. The outlines in its own layer lie among the shadows, so they are cut out too.
 * On lower piles beside it, the shadow falls on faces and sides alike.
 * A stack is flush: only the slight offset of its layers on the screen puts the lower sides beside the upper stone.
 */
export function shadeSides(p: Piece, own: Omit<Lying, 'z'>, sides: readonly VisibleSide[], w: number) {
  const depth = sides.find((s) => s.stone === own.stone)?.depth ?? 0;
  const dark = (d: number) => `${px(100 * (1 - (1 - DARKER) ** d))}%`;
  // A side starts as dark as the layer above it ends, so the gradient runs on down a stack.
  p.el.style.setProperty('--dark-top', dark(Math.max(depth - 1, 0)));
  p.el.style.setProperty('--dark', dark(depth));
  p.shadow.style.setProperty('--dark', dark(depth));
  crease(p, own, sides, w);
  /** How far apart two stones are when the shadow of one cannot reach the other: the shadows in table.css reach less than 20 px beyond a stone. */
  const far = E * w + 20;
  const near = sides.filter(
    (s) =>
      s.pieces.length > 0 && s.stone !== own.stone && s.layer <= own.layer && s.layer + s.pile >= own.layer && Math.abs(s.left - own.left) <= w + far && Math.abs(s.top - own.top) <= RATIO * w + far,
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

/** The shades of a stone that depend on its neighbours: the notches on its side and the cuts in its soft shadow. */
export interface Shades {
  crease: string;
  lit: string;
}

export function shadesOf(p: Piece): Shades {
  return { crease: p.el.style.getPropertyValue('--crease'), lit: p.shadow.style.getPropertyValue('--lit') };
}

/** Lets the shades that a stone has got since `old` come in gradually: what it showed before lies over them and fades. It moves with the stone. */
export function fadeShades(p: Piece, old: Shades, ms: number, easing: string) {
  const now = shadesOf(p);
  const fade = (over: HTMLElement, into: HTMLElement) => {
    into.append(over);
    over.animate([{ opacity: 1 }, { opacity: 0 }], { duration: ms, easing, fill: 'forwards' });
    window.setTimeout(() => over.remove(), ms);
  };
  if (now.crease !== old.crease) {
    // The side and its outline with the old notches.
    const over = document.createElement('div');
    over.className = 'was';
    over.append(p.el.querySelector('.body')!.cloneNode(false));
    over.style.setProperty('--crease', old.crease || 'none');
    fade(over, p.el);
  }
  if (now.lit !== old.lit) {
    // The soft shadow, only where one of the two is cut: together, even-odd, the cuts are where they differ.
    const holes = (lit: string) => lit.slice(lit.indexOf('Z') + 1, -2);
    const over = p.shadow.querySelector('.cast')!.cloneNode(true) as HTMLElement;
    over.style.setProperty('--lit', `path(evenodd, "M0 0Z${old.lit && holes(old.lit)}${now.lit && holes(now.lit)}")`);
    over.style.setProperty('--cut', 'inset(100%)');
    fade(over, p.shadow);
  }
}
