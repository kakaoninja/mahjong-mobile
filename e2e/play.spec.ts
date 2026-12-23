import { canTap, newGame as freshGame, tapStone } from '../src/game/rules';
import {
  centre,
  drag,
  emptyPoint,
  expect,
  holderStones,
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
} from './helpers';

/** Taps a free stone into the holder. For an upside-down stone that takes two taps: flip, then move. */
async function moveToHolder(page: import('@playwright/test').Page, s: number) {
  if ((await stone(page, s).getAttribute('data-side')) === 'back') {
    await tap(stone(page, s));
    await expect(stone(page, s)).toHaveAttribute('data-side', 'face');
  }
  await tap(stone(page, s));
  await expect(stone(page, s)).toHaveAttribute('data-place', 'holder');
}

const level = (page: import('@playwright/test').Page, name: 'Easy' | 'Medium' | 'Hard' | 'Extreme') =>
  page.getByRole('button', { name, exact: true });
const resultPanel = (page: import('@playwright/test').Page) => page.locator('.result:not([hidden])');
const newGame = (page: import('@playwright/test').Page) => page.getByRole('button', { name: 'New game' });
const tryAgain = (page: import('@playwright/test').Page) => page.getByRole('button', { name: 'Try again' });

test.describe('level choice', () => {
  test('with no running game, four levels are offered and no stone is shown', async ({ page }) => {
    await open(page);
    await expect(level(page, 'Easy')).toBeVisible();
    await expect(level(page, 'Medium')).toBeVisible();
    await expect(level(page, 'Hard')).toBeVisible();
    await expect(level(page, 'Extreme')).toBeVisible();
    await expect(liveStones(page)).toHaveCount(0);
  });

  for (const [name, count] of [
    ['Easy', 48],
    ['Medium', 72],
    ['Hard', 100],
    ['Extreme', 120],
  ] as const) {
    test(`starting ${name} shows ${count} stones and saves the new game`, async ({ page }) => {
      await open(page);
      await level(page, name).click();
      await expect(liveStones(page)).toHaveCount(count);
      const saved = await readGame(page);
      expect(saved?.deal.level).toBe(name.toLowerCase());
      expect(saved?.deal.positions).toHaveLength(count);
      expect(saved?.status).toBe('playing');
    });
  }
});

