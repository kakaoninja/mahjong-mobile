import './table.css';
import { faceUrls } from '../art/faces';
import { canTap, fallOrder } from '../game/rules';
import type { Deal, GameEvent, GameState, MoveResult } from '../game/types';

export interface Table {
  /** Draws a state from scratch, without animation. */
  show(state: GameState): void;
  /** Animates from the current state to the result of a move. Returns the ms until the last animation of this and earlier moves has finished. */
  play(result: MoveResult): number;
  /** A lost game: after the last glide, all stones fall off the screen. Returns the ms until the last one is gone. */
  fall(): number;
  /** A new game: every stone flies in from a random direction, most at once and the last ones one by one. Blocks input until all have landed. Call after show(). */
  flyIn(): void;
}

/** Layer offset: higher layers shift up and left, in stone widths. */
const K = 0.09;
/** Visible stone edge on the right and bottom, in stone widths. */
const E = 0.09;
/** Thickness of a stone, and radius of its corners as in table.css, in stone widths. Seen from almost above, only its edge shows of the thickness. */
const THICK = 0.2;
/** How far a turning stone is shifted per depth when it stands on its edge. More would slant it visibly. */
const TURN_SHIFT = 0.225;
const RADIUS = 0.09;
/** Stone height per stone width. */
const RATIO = 4 / 3;
/** Holder slot pitch, in stone widths. */
const PITCH = 1.1;
const HOLDER_WIDTH = 3 * PITCH + 1;
/** px kept free around the table, and between holder and board. */
const MARGIN = 8;
const GAP = 14;
/** px at the top of the screen where the holder must not reach: 44 px menu button plus a gap. */
const CORNER = 52;
const PEEK_PX = 8;
/** Length of an animation in ms, unless it follows from the distance. */
export const MS = 300;
/** Most animations start fast and settle softly. */
const EASE = 'cubic-bezier(0.22, 1, 0.36, 1)';
/** A glide to the holder eases in and out. */
const IN_OUT_EASE = 'cubic-bezier(0.45, 0, 0.55, 1)';
/** A flip eases out gently. With EASE it would be past its side after two or three frames. */
const FLIP_EASE = 'ease-out';
/** A glide takes longer for a longer way, but less than in proportion: ms for one stone width, times the square root of the widths. */
const GLIDE_MS = 120;
const glideTime = (from: Pixel, to: Pixel, g: Geo) => GLIDE_MS * Math.sqrt(Math.hypot(to.left - from.left, to.top - from.top) / g.w);
/** Both stones of a pair rest this long in their slots before they rise. */
const HOLD_MS = 50;
/** Then both rise by one layer, up and left as on the board, before they clank. */
const LIFT_MS = 100;
/** A pair speeds up until it touches, so that it clanks. */
const CLANK_EASE = 'cubic-bezier(0.55, 0, 1, 0.45)';
/** After the clank, the way apart and the fade share one gentle ease-out. With EASE the stones would jump apart and be gone at once. */
const BOUNCE_EASE = 'ease-out';
/** A pair always moves together at the same speed, so the time follows from the distance: MS from the first to the last slot, less for nearer slots. */
const meetTime = (slotsApart: number) => (MS * (slotsApart * PITCH - 1)) / (3 * PITCH - 1);
/** Gap between the two stones after the clank, in stone widths. */
const CLANK_GAP = 0.2;
/** Every stone falls the same way: a clear ease-in (t cubed), over the same distance and time. */
const FALL_MS = 800;
const FALL_EASE = 'cubic-bezier(0.333, 0, 0.667, 0)';
/** The fall in reverse: a new game's stones fly in fast and land softly, the mirror of the fall. */
const FLY_EASE = 'cubic-bezier(0.333, 1, 0.667, 1)';
/** In the stack, neighbours cover a stone's outline and tight shadow. Apart they would show as a dark line, so they fade while the stone has hardly moved. */
const LOOSEN_MS = 150;
/** The number of fallen stones doubles in this time. */
const FALL_DOUBLING_MS = 250;
/** Above the highest board layer: 6 layers of 1000 each. */
const HOLDER_Z = 6000;
const LEAVING_Z = 7000;
const PEEK_Z = 9000;

