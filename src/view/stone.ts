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

/**
 * The face of a stone at 0, 0, swept right and down by `depth`: with 0 the face alone, otherwise with the side.
 * With `less` px taken off the radius, its corners and slants reach 0.41 times as far further out. A clip for a shade needs that: ending right on the edge of the stone, it would leave light pixels there.
 */
function outline(w: number, depth: number, less = 0): Shape {
  const r = Math.max(RADIUS * w - less, 0);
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

/** How dark the gap between the rounded corners of stones is. */
const GAP = 0.45;

/** How much of a shade a lifted stone gets: it is only half a layer up. The same share as in table.css. */
const LIFTED = 2 / 3;

/**
 * Shades the corners of a stone's side (--crease), where it meets other stones of its layer. Each side is looked at in two halves, the length of the grid's steps.
 * At both ends of a half that shows, the next stone either lies level with this one or sticks out beside the side:
 * - level: the gap between the two rounded corners is dark, and so are the first 2 to 3 px of the side after it;
 * - sticking out at the left or upper end: the two sides meet in an inner corner, and both are darker there, the bottom side more.
 * The shades are bands along the slant of the sides, so they run on down a pile by themselves. The shade is clipped to the side and its outline (--ring).
 * A lifted stone gets other shades: see shadeLifted.
 */
function crease(p: Piece, own: Omit<Lying, 'z'>, me: Rest | undefined, stones: readonly Rest[], w: number) {
  const shades: string[] = [];
  const [r, h, e] = [RADIUS * w, RATIO * w, E * w];
  if (me && me.layer === own.layer) {
    const near = stones.filter((o) => o.layer === me.layer && Math.abs(o.left - me.left) < 3 * w && Math.abs(o.top - me.top) < 3 * h);
    /** The stone of this layer that lies at a point. */
    const stoneAt = (x: number, y: number) =>
      near.find((o) => {
        const [dx, dy] = [x - (o.left - me.left), y - (o.top - me.top)];
        return dx > 0 && dx < w && dy > 0 && dy < h;
      });
    /**
     * A band along the slant through the points where x - y is `at`, like ambient occlusion: it starts softly `wide` px inside the side and gets steadily darker, up to as far behind the edge of the rounded corner.
     * `into` is 1 when x - y grows into the side, -1 when it shrinks.
     */
    const band = (at: number, into: number, wide: number, dark: number) => {
      const stop = (share: number, s: number) => `rgba(0, 0, 0, ${px(dark * share)}) calc(50% + ${px((into * (at - (w - h) / 2) + s) / Math.SQRT2)}px)`;
      const edge = r * 0.6;
      const [deep, long] = [edge - wide, 2 * wide];
      const back = Math.min(-r, deep);
      const stops = [stop(0, back), stop(1, back), stop(1, deep), stop(0.65, deep + long / 4), stop(0.35, deep + long / 2), stop(0.12, deep + long * 0.75), stop(0, deep + long)];
      shades.push(`linear-gradient(${into > 0 ? 45 : 225}deg, ${stops.join()})`);
    };
    for (const bottom of [true, false]) {
      const half = (bottom ? w : h) / 2;
      /** The stone at half `i` of the side: beside it, or level with this stone. */
      const cell = (i: number, beside: boolean) => {
        const [along, across] = [(i + 0.5) * half, (beside ? 0.25 : -0.25) * w];
        return bottom ? stoneAt(along, h + across) : stoneAt(w + across, along);
      };
      for (const i of [0, 1]) {
        if (cell(i, true)) {
          // Hidden, but for the gaps between rounded corners: in the middle where two stones meet, and at the lower right corner of the stone when both its sides are hidden there. A band covers the others.
          const gap = (from: number, to: number) => {
            const [x, y, width, height] = bottom ? [from, h - r, to - from, r + e + 1] : [w - r, from, r + e + 1, to - from];
            shades.push(`linear-gradient(rgba(0, 0, 0, ${GAP}) 0 0) ${px(x)}px ${px(y)}px / ${px(width)}px ${px(height)}px no-repeat`);
          };
          if (i === 1 && cell(0, true) !== cell(1, true)) gap(half - (cell(0, true) ? r / 2 : 0), half + r / 2);
          if (i === 1 && bottom && stoneAt(w * 1.25, h - w * 0.25)) gap(w - r / 2, w + e + 1);
          continue;
        }
        for (const step of [-1, 1]) {
          const next = i + step;
          const out = cell(next, true);
          const level = (next < 0 || next > 1) && cell(next, false);
          if (!out && !level) continue;
          const end = (step > 0 ? i + 1 : i) * half;
          const at = bottom ? end - h : w - end;
          const into = bottom ? -step : step;
          if (step < 0 && out) band(at, into, r * (bottom ? 2.2 : 1.5), bottom ? 0.95 : 0.6);
          else if (level) band(at, into, step > 0 ? r : 3, step > 0 ? 0.7 : 0.5);
        }
      }
    }
  }
  if (shades.length === 0) {
    p.el.style.removeProperty('--crease');
    return;
  }
  const ring = [outline(w, e + 1, 0.6), outline(w, 0)].map((shape) => `M${shape.map(([x, y]) => `${px(x)} ${px(y)}`).join('L')}Z`);
  p.el.style.setProperty('--ring', `path(evenodd, "${ring.join('')}")`);
  p.el.style.setProperty('--crease', shades.join());
}

/**
 * Shades a lifted stone beside its neighbours (.shade), lighter than others, as it is only half a layer up:
 * - It is drawn over the soft shadows of the stones one layer up, so they are drawn on its face and side again.
 * - The stones of its own layer reach half way up its side. They shade the side along the line where they meet it.
 * The shadow of a box is not drawn inside the box itself, so the box lies far to the left of the stone.
 */
function shadeLifted(p: Piece, own: Omit<Lying, 'z'>, me: Rest | undefined, stones: readonly Rest[], w: number) {
  unshade(p);
  if (!me || own.layer === me.layer) return;
  const [h, e, away] = [RATIO * w, E * w, 4 * w];
  const path = (shape: Shape) => `M${shape.map(([x, y]) => `${px(x + away)} ${px(y)}`).join('L')}Z`;
  const [wide, close] = [0.35, 0.6].map((dark) => `rgba(0, 0, 0, ${px(dark * LIFTED)})`);
  const whole = path(outline(w, e));
  for (const [layer, clip] of [[me.layer + 1, whole], [me.layer, whole + path(outline(w, 0))]] as const) {
    const shadows: string[] = [];
    for (const o of stones) {
      if (o.stone === me.stone || o.layer !== layer || Math.abs(o.left - me.left) > w + e + SHADE_PX || Math.abs(o.top - me.top) > h + e + SHADE_PX) continue;
      // The face where it is on the screen, and the base as it lies beside the stone at rest: half a layer up, the stone still touches it.
      const face = `${px(o.left - own.left + away)}px ${px(o.top - own.top)}px`;
      const base = `${px(o.left - me.left + e + away)}px ${px(o.top - me.top + e)}px`;
      shadows.push(`${face} 14px 3px ${wide}`, `${base} 14px 3px ${wide}`, `${face} 5px 1px ${close}`, `${base} 5px 2px ${close}`);
    }
    if (shadows.length === 0) continue;
    const shade = document.createElement('div');
    shade.className = 'shade';
    shade.style.left = `${-away}px`;
    shade.style.boxShadow = shadows.join();
    shade.style.clipPath = `path(evenodd, "${clip}")`;
    p.el.querySelector('.body')!.append(shade);
  }
}

const unshade = (p: Piece) => p.el.querySelectorAll('.shade').forEach((shade) => shade.remove());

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
  shadeLifted(p, own, me, stones, w);
  const layer = me?.layer ?? 0;
  if (layer === 0) {
    clipSoft(p.shadow, '');
    return;
  }
  const h = RATIO * w;
  const far = E * w + SHADE_PX;
  const [face, whole] = [outline(w, 0, 1.5), outline(w, E * w + 1, 1.5)];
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

/** Takes the shades of its neighbours off a stone. */
export function bare(p: Piece) {
  p.el.style.removeProperty('--crease');
  unshade(p);
}

/** Makes the soft shadow of a stone whole again and takes the shade of its neighbours off its side, for a stone that leaves its place. */
export function uncut(p: Piece) {
  bare(p);
  clipSoft(p.shadow, '');
}
