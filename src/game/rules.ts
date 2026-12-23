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
    status: 'playing',
  };
}

const idle = (state: GameState): MoveResult => ({ state, events: [] });

const pair = (a: number, b: number): GameEvent => ({ type: 'pair', stones: [a, b] });

/** Builds the next state. The status follows from the holder: empty and cleared is a win, full is a loss. */
function next(
  state: GameState,
  leaving: readonly number[],
  holder: readonly number[],
  flipped: number | null,
  events: GameEvent[],
): MoveResult {
  const gone = state.gone.map((g, i) => g || leaving.includes(i));
  let status: GameState['status'] = 'playing';
  if (holder.length === 0 && gone.every(Boolean)) status = 'won';
  else if (holder.length === HOLDER_SLOTS) status = 'lost';
  return { state: { ...state, gone, holder, flipped, status }, events };
}

export function tapStone(state: GameState, stone: number): MoveResult {
  if (!canTap(state, stone)) return idle(state);
  const { deal, holder, flipped } = state;
  const sameFace = (s: number) => deal.faces[s] === deal.faces[stone];
  const holderPartner = holder.find(sameFace);
  const faceUp = !deal.upsideDown[stone] || flipped === stone;
  const otherFlipped = flipped !== null && flipped !== stone ? flipped : null;
  const turnBack: GameEvent[] = otherFlipped === null ? [] : [{ type: 'turnBack', stone: otherFlipped }];

  if (!faceUp) {
    // Upside-down stones always flip, and the previous flipped stone turns back.
    const flip: GameEvent[] = [...turnBack, { type: 'flip', stone }];
    if (holderPartner === undefined) return next(state, [], holder, stone, flip);
    const rest = holder.filter((s) => s !== holderPartner);
    return next(state, [stone, holderPartner], rest, null, [...flip, pair(stone, holderPartner)]);
  }

  if (holderPartner !== undefined) {
    const rest = holder.filter((s) => s !== holderPartner);
    const open = flipped === stone ? null : flipped;
    return next(state, [stone, holderPartner], rest, open, [pair(stone, holderPartner)]);
  }

  if (otherFlipped !== null && sameFace(otherFlipped)) {
    return next(state, [stone, otherFlipped], holder, null, [pair(stone, otherFlipped)]);
  }

  return next(state, [stone], [...holder, stone], null, [...turnBack, { type: 'toHolder', stone }]);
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
  return next(state, [], state.holder, null, [{ type: 'turnBack', stone: state.flipped }]);
}
