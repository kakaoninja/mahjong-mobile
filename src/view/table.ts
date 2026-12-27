import './table.css';
import '../art/backs';
import { faceUrls } from '../art/faces';
import { canTap, fallOrder } from '../game/rules';
import type { Deal, GameEvent, GameState, MoveResult, Position } from '../game/types';
import { createPictures } from './pictures';
import { E, K, RADIUS, RATIO, type Piece, type Rest, type Side, atRest, bare, clipSoft, createPiece, darken, drop, footprint, layer, shadeSides, size, snap, style, translate, uncut } from './stone';

export interface Table {
  /** Draws a state from scratch, without animation. With `flying`, flyIn() follows, which then draws the shades. */
  show(state: GameState, flying?: boolean): void;
  /** Animates from the current state to the result of a move. Returns the ms until the last animation of this and earlier moves has finished. */
  play(result: MoveResult): number;
  /** A lost game: after the last glide, all stones fall off the screen. Returns the ms until the last one is gone. */
  fall(): number;
  /** A new game: every stone flies in from a random direction, most at once and the last ones one by one. Blocks input until all have landed. Call after show(). */
  flyIn(): void;
}

/** Thickness of a stone, in stone widths. Seen from almost above, only its edge shows of the thickness. */
const THICK = 0.2;
/** How far a turning stone is shifted per depth when it stands on its edge. More would slant it visibly. */
const TURN_SHIFT = 0.225;
/** Holder slot pitch, in stone widths. */
const PITCH = 1.1;
const HOLDER_WIDTH = 3 * PITCH + 1;
/** px kept free around the table, and between holder and board. */
const MARGIN = 8;
const GAP = 14;
/** px at the top of the screen where the holder must not reach: 44 px menu button plus a gap. */
const CORNER = 52;
const PEEK_PX = 8;
/** Up to this time and this way (in stone widths), a press that moves further than that is still a tap. */
const DEAD_MS = 150;
const DEAD_WAY = 0.5;
/** Length of an animation in ms, unless it follows from the distance. */
export const MS = 300;
/** Most animations start fast and settle softly. */
const EASE = 'cubic-bezier(0.22, 1, 0.36, 1)';
/** A released stone never gets slower than this on its way back, in stone widths per ms: the end of EASE would creep. */
const RETURN_SPEED = 0.002;
/** The transition of a released stone over `way` stone widths: EASE over MS, until that would be slower than RETURN_SPEED. From there it keeps that speed, so it arrives earlier. */
function returnTiming(way: number): { ms: number; easing: string } {
  const slowest = RETURN_SPEED / way;
  const points: { ms: number; share: number }[] = [];
  let [ms, share] = [0, 0];
  // The points of EASE and its speed there, along the parameter of the Bezier curve.
  for (let i = 0; i < 50; i++) {
    const [s, r] = [i / 50, 1 - i / 50];
    const speed = (3 * r * r) / (MS * (3 * 0.22 * r * r + 6 * (0.36 - 0.22) * r * s + 3 * (1 - 0.36) * s * s));
    ms = MS * (3 * 0.22 * r * r * s + 3 * 0.36 * r * s * s + s ** 3);
    share = 1 - r ** 3;
    points.push({ ms, share });
    if (speed <= slowest) break;
  }
  const total = ms + (1 - share) / slowest;
  const stops = points.slice(1).map((p) => `${p.share.toFixed(4)} ${((100 * p.ms) / total).toFixed(2)}%`);
  return { ms: total, easing: `linear(${['0', ...stops, '1'].join()})` };
}
/** A glide to the holder eases in and out. */
const IN_OUT_EASE = 'cubic-bezier(0.45, 0, 0.55, 1)';
/** A flip eases out gently. With EASE it would be past its side after two or three frames. */
const FLIP_EASE = 'ease-out';
/** A glide takes longer for a longer way, but less than in proportion: ms for one stone width, times the square root of the widths. */
const GLIDE_MS = 120;
const glideTime = (from: Pixel, to: Pixel, g: Geo) => GLIDE_MS * Math.sqrt(Math.hypot(to.left - from.left, to.top - from.top) / g.w);
/** Shelf: both stones of a pair rest this long in their slots before they clank. */
const HOLD_MS = 50;
/** Shelf: a pair speeds up until it touches, so that it clanks. */
const CLANK_EASE = 'cubic-bezier(0.55, 0, 1, 0.45)';
/**
 * Classic: the approach speeds up until it clanks, hardest at the start. With these x values the curve is a plain cubic of the time:
 * the acceleration falls evenly from 2.6 to 0.8 way / time². A last y of 1/3 would keep it constant, 1/2 would let it reach 0.
 */
