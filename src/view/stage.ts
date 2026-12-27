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
  /** Draws now if anything changed. */
  render(): void;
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

/** The stones of one draw call. The numbers per stone are `place` and `state` in the shaders. */
interface Batch {
  readonly geometry: InstancedBufferGeometry;
  readonly meshes: readonly Mesh[];
  place: InstancedBufferAttribute;
  state: InstancedBufferAttribute;
  /** The first stone of the batch has tile `first`, the next ones follow by `step`. */
  readonly first: (count: number) => number;
  readonly step: 1 | -1;
}

function perStone(count: number): InstancedBufferAttribute {
  return new InstancedBufferAttribute(new Float32Array(count * 4), 4).setUsage(DynamicDrawUsage);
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
  const options = { alpha: true, antialias: true, stencil: false };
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
  function batch(material: RawShaderMaterial, order: number, first: Batch['first'], step: Batch['step']): Batch {
    const geometry = new InstancedBufferGeometry();
    geometry.index = shape.index;
    for (const name in shape.attributes) geometry.setAttribute(name, shape.attributes[name]!);
    const meshes = [
      add(scene, geometry, material, order),
      add(shadowScene, geometry, shadow, order),
      add(heightScene, geometry, fromAbove, order),
      add(stoneOpenScene, geometry, openStone, order),
    ];
    return { geometry, meshes, place: perStone(0), state: perStone(0), first, step };
  }
  // Solid stones take the tiles from the first on, fading ones from the last back.
  const solid = batch(solidStone, 0, () => 0, 1);
  const ground = new BufferGeometry();
  ground.setAttribute('corner', new BufferAttribute(new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), 2));
  ground.setIndex([0, 2, 1, 1, 2, 3]);
  add(scene, ground, table, 1);
  add(tableOpenScene, ground, openTable, 0);
  const fading = batch(fadingStone, 2, (count) => count - 1, -1);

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
  /** All stones, the lowest first. */
  let order: number[] = [];
  const isAbove = (a: number, b: number) => heightOf(a) - heightOf(b);
  const heightOf = (s: number) => poses[s * FIELDS + 2]! + poses[s * FIELDS + 5]!;

  /** What is out of date. */
  let picture = true;
  let shadows = true;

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
    picture = true;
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
    picture = shadows = true;
    revive();
  });

  /** Sorts the stones into the two batches and leaves out those that nothing is seen of. */
  function arrange() {
    // Solid stones from the top down, so that nothing is painted that a higher one covers; fading ones the other way round, so that the lower ones show through.
    order.sort(isAbove);
    let solids = 0;
    let fades = 0;
    for (const s of order) if (poses[s * FIELDS + 4]! < 1 && isSeen(s)) put(fading, fades++, s);
    for (let i = order.length - 1; i >= 0; i--) if (poses[order[i]! * FIELDS + 4]! >= 1 && isSeen(order[i]!)) put(solid, solids++, order[i]!);
    show(solid, solids);
    show(fading, fades);
  }
  function isSeen(s: number): boolean {
    const at = s * FIELDS;
    if (poses[at + 7] === 0 || poses[at + 4]! <= 0) return false;
    const left = poses[at]!;
    const top = poses[at + 1]!;
    // How far the stone or its shadow can show beyond the place of its face.
    const [x, y] = CAST.map((c) => (K + c) * (Math.max(0, poses[at + 2]!) + 1) * w) as [number, number];
    return left + Math.min(x, 0) < width + w && top + Math.min(y, 0) < height + w && left + Math.max(x, 0) + 2 * w > 0 && top + Math.max(y, 0) + 2 * w > 0;
  }
  function put(b: Batch, i: number, s: number) {
    const at = s * FIELDS;
    const layer = poses[at + 2]!;
    const place = b.place.array;
    const state = b.state.array;
    place[i * 4] = poses[at]! + 0.5 * w + shift * layer;
    place[i * 4 + 1] = poses[at + 1]! + (RATIO / 2) * w + shift * layer + uniforms.stretch.value;
    place[i * 4 + 2] = layer * THICK * w;
    place[i * 4 + 3] = poses[at + 3]!;
    state[i * 4] = poses[at + 4]!;
    state[i * 4 + 1] = poses[at + 5]! * THICK * w;
    state[i * 4 + 2] = faces.cells.get(stones[s]!) ?? 0;
    state[i * 4 + 3] = look.highlight ? poses[at + 6]! : 0;
  }
  function show(b: Batch, count: number) {
    b.geometry.instanceCount = count;
    for (const m of b.meshes) m.visible = count > 0;
    b.place.needsUpdate = b.state.needsUpdate = true;
  }

  function draw() {
    if (width === 0 || disposed || renderer.getContext().isContextLost()) return;
    if (!picture && !shadows) return;
    arrange();
    if (shadows) {
      renderer.setRenderTarget(shadowMap);
      renderer.render(shadowScene, camera);
      if (occluded) {
        for (const map of [heightMap, topMap]) {
          renderer.setRenderTarget(map);
          renderer.render(heightScene, camera);
        }
      }
    }
    if (occluded) {
      // Also when only the order of the stones has changed, as their tiles follow it.
      renderer.setRenderTarget(stoneOpen);
      renderer.render(stoneOpenScene, camera);
      if (shadows) {
        renderer.setRenderTarget(tableOpen);
        renderer.render(tableOpenScene, camera);
      }
    }
    renderer.setRenderTarget(null);
    renderer.render(scene, camera);
    picture = shadows = false;
  }

  /** Gives the canvas its device pixels. */
  function fit() {
    const [cw, ch] = [Math.ceil(width * px.scale), Math.ceil(height * px.scale)];
    renderer.setSize(cw, ch, false);
    uniforms.scale.value = px.scale;
    picture = true;
  }

  function reserve(count: number) {
    if (count <= capacity) return;
    capacity = Math.max(count, 144);
    for (const b of [solid, fading]) {
      b.geometry.dispose();
      b.geometry.setAttribute('place', (b.place = perStone(capacity)));
      b.geometry.setAttribute('state', (b.state = perStone(capacity)));
      const tile = Float32Array.from({ length: capacity }, (_, i) => b.first(capacity) + b.step * i);
      b.geometry.setAttribute('tile', new InstancedBufferAttribute(tile, 1));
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
      shadows = true;
      fit();
      reload();
    },
    setLook(l) {
      look = { ...l };
      picture = true;
      reload();
    },
    setStones(set, list) {
      stoneSet = set;
      stones = list.slice();
      reserve(stones.length);
      poses = new Float32Array(stones.length * FIELDS);
      order = stones.map((_, i) => i);
      shadows = true;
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
        // Bias and selection do not change the shadow.
        if (i === 5 || i === 6) picture = true;
        else shadows = true;
      }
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
