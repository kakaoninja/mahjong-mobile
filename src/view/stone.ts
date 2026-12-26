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

/** How far a stone lies right of and below another one, without the shift of their layers on the screen. */
function offset(a: Lying, b: Lying, w: number): Point {
  const shift = K * w * (a.layer - b.layer);
  return [a.left - b.left + shift, a.top - b.top + shift];
}

/** Whether a stone lies on another one, at least with a part of it. 1 px is for rounding. */
function liesOn(upper: Lying, lower: Lying, w: number): boolean {
  if (upper.layer !== lower.layer + 1) return false;
  const [dx, dy] = offset(upper, lower, w);
  return Math.abs(dx) < w - 1 && Math.abs(dy) < RATIO * w - 1;
}

/**
 * Whether a stone, of any layer, sticks out at the right end of another stone's bottom side, or at the lower end of its right side:
 * a whole stone further one way and half a stone the other way. In line with it, their sides would be one flat wall.
 * At the other ends, the sides have a band of crease.
 */
function cornered(o: Lying, s: Lying, w: number): boolean {
  const [dx, dy] = offset(o, s, w);
  const [x, y] = [dx / w, dy / (RATIO * w)];
  const [near, far] = [Math.min(x, y), Math.max(x, y)];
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

/**
 * Shades the corners of a stone's side (--crease), where it meets other stones of its layer. Each side is looked at in two halves, the length of the grid's steps.
 * At both ends of a half that shows, the next stone either lies level with this one or sticks out beside the side:
 * - level: the gap between the two rounded corners is dark, and the shade fades out from the seam over both sides alike;
 * - sticking out at the left or upper end: the two sides meet in an inner corner, and both are darker there, the bottom side more.
 * A stone that starts in the middle of a side shades it like a level one, from the gap at its rounded corner on.
 * The shades are bands along the slant of the sides, so they run on down a pile by themselves. The shade is clipped to the side and its outline (--ring).
 * They lie on the same slant on a lifted stone, as it moves along it. There they are lighter, and shadeOver adds more shades.
 * The other stones reach only half way up its side, so there the shades end (--fade).
 */
function crease(p: Piece, own: Omit<Lying, 'z'>, me: Rest | undefined, stones: readonly Rest[], w: number) {
  const shades: string[] = [];
  const [r, h, e] = [RADIUS * w, RATIO * w, E * w];
  if (me) {
    const lifted = me.layer !== own.layer;
    const near = stones.filter((o) => o.layer === me.layer && Math.abs(o.left - me.left) < 3 * w && Math.abs(o.top - me.top) < 3 * h);
    /** Where the visible part of a side starts, behind a rounded corner. */
    const edge = r * 0.6;
    /** The stone of this layer that lies at a point. */
    const stoneAt = (x: number, y: number) =>
      near.find((o) => {
        const [dx, dy] = [x - (o.left - me.left), y - (o.top - me.top)];
        return dx > 0 && dx < w && dy > 0 && dy < h;
      });
    /**
     * A band along the slant through the points where x - y is `at`, like ambient occlusion: it starts softly `wide` px inside the side and gets steadily darker, up to as far behind the edge of the rounded corner.
     * `into` is 1 when x - y grows into the side, -1 when it shrinks. With `both`, it is darkest at `at` and fades to both sides.
     * So it does on a lifted stone, where the part behind the corner shows too: there it fades slowly, into the shade along the neighbour.
     */
    const band = (at: number, into: number, wide: number, dark: number, both = lifted) => {
      if (lifted) dark *= LIFTED;
      const stop = (share: number, s: number) => `rgba(0, 0, 0, ${px(dark * share)}) calc(50% + ${px((into * (at - (w - h) / 2) + s) / Math.SQRT2)}px)`;
      const [deep, long] = both ? [0, edge + wide] : [edge - wide, 2 * wide];
      const back = Math.min(-r, deep);
      const slow = lifted ? 2.5 * long : long;
      const fade = [[1, 0], [0.65, 0.25], [0.35, 0.5], [0.12, 0.75], [0, 1]];
      const behind = both ? fade.map(([share, s]) => stop(share, deep - slow * s)).reverse() : [stop(0, back), stop(1, back)];
      const stops = [...behind, ...fade.map(([share, s]) => stop(share, deep + long * s))];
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
            if (bottom) band(at, into, edge, 0.7, true);
          } else if (step < 0 && out) band(at, into, r * (bottom ? 2.2 : 1.5), bottom ? 0.95 : 0.6);
          else if (step > 0 && (level || next === 1)) band(at, into, r, 0.7);
          else if (level) {
            // The same shade, mirrored at the seam, which lies `edge` px before `at` on the other side and as far behind it on this one.
            // Smaller and lighter on the bottom side: the one before the seam gets brighter there, as its own shade (--short) ends at that corner.
            const wide = bottom ? 0.8 * r : r;
            band(at + into * (wide + 0.2 * r), into, wide, bottom ? 0.5 : 0.7, false);
          }
        }
      }
    }
  }
  if (shades.length === 0) {
    put(p.el, '--crease', '');
    return;
  }
  // From the face down to where the faces of the other stones meet the side. Softly, or it would be a line along the side.
  const up = me ? me.left - own.left : 0;
  const fade = (to: string, from: number) => `linear-gradient(to ${to}, transparent ${px(from + up * 0.5)}px, #000 ${px(from + up * 1.1)}px)`;
  put(p.el, '--fade', up > 0 ? `${fade('right', w)}, ${fade('bottom', RATIO * w)}` : '');
  // Browsers draw a stone in whole pixels, so its edges lie a bit off its size. The clip has to end right there, or a light or dark line shows between the layers of a pile.
  // Firefox rounds where the outline ends, the others round the stone and add the outline.
  const whole = CSS.supports('-moz-appearance', 'none');
  const ring = [e + 1, 0].map((depth) => {
    const off = (size: number) => (whole ? snap(size + depth) - depth : snap(size)) - size;
    const [dx, dy] = [off(w), off(h)];
    return `M${outline(w, depth, depth && 1.5).map(([x, y]) => `${px(x > w / 2 ? x + dx : x)} ${px(y > h / 2 ? y + dy : y)}`).join('L')}Z`;
  });
  put(p.el, '--ring', `path(evenodd, "${ring.join('')}")`);
  put(p.el, '--crease', shades.join());
}

