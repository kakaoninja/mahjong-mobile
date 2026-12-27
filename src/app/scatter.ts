import { faceUrls } from '../art/faces';
import { createSlots, measure, placeSlots } from '../view/table';
import { E, K, RATIO, snap } from '../view/stone';
import type { Deal } from '../game/types';
import { show, still, whileShown } from './still';
import type { Settings } from './storage';

/** Stones on the start screen. */
const COUNT = 20;
/** Free room at the left and the top of the screen, in px, beside the safe areas. */
const MARGIN = 24;
/** How far the shadow of a stone on the top layer can reach beyond its side, in stone widths, and the blur beyond that, in px: this much stays free at the right and the bottom. */
const SHADOW = 0.47;
const BLUR = 5;
/** Chance of each layer, from the bottom. At most three layers. */
const LAYER_WEIGHTS = [0.6, 0.3, 0.1];
/** One stone in this many turns when upside-down stones are on. Counted, not drawn by chance: with 20 stones chance strays far from a third. */
const TURN_EVERY = 3;
/** Tries per stone before it is left out. */
const TRIES = 60;
/** A scatter with fewer stones than this is tried again, a few times: early stones can take the room of later ones. The fullest one is kept. */
const ENOUGH = 18;
const SCATTERS = 6;
/** Least gap between two stones of one layer, in stone widths. */
const GAP = 0.1;
/** A stone above the bottom layer covers this share of one stone below, at least, and at most. */
const PARTLY = [0.1, 0.9];
/**
 * The holder, as a full 5 x 7 board draws it: its two opposite corner stones, as [z, x, y]. The level is not chosen yet,
 * so the holder is the one of Easy to Extreme, which all share this size.
 */
const BOARD: Deal['positions'] = [
  [0, 0, 0],
  [0, 8, 12],
];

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
  /** Shows a new random scatter, and the holder if the mode is Shelf. */
  place(settings: Settings): void;
  /** Shows the faces, sides of the stones as the settings say. */
  update(settings: Settings): void;
  hide(): void;
}

/**
 * The stones behind the start screen. They look like the board, are straight, still and not tappable.
 * Each stone keeps its place and face; the settings only change the faces and the sides.
 * The holder is the row of four empty slots above the stones in Shelf mode. It is not tappable either.
 */
export function createScatter(container: HTMLElement, holder: HTMLElement): Scatter {
  let spots: Spot[] = [];
  /** Made anew each time the screen opens, so that it never shows an old scatter. */
  let canvas: HTMLCanvasElement | null = null;
  let last: Settings | null = null;
  const holderSlots = createSlots(holder);

  /** The holder's geometry, measured as for a board. */
  const holderGeometry = () => measure(container, { mode: 'shelf', positions: BOARD });

  function geometry(): Geo {
    const cs = getComputedStyle(container);
    const padL = parseFloat(cs.paddingLeft);
    const padB = parseFloat(cs.paddingBottom);
    const W = container.clientWidth - padL - parseFloat(cs.paddingRight);
    // In Shelf the stones lie below the holder; in Classic the whole height is free.
    const h = holderGeometry();
    const top = last?.mode === 'shelf' ? h.holderTop + (RATIO + E) * h.w : parseFloat(cs.paddingTop);
    const H = container.clientHeight - padB - top;
    const w = Math.min(72, Math.max(44, Math.min(W, H) * 0.15));
    // The top layer is drawn up and left by two layers' shift: the free area starts that much inside.
    const lift = 2 * K * w;
    const used = MARGIN + lift + SHADOW * w + BLUR;
    return {
      w,
      x0: padL + MARGIN + lift,
      y0: top + MARGIN + lift,
      fw: W - used - w * (1 + E),
      fh: H - used - w * (RATIO + E),
    };
  }

  /** The body of a stone in px. A layer is drawn up and left by K per layer. */
  function body(s: Spot, g: Geo): Rect {
    const shift = s.z * K * g.w;
    return { x: g.x0 + s.fx * g.fw - shift, y: g.y0 + s.fy * g.fh - shift, w: g.w, h: RATIO * g.w };
  }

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

  /** Each stone takes the first candidate that fits; a stone that finds none within TRIES is left out. */
  function sample(g: Geo): Spot[] {
    const list: Spot[] = [];
    for (let stone = 0; stone < COUNT; stone++) {
      for (let t = 0; t < TRIES; t++) {
        const cand = candidate(list, g);
        if (cand && fits([...list, cand], g)) {
          list.push(cand);
          break;
        }
      }
    }
    return list;
  }

  /** Draws the stones where their spots say, and places the holder, with the sizes of the current screen. */
  function render() {
    if (!last || !canvas) return;
    const h = holderGeometry();
    holder.style.setProperty('--stone', `${h.w}px`);
    placeSlots(holderSlots, h);
    const { stoneSet, back, padding, upsideDown } = last;
    const count = faceUrls[stoneSet].length;
    const g = geometry();
    void show(canvas, {
      width: container.clientWidth,
      height: container.clientHeight,
      w: g.w,
      set: stoneSet,
      look: { back, padding, highlight: false },
      stones: spots.map((s) => {
        const b = body(s, g);
        return still(Math.floor(s.r * count), snap(b.x), snap(b.y), upsideDown && s.turn, s.z);
      }),
    });
  }

  function build() {
    if (!canvas) container.append((canvas = document.createElement('canvas')));
    const g = geometry();
    spots = [];
    for (let i = 0; i < SCATTERS && spots.length < ENOUGH; i++) {
      const next = sample(g);
      if (next.length > spots.length) spots = next;
    }
    render();
  }

  // Scatters the stones when the screen has opened. After a resize they keep their places if they still fit, otherwise they are scattered again.
  whileShown(container, () => {
    if (canvas && fits(spots, geometry())) render();
    else build();
  });

  return {
    place(settings) {
      last = settings;
      container.hidden = false;
      holder.hidden = settings.mode !== 'shelf';
      // Otherwise the screen opens now. The stones then wait for the next frame: they come after the small ones on the card, so that
      // their faces are the last ones drawn, and are still there when only the back changes.
      if (canvas) build();
    },
    update(settings) {
      last = settings;
      render();
    },
    hide() {
      canvas?.remove();
      canvas = null;
      container.hidden = true;
      holder.hidden = true;
    },
  };
}
