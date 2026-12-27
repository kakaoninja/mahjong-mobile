/*
 * World: css px on the table, x to the right, y down as on the screen, z up from the table to the viewer.
 * The view looks straight down but is sheared: what lies a layer higher shows K stone widths further up and left.
 * The shadow map is sheared as well, along the light onto the table. So every face is level in it, and even a wide blur needs hardly any bias.
 */

/** Places a vertex of a stone in the world. Shared by picture and shadow map. */
const PLACE = `
in vec3 position;
in vec3 normal;
in float part;
in vec4 place; // middle x, middle y, base z, turn
in vec4 state; // opacity, bias in px, cell of the face, selected
uniform float w;
uniform float stretch;

vec3 turned(vec3 v) {
  float c = cos(place.w), s = sin(place.w);
  return vec3(v.x * c + v.z * s, v.y, v.z * c - v.x * s);
}
/** The point on the stone, in px. Its height is a whole number of device pixels, not exactly 4/3 of its width. */
vec3 onStone() {
  return vec3(position.x * w, position.y * w + sign(position.y) * stretch, position.z * w);
}
vec3 inWorld(vec3 p) {
  return turned(p) + vec3(place.xy, place.z + 0.5 * THICK * w);
}
`;

/** Where a point of the world lies in the shadow map, 0 to 1 each. */
const TO_SHADOW = `
uniform vec2 shadowOrigin; // px
uniform vec2 shadowSize; // px
uniform float shadowTop; // px
vec3 toShadow(vec3 p) {
  return vec3((p.xy + SLOPE * p.z - shadowOrigin) / shadowSize, 1.0 - p.z / shadowTop);
}
`;

const PROJECT = `
uniform vec2 size; // px
uniform vec2 depthRange; // px
uniform float shear; // shift on the screen, per px of height
vec4 project(vec3 p, float bias) {
  vec2 s = (p.xy - shear * (p.z - THICK * w)) / size * 2.0 - 1.0;
  float depth = clamp((p.z + bias - depthRange.x) / (depthRange.y - depthRange.x), 0.0, 1.0);
  return vec4(s.x, -s.y, 1.0 - 2.0 * depth, 1.0);
}
`;

/** How much of the light arrives: 3 x 3 filtered taps that add up to a smooth 5 x 5 tent (Ignacio Castano, "Shadow Mapping Summary"). */
const LIT = `
uniform highp sampler2DShadow shadowMap;
uniform vec2 shadowTexels;
uniform float shadowBias;
/** slope: how steeply the surface falls away in the shadow map, in px of height per px. The blur then reaches parts of it that are nearer to the light. */
float lit(vec3 at, float slope) {
  // Only stones far above the board get there.
  if (max(at.x, at.y) > 1.0 || min(at.x, at.y) < 0.0) return 1.0;
  float ref = at.z - shadowBias * (1.0 + min(slope * BLUR_BIAS, 8.0));
  vec2 uv = at.xy * shadowTexels;
  vec2 base = floor(uv + 0.5);
  vec2 st = uv + 0.5 - base;
  base = (base - 0.5) / shadowTexels;
  vec3 uw = vec3(4.0 - 3.0 * st.x, 7.0, 1.0 + 3.0 * st.x);
  vec3 vw = vec3(4.0 - 3.0 * st.y, 7.0, 1.0 + 3.0 * st.y);
  vec3 u = vec3((3.0 - 2.0 * st.x) / uw.x - 2.0, (3.0 + st.x) / uw.y, st.x / uw.z + 2.0) / shadowTexels.x;
  vec3 v = vec3((3.0 - 2.0 * st.y) / vw.x - 2.0, (3.0 + st.y) / vw.y, st.y / vw.z + 2.0) / shadowTexels.y;
  float sum = 0.0;
  sum += uw.x * vw.x * texture(shadowMap, vec3(base + vec2(u.x, v.x), ref));
  sum += uw.y * vw.x * texture(shadowMap, vec3(base + vec2(u.y, v.x), ref));
  sum += uw.z * vw.x * texture(shadowMap, vec3(base + vec2(u.z, v.x), ref));
  sum += uw.x * vw.y * texture(shadowMap, vec3(base + vec2(u.x, v.y), ref));
  sum += uw.y * vw.y * texture(shadowMap, vec3(base + vec2(u.y, v.y), ref));
  sum += uw.z * vw.y * texture(shadowMap, vec3(base + vec2(u.z, v.y), ref));
  sum += uw.x * vw.z * texture(shadowMap, vec3(base + vec2(u.x, v.z), ref));
  sum += uw.y * vw.z * texture(shadowMap, vec3(base + vec2(u.y, v.z), ref));
  sum += uw.z * vw.z * texture(shadowMap, vec3(base + vec2(u.z, v.z), ref));
  return sum / 144.0;
}
/**
 * What light does to a colour, as a factor for its sRGB value. A lit level face keeps its colour exactly: there it is 1.
 * Light adds up linearly; the root turns the sum into a factor for sRGB, whose gamma is about 2, so no colour needs to be converted.
 */
vec3 shade(vec3 fill, float sun) {
  return sqrt(fill * FILL_COLOUR + sun * SUN);
}
`;