type Place = 'board' | 'holder';
type Side = 'face' | 'back';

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
interface Geo {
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

/** A stone and its shadow, a sibling placed under it. Both always get the same style and animations. */
interface Piece {
  el: HTMLElement;
  shadow: HTMLElement;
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
  moved: boolean;
}

function spotOf(state: GameState, s: number): Spot | null {
  const slot = state.holder.indexOf(s);
  if (slot >= 0) return { place: 'holder', side: 'face', x: 0, y: 0, z: 0, slot };
  if (state.gone[s]) return null;
  const [z, x, y] = state.deal.positions[s];
  const back = state.deal.upsideDown[s] && state.flipped !== s;
  return { place: 'board', side: back ? 'back' : 'face', x, y, z, slot: 0 };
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

/**
 * The nearest whole device pixel. Browsers may draw a resting stone on whole pixels but a moving one in between,
 * so a stone that rests on a whole pixel is in the same place when an animation starts.
 */
function snap(px: number): number {
  return Math.round(px * devicePixelRatio) / devicePixelRatio;
}

function translate(left: number, top: number): string {
  return `translate(${left}px, ${top}px)`;
}

/** Where a stone is drawn right now, including a running transition or animation. Stones sit at left 0, top 0. */
function currentPixel(el: HTMLElement): Pixel {
  const m = new DOMMatrixReadOnly(getComputedStyle(el).transform);
  return { left: m.e, top: m.f };
}

/** Sets the same style on a stone and its shadow. */
function style(p: Piece, css: Record<string, string>) {
  Object.assign(p.el.style, css);
  Object.assign(p.shadow.style, css);
}

/** Sets the z-index of a stone and of its shadow. */
function layer(p: Piece, z: number, shadowZ: number) {
  p.el.style.zIndex = String(z);
  p.shadow.style.zIndex = String(shadowZ);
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

function drop(p: Piece) {
  p.el.remove();
  p.shadow.remove();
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

/**
 * Turns a stone over in place, around the upright axis through its centre: the middle of its width and of its thickness.
 * For that time a 3D stone takes the place of the flat one. It is seen as the resting stone is: what lies deeper is shifted right and down.
 */
function flip(p: Piece) {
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
    lid.className = 'lid';
    lid.append(p.el.querySelector(`.body .${side}`)!.cloneNode());
    lid.style.transform = `rotateY(${side === 'face' ? 0 : 180}deg) translateZ(${(THICK * w) / 2}px)`;
    turn.append(lid);
  }
  for (const { x, y, angle, length } of WALLS) {
    const wall = document.createElement('div');
    wall.className = 'wall';
    // A little larger, so that no gap shows at the edges.
    Object.assign(wall.style, { width: `${THICK * w + 2}px`, height: `${length * w + 1}px` });
    wall.style.transform = `translate(-50%, -50%) translate(${x * w}px, ${y * w}px) rotateZ(${angle}deg) rotateY(90deg)`;
    turn.append(wall);
  }
  solid.append(turn);
  p.el.append(solid);

  const end = p.el.dataset.side === 'back' ? 180 : 0;
  const timing = { duration: MS, easing: FLIP_EASE };
  turn.animate([{ transform: `rotateY(${end - 180}deg)` }, { transform: `rotateY(${end}deg)` }], timing).onfinish = () => solid.remove();
  const angles = Array.from({ length: 19 }, (_, i) => (i * Math.PI) / 18);
  // Lying, the stone shows its usual edge.
  const views = angles.map((a) => ({ transform: seen(E / THICK + (TURN_SHIFT - E / THICK) * Math.sin(a)) }));
  solid.animate(views, timing);
  // The shadow is as wide as the turning stone.
  const widths = angles.map((a) => {
    return { transform: `scaleX(${Math.abs(Math.cos(a)) + THICK * Math.sin(a)})` };
  });
  p.shadow.firstElementChild!.animate(widths, timing);
  // The outline belongs to a lying stone: beside a turning one it would stick out.
  p.shadow.querySelector('.tight')!.animate([{ opacity: 1 }, { opacity: 0, offset: 0.1 }, { opacity: 0, offset: 0.9 }, { opacity: 1 }], timing);
}

function createPiece(s: number, deal: Deal, side: Side): Piece {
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
  const face = document.createElement('img');
  face.className = 'face';
  face.src = faceUrls[deal.faces[s]];
  face.alt = '';
  face.draggable = false;
  const back = document.createElement('div');
  back.className = 'back';
  body.append(face, back);
  el.append(body);
  return { el, shadow };
}

export function createTable(
  root: HTMLElement,
  /** time: when the finger or mouse button went up, in ms. */
  on: { tapStone(stone: number, time: number): void; tapOutside(): void },
): Table {
  root.classList.add('table');
  const els = new Map<number, Piece>();
  const fading = new Set<Piece>();
  let shown: GameState | null = null;
  let peek: Peek | null = null;
  let press: Press | null = null;
  /** The flight of the stone of a new game that lands last. Input is ignored while it runs. */
  let landing: Animation | null = null;
  /** When the animations of all moves so far are over. */
  let settled = 0;

  const slots = [0, 1, 2, 3].map((i) => {
    const d = document.createElement('div');
    d.className = 'slot';
    d.dataset.slot = String(i);
    root.append(d);
    return d;
  });

  /** Largest stone that fits: holder row, board with its offsets and edges, the corner and the margins. */
  function measure(deal: Deal): Geo {
    const cs = getComputedStyle(root);
    const padL = parseFloat(cs.paddingLeft);
    const padT = parseFloat(cs.paddingTop);
    const W = root.clientWidth - padL - parseFloat(cs.paddingRight);
    const H = root.clientHeight - padT - parseFloat(cs.paddingBottom);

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

    const byWidth = Math.min((W - 2 * MARGIN) / bw, (W - 2 * MARGIN) / HOLDER_WIDTH);
    const byHeight = (band: number) => (H - band - GAP - MARGIN) / (RATIO + bh);
    // The holder starts near the top unless it would reach the menu corner.
    let band = MARGIN;
    let w = Math.min(byWidth, byHeight(band));
    if (W / 2 + (HOLDER_WIDTH / 2) * w > W - CORNER) {
      band = CORNER;
      w = Math.min(byWidth, byHeight(band));
    }

    const holderLeft = snap(padL + W / 2 - (HOLDER_WIDTH / 2) * w);
    const holderTop = snap(padT + band);
    const areaTop = holderTop + RATIO * w + GAP;
    const areaH = padT + H - MARGIN - areaTop;
    return {
      w,
      holderLeft,
      holderTop,
      pitch: snap(PITCH * w),
      boardLeft: padL + (W - bw * w) / 2 - minX * w,
      boardTop: areaTop + (areaH - bh * w) / 2 - minY * w,
    };
  }

  function holderPixel(g: Geo, slot: number): { left: number; top: number } {
    return { left: g.holderLeft + slot * g.pitch, top: g.holderTop };
  }

  /** Where a stone rests: always on whole device pixels. */
  function pixel(g: Geo, sp: Spot): { left: number; top: number } {
    if (sp.place === 'holder') return holderPixel(g, sp.slot);
    return {
      left: snap(g.boardLeft + (sp.x / 2 - sp.z * K) * g.w),
      top: snap(g.boardTop + ((sp.y * RATIO) / 2 - sp.z * K) * g.w),
    };
  }

  /**
   * A paired stone plays, in order: flip (only when flipMs > 0, in place on the board), glide to its own open slot,
   * wait there for its partner and a short hold, rise by one layer (until `meetFrom`), touch it side by side (at `contact`),
   * bounce off while fading out. Until it rises it lies in the holder's layer. `touch` and `apart` are places in the raised layer.
   * Starts from the stone's current position, so a mid-glide stone does not jump.
   */
  function leave(p: Piece, slot: number, glide: Pixel, raised: Pixel, touch: Pixel, apart: Pixel, z: number, flipMs: number, ownMs: number, meetFrom: number, contact: number, board: Spot) {
    delete p.el.dataset.place;
    p.el.classList.add('fading');
    fading.add(p);
    const holder: Spot = { place: 'holder', side: 'face', x: 0, y: 0, z: 0, slot };
    layer(p, z, shadowOf(holder));
    // In the raised layer the shadow falls on the other holder stones. A second shadow there takes over while the stone rises, so that nothing jumps.
    const high = p.shadow.cloneNode(true) as HTMLElement;
    high.style.zIndex = String(LEAVING_Z - 2);
    root.append(high);
    const raisedShadow: Piece = { el: high, shadow: high };
    fading.add(raisedShadow);
    const from = currentPixel(p.el);
    const total = contact + MS;
    const at = (ms: number) => ms / total;
    const liftFrom = meetFrom - LIFT_MS;
    const frames: Keyframe[] = [];
    const shadowFrames: Keyframe[] = [];
    const key = (ms: number, to: Pixel, easing: string, own: number, shadow = shadowOf(holder)) => {
      const frame = { offset: at(ms), transform: translate(to.left, to.top), easing };
      frames.push({ ...frame, zIndex: String(own) });
      shadowFrames.push({ ...frame, zIndex: String(shadow) });
    };
    if (flipMs > 0) key(0, from, 'step-end', zOf(board), shadowOf(board));
    key(flipMs, from, IN_OUT_EASE, zOf(holder));
    key(flipMs + ownMs, glide, EASE, zOf(holder));
    // Two keys at the same time: the layer changes at once, not step by step.
    key(liftFrom, glide, EASE, zOf(holder));
    key(liftFrom, glide, IN_OUT_EASE, z);
    key(meetFrom, raised, CLANK_EASE, z);
    key(contact, touch, BOUNCE_EASE, z);
    key(total, apart, EASE, z);
    const options: KeyframeAnimationOptions = { duration: total, fill: 'forwards' };
    const end: Keyframe[] = [{ offset: at(contact), opacity: 1, easing: BOUNCE_EASE }, { opacity: 0 }];
    p.el.animate([{ opacity: 1 }, ...end], options);
    p.shadow.animate([{ opacity: 1 }, { offset: at(liftFrom), opacity: 1 }, { offset: at(meetFrom), opacity: 0 }, { opacity: 0 }], options);
    high.animate([{ opacity: 0 }, { offset: at(liftFrom), opacity: 0 }, { offset: at(meetFrom), opacity: 1 }, ...end], options);
    high.animate(shadowFrames.map(({ zIndex: _, ...frame }) => frame), options);
    animate(p, frames, shadowFrames, options).onfinish = () => {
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
    const g = measure(state.deal);
    const sp = spotOf(state, stone);
    if (!sp) return;
    const { left, top } = pixel(g, sp);
    peek = { stone, piece, left, top };
    style(piece, { transition: 'none' });
    layer(piece, PEEK_Z, PEEK_Z - 1);
  }

  /** Ends a peek. With glide, the stone returns to its place in its own layer; otherwise the next update places it. */
  function endPeek(glide: boolean) {
    const p = peek;
    if (!p) return;
    peek = null;
    if (!glide) return;
    const sp = shown && spotOf(shown, p.stone);
    if (sp) layer(p.piece, zOf(sp), shadowOf(sp));
    style(p.piece, { transition: `transform ${MS}ms ${EASE}`, transform: translate(p.left, p.top) });
  }

  /** A slot marks where the base of a stone lies: one stone edge to the right of and below its face. */
  function positionSlots(g: Geo) {
    slots.forEach((d, i) => {
      const { left, top } = holderPixel(g, i);
      d.style.width = `${g.w}px`;
      d.style.height = `${RATIO * g.w}px`;
      d.style.transform = translate(left + E * g.w, top + E * g.w);
    });
  }

  /** Returns the ms until the last animation of this move has finished. `pair` is [tapped, partner] when the move paired them. */
  function update(next: GameState, animated: boolean, pair?: readonly [number, number]): number {
    const prev = shown;
    shown = next;
    const g = measure(next.deal);
    root.style.setProperty('--edge', `${E * g.w}px`);
    root.style.setProperty('--stone', `${g.w}px`);
    positionSlots(g);
    if (peek && prev && !sameSpot(spotOf(prev, peek.stone), spotOf(next, peek.stone))) endPeek(false);

    // The tapped stone glides to the first open slot, its partner (if it comes from the board) to the next one.
    // A partner in the holder stays where it is. They clank together around the midpoint of their slots.
    const slotOf = new Map<number, number>();
    if (pair && prev) {
      let free = prev.holder.length;
      for (const s of pair) slotOf.set(s, prev.holder.includes(s) ? prev.holder.indexOf(s) : free++);
    }
    const mid = pair && prev ? (slotOf.get(pair[0])! + slotOf.get(pair[1])!) / 2 : 0;
    const flipMs = pair && pair.some((s) => els.get(s)?.el.dataset.side === 'back') ? MS : 0;
    const meetMs = pair && prev ? meetTime(Math.abs(slotOf.get(pair[0])! - slotOf.get(pair[1])!)) : 0;
    const glideMs = new Map<number, number>();
    for (const [s, slot] of slotOf) {
      const p = els.get(s);
      glideMs.set(s, p ? glideTime(currentPixel(p.el), holderPixel(g, slot), g) : 0);
    }
    // They meet once both have arrived, rested a moment and risen. Other holder stones close their gap when the pair fades out.
    const meetFrom = flipMs + Math.max(0, ...glideMs.values()) + HOLD_MS + LIFT_MS;
    const pairMs = meetFrom + meetMs;
    let moveMs = pair ? pairMs + MS : MS;

    next.deal.positions.forEach((_, s) => {
      const sp = spotOf(next, s);
      let p = els.get(s);
      if (!sp) {
        if (!p) return;
        els.delete(s);
        // A paired stone that is still upside-down was flipped by the move.
        if (p.el.dataset.side === 'back') {
          p.el.dataset.side = 'face';
          flip(p);
        }
        const slot = slotOf.get(s);
        if (slot === undefined || !prev) {
          drop(p);
          return;
        }
        const side = slot < mid ? -1 : 1;
        const raised = (at: number) => {
          const { left, top } = holderPixel(g, at);
          return { left: left - K * g.w, top: top - K * g.w };
        };
        const beside = (gap: number) => {
          const { left, top } = raised(mid);
          return { left: left + ((side * (1 + gap)) / 2) * g.w, top };
        };
        // As on the board, the right stone lies over the side edge of the left one.
        leave(p, slot, holderPixel(g, slot), raised(slot), beside(0), beside(CLANK_GAP), LEAVING_Z + side, flipMs, glideMs.get(s)!, meetFrom, pairMs, spotOf(prev, s)!);
        return;
      }
      const fresh = !p;
      if (!p) {
        p = createPiece(s, next.deal, sp.side);
        els.set(s, p);
        root.append(p.shadow, p.el);
      }
      const turned = p.el.dataset.side !== sp.side;
      p.el.dataset.side = sp.side;
      p.el.dataset.place = sp.place;
      style(p, { width: `${g.w}px`, height: `${RATIO * g.w}px` });
      if (turned && animated) flip(p);
      if (peek?.stone === s) return;
      layer(p, zOf(sp), shadowOf(sp));
      const { left, top } = pixel(g, sp);
      let timing = `${MS}ms ${EASE}`;
      const before = prev && spotOf(prev, s);
      if (animated && before && sp.place === 'holder') {
        const from = currentPixel(p.el);
        const was = pixel(g, before);
        if (before.place === 'board') {
          const ms = glideTime(from, { left, top }, g);
          timing = `${ms}ms ${IN_OUT_EASE}`;
          moveMs = Math.max(moveMs, ms);
        } else if (pair) {
          // The holder closes its gap only once the pair has met there. A stone still on its way does not stop for that: it arrives with the others.
          const onItsWay = Math.hypot(from.left - was.left, from.top - was.top) > 1;
          timing = onItsWay ? `${pairMs + MS}ms ${IN_OUT_EASE}` : `${MS}ms ${EASE} ${pairMs}ms`;
        }
      }
      style(p, {
        transition: animated && !fresh ? `transform ${timing}` : 'none',
        transform: translate(left, top),
      });
    });
    return moveMs;
  }

  root.addEventListener('pointerdown', (e) => {
    const state = shown;
    if (press || !state || e.button !== 0 || landing?.playState === 'running') return;
    const target = e.target instanceof Element ? e.target.closest<HTMLElement>('[data-stone]') : null;
    const stone = target ? Number(target.dataset.stone) : -1;
    const board = target?.dataset.place === 'board';
    press = {
      id: e.pointerId,
      x: e.clientX,
      y: e.clientY,
      kind: board ? 'board' : target ? 'holder' : 'outside',
      stone,
      tappable: board && canTap(state, stone),
      moved: false,
    };
    root.setPointerCapture(e.pointerId);
  });

  root.addEventListener('pointermove', (e) => {
    if (!press || e.pointerId !== press.id) return;
    const dx = e.clientX - press.x;
    const dy = e.clientY - press.y;
    if (!press.moved && Math.hypot(dx, dy) >= PEEK_PX) {
      press.moved = true;
      if (press.kind === 'board' && press.tappable) beginPeek(press.stone);
    }
    if (peek) style(peek.piece, { transform: translate(peek.left + dx, peek.top + dy) });
  });

  root.addEventListener('pointerup', (e) => {
    if (!press || e.pointerId !== press.id) return;
    const p = press;
    press = null;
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
    press = null;
    endPeek(true);
  });

  root.addEventListener('contextmenu', (e) => e.preventDefault());
  root.addEventListener('dragstart', (e) => e.preventDefault());

  new ResizeObserver(() => {
    endPeek(false);
    if (shown) update(shown, false);
  }).observe(root);

  return {
    show(state) {
      for (const p of els.values()) drop(p);
      els.clear();
      for (const p of fading) drop(p);
      fading.clear();
      endPeek(false);
      landing = null;
      settled = 0;
      shown = null;
      update(state, false);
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
      const g = measure(state.deal);
      // Farther than any two points of the table, plus the stone's own diagonal: the stone starts off the screen whatever the direction.
      const reach = Math.hypot(root.clientWidth, root.clientHeight) + Math.hypot(1, RATIO) * g.w;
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
    },
  };
}
