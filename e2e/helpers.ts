import { expect, test as base, type Locator, type Page } from '@playwright/test';
import type { Count, Stats } from '../src/app/storage';
import type { Pose } from '../src/view/stage';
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
 * Opens the app. A game, statistics and settings are saved first, from an image of the same site, so the app loads only once.
 * `settings` are raw values: a fresh browser is a new player (Classic, Traditional).
 */
export async function open(page: Page, game?: GameState, stats?: object, settings: Readonly<Record<string, string>> = {}) {
  const entries = { ...settings };
  if (game) entries[GAME_KEY] = JSON.stringify(game);
  if (stats) entries[STATS_KEY] = JSON.stringify(stats);
  if (Object.keys(entries).length > 0) {
    await page.goto('./icon.svg');
    await page.evaluate((entries) => {
      for (const [key, value] of Object.entries(entries)) localStorage.setItem(key, value);
    }, entries);
  }
  await page.goto('./');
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

/** The visible edge of a stone this wide: 0.09 of it, in whole pixels. */
export const stoneEdge = (width: number) => Math.round(0.09 * width);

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

/** How long a stone glides from where it is to a holder slot: 120 ms times the square root of the way in stone widths. The slot marks the stone's base, 0.09 widths right of and below its face. A stone that makes a pair ends one layer higher: 0.09 widths further up and left, each in whole pixels. */
export const glideMs = (page: Page, s: number, slot: number, paired = false) =>
  page.evaluate(
    ([s, slot, paired]) => {
      const from = document.querySelector(`.table-host .stone[data-stone="${s}"][data-place]`)!.getBoundingClientRect();
      const to = document.querySelector(`[data-slot="${slot}"]`)!.getBoundingClientRect();
      const edge = (paired ? 2 : 1) * Math.round(0.09 * from.width);
      return 120 * Math.sqrt(Math.hypot(to.x - edge - from.x, to.y - edge - from.y) / from.width);
    },
    [s, slot, paired] as const,
  );

/** Stops the clock of the page: time then only passes with `page.clock.runFor`, frame by frame. Needs `page.clock.install()` before the app opens. */
export async function stopClock(page: Page) {
  await page.clock.pauseAt((await page.evaluate(() => Date.now())) + 1000);
}

/** Waits until nothing moves on the table, so also until every stone of a new game has landed. The table ignores input until then. */
export async function waitLanded(page: Page) {
  await page.waitForFunction(() => document.querySelector('.table-host .stone') && !document.querySelector('.table[data-moving]'));
}

/** The movement of a stone, as the table tells it to tests. Times are in ms from the first frame of the movement. */
export interface Course {
  readonly length: number;
  now(): number;
  at(ms: number): Pose;
}
export type TableElement = HTMLElement & { motionOf(stone: number): Course };

/** Acts, and keeps the movements that the next pointer release starts on these stones. They can then be read at any time of theirs, however slow the browser is. */
export async function movements(page: Page, stones: number[], act: () => Promise<unknown>) {
  await page.evaluate((stones) => {
    const w = window as unknown as { courses: Course[] };
    const table = document.querySelector<TableElement>('.table')!;
    // The table handles the release first, further down the tree.
    addEventListener('pointerup', () => (w.courses = stones.map((s) => table.motionOf(s))), { once: true });
  }, stones);
  await act();
  const lengths = await page.evaluate(() => (window as unknown as { courses: Course[] }).courses.map((c) => c.length));
  return {
    lengths,
    /** The poses of all these stones at each time: [time][stone]. */
    at: (times: number[]) =>
      page.evaluate((times) => times.map((ms) => (window as unknown as { courses: Course[] }).courses.map((c) => c.at(ms))), times),
  };
}

/** The pixels of a screenshot, as RGBA. */
export async function imageData(page: Page, shot: Buffer): Promise<{ width: number; height: number; data: Uint8Array }> {
  const { width, height, data } = await page.evaluate(async (shot) => {
    const img = new Image();
    img.src = `data:image/png;base64,${shot}`;
    await img.decode();
    const c = new OffscreenCanvas(img.width, img.height).getContext('2d')!;
    c.drawImage(img, 0, 0);
    const bytes = c.getImageData(0, 0, img.width, img.height).data;
    let data = '';
    for (let i = 0; i < bytes.length; i += 8192) data += String.fromCharCode(...bytes.subarray(i, i + 8192));
    return { width: img.width, height: img.height, data: btoa(data) };
  }, shot.toString('base64'));
  return { width, height, data: new Uint8Array(Buffer.from(data, 'base64')) };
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

/** Shape of every live stone: place, side and transform. Compare two of these to see if a board is the same. Waits until nothing moves. */
export async function snapshot(page: Page) {
  await waitLanded(page);
  return page.$$eval('.table-host .stone[data-place]', (els) =>
    els
      .map((el) => ({
        stone: Number((el as HTMLElement).dataset.stone),
        place: el.getAttribute('data-place'),
        side: el.getAttribute('data-side'),
        transform: (el as HTMLElement).style.transform,
      }))
      .sort((a, b) => a.stone - b.stone),
  );
}
