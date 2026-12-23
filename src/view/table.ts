import './table.css';
import { faceUrls } from '../art/faces';
import { canTap, fallOrder } from '../game/rules';
import type { Deal, GameState, MoveResult } from '../game/types';

export interface Table {
  /** Draws a state from scratch, without animation. */
  show(state: GameState): void;
  /** Animates from the current state to the result of a move. */
  play(result: MoveResult): void;
  /** A lost game: after the last glide, all stones fall off the screen. Returns the ms until the last one is gone. */
  fall(): number;
}

/** Layer offset: higher layers shift up and left, in stone widths. */
const K = 0.09;
/** Visible stone edge on the right and bottom, in stone widths. */
const E = 0.09;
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
/** Length of every animation, in ms. */
export const MS = 300;
/** Every animation starts fast and settles softly. */
const EASE = 'cubic-bezier(0.22, 1, 0.36, 1)';
/** Every stone falls the same way: constant acceleration (t squared), over the same distance and time. */
const FALL_MS = 800;
const FALL_EASE = 'cubic-bezier(0.333, 0, 0.667, 0.333)';
/** The number of fallen stones doubles in this time. */
const FALL_DOUBLING_MS = 250;
/** Above the highest board layer: 6 layers of 1000 each. */
const HOLDER_Z = 6000;
const LEAVING_Z = 7000;
const PEEK_Z = 9000;
/** Falling stones pass in front of everything that still lies, and keep their order among each other. */
const FALL_Z = 10000;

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
  boardLeft: number;
  boardTop: number;
}

interface Peek {
  stone: number;
  el: HTMLElement;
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

function translate(left: number, top: number): string {
  return `translate(${left}px, ${top}px)`;
}

function createStone(s: number, deal: Deal, side: Side): HTMLElement {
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
  return el;
}

export function createTable(
  root: HTMLElement,
  on: { tapStone(stone: number): void; tapOutside(): void },
): Table {
  root.classList.add('table');
  const els = new Map<number, HTMLElement>();
  const fading = new Set<HTMLElement>();
  let shown: GameState | null = null;
  let peek: Peek | null = null;
  let press: Press | null = null;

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

    const holderLeft = padL + W / 2 - (HOLDER_WIDTH / 2) * w;
    const holderTop = padT + band;
    const areaTop = holderTop + RATIO * w + GAP;
    const areaH = padT + H - MARGIN - areaTop;
    return {
      w,
      holderLeft,
      holderTop,
      boardLeft: padL + (W - bw * w) / 2 - minX * w,
      boardTop: areaTop + (areaH - bh * w) / 2 - minY * w,
    };
  }

  function holderPixel(g: Geo, slot: number): { left: number; top: number } {
    return { left: g.holderLeft + slot * PITCH * g.w, top: g.holderTop };
  }

  function pixel(g: Geo, sp: Spot): { left: number; top: number } {
    if (sp.place === 'holder') return holderPixel(g, sp.slot);
    return {
      left: g.boardLeft + (sp.x / 2 - sp.z * K) * g.w,
      top: g.boardTop + ((sp.y * RATIO) / 2 - sp.z * K) * g.w,
    };
  }

  function flip(el: HTMLElement) {
    el.querySelector<HTMLElement>('.body')?.animate([{ transform: 'scaleX(0.04)' }, { transform: 'scaleX(1)' }], {
      duration: MS,
      easing: EASE,
    });
  }

  /** The stone was paired: it glides to the slot where the pair meets, fades there and is removed. */
  function leave(el: HTMLElement, g: Geo, slot: number) {
    delete el.dataset.place;
    el.classList.add('fading');
    fading.add(el);
    const { left, top } = holderPixel(g, slot);
    el.style.zIndex = String(LEAVING_Z);
    el.style.transition = `transform ${MS}ms ${EASE}`;
    el.style.transform = translate(left, top);
    const anim = el.animate([{ opacity: 1 }, { opacity: 0 }], { duration: MS, delay: MS, easing: EASE, fill: 'backwards' });
    anim.onfinish = () => {
      el.remove();
      fading.delete(el);
    };
  }

