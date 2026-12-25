import { faceUrls } from '../art/faces';
import { E, K, RATIO, type Piece, createPiece, drop, layer, snap, style, translate } from '../view/stone';
import type { Settings } from './storage';

/** Stones on the start screen. */
const COUNT = 20;
/** Keeps stones, shadows and edges inside the screen, in px, beside the safe areas. */
const MARGIN = 24;
/** Chance of each layer, from the bottom. At most three layers. */
const LAYER_WEIGHTS = [0.6, 0.3, 0.1];
/** One stone in this many turns when upside-down stones are on. Counted, not drawn by chance: with 20 stones chance strays far from a third. */
const TURN_EVERY = 3;
/** Most of a stone's area that may lie under the controls. */
const CARD_SHARE = 0.5;
/** Tries per stone before it is left out. */
const TRIES = 60;
/** A scatter with fewer stones than this is tried again, a few times: early stones can take the room of later ones. The fullest one is kept. */
const ENOUGH = 18;
const SCATTERS = 6;
/** Least gap between two stones of one layer, in stone widths. */
const GAP = 0.1;
/** A stone above the bottom layer covers this share of one stone below, at least, and at most. */
const PARTLY = [0.1, 0.9];

/** Where a stone is, as fractions of the free area, so that it stays inside on any screen size. */
interface Spot {
  fx: number;
  fy: number;
  z: number;
  /** Picks the face: a number in [0, 1) times the count of the stone set. */
  r: number;
  /** Shows its back when upside-down stones are on. */
  turn: boolean;
}

interface Geo {
  /** Stone width in px. */
  w: number;
  x0: number;
  y0: number;
  /** Size of the free area for the top-left corners of the base layer. */
  fw: number;
  fh: number;
}

interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface Scatter {
  /** Shows a new random scatter. */
  place(settings: Settings): void;
  /** Shows the faces, sides of the stones as the settings say. */
  update(settings: Settings): void;
  hide(): void;
}

/**
 * The stones behind the start screen. They look like the board, are straight, still and not tappable.
 * Each stone keeps its place and face; the settings only change the faces and the sides.
 */
