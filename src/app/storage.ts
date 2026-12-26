import { BACKS } from '../art/backs';
import type { Back } from '../art/backs';
import { LEVELS } from '../game/types';
import type { Deal, GameState, Level, Mode, StoneSet } from '../game/types';

export const GAME_KEY = 'mahjong.game';
export const STATS_KEY = 'mahjong.stats';
export const UPSIDE_DOWN_KEY = 'mahjong.upsideDown';
export const MODE_KEY = 'mahjong.mode';
/** Not 'mahjong.stoneSet': older versions saved a value there that the player never chose. */
export const STONE_SET_KEY = 'mahjong.stones';
export const BACK_KEY = 'mahjong.back';
export const PADDING_KEY = 'mahjong.padding';
export const HIGHLIGHT_KEY = 'mahjong.highlight';

export interface KeyValue {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export interface Count {
  played: number;
  won: number;
}

/** Shelf and Classic each have a count per level. */
export type Stats = Record<Mode, Record<Level, Count>>;

/** What the player chose on the start screen. Mode and stone set belong to a game; back, padding and highlight are only looks. */
export interface Settings {
  mode: Mode;
  stoneSet: StoneSet;
  upsideDown: boolean;
  back: Back;
  padding: boolean;
  highlight: boolean;
}

const MODES: readonly Mode[] = ['shelf', 'classic'];
const STONE_SETS: readonly StoneSet[] = ['riichi', 'traditional'];
const BACK_IDS: readonly Back[] = BACKS.map((b) => b.id);

const KEYS: { readonly [K in keyof Settings]: string } = {
  mode: MODE_KEY,
  stoneSet: STONE_SET_KEY,
  upsideDown: UPSIDE_DOWN_KEY,
  back: BACK_KEY,
  padding: PADDING_KEY,
  highlight: HIGHLIGHT_KEY,
};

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

function oneOf<T>(list: readonly T[], value: unknown): value is T {
  return list.includes(value as T);
}

/** Existing player: has any saved data of this game. Blocked storage counts as new. */
function isExistingPlayer(kv: KeyValue): boolean {
  try {
    return [GAME_KEY, STATS_KEY, UPSIDE_DOWN_KEY].some((key) => kv.getItem(key) !== null);
  } catch {
    return false;
  }
}

/**
 * The settings. A player without a saved mode is decided here, once: existing players get Shelf,
 * new players Classic. That choice is saved at once, so it is never made again.
 */
export function loadSettings(kv: KeyValue): Settings {
  const savedMode = readJson(kv, MODE_KEY);
  const savedStoneSet = readJson(kv, STONE_SET_KEY);
  let mode: Mode;
  if (oneOf(MODES, savedMode)) {
    mode = savedMode;
  } else {
    mode = isExistingPlayer(kv) ? 'shelf' : 'classic';
    saveSetting(kv, 'mode', mode);
  }
  const upsideDown = readJson(kv, UPSIDE_DOWN_KEY);
  const back = readJson(kv, BACK_KEY);
  const padding = readJson(kv, PADDING_KEY);
  const highlight = readJson(kv, HIGHLIGHT_KEY);
  return {
    mode,
    stoneSet: oneOf(STONE_SETS, savedStoneSet) ? savedStoneSet : 'traditional',
    upsideDown: typeof upsideDown === 'boolean' ? upsideDown : true,
    back: oneOf(BACK_IDS, back) ? back : 'plain',
    padding: typeof padding === 'boolean' ? padding : true,
    highlight: typeof highlight === 'boolean' ? highlight : true,
  };
}

export function saveSetting<K extends keyof Settings>(kv: KeyValue, key: K, value: Settings[K]): void {
  writeJson(kv, KEYS[key], value);
}

function isDeal(v: unknown): v is Deal {
  const d = v as Partial<Deal> | null;
  return (
    typeof d === 'object' &&
    d !== null &&
    LEVELS.includes(d.level as Level) &&
    oneOf(MODES, d.mode) &&
    oneOf(STONE_SETS, d.stoneSet) &&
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
    (s.selected === null || Number.isInteger(s.selected)) &&
    (s.previous === null || Number.isInteger(s.previous)) &&
    (s.status === 'playing' || s.status === 'won' || s.status === 'lost')
  );
}

/** Games saved before modes existed are Shelf games with Riichi stones. Games saved before `selected` have none selected. */
function withModeDefaults(v: unknown): unknown {
  const s = v as Partial<GameState> | null;
  if (typeof s !== 'object' || s === null || typeof s.deal !== 'object' || s.deal === null) return v;
  const deal = s.deal as Partial<Deal>;
  return {
    ...s,
    deal: {
      ...deal,
      mode: deal.mode === undefined ? 'shelf' : deal.mode,
      stoneSet: deal.stoneSet === undefined ? 'riichi' : deal.stoneSet,
    },
    selected: s.selected === undefined ? null : s.selected,
  };
}

/** Games saved before `seen` and `previous` existed: only the flipped stone counts as seen. */
function withSeen(v: unknown): unknown {
  const s = v as Partial<GameState> | null;
  if (typeof s !== 'object' || s === null || s.seen !== undefined || !isDeal(s.deal)) return v;
  return { ...s, seen: s.deal.positions.map((_, i) => i === s.flipped), previous: null };
}

/** The running game, or null when none is saved or the saved data is unreadable. */
export function loadGame(kv: KeyValue): GameState | null {
  const game = withSeen(withModeDefaults(readJson(kv, GAME_KEY)));
  return isGameState(game) ? game : null;
}

export function saveGame(kv: KeyValue, game: GameState): void {
  writeJson(kv, GAME_KEY, game);
}

/** One block of counts. Broken or missing levels count as zero. */
function readBlock(raw: unknown): Record<Level, Count> {
  const data = (typeof raw === 'object' && raw !== null ? raw : {}) as Partial<Record<Level, Partial<Count>>>;
  const block = {} as Record<Level, Count>;
  for (const level of LEVELS) {
    const c = data[level];
    const valid = typeof c === 'object' && c !== null && Number.isInteger(c.played) && Number.isInteger(c.won);
    block[level] = valid ? { played: c.played!, won: c.won! } : { played: 0, won: 0 };
  }
  return block;
}

/** Shelf levels are stored flat at the top, as before Classic existed. Classic is stored under the key "classic". */
export function loadStats(kv: KeyValue): Stats {
  const raw = readJson(kv, STATS_KEY);
  const data = (typeof raw === 'object' && raw !== null ? raw : {}) as Record<string, unknown>;
  return { shelf: readBlock(data), classic: readBlock(data.classic) };
}

/** Counts a finished game, then removes the running game. Stats are written first, so a game is never lost uncounted. */
export function finishGame(kv: KeyValue, deal: Pick<Deal, 'mode' | 'level'>, won: boolean): void {
  const stats = loadStats(kv);
  const count = stats[deal.mode][deal.level];
  count.played += 1;
  if (won) count.won += 1;
  writeJson(kv, STATS_KEY, { ...stats.shelf, classic: stats.classic });
  clearGame(kv);
}

/** Removes the running game. */
export function clearGame(kv: KeyValue): void {
  try {
    kv.removeItem(GAME_KEY);
  } catch {
    // Blocked: the game is shown again after a reload. A finished one is not counted again.
  }
}
