import { HOLDER_SLOTS, type Deal, type Level, type Mode, type Position, type StoneSet } from './types';
import { neighbours, isFree, type Neighbours } from './free';
import { FIRST_FLOWER, FIRST_SEASON, kindOf } from './faces';
import { rng } from './layout/rng';
import { generateRandomMapping } from './layout/random-layout';
import { setLimits, X_MAX, Y_MAX, type BoardSize } from './layout/consts';
import { shuffleArray } from './layout/utilities';

export interface DealOptions {
  readonly mode: Mode;
  readonly stoneSet: StoneSet;
  readonly upsideDown: boolean;
}

/** What a deal of one level is like. Stones per stone set, win rate of the bot as games won out of `games`. */
interface Spec {
  readonly board: BoardSize;
  readonly stones: Record<StoneSet, number>;
  /** Highest layer index the generator may use (0 is the bottom). */
  readonly maxLayer: number;
  readonly minLayers: number;
  readonly maxLayers: number;
  readonly upsideDown: number;
  /** Shelf only: the Extreme dealing (no face shows all four stones at the start). */
  readonly buried: boolean;
  /** Games the bot plays per candidate, and the bot win rate that is in range, inclusive. */
  readonly games: number;
  readonly minRate: number;
  readonly maxRate: number;
}

const SMALL: BoardSize = { width: 5, height: 7, baseMin: 18, baseMax: 32 };
const LARGE: BoardSize = { width: 6, height: 8, baseMin: 28, baseMax: 44 };
const HUGE: BoardSize = { width: 7, height: 9, baseMin: 38, baseMax: 58 };
const EXTREME_STONES = { traditional: 144, riichi: 136 };

const SPECS: Record<Level, Spec> = {
  easy: { board: SMALL, stones: { traditional: 80, riichi: 80 }, maxLayer: 2, minLayers: 2, maxLayers: 3, upsideDown: 8, buried: false, games: 40, minRate: 0.9, maxRate: 1 },
  medium: { board: SMALL, stones: { traditional: 100, riichi: 100 }, maxLayer: 3, minLayers: 3, maxLayers: 4, upsideDown: 20, buried: false, games: 40, minRate: 0.5, maxRate: 0.8 },
  hard: { board: SMALL, stones: { traditional: 120, riichi: 120 }, maxLayer: 4, minLayers: 4, maxLayers: 5, upsideDown: 48, buried: false, games: 40, minRate: 0, maxRate: 0.39 },
  extreme: { board: SMALL, stones: EXTREME_STONES, maxLayer: 5, minLayers: 5, maxLayers: 6, upsideDown: 48, buried: true, games: 100, minRate: 0, maxRate: 0.04 },
  large: { board: LARGE, stones: EXTREME_STONES, maxLayer: 4, minLayers: 4, maxLayers: 5, upsideDown: 48, buried: true, games: 100, minRate: 0, maxRate: 0.04 },
  huge: { board: HUGE, stones: EXTREME_STONES, maxLayer: 4, minLayers: 4, maxLayers: 5, upsideDown: 48, buried: true, games: 100, minRate: 0, maxRate: 0.04 },
};

/** Kinds of kindOf(): 34 faces, flowers, seasons. */
const KINDS = 36;
const MAX_CANDIDATES = 40;
const MAX_LAYOUTS = 400;
const MAX_DEAL_ATTEMPTS = 500;
const MODES = ['checker', 'lines', 'rings', 'areas', 'cross', 'diamond', 'triangle', 'shapes'] as const;

/** A pair of stones and the kind they match, see pairKinds(). */
interface Pair {
  readonly stones: readonly [number, number];
  readonly kind: number;
}

type Dealt = Pick<Deal, 'faces' | 'solution'>;
type Dealer = (all: readonly Neighbours[], positions: readonly Position[], kinds: readonly number[]) => Dealt | undefined;

function takeRandom<T>(items: T[]): T {
  return items.splice(Math.floor(rng() * items.length), 1)[0];
}

/**
 * Kinds to deal, two pairs each: the 34 faces, and in Traditional also flowers and seasons.
 * A kind is named by its first face: 0..33, FIRST_FLOWER or FIRST_SEASON.
 */