export function createScatter(container: HTMLElement, card: HTMLElement): Scatter {
  let spots: Spot[] = [];
  let pieces: Piece[] = [];
  let last: Settings | null = null;

  function geometry(): Geo {
    const cs = getComputedStyle(container);
    const padL = parseFloat(cs.paddingLeft);
    const padT = parseFloat(cs.paddingTop);
    const W = container.clientWidth - padL - parseFloat(cs.paddingRight);
    const H = container.clientHeight - padT - parseFloat(cs.paddingBottom);
    const w = Math.min(72, Math.max(44, Math.min(W, H) * 0.15));
    // The top layer is drawn up and left by two layers' shift: the free area starts that much inside.
    const lift = 2 * K * w;
    return {
      w,
      x0: padL + MARGIN + lift,
      y0: padT + MARGIN + lift,
      fw: W - 2 * MARGIN - lift - w * (1 + E),
      fh: H - 2 * MARGIN - lift - w * (RATIO + E),
    };
  }

  /** The body of a stone in px. A layer is drawn up and left by K per layer. */
  function body(s: Spot, g: Geo): Rect {
    const shift = s.z * K * g.w;
    return { x: g.x0 + s.fx * g.fw - shift, y: g.y0 + s.fy * g.fh - shift, w: g.w, h: RATIO * g.w };
  }

  /** The body with its visible edge on the right and bottom. */
  const visible = (r: Rect, g: Geo): Rect => ({ x: r.x, y: r.y, w: r.w + E * g.w, h: r.h + E * g.w });

  function overlap(a: Rect, b: Rect): number {
    const w = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
    const h = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
    return w > 0 && h > 0 ? w * h : 0;
  }

  /** True when every stone above the bottom layer partly covers a stone below, and no two stones of one layer touch. */
  function fits(list: readonly Spot[], g: Geo): boolean {
    const boxes = list.map((s) => body(s, g));
    const gap = GAP * g.w;
    for (let i = 0; i < list.length; i++) {
      for (let j = i + 1; j < list.length; j++) {
        if (list[i].z !== list[j].z) continue;
        const a = boxes[i];
        const b = boxes[j];
        if (a.x < b.x + b.w + gap && b.x < a.x + a.w + gap && a.y < b.y + b.h + gap && b.y < a.y + a.h + gap) return false;
      }
    }
    return list.every((s, i) => {
      if (s.z === 0) return true;
      return list.some((t, j) => {
        if (t.z !== s.z - 1) return false;
        const share = overlap(boxes[j], boxes[i]) / (boxes[j].w * boxes[j].h);
        return share >= PARTLY[0] && share <= PARTLY[1];
      });
    });
  }

  function candidate(spots: readonly Spot[], g: Geo): Spot | null {
    let z = 0;
    const u = Math.random();
    let sum = 0;
    for (let k = 0; k < LAYER_WEIGHTS.length; k++) {
      sum += LAYER_WEIGHTS[k];
      if (u < sum) {
        z = k;
        break;
      }
    }
    const r = Math.random();
    const turn = spots.length % TURN_EVERY === 1;
    const below = spots.filter((s) => s.z === z - 1);
    if (z === 0 || below.length === 0) return { fx: Math.random(), fy: Math.random(), z: 0, r, turn };
    // Next to a stone below: an offset of a third to two thirds of its width, and of a fifth to a half of its height.
    const anchor = body(below[Math.floor(Math.random() * below.length)], g);
    const sign = () => (Math.random() < 0.5 ? -1 : 1);
    const dx = sign() * (0.3 + 0.4 * Math.random()) * g.w;
    const dy = sign() * (0.2 + 0.3 * Math.random()) * RATIO * g.w;
    const shift = z * K * g.w;
    const fx = (anchor.x + dx + shift - g.x0) / g.fw;
    const fy = (anchor.y + dy + shift - g.y0) / g.fh;
    if (fx < 0 || fx > 1 || fy < 0 || fy > 1) return null;
    return { fx, fy, z, r, turn };
  }

  /** Share of the stone's visible area under the controls. */
  function underCard(s: Spot, g: Geo, rect: Rect): number {
    const v = visible(body(s, g), g);
    return overlap(v, rect) / (v.w * v.h);
  }

  function sample(g: Geo): Spot[] {
    const c = container.getBoundingClientRect();
    const k = card.getBoundingClientRect();
    const rect = { x: k.left - c.left, y: k.top - c.top, w: k.width, h: k.height };
    const list: Spot[] = [];
    for (let stone = 0; stone < COUNT; stone++) {
      let best: Spot | null = null;
      let bestShare = Infinity;
      for (let t = 0; t < TRIES; t++) {
        const cand = candidate(list, g);
        if (!cand || !fits([...list, cand], g)) continue;
        const share = underCard(cand, g, rect);
        if (share < bestShare) {
          best = cand;
          bestShare = share;
        }
        if (share === 0) break;
      }
      if (best && bestShare <= CARD_SHARE) list.push(best);
    }
    return list;
  }

  function faceOf(s: Spot, settings: Settings): string {
    const urls = faceUrls[settings.stoneSet];
    return urls[Math.floor(s.r * urls.length)];
  }

  /** Puts the stones where their spots say, with the sizes of the current screen. */
  function render() {
    const g = geometry();
    container.style.setProperty('--stone', `${g.w}px`);
    spots.forEach((s, i) => {
      const p = pieces[i];
      const b = body(s, g);
      style(p, { width: `${g.w}px`, height: `${RATIO * g.w}px`, transform: translate(snap(b.x), snap(b.y)) });
      layer(p, s.z * 1000 + 500 + i, s.z * 1000 + 499);
    });
  }

  function removePieces() {
    pieces.forEach(drop);
    pieces = [];
    spots = [];
  }

  function build(settings: Settings) {
    container.hidden = false;
    removePieces();
    last = settings;
    const g = geometry();
    for (let i = 0; i < SCATTERS && spots.length < ENOUGH; i++) {
      const next = sample(g);
      if (next.length > spots.length) spots = next;
    }
    pieces = spots.map((_, i) => {
      const p = createPiece(i, faceUrls.riichi[0], 'face');
      container.append(p.shadow, p.el);
      return p;
    });
    update(settings);
    render();
  }

  function update(settings: Settings) {
    last = settings;
    spots.forEach((s, i) => {
      const p = pieces[i];
      p.el.querySelector('img')!.src = faceOf(s, settings);
      p.el.dataset.side = settings.upsideDown && s.turn ? 'back' : 'face';
    });
  }

  /** After a resize the stones keep their places if they still fit; otherwise they are placed again. */
  function fit() {
    if (!last || spots.length === 0) return;
    if (fits(spots, geometry())) render();
    else build(last);
  }

  window.addEventListener('resize', fit);

  return {
    place: build,
    update,
    hide() {
      removePieces();
      container.hidden = true;
    },
  };
}