test.describe('play on a hand-made board', () => {
  test('a free stone with no partner goes to the holder', async ({ page }) => {
    await open(page, seedGame({ faces: [0, 1, 2] }));
    await tap(stone(page, 0));
    await expect(stone(page, 0)).toHaveAttribute('data-place', 'holder');
    await expect(holderStones(page)).toHaveCount(1);
    expect((await readGame(page))?.holder).toEqual([0]);
  });

  test('a stone sent to the holder frees the stone beside it', async ({ page }) => {
    await open(page, seedGame({ faces: [0, 1, 2] }));
    await tap(stone(page, 0));
    await expect(holderStones(page)).toHaveCount(1);
    await tap(stone(page, 1));
    await expect(holderStones(page)).toHaveCount(2);
  });

  test('a free stone whose partner is in the holder is paired through the holder', async ({ page }) => {
    await open(page, seedGame({ faces: [5, 5, 6, 7], holder: [0] }));
    await tap(stone(page, 1));
    await expect(liveStones(page)).toHaveCount(2);
    await expect(holderStones(page)).toHaveCount(0);
    expect((await readGame(page))?.holder).toEqual([]);
  });

  test('tap outside the stones turns the flipped stone back', async ({ page }) => {
    await open(page, seedGame({ faces: [0, 1, 2], upsideDown: [0] }));
    await tap(stone(page, 0));
    await expect(stone(page, 0)).toHaveAttribute('data-side', 'face');
    const outside = await emptyPoint(page);
    await tapAt(page, outside.x, outside.y);
    await expect(stone(page, 0)).toHaveAttribute('data-side', 'back');
    expect((await readGame(page))?.flipped).toBeNull();
  });

  test('a flipped stone is removed with its face-up partner on the board', async ({ page }) => {
    await open(page, seedGame({ faces: [0, 1, 0], upsideDown: [0] }));
    await tap(stone(page, 0));
    await expect(stone(page, 0)).toHaveAttribute('data-side', 'face');
    await tap(stone(page, 2));
    await expect(liveStones(page)).toHaveCount(1);
    await expect(stone(page, 1)).toBeVisible();
    await expect(resultPanel(page)).toHaveCount(0);
    expect((await readGame(page))?.flipped).toBeNull();
  });

  test('an upside-down stone whose partner is in the holder flips and pairs at once', async ({ page }) => {
    await open(page, seedGame({ faces: [5, 5, 6, 7], upsideDown: [1], holder: [0] }));
    await tap(stone(page, 1));
    await expect(liveStones(page)).toHaveCount(2);
    await expect(holderStones(page)).toHaveCount(0);
    expect((await readGame(page))?.flipped).toBeNull();
  });

  for (const [name, seed, tapped, meetsAt] of [
    ['with no partner', { faces: [0, 1, 2] }, 0, 0],
    ['that matches the holder', { faces: [4, 5, 5, 6], holder: [0, 1] }, 2, 1],
    ['that flips and matches the holder', { faces: [4, 5, 5, 6], holder: [0, 1], upsideDown: [2] }, 2, 1],
    ['that matches the flipped stone', { faces: [5, 1, 5], upsideDown: [0], flipped: 0 }, 2, 1],
  ] as const) {
    test(`a stone ${name} visibly glides up to the holder`, async ({ page }) => {
      await open(page, seedGame({ ...seed, faces: [...seed.faces] } as Seed));
      // Records the stone's place on every frame, from before the tap until well after the animation.
      const frames = page.evaluate(
        ([s, slot]) =>
          new Promise<{ start: number; end: number; ys: number[] }>((resolve) => {
            const el = document.querySelector(`[data-stone="${s}"]`)!;
            const end = document.querySelector(`[data-slot="${slot}"]`)!.getBoundingClientRect();
            const start = el.getBoundingClientRect().y;
            const ys: number[] = [];
            const step = () => {
              const box = el.getBoundingClientRect();
              if (el.isConnected && box.y !== start) {
                ys.push(box.y);
                if (Math.abs(box.x - end.x) < 1 && Math.abs(box.y - end.y) < 1) return resolve({ start, end: end.y, ys });
              }
              requestAnimationFrame(step);
            };
            requestAnimationFrame(step);
          }),
        [tapped, meetsAt] as const,
      );
      await tap(page.locator(`[data-stone="${tapped}"]`));
      const { start, end, ys } = await frames;
      const between = ys.filter((y) => y < start - 5 && y > end + 5);
      expect(between.length).toBeGreaterThanOrEqual(3);
    });
  }

  test('a tap on a blocked stone leaves the flipped stone open', async ({ page }) => {
    await open(page, seedGame({ faces: [0, 1, 2], upsideDown: [0] }));
    await tap(stone(page, 0));
    await expect(stone(page, 0)).toHaveAttribute('data-side', 'face');
    await tap(stone(page, 1));
    await expect(stone(page, 0)).toHaveAttribute('data-side', 'face');
    await expect(holderStones(page)).toHaveCount(0);
    expect((await readGame(page))?.flipped).toBe(0);
  });

  test('a peek moves the stone, glides it back, changes nothing and keeps the flipped stone open', async ({ page }) => {
    await open(page, seedGame({ faces: [0, 1, 2, 3, 4], upsideDown: [0, 4] }));
    await tap(stone(page, 0));
    await expect(stone(page, 0)).toHaveAttribute('data-side', 'face');
    const before = await snapshot(page);
    const saved = await page.evaluate(() => localStorage.getItem('mahjong.game'));

    const target = stone(page, 4);
    const start = await centre(target);
    const transformBefore = await target.evaluate((el) => (el as HTMLElement).style.transform);
    const press = await pointerDown(page, start);
    for (let i = 1; i <= 6; i++) await press.move({ x: start.x, y: start.y - (60 * i) / 6 });
    await expect.poll(() => target.evaluate((el) => (el as HTMLElement).style.transform)).not.toBe(transformBefore);
    await expect(stone(page, 0)).toHaveAttribute('data-side', 'face');
    await press.up();

    await expect.poll(() => target.evaluate((el) => (el as HTMLElement).style.transform)).toBe(transformBefore);
    expect(await snapshot(page)).toEqual(before);
    expect(await page.evaluate(() => localStorage.getItem('mahjong.game'))).toBe(saved);
    await expect(stone(page, 0)).toHaveAttribute('data-side', 'face');
  });

  test('a peeked upside-down stone stays face down while it is dragged', async ({ page }) => {
    await open(page, seedGame({ faces: [0, 1, 2], upsideDown: [0] }));
    const target = stone(page, 0);
    const start = await centre(target);
    const transformBefore = await target.evaluate((el) => (el as HTMLElement).style.transform);
    const press = await pointerDown(page, start);
    for (let i = 1; i <= 6; i++) await press.move({ x: start.x, y: start.y - (60 * i) / 6 });
    await expect.poll(() => target.evaluate((el) => (el as HTMLElement).style.transform)).not.toBe(transformBefore);
    await expect(target).toHaveAttribute('data-side', 'back');
    await press.up();
    await expect.poll(() => target.evaluate((el) => (el as HTMLElement).style.transform)).toBe(transformBefore);
    await expect(target).toHaveAttribute('data-side', 'back');
    expect((await readGame(page))?.flipped).toBeNull();
  });

  test('two very fast taps both register', async ({ page }) => {
    await open(page, seedGame({ faces: [0, 1, 2, 3], spread: true }));
    const a = await centre(stone(page, 0));
    const b = await centre(stone(page, 3));
    await tapAt(page, a.x, a.y);
    await tapAt(page, b.x, b.y);
    await expect(holderStones(page)).toHaveCount(2);
    expect((await readGame(page))?.holder).toEqual([0, 3]);
  });

  test('a drag on the board and on empty table never scrolls, zooms or selects', async ({ page }) => {
    await open(page, seedGame({ faces: [0, 1, 2, 3], spread: true }));
    const board = await centre(stone(page, 1));
    await drag(page, board, -120, 0);
    const empty = await emptyPoint(page);
    await drag(page, empty, 0, 200);
    const state = await page.evaluate(() => ({
      x: window.scrollX,
      y: window.scrollY,
      docTop: document.documentElement.scrollTop,
      scale: window.visualViewport?.scale,
      selected: window.getSelection()?.toString() ?? '',
    }));
    expect(state).toEqual({ x: 0, y: 0, docTop: 0, scale: 1, selected: '' });
  });
});