/**
 * Ambient occlusion: how much of the light from all around arrives at a point of the world. It looks at the stones from straight above
 * (a second shadow map) at places on a spiral around the point: where something stands higher than the line of sight to there, it takes
 * light away. The nearer it is, the more of them it meets, so it gets darker towards an edge. A pile counts as solid down to the table.
 * That is far too much work for every pixel of the screen, but it changes slowly along a surface. So it is worked out for few points
 * only: every stone has a tile of them in one picture, and the table has a picture of its own.
 */
const OCCLUDE = `
uniform highp sampler2DShadow heights;
uniform highp sampler2DShadow tops; // the same, but sharper
uniform vec2 heightSize; // px
uniform float shadowTop; // px
uniform float w;
out vec4 result; // the root of what arrives, as dark tones need the finer steps; and 1, as nothing is drawn beside the surface
void occlude(vec3 world, vec3 n) {
  float sum = 0.0;
  for (int i = 0; i < SAMPLES; i++) {
    // Closer together near the point, or a wide reach would lose the dark line where things touch.
    float part = (float(i) + 0.5) / float(SAMPLES);
    float far = 0.045 + REACH * part * part;
    float angle = 2.39996 * (float(i) + 0.5);
    vec2 to = far * vec2(cos(angle), sin(angle));
    // From a side, look away from the stone itself.
    // Nearby in the sharp map: past the soft edge of the other one, it would miss what stands right beside a corner.
    bool near = far < 0.3;
    to += n.xy * (0.7 * far + 1.5 / (near ? TOP_TEXELS : HEIGHT_TEXELS));
    // The line of sight rises, also from a side: level, even a low stone far in front would take as much light as a high wall.
    float up = max(n.z, 0.0);
    vec3 way = vec3(to, far * mix(0.8, 0.4, up) + mix(0.04, OPEN_BIAS, up));
    vec3 at = world + way * w;
    vec3 spot = vec3(at.xy / heightSize, 1.0 - at.z / shadowTop);
    sum += max(dot(n, normalize(way)), 0.0) * (1.0 - (near ? texture(tops, spot) : texture(heights, spot)));
  }
  result = vec4(exp(-OCCLUSION * sum / float(SAMPLES)), 1.0, 0.0, 1.0);
}
`;

/** Looks up what OCCLUDE has worked out. */
const OPEN = `
#ifdef OCCLUDED
uniform sampler2D open;
/** And in w: whether a stone lies on top. */
vec4 unblocked(vec2 at) {
  vec3 found = texture(open, at).rgb;
  // At the edge of a surface, only the points on it count.
  found.rb /= max(found.g, 0.01);
  // Never quite dark. What still arrives came from other stones, and ivory swallows blue first.
  return vec4(pow(vec3(found.r * found.r), vec3(0.85, 1.0, 1.4)), found.b);
}
#else
vec4 unblocked(vec2 at) {
  return vec4(1.0, 1.0, 1.0, 0.0);
}
#endif
`;

/**
 * The groove between the round rims of two stones that lie on each other is too narrow for the map of heights and for the tiles. But its
 * shape is known: two quarter circles that touch. So the share of the light is known that the rim above takes away from a point of the
 * rim below: all of it where they touch, none where the rim turns into the side. The tile knows whether a stone lies on top.
 */
const GROOVE = `
float groove(vec3 n) {
  float across = length(n.xy);
  if (n.z < 0.001 || across < 0.001) return 0.0;
  // Seen across the groove, in radii of the rim: x outwards, y up, 0 where the rims touch the side and each other.
  vec2 to = vec2(-across, 2.0 - n.z); // to the centre of the rim above
  float far = length(to);
  float s = 1.0 / far;
  float c = sqrt(max(1.0 - s * s, 0.0));
  // The first way out past the rim above.
  vec2 free = vec2(to.x * c + to.y * s, to.y * c - to.x * s) / far;
  float share = 0.5 - 0.5 * dot(free, vec2(-n.z, across));
  // Under a stone, no more than 0.4 ever shows. Where more does, the rim lies beside the stone on top and is open.
  // The root spreads the darkness softly over the rim, or it would be a hard line under the stone on top.
  return sqrt(max(share, 0.0)) * (1.0 - smoothstep(0.35, 1.0, share));
}
`;

