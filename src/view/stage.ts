import {
  BackSide,
  BufferAttribute,
  BufferGeometry,
  Camera,
  CanvasTexture,
  Color,
  CustomBlending,
  DepthTexture,
  DoubleSide,
  DynamicDrawUsage,
  GLSL3,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  LessEqualCompare,
  LinearFilter,
  LinearMipmapNearestFilter,
  Mesh,
  NoBlending,
  OneFactor,
  OneMinusSrcAlphaFactor,
  RawShaderMaterial,
  RGFormat,
  RedFormat,
  Scene,
  Texture,
  UnsignedIntType,
  Vector2,
  Vector3,
  WebGLRenderTarget,
  WebGLRenderer,
  type IUniform,
} from 'three';
import type { Back } from '../art/backs';
import type { StoneSet } from '../game/types';
import { K, RADIUS, RATIO, size as stoneSize } from './stone';
import { blankFaces, drawBack, drawFaces, type Faces, type Pixels } from './stage/art';
import { BEVEL, THICK, stoneGeometry } from './stage/geometry';
import {
  heightVertex,
  shadowFragment,
  shadowVertex,
  stoneFragment,
  stoneOpenFragment,
  stoneOpenVertex,
  stoneVertex,
  tableFragment,
  tableOpenFragment,
  tableOpenVertex,
  tableVertex,
} from './stage/shaders';

export { THICK };

/** Where a stone is and how it looks right now. */
export interface Pose {
  /** Screen position in css px of the upper left corner of its face, in the canvas. The height is already contained in it. */
  left: number;
  top: number;
  /** Height of its base above the table, in layers; fractions are fine. Decides depth and where its shadow falls. World position = screen position + shift * layer (see size in stone.ts). */
  layer: number;
  /** Turn round its upright (screen y) axis in radians, like rotateY in CSS: 0 face up, PI back up. Around the centre of width and thickness. */
  turn: number;
  /** 0 to 1. Its shadow fades with it. */
  opacity: number;
  /** Drawn as if this many layers higher, without moving its shadow: for flying stones that pass over others of their layer. Up to about 900. */
  bias: number;
  selected: boolean;
  /** It is on its way: the light around the stones is only worked out again where stones have come to rest or have left. */
  moving?: boolean;
}

export interface StageLook {
  back: Back;
  padding: boolean;
  highlight: boolean;
}

export interface Stage {
  /** Transparent: the table is CSS below it. Its upper left corner must lie on a whole device pixel, or the faces blur. */
  readonly canvas: HTMLCanvasElement;
  /** Size of the canvas and stone width, in css px. Reads devicePixelRatio, so call it when that changes too. Does nothing if all is as before. */
  resize(width: number, height: number, w: number): void;
  setLook(look: StageLook): void;
  /** Faces of the stones, by index; replaces all stones, and hides them until they get a pose. */
  setStones(set: StoneSet, faces: readonly number[]): void;
  /** null hides the stone. Marks the picture as out of date; does not draw. The pose is copied. */
  setPose(stone: number, pose: Readonly<Pose> | null): void;
  /** Draws now what has changed. Returns whether the light around the stones still lags behind: then call it again for the next frame. */
  render(): boolean;
  /** Resolves once faces and backs for the current stones, look and size are drawn; the stage draws itself again then. A later call that needs new ones replaces it. */
  readonly ready: Promise<void>;
  dispose(): void;
}

/*
 * The light. One direction, from the lower right, and an even fill that is stronger from above and a little from the top right.
 * The strengths are linear light; a lit level face gets exactly 1, so its colours stay as they are.
 */
/**
 * Pixels of the shadow map per stone width. The blur of the shadow edges is always 5 of them wide, so fewer make it softer.
 * A multiple of 6, so that all places of a layer (half a stone, in both directions) are whole pixels apart.
 */
const SHADOW_TEXELS = 24;
/** How far the shadow of a stone falls to the right and down for each layer of height, in stone widths: negative, so to the left and up. There it only shows as far as it is longer than K. Whole pixels of the shadow map, or its edges would fall differently on every layer. */
const CAST = [-4 / SHADOW_TEXELS, -4 / SHADOW_TEXELS] as const;
/** What a level face gets in the shadow. */
const FILL_UP = 0.46;
/** How much more the fill is where it comes from than on a surface at right angles to that. */
const FILL_SLOPE = 0.2;
const FILL_AXIS = new Vector3(0.45, -0.35, 1).normalize();
/** The fill is a little warm, or ivory looks like grey dirt in the shadow. */
const FILL_COLOUR = [1.03, 1, 0.88];
/** The side in full light, and as it shows at the right of a resting selected stone. */
const SIDE = '#ecdab0';
const SELECTED_SIDE = '#b47f22';
const RING = '#f2b63c';
/** css px. */
const RING_WIDTH = 3;