test.describe('pairs, flips and results', () => {
  test('winning shows the panel after the move and New game starts a new game from the level choice', async ({ page }) => {
    await open(page, seedGame({ faces: [7, 7] }));
    await tap(stone(page, 0));
    await expect(holderStones(page)).toHaveCount(1);
    await tap(stone(page, 1));
    await expect(resultPanel(page).locator('.result-title')).toHaveText('Won');
    await expect(tryAgain(page)).toBeHidden();
    await newGame(page).click();
    await expect(level(page, 'Easy')).toBeVisible();
    await expect(liveStones(page)).toHaveCount(0);
    expect(await readGame(page)).toBeNull();
    expect(await readStats(page)).toEqual({
      easy: { played: 1, won: 1 },
      medium: { played: 0, won: 0 },
      hard: { played: 0, won: 0 },
      extreme: { played: 0, won: 0 },
    });
  });

  test('losing shows Try again, which gives the same deal; New game goes to the level choice', async ({ page }) => {
    const seed = seedGame({ faces: [0, 1, 2, 3, 4], spread: true });
    await open(page, seed);
    const initial = await snapshot(page);
    const losingTaps = [0, 1, 2, 3];
    for (const s of losingTaps) await tap(stone(page, s));
    await expect(resultPanel(page).locator('.result-title')).toHaveText('Lost');
    await expect(tryAgain(page)).toBeVisible();
    await expect(newGame(page)).toBeVisible();

    await tryAgain(page).click();
    await expect(liveStones(page)).toHaveCount(5);
    await expect(resultPanel(page)).toHaveCount(0);
    expect(await snapshot(page)).toEqual(initial);
    expect((await readGame(page))?.holder).toEqual([]);

    // Playing the same deal the same way loses again, and that finished game counts too.
    for (const s of losingTaps) await tap(stone(page, s));
    await expect(resultPanel(page).locator('.result-title')).toHaveText('Lost');
    await newGame(page).click();
    await expect(level(page, 'Easy')).toBeVisible();
    expect(await readStats(page)).toEqual({
      easy: { played: 2, won: 0 },
      medium: { played: 0, won: 0 },
      hard: { played: 0, won: 0 },
      extreme: { played: 0, won: 0 },
    });
  });

  test('losing on a full board drops all stones off the screen, then shows a usable panel', async ({ page }) => {
    await open(page);
    await level(page, 'Hard').click();
    await expect(liveStones(page)).toHaveCount(100);
    // Four different faces, all face up, so that any four free stones lose.
    const game = (await readGame(page))!;
    const deal = { ...game.deal, faces: game.deal.faces.map((_, i) => i % 34), upsideDown: game.deal.faces.map(() => false) };
    await open(page, { ...game, deal });
    let state = freshGame(deal);
    while (state.status === 'playing') {
      const s = deal.faces.findIndex((face, i) => canTap(state, i) && !state.holder.some((h) => deal.faces[h] === face));
      await tap(stone(page, s));
      state = tapStone(state, s).state;
    }
    await expect(resultPanel(page).locator('.result-title')).toHaveText('Lost');
    const visible = await page.$$eval('.stone', (els) => els.filter((el) => el.getBoundingClientRect().top < innerHeight).length);
    expect(visible).toBe(0);
    await tap(tryAgain(page));
    await expect(liveStones(page)).toHaveCount(100);
    await expect(stone(page, state.holder[0])).toBeInViewport();
  });

  test('a whole generated Easy game is played to the win from its solution', async ({ page }) => {
    test.setTimeout(240_000);
    await open(page);
    await level(page, 'Easy').click();
    await expect(liveStones(page)).toHaveCount(48);
    const solution = (await readGame(page))!.deal.solution;
    let remaining = 48;

    for (let i = 0; i < solution.length; i += 2) {
      const [a, b] = [solution[i], solution[i + 1]];
      // The first stone goes to the holder. An upside-down stone is flipped first, then tapped again.
      await moveToHolder(page, a);
      // The second stone pairs with the holder. An upside-down one flips and pairs in one tap.
      await tap(stone(page, b));
      remaining -= 2;
      await expect(liveStones(page)).toHaveCount(remaining);
    }

    await expect(resultPanel(page).locator('.result-title')).toHaveText('Won', { timeout: 5000 });
    expect(await readStats(page)).toEqual({
      easy: { played: 1, won: 1 },
      medium: { played: 0, won: 0 },
      hard: { played: 0, won: 0 },
      extreme: { played: 0, won: 0 },
    });
    expect(await readGame(page)).toBeNull();
  });
});

