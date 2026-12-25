import { describe, expect, test } from 'vitest';
import { generateDeal } from '../src/game/deal';
import { isFree, neighbours } from '../src/game/free';
import { canTap, fallOrder, newGame, tapOutside, tapStone } from '../src/game/rules';
import type { Deal, GameState, MoveResult, Position } from '../src/game/types';

/** Stones spread flat with gaps, so all of them are free. */
const spread = (n: number): Position[] => Array.from({ length: n }, (_, i) => [0, i * 4, 0]);

function makeDeal(faces: number[], upsideDown: number[] = [], positions = spread(faces.length)): Deal {
  return {
    level: 'easy',
    mode: 'shelf',
    stoneSet: 'riichi',
    positions,
    faces,
    upsideDown: faces.map((_, i) => upsideDown.includes(i)),
    solution: [],
  };
}

function deepFreeze<T>(value: T): T {
  if (value && typeof value === 'object') {
    Object.values(value).forEach(deepFreeze);
    Object.freeze(value);
  }
  return value;
}

/** A frozen fresh game, so any mutation of the input throws. */
const start = (deal: Deal): GameState => deepFreeze(newGame(deal));

/** Taps the stones one after another and returns the last result. */
function taps(state: GameState, ...stones: number[]): MoveResult {
  return stones.reduce<MoveResult>((r, stone) => tapStone(r.state, stone), { state, events: [] });
}

describe('table rules', () => {
  test('tap a free face-up stone with its partner in the holder: the pair is removed', () => {
    const s = taps(start(makeDeal([0, 0, 1])), 0);
    const r = tapStone(s.state, 1);
    expect(r.events).toEqual([{ type: 'pair', stones: [1, 0] }]);
    expect(r.state.holder).toEqual([]);
    expect(r.state.gone).toEqual([true, true, false]);
  });

  test('tap a free face-up stone whose partner is the flipped stone: both are removed', () => {
    const s = taps(start(makeDeal([0, 0], [1])), 1);
    expect(s.events).toEqual([{ type: 'flip', stone: 1 }]);
    const r = tapStone(s.state, 0);
    expect(r.events).toEqual([{ type: 'pair', stones: [0, 1] }]);
    expect(r.state.flipped).toBeNull();
    expect(r.state.gone).toEqual([true, true]);
  });

  test('tap a free face-up stone with no partner: it goes to the holder and the flipped stone turns back', () => {
    const s = taps(start(makeDeal([0, 1, 2], [2])), 2);
    const r = tapStone(s.state, 0);
    expect(r.events).toEqual([
      { type: 'turnBack', stone: 2 },
      { type: 'toHolder', stone: 0 },
    ]);
    expect(r.state.holder).toEqual([0]);
    expect(r.state.flipped).toBeNull();
  });

  test('tap a free upside-down stone with its partner in the holder: it flips and the pair is removed', () => {
    const s = taps(start(makeDeal([0, 0], [1])), 0);
    const r = tapStone(s.state, 1);
    expect(r.events).toEqual([
      { type: 'flip', stone: 1 },
      { type: 'pair', stones: [1, 0] },
    ]);
    expect(r.state.holder).toEqual([]);
    expect(r.state.flipped).toBeNull();
    expect(r.state.gone).toEqual([true, true]);
  });

  test('tap a free upside-down stone with no partner in the holder: it becomes the flipped stone and the previous one turns back', () => {
    const first = taps(start(makeDeal([0, 1], [0, 1])), 0);
    expect(first.events).toEqual([{ type: 'flip', stone: 0 }]);
    const r = tapStone(first.state, 1);
    expect(r.events).toEqual([
      { type: 'turnBack', stone: 0 },
      { type: 'flip', stone: 1 },
    ]);
    expect(r.state.flipped).toBe(1);
    expect(r.state.holder).toEqual([]);
  });

  test('tap the flipped stone: it goes to the holder', () => {
    const s = taps(start(makeDeal([0, 1], [0])), 0);
    const r = tapStone(s.state, 0);
    expect(r.events).toEqual([{ type: 'toHolder', stone: 0 }]);
    expect(r.state.holder).toEqual([0]);
    expect(r.state.flipped).toBeNull();
  });

  test('tap outside the stones: the flipped stone turns back', () => {
    const s = taps(start(makeDeal([0], [0])), 0);
    const r = tapOutside(s.state);
    expect(r.events).toEqual([{ type: 'turnBack', stone: 0 }]);
    expect(r.state.flipped).toBeNull();
    expect(r.state.holder).toEqual([]);
  });

  test('tap a blocked stone: nothing happens and the flipped stone stays open', () => {
    // Stone 1 lies on top of stone 0 and blocks it.
    const positions: Position[] = [
      [0, 0, 0],
      [1, 0, 0],
      [0, 4, 0],
    ];
    const s = taps(start(makeDeal([5, 6, 7], [2], positions)), 2);
    expect(canTap(s.state, 0)).toBe(false);
    const r = tapStone(s.state, 0);
    expect(r.state).toBe(s.state);
    expect(r.events).toEqual([]);
    expect(r.state.flipped).toBe(2);
  });
});