/** Level surfaces less than this below what casts the shadow stay lit, in stone widths. */
const SHADOW_BIAS = 0.03;
/** How far around a point things take fill light away from it, in stone widths, and how strongly. */
const REACH = 3;
const OCCLUSION = 3;
/** The share of it that also dims the sun. Without it, corners between walls that face the light would hardly show. */
const IN_SUN = 0.6;
/** How much stronger it is in the groove between two stones that lie on each other. There it dims the sun as much as the fill. */
const IN_GROOVE = 0.7;
/** What stands less than this above a level point takes no light from it, in stone widths. More of it makes the seams between stones side by side lighter. On upright sides it is less, or the seams would not reach the corners. */
const OPEN_BIAS = 0.09;
/** Pixels per stone width of the map of heights. Its edges are as soft as one of them is wide. */
const HEIGHT_TEXELS = 8;
/** The same for a second, sharper one, which shows exactly where a stone on top ends. */
const TOP_TEXELS = 72;
/** Points per stone width that the occlusion is worked out for, and how many places each of them looks at. */
const OPEN_TEXELS = 24;
const OPEN_SAMPLES = 48;
/** Texels of the tile of a stone: its face with the rim and the sides folded out around it, and one left free on each side. */
const TILE = [1, RATIO].map((side) => Math.ceil((side + 2 * THICK) * OPEN_TEXELS) + 2) as [number, number];
/**
 * While stones move, only the places around them are drawn again, and of the occlusion no more than this each frame: tiles of stones, and
 * squares of the table, the nearest first. So it lags a few frames behind, but ends up the same as if all were drawn at once.
 */
const TILES_PER_FRAME = 10;
const SQUARES_PER_FRAME = 8;
/** Side of such a square, in stone widths. */
const SQUARE = 1;
/** With more moving stones than this (a new game, a lost one) their own tiles are not kept up to date on the way. */
const CROWD = 12;
/** A stone further than this from where it lay, in stone widths, no longer takes light from others there. A turning one never is. */
const AWAY = 0.1;
/** How far a change of the heights can be noticed on the table and on the stones, in stone widths. The sides of the stones look further, see OCCLUDE. */
const TABLE_REACH = REACH + 0.4;
const STONE_REACH = 1.7 * REACH + 0.6;
/** How many places are drawn one by one. More are joined. */
const MOST_PARTS = 4;

/** Heights up to which shadows and depths differ, in layers. */
const SHADOW_LAYERS = 64;
const DEPTH_LAYERS = [-4, 1000] as const;
/** Boards up to this many layers high are shaded up to the edge of the canvas. */
const HIGHEST = 10;

/** Device pixels per css px: more do not show. */
const MAX_SCALE = 3;

const light = new Vector3(-CAST[0] / THICK, -CAST[1] / THICK, 1).normalize();
const fill = FILL_UP - FILL_SLOPE * FILL_AXIS.z;
const sun = FILL_COLOUR.map((c) => (1 - FILL_UP * c) / light.z);
/** What the right side of a resting stone gets. */
const atRight = FILL_COLOUR.map((c, i) => Math.sqrt((fill + FILL_SLOPE * FILL_AXIS.x) * c + Math.max(light.x, 0) * sun[i]!));

const float = (n: number) => n.toFixed(6);
const vec = (...n: number[]) => `vec${n.length}(${n.map(float).join(', ')})`;
/** An sRGB colour as the shaders use it: they never convert it. */
function rgb(css: string, light = [1, 1, 1]): string {
  const c = parseInt(css.slice(1), 16);
  return vec(...[c >> 16, (c >> 8) & 255, c & 255].map((v, i) => v / 255 / light[i]!));
}

const defines = {
  THICK: float(THICK),
  BEVEL: float(BEVEL),
  RATIO: float(RATIO),
  RADIUS: float(RADIUS),
  /** Shift of the shadow, per px of height. */
  SLOPE: vec(CAST[0] / THICK, CAST[1] / THICK),
  LIGHT: vec(light.x, light.y, light.z),
  SUN: vec(...sun),
  FILL: float(fill),
  FILL_COLOUR: vec(...FILL_COLOUR),
  FILL_SLOPE: float(FILL_SLOPE),
  FILL_AXIS: vec(FILL_AXIS.x, FILL_AXIS.y, FILL_AXIS.z),
  REACH: float(REACH),
  IN_SUN: float(IN_SUN),
  IN_GROOVE: float(IN_GROOVE),
  OPEN_BIAS: float(OPEN_BIAS),
  HEIGHT_TEXELS: float(HEIGHT_TEXELS),
  TOP_TEXELS: float(TOP_TEXELS),
  OCCLUSION: float(OCCLUSION),
  SAMPLES: OPEN_SAMPLES,
  TILE: vec(TILE[0] / OPEN_TEXELS, TILE[1] / OPEN_TEXELS),
  SIDE: rgb(SIDE),
  SELECTED_SIDE: rgb(SELECTED_SIDE, atRight),
  /** Half the width of the blur, as a share of the bias. */
  BLUR_BIAS: float(2.5 / SHADOW_TEXELS / SHADOW_BIAS),
  RING: rgb(RING),
  RING_WIDTH: float(RING_WIDTH),
};

/** Numbers per stone in `poses`: left, top, layer, turn, opacity, bias, selected, shown. */
const FIELDS = 8;

/** The stones of one draw call. The numbers per stone are `place`, `state` and `tile` in the shaders. */
interface Batch {
  readonly geometry: InstancedBufferGeometry;
  readonly meshes: readonly Mesh[];
  place: InstancedBufferAttribute;
  state: InstancedBufferAttribute;
  tile: InstancedBufferAttribute;
}

function perStone(count: number, numbers: number): InstancedBufferAttribute {
  return new InstancedBufferAttribute(new Float32Array(count * numbers), numbers).setUsage(DynamicDrawUsage);
}