test.describe('saving and reloading', () => {
  test('reloading in the middle of a game restores it exactly, with holder and flipped stone', async ({ page }) => {
    await open(page, seedGame({ faces: [5, 0, 1, 2, 3], upsideDown: [2], holder: [0], spread: true }));
    await tap(stone(page, 4));
    await expect(holderStones(page)).toHaveCount(2);
    await tap(stone(page, 2));
    await expect(stone(page, 2)).toHaveAttribute('data-side', 'face');
    const before = await snapshot(page);
    const savedBefore = await page.evaluate(() => localStorage.getItem('mahjong.game'));

    await page.reload();
    await expect(liveStones(page)).toHaveCount(before.length);
    expect(await snapshot(page)).toEqual(before);
    await expect(stone(page, 2)).toHaveAttribute('data-side', 'face');
    expect(await page.evaluate(() => localStorage.getItem('mahjong.game'))).toBe(savedBefore);
    await expect(level(page, 'Easy')).toBeHidden();
  });

  test('a finished game is not counted again after a reload', async ({ page }) => {
    await open(page, seedGame({ faces: [7, 7] }));
    await tap(stone(page, 0));
    await tap(stone(page, 1));
    await expect(resultPanel(page).locator('.result-title')).toHaveText('Won');
    await page.reload();
    await expect(level(page, 'Easy')).toBeVisible();
    await expect(resultPanel(page)).toHaveCount(0);
    expect(await readStats(page)).toEqual({
      easy: { played: 1, won: 1 },
      medium: { played: 0, won: 0 },
      hard: { played: 0, won: 0 },
      extreme: { played: 0, won: 0 },
    });
  });
});

test.describe('menu', () => {
  test('the menu shows statistics, and closing it returns to the same game', async ({ page }) => {
    await open(
      page,
      seedGame({ faces: [0, 1, 2], upsideDown: [0] }),
      { easy: { played: 3, won: 1 }, medium: { played: 2, won: 0 }, hard: { played: 0, won: 0 } },
    );
    await tap(stone(page, 0));
    await expect(stone(page, 0)).toHaveAttribute('data-side', 'face');
    const before = await snapshot(page);
    const savedBefore = await page.evaluate(() => localStorage.getItem('mahjong.game'));

    await page.getByRole('button', { name: 'Menu' }).click();
    const dialog = page.getByRole('dialog', { name: 'Statistics' });
    await expect(dialog).toBeVisible();
    await expect(dialog.locator('tbody tr').nth(0)).toHaveText(/Easy\s*3\s*1/);
    await expect(dialog.locator('tbody tr').nth(1)).toHaveText(/Medium\s*2\s*0/);
    await expect(dialog.locator('tbody tr').nth(2)).toHaveText(/Hard\s*0\s*0/);
    await expect(dialog.locator('tbody tr').nth(3)).toHaveText(/Extreme\s*0\s*0/);
    const creditLinks = dialog.locator('.credits a');
    await expect(creditLinks).toHaveCount(2);
    for (const link of await creditLinks.all()) {
      await expect(link).toHaveAttribute('target', '_blank');
      await expect(link).toHaveAttribute('rel', 'noopener');
    }
    await expect(dialog.locator('.licences a')).toHaveAttribute('href', /licences\.txt$/);

    await dialog.getByRole('button', { name: 'Close' }).click();
    await expect(dialog).toBeHidden();
    expect(await snapshot(page)).toEqual(before);
    expect(await page.evaluate(() => localStorage.getItem('mahjong.game'))).toBe(savedBefore);

    await page.getByRole('button', { name: 'Menu' }).click();
    await expect(dialog).toBeVisible();
    await tapAt(page, 2, 2);
    await expect(dialog).toBeHidden();
    expect(await snapshot(page)).toEqual(before);
  });
});
