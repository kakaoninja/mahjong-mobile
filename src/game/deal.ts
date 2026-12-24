import { HOLDER_SLOTS, type Deal, type Level, type Position } from './types';
import { neighbours, isFree, type Neighbours } from './free';
import { rng } from './layout/rng';
import { generateRandomMapping } from './layout/random-layout';
import { setLimits } from './layout/consts';
import { shuffleArray } from './layout/utilities';

type Dealt = Pick<Deal, 'faces' | 'solution'>;

interface Spec {
  readonly stones: number;
  /** Highest layer index the generator may use (0 is the bottom). */
  readonly maxLayer: number;
  readonly minLayers: number;
  readonly maxLayers: number;
  readonly upsideDown: number;
  readonly dealFaces: (all: readonly Neighbours[], positions: readonly Position[]) => Dealt | undefined;
  /** Games the bot plays per candidate. */
  readonly games: number;
  /** Bot wins out of `games` that are in range, inclusive. */
  readonly minWins: number;
  readonly maxWins: number;
}

const MAX_CANDIDATES = 40;
const MAX_LAYOUTS = 400;
const MAX_DEAL_ATTEMPTS = 500;
const MAX_WIDTH = 5;
const MAX_HEIGHT = 7;
const FACE_KINDS = 34;
/** Stones the winning path of a buried deal keeps in the holder: one more wrong stone loses. */
const HELD = HOLDER_SLOTS - 1;
const MODES = ['checker', 'lines', 'rings', 'areas', 'cross', 'diamond', 'triangle', 'shapes'] as const;

const SPECS: Record<Level, Spec> = {
  easy: { stones: 48, maxLayer: 2, minLayers: 2, maxLayers: 3, upsideDown: 5, dealFaces, games: 40, minWins: 36, maxWins: 40 },
  medium: { stones: 72, maxLayer: 3, minLayers: 3, maxLayers: 4, upsideDown: 14, dealFaces, games: 40, minWins: 20, maxWins: 32 },
  hard: { stones: 100, maxLayer: 4, minLayers: 4, maxLayers: 5, upsideDown: 40, dealFaces, games: 40, minWins: 0, maxWins: 15 },
  extreme: { stones: 120, maxLayer: 5, minLayers: 5, maxLayers: 6, upsideDown: 40, dealFaces: dealBuriedFaces, games: 100, minWins: 0, maxWins: 4 },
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
function dealFaces(all: readonly Neighbours[]): Dealt | undefined {
  const n = all.length;
  for (let attempt = 0; attempt < MAX_DEAL_ATTEMPTS; attempt++) {
    const gone = all.map(() => false);
    const faces: number[] = all.map(() => -1);
    const solution: number[] = [];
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
      solution.push(a, b);
    }
    if (!stuck) {
      return { faces, solution };
    }
  }
  return undefined;
}

interface BuriedPair {
  readonly stones: readonly [number, number];
  /** Steps of the winning path at which the pair enters and leaves the holder. */
  readonly from: number;
  readonly to: number;
}

/**
 * Takes the board apart with HELD stones waiting in the holder. A waiting stone is completed by one that was
 * blocked at the start, whenever there is one. Undefined when it gets stuck.
 */
function buryPairs(all: readonly Neighbours[]): { pairs: BuriedPair[]; solution: number[] } | undefined {
  const gone = all.map(() => false);
  const blocked = all.map((_, i) => !isFree(all, gone, i));
  const held: { stone: number; from: number }[] = [];
  const pairs: BuriedPair[] = [];
  const solution: number[] = [];
  while (solution.length < all.length) {
    const free = all.flatMap((_, i) => (isFree(all, gone, i) ? [i] : []));
    if (free.length === 0) {
      return undefined;
    }
    const step = solution.length;
    let stone: number;
    if (held.length < HELD && all.length - step > held.length) {
      stone = takeRandom(free);
      held.push({ stone, from: step });
    } else {
      const buried = free.filter((i) => blocked[i]);
      stone = takeRandom(buried.length > 0 ? buried : free);
      const waiting = takeRandom(held);
      pairs.push({ stones: [waiting.stone, stone], from: waiting.from, to: step });
    }
    gone[stone] = true;
    solution.push(stone);
  }
  return { pairs, solution };
}

