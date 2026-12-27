import { DARKER, RADIUS, size } from './stone';

/** How far the soft shadows reach beyond a stone and its side, in px. */
const REACH = 24;

/**
 * The soft shadows as in table.css (.wide, .close and .shadow.lifted .close): how many stone edges each lies right and down, its blur, spread and darkness.
 * The first of `wide` shows only from one device pixel off the stone on (.wide::before).
 */
const WIDE = [[0, 14, 3, 0.1], [0, 14, 3, 0.26], [1, 14, 3, 0.35]];
const CLOSE = [[0, 5, 1, 0.45], [1, 5, 2, 0.6]];
const LIFTED_CLOSE = [[0, 5, 1, 0.3], [1, 5, 2, 0.4]];
/** The side is drawn in so many steps, as in table.css. */
const STEPS = 8;

/** A canvas in device pixels: as large as a stone and its side, and `reach` px more all round. */
function canvasFor(w: number, reach: number): CanvasRenderingContext2D {
  const { height, edge } = size(w);
  const canvas = document.createElement('canvas');
  canvas.width = Math.round((w + edge + 2 * reach) * devicePixelRatio);
  canvas.height = Math.round((height + edge + 2 * reach) * devicePixelRatio);
  return canvas.getContext('2d')!;
}

/** The outline of a face, `at` px from the upper left corner of the canvas and `more` px larger all round. */
function outline(c: CanvasRenderingContext2D, w: number, at: number, more: number, shift = 0) {
  const d = devicePixelRatio;
  c.beginPath();
  c.roundRect((at - more) * d - shift, (at - more) * d, (w + 2 * more) * d, (size(w).height + 2 * more) * d, (RADIUS * w + more) * d);
}

function drawShadows(w: number, reach: number, shadows: readonly (readonly number[])[]): string {
  const c = canvasFor(w, reach);
  // Only the shadow shall show, so what throws it lies outside the canvas.
  const outside = 2 * c.canvas.width;
  shadows.forEach(([edges, blur, spread, dark], i) => {
    c.shadowOffsetX = outside;
    c.shadowBlur = blur * devicePixelRatio;
    c.shadowColor = `rgba(0, 0, 0, ${dark})`;
    outline(c, w, reach + edges * size(w).edge, spread, outside);
    c.fill();
    if (i > 0 || shadows !== WIDE) return;
    c.shadowColor = 'transparent';
    c.globalCompositeOperation = 'destination-out';
    outline(c, w, reach, 1 / devicePixelRatio);
    c.fill();
    c.globalCompositeOperation = 'source-over';
  });
  return c.canvas.toDataURL();
}

/** The side of a stone from the colour at its face to the one at its bottom edge. */
function drawSide(w: number, top: string, bottom: string): string {
  const c = canvasFor(w, 0);
  for (let step = STEPS; step > 0; step--) {
    c.fillStyle = `color-mix(in srgb, ${bottom} ${(100 * (step - 1)) / (STEPS - 1)}%, ${top})`;
    outline(c, w, (size(w).edge * step) / STEPS, 0);
    c.fill();
  }
  return c.canvas.toDataURL();
}

/**
 * Draws the soft shadows and the sides of the stones once as pictures, which all stones of a table then share (.pictured in table.css).
 * As CSS shadows, Firefox would draw each of them anew for every stone and frame when the graphics card does not help. That takes it several times as long.
 * Until the pictures are ready, the stones have the CSS shadows.
 */
export function createPictures(root: HTMLElement): (w: number, layers: number) => void {
  const sheet = document.createElement('style');
  document.head.append(sheet);
  let drawn = '';
  /** Kept, so that the browser does not throw the decoded pictures away. */
  let images: HTMLImageElement[] = [];
  return (w, layers) => {
    const wanted = `${w} ${devicePixelRatio} ${layers}`;
    // A hidden table has no size.
    if (drawn === wanted || w <= 0) return;
    drawn = wanted;
    root.classList.remove('pictured');
    const { edge } = size(w);
    const reach = Math.ceil(REACH * devicePixelRatio) / devicePixelRatio;
    const styles = getComputedStyle(root);
    const [ivory, selected] = ['--ivory-side', '--selected-side'].map((name) => styles.getPropertyValue(name));
    const dark = (depth: number) => `color-mix(in srgb, #000 ${100 * (1 - (1 - DARKER) ** Math.max(depth, 0))}%, ${ivory})`;
    const pictures: [string, string][] = [
      ['.wide::before', drawShadows(w, reach, WIDE)],
      ['.close::before', drawShadows(w, reach, CLOSE)],
      ['.lifted .close::before', drawShadows(w, reach, LIFTED_CLOSE)],
      ...Array.from({ length: layers }, (_, depth): [string, string] => [`.side[data-depth='${depth}']`, drawSide(w, dark(depth - 1), dark(depth))]),
      ["[data-highlight='on'] & .stone[data-selected] .side", drawSide(w, selected, selected)],
    ];
    images = pictures.map(([, url]) => Object.assign(new Image(), { src: url }));
    void Promise.all(images.map((image) => image.decode())).then(
      () => {
        if (drawn !== wanted) return;
        const rules = pictures.map(([selector, url]) => `${selector.includes('&') ? selector.replace('&', '.pictured') : `.pictured ${selector}`} { background-image: url(${url}); }`);
        sheet.textContent = [
          `.pictured .soft::before { inset: -${reach}px -${reach + edge}px -${reach + edge}px -${reach}px; }`,
          `.pictured .side { inset: 0 -${edge}px -${edge}px 0; }`,
          ...rules,
        ].join('\n');
        root.classList.add('pictured');
      },
      () => {},
    );
  };
}