  function beginPeek(stone: number) {
    const state = shown;
    const el = els.get(stone);
    if (!state || !el) return;
    const g = measure(state.deal);
    const sp = spotOf(state, stone);
    if (!sp) return;
    const { left, top } = pixel(g, sp);
    peek = { stone, el, left, top };
    el.style.transition = 'none';
    el.style.zIndex = String(PEEK_Z);
  }

  /** Ends a peek. With glide, the stone returns to its place; otherwise the next update places it. */
  function endPeek(glide: boolean) {
    const p = peek;
    if (!p) return;
    peek = null;
    if (!glide) return;
    p.el.style.transition = `transform ${MS}ms ${EASE}`;
    p.el.style.transform = translate(p.left, p.top);
    setTimeout(() => {
      // By now the stone may have moved to the holder, or be peeked again.
      const sp = shown && spotOf(shown, p.stone);
      if (sp && peek?.el !== p.el) p.el.style.zIndex = String(zOf(sp));
    }, MS);
  }

  function positionSlots(g: Geo) {
    slots.forEach((d, i) => {
      const left = g.holderLeft + i * PITCH * g.w;
      d.style.width = `${g.w}px`;
      d.style.height = `${RATIO * g.w}px`;
      d.style.transform = translate(left, g.holderTop);
    });
  }

  function update(next: GameState, animated: boolean) {
    const prev = shown;
    shown = next;
    const g = measure(next.deal);
    root.style.setProperty('--edge', `${E * g.w}px`);
    positionSlots(g);
    if (peek && prev && !sameSpot(spotOf(prev, peek.stone), spotOf(next, peek.stone))) endPeek(false);

    // A pair meets at the partner's slot, or at the first free slots when both come from the board.
    const pair = [...els.keys()].filter((s) => !spotOf(next, s));
    const partner = prev ? prev.holder.findIndex((s) => pair.includes(s)) : -1;
    let freeSlot = next.holder.length;

    next.deal.positions.forEach((_, s) => {
      const sp = spotOf(next, s);
      let el = els.get(s);
      if (!sp) {
        if (!el) return;
        els.delete(s);
        // A paired stone that is still upside-down was flipped by the move.
        if (el.dataset.side === 'back') {
          el.dataset.side = 'face';
          flip(el);
        }
        leave(el, g, partner >= 0 ? partner : Math.min(freeSlot++, slots.length - 1));
        return;
      }
      const fresh = !el;
      if (!el) {
        el = createStone(s, next.deal, sp.side);
        els.set(s, el);
        root.append(el);
      }
      if (el.dataset.side !== sp.side && animated) flip(el);
      el.dataset.side = sp.side;
      el.dataset.place = sp.place;
      el.style.width = `${g.w}px`;
      el.style.height = `${RATIO * g.w}px`;
      if (peek?.stone === s) return;
      el.style.zIndex = String(zOf(sp));
      // The holder closes its gap only once the pair has met there.
      const delay = pair.length > 0 && sp.place === 'holder' ? MS : 0;
      el.style.transition = animated && !fresh ? `transform ${MS}ms ${EASE} ${delay}ms` : 'none';
      const { left, top } = pixel(g, sp);
      el.style.transform = translate(left, top);
    });
  }

  root.addEventListener('pointerdown', (e) => {
    const state = shown;
    if (press || !state || e.button !== 0) return;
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
    if (peek) peek.el.style.transform = translate(peek.left + dx, peek.top + dy);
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
    if (p.kind === 'board') on.tapStone(p.stone);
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
      for (const el of els.values()) el.remove();
      els.clear();
      for (const el of fading) el.remove();
      fading.clear();
      endPeek(false);
      shown = null;
      update(state, false);
    },
    play(result) {
      update(result.state, true);
    },
    fall() {
      const state = shown;
      if (!state) return 0;
      let end = MS;
      fallOrder(state).forEach((s, i) => {
        const sp = spotOf(state, s);
        if (!sp) return;
        const delay = MS + FALL_DOUBLING_MS * Math.log2(i + 1);
        const zIndex = FALL_Z + zOf(sp);
        // The separate translate property leaves the stone's transform alone, so a resize cannot disturb the fall.
        els.get(s)?.animate(
          [
            { translate: '0 0', zIndex },
            { translate: '0 110vh', zIndex },
          ],
          { duration: FALL_MS, delay, easing: FALL_EASE, fill: 'forwards' },
        );
        end = delay + FALL_MS;
      });
      return end;
    },
  };
}