/**
 * Shades a stone beside its neighbours (.shade), where their own shadows do not reach it.
 * A resting stone in a pile: its side, in the corners with other piles (see shadesPile). A lifted stone gets lighter shades, as it is only half a layer up:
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
  const [h, e, away] = [RATIO * w, E * w, 4 * w];
  const path = (shape: Shape) => `M${shape.map(([x, y]) => `${px(x + away)} ${px(y)}`).join('L')}Z`;
  const [wide, faceClose, close] = [0.35, 0.45, 0.6].map((dark) => `rgba(0, 0, 0, ${px(dark * (lifted ? LIFTED : 1))})`);
  const shades = (o: Rest, layer: number) =>
    lifted ? o.layer === layer && Math.abs(o.left - me.left) <= w + e + SHADE_PX && Math.abs(o.top - me.top) <= h + e + SHADE_PX : shadesPile(o, me, stones, w);
  // At rest up to the middle of the pixel after the outline, or a light line would stay between the layers.
  const side = [me.layer, path(outline(w, lifted ? e : e + 1.5)) + path(outline(w, 0))] as const;
  const drawn: { shadow: string; clip: string }[] = [];
  for (const [layer, clip] of lifted ? [[me.layer + 1, path(outline(w, e))] as const, side] : [side]) {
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

/** Darkens a stone's side by its layer (--dark-top to --dark): `depth` layers below the highest one. */
export function darken(p: Piece, depth: number) {
  const dark = (d: number) => `${px(100 * (1 - (1 - DARKER) ** d))}%`;
  // A side starts as dark as the layer above it ends, so the gradient runs on down a stack.
  put(p.el, '--dark-top', dark(Math.max(depth - 1, 0)));
  put(p.el, '--dark', dark(depth));
  put(p.shadow, '--dark', dark(depth));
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
  shadeOver(p, own, me, stones, w);
  const layer = me?.layer ?? 0;
  if (!me || layer === 0) {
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
    path += `M${(s.pile > 0 || shadesPile(me, s, stones, w) ? face : whole).map(([x, y]) => `${px(x + dx)} ${px(y + dy)}`).join('L')}Z`;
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
