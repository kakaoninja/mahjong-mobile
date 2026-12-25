import { expect, test as base, type Locator, type Page } from '@playwright/test';
import type { Count, Stats } from '../src/app/storage';
import { LEVELS, type GameState, type Level, type Mode, type StoneSet } from '../src/game/types';

export const GAME_KEY = 'mahjong.game';
export const STATS_KEY = 'mahjong.stats';
/** Shelf mode. Tests that start a game by a level button and need the holder choose it first. */
export const SHELF_SETTINGS = { 'mahjong.mode': '"shelf"' } as const;
/** The stones of the board. The start screen has stones too (its back swatches), so tests query the table only. */
export const TABLE_STONES = '.table-host .stone';
/** A tap this soon after the last one that was passed on is ignored by the table. */
export const TAP_GAP_MS = 150;

/** Init script: remembers the timeStamp of the last pointer release. Add it to a context or a page. */
export function recordPointerUp() {
  const w = window as unknown as { lastPointerUp: number };
  w.lastPointerUp = -Infinity;
  addEventListener('pointerup', (e) => (w.lastPointerUp = e.timeStamp), true);
}

/** Every test fails on a console error or an uncaught page error. */
export const test = base.extend({
  page: async ({ page }, use) => {
    const errors: string[] = [];
    // Remembers when the last pointer release happened, so that taps can wait out the tap gap.
    await page.addInitScript(recordPointerUp);
    page.on('console', (m) => {
      if (m.type() === 'error') errors.push(m.text());
    });
    page.on('pageerror', (e) => errors.push(e.message));
    await use(page);
    expect(errors, 'console and page errors').toEqual([]);
  },
});

export { expect };

export const isPhone = () => test.info().project.name === 'phone';

export interface Seed {
  faces: number[];
  /** Indices of upside-down stones. */
  upsideDown?: number[];
  /** Indices of stones in the holder, oldest first. */
  holder?: number[];
  flipped?: number | null;
  level?: Level;
  /** Stones far apart (all free) instead of a touching row. */
  spread?: boolean;
  /** Indices of upside-down stones that were flipped before (seen). The flipped stone always counts as seen. */
  seen?: number[];
  /** Default 'shelf'. */
  mode?: Mode;
  /** Default 'traditional'. */
  stoneSet?: StoneSet;
  /** Classic: the face-up stone that is selected, or null. */
  selected?: number | null;
}

/** A hand-made running game: board stones in one row, holder stones parked out of the way. */
export function seedGame(seed: Seed): GameState {
  const holder = seed.holder ?? [];
  let k = 0;
  const step = seed.spread ? 4 : 2;
  const positions = seed.faces.map((_, i) => (holder.includes(i) ? [0, 0, 2] : [0, step * k++, 0])) as [number, number, number][];
  const upsideDown = seed.faces.map((_, i) => (seed.upsideDown ?? []).includes(i));
  const flipped = seed.flipped ?? null;
  return {
    deal: {
      level: seed.level ?? 'easy',
      mode: seed.mode ?? 'shelf',
      stoneSet: seed.stoneSet ?? 'traditional',
      positions,
      faces: seed.faces,
      upsideDown,
      solution: [],
    },
    gone: seed.faces.map((_, i) => holder.includes(i)),
    holder,
    flipped,
    selected: seed.selected ?? null,
    seen: seed.faces.map((_, i) => (seed.seen ?? []).includes(i) || i === flipped),
    previous: null,
    status: 'playing',
  };
}

/**
 * Opens the app. With a game, it is saved first and the app reloads, so it starts from that game.
 * `settings` are saved before the app starts, as raw values: a fresh browser is a new player (Classic, Traditional).
 */
export async function open(page: Page, game?: GameState, stats?: object, settings: Readonly<Record<string, string>> = {}) {
  await page.goto('./');
  if (game || stats || Object.keys(settings).length > 0) {
    await page.evaluate(
      ([gameKey, gameJson, statsKey, statsJson, settings]) => {
        if (gameJson) localStorage.setItem(gameKey, gameJson);
        if (statsJson) localStorage.setItem(statsKey, statsJson);
        for (const [key, value] of Object.entries(settings)) localStorage.setItem(key, value);
      },
      [GAME_KEY, game ? JSON.stringify(game) : '', STATS_KEY, stats ? JSON.stringify(stats) : '', settings] as const,
    );
    await page.reload();
  }
}

/** Opens the app as an existing player: Shelf mode. */
export const openShelf = (page: Page, game?: GameState, stats?: object) => open(page, game, stats, SHELF_SETTINGS);

/** Stored statistics with every level of one mode counted; levels not given are zero. The Classic block is always zero here. */
export function statsWith(shelf: Partial<Record<Level, Count>> = {}) {
  const zero = () => Object.fromEntries(LEVELS.map((level) => [level, { played: 0, won: 0 }])) as Record<Level, Count>;
  return { ...zero(), ...shelf, classic: zero() } as Stats['shelf'] & { classic: Record<Level, Count> };
}

