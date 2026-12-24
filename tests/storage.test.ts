import { describe, expect, test } from 'vitest';
import {
  finishGame,
  GAME_KEY,
  loadGame,
  loadStats,
  loadUpsideDown,
  saveGame,
  saveUpsideDown,
  STATS_KEY,
  UPSIDE_DOWN_KEY,
  type KeyValue,
} from '../src/app/storage';
import type { GameState } from '../src/game/types';

/** A Map-backed stand-in for localStorage. */
class MemoryStore implements KeyValue {
  readonly items = new Map<string, string>();
  getItem(key: string) {
    return this.items.get(key) ?? null;
  }
  setItem(key: string, value: string) {
    this.items.set(key, value);
  }
  removeItem(key: string) {
    this.items.delete(key);
  }
}

const game: GameState = {
  deal: {
    level: 'easy',
    positions: [
      [0, 0, 0],
      [0, 2, 0],
    ],
    faces: [3, 3],
    upsideDown: [false, true],
    solution: [0, 1],
  },
  gone: [false, false],
  holder: [0],
  flipped: 1,
  seen: [false, true],
  previous: null,
  status: 'playing',
};

describe('running game', () => {
  test('round trip gives back the same game', () => {
    const store = new MemoryStore();
    saveGame(store, game);
    expect(loadGame(store)).toEqual(game);
  });

  test('a game saved before seen and previous existed loads as it was left', () => {
    const store = new MemoryStore();
    const old = { deal: game.deal, gone: game.gone, holder: game.holder, flipped: game.flipped, status: game.status };
    store.setItem(GAME_KEY, JSON.stringify(old));
    expect(loadGame(store)).toEqual(game);
    store.setItem(GAME_KEY, JSON.stringify({ ...old, flipped: null }));
    expect(loadGame(store)).toEqual({ ...game, flipped: null, seen: [false, false], previous: null });
  });

  test('nothing saved means no game', () => {
    expect(loadGame(new MemoryStore())).toBeNull();
  });

  test('broken JSON counts as no game', () => {
    const store = new MemoryStore();
    store.setItem(GAME_KEY, '{"deal": ');
    expect(loadGame(store)).toBeNull();
  });

  test('data of the wrong shape counts as no game', () => {
    const store = new MemoryStore();
    store.setItem(GAME_KEY, JSON.stringify({ ...game, gone: [false] }));
    expect(loadGame(store)).toBeNull();
    store.setItem(GAME_KEY, JSON.stringify([1, 2, 3]));
    expect(loadGame(store)).toBeNull();
  });

  test('storage that throws neither breaks saving nor loading', () => {
    const broken: KeyValue = {
      getItem: () => {
        throw new Error('blocked');
      },
      setItem: () => {
        throw new Error('full');
      },
      removeItem: () => {
        throw new Error('blocked');
      },
    };
    expect(() => saveGame(broken, game)).not.toThrow();
    expect(loadGame(broken)).toBeNull();
    expect(() => finishGame(broken, 'easy', true)).not.toThrow();
    expect(loadStats(broken).easy).toEqual({ played: 0, won: 0 });
  });
});

describe('statistics', () => {
  test('nothing saved means zero for every level', () => {
    expect(loadStats(new MemoryStore())).toEqual({
      easy: { played: 0, won: 0 },
      medium: { played: 0, won: 0 },
      hard: { played: 0, won: 0 },
      extreme: { played: 0, won: 0 },
    });
  });

  test('finished games are counted per level, won and lost', () => {
    const store = new MemoryStore();
    finishGame(store, 'easy', true);
    finishGame(store, 'easy', false);
    finishGame(store, 'easy', false);
    finishGame(store, 'hard', true);
    expect(loadStats(store)).toEqual({
      easy: { played: 3, won: 1 },
      medium: { played: 0, won: 0 },
      hard: { played: 1, won: 1 },
      extreme: { played: 0, won: 0 },
    });
  });

  test('finishing a game removes the running game and counts it', () => {
    const store = new MemoryStore();
    saveGame(store, game);
    finishGame(store, 'easy', true);
    expect(store.getItem(GAME_KEY)).toBeNull();
    expect(loadStats(store).easy).toEqual({ played: 1, won: 1 });
  });

  test('broken stats count as zero, and the valid levels are kept', () => {
    const store = new MemoryStore();
    store.setItem(STATS_KEY, JSON.stringify({ easy: { played: 'x', won: 1 }, medium: { played: 2, won: 1 } }));
    expect(loadStats(store)).toEqual({
      easy: { played: 0, won: 0 },
      medium: { played: 2, won: 1 },
      hard: { played: 0, won: 0 },
      extreme: { played: 0, won: 0 },
    });
    store.setItem(STATS_KEY, '{nope');
    expect(loadStats(store).medium).toEqual({ played: 0, won: 0 });
  });
});

describe('upside-down preference', () => {
  test('on when nothing is saved', () => {
    expect(loadUpsideDown(new MemoryStore())).toBe(true);
  });

  test('a saved choice is remembered', () => {
    const store = new MemoryStore();
    saveUpsideDown(store, false);
    expect(loadUpsideDown(store)).toBe(false);
    saveUpsideDown(store, true);
    expect(loadUpsideDown(store)).toBe(true);
  });

  test('invalid data counts as on, and storage that throws does too', () => {
    const store = new MemoryStore();
    store.setItem(UPSIDE_DOWN_KEY, '"no"');
    expect(loadUpsideDown(store)).toBe(true);
    store.setItem(UPSIDE_DOWN_KEY, '{nope');
    expect(loadUpsideDown(store)).toBe(true);
    const broken: KeyValue = {
      getItem: () => {
        throw new Error('blocked');
      },
      setItem: () => {
        throw new Error('full');
      },
      removeItem: () => {
        throw new Error('blocked');
      },
    };
    expect(loadUpsideDown(broken)).toBe(true);
    expect(() => saveUpsideDown(broken, false)).not.toThrow();
  });
});
