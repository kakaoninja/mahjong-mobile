import { isFree, neighbours } from './free';
import type { Neighbours } from './free';
import { HOLDER_SLOTS } from './types';
import type { Deal, GameEvent, GameState, MoveResult, Position } from './types';

const cache = new WeakMap<readonly Position[], readonly Neighbours[]>();

/** Neighbours are quadratic to build, so they are cached per deal layout. */
function neighboursOf(deal: Deal): readonly Neighbours[] {
  let all = cache.get(deal.positions);
  if (!all) {
    all = neighbours(deal.positions);
    cache.set(deal.positions, all);
  }
  return all;
}

/** The stone is free and the game is still running. */
export function canTap(state: GameState, stone: number): boolean {
  return state.status === 'playing' && isFree(neighboursOf(state.deal), state.gone, stone);
}

export function newGame(deal: Deal): GameState {
  return {
    deal,
    gone: deal.positions.map(() => false),
    holder: [],
    flipped: null,
    seen: deal.positions.map(() => false),
    previous: null,
    status: 'playing',
  };
}

const idle = (state: GameState): MoveResult => ({ state, events: [] });

const flip = (stone: number): GameEvent => ({ type: 'flip', stone });

const pair = (a: number, b: number): GameEvent => ({ type: 'pair', stones: [a, b] });

type Patch = Partial<Pick<GameState, 'holder' | 'flipped' | 'previous' | 'seen'>>;

/** Builds the next state. The status follows from the holder: empty and cleared is a win, full is a loss. */
function next(state: GameState, leaving: readonly number[], events: GameEvent[], patch: Patch): MoveResult {
  const gone = state.gone.map((g, i) => g || leaving.includes(i));
  const holder = patch.holder ?? state.holder;
  let status: GameState['status'] = 'playing';
  if (holder.length === 0 && gone.every(Boolean)) status = 'won';
  else if (holder.length === HOLDER_SLOTS) status = 'lost';
  return { state: { ...state, ...patch, gone, status }, events };
}

export function tapStone(state: GameState, stone: number): MoveResult {
  if (!canTap(state, stone)) return idle(state);
  const { deal, holder, flipped, previous } = state;
  const sameFace = (s: number) => deal.faces[s] === deal.faces[stone];
  const holderPartner = holder.find(sameFace);
  // Two stones from the board need two open slots.
  const room = holder.length <= HOLDER_SLOTS - 2;
  const backUp = deal.upsideDown[stone] && flipped !== stone;
  const otherFlipped = flipped !== null && flipped !== stone ? flipped : null;
  const turnBack: GameEvent[] = otherFlipped === null ? [] : [{ type: 'turnBack', stone: otherFlipped }];
  const seen = state.seen.map((v, i) => v || i === stone);

  if (holderPartner !== undefined) {
    const rest = holder.filter((s) => s !== holderPartner);
    const done = pair(stone, holderPartner);
    const open = flipped === stone;
    if (backUp) {
      return next(state, [stone, holderPartner], [...turnBack, flip(stone), done], {
        holder: rest,
        flipped: null,
        previous: null,
        seen,
      });
    }
    return next(state, [stone, holderPartner], [done], {
      holder: rest,
      flipped: open ? null : flipped,
      previous: open ? null : previous,
    });
  }

  if (backUp) {
    if (state.seen[stone] && flipped !== null && sameFace(flipped) && room) {
      return next(state, [stone, flipped], [flip(stone), pair(stone, flipped)], {
        flipped: null,
        previous: null,
        seen,
      });
    }
    return next(state, [], [...turnBack, flip(stone)], { flipped: stone, previous: otherFlipped, seen });
  }

  if (flipped === stone) {
    if (previous !== null && sameFace(previous) && room) {
      return next(state, [stone, previous], [flip(previous), pair(stone, previous)], {
        flipped: null,
        previous: null,
      });
    }
    return next(state, [stone], [{ type: 'toHolder', stone }], {
      holder: [...holder, stone],
      flipped: null,
      previous: null,
    });
  }

  if (flipped !== null && sameFace(flipped) && room) {
    return next(state, [stone, flipped], [pair(stone, flipped)], { flipped: null, previous: null });
  }
  return next(state, [stone], [...turnBack, { type: 'toHolder', stone }], {
    holder: [...holder, stone],
    flipped: null,
    previous: null,
  });
}

/** The order in which a lost game falls apart: random, but a board stone only falls once it is free. */
export function fallOrder(state: GameState): number[] {
  const all = neighboursOf(state.deal);
  const gone = [...state.gone];
  const waiting = new Set(gone.keys());
  for (const s of gone.keys()) if (gone[s] && !state.holder.includes(s)) waiting.delete(s);
  const order: number[] = [];
  while (waiting.size > 0) {
    const loose = [...waiting].filter((s) => state.holder.includes(s) || isFree(all, gone, s));
    const stone = loose[Math.floor(Math.random() * loose.length)];
    waiting.delete(stone);
    gone[stone] = true;
    order.push(stone);
  }
  return order;
}

export function tapOutside(state: GameState): MoveResult {
  if (state.status !== 'playing' || state.flipped === null) return idle(state);
  return next(state, [], [{ type: 'turnBack', stone: state.flipped }], { flipped: null, previous: null });
}