interface Rect {
  readonly left: number;
  readonly top: number;
  readonly right: number;
  readonly bottom: number;
}
const joined = (a: Rect, b: Rect): Rect => ({
  left: Math.min(a.left, b.left),
  top: Math.min(a.top, b.top),
  right: Math.max(a.right, b.right),
  bottom: Math.max(a.bottom, b.bottom),
});
const grown = (r: Rect, by: number): Rect => ({ left: r.left - by, top: r.top - by, right: r.right + by, bottom: r.bottom + by });
const areaOf = (r: Rect) => (r.right - r.left) * (r.bottom - r.top);
const meet = (a: Rect, b: Rect) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
/** How far apart they are, along the axis where they are further apart. */
const between = (a: Rect, b: Rect) => Math.max(0, a.left - b.right, b.left - a.right, a.top - b.bottom, b.top - a.bottom);

/** Turns places into whole pixels of a picture this large, and joins them where that saves work. */
function partsOf(places: readonly Rect[], scale: number, width: number, height: number): Rect[] {
  const parts: Rect[] = [];
  for (const p of places) {
    const r = {
      left: Math.max(0, Math.floor(p.left * scale)),
      top: Math.max(0, Math.floor(p.top * scale)),
      right: Math.min(width, Math.ceil(p.right * scale)),
      bottom: Math.min(height, Math.ceil(p.bottom * scale)),
    };
    if (r.left < r.right && r.top < r.bottom) parts.push(r);
  }
  if (parts.length > 3 * CROWD) return [parts.reduce(joined)];
  while (parts.length > 1) {
    let [least, first, second] = [Infinity, 0, 0];
    for (let i = 0; i < parts.length; i++) {
      for (let j = 0; j < i; j++) {
        const more = areaOf(joined(parts[i]!, parts[j]!)) - areaOf(parts[i]!) - areaOf(parts[j]!);
        if (more < least) [least, first, second] = [more, j, i];
      }
    }
    if (least > 0 && parts.length <= MOST_PARTS) break;
    parts[first] = joined(parts[first]!, parts[second]!);
    parts.splice(second, 1);
  }
  return parts;
}

function textureOf(canvas: HTMLCanvasElement): Texture {
  const t = new CanvasTexture(canvas);
  t.flipY = false;
  t.minFilter = LinearMipmapNearestFilter;
  t.magFilter = LinearFilter;
  return t;
}

