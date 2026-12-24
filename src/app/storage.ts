import type { Deal, GameState, Level } from '../game/types';

export const GAME_KEY = 'mahjong.game';
export const STATS_KEY = 'mahjong.stats';
export const UPSIDE_DOWN_KEY = 'mahjong.upsideDown';

export interface KeyValue {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export interface Count {
  played: number;
  won: number;
}

export type Stats = Record<Level, Count>;

const LEVELS: readonly Level[] = ['easy', 'medium', 'hard', 'extreme'];

/** localStorage, or a memory stand-in when the browser blocks it. The game then lasts only until reload. */
export function deviceStore(): KeyValue {
  try {
    return localStorage;
  } catch {
    const memory = new Map<string, string>();
    return {
      getItem: (key) => memory.get(key) ?? null,
      setItem: (key, value) => void memory.set(key, value),
      removeItem: (key) => void memory.delete(key),
    };
  }
}

/** Storage can be blocked or full. Failures are ignored: the game goes on in memory. */
function readJson(kv: KeyValue, key: string): unknown {
  try {
    const raw = kv.getItem(key);
    return raw === null ? undefined : JSON.parse(raw);
  } catch {
    return undefined;
  }
}

function writeJson(kv: KeyValue, key: string, value: unknown): void {
  try {
    kv.setItem(key, JSON.stringify(value));
  } catch {
    // Full or blocked: the running game is still shown and played.
  }
}

function isDeal(v: unknown): v is Deal {
  const d = v as Partial<Deal> | null;
  return (
    typeof d === 'object' &&
    d !== null &&
    LEVELS.includes(d.level as Level) &&
    Array.isArray(d.positions) &&
    Array.isArray(d.faces) &&
    Array.isArray(d.upsideDown) &&
    Array.isArray(d.solution)
  );
}

function isGameState(v: unknown): v is GameState {
  const s = v as Partial<GameState> | null;
  return (
    typeof s === 'object' &&
    s !== null &&
    isDeal(s.deal) &&
    Array.isArray(s.gone) &&
    s.gone.length === s.deal.positions.length &&
    Array.isArray(s.holder) &&
    Array.isArray(s.seen) &&
    s.seen.length === s.deal.positions.length &&
    (s.previous === null || Number.isInteger(s.previous)) &&
    (s.status === 'playing' || s.status === 'won' || s.status === 'lost')
  );
}

/** Games saved before `seen` and `previous` existed: only the flipped stone counts as seen. */
function withSeen(v: unknown): unknown {
  const s = v as Partial<GameState> | null;
  if (typeof s !== 'object' || s === null || s.seen !== undefined || !isDeal(s.deal)) return v;
  return { ...s, seen: s.deal.positions.map((_, i) => i === s.flipped), previous: null };
}

/** The running game, or null when none is saved or the saved data is unreadable. */
export function loadGame(kv: KeyValue): GameState | null {
  const game = withSeen(readJson(kv, GAME_KEY));
  return isGameState(game) ? game : null;
}

export function saveGame(kv: KeyValue, game: GameState): void {
  writeJson(kv, GAME_KEY, game);
}

export function loadStats(kv: KeyValue): Stats {
  const raw = readJson(kv, STATS_KEY);
  const data = (typeof raw === 'object' && raw !== null ? raw : {}) as Partial<Record<Level, Partial<Count>>>;
  const stats = {} as Stats;
  for (const level of LEVELS) {
    const c = data[level];
    const valid = typeof c === 'object' && c !== null && Number.isInteger(c.played) && Number.isInteger(c.won);
    stats[level] = valid ? { played: c.played!, won: c.won! } : { played: 0, won: 0 };
  }
  return stats;
}

/** Counts a finished game, then removes the running game. Stats are written first, so a game is never lost uncounted. */
export function finishGame(kv: KeyValue, level: Level, won: boolean): void {
  const stats = loadStats(kv);
  stats[level].played += 1;
  if (won) stats[level].won += 1;
  writeJson(kv, STATS_KEY, stats);
  try {
    kv.removeItem(GAME_KEY);
  } catch {
    // Blocked: the finished game is shown again after a reload, and it is not counted again.
  }
}

/** Whether new games have upside-down stones. On unless saved off. */
export function loadUpsideDown(kv: KeyValue): boolean {
  const on = readJson(kv, UPSIDE_DOWN_KEY);
  return typeof on === 'boolean' ? on : true;
}

export function saveUpsideDown(kv: KeyValue, on: boolean): void {
  writeJson(kv, UPSIDE_DOWN_KEY, on);
}
