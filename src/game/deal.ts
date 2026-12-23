import type { Deal, Level, Position } from './types';
import { neighbours, isFree, type Neighbours } from './free';
import { rng } from './layout/rng';
import { generateRandomMapping } from './layout/random-layout';
import { setLimits } from './layout/consts';
import { shuffleArray } from './layout/utilities';

interface Spec {
  readonly stones: number;
  /** Highest layer index the generator may use (0 is the bottom). */
  readonly maxLayer: number;
  readonly minLayers: number;
  readonly maxLayers: number;
  readonly upsideDownShare: number;
  /** Bot wins out of GAMES that are in range, inclusive. */
  readonly minWins: number;
  readonly maxWins: number;
}

const GAMES = 40;
const MAX_CANDIDATES = 40;
const MAX_LAYOUTS = 400;
const MAX_DEAL_ATTEMPTS = 500;
const MAX_WIDTH = 5;
const MAX_HEIGHT = 7;
const FACE_KINDS = 34;
const MODES = ['checker', 'lines', 'rings', 'areas', 'cross', 'diamond', 'triangle', 'shapes'] as const;

const SPECS: Record<Level, Spec> = {
  easy: { stones: 48, maxLayer: 2, minLayers: 2, maxLayers: 3, upsideDownShare: 0.1, minWins: 36, maxWins: 40 },
  medium: { stones: 72, maxLayer: 3, minLayers: 3, maxLayers: 4, upsideDownShare: 0.2, minWins: 20, maxWins: 32 },
  hard: { stones: 100, maxLayer: 4, minLayers: 4, maxLayers: 5, upsideDownShare: 0.4, minWins: 0, maxWins: 15 },
};

function takeRandom<T>(items: T[]): T {
  return items.splice(Math.floor(rng() * items.length), 1)[0];
}

function pickMode(): (typeof MODES)[number] {
  return MODES[Math.floor(rng() * MODES.length)];
}

/** A layout of the level's size, or undefined when it is too big or has the wrong layer count. */
function makeLayout(spec: Spec): Position[] | undefined {
  setLimits(spec.stones, spec.maxLayer);
  const mirrorY = rng() < 0.5 ? 'true' : 'false';
  const positions = generateRandomMapping('true', mirrorY, pickMode());
  if (positions.length === 0) {
    return undefined;
  }
  const maxX = Math.max(...positions.map((p) => p[1]));
  const maxY = Math.max(...positions.map((p) => p[2]));
  const layers = Math.max(...positions.map((p) => p[0])) + 1;
  const fits = maxX <= (MAX_WIDTH - 1) * 2 && maxY <= (MAX_HEIGHT - 1) * 2;
  return fits && layers >= spec.minLayers && layers <= spec.maxLayers ? positions : undefined;
}

/** Removes two random free stones at a time and gives them the same face. Undefined when it gets stuck. */
function dealFaces(all: readonly Neighbours[]): Pick<Deal, 'faces' | 'solution'> | undefined {
  const n = all.length;
  for (let attempt = 0; attempt < MAX_DEAL_ATTEMPTS; attempt++) {
    const gone = all.map(() => false);
    const faces: number[] = all.map(() => -1);
    const solution: [number, number][] = [];
    const kinds = [...Array(FACE_KINDS).keys(), ...Array(FACE_KINDS).keys()];
    let stuck = false;
    for (let k = 0; k < n / 2 && !stuck; k++) {
      const face = takeRandom(kinds);
      const free = all.flatMap((_, i) => (isFree(all, gone, i) ? [i] : []));
      if (free.length < 2) {
        stuck = true;
        continue;
      }
      const a = takeRandom(free);
      const b = takeRandom(free);
      faces[a] = faces[b] = face;
      gone[a] = gone[b] = true;
      solution.push([a, b]);
    }
    if (!stuck) {
      return { faces, solution };
    }
  }
  return undefined;
}

function findPair(stones: readonly number[], faces: readonly number[]): [number, number] | undefined {
  for (let x = 0; x < stones.length; x++) {
    for (let y = x + 1; y < stones.length; y++) {
      if (faces[stones[x]] === faces[stones[y]]) {
        return [stones[x], stones[y]];
      }
    }
  }
  return undefined;
}

/** The bot sees all faces, takes any available pair, otherwise parks a random free stone. */
function botWins(all: readonly Neighbours[], faces: readonly number[]): boolean {
  const gone = faces.map(() => false);
  const holder: number[] = [];
  let left = faces.length;
  for (;;) {
    if (left === 0) {
      return true;
    }
    const free = faces.flatMap((_, i) => (isFree(all, gone, i) ? [i] : []));
    const partner = free.find((i) => holder.some((h) => faces[h] === faces[i]));
    if (partner !== undefined) {
      const h = holder.findIndex((x) => faces[x] === faces[partner]);
      holder.splice(h, 1);
      gone[partner] = true;
      left -= 2;
      continue;
    }
    const pair = findPair(free, faces);
    if (pair) {
      gone[pair[0]] = gone[pair[1]] = true;
      left -= 2;
      continue;
    }
    // A 4th stone with no pair in the holder loses; a stuck board loses too.
    if (holder.length === 3 || free.length === 0) {
      return false;
    }
    const stone = takeRandom(free);
    gone[stone] = true;
    holder.push(stone);
  }
}

function winCount(all: readonly Neighbours[], faces: readonly number[]): number {
  let wins = 0;
  for (let game = 0; game < GAMES; game++) {
    if (botWins(all, faces)) {
      wins++;
    }
  }
  return wins;
}

function buildDeal(level: Level, spec: Spec, positions: readonly Position[], dealt: Pick<Deal, 'faces' | 'solution'>): Deal {
  const count = Math.round(positions.length * spec.upsideDownShare);
  const chosen = new Set(shuffleArray([...positions.keys()]).slice(0, count));
  return {
    level,
    positions,
    faces: dealt.faces,
    upsideDown: positions.map((_, i) => chosen.has(i)),
    solution: dealt.solution,
  };
}

/** Generates deals until one has a bot win rate in range; after MAX_CANDIDATES the closest one is used. */
export function generateDeal(level: Level): Deal {
  const spec = SPECS[level];
  let closest: { deal: Deal; miss: number } | undefined;
  let candidates = 0;
  for (let layouts = 0; layouts < MAX_LAYOUTS && candidates < MAX_CANDIDATES; layouts++) {
    const positions = makeLayout(spec);
    if (!positions) {
      continue;
    }
    const all = neighbours(positions);
    const dealt = dealFaces(all);
    if (!dealt) {
      continue;
    }
    candidates++;
    const wins = winCount(all, dealt.faces);
    const miss = Math.max(0, spec.minWins - wins, wins - spec.maxWins);
    if (miss === 0) {
      return buildDeal(level, spec, positions, dealt);
    }
    if (!closest || miss < closest.miss) {
      closest = { deal: buildDeal(level, spec, positions, dealt), miss };
    }
  }
  if (!closest) {
    throw new Error(`No ${level} deal could be generated`);
  }
  return closest.deal;
}
