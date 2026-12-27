import { BufferAttribute, BufferGeometry } from 'three';
import { RADIUS, RATIO } from '../stone';

/** Thickness of a stone, in stone widths. It changes the length of the shadows, not the edge that shows on the screen (E). */
export const THICK = 0.25;
/** Width of the rounded edge round face and back, in stone widths. */
const BEVEL = 0.032;
/** Steps of a quarter turn of a corner, and of the bevel: with the smooth normals a single one looks round. Without a graphics card, every triangle counts. */
const CORNER_STEPS = 5;
const BEVEL_STEPS = 1;

/** What a vertex belongs to: `part` in the shaders. */
const FACE = 0;
const BACK = 1;
const SIDE = 2;

/**
 * One stone in stone widths, its middle at 0: x to the right, y down, z towards the viewer. The face is at the top (+z), the back below.
 * The bevel belongs to face and back, so that their art reaches the outline.
 */
export function stoneGeometry(): BufferGeometry {
  const position: number[] = [];
  const normal: number[] = [];
  const part: number[] = [];
  const index: number[] = [];

  // The corners from the lower right one on, clockwise on the screen: centre and direction of every point of the outline.
  const outline: [cx: number, cy: number, nx: number, ny: number][] = [];
  for (let corner = 0; corner < 4; corner++) {
    const cx = (corner === 0 || corner === 3 ? 1 : -1) * (0.5 - RADIUS);
    const cy = (corner < 2 ? 1 : -1) * (RATIO / 2 - RADIUS);
    for (let i = 0; i <= CORNER_STEPS; i++) {
      const a = (corner + i / CORNER_STEPS) * (Math.PI / 2);
      outline.push([cx, cy, Math.cos(a), Math.sin(a)]);
    }
  }
  const n = outline.length;

  /** A ring of the bevel: `tilt` 0 lies flat like the face, PI/2 stands like the side. up: 1 at the face, -1 at the back. */
  function ring(tilt: number, up: number, of: number): number {
    const first = position.length / 3;
    const r = RADIUS - BEVEL * (1 - Math.sin(tilt));
    for (const [cx, cy, nx, ny] of outline) {
      position.push(cx + nx * r, cy + ny * r, up * (THICK / 2 - BEVEL * (1 - Math.cos(tilt))));
      normal.push(nx * Math.sin(tilt), ny * Math.sin(tilt), up * Math.cos(tilt));
      part.push(of);
    }
    return first;
  }
  /** Joins two rings, the upper one first. Seen from outside, the triangles run anticlockwise. */
  function band(upper: number, lower: number) {
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      index.push(upper + i, upper + j, lower + i, upper + j, lower + j, lower + i);
    }
  }

  for (const [of, up] of [[FACE, 1], [BACK, -1]] as const) {
    let last = ring(0, up, of);
    for (let i = 1; i < n - 1; i++) index.push(last, last + (up > 0 ? i + 1 : i), last + (up > 0 ? i : i + 1));
    for (let s = 1; s <= BEVEL_STEPS; s++) {
      const next = ring((s / BEVEL_STEPS) * (Math.PI / 2), up, of);
      if (up > 0) band(last, next);
      else band(next, last);
      last = next;
    }
  }
  band(ring(Math.PI / 2, 1, SIDE), ring(Math.PI / 2, -1, SIDE));

  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(position), 3));
  geometry.setAttribute('normal', new BufferAttribute(new Float32Array(normal), 3));
  geometry.setAttribute('part', new BufferAttribute(new Float32Array(part), 1));
  geometry.setIndex(index);
  return geometry;
}