export const readGame = (page: Page) =>
  page.evaluate((key) => localStorage.getItem(key), GAME_KEY).then((raw) => (raw ? (JSON.parse(raw) as GameState) : null));

export const readStats = (page: Page) =>
  page.evaluate((key) => localStorage.getItem(key), STATS_KEY).then((raw) => (raw ? JSON.parse(raw) : null));

/** A live stone: on the board or in the holder, not fading out. */
export const stone = (page: Page, s: number) => page.locator(`.stone[data-stone="${s}"][data-place]`);
export const liveStones = (page: Page) => page.locator('.table-host .stone[data-place]');
export const holderStones = (page: Page) => page.locator('.table-host .stone[data-place="holder"]');

/** Waits until the last tap is more than TAP_GAP_MS old, so that the next tap may move a stone to the holder. */
export async function waitTapGap(page: Page) {
  await page.waitForFunction(
    (gap) => performance.now() - ((window as unknown as { lastPointerUp?: number }).lastPointerUp ?? -Infinity) > gap,
    TAP_GAP_MS + 10,
  );
}

/** How long a stone glides from where it is to a holder slot: 120 ms times the square root of the way in stone widths. The slot marks the stone's base, 0.09 widths right of and below its face. A stone that makes a pair ends one layer higher: 0.09 widths further up and left. */
export const glideMs = (page: Page, s: number, slot: number, paired = false) =>
  page.evaluate(
    ([s, slot, paired]) => {
      const from = document.querySelector(`.table-host .stone[data-stone="${s}"][data-place]`)!.getBoundingClientRect();
      const to = document.querySelector(`[data-slot="${slot}"]`)!.getBoundingClientRect();
      const edge = (paired ? 0.18 : 0.09) * from.width;
      return 120 * Math.sqrt(Math.hypot(to.x - edge - from.x, to.y - edge - from.y) / from.width);
    },
    [s, slot, paired] as const,
  );

/** Waits until every stone of a new game has landed. The table ignores input until then. */
export async function waitLanded(page: Page) {
  await page.waitForFunction(() => {
    const stones = [...document.querySelectorAll('.table-host .stone')];
    return stones.length > 0 && stones.every((el) => el.getAnimations().length === 0);
  });
}

/** Taps an element the way the project's input works: touch on phone, mouse on desktop. */
export async function tap(locator: Locator) {
  await waitTapGap(locator.page());
  if (isPhone()) await locator.tap();
  else await locator.click();
}

/** Taps a point on the screen, with the input the project uses. */
export async function tapAt(page: Page, x: number, y: number) {
  await waitTapGap(page);
  if (isPhone()) await page.touchscreen.tap(x, y);
  else await page.mouse.click(x, y);
}

/** A point on the table where no stone is. */
export async function emptyPoint(page: Page): Promise<{ x: number; y: number }> {
  const p = await page.evaluate(() => {
    const root = document.querySelector('.table');
    for (let y = 0; y < innerHeight; y += 4) {
      for (let x = 0; x < innerWidth; x += 4) {
        if (document.elementFromPoint(x, y) === root) return { x, y };
      }
    }
    return null;
  });
  if (!p) throw new Error('no empty point on the table');
  return p;
}

export async function centre(locator: Locator): Promise<{ x: number; y: number }> {
  const box = await locator.boundingBox();
  if (!box) throw new Error('element has no box');
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

/** A press that stays down while the test looks at the screen, then moves and is released. */
export async function pointerDown(page: Page, at: { x: number; y: number }) {
  if (isPhone()) {
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: at.x, y: at.y }] });
    return {
      move: (to: { x: number; y: number }) =>
        cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: to.x, y: to.y }] }),
      up: () => cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }),
    };
  }
  await page.mouse.move(at.x, at.y);
  await page.mouse.down();
  return {
    move: (to: { x: number; y: number }) => page.mouse.move(to.x, to.y),
    up: () => page.mouse.up(),
  };
}

/** Drags from a point by dx, dy in a few steps. */
export async function drag(page: Page, from: { x: number; y: number }, dx: number, dy: number) {
  const press = await pointerDown(page, from);
  for (let i = 1; i <= 10; i++) {
    await press.move({ x: from.x + (dx * i) / 10, y: from.y + (dy * i) / 10 });
  }
  await press.up();
}

/** Shape of every live stone: place, side, transform and face. Compare two of these to see if a board is the same. */
export const snapshot = (page: Page) =>
  page.$$eval('.table-host .stone[data-place]', (els) =>
    els
      .map((el) => ({
        stone: Number((el as HTMLElement).dataset.stone),
        place: el.getAttribute('data-place'),
        side: el.getAttribute('data-side'),
        transform: (el as HTMLElement).style.transform,
        face: el.querySelector('img')?.getAttribute('src') ?? null,
      }))
      .sort((a, b) => a.stone - b.stone),
  );
