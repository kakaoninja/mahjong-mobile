import type { Page } from '@playwright/test';
import type { GameState, Position } from '../src/game/types';
import type { Pose } from '../src/view/stage';
import { canTap, newGame as freshGame, tapStone } from '../src/game/rules';
import {
  centre,
  isPhone,
  TAP_GAP_MS,
  drag,
  emptyPoint,
  expect,
  glideMs,
  holderStones,
  imageData,
  liveStones,
  movements,
  open,
  openShelf,
  pointerDown,
  readGame,
  readStats,
  seedGame,
  type Seed,
  type TableElement,
  snapshot,
  statsWith,
  stopClock,
  stone,
  stoneEdge,
  tap,
  tapAt,
  test,
  waitLanded,
  waitTapGap,
} from './helpers';

/** Where a stone on its way (its poses) lies over the face of a resting one, but not above it. Stone 0 is the one that moves. */
function cuts(poses: Pose[], boxes: ({ x: number; y: number; width: number; height: number } | null)[], positions: readonly Position[]) {
  return poses.flatMap((p, i) =>
    boxes.flatMap((b, s) => {
      if (s === 0 || !b) return [];
      const [dx, dy] = [b.width - Math.abs(p.left - b.x), b.height - Math.abs(p.top - b.y)];
      return dx > 1.5 && dy > 1.5 && p.layer <= positions[s][0] ? [`step ${i}: layer ${p.layer.toFixed(2)} over stone ${s} in layer ${positions[s][0]}`] : [];
    }),
  );
}

/** Taps a free stone into the holder. For an upside-down stone that takes two taps: flip, then move. */
async function moveToHolder(page: import('@playwright/test').Page, s: number) {
  if ((await stone(page, s).getAttribute('data-side')) === 'back') {
    await tap(stone(page, s));
    await expect(stone(page, s)).toHaveAttribute('data-side', 'face');
  }
  await tap(stone(page, s));
  await expect(stone(page, s)).toHaveAttribute('data-place', 'holder');
}

const level = (page: import('@playwright/test').Page, name: 'Easy' | 'Medium' | 'Hard' | 'Extreme' | 'Large' | 'Huge') =>
  page.getByRole('button', { name, exact: true });
const resultPanel = (page: import('@playwright/test').Page) => page.locator('.result:not([hidden])');
const newGame = (page: import('@playwright/test').Page) => page.getByRole('button', { name: 'New game' });
const tryAgain = (page: import('@playwright/test').Page) => page.getByRole('button', { name: 'Try again' });

