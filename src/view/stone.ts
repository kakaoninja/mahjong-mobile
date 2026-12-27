/** Layer offset: higher layers shift up and left, in stone widths. */
export const K = 0.09;
/** Visible stone edge on the right and bottom, in stone widths. */
export const E = 0.09;
/** Stone height per stone width. */
export const RATIO = 4 / 3;
/** Radius of a stone's corners as in table.css, in stone widths. */
export const RADIUS = 0.09;

export type Side = 'face' | 'back';

/**
 * The nearest whole device pixel. Browsers may draw a resting stone on whole pixels but a moving one in between,
 * so a stone that rests on a whole pixel is in the same place when an animation starts.
 */
export function snap(px: number): number {
  return Math.round(px * devicePixelRatio) / devicePixelRatio;
}

/**
 * The height of a stone's face and the visible edge of its side, in whole device pixels, as its width already is (see measure in table.ts).
 * The edge is rounded up: the layers of a pile are up to that far apart, and no gap may show between them.
 */
export function size(w: number): { height: number; edge: number } {
  return { height: snap(RATIO * w), edge: Math.ceil(E * w * devicePixelRatio - 0.01) / devicePixelRatio };
}

export function translate(left: number, top: number): string {
  return `translate(${left}px, ${top}px)`;
}

/** A stone showing `faceUrl` on its front, or no face at all when null. `s` names it in data-stone. */
export function createStone(s: number, faceUrl: string | null, side: Side): HTMLElement {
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
  return el;
}
