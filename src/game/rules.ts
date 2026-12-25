import { matches } from './faces';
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

/** The stone that waits for its partner: Classic only. Shelf has none. */
export function selectedStone(state: GameState): number | null {
  if (state.deal.mode !== 'classic') return null;
  return state.selected ?? state.flipped;
}

/** Two free stones of one kind exist, whatever their faces hide. */
export function hasFreePair(state: GameState): boolean {
  const all = neighboursOf(state.deal);
  const free = state.deal.positions.map((_, i) => i).filter((i) => isFree(all, state.gone, i));
  return free.some((a, i) => free.slice(i + 1).some((b) => matches(state.deal.faces[a], state.deal.faces[b])));
}

export function newGame(deal: Deal): GameState {
  return {
    deal,
    gone: deal.positions.map(() => false),
    holder: [],
    flipped: null,
    selected: null,
    seen: deal.positions.map(() => false),
    previous: null,
    status: 'playing',
  };
}

const idle = (state: GameState): MoveResult => ({ state, events: [] });

const flip = (stone: number): GameEvent => ({ type: 'flip', stone });

const pair = (a: number, b: number): GameEvent => ({ type: 'pair', stones: [a, b] });

type Patch = Partial<Pick<GameState, 'holder' | 'flipped' | 'selected' | 'previous' | 'seen'>>;

/** Builds the next state. The status follows from the holder: empty and cleared is a win, full is a loss. */
function next(state: GameState, leaving: readonly number[], events: GameEvent[], patch: Patch): MoveResult {
  const gone = state.gone.map((g, i) => g || leaving.includes(i));
  const holder = patch.holder ?? state.holder;
  const draft: GameState = { ...state, ...patch, gone, status: 'playing' };
  let status: GameState['status'] = 'playing';
  if (state.deal.mode === 'classic') {
    // Classic is lost after a removal when stones remain but no two free stones match.
    if (gone.every(Boolean)) status = 'won';
    else if (leaving.length > 0 && !hasFreePair(draft)) status = 'lost';
  } else if (holder.length === 0 && gone.every(Boolean)) {
    status = 'won';
  } else if (holder.length === HOLDER_SLOTS) {
    status = 'lost';
  }
  return { state: { ...draft, status }, events };
}

export function tapStone(state: GameState, stone: number): MoveResult {
  if (!canTap(state, stone)) return idle(state);
  return state.deal.mode === 'classic' ? tapClassic(state, stone) : tapShelf(state, stone);
}

function tapShelf(state: GameState, stone: number): MoveResult {
  const { deal, holder, flipped, previous } = state;
  const sameFace = (s: number) => matches(deal.faces[s], deal.faces[stone]);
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

/** Classic: no holder. Only the selected stone waits for its partner. Table in docs/DESIGN.md, "Classic mode". */
function tapClassic(state: GameState, stone: number): MoveResult {
  const { deal, flipped, previous } = state;
  const selected = state.selected;
  const waiting = selectedStone(state);
  const faceUp = !deal.upsideDown[stone];
  const same = (s: number) => matches(deal.faces[s], deal.faces[stone]);
  const seen = state.seen.map((v, i) => v || i === stone);

  // The selected face-up stone again is deselected.
  if (selected === stone) {
    return next(state, [], [{ type: 'deselect', stone }], { selected: null, previous: null });
  }

  // The flipped stone again: its partner is the stone that turned back when it was flipped.
  if (flipped === stone) {
    if (previous !== null && same(previous)) {
      return next(state, [stone, previous], [flip(previous), pair(stone, previous)], {
        flipped: null,
        previous: null,
      });
    }
    return next(state, [], [{ type: 'turnBack', stone }], { flipped: null, previous: null });
  }

  // A face-up stone matching the waiting stone pairs with it.
  if (faceUp && waiting !== null && same(waiting)) {
    return next(state, [stone, waiting], [pair(stone, waiting)], { selected: null, flipped: null, previous: null });
  }

  // A face-up stone that matches nothing is selected. The waiting stone is deselected or turns back.
  if (faceUp) {
    const old = waitingEvents(state);
    return next(state, [], [...old, { type: 'select', stone }], { selected: stone, flipped: null, previous: null });
  }

  // An upside-down stone matching the selected face-up stone pairs with it.
  if (selected !== null && same(selected)) {
    return next(state, [stone, selected], [flip(stone), pair(stone, selected)], {
      selected: null,
      flipped: null,
      previous: null,
      seen,
    });
  }

  // A seen upside-down stone matching the flipped stone pairs with it.
  if (flipped !== null && state.seen[stone] && same(flipped)) {
    return next(state, [stone, flipped], [flip(stone), pair(stone, flipped)], {
      flipped: null,
      previous: null,
      seen,
    });
  }

  // Any other upside-down stone flips and becomes the flipped stone. The waiting stone is deselected or turns back.
  const old = waitingEvents(state);
  return next(state, [], [...old, flip(stone)], {
    selected: null,
    flipped: stone,
    previous: flipped,
    seen,
  });
}

/** The waiting stone leaves its place: a selected face-up stone is deselected, a flipped one turns back. */
function waitingEvents(state: GameState): GameEvent[] {
  if (state.selected !== null) return [{ type: 'deselect', stone: state.selected }];
  if (state.flipped !== null) return [{ type: 'turnBack', stone: state.flipped }];
  return [];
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
  if (state.status !== 'playing') return idle(state);
  if (state.deal.mode === 'classic') {
    const events = waitingEvents(state);
    if (events.length === 0) return idle(state);
    return next(state, [], events, { selected: null, flipped: null, previous: null });
  }
  if (state.flipped === null) return idle(state);
  return next(state, [], [{ type: 'turnBack', stone: state.flipped }], { flipped: null, previous: null });
}