const APPROACH_EASE = 'cubic-bezier(0.3333, 0, 0.6667, 0.4333)';
/** After the clank, the stones bounce off with a gentle ease-out. With EASE they would jump apart and be gone at once. */
const BOUNCE_EASE = 'ease-out';
/** The fade eases in, so the stones stay visible as they bounce, then go. In every mode. */
const FADE_EASE = 'ease-in';
/** A stone turns over faster than the other animations. */
const FLIP_MS = 200;
/** A pair always moves together at the same speed, so the time follows from the distance: MS from the first to the last slot, less for nearer slots. */
const meetTime = (slotsApart: number) => (MS * (slotsApart * PITCH - 1)) / (3 * PITCH - 1);
/** Gap between the two stones after the clank, in stone widths. Each stone bounces off by half of it: Classic scales this from 1x to 2x (see clankPlan). */
const CLANK_GAP = 0.2;
/** Classic: a selected stone lifts by half a layer in this time. */
const LIFT_MS = 100;
/** So many stones of a new game are shaded per frame while they fly in. All at once would block the page for many frames on a phone. */
const SHADED_PER_FRAME = 12;
/** One frame, in ms. */
const FRAME_MS = 1000 / 60;
/** At most so long before a released stone lands, its shades are drawn: see drawMs. */
const MAX_LEAD_MS = 100;
/** Classic: a lifted stone and its shadow are drawn one layer higher, over the stones of its own layer and the side edges of those above. See liftedClip. */
const LIFT_Z = 1000;
/** Classic: how far a lifted stone moves up and left, in px: half a layer, and the 1 px outline that would hide a part of it. */
const liftOf = (g: Geo) => (K / 2) * g.w + 1;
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
const FALL_EASE = 'cubic-bezier(0.333, 0, 0.667, 0)';
/** The fall in reverse: a new game's stones fly in fast and land softly, the mirror of the fall. */
const FLY_EASE = 'cubic-bezier(0.333, 1, 0.667, 1)';
/** In the stack, neighbours cover a stone's outline and tight shadow. Apart they would show as a dark line, so they fade while the stone has hardly moved. */
const LOOSEN_MS = 150;
/** The number of fallen stones doubles in this time. */
const FALL_DOUBLING_MS = 250;
/** Z-indexes: a layer is 1000 (x + y within it is at most 28 for a 7x9 board), and the holder, leaving and peeked stones lie above 100 layers. */
const HOLDER_Z = 100000;
const LEAVING_Z = 200000;
const PEEK_Z = 300000;
/** A released stone glides back over all others, but under a stone that is being peeked meanwhile. */
const RETURN_Z = PEEK_Z - 2;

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

/** One keyframe of a leaving stone: where it is at `ms`, and the easing up to the next keyframe. */
interface Step extends Pixel {
  ms: number;
  easing: string;
}

const stepAt = (ms: number, px: Pixel, easing = EASE): Step => ({ ms, left: px.left, top: px.top, easing });

/** Classic: the dark shadow of the selected stone on the stone under it. It lies there on its own, so that it can stay until a deselected stone has come down over it. */
interface Strip {
  el: HTMLElement;
  /** How the stone comes down, once it is deselected. */
  landing: Animation | null;
}

interface Peek {
  stone: number;
  piece: Piece;
  left: number;
  top: number;
}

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
  moved: boolean;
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

/** Within a layer, x + y puts each stone over the edges of its left and upper neighbours, also when they are half a stone apart. */
function zOf(sp: Spot): number {
  return sp.place === 'holder' ? HOLDER_Z + sp.slot : sp.z * 1000 + sp.x + sp.y;
}

/** A shadow lies under every stone of its own layer and over the layer below. */
function shadowOf(sp: Spot): number {
  return sp.place === 'holder' ? HOLDER_Z - 1 : sp.z * 1000 - 1;
}

/** Where a stone is drawn right now, including a running transition or animation. Stones sit at left 0, top 0. */
function currentPixel(el: HTMLElement): Pixel {
  const m = new DOMMatrixReadOnly(getComputedStyle(el).transform);
  return { left: m.e, top: m.f };
}

/** Runs the same animation on a stone and its shadow. Returns the stone's animation. */
function animate(p: Piece, frames: Keyframe[], shadowFrames: Keyframe[], options: KeyframeAnimationOptions): Animation {
  p.shadow.animate(shadowFrames, options);
  return p.el.animate(frames, options);
}

/** Fades the outline and the tight shadow of a stone. The wide soft shadow stays as it is. */
function fadeTight(p: Piece, from: number, to: number, delay: number, fill: FillMode) {
  p.shadow.querySelector('.tight')!.animate([{ opacity: from }, { opacity: to }], { duration: LOOSEN_MS, delay, fill });
}

/** The side walls of the 3D stone: centre, direction they face (degrees) and length, in stone widths. Short slanted walls round the corners. */
const WALLS = [0, 90, 180, 270].flatMap((angle) => {
  const upright = angle % 180 === 0;
  const [cos, sin] = [Math.round(Math.cos((angle * Math.PI) / 180)), Math.round(Math.sin((angle * Math.PI) / 180))];
  const corner = [cos - sin, sin + cos];
  return [
    { x: cos / 2, y: (sin * RATIO) / 2, angle, length: (upright ? RATIO : 1) - 2 * RADIUS },
    { x: corner[0] * (0.5 - RADIUS / 2), y: corner[1] * (RATIO / 2 - RADIUS / 2), angle: angle + 45, length: RADIUS * Math.SQRT2 },
  ];
});

/** The angles of a turn, from lying to lying. */
const ANGLES = Array.from({ length: 19 }, (_, i) => (i * Math.PI) / 18);

/** While a stone turns, its shadow is as wide as the stone. It stays after the turn: its end values are its usual ones, so it needs no fill. */
function turnShadow(el: Element, delay: number) {
  const widths = ANGLES.map((a) => ({ transform: `scaleX(${Math.abs(Math.cos(a)) + THICK * Math.sin(a)})` }));
  el.animate(widths, { duration: FLIP_MS, easing: FLIP_EASE, delay, fill: 'backwards' });
}

