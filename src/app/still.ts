import { drawStill, type Pose } from '../view/stage';
import { snap } from '../view/stone';

/** The white dragon: a blank stone in both sets. */
export const BLANK = 31;

export type Still = Parameters<typeof drawStill>[1];

/** A stone at rest, for a still picture. */
export function still(face: number, left: number, top: number, back = false, layer = 0): { face: number; pose: Pose } {
  return { face, pose: { left, top, layer, turn: back ? Math.PI : 0, opacity: 1, bias: 0, selected: false } };
}

/** Shows a picture on the canvas, which keeps the old one until then. Does nothing if it is the same. The attribute also tells tests what is shown. */
export async function show(canvas: HTMLCanvasElement, still: Still): Promise<void> {
  // Whole device pixels, or the browser would stretch the picture a little.
  const picture = { ...still, width: snap(still.width), height: snap(still.height) };
  const wanted = JSON.stringify({ ...picture, pixels: devicePixelRatio });
  if (canvas.dataset.picture === wanted) return;
  canvas.dataset.picture = wanted;
  await drawStill(canvas, picture);
  // Not if another picture is wanted by now: this one was left out then.
  if (canvas.dataset.picture === wanted) Object.assign(canvas.style, { width: `${picture.width}px`, height: `${picture.height}px` });
}

/** Calls `draw` whenever the element appears, or its size or that of the device pixels changes, and when the returned function is called. Never while it is hidden. */
export function whileShown(el: HTMLElement, draw: () => void): () => void {
  const run = () => {
    if (el.clientWidth > 0) draw();
  };
  new ResizeObserver(run).observe(el);
  const watchPixels = () =>
    matchMedia(`(resolution: ${devicePixelRatio}dppx)`).addEventListener(
      'change',
      () => {
        watchPixels();
        run();
      },
      { once: true },
    );
  watchPixels();
  return run;
}