function pairKinds(stoneSet: StoneSet): number[] {
  const faces = [...Array(FIRST_FLOWER).keys()];
  const extra = stoneSet === 'traditional' ? [FIRST_FLOWER, FIRST_SEASON] : [];
  return [...faces, ...faces, ...extra, ...extra];
}

/** Gives concrete faces. A flower or season pair gets two different ones, in random order. */
function assignFaces(n: number, pairs: readonly Pair[]): number[] {
  const faces: number[] = Array(n).fill(-1);
  const spare = new Map<number, number[]>();
  for (const { stones: [a, b], kind } of pairs) {
    if (kind < FIRST_FLOWER) {
      faces[a] = faces[b] = kind;
      continue;
    }
    if (!spare.has(kind)) {
      spare.set(kind, shuffleArray([0, 1, 2, 3].map((i) => kind + i)));
    }
    const list = spare.get(kind)!;
    faces[a] = list.pop()!;
    faces[b] = list.pop()!;
  }
  return faces;
}

/** A layout of the level's size, or undefined when it does not fit or has the wrong layer count. */
function makeLayout(spec: Spec, stones: number): Position[] | undefined {
  setLimits(stones, spec.maxLayer, spec.board);
  const mirrorY = rng() < 0.5 ? 'true' : 'false';
  const positions = generateRandomMapping('true', mirrorY, MODES[Math.floor(rng() * MODES.length)]);
  if (positions.length === 0) {
    return undefined;
  }
  const maxX = Math.max(...positions.map((p) => p[1]));
  const maxY = Math.max(...positions.map((p) => p[2]));
  const layers = Math.max(...positions.map((p) => p[0])) + 1;
  const fits = maxX <= X_MAX && maxY <= Y_MAX;
  return fits && layers >= spec.minLayers && layers <= spec.maxLayers ? positions : undefined;
}