export function createStage(): Stage {
  const canvas = document.createElement('canvas');
  // Without a graphics card the browser refuses this, and draws in software when asked again. Then smooth outlines and ambient occlusion would cost too much.
  // The picture stays from frame to frame, as mostly only a part of it is drawn again.
  const options = { alpha: true, antialias: true, stencil: false, preserveDrawingBuffer: true };
  const fast = canvas.getContext('webgl2', { ...options, failIfMajorPerformanceCaveat: true });
  const context = fast ?? canvas.getContext('webgl2', { ...options, antialias: false });
  if (!context) throw new Error('This browser cannot draw the stones: it has no WebGL 2.');
  const renderer = new WebGLRenderer({ ...options, canvas, context });
  renderer.setClearColor(new Color(0), 0);

  /** A map of depths. three.js cannot do without a colour, so it gets a small one. */
  function depthMap(): WebGLRenderTarget {
    const depth = new DepthTexture(1, 1, UnsignedIntType);
    // Compared in hardware, four texels at a time.
    depth.compareFunction = LessEqualCompare;
    depth.minFilter = depth.magFilter = LinearFilter;
    return new WebGLRenderTarget(1, 1, { format: RedFormat, depthTexture: depth });
  }
  const shadowMap = depthMap();
  const heightMap = depthMap();
  const topMap = depthMap();
  // Firefox does not refuse, but it names the software that draws.
  const occluded = fast !== null && !/llvmpipe|softpipe/i.test(String(fast.getParameter(fast.RENDERER)));

  /** How much of the light from all around arrives on the stones and on the table; for the stones also where another lies on top. */
  const stoneOpen = new WebGLRenderTarget(1, 1, { depthBuffer: false });
  const tableOpen = new WebGLRenderTarget(1, 1, { format: RGFormat, depthBuffer: false });

  let faces: Faces = blankFaces();
  const uniforms = {
    w: { value: 1 },
    stretch: { value: 0 },
    shear: { value: 0 },
    scale: { value: 1 },
    size: { value: new Vector2(1, 1) },
    depthRange: { value: new Vector2(0, 1) },
    shadowOrigin: { value: new Vector2(0, 0) },
    shadowSize: { value: new Vector2(1, 1) },
    shadowTop: { value: 1 },
    shadowTexels: { value: new Vector2(1, 1) },
    shadowBias: { value: SHADOW_BIAS / (THICK * SHADOW_LAYERS) },
    shadowMap: { value: shadowMap.depthTexture! } as IUniform<Texture>,
    heights: { value: heightMap.depthTexture! } as IUniform<Texture>,
    tops: { value: topMap.depthTexture! } as IUniform<Texture>,
    heightSize: { value: new Vector2(1, 1) },
    tiles: { value: new Vector2(1, 1) },
    faces: { value: textureOf(faces.canvas) },
    back: { value: textureOf(faces.canvas) },
    grid: { value: new Vector2(1, 1) },
  };
  const program = { glslVersion: GLSL3, uniforms, defines: occluded ? { ...defines, OCCLUDED: '' } : defines };
  // The canvas is premultiplied, and so is what the shaders return.
  const blended = {
    transparent: true,
    blending: CustomBlending,
    blendSrc: OneFactor,
    blendDst: OneMinusSrcAlphaFactor,
  } as const;
  const onStones = { ...program, uniforms: { ...uniforms, open: { value: stoneOpen.texture } } };
  const onTable = { ...program, uniforms: { ...uniforms, open: { value: tableOpen.texture } } };
  const solidStone = new RawShaderMaterial({ ...onStones, vertexShader: stoneVertex, fragmentShader: stoneFragment });
  // A stone is convex, so without its back faces nothing of its inside shows.
  const fadingStone = new RawShaderMaterial({ ...onStones, ...blended, vertexShader: stoneVertex, fragmentShader: stoneFragment });
  const table = new RawShaderMaterial({ ...onTable, ...blended, depthWrite: false, side: DoubleSide, vertexShader: tableVertex, fragmentShader: tableFragment });
  // y runs down in the world but up in the map, so what the light sees of a stone counts as its back faces.
  const shadow = new RawShaderMaterial({ ...program, side: BackSide, vertexShader: shadowVertex, fragmentShader: shadowFragment });
  const fromAbove = new RawShaderMaterial({ ...program, side: BackSide, vertexShader: heightVertex, fragmentShader: shadowFragment });
  const flat = { ...program, blending: NoBlending, depthTest: false, depthWrite: false, side: DoubleSide } as const;
  const openStone = new RawShaderMaterial({ ...flat, vertexShader: stoneOpenVertex, fragmentShader: stoneOpenFragment });
  const openTable = new RawShaderMaterial({ ...flat, vertexShader: tableOpenVertex, fragmentShader: tableOpenFragment });

  const camera = new Camera();
  const scene = new Scene();
  const shadowScene = new Scene();
  const heightScene = new Scene();
  const stoneOpenScene = new Scene();
  const tableOpenScene = new Scene();
  const shape = stoneGeometry();

  function add<T extends BufferGeometry>(to: Scene, geometry: T, material: RawShaderMaterial, order: number): Mesh {
    const mesh = new Mesh(geometry, material);
    mesh.frustumCulled = false;
    mesh.renderOrder = order;
    to.add(mesh);
    return mesh;
  }
  function batch(material: RawShaderMaterial, order: number): Batch {
    const geometry = new InstancedBufferGeometry();
    geometry.index = shape.index;
    for (const name in shape.attributes) geometry.setAttribute(name, shape.attributes[name]!);
    const meshes = [
      add(scene, geometry, material, order),
      add(shadowScene, geometry, shadow, order),
      add(heightScene, geometry, fromAbove, order),
      add(stoneOpenScene, geometry, openStone, order),
    ];
    return { geometry, meshes, place: perStone(0, 4), state: perStone(0, 4), tile: perStone(0, 1) };
  }
  const solid = batch(solidStone, 0);
  const ground = new BufferGeometry();
  ground.setAttribute('corner', new BufferAttribute(new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), 2));
  ground.setIndex([0, 2, 1, 1, 2, 3]);
  add(scene, ground, table, 1);
  add(tableOpenScene, ground, openTable, 0);
  const fading = batch(fadingStone, 2);

  let stones: readonly number[] = [];
  let stoneSet: StoneSet = 'traditional';
  let look: StageLook = { back: 'plain', padding: true, highlight: true };
  let px: Pixels = { width: 1, height: 1, scale: 1 };
  /** css px; 0 before the first resize. */
  let width = 0;
  let height = 0;
  let w = 1;
  /** How far a layer shifts on the screen, in css px. */
  let shift = 0;
  let capacity = 0;
  let poses = new Float32Array(0);
  const next = new Float32Array(FIELDS);
  /** The poses in which the stones stand in the maps of heights: where they came to rest. Hidden once they are away from there. */
  let settled = new Float32Array(0);
  let moving: boolean[] = [];
  /** In css px, as last drawn: where a stone shows in the picture, the same with its shadow, and where it is in the shadow map. */
  interface Places {
    readonly body: Rect;
    readonly picture: Rect;
    readonly shadow: Rect;
  }
  const drawn = new Map<number, Places>();
  /** All stones, the lowest first. */
  let order: number[] = [];
  const isAbove = (a: number, b: number) => heightOf(a) - heightOf(b);
  const heightOf = (s: number) => poses[s * FIELDS + 2]! + poses[s * FIELDS + 5]!;

  /** What is out of date: everything, or these stones. */
  let whole = true;
  const touched = new Set<number>();
  /** Tiles and squares of the table whose occlusion is out of date, and how near the change was, in css px. */
  const staleTiles = new Map<number, number>();
  const staleSquares = new Map<number, number>();

  let token = 0;
  let ready: Promise<void> = Promise.resolve();
  /** What the art on the graphics card was drawn for. */
  let facesFor = '';
  let facesSet: StoneSet | null = null;
  let backFor = '';
  /** Settled while there is a graphics context. */
  let alive: Promise<void> = Promise.resolve();
  let revive = () => {};
  let disposed = false;

  function swap(uniform: IUniform<Texture>, art: HTMLCanvasElement) {
    uniform.value.dispose();
    uniform.value = textureOf(art);
    whole = true;
  }
  function useFaces(f: Faces) {
    faces = f;
    uniforms.grid.value.set(f.columns, f.rows);
    swap(uniforms.faces, f.canvas);
  }

  /** Draws the art that is missing, then the picture. */
  async function load(): Promise<void> {
    const mine = ++token;
    // Usually several things change at once: wait for all of them.
    await null;
    if (mine !== token) return ready;
    const wanted = `${stoneSet} ${[...new Set(stones)].sort((a, b) => a - b)} ${px.width} ${px.height}`;
    const wantedBack = `${look.back} ${look.padding} ${px.width} ${px.height} ${px.scale}`;
    const set = stoneSet;
    const [f, b] = await Promise.all([
      wanted === facesFor ? null : drawFaces(set, stones, px, renderer.capabilities.maxTextureSize),
      wantedBack === backFor ? null : drawBack(look, px),
    ]);
    if (disposed) return;
    // Something else is wanted by now: whoever waits for this waits for that.
    if (mine !== token) return ready;
    if (f) {
      facesFor = wanted;
      facesSet = set;
      useFaces(f);
    }
    if (b) {
      backFor = wantedBack;
      swap(uniforms.back, b);
    }
    await alive;
    if (mine !== token) return ready;
    draw();
  }
  function reload() {
    if (width > 0) ready = load();
  }

  canvas.addEventListener('webglcontextlost', () => {
    alive = new Promise((resolve) => (revive = resolve));
    reload();
  });
  // three.js listens first and starts afresh: it sends geometry and art to the graphics card again when they are next drawn.
  canvas.addEventListener('webglcontextrestored', () => {
    whole = true;
    revive();
  });

  /** Where a stone lies if everything moves by `slope` for each px of its height, in css px. */
  function boxOf(from: Float32Array, s: number, [slopeX, slopeY]: readonly [number, number]): Rect {
    const at = s * FIELDS;
    const layer = from[at + 2]!;
    const [upright, flat] = [Math.abs(Math.sin(from[at + 3]!)), Math.abs(Math.cos(from[at + 3]!))];
    const across = ((flat + upright * THICK) / 2) * w;
    const down = (RATIO / 2) * w + uniforms.stretch.value;
    const up = ((upright + flat * THICK) / 2) * w;
    const middle = (layer + 0.5) * THICK * w;
    const x = from[at]! + 0.5 * w + shift * layer + slopeX * middle;
    const y = from[at + 1]! + down + shift * layer + slopeY * middle;
    const [right, below] = [across + Math.abs(slopeX) * up, down + Math.abs(slopeY) * up];
    return { left: x - right, top: y - below, right: x + right, bottom: y + below };
  }
  const moved = (r: Rect, x: number, y: number): Rect => ({ left: r.left + x, top: r.top + y, right: r.right + x, bottom: r.bottom + y });
  const SLOPE = [CAST[0] / THICK, CAST[1] / THICK] as const;
  const UPRIGHT = [0, 0] as const;
  /** Where the stone itself shows on the screen. */
  function bodyOf(s: number): Rect {
    const shear = uniforms.shear.value;
    return grown(moved(boxOf(poses, s, [-shear, -shear]), shift, shift), 0.02 * w + 1);
  }
  /** With the places its shadow can fall on: from the table up to its own height. */
  function placesOf(s: number): Places {
    const shear = uniforms.shear.value;
    const at = s * FIELDS;
    const shadow = boxOf(poses, s, SLOPE);
    const top = Math.max(0, (poses[at + 2]! + 0.5) * THICK * w + ((Math.abs(Math.sin(poses[at + 3]!)) + THICK) / 2) * w);
    const onTable = moved(shadow, shift, shift);
    const highest = moved(onTable, top * (-SLOPE[0] - shear), top * (-SLOPE[1] - shear));
    // The blur reaches 2.5 pixels of the shadow map further.
    const fall = grown(joined(onTable, highest), (3.5 / SHADOW_TEXELS) * w);
    const body = bodyOf(s);
    return { body, picture: joined(body, fall), shadow };
  }

  const isShown = (from: Float32Array, s: number) => from[s * FIELDS + 7]! > 0 && from[s * FIELDS + 4]! > 0;
  /** Where a tile gets its light: a stone that has not left its place keeps the light it has there. */
  const litAt = (s: number) => (isShown(settled, s) ? settled : poses);

  /** Marks what a stone that has come or gone takes light from, or no longer does. */
  function touchLight(s: number, box: Rect) {
    // Then all of it is worked out anyway.
    if (whole) return;
    const top = (settled[s * FIELDS + 2]! + 1) * THICK * w;
    const mark = (stale: Map<number, number>, i: number, far: number) => stale.set(i, Math.min(far, stale.get(i) ?? Infinity));
    for (const other of order) {
      // Light comes from above, so what lies higher does not notice.
      if (other === s || !isShown(poses, other) || litAt(other)[other * FIELDS + 2]! * THICK * w >= top) continue;
      const far = between(box, boxOf(litAt(other), other, UPRIGHT));
      if (far < STONE_REACH * w) mark(staleTiles, other, far);
    }
    const [columns, rows] = squares();
    const side = SQUARE * w;
    for (let y = 0; y < rows; y++) {
      for (let x = 0; x < columns; x++) {
        const far = between(box, { left: x * side, top: y * side, right: (x + 1) * side, bottom: (y + 1) * side });
        if (far < TABLE_REACH * w) mark(staleSquares, y * columns + x, far);
      }
    }
  }
  const squares = () => [tableOpen.width, tableOpen.height].map((side) => Math.ceil(side / (SQUARE * OPEN_TEXELS))) as [number, number];

  /** Follows a stone that has changed in the maps of heights. Adds the places there that change to `places`. */
  function settle(s: number, places: Rect[]) {
    const at = s * FIELDS;
    const was = isShown(settled, s);
    const is = isShown(poses, s);
    const leave = () => {
      const box = boxOf(settled, s, UPRIGHT);
      places.push(box);
      touchLight(s, box);
      settled[at + 7] = 0;
    };
    // A stone that turns shows its other side from here on. Upside down it looks the same from above.
    const side = (Math.round(poses[at + 3]! / Math.PI) % 2) * Math.PI;
    if (is && !moving[s]) {
      if (was && poses[at] === settled[at] && poses[at + 1] === settled[at + 1] && poses[at + 2] === settled[at + 2]) {
        settled[at + 4] = poses[at + 4]!;
      } else {
        if (was) leave();
        settled.set(poses.subarray(at, at + FIELDS), at);
        const box = boxOf(settled, s, UPRIGHT);
        places.push(box);
        touchLight(s, box);
        staleTiles.set(s, -1);
      }
    } else if (was && (!is || Math.hypot(poses[at]! - settled[at]!, poses[at + 1]! - settled[at + 1]!) > AWAY * w)) {
      leave();
      staleTiles.set(s, -1);
    }
    if (isShown(settled, s) && Math.abs(settled[at + 3]! - side) > 1e-3) {
      settled[at + 3] = side;
      staleTiles.set(s, -1);
    }
    if (!is) staleTiles.delete(s);
  }

  /** Puts these stones into the two batches, as they are in `from`. */
  function arrange(from: (s: number) => Float32Array, wanted: (s: number) => boolean) {
    // Solid stones from the top down, so that nothing is painted that a higher one covers; fading ones the other way round, so that the lower ones show through.
    let solids = 0;
    let fades = 0;
    const opacity = (s: number) => from(s)[s * FIELDS + 4]!;
    for (const s of order) if (isShown(from(s), s) && opacity(s) < 1 && wanted(s)) put(fading, fades++, s, from(s));
    for (let i = order.length - 1; i >= 0; i--) {
      const s = order[i]!;
      if (isShown(from(s), s) && opacity(s) >= 1 && wanted(s)) put(solid, solids++, s, from(s));
    }
    show(solid, solids);
    show(fading, fades);
  }
  function put(b: Batch, i: number, s: number, from: Float32Array) {
    const at = s * FIELDS;
    const layer = from[at + 2]!;
    const place = b.place.array;
    const state = b.state.array;
    place[i * 4] = from[at]! + 0.5 * w + shift * layer;
    place[i * 4 + 1] = from[at + 1]! + (RATIO / 2) * w + shift * layer + uniforms.stretch.value;
    place[i * 4 + 2] = layer * THICK * w;
    place[i * 4 + 3] = from[at + 3]!;
    state[i * 4] = from[at + 4]!;
    state[i * 4 + 1] = from[at + 5]! * THICK * w;
    state[i * 4 + 2] = faces.cells.get(stones[s]!) ?? 0;
    state[i * 4 + 3] = look.highlight ? from[at + 6]! : 0;
    b.tile.array[i] = s;
  }
  function show(b: Batch, count: number) {
    b.geometry.instanceCount = count;
    for (const m of b.meshes) m.visible = count > 0;
    b.place.needsUpdate = b.state.needsUpdate = b.tile.needsUpdate = true;
  }

  /** Draws a part of a map or of the canvas (null), in its pixels. What lies beside it stays. */
  function drawPart(target: WebGLRenderTarget | null, what: Scene, part: Rect) {
    const [across, down] = [part.right - part.left, part.bottom - part.top];
    if (target) {
      target.scissorTest = true;
      target.scissor.set(part.left, part.top, across, down);
      renderer.setRenderTarget(target);
    } else {
      renderer.setRenderTarget(null);
      renderer.setScissorTest(true);
      // The canvas counts from below.
      renderer.setScissor(part.left, canvas.height - part.bottom, across, down);
    }
    renderer.render(what, camera);
  }
  const everywhere: Rect = { left: -Infinity, top: -Infinity, right: Infinity, bottom: Infinity };
  /** The stones that show in a part of a map, whose pixels are 1 / scale css px large and whose corner lies at x, y. */
  function showIn(part: Rect, scale: number, box: (s: number) => Rect, x = 0, y = 0): (s: number) => boolean {
    const place = moved({ left: part.left / scale, top: part.top / scale, right: part.right / scale, bottom: part.bottom / scale }, x, y);
    const around = grown(place, 1);
    return (s) => meet(around, box(s));
  }

  function draw(): boolean {
    if (width === 0 || disposed || renderer.getContext().isContextLost()) return false;
    if (!whole && touched.size === 0 && staleTiles.size === 0 && staleSquares.size === 0) return false;
    order.sort(isAbove);

    const picturePlaces: Rect[] = [];
    const shadowPlaces: Rect[] = [];
    const heightPlaces: Rect[] = [];
    for (const s of whole ? order : touched) {
      const before = drawn.get(s);
      const now = isShown(poses, s) ? placesOf(s) : undefined;
      if (now) drawn.set(s, now);
      else drawn.delete(s);
      for (const p of [before, now]) {
        if (!p) continue;
        picturePlaces.push(p.picture);
        shadowPlaces.push(grown(p.shadow, w / SHADOW_TEXELS));
      }
      if (!occluded) continue;
      settle(s, heightPlaces);
      if (now && touched.size <= CROWD && !isShown(settled, s)) staleTiles.set(s, -1);
    }
    touched.clear();
    if (whole) for (const list of [picturePlaces, shadowPlaces, heightPlaces]) list.splice(0, Infinity, everywhere);

    const now = () => poses;
    const shadowScale = SHADOW_TEXELS / w;
    const { x: originX, y: originY } = uniforms.shadowOrigin.value;
    for (const part of partsOf(shadowPlaces.map((r) => moved(r, -originX, -originY)), shadowScale, shadowMap.width, shadowMap.height)) {
      arrange(now, showIn(part, shadowScale, (s) => drawn.get(s)!.shadow, originX, originY));
      drawPart(shadowMap, shadowScene, part);
    }
    if (occluded) {
      for (const [map, texels] of [[heightMap, HEIGHT_TEXELS], [topMap, TOP_TEXELS]] as const) {
        for (const part of partsOf(heightPlaces, texels / w, map.width, map.height)) {
          arrange(() => settled, showIn(part, texels / w, (s) => boxOf(settled, s, UPRIGHT)));
          drawPart(map, heightScene, part);
        }
      }
      drawLight(picturePlaces);
    }
    for (const part of partsOf(picturePlaces, px.scale, canvas.width, canvas.height)) {
      arrange(now, showIn(part, px.scale, (s) => drawn.get(s)!.body));
      drawPart(null, scene, part);
    }
    whole = false;
    return staleTiles.size > 0 || staleSquares.size > 0;
  }

  /** Works out the occlusion that is out of date, or some of it. Adds where that shows on the screen to `places`. */
  function drawLight(places: Rect[]) {
    const nearest = (stale: Map<number, number>, most: number) => {
      const found = [...stale].sort((a, b) => a[1] - b[1]).slice(0, most).map(([i]) => i);
      for (const i of found) stale.delete(i);
      return found;
    };
    if (whole) {
      staleTiles.clear();
      staleSquares.clear();
      arrange(litAt, (s) => isShown(poses, s));
      drawPart(stoneOpen, stoneOpenScene, { left: 0, top: 0, right: stoneOpen.width, bottom: stoneOpen.height });
      drawPart(tableOpen, tableOpenScene, { left: 0, top: 0, right: tableOpen.width, bottom: tableOpen.height });
      return;
    }
    const tiles = new Set(nearest(staleTiles, TILES_PER_FRAME));
    if (tiles.size > 0) {
      arrange(litAt, (s) => tiles.has(s));
      // Each stone covers all of its own tile, and the others stay.
      renderer.autoClear = false;
      drawPart(stoneOpen, stoneOpenScene, { left: 0, top: 0, right: stoneOpen.width, bottom: stoneOpen.height });
      renderer.autoClear = true;
      for (const s of tiles) places.push(drawn.get(s)!.body);
    }
    const [columns] = squares();
    const side = SQUARE * OPEN_TEXELS;
    const found = nearest(staleSquares, SQUARES_PER_FRAME).map((i): Rect => {
      const [left, top] = [(i % columns) * side, Math.floor(i / columns) * side];
      return { left, top, right: left + side, bottom: top + side };
    });
    for (const part of partsOf(found, 1, tableOpen.width, tableOpen.height)) {
      drawPart(tableOpen, tableOpenScene, part);
      const at = (n: number) => (n * w) / OPEN_TEXELS;
      // The screen begins a little beside the map: there its edge shows.
      const onTable = { left: part.left === 0 ? -w : at(part.left - 1), top: part.top === 0 ? -w : at(part.top - 1), right: at(part.right + 1), bottom: at(part.bottom + 1) };
      places.push(moved(onTable, shift, shift));
    }
  }

  /** Gives the canvas its device pixels. */
  function fit() {
    const [cw, ch] = [Math.ceil(width * px.scale), Math.ceil(height * px.scale)];
    renderer.setSize(cw, ch, false);
    uniforms.scale.value = px.scale;
    whole = true;
  }

  function reserve(count: number) {
    if (count <= capacity) return;
    capacity = Math.max(count, 144);
    for (const b of [solid, fading]) {
      b.geometry.dispose();
      b.geometry.setAttribute('place', (b.place = perStone(capacity, 4)));
      b.geometry.setAttribute('state', (b.state = perStone(capacity, 4)));
      b.geometry.setAttribute('tile', (b.tile = perStone(capacity, 1)));
    }
    const columns = Math.ceil(Math.sqrt(capacity));
    const rows = Math.ceil(capacity / columns);
    uniforms.tiles.value.set(columns, rows);
    stoneOpen.setSize(columns * TILE[0], rows * TILE[1]);
  }
  reserve(1);
  // Compiling takes a while, but in the background: begin before the first picture is wanted.
  renderer.compile(scene, camera);
  renderer.compile(shadowScene, camera);
  if (occluded) for (const s of [heightScene, stoneOpenScene, tableOpenScene]) renderer.compile(s, camera);

  return {
    canvas,
    get ready() {
      return ready;
    },
    resize(newWidth, newHeight, newW) {
      const scale = Math.min(devicePixelRatio, MAX_SCALE);
      const { height: h, shift: newShift } = stoneSize(newW);
      // Whole device pixels, so that the art lies on them exactly.
      const wide = Math.round(newWidth * scale) / scale;
      const high = Math.round(newHeight * scale) / scale;
      if (wide === width && high === height && newW === w && scale === px.scale) return;
      width = wide;
      height = high;
      w = newW;
      shift = newShift;
      px = { width: Math.max(1, Math.round(w * scale)), height: Math.max(1, Math.round(h * scale)), scale };
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      uniforms.w.value = w;
      uniforms.stretch.value = (h - RATIO * w) / 2;
      uniforms.shear.value = shift / (THICK * w);
      uniforms.size.value.set(width, height);
      uniforms.depthRange.value.set(DEPTH_LAYERS[0] * THICK * w, DEPTH_LAYERS[1] * THICK * w);
      uniforms.shadowTop.value = SHADOW_LAYERS * THICK * w;
      // Shadows lie beside what is seen: further right or down, or further left or up, by the height of the board.
      const beside = CAST.map((c) => (K + c) * HIGHEST);
      const [sw, sh] = beside.map((b, i) => Math.ceil(((i === 0 ? width : height) / w + Math.abs(b)) * SHADOW_TEXELS)) as [number, number];
      shadowMap.setSize(sw, sh);
      uniforms.shadowOrigin.value.set(Math.min(beside[0]!, 0) * w, Math.min(beside[1]!, 0) * w);
      uniforms.shadowTexels.value.set(sw, sh);
      uniforms.shadowSize.value.set(sw, sh).multiplyScalar(w / SHADOW_TEXELS);
      // Seen from straight above, what lies higher is further right and down than on the screen.
      const [hw, hh] = [width, height].map((v) => Math.ceil((v / w + K * HIGHEST) * HEIGHT_TEXELS)) as [number, number];
      heightMap.setSize(hw, hh);
      topMap.setSize((hw * TOP_TEXELS) / HEIGHT_TEXELS, (hh * TOP_TEXELS) / HEIGHT_TEXELS);
      tableOpen.setSize((hw * OPEN_TEXELS) / HEIGHT_TEXELS, (hh * OPEN_TEXELS) / HEIGHT_TEXELS);
      uniforms.heightSize.value.set(hw, hh).multiplyScalar(w / HEIGHT_TEXELS);
      fit();
      reload();
    },
    setLook(l) {
      look = { ...l };
      whole = true;
      reload();
    },
    setStones(set, list) {
      stoneSet = set;
      stones = list.slice();
      reserve(stones.length);
      poses = new Float32Array(stones.length * FIELDS);
      settled = new Float32Array(stones.length * FIELDS);
      moving = stones.map(() => false);
      drawn.clear();
      touched.clear();
      staleTiles.clear();
      staleSquares.clear();
      order = stones.map((_, i) => i);
      whole = true;
      // The old faces do not fit: blank ones until the new are there.
      if (facesSet !== null && facesSet !== set) {
        useFaces(blankFaces());
        facesSet = null;
        facesFor = '';
      }
      reload();
    },
    setPose(stone, pose) {
      const at = stone * FIELDS;
      if (pose) {
        next[0] = pose.left;
        next[1] = pose.top;
        next[2] = pose.layer;
        next[3] = pose.turn;
        next[4] = pose.opacity;
        next[5] = pose.bias;
        next[6] = pose.selected ? 1 : 0;
        next[7] = 1;
      } else next.fill(0);
      for (let i = 0; i < FIELDS; i++) {
        if (poses[at + i] === next[i]) continue;
        poses[at + i] = next[i]!;
        touched.add(stone);
      }
      const moves = pose?.moving ?? false;
      if (moving[stone] === moves) return;
      moving[stone] = moves;
      touched.add(stone);
    },
    render: draw,
    dispose() {
      disposed = true;
      revive();
      for (const u of [uniforms.faces, uniforms.back]) u.value.dispose();
      for (const b of [solid, fading]) b.geometry.dispose();
      for (const m of [solidStone, fadingStone, table, shadow, fromAbove, openStone, openTable]) m.dispose();
      ground.dispose();
      for (const map of [shadowMap, heightMap, topMap, stoneOpen, tableOpen]) map.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
    },
  };
}

