import { BACK_PADDING, backArt, type Look } from '../../art/backs';
import { faceUrls } from '../../art/faces';
import type { StoneSet } from '../../game/types';
import { RADIUS } from '../stone';

export const IVORY = '#f6f0de';
/** The art of a face covers the middle of the stone: 4% stay free on every side. */
const FREE = 0.04;

/** The size of a stone's face in device pixels, and how many of them are a css px. */
export interface Pixels {
  readonly width: number;
  readonly height: number;
  readonly scale: number;
}

/** Many faces in one picture, in rows of equal cells. Cell 0 is blank. */
export interface Faces {
  readonly canvas: HTMLCanvasElement;
  readonly columns: number;
  readonly rows: number;
  /** Cell of a face. */
  readonly cells: ReadonlyMap<number, number>;
}

/** In the memory of the CPU: the graphics card can then lose its memory without harm to the art, and to copy it there does not wait for anything. */
function canvas(width: number, height: number): CanvasRenderingContext2D {
  const el = document.createElement('canvas');
  el.width = width;
  el.height = height;
  const c = el.getContext('2d', { willReadFrequently: true, alpha: false })!;
  c.fillStyle = IVORY;
  c.fillRect(0, 0, width, height);
  return c;
}

/** Draws an svg at exactly this size. It gets the size as its own: Firefox draws nothing without one, and Safari would blow up a small picture. */
async function picture(svg: string, width: number, height: number, fit: 'meet' | 'slice'): Promise<HTMLImageElement> {
  const root = new DOMParser().parseFromString(svg, 'image/svg+xml').documentElement;
  root.setAttribute('width', String(width));
  root.setAttribute('height', String(height));
  root.setAttribute('preserveAspectRatio', `xMidYMid ${fit}`);
  const url = URL.createObjectURL(new Blob([new XMLSerializer().serializeToString(root)], { type: 'image/svg+xml' }));
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    return image;
  } finally {
    URL.revokeObjectURL(url);
  }
}

const texts = new Map<string, Promise<string>>();
function text(url: string): Promise<string> {
  let loaded = texts.get(url);
  if (!loaded) {
    loaded = fetch(url).then((r) => {
      if (!r.ok) throw new Error(`${url}: ${r.status}`);
      return r.text();
    });
    // Only what loaded is kept, so that the next try can load it.
    loaded.catch(() => texts.delete(url));
    texts.set(url, loaded);
  }
  return loaded;
}

export function blankFaces(): Faces {
  return { canvas: canvas(1, 1).canvas, columns: 1, rows: 1, cells: new Map() };
}

/** The last pictures of faces, the newest at the end: small and big stones take turns on the start screen. */
const recent = new Map<string, Promise<Faces>>();
export function drawFaces(set: StoneSet, faces: Iterable<number>, px: Pixels, largest: number): Promise<Faces> {
  const wanted = [...new Set(faces)].sort((a, b) => a - b);
  const key = `${set} ${wanted} ${px.width} ${px.height}`;
  const drawn = recent.get(key) ?? drawAll(set, wanted, px, largest);
  recent.delete(key);
  recent.set(key, drawn);
  // What failed is tried again.
  drawn.catch(() => recent.delete(key));
  if (recent.size > 3) recent.delete(recent.keys().next().value!);
  return drawn;
}

async function drawAll(set: StoneSet, faces: Iterable<number>, px: Pixels, largest: number): Promise<Faces> {
  const cells = new Map([...new Set(faces)].map((face, i) => [face, i + 1]));
  const count = cells.size + 1;
  const columns = Math.min(count, Math.max(1, Math.round(Math.sqrt((count * px.height) / px.width))));
  const rows = Math.ceil(count / columns);
  const fits = Math.min(1, largest / (columns * px.width), largest / (rows * px.height));
  const [w, h] = [Math.floor(px.width * fits), Math.floor(px.height * fits)];
  // Whole pixels: Firefox turns an svg into pixels first, and would blur them when it draws them in between.
  const [left, top] = [Math.round(w * FREE), Math.round(h * FREE)];
  const [artW, artH] = [w - 2 * left, h - 2 * top];
  const images = await Promise.all(
    [...cells].map(async ([face, cell]) => ({ cell, image: await picture(await text(faceUrls[set][face]!), artW, artH, 'meet') })),
  );
  const c = canvas(columns * w, rows * h);
  for (const { cell, image } of images) c.drawImage(image, (cell % columns) * w + left, Math.floor(cell / columns) * h + top, artW, artH);
  return { canvas: c.canvas, columns, rows, cells };
}

/** The whole back of a stone, corners included: without padding the art goes on under them, so no ivory shows at the outline. */
export async function drawBack(look: Look, px: Pixels): Promise<HTMLCanvasElement> {
  const art = backArt[look.back];
  const c = canvas(px.width, px.height);
  // Whole pixels, as for the faces.
  const free = look.padding ? Math.round(BACK_PADDING * px.width) : 0;
  const [w, h] = [px.width - 2 * free, px.height - 2 * free];
  const image = art.svg && (await picture(art.svg, w, h, 'slice'));

  const outline = () => {
    c.beginPath();
    c.roundRect(free, free, w, h, RADIUS * px.width);
  };
  c.save();
  if (look.padding) {
    outline();
    c.clip();
  }
  c.fillStyle = art.colour;
  c.fillRect(0, 0, px.width, px.height);
  if (image) c.drawImage(image, free, free, w, h);
  art.stripes?.forEach((colour, i) => {
    c.save();
    // From the lower left corner to the upper right one, and from the lower right one to the upper left one.
    c.translate(free + i * w, free + h);
    c.scale(i === 0 ? px.scale : -px.scale, -px.scale);
    c.rotate(Math.PI / 4);
    c.fillStyle = colour;
    const reach = (w + h) / px.scale;
    for (let at = 0; at < reach; at += 7) c.fillRect(at, -reach, 2, 2 * reach);
    c.restore();
  });
  outline();
  c.clip();
  c.lineWidth = 2 * art.rim.width * px.scale;
  c.strokeStyle = art.rim.colour;
  outline();
  c.stroke();
  c.restore();
  return c.canvas;
}