/** Whether any quarter of a stone is not covered by a higher one. */
function visibleStones(positions: readonly Position[]): boolean[] {
  const quarters = [[0, 0], [1, 0], [0, 1], [1, 1]];
  const covers = (q: Position, x: number, y: number) => q[1] <= x && x < q[1] + 2 && q[2] <= y && y < q[2] + 2;
  return positions.map(([z, x, y]) =>
    quarters.some(([dx, dy]) => !positions.some((q) => q[0] > z && covers(q, x + dx, y + dy))),
  );
}

/** Deals buried pairs so that the four stones of one face are never all visible at the start. */
function dealBuriedFaces(all: readonly Neighbours[], positions: readonly Position[]): Dealt | undefined {
  const visible = visibleStones(positions);
  // Two pairs with one face must not wait in the holder together, or they would pair up differently.
  const canShare = (a: BuriedPair, b: BuriedPair) =>
    (a.to < b.from || b.to < a.from) && ![...a.stones, ...b.stones].every((s) => visible[s]);
  for (let attempt = 0; attempt < MAX_DEAL_ATTEMPTS; attempt++) {
    const buried = buryPairs(all);
    if (!buried) {
      continue;
    }
    const faces: number[] = all.map(() => -1);
    const kinds = [...Array(FACE_KINDS).keys(), ...Array(FACE_KINDS).keys()];
    const first = new Map<number, BuriedPair>();
    let stuck = false;
    for (const pair of buried.pairs) {
      const possible = kinds.filter((k) => !first.has(k) || canShare(first.get(k)!, pair));
      if (possible.length === 0) {
        stuck = true;
        break;
      }
      const face = takeRandom(possible);
      kinds.splice(kinds.indexOf(face), 1);
      first.set(face, pair);
      faces[pair.stones[0]] = faces[pair.stones[1]] = face;
    }
    if (!stuck) {
      return { faces, solution: buried.solution };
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

function winCount(all: readonly Neighbours[], faces: readonly number[], games: number): number {
  let wins = 0;
  for (let game = 0; game < games; game++) {
    if (botWins(all, faces)) {
      wins++;
    }
  }
  return wins;
}

function buildDeal(level: Level, spec: Spec, positions: readonly Position[], dealt: Dealt, upsideDown: boolean): Deal {
  const count = upsideDown ? spec.upsideDown : 0;
  const chosen = new Set(shuffleArray([...positions.keys()]).slice(0, count));
  return {
    level,
    positions,
    faces: dealt.faces,
    upsideDown: positions.map((_, i) => chosen.has(i)),
    solution: dealt.solution,
  };
}

/**
 * Generates deals until one has a bot win rate in range; after MAX_CANDIDATES the closest one is used.
 * Without upside-down stones the layout, faces and win rate are the same kind as with them.
 */
export function generateDeal(level: Level, upsideDown = true): Deal {
  const spec = SPECS[level];
  let closest: { deal: Deal; miss: number } | undefined;
  let candidates = 0;
  for (let layouts = 0; layouts < MAX_LAYOUTS && candidates < MAX_CANDIDATES; layouts++) {
    const positions = makeLayout(spec);
    if (!positions) {
      continue;
    }
    const all = neighbours(positions);
    const dealt = spec.dealFaces(all, positions);
    if (!dealt) {
      continue;
    }
    candidates++;
    const wins = winCount(all, dealt.faces, spec.games);
    const miss = Math.max(0, spec.minWins - wins, wins - spec.maxWins);
    if (miss === 0) {
      return buildDeal(level, spec, positions, dealt, upsideDown);
    }
    if (!closest || miss < closest.miss) {
      closest = { deal: buildDeal(level, spec, positions, dealt, upsideDown), miss };
    }
  }
  if (!closest) {
    throw new Error(`No ${level} deal could be generated`);
  }
  return closest.deal;
}