/**
 * Turns a stone over in place, around the upright axis through its centre: the middle of its width and of its thickness.
 * For that time a 3D stone takes the place of the flat one. It is seen as the resting stone is: what lies deeper is shifted right and down.
 * `delay` holds the turn back, so that a stone can lift first; it shows its starting side meanwhile.
 */
function flip(p: Piece, delay = 0) {
  const w = parseFloat(p.el.style.width);
  p.el.querySelector('.solid')?.remove();
  const solid = document.createElement('div');
  solid.className = 'solid';
  // The shift per depth. The centre of the stone lies half its edge right of and below the centre of its face.
  const seen = (shift: number) => `translate(${(E * w) / 2}px, ${(E * w) / 2}px) matrix3d(1, 0, 0, 0, 0, 1, 0, 0, ${-shift}, ${-shift}, 1, 0, 0, 0, 0, 1)`;
  const turn = document.createElement('div');
  turn.className = 'turn';
  for (const side of ['face', 'back'] as const) {
    const lid = document.createElement('div');
    // Not named after the side alone: the lid must not get the size and look of the .face or .back in it.
    lid.className = `lid lid-${side}`;
    // Both sides copy the stone as it is drawn: the back keeps the padding of its look.
    const drawn = p.el.querySelector(`.body .${side}`);
    if (drawn) lid.append(drawn.cloneNode());
    lid.style.transform = `rotateY(${side === 'face' ? 0 : 180}deg) translateZ(${(THICK * w) / 2}px)`;
    turn.append(lid);
  }
  for (const { x, y, angle, length } of WALLS) {
    const wall = document.createElement('div');
    wall.className = 'wall';
    // A little larger, so that no gap shows at the edges.
    Object.assign(wall.style, { width: `${THICK * w + 2}px`, height: `${length * w + 1}px` });
    // The bottom wall is darker, as the bottom side of a lying stone is, and the slanted walls beside it half as much.
    wall.style.setProperty('--turned', String({ 45: 0.5, 90: 1, 135: 0.5 }[angle] ?? 0));
    wall.style.transform = `translate(-50%, -50%) translate(${x * w}px, ${y * w}px) rotateZ(${angle}deg) rotateY(90deg)`;
    turn.append(wall);
  }
  solid.append(turn);
  p.el.append(solid);

  const end = p.el.dataset.side === 'back' ? 180 : 0;
  // Both ends are held: before a delay the starting side shows, and the final side stays until the solid is removed.
  const timing: KeyframeAnimationOptions = { duration: FLIP_MS, easing: FLIP_EASE, delay, fill: 'both' };
  turn.animate([{ transform: `rotateY(${end - 180}deg)` }, { transform: `rotateY(${end}deg)` }], timing).onfinish = () => solid.remove();
  // Lying, the stone shows its usual edge.
  const views = ANGLES.map((a) => ({ transform: seen(E / THICK + (TURN_SHIFT - E / THICK) * Math.sin(a)) }));
  solid.animate(views, timing);
  turnShadow(p.shadow.firstElementChild!, delay);
  // The outline belongs to a lying stone: beside a turning one it would stick out.
  p.shadow.querySelector('.tight')!.animate([{ opacity: 1 }, { opacity: 0, offset: 0.1 }, { opacity: 0, offset: 0.9 }, { opacity: 1 }], { ...timing, fill: 'backwards' });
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
    d.style.transform = translate(left + E * g.w, top + E * g.w);
  });
}