/** Removes two random free stones at a time and deals them one kind. Undefined when it gets stuck. */
const dealFaces: Dealer = (all, _positions, pool) => {
  const n = all.length;
  for (let attempt = 0; attempt < MAX_DEAL_ATTEMPTS; attempt++) {
    const gone = all.map(() => false);
    const kinds = [...pool];
    const pairs: Pair[] = [];
    const solution: number[] = [];
    let stuck = false;
    for (let k = 0; k < n / 2 && !stuck; k++) {
      const kind = takeRandom(kinds);
      const free = all.flatMap((_, i) => (isFree(all, gone, i) ? [i] : []));
      if (free.length < 2) {
        stuck = true;
        continue;
      }
      const a = takeRandom(free);
      const b = takeRandom(free);
      gone[a] = gone[b] = true;
      pairs.push({ stones: [a, b], kind });
      solution.push(a, b);
    }
    if (!stuck) {
      return { faces: assignFaces(n, pairs), solution };
    }
  }
  return undefined;
};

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
    if (held.length < HOLDER_SLOTS - 1 && all.length - step > held.length) {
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

/** Deals buried pairs so that the four stones of one kind are never all visible at the start. */
const dealBuriedFaces: Dealer = (all, positions, pool) => {
  const visible = visibleStones(positions);
  // Two pairs of one kind must not wait in the holder together, or they would pair up differently.
  const canShare = (a: BuriedPair, b: BuriedPair) =>
    (a.to < b.from || b.to < a.from) && ![...a.stones, ...b.stones].every((s) => visible[s]);
  for (let attempt = 0; attempt < MAX_DEAL_ATTEMPTS; attempt++) {
    const buried = buryPairs(all);
    if (!buried) {
      continue;
    }
    const kinds = [...pool];
    const first = new Map<number, BuriedPair>();
    const pairs: Pair[] = [];
    let stuck = false;
    for (const pair of buried.pairs) {
      const possible = kinds.filter((k) => !first.has(k) || canShare(first.get(k)!, pair));
      if (possible.length === 0) {
        stuck = true;
        break;
      }
      const kind = takeRandom(possible);
      kinds.splice(kinds.indexOf(kind), 1);
      first.set(kind, pair);
      pairs.push({ stones: pair.stones, kind });
    }
    if (!stuck) {
      return { faces: assignFaces(all.length, pairs), solution: buried.solution };
    }
  }
  return undefined;
};

/** For each stone, the stones whose freedom can change when it leaves the board. */
function dependents(all: readonly Neighbours[]): number[][] {
  const out: number[][] = all.map(() => []);
  all.forEach((n, t) => [...n.above, ...n.left, ...n.right].forEach((s) => out[s].push(t)));
  return out;
}

/** The stones still on the board, with their freedom kept up to date as stones leave. */
class Board {
  private constructor(
    private readonly all: readonly Neighbours[],
    private readonly dependents: readonly number[][],
    readonly gone: boolean[],
    readonly free: boolean[],
  ) {}

  static full(all: readonly Neighbours[], dependents: readonly number[][]): Board {
    const gone = all.map(() => false);
    return new Board(all, dependents, gone, all.map((_, i) => isFree(all, gone, i)));
  }

  copy(): Board {
    return new Board(this.all, this.dependents, [...this.gone], [...this.free]);
  }

  remove(stone: number): void {
    this.gone[stone] = true;
    this.free[stone] = false;
    for (const t of this.dependents[stone]) {
      this.free[t] = isFree(this.all, this.gone, t);
    }
  }

  freeStones(): number[] {
    // A plain loop: the bots spend most of their time here.
    const stones: number[] = [];
    for (let i = 0; i < this.free.length; i++) if (this.free[i]) stones.push(i);
    return stones;
  }
}

function findPair(stones: readonly number[], kinds: readonly number[]): [number, number] | undefined {
  for (let x = 0; x < stones.length; x++) {
    for (let y = x + 1; y < stones.length; y++) {
      if (kinds[stones[x]] === kinds[stones[y]]) {
        return [stones[x], stones[y]];
      }
    }
  }
  return undefined;
}

/** Shelf bot: sees all faces, takes any available pair, otherwise parks a random free stone. */
function shelfBotWins(board: Board, kinds: readonly number[]): boolean {
  const holder: number[] = [];
  let left = kinds.length;
  for (;;) {
    if (left === 0) {
      return true;
    }
    const free = board.freeStones();
    const partner = free.find((i) => holder.some((h) => kinds[h] === kinds[i]));
    if (partner !== undefined) {
      const h = holder.findIndex((x) => kinds[x] === kinds[partner]);
      holder.splice(h, 1);
      board.remove(partner);
      left -= 2;
      continue;
    }
    const pair = findPair(free, kinds);
    if (pair) {
      board.remove(pair[0]);
      board.remove(pair[1]);
      left -= 2;
      continue;
    }
    // A 4th stone with no pair in the holder loses; a stuck board loses too.
    if (holder.length === HOLDER_SLOTS - 1 || free.length === 0) {
      return false;
    }
    const stone = takeRandom(free);
    board.remove(stone);
    holder.push(stone);
  }
}

/** A uniformly random pair of free stones with the same kind, or undefined when there is none. */
function randomMatchingPair(free: readonly number[], kinds: readonly number[]): [number, number] | undefined {
  // Counts of free stones per kind; each new stone adds one pair for each earlier stone of its kind.
  const count = new Array<number>(KINDS).fill(0);
  let pairs = 0;
  for (const i of free) {
    const k = kinds[i];
    pairs += count[k];
    count[k]++;
  }
  if (pairs === 0) {
    return undefined;
  }
  let r = Math.floor(rng() * pairs);
  for (let k = 0; k < count.length; k++) {
    const same = count[k] * (count[k] - 1) / 2;
    if (r < same) {
      const stones = free.filter((i) => kinds[i] === k);
      return [takeRandom(stones), takeRandom(stones)];
    }
    r -= same;
  }
  return undefined;
}

/** Classic bot: sees all faces and removes a random free matching pair until none is left. */
function randomPairBotWins(board: Board, kinds: readonly number[]): boolean {
  let left = kinds.length;
  for (;;) {
    if (left === 0) {
      return true;
    }
    const pair = randomMatchingPair(board.freeStones(), kinds);
    if (!pair) {
      return false;
    }
    board.remove(pair[0]);
    board.remove(pair[1]);
    left -= 2;
  }
}

/** Plays one game to its end. `kinds` has the kind of each stone, see kindOf(). */
type Bot = (board: Board, kinds: readonly number[]) => boolean;

/** Games the bot plays to confirm a candidate that passed its first games. */
const CONFIRM_GAMES = 400;
/** Dealings tried on one layout; a layout is the slow part to generate. */
const DEALINGS_PER_LAYOUT = 4;

/**
 * Plays games and returns the wins. It stops early once the win rate is out of range for certain,
 * so `played` can be less than `games` then.
 */
function playGames(start: Board, kinds: readonly number[], bot: Bot, games: number, minRate: number, maxRate: number): { wins: number; played: number } {
  let wins = 0;
  for (let played = 1; played <= games; played++) {
    if (bot(start.copy(), kinds)) {
      wins++;
    }
    const left = games - played;
    if (wins > maxRate * games + 1e-9 || wins + left < minRate * games - 1e-9) {
      return { wins, played };
    }
  }
  return { wins, played: games };
}

/** How far a win rate is from the range, 0 when in range. */
function rateMiss(wins: number, played: number, spec: Spec): number {
  const rate = wins / played;
  return Math.max(0, spec.minRate - rate, rate - spec.maxRate);
}

/** Miss of a dealing: 0 when its win rate is in range. A candidate that passes is confirmed with more games. */
function testDealing(start: Board, faces: readonly number[], bot: Bot, spec: Spec): number {
  const kinds = faces.map(kindOf);
  const first = playGames(start, kinds, bot, spec.games, spec.minRate, spec.maxRate);
  let miss = rateMiss(first.wins, first.played, spec);
  if (miss === 0) {
    const more = playGames(start, kinds, bot, CONFIRM_GAMES, 0, 1);
    miss = rateMiss(first.wins + more.wins, first.played + more.played, spec);
  }
  return miss;
}

function buildDeal(options: DealOptions, level: Level, spec: Spec, positions: readonly Position[], dealt: Dealt): Deal {
  const count = options.upsideDown ? spec.upsideDown : 0;
  const chosen = new Set(shuffleArray([...positions.keys()]).slice(0, count));
  return {
    level,
    mode: options.mode,
    stoneSet: options.stoneSet,
    positions,
    faces: dealt.faces,
    upsideDown: positions.map((_, i) => chosen.has(i)),
    solution: dealt.solution,
  };
}

export interface DealReport {
  readonly deal: Deal;
  /** Whether the search found a deal with a win rate in range (false: the closest one was used). */
  readonly inRange: boolean;
  /** Deals whose win rate was tested. */
  readonly candidates: number;
}

/**
 * Generates deals until one has a bot win rate in range; after MAX_CANDIDATES the closest one is used.
 * Shelf uses its bot, Classic the random-pair bot. Every deal is cleared by its solution.
 */
export function generateDealReport(level: Level, options: DealOptions): DealReport {
  const spec = SPECS[level];
  const stones = spec.stones[options.stoneSet];
  const pool = pairKinds(options.stoneSet);
  const shelf = options.mode === 'shelf';
  const dealer: Dealer = shelf && spec.buried ? dealBuriedFaces : dealFaces;
  const bot: Bot = shelf ? shelfBotWins : randomPairBotWins;

  let closest: { positions: Position[]; dealt: Dealt; miss: number } | undefined;
  let candidates = 0;
  for (let layouts = 0; layouts < MAX_LAYOUTS && candidates < MAX_CANDIDATES; layouts++) {
    const positions = makeLayout(spec, stones);
    if (!positions) {
      continue;
    }
    const all = neighbours(positions);
    const start = Board.full(all, dependents(all));
    for (let d = 0; d < DEALINGS_PER_LAYOUT && candidates < MAX_CANDIDATES; d++) {
      const dealt = dealer(all, positions, pool);
      if (!dealt) {
        break;
      }
      candidates++;
      const miss = testDealing(start, dealt.faces, bot, spec);
      if (miss === 0) {
        return { deal: buildDeal(options, level, spec, positions, dealt), inRange: true, candidates };
      }
      if (!closest || miss < closest.miss) {
        closest = { positions, dealt, miss };
      }
    }
  }
  if (!closest) {
    throw new Error(`No ${level} deal could be generated`);
  }
  return { deal: buildDeal(options, level, spec, closest.positions, closest.dealt), inRange: false, candidates };
}

export function generateDeal(level: Level, options: DealOptions): Deal {
  return generateDealReport(level, options).deal;
}
