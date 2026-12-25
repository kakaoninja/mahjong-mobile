/** Layer offset: higher layers shift up and left, in stone widths. */
export const K = 0.09;
/** Visible stone edge on the right and bottom, in stone widths. */
export const E = 0.09;
/** Stone height per stone width. */
export const RATIO = 4 / 3;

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
