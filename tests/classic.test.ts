import { describe, expect, test } from 'vitest';
import { canTap, fallOrder, hasFreePair, newGame, selectedStone, tapOutside, tapStone } from '../src/game/rules';
import type { Deal, GameState, MoveResult, Position } from '../src/game/types';

/** Stones spread flat with gaps, so all of them are free. */
const spread = (n: number): Position[] => Array.from({ length: n }, (_, i) => [0, i * 4, 0]);

function makeDeal(faces: number[], upsideDown: number[] = [], positions = spread(faces.length)): Deal {
  return {
    level: 'easy',
    mode: 'classic',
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

describe('Classic table, row by row', () => {
  test('a free face-up stone that matches the selected stone: both are removed', () => {
    const s = taps(start(makeDeal([0, 0])), 0);
    expect(s.events).toEqual([{ type: 'select', stone: 0 }]);
    const r = tapStone(s.state, 1);
    expect(r.events).toEqual([{ type: 'pair', stones: [1, 0] }]);
    expect(r.state.gone).toEqual([true, true]);
    expect(r.state.selected).toBeNull();
    expect(r.state.status).toBe('won');
  });

  test('a free face-up stone that matches the flipped stone: both are removed, the flipped stone is not turned back', () => {
    const s = taps(start(makeDeal([0, 0], [0])), 0);
    expect(s.events).toEqual([{ type: 'flip', stone: 0 }]);
    const r = tapStone(s.state, 1);
    expect(r.events).toEqual([{ type: 'pair', stones: [1, 0] }]);
    expect(r.state.flipped).toBeNull();
    expect(r.state.previous).toBeNull();
    expect(r.state.status).toBe('won');
  });

  test('a free face-up stone with no match becomes the selected stone; the selected stone is deselected', () => {
    const s = taps(start(makeDeal([0, 1, 2])), 0);
    const r = tapStone(s.state, 1);
    expect(r.events).toEqual([
      { type: 'deselect', stone: 0 },
      { type: 'select', stone: 1 },
    ]);
    expect(r.state.selected).toBe(1);
    expect(r.state.previous).toBeNull();
  });

  test('a free face-up stone with no match: the flipped stone turns back and nothing is remembered as previous', () => {
    const s = taps(start(makeDeal([0, 1, 2], [0])), 0);
    const r = tapStone(s.state, 1);
    expect(r.events).toEqual([
      { type: 'turnBack', stone: 0 },
      { type: 'select', stone: 1 },
    ]);
    expect(r.state.flipped).toBeNull();
    expect(r.state.selected).toBe(1);
    expect(r.state.previous).toBeNull();
  });

  test('a free upside-down stone that matches the selected face-up stone: it flips and both are removed', () => {
    const s = taps(start(makeDeal([0, 0], [1])), 0);
    const r = tapStone(s.state, 1);
    expect(r.events).toEqual([
      { type: 'flip', stone: 1 },
      { type: 'pair', stones: [1, 0] },
    ]);
    expect(r.state.gone).toEqual([true, true]);
    expect(r.state.selected).toBeNull();
    expect(r.state.status).toBe('won');
  });

  test('a seen upside-down stone that matches the selected face-up stone pairs too', () => {
    // Stone 0 is flipped and turns back, so it is seen. Then stone 1 is selected.
    const s = taps(start(makeDeal([0, 0], [0])), 0);
    const turned = tapOutside(s.state);
    expect(turned.state.seen).toEqual([true, false]);
    const selected = taps(turned.state, 1);
    expect(selected.state.selected).toBe(1);
    const r = tapStone(selected.state, 0);
    expect(r.events).toEqual([
      { type: 'flip', stone: 0 },
      { type: 'pair', stones: [0, 1] },
    ]);
  });

  test('a seen upside-down stone that matches the flipped stone: it flips and both are removed', () => {
    // Stone 0 is seen. Stone 1 is flipped, unseen, and matches it.
    const s = taps(start(makeDeal([5, 5], [0, 1])), 0);
    const turned = tapOutside(s.state);
    const flipped = tapStone(turned.state, 1);
    expect(flipped.state.flipped).toBe(1);
    const r = tapStone(flipped.state, 0);
    expect(r.events).toEqual([
      { type: 'flip', stone: 0 },
      { type: 'pair', stones: [0, 1] },
    ]);
    expect(r.state.flipped).toBeNull();
    expect(r.state.status).toBe('won');
  });

  test('an unseen upside-down stone that matches the flipped stone does not pair: the old one turns back and it is flipped', () => {
    const s = taps(start(makeDeal([0, 0], [0, 1])), 0);
    const r = tapStone(s.state, 1);
    expect(r.events).toEqual([
      { type: 'turnBack', stone: 0 },
      { type: 'flip', stone: 1 },
    ]);
    expect(r.state.gone).toEqual([false, false]);
    expect(r.state.flipped).toBe(1);
    expect(r.state.previous).toBe(0);
    expect(r.state.status).toBe('playing');
  });

  test('the flipped stone again, after that: it pairs with the stone that turned back', () => {
    const s = taps(start(makeDeal([0, 0], [0, 1])), 0, 1);
    const r = tapStone(s.state, 1);
    expect(r.events).toEqual([
      { type: 'flip', stone: 0 },
      { type: 'pair', stones: [1, 0] },
    ]);
    expect(r.state.flipped).toBeNull();
    expect(r.state.previous).toBeNull();
    expect(r.state.status).toBe('won');
  });

  test('any other free upside-down stone flips and becomes the flipped stone; the selected stone is deselected', () => {
    const s = taps(start(makeDeal([0, 1, 2], [2])), 0);
    const r = tapStone(s.state, 2);
    expect(r.events).toEqual([
      { type: 'deselect', stone: 0 },
      { type: 'flip', stone: 2 },
    ]);
    expect(r.state.selected).toBeNull();
    expect(r.state.flipped).toBe(2);
    expect(r.state.previous).toBeNull();
  });

  test('any other free upside-down stone: the previous flipped stone turns back and is remembered', () => {
    const s = taps(start(makeDeal([0, 1], [0, 1])), 0);
    const r = tapStone(s.state, 1);
    expect(r.events).toEqual([
      { type: 'turnBack', stone: 0 },
      { type: 'flip', stone: 1 },
    ]);
    expect(r.state.flipped).toBe(1);
    expect(r.state.previous).toBe(0);
  });

  test('the flipped stone again with a partner that turned back: the partner flips and both are removed', () => {
    const s = taps(start(makeDeal([0, 0], [0, 1])), 0, 1);
    const r = tapStone(s.state, 1);
    expect(r.events).toEqual([
      { type: 'flip', stone: 0 },
      { type: 'pair', stones: [1, 0] },
    ]);
  });

  test('the flipped stone again otherwise: it turns back', () => {
    const s = taps(start(makeDeal([0, 1], [0])), 0);
    const r = tapStone(s.state, 0);
    expect(r.events).toEqual([{ type: 'turnBack', stone: 0 }]);
    expect(r.state.flipped).toBeNull();
    expect(r.state.previous).toBeNull();
    expect(r.state.gone).toEqual([false, false]);
  });

  test('the flipped stone again, when the stone that turned back does not match it: it turns back', () => {
    const s = taps(start(makeDeal([0, 1, 2], [0, 1, 2])), 0, 1);
    expect(s.state.previous).toBe(0);
    const r = tapStone(s.state, 1);
    expect(r.events).toEqual([{ type: 'turnBack', stone: 1 }]);
    expect(r.state.flipped).toBeNull();
    expect(r.state.previous).toBeNull();
  });

  test('the selected face-up stone again: it is deselected', () => {
    const s = taps(start(makeDeal([0, 1])), 0);
    const r = tapStone(s.state, 0);
    expect(r.events).toEqual([{ type: 'deselect', stone: 0 }]);
    expect(r.state.selected).toBeNull();
    expect(r.state.previous).toBeNull();
  });

  test('outside the stones: the selected stone is deselected', () => {
    const s = taps(start(makeDeal([0, 1])), 0);
    const r = tapOutside(s.state);
    expect(r.events).toEqual([{ type: 'deselect', stone: 0 }]);
    expect(r.state.selected).toBeNull();
  });

  test('outside the stones: the flipped stone turns back', () => {
    const s = taps(start(makeDeal([0], [0])), 0);
    const r = tapOutside(s.state);
    expect(r.events).toEqual([{ type: 'turnBack', stone: 0 }]);
    expect(r.state.flipped).toBeNull();
    expect(r.state.previous).toBeNull();
  });

  test('outside the stones with nothing selected or flipped does nothing', () => {
    const state = start(makeDeal([0, 1]));
    expect(tapOutside(state)).toEqual({ state, events: [] });
  });

  test('a blocked stone: nothing happens and the selection stays', () => {
    // Stone 1 lies on top of stone 0 and blocks it.
    const positions: Position[] = [
      [0, 0, 0],
      [1, 0, 0],
      [0, 4, 0],
    ];
    const s = taps(start(makeDeal([5, 6, 7], [], positions)), 2);
    expect(canTap(s.state, 0)).toBe(false);
    const r = tapStone(s.state, 0);
    expect(r.state).toBe(s.state);
    expect(r.events).toEqual([]);
    expect(r.state.selected).toBe(2);
  });
});

describe('win, loss and hidden pairs', () => {
  test('win when the board is empty', () => {
    const r = taps(start(makeDeal([3, 3, 4, 4])), 0, 1);
    expect(r.state.status).toBe('playing');
    const done = taps(r.state, 2, 3);
    expect(done.state.status).toBe('won');
  });

  test('loss when stones remain and no two free stones match', () => {
    // After the first pair the two stones left have different faces.
    const r = taps(start(makeDeal([0, 0, 1, 2])), 0, 1);
    expect(r.state.gone).toEqual([true, true, false, false]);
    expect(r.state.status).toBe('lost');
    expect(canTap(r.state, 2)).toBe(false);
    expect(tapStone(r.state, 2)).toEqual({ state: r.state, events: [] });
  });

  test('a hidden free pair keeps the game going: two upside-down stones that match each other', () => {
    const r = taps(start(makeDeal([0, 0, 1, 1], [2, 3])), 0, 1);
    expect(r.state.gone).toEqual([true, true, false, false]);
    expect(hasFreePair(r.state)).toBe(true);
    expect(r.state.status).toBe('playing');
  });

  test('no loss by holder: Classic has no holder, and a free pair on the board keeps the game going', () => {
    let state = start(makeDeal([0, 1, 2, 3, 4, 4]));
    for (const stone of [0, 1, 2, 3]) {
      state = tapStone(state, stone).state;
      expect(state.status).toBe('playing');
    }
    expect(state.holder).toEqual([]);
  });

  test('a lost game falls apart: every stone left on the board falls once it is free', () => {
    const deal = makeDeal([0, 0, 1, 2]);
    const r = taps(start(deal), 0, 1);
    expect(r.state.status).toBe('lost');
    const order = fallOrder(r.state);
    expect([...order].sort((a, b) => a - b)).toEqual([2, 3]);
  });
});

describe('matching of flowers and seasons in Classic', () => {
  test('any flower matches any flower', () => {
    const r = taps(start(makeDeal([34, 36])), 0, 1);
    expect(r.events).toEqual([{ type: 'pair', stones: [1, 0] }]);
    expect(r.state.status).toBe('won');
  });

  test('any season matches any season, also an upside-down one against a selected stone', () => {
    const r = taps(start(makeDeal([38, 39], [1])), 0, 1);
    expect(r.events).toEqual([
      { type: 'flip', stone: 1 },
      { type: 'pair', stones: [1, 0] },
    ]);
  });

  test('a flower does not match a season, and a season does not match a plain face', () => {
    const r = taps(start(makeDeal([34, 38, 0])), 0, 1);
    expect(r.events).toEqual([
      { type: 'deselect', stone: 0 },
      { type: 'select', stone: 1 },
    ]);
    expect(taps(start(makeDeal([38, 0])), 0, 1).events).toEqual([
      { type: 'deselect', stone: 0 },
      { type: 'select', stone: 1 },
    ]);
  });
});

describe('state', () => {
  test('a new game has nothing selected', () => {
    expect(start(makeDeal([0, 0])).selected).toBeNull();
  });

  test('selectedStone is the selected stone, or else the flipped stone, and null in Shelf mode', () => {
    expect(selectedStone(taps(start(makeDeal([0, 1])), 0).state)).toBe(0);
    expect(selectedStone(taps(start(makeDeal([0, 1], [0])), 0).state)).toBe(0);
    expect(selectedStone(start(makeDeal([0, 1])))).toBeNull();
    const shelf = { ...makeDeal([0, 1]), mode: 'shelf' as const };
    expect(selectedStone(newGame(shelf))).toBeNull();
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