export function createTable(
  root: HTMLElement,
  /** time: when the finger or mouse button went up, in ms. */
  on: { tapStone(stone: number, time: number): void; tapOutside(): void },
): Table {
  root.classList.add('table');
  const slots = createSlots(root);
  const els = new Map<number, Piece>();
  const fading = new Set<Piece>();
  const strips = new Map<number, Strip>();
  let shown: GameState | null = null;
  /** The measures of the last update, and the diagonal of the table then. */
  let geo: Geo | undefined;
  /** The pixel ratio then: stones measure whole device pixels. */
  let scale = 0;
  let diagonal = 0;
  const drawPictures = createPictures(root);
  let peek: Peek | null = null;
  /** Released stones that still lie above the board on their way back, and what ends that. */
  const returning = new Map<number, () => void>();
  /**
   * How long the shades took to reach the screen at the last grab, in ms. The browser moves a gliding stone on its own meanwhile,
   * so when a stone comes back, they are begun that much earlier, or they would show only after it has landed.
   */
  let drawMs = 0;
  /** The stones on the board as last shaded, without the raised ones. */
  let resting: readonly Rest[] = [];
  let press: Press | null = null;
  /** The flight of the stone of a new game that lands last. Input is ignored while it runs. */
  let landing: Animation | null = null;
  /** When the animations of all moves so far are over. */
  let settled = 0;

  /** Where a stone rests: always on whole device pixels. Lifted, it is half a layer higher, up and left. */
  function pixel(g: Geo, sp: Spot, lifted = false): { left: number; top: number } {
    if (sp.place === 'holder') return holderPixel(g, sp.slot);
    const lift = lifted ? liftOf(g) : 0;
    return {
      left: snap(g.boardLeft + (sp.x / 2 - sp.z * K) * g.w - lift),
      top: snap(g.boardTop + ((sp.y * RATIO) / 2 - sp.z * K) * g.w - lift),
    };
  }

  /**
   * Classic: a lifted stone is drawn a layer higher, but it is only half a layer up: the stones right of and below it in its own layer
   * still hide the lower part of its side. This clip cuts their faces out of it, and out of the outline and the darkest shadow (--cut).
   */
  function liftedClip(state: GameState, g: Geo, stone: number): string {
    const sp = spotOf(state, stone)!;
    const at = pixel(g, sp, true);
    const [w, h, r] = [g.w, RATIO * g.w, RADIUS * g.w];
    let path = `M${-w} ${-h}H${3 * w}V${3 * h}H${-w}Z`;
    state.deal.positions.forEach((_, s) => {
      const o = spotOf(state, s);
      if (!o || o.place !== 'board' || o.z !== sp.z || zOf(o) <= zOf(sp) || Math.abs(o.x - sp.x) > 2 || Math.abs(o.y - sp.y) > 2) return;
      const { left, top } = pixel(g, o);
      const arc = (x: number, y: number) => `a${r} ${r} 0 0 1 ${x} ${y}`;
      path += `M${left - at.left + r} ${top - at.top}h${w - 2 * r}${arc(r, r)}v${h - 2 * r}${arc(-r, r)}h${2 * r - w}${arc(-r, -r)}v${2 * r - h}${arc(r, -r)}Z`;
    });
    return `path(evenodd, "${path}")`;
  }

  /** Whether a stone is grabbed or on its way back: then its neighbours are shaded as if it were gone. */
  const raised = (stone: number) => peek?.stone === stone || returning.has(stone);

  /** Puts a stone into its place in the drawing order. */
  function order(p: Piece, state: GameState, g: Geo, stone: number, sp: Spot) {
    const lifted = selectedOf(state) === stone;
    const up = lifted ? LIFT_Z : 0;
    layer(p, zOf(sp) + up, shadowOf(sp) + up);
    p.shadow.classList.toggle('lifted', lifted);
    const clip = lifted ? liftedClip(state, g, stone) : '';
    p.el.style.clipPath = clip;
    p.shadow.style.setProperty('--cut', clip);
  }

  /** Lays the strip shadow of a selected stone on the stone under it: over the faces of the layer below, under all stones of its own layer. */
  function layStrip(p: Piece, g: Geo, stone: number, sp: Spot) {
    let strip = strips.get(stone);
    if (!strip) {
      strip = { el: document.createElement('div'), landing: null };
      strip.el.className = 'strip';
      strips.set(stone, strip);
      // Under the stone's own shadow, as when the stone carries it.
      p.shadow.before(strip.el);
    }
    // Selected again before it has landed: the strip stays.
    strip.landing = null;
    const { left, top } = pixel(g, sp, true);
    // Not placed by its transform: turnShadow animates that.
    Object.assign(strip.el.style, { width: `${g.w}px`, height: `${size(g.w).height}px`, translate: `${left}px ${top}px`, zIndex: String(shadowOf(sp)), clipPath: '' });
    p.shadow.classList.add('laid');
  }

  /** Takes the strip shadow away. A stone that is still lifted then carries its own again. */
  function dropStrip(stone: number) {
    const strip = strips.get(stone);
    if (!strip) return;
    strips.delete(stone);
    strip.landing = null;
    strip.el.remove();
    els.get(stone)?.shadow.classList.remove('laid');
  }

  /** Takes the strip shadow of a deselected stone away once the stone has come down, or at once if it does not move. */
  function dropStripLater(p: Piece, stone: number) {
    const strip = strips.get(stone);
    if (!strip) return;
    const landing = p.el.getAnimations().find((a) => a instanceof CSSTransition);
    if (!landing) {
      dropStrip(stone);
      return;
    }
    if (strip.landing === landing) return;
    strip.landing = landing;
    const end = () => {
      if (strip.landing === landing) dropStrip(stone);
    };
    landing.addEventListener('finish', end);
    // For example when the table is hidden.
    landing.addEventListener('cancel', end);
  }

  /** Puts a stone that is not raised into its place in the drawing order, and shades it there. */
  function settle(p: Piece, state: GameState, g: Geo, stone: number, sp: Spot) {
    order(p, state, g, stone, sp);
    const lifted = selectedOf(state) === stone;
    const strip = strips.get(stone);
    if (lifted) layStrip(p, g, stone, sp);
    else if (strip) {
      // What reaches beyond the lying stone goes at once, like its other shadows. The stone comes down over the rest.
      const [up, rest] = [pixel(g, sp, true), pixel(g, sp)];
      strip.el.style.clipPath = footprint(g.w, rest.left - up.left, rest.top - up.top);
      p.shadow.classList.remove('laid');
    }
    // A stone in the holder has z 0, so nothing is cut out of its shadow.
    shadeSides(p, { stone, ...pixel(g, sp, lifted), layer: sp.z + (lifted ? 1 : 0) }, resting, g.w);
  }

  /** The top layer of the deal, not of the stones still there: a side keeps its colour during the whole game. */
  const topLayer = (state: GameState) => Math.max(...state.deal.positions.map(([z]) => z));

  /** Finds the stones on the board, where they rest, without the raised ones. Every update does so before it settles the stones. */
  function updateResting(state: GameState, g: Geo) {
    const lying = state.deal.positions.flatMap((_, s) => {
      const sp = spotOf(state, s);
      return sp?.place === 'board' && !raised(s) ? [{ stone: s, ...pixel(g, sp), layer: sp.z, z: zOf(sp) }] : [];
    });
    resting = atRest(lying, g.w, topLayer(state));
  }

  /** Shades the resting stones anew, after a stone was grabbed or comes back. */
  function reshade(state: GameState, g: Geo) {
    updateResting(state, g);
    for (const [s, p] of els) {
      const sp = spotOf(state, s);
      if (sp && !raised(s)) settle(p, state, g, s, sp);
    }
  }

  /**
   * A paired stone plays its steps (see Step). It starts at `startMs`, after any flip, and reaches its raised place at `arrival`,
   * touches its partner at `contact`, then bounces off while fading out.
   * Its shadow hands over to the raised one between `startMs` and `arrival`, and that one stays until it fades out with the stone.
   * A stone that already lies in the holder just rises during the glide of its partner.
   * The steps start from the stone's current position, so a mid-glide stone does not jump.
   */
  function leave(p: Piece, before: Spot, z: number, steps: Step[], startMs: number, arrival: number, contact: number) {
    delete p.el.dataset.place;
    // A selected stone is lifted already, and one that turns over lifts first: the shadow falls from there.
    const classic = shown!.deal.mode === 'classic';
    const lifted = classic && (startMs > 0 || 'selected' in p.el.dataset);
    if (lifted && !('selected' in p.el.dataset)) uncut(p);
    delete p.el.dataset.selected;
    p.el.style.clipPath = '';
    p.el.classList.add('fading');
    fading.add(p);
    layer(p, z, shadowOf(before) + (lifted ? LIFT_Z : 0));
    p.shadow.classList.toggle('lifted', lifted);
    // Higher up, the shadow falls on more stones. A second shadow there takes over during the glide, so that nothing jumps.
    const high = p.shadow.cloneNode(true) as HTMLElement;
    high.style.zIndex = String(LEAVING_Z - 2);
    clipSoft(high, '');
    high.style.removeProperty('--cut');
    high.classList.toggle('lifted', classic);
    bare(p);
    root.append(high);
    const raisedShadow: Piece = { el: high, shadow: high };
    fading.add(raisedShadow);
    const total = steps[steps.length - 1].ms;
    const at = (ms: number) => ms / total;
    const way: Keyframe[] = steps.map((s) => ({ offset: at(s.ms), transform: translate(s.left, s.top), easing: s.easing }));
    const options: KeyframeAnimationOptions = { duration: total, fill: 'forwards' };
    p.el.animate([{ opacity: 1 }, { offset: at(contact), opacity: 1, easing: FADE_EASE }, { opacity: 0 }], options);
    p.shadow.animate([{ opacity: 1 }, { offset: at(startMs), opacity: 1 }, { offset: at(arrival), opacity: 0 }, { opacity: 0 }], options);
    high.animate([{ opacity: 0 }, { offset: at(startMs), opacity: 0 }, { offset: at(arrival), opacity: 1 }, { offset: at(contact), opacity: 1, easing: FADE_EASE }, { opacity: 0 }], options);
    // During a flip, the pair stays in its own layer; in Classic it is lifted.
    const flipZ = String(zOf(before) + (lifted ? LIFT_Z : 0));
    if (startMs > 0) p.el.animate([{ zIndex: flipZ }, { zIndex: flipZ }], { duration: startMs });
    high.animate(way, options);
    animate(p, way, way, options).onfinish = () => {
      drop(p);
      drop(raisedShadow);
      fading.delete(p);
      fading.delete(raisedShadow);
    };
  }

  function beginPeek(stone: number) {
    const state = shown;
    const piece = els.get(stone);
    if (!state || !piece) return;
    const g = measure(root, state.deal);
    const sp = spotOf(state, stone);
    if (!sp) return;
    const { left, top } = pixel(g, sp, selectedOf(state) === stone);
    peek = { stone, piece, left, top };
    returning.get(stone)?.();
    dropStrip(stone);
    style(piece, { transition: 'none' });
    layer(piece, PEEK_Z, PEEK_Z - 1);
    uncut(piece);
    piece.el.style.clipPath = '';
    piece.shadow.style.removeProperty('--cut');
    const begin = performance.now();
    reshade(state, g);
    // The second frame begins once the first one is drawn.
    requestAnimationFrame(() => requestAnimationFrame(() => (drawMs = Math.max(0, performance.now() - begin - FRAME_MS))));
  }

  /**
   * Ends a peek. With glide, the stone returns to its place; otherwise the next update places it.
   * Only its face glides over all others. Its side does so in the stone's own layer, on a copy of the stone, so that it always lies under the faces of its neighbours.
   * Its shadow is in its layer from the start. As it lands, it is whole again in its layer, and all shades between it and its neighbours are drawn (see drawMs).
   */
  function endPeek(glide: boolean) {
    const p = peek;
    if (!p) return;
    peek = null;
    if (!glide) return;
    const { stone, piece } = p;
    const sp = shown && spotOf(shown, stone);
    if (!sp) return;
    const g = measure(root, shown!.deal);
    const { left, top } = pixel(g, sp, selectedOf(shown!) === stone);
    order(piece, shown!, g, stone, sp);
    const under = piece.el.cloneNode(true) as HTMLElement;
    delete under.dataset.stone;
    delete under.dataset.place;
    under.style.pointerEvents = 'none';
    root.append(under);
    // Its transition only runs if it had a style before.
    currentPixel(under);
    piece.el.style.zIndex = String(RETURN_Z);
    piece.el.style.clipPath = 'inset(0 round var(--radius))';
    const from = currentPixel(piece.el);
    const timing = returnTiming(Math.hypot(from.left - left, from.top - top) / g.w);
    for (const el of [piece.el, piece.shadow, under]) {
      el.style.transition = `transform ${timing.ms}ms ${timing.easing}`;
      el.style.transform = translate(left, top);
    }
    // Also when it is grabbed again or moved on by a tap.
    const end = () => {
      returning.delete(stone);
      under.remove();
    };
    returning.set(stone, end);
    const lead = Math.min(drawMs, MAX_LEAD_MS) + FRAME_MS;
    const flight = piece.el.getAnimations().find((a) => a instanceof CSSTransition);
    // The clock of the glide itself: a timer would not know when the browser really starts it.
    const arrive = () => {
      if (returning.get(stone) !== end) return;
      if (flight?.playState === 'running' && timing.ms - Number(flight.currentTime) > lead) {
        requestAnimationFrame(arrive);
        return;
      }
      end();
      reshade(shown!, measure(root, shown!.deal));
    };
    requestAnimationFrame(arrive);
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
    const top = Math.max(...prev.deal.positions.map(([z], s) => (prev.gone[s] ? -1 : z)));
    const L = top + 1;
    const pos = (s: number): Position => prev.deal.positions[s];
    const [a, b] = pair;
    const horizontal = Math.abs(pos(a)[1] - pos(b)[1]) >= Math.abs(pos(a)[2] - pos(b)[2]);
    const size = horizontal ? 1 : RATIO;
    // Along the clank axis and across it, in stone widths, one layer up. Layers shift both alike, so the gaps are the board's.
    const along = (s: number) => (horizontal ? pos(s)[1] / 2 - L * K : (pos(s)[2] * RATIO) / 2 - L * K);
    const across = (s: number) => (horizontal ? (pos(s)[2] * RATIO) / 2 - L * K : pos(s)[1] / 2 - L * K);
    const place = (m: number, c: number): Pixel =>
      horizontal ? { left: g.boardLeft + m * g.w, top: g.boardTop + c * g.w } : { left: g.boardLeft + c * g.w, top: g.boardTop + m * g.w };
    // The right or lower stone (hi) lies over the edge of the other one.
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
    const stepsOf = (s: number, from: Pixel, turns: boolean): Step[] => {
      const lift = { left: from.left - liftOf(g), top: from.top - liftOf(g) };
      const steps = [stepAt(0, from, turns ? EASE : IN_OUT_EASE)];
      if (turns) steps.push(stepAt(LIFT_MS, lift, IN_OUT_EASE));
      if (start > 0) steps.push(stepAt(start, turns ? lift : from, IN_OUT_EASE));
      steps.push(stepAt(arrival, place(along(s), across(s)), apart ? EASE : APPROACH_EASE));
      if (apart) steps.push(stepAt(approachFrom, place(along(s) + side(s) * apartBy, across(s)), APPROACH_EASE));
      steps.push(stepAt(contact, place(mid + (side(s) * size) / 2, crossMid), BOUNCE_EASE));
      // Mirrored at the touching edge: the way back along the clank axis is the approach reversed, and the way across it goes on.
      // Each stone moves strength * CLANK_GAP / 2 along the vector (side * closing, across of the other - across of this one), of length `way`.
      const other = s === a ? b : a;
      const out = (strength * CLANK_GAP) / 2 / way;
      steps.push(stepAt(total, place(mid + side(s) * (size / 2 + out * closing), crossMid + out * (across(other) - across(s)))));
      return steps;
    };
    return { total, start, arrival, contact, hi, stepsOf };
  }

  /** Returns the ms until the last animation of this move has finished. `pair` is [tapped, partner] when the move paired them. Without `shaded`, the sides only get their basic colour. */
  function update(next: GameState, animated: boolean, pair?: readonly [number, number], shaded = true): number {
    const prev = shown;
    shown = next;
    const g = measure(root, next.deal);
    const resized = geo?.w !== g.w || scale !== devicePixelRatio;
    scale = devicePixelRatio;
    geo = g;
    diagonal = Math.hypot(root.clientWidth, root.clientHeight);
    const classic = next.deal.mode === 'classic';
    root.style.setProperty('--edge', `${size(g.w).edge}px`);
    root.style.setProperty('--stone', `${g.w}px`);
    drawPictures(g.w, topLayer(next) + 1);
    root.style.setProperty('--dot', `${1 / devicePixelRatio}px`);
    positionSlots(g, classic);
    if (peek && prev && !sameSpot(spotOf(prev, peek.stone), spotOf(next, peek.stone))) endPeek(false);

    const sel = selectedOf(next);
    const wasSel = prev ? selectedOf(prev) : null;
    // A returning stone that this move changes goes straight to its new place. The others finish their way.
    for (const s of returning.keys()) {
      if (!animated || !prev || !sameSpot(spotOf(prev, s), spotOf(next, s)) || (sel === s) !== (wasSel === s)) returning.get(s)!();
    }
    // Shelf: the tapped stone glides to the first open slot, its partner (if it comes from the board) to the next one.
    // A partner in the holder stays where it is. They clank together around the midpoint of their slots.
    const holderPair = classic ? undefined : pair;
    const slotOf = new Map<number, number>();
    if (holderPair && prev) {
      let free = prev.holder.length;
      for (const s of holderPair) slotOf.set(s, prev.holder.includes(s) ? prev.holder.indexOf(s) : free++);
    }
    const mid = holderPair && prev ? (slotOf.get(holderPair[0])! + slotOf.get(holderPair[1])!) / 2 : 0;
    const flipMs = holderPair && holderPair.some((s) => els.get(s)?.el.dataset.side === 'back') ? FLIP_MS : 0;
    const meetMs = holderPair && prev ? meetTime(Math.abs(slotOf.get(holderPair[0])! - slotOf.get(holderPair[1])!)) : 0;
    // The pair clanks one layer above the holder: up and left, as on the board.
    const aboveSlot = (slot: number) => {
      const { left, top } = holderPixel(g, slot);
      return { left: left - K * g.w, top: top - K * g.w };
    };
    const glideMs = new Map<number, number>();
    for (const [s, slot] of slotOf) {
      const p = els.get(s);
      glideMs.set(s, p ? glideTime(currentPixel(p.el), aboveSlot(slot), g) : 0);
    }
    // They meet once both have arrived and rested a moment. Other holder stones close their gap when the pair fades out.
    const longest = Math.max(0, ...glideMs.values());
    const meetFrom = flipMs + longest + HOLD_MS;
    const pairMs = meetFrom + meetMs;
    // Classic: the lifts and flips of this move, and its pair.
    const flipping = !!pair && pair.some((s) => els.get(s)?.el.dataset.side === 'back');
    const clank = classic && pair && prev ? clankPlan(prev, pair, g, flipping) : null;
    let moveMs = classic ? (clank ? clank.total : 0) : holderPair ? pairMs + MS : MS;

    if (shaded) updateResting(next, g);
    const highest = topLayer(next);
    next.deal.positions.forEach((_, s) => {
      const sp = spotOf(next, s);
      let p = els.get(s);
      if (!sp) {
        if (!p) return;
        dropStrip(s);
        els.delete(s);
        // A paired stone that is still upside-down was flipped by the move.
        const turns = p.el.dataset.side === 'back';
        if (turns) {
          p.el.dataset.side = 'face';
          flip(p, clank ? LIFT_MS : 0);
        }
        if (clank && pair!.includes(s)) {
          leave(p, spotOf(prev!, s)!, LEAVING_Z + (s === clank.hi ? 1 : -1), clank.stepsOf(s, currentPixel(p.el), turns), clank.start, clank.arrival, clank.contact);
          return;
        }
        const slot = slotOf.get(s);
        if (slot === undefined || !prev) {
          drop(p);
          return;
        }
        const side = slot < mid ? -1 : 1;
        const beside = (gap: number) => {
          const { left, top } = aboveSlot(mid);
          return { left: left + ((side * (1 + gap)) / 2) * g.w, top };
        };
        // As on the board, the right stone lies over the side edge of the left one.
        const before = spotOf(prev, s)!;
        const ownMs = before.place === 'holder' ? longest : glideMs.get(s)!;
        const from = currentPixel(p.el);
        const arrival = flipMs + ownMs;
        const steps = [
          ...(flipMs > 0 ? [stepAt(0, from)] : []),
          stepAt(flipMs, from, IN_OUT_EASE),
          stepAt(arrival, aboveSlot(slot)),
          stepAt(meetFrom, aboveSlot(slot), CLANK_EASE),
          stepAt(pairMs, beside(0), BOUNCE_EASE),
          stepAt(pairMs + MS, beside(CLANK_GAP)),
        ];
        leave(p, before, LEAVING_Z + side, steps, flipMs, arrival, pairMs);
        return;
      }
      const fresh = !p;
      if (!p) {
        p = createPiece(s, faceUrls[next.deal.stoneSet][next.deal.faces[s]], sp.side);
        els.set(s, p);
        root.append(p.shadow, p.el);
      }
      const turned = p.el.dataset.side !== sp.side;
      p.el.dataset.side = sp.side;
      p.el.dataset.place = sp.place;
      if (fresh || resized) style(p, { width: `${g.w}px`, height: `${size(g.w).height}px` });
      // Classic: a selected stone is lifted. It lifts before it flips, and an upside-down one comes down only after it has turned back.
      const lifted = sel === s;
      const lifting = lifted !== (wasSel === s);
      const flipDelay = lifted && lifting ? LIFT_MS : 0;
      if (turned && animated) flip(p, flipDelay);
      if (classic && animated) moveMs = Math.max(moveMs, turned ? FLIP_MS + LIFT_MS : lifting ? LIFT_MS : 0);
      if (raised(s)) return;
      if (shaded) settle(p, next, g, s, sp);
      else {
        order(p, next, g, s, sp);
        darken(p, highest - sp.z);
      }
      const strip = strips.get(s);
      if (strip && turned && animated) turnShadow(strip.el, flipDelay);
      if (lifted) p.el.dataset.selected = '';
      else delete p.el.dataset.selected;
      const { left, top } = pixel(g, sp, lifted);
      let timing = `${MS}ms ${EASE}`;
      const before = prev && spotOf(prev, s);
      if (animated && before && sp.place === 'holder') {
        const from = currentPixel(p.el);
        const was = pixel(g, before);
        if (before.place === 'board') {
          const ms = glideTime(from, { left, top }, g);
          timing = `${ms}ms ${IN_OUT_EASE}`;
          moveMs = Math.max(moveMs, ms);
        } else if (holderPair) {
          // The holder closes its gap only once the pair has met there. A stone still on its way does not stop for that: it arrives with the others.
          const onItsWay = Math.hypot(from.left - was.left, from.top - was.top) > 1;
          timing = onItsWay ? `${pairMs + MS}ms ${IN_OUT_EASE}` : `${MS}ms ${EASE} ${pairMs}ms`;
        }
      }
      if (classic && animated && lifting) timing = lifted ? `${LIFT_MS}ms ${EASE}` : `${LIFT_MS}ms ${EASE} ${turned ? FLIP_MS : 0}ms`;
      style(p, {
        transition: animated && !fresh ? `transform ${timing}` : 'none',
        transform: translate(left, top),
      });
      if (!lifted) dropStripLater(p, s);
    });
    return moveMs;
  }

  /** Follows a press to where it is at this time. Past the dead zone it becomes a drag. */
  function follow(p: Press, x: number, y: number, time: number) {
    p.dx = x - p.x;
    p.dy = y - p.y;
    const way = Math.hypot(p.dx, p.dy);
    if (way >= PEEK_PX && (time - p.since >= DEAD_MS || way > DEAD_WAY * geo!.w)) p.moved = true;
  }

  /** Draws the stone of a drag where the finger is. */
  function drawDrag(p: Press) {
    if (!p.moved) return;
    if (!p.peeked) {
      p.peeked = true;
      if (p.kind === 'board' && p.tappable) beginPeek(p.stone);
    }
    if (peek) style(peek.piece, { transform: translate(peek.left + p.dx, peek.top + p.dy) });
  }

  root.addEventListener('pointerdown', (e) => {
    const state = shown;
    if (press || !state || e.button !== 0 || landing?.playState === 'running') return;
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
      moved: false,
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
    if (peek) {
      endPeek(true);
      return;
    }
    if (p.moved) return;
    if (p.kind === 'board') on.tapStone(p.stone, e.timeStamp);
    else on.tapOutside();
  });

  root.addEventListener('pointercancel', (e) => {
    if (!press || e.pointerId !== press.id) return;
    clearTimeout(press.timer);
    press = null;
    endPeek(true);
  });

  root.addEventListener('contextmenu', (e) => e.preventDefault());
  root.addEventListener('dragstart', (e) => e.preventDefault());

  new ResizeObserver(() => {
    // It also reports when the table is first shown, right after show() has drawn it at this size.
    if (shown) {
      const g = measure(root, shown.deal);
      if ((Object.keys(g) as (keyof Geo)[]).every((k) => g[k] === geo![k])) return;
    }
    endPeek(false);
    if (shown) update(shown, false);
  }).observe(root);

  return {
    show(state, flying = false) {
      for (const s of strips.keys()) dropStrip(s);
      for (const p of els.values()) drop(p);
      els.clear();
      for (const p of fading) drop(p);
      fading.clear();
      endPeek(false);
      landing = null;
      settled = 0;
      shown = null;
      update(state, false, undefined, !flying);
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
      for (const s of strips.keys()) dropStrip(s);
      const wait = Math.max(0, settled - performance.now());
      let end = wait;
      fallOrder(state).forEach((s, i) => {
        const delay = wait + FALL_DOUBLING_MS * Math.log2(i + 1);
        const p = els.get(s);
        // Each stone falls in its own layer, so neither it nor its shadow jumps over a neighbour.
        // The separate translate property leaves the stone's transform alone, so a resize cannot disturb the fall.
        if (p) {
          const frames: Keyframe[] = [{ translate: '0 0' }, { translate: '0 110vh' }];
          animate(p, frames, frames, { duration: FALL_MS, delay, easing: FALL_EASE, fill: 'forwards' });
          fadeTight(p, 1, 0, delay, 'forwards');
        }
        end = delay + FALL_MS;
      });
      return end;
    },
    flyIn() {
      const state = shown;
      if (!state) return;
      // It follows the update that put the stones there. To measure anew would make the browser lay out all of them twice.
      const g = geo!;
      // Farther than any two points of the table, plus the stone's own diagonal: the stone starts off the screen whatever the direction.
      const reach = diagonal + Math.hypot(1, RATIO) * g.w;
      const order = fallOrder(state);
      const top = Math.log2(order.length);
      order.forEach((s, i) => {
        const p = els.get(s);
        if (!p) return;
        const angle = Math.random() * 2 * Math.PI;
        // Mirror of fall(): the stone that falls last starts first, so a stone always lands after the stones under it.
        const delay = FALL_DOUBLING_MS * (top - Math.log2(i + 1));
        const frames: Keyframe[] = [
          { translate: `${reach * Math.cos(angle)}px ${reach * Math.sin(angle)}px` },
          { translate: '0 0' },
        ];
        // Each stone flies in its own layer.
        const flight = animate(p, frames, frames, { duration: FALL_MS, delay, easing: FLY_EASE, fill: 'backwards' });
        if (i === 0) landing = flight;
        fadeTight(p, 0, 1, delay + FALL_MS - LOOSEN_MS, 'backwards');
      });
      // The shades only show once the stones lie side by side. They take long to draw, so that waits until the stones fly, and is done a few at a time, in the order they land.
      const waiting = [...order];
      const shadeSome = () => {
        // Any move shades all stones itself.
        if (shown !== state) return;
        for (const s of waiting.splice(-SHADED_PER_FRAME)) settle(els.get(s)!, state, geo!, s, spotOf(state, s)!);
        if (waiting.length > 0) requestAnimationFrame(shadeSome);
      };
      landing!.ready.then(
        () => {
          if (shown !== state) return;
          updateResting(state, geo!);
          shadeSome();
        },
        () => {},
      );
    },
  };
}