test.describe('level choice', () => {
  test('with no running game, six levels are offered and no stone is shown', async ({ page }) => {
    await open(page);
    for (const name of ['Easy', 'Medium', 'Hard', 'Extreme', 'Large', 'Huge'] as const) {
      await expect(level(page, name)).toBeVisible();
    }
    await expect(liveStones(page)).toHaveCount(0);
  });

  // Shelf mode, Traditional stones.
  for (const [name, count] of [
    ['Easy', 80],
    ['Medium', 100],
    ['Hard', 120],
    ['Extreme', 144],
    ['Large', 144],
    ['Huge', 144],
  ] as const) {
    test(`starting ${name} shows ${count} stones and saves the new game`, async ({ page }) => {
      await openShelf(page);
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

  test('the dotted lines of the holder lie around the base of a stone, one stone edge right of and below its face', async ({ page }) => {
    await open(page, seedGame({ faces: [0, 1, 2], holder: [0, 1], spread: true }));
    for (const s of [0, 1]) {
      const face = (await stone(page, s).boundingBox())!;
      const slot = (await page.locator(`.table-host .slot[data-slot="${s}"]`).boundingBox())!;
      expect(slot.width).toBeCloseTo(face.width, 1);
      expect(slot.height).toBeCloseTo(face.height, 1);
      expect(slot.x - face.x).toBeCloseTo(stoneEdge(face.width), 1);
      expect(slot.y - face.y).toBeCloseTo(stoneEdge(face.width), 1);
    }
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

  for (const [name, seed, tapped, slots] of [
    ['with no partner', { faces: [0, 1, 2] }, 0, [0]],
    ['that matches the holder', { faces: [4, 5, 5, 6], holder: [0, 1] }, 2, [2]],
    ['that flips and matches the holder', { faces: [4, 5, 5, 6], holder: [0, 1], upsideDown: [2] }, 2, [2]],
    ['that matches the flipped stone', { faces: [5, 1, 5], upsideDown: [0], flipped: 0 }, 2, [0]],
  ] as const) {
    test(`a stone ${name} visibly glides up to the holder`, async ({ page }) => {
      await page.clock.install();
      await open(page, seedGame({ ...seed, faces: [...seed.faces] } as Seed));
      await waitLanded(page);
      const el = page.locator(`.table-host [data-stone="${tapped}"]`);
      // It ends at its own open slot, one layer higher if it makes a pair, before it moves on to its partner.
      // The slot marks the stone's base, one stone edge right of and below its face.
      const slot = (await page.locator(`.table-host .slot[data-slot="${slots[0]}"]`).boundingBox())!;
      const off = stoneEdge(slot.width) * (name === 'with no partner' ? 1 : 2);
      const [at, start, end] = [await centre(el), (await el.boundingBox())!.y, slot.y - off];
      await stopClock(page);
      await page.mouse.click(at.x, at.y);
      // The stone's place on every frame until it is there.
      const ys: number[] = [];
      for (let frame = 0; frame < 60; frame++) {
        await page.clock.runFor(16);
        const box = (await el.boundingBox())!;
        ys.push(box.y);
        if (Math.abs(box.x - (slot.x - off)) < 1 && Math.abs(box.y - end) < 1) break;
      }
      expect(Math.abs(ys.at(-1)! - end), 'it arrives').toBeLessThan(1);
      const between = ys.filter((y) => y < start - 5 && y > end + 5);
      expect(between.length).toBeGreaterThanOrEqual(3);
    });
  }

  // The partner lies in slot 0. The stones move together at one speed, so the time to touch grows with the distance:
  // 0.1, 1.2 and 2.3 stone widths between their edges, 300 ms for the longest.
  for (const [where, holder, meetMs] of [
    ['neighbouring slots', [0], (300 * 0.1) / 2.3],
    ['slots with one between them', [0, 2], (300 * 1.2) / 2.3],
    ['slots with two between them', [0, 2, 3], 300],
  ] as const) {
    test(`a pair in ${where} glides to its own slots, clanks together side by side, then bounces off while it fades`, async ({ page }) => {
      await open(page, seedGame({ faces: [5, 5, 6, 7], holder: [...holder] }));
      const glide = await glideMs(page, 1, holder.length, true);
      const { width, x: slotX, y: slotY } = (await page.locator('.table-host [data-slot="0"]').boundingBox())!;
      const pitch = (await page.locator('.table-host [data-slot="1"]').boundingBox())!.x - slotX;
      const pair = await movements(page, [0, 1], () => tap(page.locator('.table-host [data-stone="1"]')));
      const at = async (ms: number) => {
        const [[partner, tapped]] = await pair.at([ms]);
        // The slot marks the stone's base, one stone edge right of its face. The pair ends one layer higher, as far to the left again.
        const slot = (i: number) => slotX + i * pitch - 2 * stoneEdge(width);
        return {
          partnerOff: Math.abs(partner.left - slot(0)),
          tappedOff: Math.abs(tapped.left - slot(holder.length)),
          gap: (tapped.left - partner.left) / width - 1,
          // How far the stones are below the raised layer, in stone widths.
          low: [partner.top, tapped.top].map((y) => (y - (slotY - 2 * stoneEdge(width))) / width),
          layer: [partner.layer, tapped.layer],
          opacity: [partner.opacity, tapped.opacity],
        };
      };
      expect((await at(0)).low[0], 'the partner starts in the layer of the holder').toBeCloseTo(stoneEdge(width) / width, 2);
      expect((await at(glide / 2)).low[0], 'and rises during the glide').toBeCloseTo(stoneEdge(width) / width / 2, 2);
      const own = await at(glide);
      for (const y of own.low) expect(y, 'both are one layer higher').toBeCloseTo(0, 2);
      for (const z of own.layer) expect(z).toBeCloseTo(1, 5);
      expect(own.partnerOff).toBeLessThan(1);
      expect(own.tappedOff).toBeLessThan(1);
      const rested = await at(glide + 49);
      expect(Math.max(rested.partnerOff, rested.tappedOff), 'both rest for 50 ms').toBeLessThan(1);
      expect((await at(glide + 50 + meetMs / 2)).gap, 'not yet touching').toBeGreaterThan(0.01);
      const touchMs = glide + 50 + meetMs;
      const touch = await at(touchMs);
      expect(touch.gap).toBeCloseTo(0, 2);
      for (const o of touch.opacity) expect(o).toBeCloseTo(1, 2);
      const bounce = await at(touchMs + 150);
      // The bounce eases out: halfway through the time, 68% of the way is done. The fade eases in: only 32% is done.
      expect(bounce.gap).toBeCloseTo(0.2 * 0.68, 2);
      for (const o of bounce.opacity) expect(o).toBeCloseTo(1 - 0.32, 1);
      expect((await at(touchMs + 299)).gap).toBeCloseTo(0.2, 2);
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
    const { width } = (await target.boundingBox())!;
    const press = await pointerDown(page, start);
    for (let i = 1; i <= 6; i++) await press.move({ x: start.x, y: start.y - (width * i) / 6 });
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
    const { width } = (await target.boundingBox())!;
    const press = await pointerDown(page, start);
    for (let i = 1; i <= 6; i++) await press.move({ x: start.x, y: start.y - (width * i) / 6 });
    await expect.poll(() => target.evaluate((el) => (el as HTMLElement).style.transform)).not.toBe(transformBefore);
    await expect(target).toHaveAttribute('data-side', 'back');
    await press.up();
    await expect.poll(() => target.evaluate((el) => (el as HTMLElement).style.transform)).toBe(transformBefore);
    await expect(target).toHaveAttribute('data-side', 'back');
    expect((await readGame(page))?.flipped).toBeNull();
  });

  test('a press that moves at most half a stone is a tap, however long it is, a wider one a peek', async ({ page }) => {
    await open(page, seedGame({ faces: [0, 1, 2, 3], spread: true }));
    // Presses stone s, moves it by `way` stone widths, rests for `ms` and releases. Returns whether the stone was lifted before the release.
    const press = async (s: number, way: number, ms: number) => {
      const at = await centre(stone(page, s));
      return page.evaluate(
        async ({ s, at, way, ms }) => {
          const root = document.querySelector<TableElement>('.table')!;
          root.setPointerCapture = () => {};
          const el = root.querySelector<HTMLElement>(`[data-stone="${s}"]`)!;
          const y = at.y - way * el.offsetWidth;
          const fire = (type: string, clientY: number) =>
            el.dispatchEvent(new PointerEvent(type, { bubbles: true, pointerId: 1, button: 0, clientX: at.x, clientY }));
          fire('pointerdown', at.y);
          fire('pointermove', y);
          if (ms > 0) await new Promise((r) => setTimeout(r, ms));
          const lifted = root.motionOf(s).at(1e6).layer > 0;
          fire('pointerup', y);
          return lifted;
        },
        { s, at, way, ms },
      );
    };
    const shape = await snapshot(page);
    expect(await press(1, 0.6, 0), 'wide').toBe(true);
    expect(await snapshot(page), 'it lies in its place again').toEqual(shape);
    expect((await readGame(page))?.holder).toEqual([]);
    expect(await press(0, 0.4, 0), 'short').toBe(false);
    expect((await readGame(page))?.holder).toEqual([0]);
    expect(await press(3, 0, 600), 'long, without any movement').toBe(false);
    expect((await readGame(page))?.holder).toEqual([0, 3]);
    expect(await press(2, 0.4, 600), 'long, with a little movement').toBe(false);
    expect((await readGame(page))?.holder).toEqual([0, 3, 2]);
  });

  test('a second stone to the holder within 150 ms is ignored, one after 150 ms registers', async ({ page }) => {
    // The clock is stopped, so the second tap is certainly within the gap.
    await page.clock.install();
    await open(page, seedGame({ faces: [0, 1, 2, 3], spread: true }));
    await waitLanded(page);
    const a = await centre(stone(page, 0));
    const b = await centre(stone(page, 3));
    await stopClock(page);
    // Raw taps, without the wait that tapAt does, which would wait for the clock.
    if (isPhone()) {
      await page.touchscreen.tap(a.x, a.y);
      await page.touchscreen.tap(b.x, b.y);
    } else {
      await page.mouse.click(a.x, a.y);
      await page.mouse.click(b.x, b.y);
    }
    const gap = await page.evaluate(() => {
      const up = (window as unknown as { lastPointerUp: number }).lastPointerUp;
      return { now: performance.now(), up };
    });
    expect(gap.now - gap.up).toBeLessThan(TAP_GAP_MS);
    await expect(holderStones(page)).toHaveCount(1);
    expect((await readGame(page))?.holder).toEqual([0]);

    await page.clock.runFor(TAP_GAP_MS + 10);
    if (isPhone()) await page.touchscreen.tap(b.x, b.y);
    else await page.mouse.click(b.x, b.y);
    await expect(holderStones(page)).toHaveCount(2);
    expect((await readGame(page))?.holder).toEqual([0, 3]);
  });

  test('taps that flip or turn back stones are never ignored, however fast', async ({ page }) => {
    await open(page, seedGame({ faces: [0, 1, 2, 3], upsideDown: [1, 2], spread: true }));
    const at = await Promise.all([0, 1, 2].map((s) => centre(stone(page, s))));
    // All taps in one go, so that they are certainly within the gap.
    const tapFast = (points: { x: number; y: number }[]) =>
      page.evaluate((points) => {
        const root = document.querySelector<HTMLElement>('.table')!;
        root.setPointerCapture = () => {};
        for (const { x, y } of points) {
          const options = { bubbles: true, pointerId: 1, button: 0, clientX: x, clientY: y };
          const target = document.elementFromPoint(x, y)!;
          target.dispatchEvent(new PointerEvent('pointerdown', options));
          target.dispatchEvent(new PointerEvent('pointerup', options));
        }
      }, points);
    // To the holder, flip, flip another.
    await tapFast(at);
    expect(await readGame(page)).toMatchObject({ holder: [0], flipped: 2 });
    // Turn it back, flip it again, and at once on to the holder: a flip does not hold back the next tap.
    await waitTapGap(page);
    await tapFast([await emptyPoint(page), at[2], at[2]]);
    expect(await readGame(page)).toMatchObject({ holder: [0, 2], flipped: null });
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
    expect(await readStats(page)).toEqual(statsWith({ easy: { played: 1, won: 1 } }));
  });

  test('losing shows Try again, which gives the same deal; New game goes to the level choice', async ({ page }) => {
    const seed = seedGame({ faces: [0, 1, 2, 3, 4], spread: true });
    await open(page, seed);
    const initial = await snapshot(page);
    const deal = (await readGame(page))!.deal;
    const losingTaps = [0, 1, 2, 3];
    for (const s of losingTaps) await tap(stone(page, s));
    await expect(resultPanel(page).locator('.result-title')).toHaveText('Lost');
    await expect(tryAgain(page)).toBeVisible();
    await expect(newGame(page)).toBeVisible();

    await tryAgain(page).click();
    await expect(liveStones(page)).toHaveCount(5);
    await expect(resultPanel(page)).toHaveCount(0);
    await waitLanded(page);
    expect(await snapshot(page)).toEqual(initial);
    expect(await readGame(page)).toMatchObject({ holder: [], deal });

    // Playing the same deal the same way loses again, and that finished game counts too.
    for (const s of losingTaps) await tap(stone(page, s));
    await expect(resultPanel(page).locator('.result-title')).toHaveText('Lost');
    await newGame(page).click();
    await expect(level(page, 'Easy')).toBeVisible();
    expect(await readStats(page)).toEqual(statsWith({ easy: { played: 2, won: 0 } }));
  });

  test('losing on a full board drops all stones off the screen, then shows a usable panel', async ({ page }) => {
    await openShelf(page);
    await level(page, 'Hard').click();
    await expect(liveStones(page)).toHaveCount(120);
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
    const visible = await page.$$eval('.table-host .stone', (els) => els.filter((el) => el.getBoundingClientRect().top < innerHeight).length);
    expect(visible).toBe(0);
    await tap(tryAgain(page));
    await expect(liveStones(page)).toHaveCount(120);
    await expect(stone(page, state.holder[0])).toBeInViewport();
  });

  test('a whole generated Easy game is played to the win from its solution', async ({ page }) => {
    test.setTimeout(240_000);
    await openShelf(page);
    await level(page, 'Easy').click();
    await expect(liveStones(page)).toHaveCount(80);
    await waitLanded(page);
    const solution = (await readGame(page))!.deal.solution;
    let remaining = 80;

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
    expect(await readStats(page)).toEqual(statsWith({ easy: { played: 1, won: 1 } }));
    expect(await readGame(page)).toBeNull();
  });
});

test.describe('start and end animation', () => {
  test('stones fly in from off the screen in an order that never needs a blocked spot, and a reload shows them at once', async ({ page }) => {
    await openShelf(page);
    // Read in the same task as the click, before the first stone moves.
    const { delays, visible } = await page.evaluate(() => {
      document.querySelector<HTMLElement>('[data-level="extreme"]')!.click();
      const delays: number[] = [];
      let visible = 0;
      for (const el of document.querySelectorAll<HTMLElement>('.table-host .stone')) {
        const s = Number(el.dataset.stone);
        // Every flight takes as long, so those that end later begin later.
        delays[s] = document.querySelector<TableElement>('.table')!.motionOf(s).length;
        const box = el.getBoundingClientRect();
        if (box.right > 0 && box.left < innerWidth && box.bottom > 0 && box.top < innerHeight) visible++;
      }
      return { delays, visible };
    });
    expect(visible).toBe(0);
    // Backwards, the stones must leave the full board as free stones only.
    const start = freshGame((await readGame(page))!.deal);
    const gone = [...start.gone];
    for (const s of [...delays.keys()].sort((a, b) => delays[b] - delays[a])) {
      expect(canTap({ ...start, gone }, s), `stone ${s} is free`).toBe(true);
      gone[s] = true;
    }
    await page.reload();
    await expect(liveStones(page)).toHaveCount(144);
    const lengths = await page.evaluate(() => {
      const table = document.querySelector<TableElement>('.table')!;
      return Array.from({ length: 144 }, (_, s) => table.motionOf(s).length);
    });
    expect(Math.max(...lengths)).toBe(0);
  });

  test('taps and drags do nothing until the last stone has landed', async ({ page }) => {
    await page.clock.install();
    await openShelf(page);
    await stopClock(page);
    await level(page, 'Easy').click();
    const game = (await readGame(page))!;
    const first = game.deal.solution[0];
    // Where the stone will lie, without its flight.
    const at = await stone(page, first).evaluate((el, s) => {
      const { left, top } = document.querySelector<TableElement>('.table')!.motionOf(s).at(1e6);
      return { x: left + el.clientWidth / 2, y: top + el.clientHeight / 2 };
    }, first);
    const flight = () => stone(page, first).evaluate((_, s) => document.querySelector<TableElement>('.table')!.motionOf(s).now(), first);
    // The flight begins as soon as the faces are drawn.
    await expect
      .poll(async () => {
        await page.clock.runFor(100);
        return flight();
      })
      .toBeGreaterThan(0);
    for (let i = 0; i < 2; i++) {
      await page.clock.runFor(500);
      if (isPhone()) await page.touchscreen.tap(at.x, at.y);
      else await page.mouse.click(at.x, at.y);
      await drag(page, at, 40, 40);
    }
    // The checks above only count while stones still fly.
    await expect(page.locator('.table')).toHaveAttribute('data-moving');
    expect(await readGame(page)).toEqual(game);
    await page.clock.resume();
    await waitLanded(page);
    await tap(stone(page, first));
    await expect.poll(() => readGame(page)).not.toEqual(game);
  });

  for (const kind of ['start', 'end'] as const) {
    test(`in the ${kind} animation stones stay in their layer and pass over the others of it`, async ({ page }) => {
      await openShelf(page);
      await level(page, 'Hard').click();
      await waitLanded(page);
      const game = (await readGame(page))!;
      if (kind === 'end') {
        // Four different faces lose the game while the board is still full.
        const deal = { ...game.deal, faces: game.deal.faces.map((_, i) => i % 34), upsideDown: game.deal.faces.map(() => false) };
        await open(page, { ...game, deal });
        let state = freshGame(deal);
        while (state.status === 'playing') {
          const s = deal.faces.findIndex((face, i) => canTap(state, i) && !state.holder.some((h) => deal.faces[h] === face));
          await tap(stone(page, s));
          state = tapStone(state, s).state;
        }
      } else {
        await page.evaluate((key) => localStorage.removeItem(key), 'mahjong.game');
        await page.reload();
        await level(page, 'Hard').click();
      }
      const { positions } = (await page.evaluate((key) => JSON.parse(localStorage.getItem(key) ?? 'null'), 'mahjong.game') as GameState | null)?.deal ?? game.deal;
      const seen = await page.evaluate(
        ({ positions, kind }) => {
          const table = document.querySelector<TableElement>('.table')!;
          const w = document.querySelector<HTMLElement>('.table-host .stone')!.offsetWidth;
          const stones = [...document.querySelectorAll<HTMLElement>('.table-host .stone[data-place="board"]')].map((el) => Number(el.dataset.stone));
          const courses = stones.map((s) => table.motionOf(s));
          const end = Math.max(...courses.map((c) => c.length));
          const homes = courses.map((c) => c.at(kind === 'end' ? 0 : c.length));
          const out = { below: 0, above: 0, cut: 0, moving: 0 };
          for (let t = 0; t <= end; t += 20) {
            const poses = courses.map((c) => c.at(t));
            const away = poses.map((p, i) => Math.hypot(p.left - homes[i].left, p.top - homes[i].top));
            poses.forEach((p, i) => {
              const z = positions[stones[i]][0];
              if (p.layer < z - 1e-9) out.below++;
              if (p.layer >= z + 1) out.above++;
              if (away[i] < 1) return;
              out.moving++;
              // Over a stone that lies in the same layer, it must be higher.
              const over = poses.some((q, j) => away[j] === 0 && positions[stones[j]][0] === z && Math.abs(q.left - p.left) < w - 1 && Math.abs(q.top - p.top) < (4 / 3) * w - 1);
              if (over && p.layer < z + 0.01) out.cut++;
            });
          }
          return out;
        },
        { positions, kind },
      );
      expect(seen.moving).toBeGreaterThan(0);
      expect(seen).toMatchObject({ below: 0, above: 0, cut: 0 });
    });
  }

  test('two stones from the board glide at the same speed, and the nearer one waits for the other', async ({ page }) => {
    await open(page, seedGame({ faces: [5, 1, 2, 5], upsideDown: [0], flipped: 0, spread: true }));
    const own = [await glideMs(page, 3, 0, true), await glideMs(page, 0, 1, true)];
    expect(Math.abs(own[0] - own[1])).toBeGreaterThan(10);
    const slots = await Promise.all([0, 1].map((i) => page.locator(`.table-host [data-slot="${i}"]`).boundingBox()));
    const pair = await movements(page, [3, 0], () => tap(stone(page, 3)));
    const place = async (ms: number) =>
      (await pair.at([ms]))[0].map(({ left, top }, i) => Math.hypot(left + 2 * stoneEdge(slots[i]!.width) - slots[i]!.x, top + 2 * stoneEdge(slots[i]!.width) - slots[i]!.y));
    const [near, far] = own[0] < own[1] ? [0, 1] : [1, 0];
    const first = await place(own[near]);
    expect(first[near]).toBeLessThan(1);
    expect(first[far]).toBeGreaterThan(1);
    for (const off of await place(own[far])) expect(off).toBeLessThan(1);
  });

  test('a stone on its way to the holder does not stop when a pair is made', async ({ page }) => {
    // The clock is stopped, so that the glide is certainly under way when the pair is tapped, and past the gap between two taps.
    await page.clock.install();
    await open(page, seedGame({ faces: [5, 1, 2, 5, 3, 4, 6, 7], holder: [0], spread: true }));
    await waitLanded(page);
    const [a, b, glide] = [await centre(stone(page, 1)), await centre(stone(page, 3)), await glideMs(page, 1, 1)];
    expect(glide).toBeGreaterThan(TAP_GAP_MS + 50);
    await stopClock(page);
    await page.mouse.click(a.x, a.y);
    await page.clock.runFor(TAP_GAP_MS + 20);
    const { lengths, at } = await movements(page, [1], () => page.mouse.click(b.x, b.y));
    await expect(liveStones(page)).toHaveCount(6);
    const xs = (await at(Array.from({ length: 21 }, (_, i) => (i / 20) * lengths[0]))).map(([p]) => Math.hypot(p.left, p.top));
    const steps = xs.slice(1).map((x, i) => Math.abs(x - xs[i]));
    expect(Math.min(...steps), 'it moves all the time').toBeGreaterThan(0);
  });

  test('a stone glides over all others to the holder and lands on the table', async ({ page }) => {
    // Stone 0 lies on the table, right below piles of four layers. The other stones are there for the size of the board.
    const pile = (x: number, y: number) => [0, 1, 2, 3].map((z): Position => [z, x, y]);
    const positions: Position[] = [[0, 2, 6], ...pile(2, 4), ...pile(2, 2), ...pile(4, 2), ...pile(4, 4)];
    const base = seedGame({ faces: positions.map((_, i) => i) });
    await open(page, { ...base, deal: { ...base.deal, positions } });
    const boxes = await Promise.all(positions.map((_, s) => stone(page, s).boundingBox()));
    const { lengths, at } = await movements(page, [0], () => tap(stone(page, 0)));
    const poses = (await at(Array.from({ length: 101 }, (_, i) => (i / 100) * lengths[0]))).map(([p]) => p);
    expect(cuts(poses, boxes, positions)).toEqual([]);
    expect(Math.max(...poses.map((p) => p.layer)), 'over the highest layer').toBeCloseTo(4, 1);
    expect(poses.at(-1)!.layer, 'on the table').toBe(0);
    // Smooth: no jump from one hundredth of the time (2 ms) to the next.
    expect(Math.max(...poses.slice(1).map((p, i) => Math.abs(p.layer - poses[i].layer)))).toBeLessThan(0.7);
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
    expect(await readStats(page)).toEqual(statsWith({ easy: { played: 1, won: 1 } }));
  });
});

test.describe('menu', () => {
  test('the menu shows the statistics of the mode of the game, and closing it returns to the same game', async ({ page }) => {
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
    await expect(dialog.locator('.mode-name')).toHaveText('Shelf mode');
    await expect(dialog.locator('tbody tr')).toHaveCount(6);
    await expect(dialog.locator('tbody tr').nth(0)).toHaveText(/Easy\s*3\s*1/);
    await expect(dialog.locator('tbody tr').nth(1)).toHaveText(/Medium\s*2\s*0/);
    await expect(dialog.locator('tbody tr').nth(2)).toHaveText(/Hard\s*0\s*0/);
    await expect(dialog.locator('tbody tr').nth(3)).toHaveText(/Extreme\s*0\s*0/);
    await expect(dialog.locator('tbody tr').nth(4)).toHaveText(/Large\s*0\s*0/);
    await expect(dialog.locator('tbody tr').nth(5)).toHaveText(/Huge\s*0\s*0/);
    await dialog.getByRole('button', { name: 'Licences and credits' }).click();
    const credits = page.getByRole('dialog', { name: 'Licences and credits' });
    await expect(dialog).toBeHidden();
    const creditLinks = credits.locator('.credits a');
    await expect(creditLinks).toHaveCount(5);
    for (const link of await creditLinks.all()) {
      await expect(link).toHaveAttribute('target', '_blank');
      await expect(link).toHaveAttribute('rel', 'noopener');
    }
    await expect(credits.locator('.licences a')).toHaveAttribute('href', /licences\.txt$/);

    await credits.getByRole('button', { name: 'Back', exact: true }).click();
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

test.describe('upside-down pairs', () => {
  test('two unseen upside-down stones of one face pair up in three taps: A, B, B', async ({ page }) => {
    await open(page, seedGame({ faces: [5, 5, 6], upsideDown: [0, 1], spread: true }));
    await tap(stone(page, 0));
    await expect(stone(page, 0)).toHaveAttribute('data-side', 'face');
    await tap(stone(page, 1));
    await expect(stone(page, 0)).toHaveAttribute('data-side', 'back');
    await expect(stone(page, 1)).toHaveAttribute('data-side', 'face');
    await tap(stone(page, 1));
    await expect(liveStones(page)).toHaveCount(1);
    await expect(stone(page, 2)).toBeVisible();
    expect(await readGame(page)).toMatchObject({ flipped: null, holder: [] });
  });

  test('two unseen upside-down stones of one face pair up in three taps: A, B, A', async ({ page }) => {
    await open(page, seedGame({ faces: [5, 5, 6], upsideDown: [0, 1], spread: true }));
    await tap(stone(page, 0));
    await tap(stone(page, 1));
    await expect(stone(page, 0)).toHaveAttribute('data-side', 'back');
    await tap(stone(page, 0));
    await expect(liveStones(page)).toHaveCount(1);
    await expect(stone(page, 2)).toBeVisible();
    expect(await readGame(page)).toMatchObject({ flipped: null, holder: [] });
  });

  test('with the second stone seen before, A then B pair up in two taps', async ({ page }) => {
    await open(page, seedGame({ faces: [5, 5, 6], upsideDown: [0, 1], seen: [1], spread: true }));
    await tap(stone(page, 0));
    await expect(stone(page, 0)).toHaveAttribute('data-side', 'face');
    await tap(stone(page, 1));
    await expect(liveStones(page)).toHaveCount(1);
    await expect(stone(page, 2)).toBeVisible();
    expect(await readGame(page)).toMatchObject({ flipped: null, holder: [] });
  });

  test('with three stones in the holder, a face-up stone whose partner is flipped loses', async ({ page }) => {
    await open(page, seedGame({ faces: [1, 2, 3, 5, 5], holder: [0, 1, 2], upsideDown: [3], flipped: 3, spread: true }));
    await tap(stone(page, 4));
    await expect(resultPanel(page).locator('.result-title')).toHaveText('Lost');
    expect(await readGame(page)).toBeNull();
  });
});

/** Follows a stone that turns over at once, for 200 ms. */
async function checkFlip(page: Page, s: number, act: () => Promise<unknown>) {
  const { at } = await movements(page, [s], act);
  const poses = (await at(Array.from({ length: 21 }, (_, i) => i * 10))).map(([p]) => p);
  for (const { left, top } of poses) expect([left, top], 'the middle of the stone stays where it is').toEqual([poses[0].left, poses[0].top]);
  expect(Math.cos(poses[0].turn), 'first the back').toBeCloseTo(-1, 5);
  expect(Math.cos(poses[20].turn), 'then the face').toBeCloseTo(1, 5);
  expect(Math.min(...poses.map((p) => Math.abs(Math.cos(p.turn)))), 'and the side in between').toBeLessThan(0.25);
  for (const { layer, turn } of poses) {
    // Half the thickness lies below the middle of a lying stone, half the width below that of an upright one. 0.25 is the thickness.
    const lowest = (layer + 0.5) * 0.25 - Math.abs(Math.sin(turn)) / 2 - (Math.abs(Math.cos(turn)) * 0.25) / 2;
    expect(lowest, 'it does not cut into what is below').toBeGreaterThan(-1e-6);
  }
}

test.describe('animations', () => {
  test('a flipping stone turns around its centre and shows its side', async ({ page }) => {
    await open(page, seedGame({ faces: [0, 5, 6], upsideDown: [1], spread: true }));
    await checkFlip(page, 1, () => tap(stone(page, 1)));
    await expect(stone(page, 1)).toHaveAttribute('data-side', 'face');
  });

  test('a stone flipped as part of a pair turns around its centre and shows its side', async ({ page }) => {
    await open(page, seedGame({ faces: [5, 5, 6], holder: [0], upsideDown: [1], spread: true }));
    await checkFlip(page, 1, () => tap(stone(page, 1)));
    await expect(liveStones(page)).toHaveCount(1);
  });

  test('a released stone glides back over all others and is in its layer as soon as it is in its place', async ({ page }) => {
    // Stone 0 lies on the table with piles to its left and above it. It is dragged over them.
    const pile = (x: number, y: number) => [0, 1, 2].map((z): Position => [z, x, y]);
    const positions: Position[] = [[0, 4, 4], ...pile(2, 4), ...pile(4, 2), ...pile(2, 2)];
    const base = seedGame({ faces: positions.map((_, i) => i) });
    await open(page, { ...base, deal: { ...base.deal, positions } });
    await waitLanded(page);
    const boxes = await Promise.all(positions.map((_, s) => stone(page, s).boundingBox()));
    const start = await centre(stone(page, 0));
    const press = await pointerDown(page, start);
    const way = 1.2 * boxes[0]!.width;
    for (let i = 1; i <= 6; i++) await press.move({ x: start.x - (way * i) / 6, y: start.y - (way * i) / 6 });
    const pose = () => page.evaluate(() => document.querySelector<TableElement>('.table')!.motionOf(0).at(1e6));
    await expect.poll(async () => (await pose()).left).toBeCloseTo(boxes[0]!.x - way, 0);
    expect((await pose()).layer, 'under the finger it lies above all others').toBe(3);

    const { lengths, at } = await movements(page, [0], press.up);
    const poses = (await at(Array.from({ length: Math.ceil(lengths[0]) + 1 }, (_, ms) => ms))).map(([p]) => p);
    expect(cuts(poses, boxes, positions)).toEqual([]);
    const off = poses.map((p) => Math.hypot(p.left - boxes[0]!.x, p.top - boxes[0]!.y));
    expect(off[0]).toBeGreaterThan(way);
    expect(Math.min(...poses.filter((_, ms) => off[ms] > 0.5 * way).map((p) => p.layer))).toBeGreaterThanOrEqual(2.9);
    expect(Math.max(...poses.filter((_, ms) => off[ms] < 1).map((p) => p.layer)), 'height of the last px').toBeLessThan(1);
    expect(poses.at(-1)).toMatchObject({ layer: 0, bias: 0 });
  });

  test('after a pair is gone, nothing of it stays on the table', async ({ page }) => {
    await open(page, seedGame({ faces: [5, 5, 6], spread: true }));
    await tap(stone(page, 0));
    await tap(stone(page, 1));
    await expect(holderStones(page)).toHaveCount(0);
    await expect(page.locator('.stone.fading')).toHaveCount(0);
    await expect(page.locator('.table-host .stone')).toHaveCount(1);
  });
});

/** Test machines have none, and the stage leaves the light effect around the stones out without one. Call before the app opens. */
async function pretendGraphicsCard(page: Page) {
  await page.addInitScript(() => {
    const getContext = HTMLCanvasElement.prototype.getContext as (type: string, options?: object) => RenderingContext | null;
    HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, type: string, options?: object) {
      return getContext.call(this, type, { ...options, failIfMajorPerformanceCaveat: false });
    } as typeof HTMLCanvasElement.prototype.getContext;
  });
}

test.describe('light', () => {
  test('an upper stone shades the faces left of and above it, and no other part', async ({ page }) => {
    // White dragons: blank faces. Four stones on the table, one in the layer above, over the lower right one.
    const positions: Position[] = [[1, 2, 2], [0, 0, 0], [0, 2, 0], [0, 0, 2], [0, 2, 2]];
    const base = seedGame({ faces: [31, 31, 31, 31, 0] });
    await open(page, { ...base, deal: { ...base.deal, positions } });
    await waitLanded(page);
    const shot = await imageData(page, await page.screenshot());
    const scale = shot.width / page.viewportSize()!.width;
    /** Brightness of a face at a point, in stone widths from its upper left corner. */
    const light = async (s: number, x: number, y: number) => {
      const b = (await stone(page, s).boundingBox())!;
      const at = (Math.round((b.y + y * b.width) * scale) * shot.width + Math.round((b.x + x * b.width) * scale)) * 4;
      return shot.data[at] + shot.data[at + 1] + shot.data[at + 2];
    };
    const open3 = [await light(0, 0.5, 0.6), await light(0, 0.1, 0.2), await light(1, 0.5, 0.7), await light(2, 0.5, 0.7), await light(2, 0.1, 0.2), await light(3, 0.5, 0.7), await light(3, 0.1, 0.2)];
    expect(Math.max(...open3) - Math.min(...open3), 'faces in the light all look the same').toBeLessThan(6);
    // The upper stone covers the last 0.09 of its neighbours. The shadow lies beside it.
    expect(await light(3, 0.88, 0.8), 'left of it').toBeLessThan(open3[0] - 40);
    expect(await light(2, 0.5, 1.21), 'above it').toBeLessThan(open3[0] - 40);
  });

  test('every layer of a pile shows the same edge', async ({ page }) => {
    const base = seedGame({ faces: [31, 31, 31, 31, 31, 31] });
    // The last stone only makes the others smaller.
    await open(page, { ...base, deal: { ...base.deal, positions: [[0, 0, 0], [1, 0, 0], [2, 0, 0], [3, 0, 0], [4, 0, 0], [0, 8, 0]] } });
    await waitLanded(page);
    const shot = await imageData(page, await page.screenshot());
    const scale = shot.width / page.viewportSize()!.width;
    const boxes = await liveStones(page).evaluateAll((all) => all.map((el) => el.getBoundingClientRect().toJSON() as DOMRect));
    /** Brightness from the rim of the face of stone `s` to that of the stone below, on the right. */
    const edge = (s: number) => {
      const { right, top, height } = boxes[s];
      const from = Math.round(right * scale);
      const y = Math.round((top + height / 2) * scale);
      return Array.from({ length: Math.round(boxes[s - 1].right * scale) - from }, (_, i) => shot.data[(y * shot.width + from + i) * 4 + 1]);
    };
    // Not the top stone: none takes light from its rim.
    const [first, ...others] = [1, 2, 3].map(edge);
    for (const other of others) {
      expect(other.length).toBe(first.length);
      expect(Math.max(...other.map((v, i) => Math.abs(v - first[i])))).toBeLessThan(4);
    }
  });

  test('with a graphics card, the fill light gets weaker beside a higher stone, also where no shadow falls', async ({ page }) => {
    await pretendGraphicsCard(page);
    // Blank faces. The upper stone lies over the left one of two; the light comes from the lower right.
    const base = seedGame({ faces: [31, 31, 0] });
    await open(page, { ...base, deal: { ...base.deal, positions: [[1, 0, 0], [0, 0, 0], [0, 2, 0]] } });
    await waitLanded(page);
    const shot = await imageData(page, await page.screenshot());
    const scale = shot.width / page.viewportSize()!.width;
    const b = (await stone(page, 2).boundingBox())!;
    const light = (x: number) => {
      const at = (Math.round((b.y + 0.7 * b.width) * scale) * shot.width + Math.round((b.x + x * b.width) * scale)) * 4;
      return shot.data[at] + shot.data[at + 1] + shot.data[at + 2];
    };
    expect(light(0.06), 'beside it').toBeLessThan(light(0.7) - 15);
  });

  test.describe('drawn in parts', () => {
    // A small screen: without a graphics card, every picture takes long.
    test.use({ viewport: { width: 320, height: 400 }, deviceScaleFactor: 1 });

    test('while and after stones move, the picture is the same as one that is drawn as a whole', async ({ page }) => {
      await pretendGraphicsCard(page);
      const pile = (x: number, y: number, height: number) => Array.from({ length: height }, (_, z): Position => [z, x, y]);
      const positions: Position[] = [...pile(0, 0, 3), ...pile(2, 0, 2), ...pile(4, 1, 3), ...pile(0, 2, 1), ...pile(2, 2, 2)];
      const base = seedGame({ faces: positions.map((_, i) => (i === 2 || i === 7 ? 5 : i + 6)), upsideDown: [7] });
      await open(page, { ...base, deal: { ...base.deal, positions } });
      await waitLanded(page);

      /** The canvas once it no longer changes. */
      const settled = async () => {
        const read = () => page.locator('.table canvas').evaluate((el) => (el as HTMLCanvasElement).toDataURL());
        let [last, now] = ['', await read()];
        while (last !== now) {
          await page.waitForTimeout(250);
          [last, now] = [now, await read()];
        }
        return imageData(page, Buffer.from(now.split(',')[1], 'base64'));
      };
      const checkWhole = async (what: string) => {
        const inParts = await settled();
        // A new graphics context has nothing yet, so everything is drawn anew.
        await page.locator('.table canvas').evaluate(async (el) => {
          const lose = (el as HTMLCanvasElement).getContext('webgl2')!.getExtension('WEBGL_lose_context')!;
          const event = (name: string) => new Promise((resolve) => el.addEventListener(name, resolve, { once: true }));
          const lost = event('webglcontextlost');
          lose.loseContext();
          await lost;
          await new Promise((resolve) => setTimeout(resolve));
          const restored = event('webglcontextrestored');
          lose.restoreContext();
          await restored;
        });
        const whole = await settled();
        expect(whole.data.some((v) => v > 200), 'something is drawn').toBe(true);
        expect(inParts.data.reduce((most, v, i) => Math.max(most, Math.abs(v - whole.data[i])), 0), what).toBeLessThanOrEqual(1);
      };

      const from = await centre(stone(page, 2));
      const press = await pointerDown(page, from);
      for (let i = 1; i <= 8; i++) await press.move({ x: from.x + 10 * i, y: from.y + 8 * i });
      await checkWhole('while a stone is held aside');
      await press.up();
      await waitLanded(page);
      await checkWhole('after it is back');
      await tap(stone(page, 7));
      await waitLanded(page);
      await checkWhole('after a flip');
      await tap(stone(page, 7));
      await tap(stone(page, 2));
      await expect(page.locator('.table-host .stone')).toHaveCount(positions.length - 2);
      await waitLanded(page);
      await checkWhole('after a pair is gone');
    });
  });
});

test.describe('upside-down switch', () => {
  test('off, a new Hard game has no stone showing its back, and it stays off after a reload', async ({ page }) => {
    await open(page);
    const toggle = page.getByRole('switch', { name: 'Upside-down stones' });
    await expect(toggle).toBeChecked();
    // The input is 1 px and hidden under its track, so the label is clicked.
    await page.locator('.switch', { hasText: 'Upside-down stones' }).click();
    await expect(toggle).not.toBeChecked();
    await page.reload();
    await expect(toggle).not.toBeChecked();

    await level(page, 'Hard').click();
    await expect(liveStones(page)).toHaveCount(120);
    await expect(page.locator('.table-host .stone[data-side="back"]')).toHaveCount(0);
    expect((await readGame(page))?.deal.upsideDown.some(Boolean)).toBe(false);

    await page.reload();
    await expect(liveStones(page)).toHaveCount(120);
    await expect(page.locator('.table-host .stone[data-side="back"]')).toHaveCount(0);
  });
});