describe('holder and flipped stone', () => {
  test('a 4th stone that completes a pair is safe', () => {
    // Stones 0, 1, 2 fill three holder slots; stone 4 matches stone 1.
    const s = taps(start(makeDeal([0, 1, 2, 3, 1])), 0, 1, 2);
    expect(s.state.holder).toEqual([0, 1, 2]);
    const r = tapStone(s.state, 4);
    expect(r.events).toEqual([{ type: 'pair', stones: [4, 1] }]);
    expect(r.state.holder).toEqual([0, 2]);
    expect(r.state.status).toBe('playing');
  });

  test('a 4th stone that matches nothing loses the game', () => {
    const s = taps(start(makeDeal([0, 1, 2, 3])), 0, 1, 2);
    const r = tapStone(s.state, 3);
    expect(r.events).toEqual([{ type: 'toHolder', stone: 3 }]);
    expect(r.state.holder).toEqual([0, 1, 2, 3]);
    expect(r.state.status).toBe('lost');
  });

  test('a lost game falls apart completely, and every board stone is free when it falls', () => {
    const { positions } = generateDeal('easy', { mode: 'shelf', stoneSet: 'riichi', upsideDown: true });
    const all = neighbours(positions);
    let state = newGame({ ...makeDeal(positions.map((_, i) => i)), positions });
    while (state.status === 'playing') state = tapStone(state, positions.findIndex((_, s) => canTap(state, s))).state;
    expect(state.status).toBe('lost');

    // Stones removed as pairs do not fall. Faces 34-37 and 38-41 match each other, so pairs do occur here.
    const order = fallOrder(state);
    const standing = positions.map((_, i) => i).filter((i) => !state.gone[i] || state.holder.includes(i));
    expect([...order].sort((a, b) => a - b)).toEqual(standing);
    const gone = [...state.gone];
    for (const s of order) {
      if (!state.holder.includes(s)) expect(isFree(all, gone, s)).toBe(true);
      gone[s] = true;
    }
  });

  test('a flipped stone that becomes the 4th holder stone loses the game', () => {
    const s = taps(start(makeDeal([0, 1, 2, 3], [3])), 0, 1, 2, 3);
    expect(s.events).toEqual([{ type: 'flip', stone: 3 }]);
    const r = tapStone(s.state, 3);
    expect(r.events).toEqual([{ type: 'toHolder', stone: 3 }]);
    expect(r.state.holder).toEqual([0, 1, 2, 3]);
    expect(r.state.status).toBe('lost');
  });

  test('a flipped stone matched by its partner is removed with it, and the holder is untouched', () => {
    // Stone 0 goes to the holder, stone 1 is flipped, stone 2 is its face-up partner.
    const s = taps(start(makeDeal([0, 5, 5, 0], [1])), 0, 1);
    expect(s.events).toEqual([{ type: 'flip', stone: 1 }]);
    const r = tapStone(s.state, 2);
    expect(r.events).toEqual([{ type: 'pair', stones: [2, 1] }]);
    expect(r.state.holder).toEqual([0]);
    expect(r.state.flipped).toBeNull();
    expect(r.state.status).toBe('playing');
  });

  test('a face-up stone matched by the flipped stone is removed and the flipped stone is cleared', () => {
    const s = taps(start(makeDeal([4, 4], [0])), 0);
    const r = tapStone(s.state, 1);
    expect(r.events).toEqual([{ type: 'pair', stones: [1, 0] }]);
    expect(r.state.flipped).toBeNull();
  });

  test('a flip that matches the holder pairs with it, not with the board', () => {
    const s = taps(start(makeDeal([0, 2, 0], [2])), 0, 1);
    const r = tapStone(s.state, 2);
    expect(r.events).toEqual([
      { type: 'flip', stone: 2 },
      { type: 'pair', stones: [2, 0] },
    ]);
    expect(r.state.holder).toEqual([1]);
  });

  test('two upside-down partners pair through the holder, never directly on the board', () => {
    const board = taps(start(makeDeal([0, 0], [0, 1])), 0);
    const direct = tapStone(board.state, 1);
    expect(direct.events).toEqual([
      { type: 'turnBack', stone: 0 },
      { type: 'flip', stone: 1 },
    ]);
    expect(direct.state.gone).toEqual([false, false]);
    expect(direct.state.flipped).toBe(1);

    const back = tapStone(board.state, 0);
    expect(back.events).toEqual([{ type: 'toHolder', stone: 0 }]);
    const r = tapStone(back.state, 1);
    expect(r.events).toEqual([
      { type: 'flip', stone: 1 },
      { type: 'pair', stones: [1, 0] },
    ]);
    expect(r.state.status).toBe('won');
  });
});

