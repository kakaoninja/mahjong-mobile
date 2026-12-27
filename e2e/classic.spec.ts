import type { Page } from '@playwright/test';
import type { GameState, Position } from '../src/game/types';
import {
  centre,
  emptyPoint,
  expect,
  holderStones,
  isPhone,
  liveStones,
  open,
  pointerDown,
  readGame,
  readStats,
  seedGame,
  type Seed,
  snapshot,
  stone,
  tap,
  tapAt,
  test,
  waitLanded,
} from './helpers';

/** A Classic game from a hand-made board. */
const classic = (seed: Seed) => seedGame({ ...seed, mode: 'classic', faces: [...seed.faces] });
const resultPanel = (page: Page) => page.locator('.result:not([hidden])');
const newGame = (page: Page) => page.getByRole('button', { name: 'New game' });
const tryAgain = (page: Page) => page.getByRole('button', { name: 'Try again' });
const selected = async (page: Page, s: number) => expect(stone(page, s)).toHaveAttribute('data-selected', '');
const notSelected = async (page: Page, s: number) => expect(stone(page, s)).not.toHaveAttribute('data-selected');

/** The same game with other positions, for stones on different layers or stacked. */
function withPositions(game: GameState, positions: Position[]): GameState {
  return { ...game, deal: { ...game.deal, positions } };
}

test.describe('board without a holder', () => {
  test('no holder slot is shown, and no stone goes to a holder', async ({ page }) => {
    await open(page, classic({ faces: [0, 1, 2] }));
    await expect(page.locator('.table-host .slot')).toHaveCount(4);
    for (const slot of await page.locator('.table-host .slot').all()) await expect(slot).toBeHidden();
    await tap(stone(page, 0));
    await expect(holderStones(page)).toHaveCount(0);
    expect((await readGame(page))?.holder).toEqual([]);
  });
});

test.describe('selection', () => {
  test('a face-up stone is selected by a tap, and a second tap deselects it', async ({ page }) => {
    await open(page, classic({ faces: [0, 1, 2], spread: true }));
    await tap(stone(page, 0));
    await selected(page, 0);
    expect((await readGame(page))?.selected).toBe(0);
    await tap(stone(page, 0));
    await notSelected(page, 0);
    expect((await readGame(page))?.selected).toBeNull();
  });

  test('selecting another stone deselects the first', async ({ page }) => {
    await open(page, classic({ faces: [0, 1, 2], spread: true }));
    await tap(stone(page, 0));
    await tap(stone(page, 2));
    await selected(page, 2);
    await notSelected(page, 0);
    expect((await readGame(page))?.selected).toBe(2);
  });

  test('the strip shadow under a selected stone stays until the deselected stone has landed', async ({ page }) => {
    await open(page, classic({ faces: [0, 1, 0, 1], spread: true, selected: 0 }));
    const strip = page.locator('.table-host .strip');
    await expect(strip).toHaveCount(1);
    // Stops the stone as it starts to come down.
    await page.evaluate(() => addEventListener('pointerup', () => document.getAnimations().forEach((a) => a.pause()), { once: true }));
    await tap(stone(page, 0));
    await notSelected(page, 0);
    await expect(strip).toHaveCount(1);
    await page.evaluate(() => document.getAnimations().forEach((a) => a.play()));
    await expect(strip).toHaveCount(0);
  });

  test('an upside-down stone flips and is selected; tapping outside turns it back', async ({ page }) => {
    await open(page, classic({ faces: [0, 1, 2], upsideDown: [0], spread: true }));
    await tap(stone(page, 0));
    await expect(stone(page, 0)).toHaveAttribute('data-side', 'face');
    await selected(page, 0);
    expect((await readGame(page))?.flipped).toBe(0);
    const outside = await emptyPoint(page);
    await tapAt(page, outside.x, outside.y);
    await expect(stone(page, 0)).toHaveAttribute('data-side', 'back');
    await notSelected(page, 0);
    expect(await readGame(page)).toMatchObject({ flipped: null, selected: null });
  });

  test('a tap outside the stones deselects a face-up selection', async ({ page }) => {
    await open(page, classic({ faces: [0, 1, 2], spread: true }));
    await tap(stone(page, 1));
    const outside = await emptyPoint(page);
    await tapAt(page, outside.x, outside.y);
    await notSelected(page, 1);
    expect((await readGame(page))?.selected).toBeNull();
  });

  test('a tap on a blocked stone keeps the selection', async ({ page }) => {
    // A row: the middle stone is blocked on both sides.
    await open(page, classic({ faces: [0, 1, 2] }));
    await tap(stone(page, 0));
    await tap(stone(page, 1));
    await selected(page, 0);
    expect((await readGame(page))?.selected).toBe(0);
  });

  test('a peek keeps the selection and changes nothing', async ({ page }) => {
    await open(page, classic({ faces: [0, 1, 2, 3, 4], spread: true }));
    await tap(stone(page, 0));
    const before = await readGame(page);
    const shape = await snapshot(page);
    const start = await centre(stone(page, 2));
    const press = await pointerDown(page, start);
    for (let i = 1; i <= 6; i++) await press.move({ x: start.x, y: start.y - (120 * i) / 6 });
    await press.up();
    await expect.poll(() => snapshot(page)).toEqual(shape);
    expect(await readGame(page)).toEqual(before);
    await selected(page, 0);
  });
});