/** Where a point of a stone lies in the picture of all tiles, 0 to 1 each. */
const TO_TILE = `
in float tile;
uniform ivec2 tiles; // columns, rows
/** How far below the upper face, in stone widths. A stone that shows its back is unfolded from there. */
float below() {
  return 0.5 * THICK - (cos(place.w) < 0.0 ? -position.z : position.z);
}
vec2 toTile() {
  // The rim and the sides are folded out around the face.
  vec2 middle = vec2(0.5, 0.5 * RATIO) - RADIUS;
  vec2 from = position.xy + normalize(position.xy - clamp(position.xy, -middle, middle)) * below();
  vec2 at = (from + 0.5 * TILE) / TILE;
  // Whole numbers, as for the cell of the face.
  int i = int(tile);
  return (vec2(i % tiles.x, i / tiles.x) + at) / vec2(tiles);
}
`;

const PRECISION = 'precision highp float;\n';

export const stoneVertex = `${PRECISION}${PLACE}${TO_SHADOW}${PROJECT}${TO_TILE}
uniform ivec2 grid; // columns, rows
out vec2 onFace; // px from the middle, as it shows on the screen: the round rim lies lower, so it shows further right and down
out vec2 uv;
out vec3 facing;
out vec3 level; // where the whole face, back or side looks, without its round rim
out vec3 atShadow;
out vec2 onTile;
flat out float kind;
flat out float opacity;
flat out float selected;
void main() {
  vec3 p = onStone();
  vec3 world = inWorld(p);
  gl_Position = project(world, state.y);
  atShadow = toShadow(world);
  onTile = toTile();
  facing = turned(normal);
  level = part == 2.0 ? facing : turned(vec3(0.0, 0.0, part == 0.0 ? 1.0 : -1.0));
  onFace = p.xy - shear * (abs(p.z) - (0.5 * THICK - BEVEL) * w) * vec2(part == 1.0 ? -1.0 : 1.0, 1.0);
  kind = part;
  opacity = state.x;
  selected = state.w;
  vec2 at = p.xy / vec2(w, RATIO * w + 2.0 * stretch) + 0.5;
  // Whole numbers: graphics cards round a division so that the last column would be missed.
  int cell = int(state.z);
  // The back is seen from the other side.
  uv = part == 1.0 ? vec2(1.0 - at.x, at.y) : (vec2(cell % grid.x, cell / grid.x) + at) / vec2(grid);
}
`;

export const stoneFragment = `${PRECISION}${LIT}${OPEN}${GROOVE}
uniform sampler2D faces;
uniform sampler2D back;
uniform float w;
uniform float stretch;
uniform float scale; // device px per css px
in vec2 onFace;
in vec2 uv;
in vec3 facing;
in vec3 level;
in vec3 atShadow;
in vec2 onTile;
flat in float kind;
flat in float opacity;
flat in float selected;
out vec4 result;
void main() {
  vec3 n = normalize(facing);
  vec3 colour = mix(SIDE, SELECTED_SIDE, selected);
  if (kind != 2.0) {
    // Round the rim, the face turns into the side.
    float flatness = dot(n, normalize(level));
    colour = mix(colour, kind == 0.0 ? texture(faces, uv).rgb : texture(back, uv).rgb, flatness * flatness);
    if (selected > 0.0) {
      vec2 q = abs(onFace) - vec2(0.5, 0.5 * RATIO) * w - vec2(0.0, stretch) + RADIUS * w;
      float inside = RADIUS * w - length(max(q, 0.0)) - min(max(q.x, q.y), 0.0);
      colour = mix(colour, RING, clamp((RING_WIDTH - inside) * scale + 0.5, 0.0, 1.0));
    }
  }
  vec4 open = unblocked(onTile);
  vec3 fill = (FILL + FILL_SLOPE * dot(n, FILL_AXIS)) * open.rgb;
  float inGroove = exp(-OCCLUSION * IN_GROOVE * groove(n) * open.w);
  float sun = max(dot(n, LIGHT), 0.0);
  if (sun > 0.0) sun *= lit(atShadow, length(n.xy) * LIGHT.z / sun);
  result = vec4(colour * shade(fill * inGroove, sun * inGroove * mix(1.0, open.g, IN_SUN)), 1.0) * opacity;
}
`;

/** The table itself is CSS below the canvas; here it is only the darkness that a shadow brings, as strong as on a face. */
export const tableVertex = `${PRECISION}
in vec2 corner;
uniform float w;
uniform vec2 heightSize; // px
${TO_SHADOW}${PROJECT}
out vec3 atShadow;
out vec2 onMap;
void main() {
  vec3 world = vec3(corner * size + shear * -THICK * w, 0.0);
  gl_Position = project(world, 0.0);
  atShadow = toShadow(world);
  onMap = world.xy / heightSize;
}
`;