test('a stone in the holder has left the board: it frees its neighbours and cannot be tapped again', () => {
  const row: Position[] = [[0, 0, 0], [0, 2, 0], [0, 4, 0]];
  const start3 = start(makeDeal([0, 1, 2], [], row));
  expect(canTap(start3, 1)).toBe(false);
  const { state } = tapStone(start3, 0);
  expect(state.gone).toEqual([true, false, false]);
  expect(canTap(state, 1)).toBe(true);
  expect(tapStone(state, 0)).toEqual({ state, events: [] });
});

describe('flowers and seasons in Shelf mode', () => {
  test('any flower matches any flower, and any season matches any season', () => {
    // Stone 0 goes to the holder. Stone 1 is another flower, stone 2 another season.
    const flowers = taps(start(makeDeal([34, 36, 38, 39])), 0);
    expect(tapStone(flowers.state, 1).events).toEqual([{ type: 'pair', stones: [1, 0] }]);
    const seasons = taps(start(makeDeal([38, 36, 39])), 0);
    expect(tapStone(seasons.state, 2).events).toEqual([{ type: 'pair', stones: [2, 0] }]);
  });

  test('a flower does not match a season or a plain face', () => {
    const s = taps(start(makeDeal([34, 38, 0])), 0);
    expect(tapStone(s.state, 1).events).toEqual([{ type: 'toHolder', stone: 1 }]);
    expect(tapStone(s.state, 2).events).toEqual([{ type: 'toHolder', stone: 2 }]);
  });
});