test.describe('pairs', () => {
  test('two face-up stones of one face pair up', async ({ page }) => {
    // A second pair is left, so the game goes on after the first.
    await open(page, classic({ faces: [5, 5, 6, 6], spread: true }));
    await tap(stone(page, 0));
    await tap(stone(page, 1));
    await expect(liveStones(page)).toHaveCount(2);
    await expect(stone(page, 2)).toBeVisible();
    expect(await readGame(page)).toMatchObject({ selected: null, flipped: null, status: 'playing' });
  });

  test('a face-up selected stone pairs with an upside-down stone of its face', async ({ page }) => {
    await open(page, classic({ faces: [5, 5, 6, 6], upsideDown: [1], spread: true }));
    await tap(stone(page, 0));
    await tap(stone(page, 1));
    await expect(liveStones(page)).toHaveCount(2);
    await expect(stone(page, 2)).toBeVisible();
    expect(await readGame(page)).toMatchObject({ selected: null, flipped: null });
  });

  test('a seen upside-down stone matching the flipped stone pairs with it', async ({ page }) => {
    await open(page, classic({ faces: [5, 5, 6, 6], upsideDown: [0, 1], flipped: 0, seen: [1], spread: true }));
    await tap(stone(page, 1));
    await expect(liveStones(page)).toHaveCount(2);
    expect(await readGame(page)).toMatchObject({ flipped: null });
  });

  test('a flipped stone tapped again pairs with the stone that turned back when it was flipped', async ({ page }) => {
    await open(page, classic({ faces: [5, 5, 6], upsideDown: [0, 1], spread: true }));
    await tap(stone(page, 0));
    await tap(stone(page, 1));
    await expect(stone(page, 0)).toHaveAttribute('data-side', 'back');
    await tap(stone(page, 1));
    await expect(liveStones(page)).toHaveCount(1);
    await expect(stone(page, 2)).toBeVisible();
  });

  test('a flipped stone tapped again turns back when its partner is not the one that turned back', async ({ page }) => {
    await open(page, classic({ faces: [5, 6, 7], upsideDown: [0], spread: true }));
    await tap(stone(page, 0));
    await expect(stone(page, 0)).toHaveAttribute('data-side', 'face');
    await tap(stone(page, 0));
    await expect(stone(page, 0)).toHaveAttribute('data-side', 'back');
    await expect(liveStones(page)).toHaveCount(3);
    expect(await readGame(page)).toMatchObject({ flipped: null });
  });
});