export const tableFragment = `${PRECISION}${LIT}${OPEN}
in vec3 atShadow;
in vec2 onMap;
out vec4 result;
void main() {
  float light = lit(atShadow, 0.0);
  vec3 open = unblocked(onMap).rgb;
  if (min(light, open.g) > 0.999) discard;
  result = vec4(0.0, 0.0, 0.0, 1.0 - shade((FILL + FILL_SLOPE * FILL_AXIS.z) * open, LIGHT.z * light).g);
}
`;

export const shadowVertex = `${PRECISION}${PLACE}${TO_SHADOW}
flat out float opacity;
void main() {
  vec3 at = toShadow(inWorld(onStone()));
  gl_Position = vec4(at.xy * 2.0 - 1.0, clamp(at.z, 0.0, 1.0) * 2.0 - 1.0, 1.0);
  opacity = state.x;
}
`;

/** A fading stone leaves out more and more texels in an even pattern of 4 x 4. The blur makes a lighter shadow of it. */
export const shadowFragment = `${PRECISION}
flat in float opacity;
out vec4 unused;
const float ORDER[16] = float[16](0.0, 8.0, 2.0, 10.0, 12.0, 4.0, 14.0, 6.0, 3.0, 11.0, 1.0, 9.0, 15.0, 7.0, 13.0, 5.0);
void main() {
  ivec2 at = ivec2(gl_FragCoord.xy) & 3;
  if (ORDER[at.y * 4 + at.x] + 0.5 > opacity * 16.0) discard;
  unused = vec4(0.0);
}
`;

/** The stones from straight above. */
export const heightVertex = `${PRECISION}${PLACE}
uniform vec2 heightSize; // px
uniform float shadowTop; // px
flat out float opacity;
void main() {
  vec3 world = inWorld(onStone());
  gl_Position = vec4(world.xy / heightSize * 2.0 - 1.0, clamp(1.0 - world.z / shadowTop, 0.0, 1.0) * 2.0 - 1.0, 1.0);
  opacity = state.x;
}
`;

/** The occlusion of the stones, each unfolded on its tile. */
export const stoneOpenVertex = `${PRECISION}${PLACE}${TO_TILE}
out vec3 inSpace;
out vec3 facing;
out vec3 unturned;
out float depth;
flat out vec2 middle;
void main() {
  inSpace = inWorld(onStone());
  facing = turned(normal);
  unturned = normal;
  depth = below();
  middle = place.xy;
  gl_Position = vec4(toTile() * 2.0 - 1.0, 0.0, 1.0);
}
`;

export const stoneOpenFragment = `${PRECISION}${OCCLUDE}
in vec3 inSpace;
in vec3 facing;
in vec3 unturned;
in float depth;
flat in vec2 middle;
void main() {
  // The lower face would cover the upper one.
  if (depth > 0.5 * THICK && dot(unturned.xy, unturned.xy) < 1e-6) discard;
  vec3 n = normalize(facing);
  occlude(inSpace, n);
  // Whether a stone lies on top, for the groove at the rim.
  result.b = 0.0;
  if (depth > 2.0 * BEVEL || length(n.xy) < 0.001) return;
  float top = 1.0 - (inSpace.z + (depth + 0.5 * THICK) * w) / shadowTop;
  vec2 along = normalize(vec2(-n.y, n.x)) * w;
  if (along.x + along.y > 0.0) along = -along; // to the left or up
  // Looks further and further to both sides along the rim, so that the groove fades out along the round corner of the stone on top.
  // But never past the corner of this stone: where both end together, the groove runs on round it.
  vec2 most = (vec2(0.5, 0.5 * RATIO) - 0.06) * w;
  vec2 from = inSpace.xy - middle;
  for (int i = 0; i < 4; i++) {
    float part = float(i) / 3.0;
    // At its left and upper end the open rim beside it is in full view, so there the groove ends sooner.
    vec2 a = (middle + clamp(from + mix(0.03, 0.06, part) * along, -most, most)) / heightSize;
    vec2 b = (middle + clamp(from - mix(0.01, 0.1, part) * along, -most, most)) / heightSize;
    result.b += 0.25 * (1.0 - max(texture(tops, vec3(a, top)), texture(tops, vec3(b, top))));
  }
}
`;

/** The occlusion of the table, seen from straight above like the heights. */
export const tableOpenVertex = `${PRECISION}
in vec2 corner;
uniform vec2 heightSize; // px
out vec3 inSpace;
void main() {
  inSpace = vec3(corner * heightSize, 0.0);
  gl_Position = vec4(corner * 2.0 - 1.0, 0.0, 1.0);
}
`;

export const tableOpenFragment = `${PRECISION}${OCCLUDE}
in vec3 inSpace;
void main() {
  occlude(inSpace, vec3(0.0, 0.0, 1.0));
}
`;
