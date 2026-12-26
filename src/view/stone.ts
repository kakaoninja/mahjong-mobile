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

/** A resting stone with how many stones are piled on it, and how many layers it lies below the top one. */
export interface Rest extends Lying {
  pile: number;
  depth: number;
}

/** The face of a stone at 0, 0, swept right and down by `depth`: with 0 the face alone, otherwise with the side. */
function outline(w: number, depth: number): Shape {
  const r = RADIUS * w;
  const h = RATIO * w;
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

/** Works out what the shades of the stones follow from. `w` is the stone width in px, `top` the highest layer. */
export function atRest(stones: readonly Lying[], w: number, top: number): Rest[] {
  const piled = piles(stones, w);
  return stones.map((s, i) => ({ ...s, pile: piled[i], depth: top - s.layer }));
}

const px = (n: number) => Math.round(n * 100) / 100;

/**
 * Cuts the soft shadows of a stone to `clip`, or makes them whole again when it is empty.
 * It is set on the shadows themselves: as an inherited variable, a long path makes the browser style every part of every stone on its own.
 */
export function clipSoft(shadow: HTMLElement, clip: string) {
  for (const soft of shadow.querySelectorAll<HTMLElement>('.soft')) soft.style.clipPath = clip;
}

/**
 * Shades a stone's side round the corners of the neighbours that lie against it (--crease): the notch between two rounded corners would look flat otherwise.
 * Every notch gets the same shade once, centred where the corners would meet if they were not rounded, however many stones meet there.
 * In a pile, a higher neighbour can hide the notches further down. Its corners then shade the lower sides too, so that the shade runs on down the pile. The shade is clipped to the side and its outline (--ring).
 */
function crease(p: Piece, own: Omit<Lying, 'z'>, me: Rest | undefined, stones: readonly Rest[], w: number) {
  const notches: Point[] = [];
  const r = RADIUS * w;
  // A lifted stone lies against no other.
  if (me && me.left === own.left && me.top === own.top) {
    const [right, bottom] = [w + E * w, RATIO * w + E * w];
    for (const o of stones) {
      // The stones on top of this one lie in its own pile, those above its pile cast a soft shadow instead.
      const up = o.layer - me.layer;
      if (up < 0 || up > me.pile || o.z <= me.z) continue;
      // A higher neighbour only counts when it hides the notch at the bottom right corner of this stone.
      if (up > 0 && (o.left > me.left + w || o.left < me.left || o.top > me.top + RATIO * w || o.top < me.top)) continue;
      if (up > 0 && Math.abs(o.left + up * K * w - me.left) < w - 1 && Math.abs(o.top + up * K * w - me.top) < RATIO * w - 1) continue;
      for (const dx of [0, w]) {
        for (const dy of [0, RATIO * w]) {
          let [x, y] = [o.left + dx - me.left, o.top + dy - me.top];
          if (x < -1 || y < -1 || x > right || y > bottom) continue;
          // The hidden notch lies further right and down. Its shade shows where the higher neighbour meets the side: moved onto the side, it is as dark there.
          const shift = up * K * w;
          const [atRight, atBottom] = [up > 0 && Math.abs(x + shift - w) <= 1, up > 0 && Math.abs(y + shift - RATIO * w) <= 1];
          if (atRight && atBottom) notches.push([x, RATIO * w]);
          if (atRight) x = w;
          else if (atBottom) y = RATIO * w;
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
  const ring = [outline(w, E * w + 1), outline(w, 0)].map((shape) => `M${shape.map(([x, y]) => `${px(x)} ${px(y)}`).join('L')}Z`);
  p.el.style.setProperty('--ring', `path(evenodd, "${ring.join('')}")`);
  const shades = notches.map(([x, y]) => `radial-gradient(circle at ${px(x)}px ${px(y)}px, rgba(0, 0, 0, 0.45) ${px(r * 0.4)}px, transparent ${px(r * 1.8)}px)`);
  p.el.style.setProperty('--crease', shades.join());
}

/** The soft shadows in table.css reach less than this beyond a stone and its side. */
const SHADE_PX = 20;

/** Darkens a stone's side by its layer (--dark-top to --dark): `depth` layers below the highest one. */
export function darken(p: Piece, depth: number) {
  const dark = (d: number) => `${px(100 * (1 - (1 - DARKER) ** d))}%`;
  // A side starts as dark as the layer above it ends, so the gradient runs on down a stack.
  p.el.style.setProperty('--dark-top', dark(Math.max(depth - 1, 0)));
  p.el.style.setProperty('--dark', dark(depth));
  p.shadow.style.setProperty('--dark', dark(depth));
}

/**
 * Darkens a stone's side (see darken), shades it beside its neighbours, and lets its soft shadows fall on the layer directly below only.
 * The lower layers get theirs from the stones that lie on them, so the shadows of a pile do not add up. The bottom layer shades the table.
 * A shadow leaves out the sides of the stones with others on them: a stack is flush, only the slight offset of its layers on the screen puts the lower sides beside the upper stone.
 */
export function shadeSides(p: Piece, own: Omit<Lying, 'z'>, stones: readonly Rest[], w: number) {
  const me = stones.find((s) => s.stone === own.stone);
  darken(p, me?.depth ?? 0);
  crease(p, own, me, stones, w);
  const layer = me?.layer ?? 0;
  if (layer === 0) {
    clipSoft(p.shadow, '');
    return;
  }
  const h = RATIO * w;
  const far = E * w + SHADE_PX;
  const [face, whole] = [outline(w, 0), outline(w, E * w + 1)];
  let path = '';
  for (const s of stones) {
    // A lifted stone lies one layer higher than its place: it also shades the stones beside it.
    if (s.stone === own.stone || s.layer < layer - 1 || s.layer >= own.layer) continue;
    const [dx, dy] = [s.left - own.left, s.top - own.top];
    if (Math.abs(dx) > w + far || Math.abs(dy) > h + far) continue;
    path += `M${(s.pile > 0 ? face : whole).map(([x, y]) => `${px(x + dx)} ${px(y + dy)}`).join('L')}Z`;
  }
  clipSoft(p.shadow, `path("${path}")`);
}

/** Makes the soft shadow of a stone whole again and takes the shade of its neighbours off its side, for a stone that leaves its place. */
export function uncut(p: Piece) {
  p.el.style.removeProperty('--crease');
  clipSoft(p.shadow, '');
}
