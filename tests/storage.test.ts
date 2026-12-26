import { describe, expect, test } from 'vitest';
import {
  BACK_KEY,
  finishGame,
  GAME_KEY,
  HIGHLIGHT_KEY,
  loadGame,
  loadSettings,
  loadStats,
  MODE_KEY,
  PADDING_KEY,
  saveGame,
  saveSetting,
  STATS_KEY,
  STONE_SET_KEY,
  UPSIDE_DOWN_KEY,
  type KeyValue,
} from '../src/app/storage';
import type { Deal, GameState } from '../src/game/types';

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

/** Storage that is blocked: every call throws. */
const blocked: KeyValue = {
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

const game: GameState = {
  deal: {
    level: 'easy',
    mode: 'shelf',
    stoneSet: 'riichi',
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
  selected: null,
  seen: [false, true],
  previous: null,
  status: 'playing',
};

const zero = { easy: { played: 0, won: 0 }, medium: { played: 0, won: 0 }, hard: { played: 0, won: 0 }, extreme: { played: 0, won: 0 }, large: { played: 0, won: 0 }, huge: { played: 0, won: 0 } };

describe('running game', () => {
  test('round trip gives back the same game', () => {
    const store = new MemoryStore();
    saveGame(store, game);
    expect(loadGame(store)).toEqual(game);
  });

  test('a Classic game with a selected stone round trips', () => {
    const store = new MemoryStore();
    const classic: GameState = {
      ...game,
      deal: { ...game.deal, mode: 'classic', stoneSet: 'traditional', faces: [34, 36] },
      holder: [],
      flipped: null,
      selected: 0,
      seen: [false, false],
    };
    saveGame(store, classic);
    expect(loadGame(store)).toEqual(classic);
  });

  test('a game saved before seen and previous existed loads as it was left', () => {
    const store = new MemoryStore();
    const old = { deal: game.deal, gone: game.gone, holder: game.holder, flipped: game.flipped, status: game.status };
    store.setItem(GAME_KEY, JSON.stringify(old));
    expect(loadGame(store)).toEqual(game);
    store.setItem(GAME_KEY, JSON.stringify({ ...old, flipped: null }));
    expect(loadGame(store)).toEqual({ ...game, flipped: null, seen: [false, false], previous: null });
  });

  test('an old game with 48 stones and no mode loads as Shelf with Riichi stones, exactly as it was left', () => {
    const store = new MemoryStore();
    const positions = Array.from({ length: 48 }, (_, i) => [0, (i % 8) * 2, Math.floor(i / 8) * 2] as const);
    const faces = Array.from({ length: 48 }, (_, i) => i % 34);
    const upsideDown = faces.map((_, i) => i % 3 === 0);
    const old = {
      deal: { level: 'extreme', positions, faces, upsideDown, solution: [0, 1] },
      gone: faces.map(() => false),
      holder: [2],
      flipped: 3,
      seen: faces.map((_, i) => i === 3),
      previous: null,
      status: 'playing',
    };
    store.setItem(GAME_KEY, JSON.stringify(old));
    const loaded = loadGame(store);
    expect(loaded).toEqual({
      ...old,
      deal: { ...old.deal, mode: 'shelf', stoneSet: 'riichi' },
      selected: null,
    });
    expect(loaded!.deal.positions).toHaveLength(48);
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

  test('an invalid mode, stone set or selected stone counts as no game', () => {
    const store = new MemoryStore();
    const deal: Partial<Deal> = { ...game.deal, mode: 'holder' as Deal['mode'] };
    store.setItem(GAME_KEY, JSON.stringify({ ...game, deal }));
    expect(loadGame(store)).toBeNull();
    store.setItem(GAME_KEY, JSON.stringify({ ...game, deal: { ...game.deal, stoneSet: 'mahjong' } }));
    expect(loadGame(store)).toBeNull();
    store.setItem(GAME_KEY, JSON.stringify({ ...game, selected: 'x' }));
    expect(loadGame(store)).toBeNull();
  });

  test('storage that throws neither breaks saving nor loading', () => {
    expect(() => saveGame(blocked, game)).not.toThrow();
    expect(loadGame(blocked)).toBeNull();
    expect(() => finishGame(blocked, { mode: 'shelf', level: 'easy' }, true)).not.toThrow();
    expect(loadStats(blocked).shelf.easy).toEqual({ played: 0, won: 0 });
  });
});

describe('statistics', () => {
  test('nothing saved means zero for every level, in both modes', () => {
    expect(loadStats(new MemoryStore())).toEqual({ shelf: zero, classic: zero });
  });

  test('finished games are counted per mode and level, won and lost', () => {
    const store = new MemoryStore();
    finishGame(store, { mode: 'shelf', level: 'easy' }, true);
    finishGame(store, { mode: 'shelf', level: 'easy' }, false);
    finishGame(store, { mode: 'shelf', level: 'easy' }, false);
    finishGame(store, { mode: 'shelf', level: 'hard' }, true);
    finishGame(store, { mode: 'classic', level: 'easy' }, false);
    expect(loadStats(store)).toEqual({
      shelf: {
        ...zero,
        easy: { played: 3, won: 1 },
        hard: { played: 1, won: 1 },
      },
      classic: { ...zero, easy: { played: 1, won: 0 } },
    });
  });

  test('Shelf levels stay flat at the top of the stored data, Classic is under the key "classic"', () => {
    const store = new MemoryStore();
    finishGame(store, { mode: 'shelf', level: 'medium' }, true);
    finishGame(store, { mode: 'classic', level: 'huge' }, false);
    const raw = JSON.parse(store.getItem(STATS_KEY)!);
    expect(raw.medium).toEqual({ played: 1, won: 1 });
    expect(raw.classic.huge).toEqual({ played: 1, won: 0 });
    expect(raw.classic.medium).toEqual({ played: 0, won: 0 });
  });

  test('old stats, a flat record per level, belong to Shelf mode and keep counting there', () => {
    const store = new MemoryStore();
    store.setItem(STATS_KEY, JSON.stringify({ easy: { played: 4, won: 2 }, extreme: { played: 1, won: 0 } }));
    expect(loadStats(store).shelf).toEqual({ ...zero, easy: { played: 4, won: 2 }, extreme: { played: 1, won: 0 } });
    expect(loadStats(store).classic).toEqual(zero);
    finishGame(store, { mode: 'shelf', level: 'easy' }, true);
    expect(loadStats(store).shelf.easy).toEqual({ played: 5, won: 3 });
  });

  test('finishing a game removes the running game and counts it', () => {
    const store = new MemoryStore();
    saveGame(store, game);
    finishGame(store, { mode: 'shelf', level: 'easy' }, true);
    expect(store.getItem(GAME_KEY)).toBeNull();
    expect(loadStats(store).shelf.easy).toEqual({ played: 1, won: 1 });
  });

  test('broken stats count as zero, and the valid levels are kept', () => {
    const store = new MemoryStore();
    store.setItem(STATS_KEY, JSON.stringify({ easy: { played: 'x', won: 1 }, medium: { played: 2, won: 1 } }));
    expect(loadStats(store).shelf).toEqual({ ...zero, medium: { played: 2, won: 1 } });
    store.setItem(STATS_KEY, '{nope');
    expect(loadStats(store).shelf.medium).toEqual({ played: 0, won: 0 });
  });
});

describe('settings', () => {
  test('a new player gets Classic with Traditional stones, the plain back and padding on', () => {
    const store = new MemoryStore();
    expect(loadSettings(store)).toEqual({
      mode: 'classic',
      stoneSet: 'traditional',
      upsideDown: true,
      back: 'plain',
      padding: true,
      highlight: true,
    });
  });

  test('a new player is decided and saved at once', () => {
    const store = new MemoryStore();
    loadSettings(store);
    expect(store.getItem(MODE_KEY)).toBe('"classic"');
  });

  test.each([
    ['a saved game', GAME_KEY, JSON.stringify(game)],
    ['saved stats', STATS_KEY, JSON.stringify({ easy: { played: 1, won: 0 } })],
    ['the upside-down setting', UPSIDE_DOWN_KEY, 'true'],
  ])('an existing player with %s gets Shelf with Traditional stones, saved at once', (_, key, value) => {
    const store = new MemoryStore();
    store.setItem(key, value);
    const settings = loadSettings(store);
    expect(settings.mode).toBe('shelf');
    expect(settings.stoneSet).toBe('traditional');
    expect(store.getItem(MODE_KEY)).toBe('"shelf"');
  });

  test('an existing player keeps the saved upside-down setting', () => {
    const store = new MemoryStore();
    store.setItem(UPSIDE_DOWN_KEY, 'false');
    expect(loadSettings(store).upsideDown).toBe(false);
  });

  test('a new player after the first finished game stays Classic with Traditional stones', () => {
    const store = new MemoryStore();
    loadSettings(store);
    finishGame(store, { mode: 'classic', level: 'easy' }, true);
    expect(loadSettings(store)).toMatchObject({ mode: 'classic', stoneSet: 'traditional' });
  });

  test('a saved mode is kept, and a stone set saved by an older version is ignored: nobody chose it', () => {
    const store = new MemoryStore();
    store.setItem(MODE_KEY, '"classic"');
    store.setItem('mahjong.stoneSet', '"riichi"');
    expect(loadSettings(store)).toMatchObject({ mode: 'classic', stoneSet: 'traditional' });
  });

  test('an invalid saved stone set falls back to Traditional, an invalid back to plain, an invalid padding and highlight to on', () => {
    const store = new MemoryStore();
    store.setItem(MODE_KEY, '"classic"');
    store.setItem(STONE_SET_KEY, '"mahjong"');
    store.setItem(BACK_KEY, '"gold"');
    store.setItem(PADDING_KEY, '"no"');
    store.setItem(HIGHLIGHT_KEY, '"yes"');
    expect(loadSettings(store)).toMatchObject({ mode: 'classic', stoneSet: 'traditional', back: 'plain', padding: true, highlight: true });
  });

  test('the selection highlight is on unless saved off', () => {
    const store = new MemoryStore();
    store.setItem(MODE_KEY, '"classic"');
    expect(loadSettings(store).highlight).toBe(true);
    store.setItem(HIGHLIGHT_KEY, 'false');
    expect(loadSettings(store).highlight).toBe(false);
  });

  test('a saved stone set, back and padding are used', () => {
    const store = new MemoryStore();
    store.setItem(MODE_KEY, '"shelf"');
    store.setItem(STONE_SET_KEY, '"riichi"');
    store.setItem(BACK_KEY, '"ink"');
    store.setItem(PADDING_KEY, 'false');
    store.setItem(HIGHLIGHT_KEY, 'false');
    expect(loadSettings(store)).toMatchObject({ mode: 'shelf', stoneSet: 'riichi', back: 'ink', padding: false, highlight: false });
  });

  test('every setting round trips through saveSetting', () => {
    const store = new MemoryStore();
    loadSettings(store);
    saveSetting(store, 'mode', 'shelf');
    saveSetting(store, 'stoneSet', 'riichi');
    saveSetting(store, 'upsideDown', false);
    saveSetting(store, 'back', 'riichi');
    saveSetting(store, 'padding', false);
    saveSetting(store, 'highlight', false);
    expect(loadSettings(store)).toEqual({
      mode: 'shelf',
      stoneSet: 'riichi',
      upsideDown: false,
      back: 'riichi',
      padding: false,
      highlight: false,
    });
  });

  test('a saved upside-down choice is remembered', () => {
    const store = new MemoryStore();
    saveSetting(store, 'upsideDown', false);
    expect(loadSettings(store).upsideDown).toBe(false);
    saveSetting(store, 'upsideDown', true);
    expect(loadSettings(store).upsideDown).toBe(true);
  });

  test('storage that throws gives the defaults for a new player, and neither breaks', () => {
    expect(loadSettings(blocked)).toEqual({
      mode: 'classic',
      stoneSet: 'traditional',
      upsideDown: true,
      back: 'plain',
      padding: true,
      highlight: true,
    });
    expect(() => saveSetting(blocked, 'upsideDown', false)).not.toThrow();
  });
});