let shared: Stage | null = null;
let queue: Promise<void> = Promise.resolve();
/** The last call for each canvas. */
const latest = new WeakMap<HTMLCanvasElement, object>();

/** Draws still stones once into a plain 2D canvas, all through one shared stage. For start screen and swatches. If called again for the same canvas, the last call wins. */
export function drawStill(
  target: HTMLCanvasElement,
  opts: { width: number; height: number; w: number; set: StoneSet; look: StageLook; stones: readonly { face: number; pose: Pose }[] },
): Promise<void> {
  latest.set(target, opts);
  const job = queue.then(async () => {
    if (latest.get(target) !== opts) return;
    const stage = (shared ??= createStage());
    stage.setLook(opts.look);
    stage.setStones(opts.set, opts.stones.map((s) => s.face));
    opts.stones.forEach((s, i) => stage.setPose(i, s.pose));
    stage.resize(opts.width, opts.height, opts.w);
    // The stage has just drawn then. It keeps its picture only until the browser goes on, so copy it at once.
    await stage.ready;
    if (latest.get(target) !== opts) return;
    target.width = stage.canvas.width;
    target.height = stage.canvas.height;
    target.getContext('2d')!.drawImage(stage.canvas, 0, 0);
  });
  // A failure must not hold up those behind it.
  queue = job.catch(() => {});
  return job;
}