describe('win, loss and immutability', () => {
  test('win when the board and the holder are empty', () => {
    const s = taps(start(makeDeal([0, 0])), 0);
    expect(s.events).toEqual([{ type: 'toHolder', stone: 0 }]);
    const r = tapStone(s.state, 1);
    expect(r.events).toEqual([{ type: 'pair', stones: [1, 0] }]);
    expect(r.state.status).toBe('won');
    expect(r.state.gone).toEqual([true, true]);
  });

  test('nothing works after a win', () => {
    const won = taps(start(makeDeal([0, 0])), 0, 1).state;
    expect(won.status).toBe('won');
    expect(canTap(won, 0)).toBe(false);
    expect(tapStone(won, 0)).toEqual({ state: won, events: [] });
    expect(tapOutside(won)).toEqual({ state: won, events: [] });
  });

  test('nothing works after a loss', () => {
    const lost = taps(start(makeDeal([0, 1, 2, 3, 4])), 0, 1, 2, 3).state;
    expect(lost.status).toBe('lost');
    expect(canTap(lost, 4)).toBe(false);
    expect(tapStone(lost, 4)).toEqual({ state: lost, events: [] });
    expect(tapOutside(lost)).toEqual({ state: lost, events: [] });
  });

  test('tap outside with nothing flipped does nothing', () => {
    const state = start(makeDeal([0, 1]));
    expect(tapOutside(state)).toEqual({ state, events: [] });
  });

  test('the input state is never changed', () => {
    const state = start(makeDeal([0, 0, 1], [1]));
    const before = JSON.stringify(state);
    const r = taps(state, 1, 0, 2);
    expect(JSON.stringify(state)).toBe(before);
    expect(r.state).not.toBe(state);
    const flipped = tapStone(state, 1).state;
    const flippedBefore = JSON.stringify(flipped);
    expect(tapOutside(flipped).state.flipped).toBeNull();
    expect(JSON.stringify(flipped)).toBe(flippedBefore);
  });
});