test.describe('blocked, and fast taps', () => {
  test('two pairs tapped within 150 ms both count', async ({ page }) => {
    // Pairs 0-1 and 2-3 on a free board of five. Stone 4 is left over, so the game is lost after the second pair.
    await open(page, classic({ faces: [0, 0, 1, 1, 2], spread: true }));
    const at = await Promise.all([0, 1, 2, 3].map((s) => centre(stone(page, s))));
    for (const { x, y } of at) {
      if (isPhone()) await page.touchscreen.tap(x, y);
      else await page.mouse.click(x, y);
    }
    // Lost only after both pairs: one pair alone leaves three stones with a pair among them.
    await expect(resultPanel(page).locator('.result-title')).toHaveText('Lost');
  });
});

test.describe('win and loss', () => {
  test('winning shows the panel, and New game starts again from the level choice with Classic stats', async ({ page }) => {
    await open(page, classic({ faces: [7, 7] }));
    await tap(stone(page, 0));
    await tap(stone(page, 1));
    await expect(resultPanel(page).locator('.result-title')).toHaveText('Won');
    await expect(tryAgain(page)).toBeHidden();
    await newGame(page).click();
    await expect(page.getByRole('button', { name: 'Easy', exact: true })).toBeVisible();
    await expect(liveStones(page)).toHaveCount(0);
    expect(await readGame(page)).toBeNull();
    expect((await readStats(page))?.classic.easy).toEqual({ played: 1, won: 1 });
  });

  test('losing falls the stones off the screen, then Try again gives the same deal', async ({ page }) => {
    // Stones 0 and 1 pair; the two left over have different faces and no pair: lost.
    await open(page, classic({ faces: [0, 0, 1, 2], spread: true }));
    const deal = (await readGame(page))!.deal;
    await tap(stone(page, 0));
    await tap(stone(page, 1));
    await expect(resultPanel(page).locator('.result-title')).toHaveText('Lost');
    await expect(tryAgain(page)).toBeVisible();
    await expect(newGame(page)).toBeVisible();
    const visible = await page.$$eval('.table-host .stone', (els) => els.filter((el) => el.getBoundingClientRect().top < innerHeight).length);
    expect(visible).toBe(0);

    await tryAgain(page).click();
    await expect(liveStones(page)).toHaveCount(4);
    await expect(resultPanel(page)).toHaveCount(0);
    expect((await readGame(page))?.deal).toEqual(deal);
    await waitLanded(page);
  });
});

test.describe('reloading', () => {
  test('reloading with a selected stone restores it exactly', async ({ page }) => {
    await open(page, classic({ faces: [0, 1, 2], spread: true }));
    await tap(stone(page, 1));
    const before = await snapshot(page);
    const saved = await readGame(page);
    await page.reload();
    await expect(liveStones(page)).toHaveCount(3);
    expect(await snapshot(page)).toEqual(before);
    expect(await readGame(page)).toEqual(saved);
    await selected(page, 1);
  });

  test('reloading with a flipped stone restores it face up and selected', async ({ page }) => {
    await open(page, classic({ faces: [5, 6, 7], upsideDown: [0, 1], spread: true }));
    await tap(stone(page, 0));
    await expect(stone(page, 0)).toHaveAttribute('data-side', 'face');
    const saved = await readGame(page);
    await page.reload();
    await expect(stone(page, 0)).toHaveAttribute('data-side', 'face');
    await selected(page, 0);
    expect(await readGame(page)).toEqual(saved);
  });
});

test.describe('layout', () => {
  test('the board uses the space of the holder and stays clear of the menu button', async ({ page }) => {
    await open(page);
    await page.getByRole('button', { name: 'Easy', exact: true }).click();
    await expect(liveStones(page)).toHaveCount(80);
    await waitLanded(page);
    const { ratio, clear } = await page.evaluate(() => {
      const table = document.querySelector('.table-host')!.getBoundingClientRect();
      const menu = document.querySelector('.menu-button')!.getBoundingClientRect();
      const boxes = [...document.querySelectorAll('.table-host .stone')].map((el) => el.getBoundingClientRect());
      const top = Math.min(...boxes.map((b) => b.top));
      const bottom = Math.max(...boxes.map((b) => b.bottom));
      return {
        ratio: (bottom - top) / table.height,
        clear: boxes.every((b) => !(b.right > menu.left && b.top < menu.bottom && b.bottom > menu.top)),
      };
    });
    expect(clear, 'no stone under the menu button').toBe(true);
    expect(ratio, 'share of the table height the board takes').toBeGreaterThan(0.6);
  });
});

