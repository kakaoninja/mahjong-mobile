import type { Page } from '@playwright/test';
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
  liveStones,
  open,
  openShelf,
  pointerDown,
  readGame,
  readStats,
  seedGame,
  type Seed,
  snapshot,
  statsWith,
  stone,
  tap,
  tapAt,
  test,
  waitLanded,
  waitTapGap,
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
      expect(slot.x - face.x).toBeCloseTo(face.width * 0.09, 1);
      expect(slot.y - face.y).toBeCloseTo(face.width * 0.09, 1);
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
      await open(page, seedGame({ ...seed, faces: [...seed.faces] } as Seed));
      // Records the stone's place on every frame, from before the tap until well after the animation.
      // It ends at its own open slot, one layer higher if it makes a pair, before it moves on to its partner.
      const frames = page.evaluate(
        ([s, slotNumbers, off]) =>
          new Promise<{ start: number; end: number; ys: number[] }>((resolve) => {
            const el = document.querySelector(`.table-host [data-stone="${s}"]`)!;
            const rects = slotNumbers.map((i) => document.querySelector(`[data-slot="${i}"]`)!.getBoundingClientRect());
            const end = {
              // The slot marks the stone's base, one stone edge right of and below its face.
              x: rects.reduce((sum, r) => sum + r.x - r.width * off, 0) / rects.length,
              y: rects.reduce((sum, r) => sum + r.y - r.width * off, 0) / rects.length,
            };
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
        [tapped, slots, name === 'with no partner' ? 0.09 : 0.18] as const,
      );
      await tap(page.locator(`.table-host [data-stone="${tapped}"]`));
      const { start, end, ys } = await frames;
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
      await tap(page.locator('.table-host [data-stone="1"]'));
      // Stops both stones at fixed times, so that the check does not depend on the frame rate.
      const at = (ms: number) =>
        page.evaluate(([ms, tappedSlot]) => {
          const width = document.querySelector('[data-slot="0"]')!.getBoundingClientRect().width;
          // The slot marks the stone's base, one stone edge right of its face. The pair ends one layer higher, as far to the left again.
          const slot = (i: number) => document.querySelector(`[data-slot="${i}"]`)!.getBoundingClientRect().x - width * 0.18;
          const slotTop = document.querySelector('[data-slot="0"]')!.getBoundingClientRect().y - width * 0.18;
          const [partner, tapped] = [0, 1].map((s) => {
            const el = document.querySelector(`.table-host [data-stone="${s}"]`)!;
            for (const a of el.getAnimations()) {
              a.pause();
              a.currentTime = ms;
            }
            const { x, y } = el.getBoundingClientRect();
            return { x, y, opacity: Number(getComputedStyle(el).opacity) };
          });
          return {
            partnerOff: Math.abs(partner.x - slot(0)),
            tappedOff: Math.abs(tapped.x - slot(tappedSlot)),
            gap: (tapped.x - partner.x) / width - 1,
            // How far the stones are below the raised layer, in stone widths.
            low: [partner.y, tapped.y].map((y) => (y - slotTop) / width),
            opacity: [partner.opacity, tapped.opacity],
          };
        }, [ms, holder.length] as const);
      expect((await at(0)).low[0], 'the partner starts in the layer of the holder').toBeCloseTo(0.09, 2);
      expect((await at(glide / 2)).low[0], 'and rises during the glide').toBeCloseTo(0.045, 2);
      const own = await at(glide);
      for (const y of own.low) expect(y, 'both are one layer higher').toBeCloseTo(0, 2);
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

  test('a short press that moves at most half a stone is a tap, a longer or a wider one a peek', async ({ page }) => {
    await open(page, seedGame({ faces: [0, 1, 2, 3], spread: true }));
    // Presses stone s, moves it by `way` stone widths, rests for `ms` and releases. Returns whether the stone moved before the release.
    const press = async (s: number, way: number, ms: number) => {
      const at = await centre(stone(page, s));
      return page.evaluate(
        async ({ s, at, way, ms }) => {
          const root = document.querySelector<HTMLElement>('.table')!;
          root.setPointerCapture = () => {};
          const el = root.querySelector<HTMLElement>(`[data-stone="${s}"]`)!;
          const before = el.style.transform;
          const y = at.y - way * el.offsetWidth;
          const fire = (type: string, clientY: number) =>
            el.dispatchEvent(new PointerEvent(type, { bubbles: true, pointerId: 1, button: 0, clientX: at.x, clientY }));
          fire('pointerdown', at.y);
          fire('pointermove', y);
          if (ms > 0) await new Promise((r) => setTimeout(r, ms));
          const moved = el.style.transform !== before;
          fire('pointerup', y);
          return moved;
        },
        { s, at, way, ms },
      );
    };
    expect(await press(1, 0.6, 0), 'wide').toBe(true);
    expect(await press(2, 0.4, 250), 'long, though the finger rests').toBe(true);
    expect((await readGame(page))?.holder).toEqual([]);
    expect(await press(0, 0.4, 0), 'short').toBe(false);
    expect((await readGame(page))?.holder).toEqual([0]);
  });

  test('a second stone to the holder within 150 ms is ignored, one after 150 ms registers', async ({ page }) => {
    await open(page, seedGame({ faces: [0, 1, 2, 3], spread: true }));
    const a = await centre(stone(page, 0));
    const b = await centre(stone(page, 3));
    // Raw taps, without the wait that tapAt does, so that the second one is within the gap.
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

    await tapAt(page, b.x, b.y);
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
    await waitLanded(page);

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
  test('stones do not shift when the fall begins', async ({ page }) => {
    // Holds back the animations of the fall. startFall() then starts them, frozen at their first frame.
    await page.addInitScript(() => {
      const animate = Element.prototype.animate;
      const held: (() => void)[] = [];
      Element.prototype.animate = function (frames, options) {
        const { duration, fill } = options as KeyframeAnimationOptions;
        if (fill !== 'forwards' || (duration !== 800 && duration !== 150)) return animate.call(this, frames, options);
        held.push(() => {
          const a = animate.call(this, frames, { ...(options as KeyframeAnimationOptions), delay: 0 });
          a.pause();
          a.currentTime = 0;
        });
        return {} as Animation;
      };
      (window as unknown as { startFall(): number }).startFall = () => held.splice(0).map((start) => start()).length;
    });
    await open(page, seedGame({ faces: [0, 1, 2, 3, 4, 5, 6, 7], holder: [0, 1, 2] }));
    await tap(stone(page, 3));
    await expect(holderStones(page)).toHaveCount(4);
    await waitLanded(page);
    await page.addStyleTag({ content: '.result { display: none !important; }' });

    const before = await page.screenshot();
    // Three for each of the 8 stones: the stone, its shadow and its outline.
    expect(await page.evaluate(() => (window as unknown as { startFall(): number }).startFall())).toBe(24);
    const after = await page.screenshot();
    const largest = await page.evaluate(
      async (shots) => {
        const [a, b] = await Promise.all(
          shots.map(async (shot) => {
            const img = new Image();
            img.src = `data:image/png;base64,${shot}`;
            await img.decode();
            const ctx = new OffscreenCanvas(img.width, img.height).getContext('2d')!;
            ctx.drawImage(img, 0, 0);
            return ctx.getImageData(0, 0, img.width, img.height).data;
          }),
        );
        return a.reduce((max, v, i) => Math.max(max, Math.abs(v - b[i])), 0);
      },
      [before.toString('base64'), after.toString('base64')],
    );
    // Rounding while blending may change a colour by a hair. A shift by a part of a pixel changes it by 30 and more.
    expect(largest, 'largest change of a colour').toBeLessThan(8);
  });

  test('stones fly in from off the screen in an order that never needs a blocked spot, and a reload shows them at once', async ({ page }) => {
    await openShelf(page);
    // Read in the same task as the click, before the first stone moves.
    const { delays, visible } = await page.evaluate(() => {
      document.querySelector<HTMLElement>('[data-level="extreme"]')!.click();
      const delays: number[] = [];
      let visible = 0;
      for (const el of document.querySelectorAll<HTMLElement>('.table-host .stone')) {
        delays[Number(el.dataset.stone)] = el.getAnimations()[0].effect!.getTiming().delay!;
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
    expect(await page.$$eval('.table-host .stone', (els) => els.filter((el) => el.getAnimations().length > 0).length)).toBe(0);
  });

  test('once landed, every stone has the same shades as after a reload', async ({ page }) => {
    await openShelf(page);
    // The shades are drawn a few stones at a time during the flight, so none may be left out.
    const shades = () =>
      page.$$eval('.table-host .stone, .table-host .soft, .table-host .shade', (els) =>
        els.map((el) => ['--dark-top', '--dark', '--crease', '--ring', 'clip-path', 'box-shadow'].map((name) => (el as HTMLElement).style.getPropertyValue(name)).join('|')),
      );
    await page.click('[data-level="extreme"]');
    await page.waitForFunction(() => document.getAnimations().length === 0);
    const landed = await shades();
    await page.reload();
    await expect(liveStones(page)).toHaveCount(144);
    expect(landed).toEqual(await shades());
  });

  test('taps and drags do nothing until the last stone has landed', async ({ page }) => {
    await openShelf(page);
    await level(page, 'Easy').click();
    const game = (await readGame(page))!;
    const first = game.deal.solution[0];
    // Where the stone will lie, without its flight.
    const at = await stone(page, first).evaluate((el) => {
      const m = new DOMMatrixReadOnly(getComputedStyle(el).transform);
      const root = document.querySelector('.table')!.getBoundingClientRect();
      return { x: root.left + m.e + el.clientWidth / 2, y: root.top + m.f + el.clientHeight / 2 };
    });
    for (let i = 0; i < 2; i++) {
      await tapAt(page, at.x, at.y);
      await drag(page, at, 40, 40);
    }
    // The checks above only count while stones still fly.
    expect(await page.$$eval('.table-host .stone', (els) => els.some((el) => el.getAnimations().length > 0))).toBe(true);
    expect(await readGame(page)).toEqual(game);
    await waitLanded(page);
    await tap(stone(page, first));
    await expect.poll(() => readGame(page)).not.toEqual(game);
  });

  for (const kind of ['start', 'end'] as const) {
    test(`in the ${kind} animation stones and shadows keep their z level, and each shadow stays on its stone`, async ({ page }) => {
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
      const seen = await page.evaluate(() => {
        const stones = [...document.querySelectorAll<HTMLElement>('.table-host .stone')];
        const shadows = stones.map((el) => el.previousElementSibling as HTMLElement);
        const all = document.getAnimations();
        for (const a of all) a.pause();
        const end = Math.max(...all.map((a) => Number(a.effect!.getComputedTiming().endTime)));
        const z = () => [...stones, ...shadows].map((el) => getComputedStyle(el).zIndex).join();
        const rest = [...stones, ...shadows].map((el) => el.style.zIndex).join();
        let levels = true;
        let apart = 0;
        let moving = 0;
        let jump = 0;
        let last: number[] | null = null;
        for (let t = 0; t < end + 10; t += 10) {
          for (const a of all) a.currentTime = t;
          if (z() !== rest) levels = false;
          stones.forEach((el, i) => {
            const a = el.getBoundingClientRect();
            const b = shadows[i].getBoundingClientRect();
            apart = Math.max(apart, Math.abs(a.left - b.left), Math.abs(a.top - b.top));
            if (getComputedStyle(el).translate !== 'none') moving++;
          });
          const tight = shadows.map((el) => Number(getComputedStyle(el.querySelector('.tight')!).opacity));
          if (last) for (let i = 0; i < tight.length; i++) jump = Math.max(jump, Math.abs(tight[i] - last[i]));
          last = tight;
        }
        return { levels, apart, moving: moving > 0, jump, last: [...new Set(last)] };
      });
      expect(seen.moving).toBe(true);
      expect(seen.levels, 'z levels as at rest').toBe(true);
      expect(seen.apart, 'px between a stone and its shadow').toBeLessThan(0.1);
      // The dark outline and the tight shadow fade; nothing is switched on or off at once.
      expect(seen.jump).toBeLessThan(0.1);
      expect(seen.last).toEqual([kind === 'end' ? 0 : 1]);
    });
  }

  test('two stones from the board glide at the same speed, and the nearer one waits for the other', async ({ page }) => {
    await open(page, seedGame({ faces: [5, 1, 2, 5], upsideDown: [0], flipped: 0, spread: true }));
    const own = [await glideMs(page, 3, 0, true), await glideMs(page, 0, 1, true)];
    expect(Math.abs(own[0] - own[1])).toBeGreaterThan(10);
    await tap(stone(page, 3));
    const place = (ms: number) =>
      page.evaluate((ms) => {
        const slots = [0, 1].map((i) => document.querySelector(`[data-slot="${i}"]`)!.getBoundingClientRect());
        return [3, 0].map((s, i) => {
          const el = document.querySelector(`.table-host [data-stone="${s}"]`)!;
          for (const a of el.getAnimations()) {
            a.pause();
            a.currentTime = ms;
          }
          const box = el.getBoundingClientRect();
          return Math.hypot(box.x + 0.18 * box.width - slots[i].x, box.y + 0.18 * box.width - slots[i].y);
        });
      }, ms);
    const [near, far] = own[0] < own[1] ? [0, 1] : [1, 0];
    const first = await place(own[near]);
    expect(first[near]).toBeLessThan(1);
    expect(first[far]).toBeGreaterThan(1);
    for (const off of await place(own[far])) expect(off).toBeLessThan(1);
  });

  test('a stone on its way to the holder does not stop when a pair is made', async ({ page }) => {
    await open(page, seedGame({ faces: [5, 1, 2, 5], holder: [0], spread: true }));
    await tap(stone(page, 1));
    // Holds the glide halfway, so that it is certainly under way when the pair is tapped.
    await stone(page, 1).evaluate((el) => {
      for (const a of el.getAnimations()) {
        a.pause();
        a.currentTime = Number(a.effect!.getComputedTiming().duration) / 2;
      }
    });
    await tap(stone(page, 3));
    const delay = await stone(page, 1).evaluate((el) => el.getAnimations().map((a) => a.effect!.getComputedTiming().delay));
    expect(delay).toEqual([0]);
  });

  test('a stone keeps one z level for its whole glide to the holder', async ({ page }) => {
    await open(page, seedGame({ faces: [0, 1, 2], spread: true }));
    await tap(stone(page, 0));
    const levels = await stone(page, 0).evaluate(async (el) => {
      const seen = new Set<string>();
      const start = performance.now();
      while (performance.now() - start < 400) {
        seen.add(`${getComputedStyle(el).zIndex}/${getComputedStyle(el.previousElementSibling!).zIndex}`);
        await new Promise(requestAnimationFrame);
      }
      return [...seen];
    });
    // One level for the whole glide: the stone's own and its shadow's, one below, both above a stone in the highest layer of any board.
    expect(levels).toHaveLength(1);
    const [own, shadow] = levels[0].split('/').map(Number);
    expect(shadow).toBe(own - 1);
    expect(shadow).toBeGreaterThan(6 * 1000);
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
    await expect(creditLinks).toHaveCount(4);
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

/** Samples the 3D stone and its shadow on every frame of its flip: the centre of both, and the width of the side that shows, in stone widths. */
async function sampleFlip(page: Page, s: number, act: () => Promise<void>) {
  const samples = page.evaluate(
    (s) =>
      new Promise<{ stone: [number, number][]; shadow: number[]; wall: number[] }>((resolve) => {
        const out = { stone: [] as [number, number][], shadow: [] as number[], wall: [] as number[] };
        const t0 = performance.now();
        const step = () => {
          const el = document.querySelector<HTMLElement>(`.table-host [data-stone="${s}"]`);
          const parts = el ? [...el.querySelectorAll('.lid, .wall')].map((x) => x.getBoundingClientRect()) : [];
          if (el && parts.length > 0) {
            const box = el.getBoundingClientRect();
            const mid = (a: number[], b: number[]) => (Math.min(...a) + Math.max(...b)) / 2;
            // Relative to the middle between face and back, half an edge (0.045 widths) right of and below the centre of the face.
            out.stone.push([
              mid(parts.map((r) => r.left), parts.map((r) => r.right)) - (box.x + box.width / 2 + 0.045 * box.width),
              mid(parts.map((r) => r.top), parts.map((r) => r.bottom)) - (box.y + box.height / 2 + 0.045 * box.width),
            ]);
            const cast = el.previousElementSibling!.querySelector('.cast')!.getBoundingClientRect();
            out.shadow.push(cast.x + cast.width / 2 - (box.x + box.width / 2));
            out.wall.push(el.querySelector('.wall')!.getBoundingClientRect().width / box.width);
          } else if (out.stone.length > 0) return resolve(out);
          if (performance.now() - t0 > 2000) return resolve(out);
          requestAnimationFrame(step);
        };
        requestAnimationFrame(step);
      }),
    s,
  );
  await act();
  return samples;
}

function checkFlip({ stone, shadow, wall }: Awaited<ReturnType<typeof sampleFlip>>) {
  expect(stone.length, 'frames sampled during the flip').toBeGreaterThanOrEqual(5);
  for (const [x, y] of stone) expect(Math.hypot(x, y), 'the stone turns around its centre').toBeLessThan(1);
  for (const x of shadow) expect(Math.abs(x)).toBeLessThan(0.5);
  expect(Math.max(...wall), 'the side shows').toBeGreaterThan(0.15);
  expect(Math.max(...wall), 'but stays slim').toBeLessThan(0.3);
}

test.describe('animations', () => {
  test('a flipping stone turns around its centre and shows its side, and its shadow stays under it', async ({ page }) => {
    await open(page, seedGame({ faces: [0, 5, 6], upsideDown: [1], spread: true }));
    const samples = await sampleFlip(page, 1, () => tap(stone(page, 1)));
    await expect(stone(page, 1)).toHaveAttribute('data-side', 'face');
    checkFlip(samples);
  });

  test('a stone flipped as part of a pair turns around its centre and shows its side, and its shadow stays under it', async ({ page }) => {
    await open(page, seedGame({ faces: [5, 5, 6], holder: [0], upsideDown: [1], spread: true }));
    const samples = await sampleFlip(page, 1, () => tap(stone(page, 1)));
    await expect(liveStones(page)).toHaveCount(1);
    checkFlip(samples);
  });

  test('a released stone glides back over all others, then has its normal z-index again', async ({ page }) => {
    await open(page, seedGame({ faces: [0, 1, 2, 3, 4], spread: true }));
    // Stone 1 sits at x = 4 on the bottom layer, so its normal z-index is 4 and its shadow's is -1.
    const target = stone(page, 1);
    const start = await centre(target);
    const press = await pointerDown(page, start);
    for (let i = 1; i <= 6; i++) await press.move({ x: start.x, y: start.y - (120 * i) / 6 });
    await press.up();
    const layers = () =>
      target.evaluate((el) => ({
        z: Number(getComputedStyle(el).zIndex),
        shadowZ: Number(getComputedStyle(el.previousElementSibling!).zIndex),
        others: Math.max(...[...document.querySelectorAll('.stone[data-place]')].filter((o) => o !== el).map((o) => Number(getComputedStyle(o).zIndex))),
        gliding: el.getAnimations().some((a) => a instanceof CSSTransition),
      }));
    const during = await layers();
    expect(during.gliding, 'the glide is still running').toBe(true);
    expect(during.z).toBeGreaterThan(during.others);
    expect(during.shadowZ, 'the shadow is in its own layer at once').toBe(-1);
    await expect.poll(layers).toMatchObject({ z: 4, shadowZ: -1, gliding: false });
  });

  test('a released stone is back in its layer by the time it is in its place', async ({ page }) => {
    await open(page, seedGame({ faces: [0, 1, 2, 3, 4], spread: true }));
    const target = stone(page, 1);
    const start = await centre(target);
    const press = await pointerDown(page, start);
    await press.move({ x: start.x, y: start.y - 30 });
    await press.move({ x: start.x, y: start.y - 60 });
    await expect.poll(async () => Math.abs((await centre(target)).y - (start.y - 60))).toBeLessThan(1);
    const frames = target.evaluate(
      (el) =>
        new Promise<{ y: number; raised: boolean }[]>((done) => {
          const seen: { y: number; raised: boolean }[] = [];
          const look = () => {
            seen.push({ y: el.getBoundingClientRect().y, raised: getComputedStyle(el).zIndex !== '4' });
            const still = seen.slice(-10);
            if (still.length === 10 && still.every((f) => !f.raised && f.y === still[0].y)) done(seen);
            else requestAnimationFrame(look);
          };
          look();
        }),
    );
    await press.up();
    const seen = await frames;
    const inPlace = seen.map((f) => Math.abs(f.y - seen[seen.length - 1].y) < 1);
    expect(seen[1].raised && !inPlace[1], 'it glides above the others first').toBe(true);
    // This looks before the app does in the same frame, so it may see the stone raised once more.
    expect(seen.filter((f, i) => f.raised && inPlace[i]).length, 'frames in its place, but still raised').toBeLessThanOrEqual(1);
  });

  test('after a pair is gone, there is one shadow for every stone', async ({ page }) => {
    await open(page, seedGame({ faces: [5, 5, 6], spread: true }));
    await tap(stone(page, 0));
    await tap(stone(page, 1));
    await expect(holderStones(page)).toHaveCount(0);
    await expect(page.locator('.stone.fading')).toHaveCount(0);
    await expect(page.locator('.table-host .stone')).toHaveCount(1);
    await expect(page.locator('.table-host .shadow')).toHaveCount(1);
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

test('an upper stone shades the faces beside it; the sides darken downwards in one gradient, the same in a whole layer', async ({ page }) => {
  // A stack of three beside a single stone.
  const row = seedGame({ faces: [0, 0, 1, 1], mode: 'classic' });
  const game = { ...row, deal: { ...row.deal, positions: [[0, 0, 0], [1, 0, 0], [2, 0, 0], [0, 2, 0]] as const } };
  await open(page, game);
  await expect(liveStones(page)).toHaveCount(4);
  const shot = (await page.screenshot()).toString('base64');
  const { sides, near, clear } = await page.evaluate(async (shot) => {
    const img = new Image();
    img.src = `data:image/png;base64,${shot}`;
    await img.decode();
    const canvas = document.createElement('canvas');
    [canvas.width, canvas.height] = [img.width, img.height];
    const ctx = canvas.getContext('2d')!;
    ctx.drawImage(img, 0, 0);
    const scale = img.width / innerWidth;
    /** The red value at a point of the page. */
    const at = (x: number, y: number) => ctx.getImageData(Math.round(x * scale), Math.round(y * scale), 1, 1).data[0];
    const box = (s: number) => document.querySelector(`.table-host .stone[data-stone="${s}"]`)!.getBoundingClientRect();
    const single = box(3);
    // Down across the bottom side of each stone, from the top one, clear of the outline of the stone above.
    const sides = [2, 1, 0, 3].map((s) => [0.03, 0.045, 0.06, 0.075].map((d) => at(box(s).x + box(s).width / 2, box(s).bottom + d * box(s).width)));
    const y = single.y + single.height / 2;
    return { sides, near: at(single.x + 4, y), clear: at(single.right - 4, y) };
  }, shot);
  // One step of rounding is not a gradient.
  expect(Math.max(...sides[0]) - Math.min(...sides[0])).toBeLessThanOrEqual(1);
  for (const side of sides.slice(1)) {
    for (let i = 1; i < side.length; i++) expect(side[i]).toBeLessThanOrEqual(side[i - 1]);
    expect(side[0] - side[side.length - 1]).toBeGreaterThan(5);
  }
  expect(sides[1][3]).toBeGreaterThan(sides[2][3]);
  // The single stone lies in the lowest layer too.
  sides[2].forEach((red, i) => expect(Math.abs(red - sides[3][i])).toBeLessThanOrEqual(1));
  expect(clear - near).toBeGreaterThan(5);
});

test('the shadow beside a stone climbs up its side from the ground, but not where the side goes on in that of a stone below', async ({ page }) => {
  // A pile of two alone, and a stone half a stone down on two others: the upper half of its right side stands on the face of a fourth one, the lower half is flush.
  const positions = [[0, 0, 0], [1, 0, 0], [0, 4, 0], [0, 4, 2], [0, 6, 0], [1, 4, 1]] as const;
  const row = seedGame({ faces: [0, 0, 1, 1, 2, 2], mode: 'classic' });
  await open(page, { ...row, deal: { ...row.deal, positions } });
  await expect(liveStones(page)).toHaveCount(6);
  const shot = (await page.screenshot()).toString('base64');
  const [table, flush, half] = await page.evaluate(async (shot) => {
    const img = new Image();
    img.src = `data:image/png;base64,${shot}`;
    await img.decode();
    const canvas = document.createElement('canvas');
    [canvas.width, canvas.height] = [img.width, img.height];
    const ctx = canvas.getContext('2d')!;
    ctx.drawImage(img, 0, 0);
    const scale = img.width / innerWidth;
    const at = (x: number, y: number) => ctx.getImageData(Math.round(x * scale), Math.round(y * scale), 1, 1).data[0];
    // How much darker each side is just above its outline than near the face. The side is 0.09 stone widths wide.
    return [0, 1, 5].map((s) => {
      const { left, top, right, bottom, width, height } = document.querySelector(`.table-host .stone[data-stone="${s}"]`)!.getBoundingClientRect();
      const across = (y: number) => at(right + 0.02 * width, y) - at(right + 0.09 * width - 2, y);
      return { upper: across(top + 0.3 * height), lower: across(top + 0.8 * height), bottom: at(left + width / 2, bottom + 0.02 * width) - at(left + width / 2, bottom + 0.09 * width - 2) };
    });
  }, shot);
  for (const drop of [half.upper, half.bottom]) expect(drop).toBeGreaterThan(15);
  // The sides of the lower layer darken by up to 28 on their own.
  for (const drop of [table.upper, table.lower, table.bottom]) expect(drop).toBeGreaterThan(32);
  for (const drop of [flush.upper, flush.lower, flush.bottom, half.lower]) expect(Math.abs(drop)).toBeLessThanOrEqual(1);
});

test('on the ground, the dark line of a stone is the last pixel of its side, and only shadow lies beyond it', async ({ page }) => {
  const row = seedGame({ faces: [0, 0, 1, 1, 2, 2], mode: 'classic' });
  // A stone in the middle of four others, so faces lie beside both of its sides.
  const positions = [[0, 0, 0], [0, 2, 0], [0, 0, 2], [0, 2, 2], [1, 1, 1], [0, 6, 0]] as const;
  await open(page, { ...row, deal: { ...row.deal, positions } });
  await expect(liveStones(page)).toHaveCount(6);
  const shot = (await page.screenshot()).toString('base64');
  const edges = await page.evaluate(async (shot) => {
    const img = new Image();
    img.src = `data:image/png;base64,${shot}`;
    await img.decode();
    const canvas = document.createElement('canvas');
    [canvas.width, canvas.height] = [img.width, img.height];
    const ctx = canvas.getContext('2d')!;
    ctx.drawImage(img, 0, 0);
    const scale = img.width / innerWidth;
    const { left, top, right, bottom, width } = document.querySelector('.table-host .stone[data-stone="4"]')!.getBoundingClientRect();
    const edge = Math.ceil(0.09 * width * scale - 0.01);
    const at = (x: number, y: number) => {
      const [red, , blue] = ctx.getImageData(Math.round(x), Math.round(y), 1, 1).data;
      return { red, tint: blue / red };
    };
    const line = Math.round(scale);
    // The last pixel of the side, the one before the line, and the first one beyond the side.
    return [
      [-1, -1 - line, 0].map((d) => at(right * scale + edge + d, (top + 0.35 * width) * scale)),
      [-1, -1 - line, 0].map((d) => at((left + 0.35 * width) * scale, bottom * scale + edge + d)),
    ];
  }, shot);
  for (const [last, before, beyond] of edges) {
    expect(before.red - last.red).toBeGreaterThan(10);
    expect(beyond.red).toBeGreaterThan(last.red);
    // The side is brown, the shaded ivory nearly grey.
    expect(last.tint).toBeLessThan(0.75);
    expect(beyond.tint).toBeGreaterThan(0.85);
  }
});

test('the shade between two piles runs on down their sides along the slant', async ({ page }) => {
  // Two piles of three, one in front of the other.
  const positions = [[0, 0], [0, 2]].flatMap(([x, y]) => [0, 1, 2].map((z) => [z, x, y] as const));
  const row = seedGame({ faces: [0, 0, 1, 1, 2, 2], mode: 'classic' });
  await open(page, { ...row, deal: { ...row.deal, positions } });
  await expect(liveStones(page)).toHaveCount(6);
  const shot = (await page.screenshot()).toString('base64');
  const sides = await page.evaluate(async (shot) => {
    const img = new Image();
    img.src = `data:image/png;base64,${shot}`;
    await img.decode();
    const canvas = document.createElement('canvas');
    [canvas.width, canvas.height] = [img.width, img.height];
    const ctx = canvas.getContext('2d')!;
    ctx.drawImage(img, 0, 0);
    const scale = img.width / innerWidth;
    const at = (x: number, y: number) => ctx.getImageData(Math.round(x * scale), Math.round(y * scale), 1, 1).data[0];
    const box = (s: number) => document.querySelector(`.table-host .stone[data-stone="${s}"]`)!.getBoundingClientRect();
    // The right side of each stone of the pile behind, near its lower end and further up.
    return [2, 1, 0].map((s) => {
      const { right, bottom, width } = box(s);
      const x = right + 0.045 * width;
      return { near: at(x, bottom - 0.035 * width), clear: at(x, bottom - 0.4 * width) };
    });
  }, shot);
  for (const { near, clear } of sides) expect(clear - near).toBeGreaterThan(10);
});

test('only stones that meet others of their layer have shaded corners, and the shade goes with those', async ({ page }) => {
  // Two stones in a column, two more in another, and two single ones.
  const column = seedGame({ faces: [0, 0, 1, 1, 2, 2], mode: 'classic' });
  const positions = [[0, 0, 0], [0, 0, 2], [0, 6, 0], [0, 6, 2], [0, 10, 0], [0, 14, 0]] as const;
  await open(page, { ...column, deal: { ...column.deal, positions } });
  await expect(liveStones(page)).toHaveCount(6);
  const shaded = () =>
    liveStones(page).evaluateAll((els) =>
      els.filter((el) => getComputedStyle(el.querySelector('.body')!, '::before').backgroundImage !== 'none').map((el) => (el as HTMLElement).dataset.stone),
    );
  expect((await shaded()).sort()).toEqual(['0', '1', '2', '3']);
  await page.locator('.table-host .stone[data-stone="2"]').click();
  await page.locator('.table-host .stone[data-stone="3"]').click();
  await expect(liveStones(page)).toHaveCount(4);
  expect((await shaded()).sort()).toEqual(['0', '1']);
});

test('where two stones meet diagonally, the corner of the upper left one is shaded, but not inside a block of four', async ({ page }) => {
  // Two piles of two that meet diagonally, and a block of four.
  const row = seedGame({ faces: [0, 0, 1, 1, 2, 2, 3, 3], mode: 'classic' });
  const piles = [[0, 0, 0], [1, 0, 0], [0, 2, 2], [1, 2, 2]] as const;
  const block = [[0, 6, 0], [0, 8, 0], [0, 6, 2], [0, 8, 2]] as const;
  await open(page, { ...row, deal: { ...row.deal, positions: [...piles, ...block] } });
  await expect(liveStones(page)).toHaveCount(8);
  const bands = await liveStones(page).evaluateAll((els) =>
    Object.fromEntries(els.map((el) => [(el as HTMLElement).dataset.stone, (el as HTMLElement).style.getPropertyValue('--crease').split('linear-gradient').length - 1])),
  );
  expect([bands[0], bands[1], bands[2], bands[3]]).toEqual([1, 1, 0, 0]);
  // Nothing follows the edge of the other stone.
  await expect(page.locator('.table-host .stone .shade')).toHaveCount(0);
});

test('the sides and soft shadows of all stones share a few pictures, drawn anew for another stone size', async ({ page }) => {
  const row = seedGame({ faces: [0, 0, 1, 1], mode: 'classic', selected: 3 });
  await open(page, { ...row, deal: { ...row.deal, positions: [[0, 0, 0], [1, 0, 0], [0, 4, 0], [0, 8, 0]] } });
  const pictured = page.locator('.table-host.pictured, .table-host .pictured');
  await expect(pictured).toHaveCount(1);
  const sides = () => liveStones(page).evaluateAll((els) => els.map((el) => getComputedStyle(el.querySelector('.side')!).backgroundImage));
  const [low, top, alone, selected] = await sides();
  for (const side of [low, top, selected]) expect(side).toContain('url("data:image/png');
  // One for each layer, and one for the selected stone.
  expect(alone).toBe(low);
  expect(new Set([low, top, selected]).size).toBe(3);
  const shadows = await page.locator('.table-host .soft').evaluateAll((els) => els.map((el) => [getComputedStyle(el).boxShadow, getComputedStyle(el, '::before').backgroundImage.slice(0, 10)].join()));
  expect(new Set(shadows)).toEqual(new Set(['none,url("data:']));
  await page.setViewportSize({ width: 300, height: 500 });
  await expect.poll(async () => (await sides())[1].startsWith('url') && (await sides())[1] !== top).toBe(true);
});

test('a higher pile that meets another one diagonally throws its shadow on all layers of it', async ({ page }) => {
  const row = seedGame({ faces: [0, 0, 1, 1, 2, 2], mode: 'classic' });
  const piles = [[0, 0, 0], [1, 0, 0], [0, 2, 2], [1, 2, 2], [2, 2, 2]] as const;
  await open(page, { ...row, deal: { ...row.deal, positions: [...piles, [0, 8, 0]] } });
  await expect(liveStones(page)).toHaveCount(6);
  // The top one has the real shadow.
  const shaded = await liveStones(page).evaluateAll((els) => els.filter((el) => el.querySelector('.shade')).map((el) => (el as HTMLElement).dataset.stone));
  expect(shaded).toEqual(['0']);
});

test('a selected stone keeps the shades of its neighbours: the shadow of a higher one, a shade on its side, and shaded corners', async ({ page }) => {
  // A stone with a pile of two at its left, and one level with it in front.
  const row = seedGame({ faces: [0, 0, 1, 1], mode: 'classic', selected: 2 });
  await open(page, { ...row, deal: { ...row.deal, positions: [[0, 0, 0], [1, 0, 0], [0, 2, 0], [0, 2, 2]] } });
  await expect(liveStones(page)).toHaveCount(4);
  const shades = () =>
    liveStones(page).evaluateAll((els) =>
      els
        .filter((el) => el.querySelector('.shade'))
        .map((el) => [(el as HTMLElement).dataset.stone, el.querySelectorAll('.shade').length]),
    );
  const corners = () => page.locator('.table-host .stone[data-stone="2"] .body').evaluate((el) => getComputedStyle(el, '::before').backgroundImage.split('linear-gradient').length - 1);
  expect((await shades()).sort()).toEqual([['2', 2]]);
  const lifted = await corners();
  expect(lifted).toBeGreaterThan(0);
  // Down again, it lies under the real shadow.
  await tap(page.locator('.table-host .stone[data-stone="2"]'));
  await expect(page.locator('.table-host .stone[data-selected]')).toHaveCount(0);
  expect(await shades()).toEqual([]);
  expect(await corners()).toBe(lifted);
});

test('the corner shade of a selected stone stays down at the height of its neighbours, and does not rise with it', async ({ page }) => {
  // Two piles of two, one in front of the other. The top stone of the pile behind is selected.
  const row = seedGame({ faces: [0, 0, 1, 1], mode: 'classic', selected: 1 });
  await open(page, { ...row, deal: { ...row.deal, positions: [[0, 0, 0], [1, 0, 0], [0, 0, 2], [1, 0, 2]] } });
  await expect(liveStones(page)).toHaveCount(4);
  const { x, y, width, height } = (await page.locator('.table-host .stone[data-stone="1"]').boundingBox())!;
  // The right side at its lower end: how much darker it is than further up, `out` stone widths beside the face.
  const red = async (out: number, up: number) => {
    const shot = await page.screenshot({ clip: { x: Math.round(x + (1 + out) * width), y: Math.round(y + height - up * width), width: 1, height: 1 } });
    return page.evaluate(async (shot) => {
      const bitmap = await createImageBitmap(await (await fetch(`data:image/png;base64,${shot}`)).blob());
      const ctx = new OffscreenCanvas(1, 1).getContext('2d')!;
      ctx.drawImage(bitmap, 0, 0);
      return ctx.getImageData(0, 0, 1, 1).data[0];
    }, shot.toString('base64'));
  };
  // The half that rose above the neighbours has no shade, the half between them has.
  expect((await red(0.015, 0.4)) - (await red(0.015, 0.035))).toBeLessThan(10);
  expect((await red(0.065, 0.4)) - (await red(0.065, 0))).toBeGreaterThan(15);
});

test('one stone of a neighbouring pile shades the sides of a whole pile, and a pile alone gets no shade', async ({ page }) => {
  // A pile of three with another one half a stone further right in front of it, and a pile of two alone.
  const pile = (x: number, y: number, n: number) => Array.from({ length: n }, (_, z) => [z, x, y] as const);
  const row = seedGame({ faces: [0, 0, 1, 1, 2, 2, 3, 3], mode: 'classic' });
  await open(page, { ...row, deal: { ...row.deal, positions: [...pile(0, 0, 3), ...pile(1, 2, 3), ...pile(6, 0, 2)] } });
  await expect(liveStones(page)).toHaveCount(8);
  const shaded = await liveStones(page).evaluateAll((els) =>
    els.filter((el) => el.querySelector('.shade')).map((el) => [(el as HTMLElement).dataset.stone, getComputedStyle(el.querySelector('.shade')!).boxShadow.split('rgba').length - 1]),
  );
  // Each of the three gets the four shadows of one stone.
  expect(shaded.sort()).toEqual([['0', 4], ['1', 4], ['2', 4]]);
});