describe('seen upside-down stones and the room in the holder', () => {
  test('flipping an upside-down stone marks it seen', () => {
    const s = taps(start(makeDeal([0, 1], [0])), 0);
    expect(s.state.seen).toEqual([true, false]);
    expect(s.state.previous).toBeNull();
  });

  test('two unseen partners: A, B, B pairs in 3 taps, and the previous stone is remembered', () => {
    const s = taps(start(makeDeal([0, 0], [0, 1])), 0, 1);
    expect(s.state.flipped).toBe(1);
    expect(s.state.previous).toBe(0);
    const r = tapStone(s.state, 1);
    expect(r.events).toEqual([
      { type: 'flip', stone: 0 },
      { type: 'pair', stones: [1, 0] },
    ]);
    expect(r.state.flipped).toBeNull();
    expect(r.state.previous).toBeNull();
    expect(r.state.status).toBe('won');
  });

  test('two unseen partners: A, B, A pairs in 3 taps', () => {
    const s = taps(start(makeDeal([0, 0], [0, 1])), 0, 1);
    const r = tapStone(s.state, 0);
    expect(r.events).toEqual([
      { type: 'flip', stone: 0 },
      { type: 'pair', stones: [0, 1] },
    ]);
    expect(r.state.status).toBe('won');
  });

  test('a seen partner pairs with the flipped stone in 2 taps', () => {
    const seenB = tapOutside(taps(start(makeDeal([0, 0], [0, 1])), 1).state);
    expect(seenB.state.seen).toEqual([false, true]);
    const a = tapStone(seenB.state, 0);
    expect(a.events).toEqual([{ type: 'flip', stone: 0 }]);
    const r = tapStone(a.state, 1);
    expect(r.events).toEqual([
      { type: 'flip', stone: 1 },
      { type: 'pair', stones: [1, 0] },
    ]);
    expect(r.state.status).toBe('won');
  });

  test('two unseen partners with 3 in the holder do not pair: the flipped stone goes to the holder and loses', () => {
    const s = taps(start(makeDeal([0, 0, 1, 2, 3], [0, 1])), 2, 3, 4, 0, 1);
    expect(s.state.holder).toEqual([2, 3, 4]);
    const r = tapStone(s.state, 1);
    expect(r.events).toEqual([{ type: 'toHolder', stone: 1 }]);
    expect(r.state.status).toBe('lost');
  });

  test('two unseen partners with 3 in the holder: A, B, A flips A again instead of pairing', () => {
    const s = taps(start(makeDeal([0, 0, 1, 2, 3], [0, 1])), 2, 3, 4, 0, 1);
    const r = tapStone(s.state, 0);
    expect(r.events).toEqual([
      { type: 'turnBack', stone: 1 },
      { type: 'flip', stone: 0 },
    ]);
    expect(r.state.holder).toEqual([2, 3, 4]);
    expect(r.state.status).toBe('playing');
  });

  test('a seen partner with 3 in the holder does not pair: the flipped stone goes to the holder and loses', () => {
    const s = tapOutside(taps(start(makeDeal([0, 0, 1, 2, 3], [0, 1])), 2, 3, 4, 1).state);
    const a = taps(s.state, 0);
    const r = tapStone(a.state, 1);
    expect(r.events).toEqual([
      { type: 'turnBack', stone: 0 },
      { type: 'flip', stone: 1 },
    ]);
    expect(r.state.holder).toEqual([2, 3, 4]);
    const lost = tapStone(r.state, 1);
    expect(lost.events).toEqual([{ type: 'toHolder', stone: 1 }]);
    expect(lost.state.status).toBe('lost');
  });

  test('a face-up stone whose partner is flipped loses with 3 in the holder', () => {
    const s = taps(start(makeDeal([0, 1, 2, 5, 5], [3])), 0, 1, 2, 3);
    const r = tapStone(s.state, 4);
    expect(r.events).toEqual([
      { type: 'turnBack', stone: 3 },
      { type: 'toHolder', stone: 4 },
    ]);
    expect(r.state.holder).toEqual([0, 1, 2, 4]);
    expect(r.state.status).toBe('lost');
  });

  test('a face-up stone whose partner is flipped pairs safely with 2 in the holder', () => {
    const s = taps(start(makeDeal([0, 1, 5, 5], [2])), 0, 1, 2);
    const r = tapStone(s.state, 3);
    expect(r.events).toEqual([{ type: 'pair', stones: [3, 2] }]);
    expect(r.state.holder).toEqual([0, 1]);
    expect(r.state.flipped).toBeNull();
    expect(r.state.status).toBe('playing');
  });

  test('an upside-down stone with its partner in the holder turns back the flipped stone first', () => {
    const s = taps(start(makeDeal([0, 1, 0], [1, 2])), 0, 1);
    expect(s.state.flipped).toBe(1);
    const r = tapStone(s.state, 2);
    expect(r.events).toEqual([
      { type: 'turnBack', stone: 1 },
      { type: 'flip', stone: 2 },
      { type: 'pair', stones: [2, 0] },
    ]);
    expect(r.state.flipped).toBeNull();
    expect(r.state.previous).toBeNull();
  });

  test('a face-up stone with its partner in the holder leaves the flipped stone and its previous one open', () => {
    const s = taps(start(makeDeal([5, 6, 6, 5], [1, 2])), 0, 1, 2);
    expect(s.state.flipped).toBe(2);
    expect(s.state.previous).toBe(1);
    const r = tapStone(s.state, 3);
    expect(r.events).toEqual([{ type: 'pair', stones: [3, 0] }]);
    expect(r.state.flipped).toBe(2);
    expect(r.state.previous).toBe(1);
  });

  test('tapping outside forgets the previous stone', () => {
    const s = taps(start(makeDeal([0, 0], [0, 1])), 0, 1);
    const out = tapOutside(s.state);
    expect(out.state.previous).toBeNull();
    expect(tapStone(out.state, 0).events).toEqual([{ type: 'flip', stone: 0 }]);
  });
});