/** Boxes of stones at the given times of their animations. The animations are paused here and set to each time. */
function boxesAt(page: Page, stones: number[], times: number[]) {
  return page.evaluate(
    ({ stones, times }) => {
      const els = stones.map((s) => document.querySelector<HTMLElement>(`.table-host [data-stone="${s}"]`)!);
      const anims = els.flatMap((el) => el.getAnimations());
      for (const a of anims) a.pause();
      return times.map((t) => {
        for (const a of anims) a.currentTime = t;
        return els.map((el) => {
          const r = el.getBoundingClientRect();
          return { x: r.x, y: r.y, w: r.width, h: r.height };
        });
      });
    },
    { stones, times },
  );
}

/** Where the stones rest now. */
const restingBoxes = (page: Page, stones: number[]) =>
  page.evaluate((stones) => {
    return stones.map((s) => {
      const r = document.querySelector<HTMLElement>(`.table-host [data-stone="${s}"]`)!.getBoundingClientRect();
      return { x: r.x, y: r.y, w: r.width, h: r.height };
    });
  }, stones);

/** A rise takes 0.2 s, and the stones go on at once. Stones move 0.09 stone widths per layer, up and left. */
const RISE_MS = 200;
const K = 0.09;

test.describe('pair animation', () => {
  test('a selected stone and its shadow are over the layer above, but cut where its own layer hides it; a matched pair is whole and over its layer from the tap on', async ({ page }) => {
    await open(page, withPositions(classic({ faces: [5, 6, 5, 7], upsideDown: [2] }), [[0, 0, 0], [0, 2, 0], [0, 0, 4], [0, 2, 4]]));
    const look = (s: number) =>
      stone(page, s).evaluate((el) => {
        const { m41: x, m42: y } = new DOMMatrixReadOnly((el as HTMLElement).style.transform);
        return { x, y, w: (el as HTMLElement).offsetWidth, clip: getComputedStyle(el).clipPath, z: Number(getComputedStyle(el).zIndex), shadowZ: Number(getComputedStyle(el.previousElementSibling!).zIndex) };
      });
    const rest = await look(0);
    await tap(stone(page, 0));
    await selected(page, 0);
    const up = await look(0);
    expect(up).toMatchObject({ z: rest.z + 1000, shadowZ: rest.shadowZ + 1000 });
    expect(Math.abs(rest.x - up.x - (K / 2) * rest.w - 1)).toBeLessThan(1);
    expect(Math.abs(rest.y - up.y - (K / 2) * rest.w - 1)).toBeLessThan(1);
    expect(up.clip).toContain('path');
    expect((await look(1)).clip).toBe('none');
    await tap(stone(page, 2));
    // At 0 ms the flip has not begun; at 150 ms it runs; at 350 ms the pair rises.
    const over = await page.evaluate(() => {
      const zs = (sel: string) => [...document.querySelectorAll<HTMLElement>(sel)].map((el) => Number(getComputedStyle(el).zIndex));
      const all = document.getAnimations();
      all.forEach((a) => a.pause());
      return [0, 150, 350].map((ms) => {
        all.forEach((a) => (a.currentTime = ms));
        const whole = [...document.querySelectorAll('.stone.fading')].every((el) => getComputedStyle(el).clipPath === 'none');
        return whole && Math.min(...zs('.stone.fading')) > Math.max(...zs('.stone[data-place]'));
      });
    });
    expect(over).toEqual([true, true, true]);
  });

  test('a pair rises straight up-left by the same amount per layer, and both arrive together', async ({ page }) => {
    // Stone 0 on the bottom layer, stone 1 one layer up and two stones to the right: the pair rises to layer 2.
    await open(page, withPositions(classic({ faces: [5, 5] }), [[0, 0, 0], [1, 4, 0]]));
    // Stone 0 is selected first: it lifts half a layer, and the rise starts from there.
    await tap(stone(page, 0));
    await expect.poll(() => stone(page, 0).evaluate((el) => el.getAnimations().length)).toBe(0);
    const rest = await restingBoxes(page, [0, 1]);
    await tap(stone(page, 1));
    const [atStart, atArrival] = await boxesAt(page, [0, 1], [0, RISE_MS]);
    const w = rest[0].w;
    // Layers each stone rises from where it rests: stone 0 from half a layer up, stone 1 from its layer.
    const layersUp = [1.5, 1];
    for (const [i, layers] of layersUp.entries()) {
      expect(Math.abs(atStart[i].x - rest[i].x), `stone ${i} at rest at 0 ms`).toBeLessThan(1.5);
      expect(Math.abs(atArrival[i].x - rest[i].x + layers * K * w), `stone ${i}: x shift is one layer per layer, no sideways part`).toBeLessThan(1.5);
      expect(Math.abs(atArrival[i].y - rest[i].y + layers * K * w), `stone ${i}: y shift is one layer per layer`).toBeLessThan(1.5);
    }
  });

  test('side by side, the stones move apart first, then their long edges touch at the same height', async ({ page }) => {
    await open(page, classic({ faces: [5, 5] }));
    await tap(stone(page, 0));
    await tap(stone(page, 1));
    const times = Array.from({ length: 201 }, (_, i) => i * 5);
    const frames = await boxesAt(page, [0, 1], times);
    const gap = frames.map(([a, b]) => (b.x - (a.x + a.w)) / a.w);
    const offset = frames.map(([a, b]) => Math.abs(b.y - a.y));
    const apartWindow = times.flatMap((t, i) => (t > RISE_MS && t < RISE_MS + 200 ? [gap[i]] : []));
    expect(Math.max(...apartWindow), 'the stones move apart first').toBeGreaterThan(0.35);
    const contact = times.findIndex((t, i) => t > RISE_MS + 200 && gap[i] <= 0.02);
    expect(contact, 'then they touch again').toBeGreaterThan(-1);
    expect(offset[contact], 'at the same height').toBeLessThan(1);
    expect(gap[contact + 60], 'and bounce apart after 300 ms').toBeCloseTo(0.2, 1);
  });

  test('one above the other, the stones touch with their short edges, at the same x', async ({ page }) => {
    await open(page, withPositions(classic({ faces: [5, 5] }), [[0, 0, 0], [0, 0, 2]]));
    await tap(stone(page, 0));
    await tap(stone(page, 1));
    const times = Array.from({ length: 201 }, (_, i) => i * 5);
    const frames = await boxesAt(page, [0, 1], times);
    const gap = frames.map(([a, b]) => (b.y - (a.y + a.h)) / a.w);
    const side = frames.map(([a, b]) => Math.abs(b.x - a.x));
    const apartWindow = times.flatMap((t, i) => (t > RISE_MS && t < RISE_MS + 200 ? [gap[i]] : []));
    expect(Math.max(...apartWindow), 'the stones move apart first').toBeGreaterThan(0.35);
    const contact = times.findIndex((t, i) => t > RISE_MS + 200 && gap[i] <= 0.02);
    expect(contact, 'then they touch again').toBeGreaterThan(-1);
    expect(side[contact], 'at the same x').toBeLessThan(1);
  });

  test('a diagonal pair meets at the same height, bounces off sideways, and keeps its vertical way', async ({ page }) => {
    // Stone 0 is high and to the left, stone 1 low and to the right: the sideways way is the longer one, so they clank side by side.
    await open(page, withPositions(classic({ faces: [5, 5] }), [[0, 0, 0], [0, 8, 2]]));
    await tap(stone(page, 0));
    await tap(stone(page, 1));
    const times = Array.from({ length: 201 }, (_, i) => i * 5);
    const frames = await boxesAt(page, [0, 1], times);
    const gap = frames.map(([a, b]) => (b.x - (a.x + a.w)) / a.w);
    const contact = times.findIndex((t, i) => t > RISE_MS && gap[i] <= 0.02);
    expect(contact, 'they touch').toBeGreaterThan(-1);
    const [before, touch, after] = [contact - 20, contact, contact + 40].map((i) => frames[i]);
    // Before the clank stone 0 moves down and stone 1 up; after it they keep going that way while they move apart sideways.
    expect(touch[0].y - before[0].y, 'stone 0 comes down').toBeGreaterThan(0);
    expect(touch[1].y - before[1].y, 'stone 1 comes up').toBeLessThan(0);
    expect(after[0].x, 'stone 0 bounces off to the left').toBeLessThan(touch[0].x);
    expect(after[1].x, 'stone 1 bounces off to the right').toBeGreaterThan(touch[1].x);
    expect(after[0].y - touch[0].y, 'stone 0 goes on down').toBeGreaterThan(0);
    expect(after[1].y - touch[1].y, 'stone 1 goes on up').toBeLessThan(0);
    // Each stone moves CLANK_GAP / 2 times the strength. The way here (3.3 widths) is not the longest this board allows (4 widths),
    // so the strength is a little under 2x: about 0.19 stone widths each.
    for (const i of [0, 1]) {
      const moved = Math.hypot(after[i].x - touch[i].x, after[i].y - touch[i].y) / touch[i].w;
      expect(moved, `stone ${i} bounces about 0.2 stone widths`).toBeCloseTo(0.2, 1);
    }
  });

  test('a far pair starts with the same acceleration as a near one, is never slower, and both speed up until the clank', async ({ page }) => {
    /** Way, speed and acceleration of the closing gap, in stone widths and seconds, every STEP ms of the approach. */
    const STEP = 10;
    const approach = async (distance: number, from: number) => {
      // Stones 2 and 3 keep the board, and so the stone size, the same for both pairs.
      await open(page, withPositions(classic({ faces: [5, 5, 6, 6] }), [[0, 0, 0], [0, distance, 0], [0, 0, 4], [0, 12, 4]]));
      await tap(stone(page, 0));
      await expect.poll(() => stone(page, 0).evaluate((el) => el.getAnimations().length)).toBe(0);
      await tap(stone(page, 1));
      const times = Array.from({ length: 100 }, (_, i) => from + i * STEP);
      const gaps = (await boxesAt(page, [0, 1], times)).map(([a, b]) => (b.x - a.x - a.w) / a.w);
      // The clank lies next to the smallest sampled gap, before or after it, so that sample is left out.
      const inFlight = gaps.slice(0, gaps.findIndex((g, i) => gaps[i + 1] > g));
      const speed = inFlight.slice(1).map((g, i) => ((inFlight[i] - g) / STEP) * 1000);
      const acceleration = speed.slice(1).map((v, i) => ((v - speed[i]) / STEP) * 1000);
      return { speed, acceleration };
    };
    // The near pair (gap 1) and the far one (gap 5) both leave right after the rise.
    const near = await approach(4, RISE_MS);
    const far = await approach(12, RISE_MS);
    for (const { acceleration } of [near, far]) {
      expect(acceleration[0], 'the first acceleration, in widths/s²').toBeGreaterThan(95);
      expect(acceleration[0]).toBeLessThan(125);
      expect(Math.min(...acceleration), 'never coasting').toBeGreaterThan(15);
      expect(acceleration.at(-1)!, 'hardest at the start').toBeLessThan(acceleration[0]);
    }
    near.speed.forEach((v, i) => expect(far.speed[i], `speed after ${i * STEP} ms`).toBeGreaterThan(v - 0.1));
    expect(far.speed.at(-1)!, 'the far pair clanks much faster').toBeGreaterThan(1.8 * near.speed.at(-1)!);
  });
});
