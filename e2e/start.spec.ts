import type { Locator, Page } from '@playwright/test';
import type { Still } from '../src/app/still';
import { expect, imageData, liveStones, open, openShelf, readGame, readStats, seedGame, tap, tapAt, test, waitLanded } from './helpers';

/** The start card, with its levels, switches and back choice. */
const card = (page: Page) => page.locator('.choice');
const back = (page: Page, name: string) => card(page).getByRole('radio', { name, exact: true });
const paddingSwitch = (page: Page) => card(page).getByRole('switch', { name: 'Backface padding' });
const modeSwitch = (page: Page) => page.locator('.switch', { hasText: /Shelf mode|Classic mode/ });
const setSwitch = (page: Page) => page.locator('.switch.sets');
const upsideSwitch = (page: Page) => page.locator('.switch', { hasText: 'Upside-down stones' });
const menu = (page: Page) => page.locator('dialog.menu');
const menuPage = (page: Page, name: 'main' | 'theme' | 'credits') => menu(page).locator(`[data-page="${name}"]`);
const menuTheme = (page: Page) => menu(page).locator('[data-open="theme"]');
const openMenu = (page: Page) => page.getByRole('button', { name: 'Menu' }).click();
/** An existing player: only statistics are saved, so the first start picks Shelf mode. */
async function existingPlayer(page: Page, stats: object) {
  await open(page);
  await page.evaluate((stats) => {
    localStorage.removeItem('mahjong.mode');
    localStorage.setItem('mahjong.stats', JSON.stringify(stats));
  }, stats);
  await page.reload();
}
/** A won Classic game of two stones, saved as the running game. */
const winning = () => seedGame({ mode: 'classic', faces: [7, 7] });
/** What a canvas shows, or will in a moment: the app notes it there. */
async function picture(canvas: Locator): Promise<Still> {
  await expect(canvas).toHaveAttribute('data-picture');
  return JSON.parse((await canvas.getAttribute('data-picture'))!) as Still;
}
const scatter = (page: Page) => picture(page.locator('.scatter canvas'));
/** Stone boxes of the scatter on the start screen: x, y, width, height. */
const scatterBoxes = async (page: Page) => {
  const { w, stones } = await scatter(page);
  return stones.map(({ pose }) => [pose.left, pose.top, w, (w * 4) / 3]);
};
/** What is drawn on canvases: `ink` is the alpha in the middle of every stone, `edge` the highest alpha along the outline of the canvas, `middle` the colour in the middle of the first stone. */
const drawn = (canvases: Locator) =>
  canvases.evaluateAll((els) =>
    (els as HTMLCanvasElement[]).map((el) => {
      const { width, height } = el;
      const { w, stones, pixels } = JSON.parse(el.dataset.picture!) as Still & { pixels: number };
      const { data } = el.getContext('2d')!.getImageData(0, 0, width, height);
      const at = (x: number, y: number) => [...data.subarray((y * width + x) * 4, (y * width + x) * 4 + 4)];
      const middles = stones.map(({ pose }) => at(Math.floor((pose.left + w / 2) * pixels), Math.floor((pose.top + (w * 2) / 3) * pixels)));
      let edge = 0;
      for (let x = 0; x < width; x++) edge = Math.max(edge, at(x, 0)[3], at(x, height - 1)[3]);
      for (let y = 0; y < height; y++) edge = Math.max(edge, at(0, y)[3], at(width - 1, y)[3]);
      return { ink: middles.map((m) => m[3]), edge, middle: middles[0].slice(0, 3) };
    }),
  );
/** The colour of the screen at a point of a stone on the table, in stone widths from its upper left corner. */
async function colourAt(page: Page, stone: number, x: number, y: number): Promise<number[]> {
  const box = (await page.locator(`.table-host [data-stone="${stone}"]`).boundingBox())!;
  const clip = { x: Math.floor(box.x + x * box.width), y: Math.floor(box.y + y * box.width), width: 1, height: 1 };
  return [...(await imageData(page, await page.screenshot({ clip }))).data.subarray(0, 3)];
}
/** Whether two colours are the same but for rounding. */
const near = (a: number[], b: number[]) => a.every((v, i) => Math.abs(v - b[i]) <= 12);

/** Waits until the menu has slid to its page: that page is visible and every other one is hidden. */
async function expectOnlyPage(page: Page, name: 'main' | 'theme' | 'credits') {
  await expect(menu(page)).toHaveAttribute('aria-labelledby', `menu-${name}`);
  // It has arrived: it fills the width of the menu.
  await expect
    .poll(async () => {
      const [outer, inner] = [(await menu(page).boundingBox())!, (await menuPage(page, name).boundingBox())!];
      return Math.abs(outer.x + outer.width / 2 - (inner.x + inner.width / 2));
    })
    .toBeLessThanOrEqual(1);
  for (const other of ['main', 'theme', 'credits'] as const) {
    await expect(menuPage(page, other)).toHaveCSS('visibility', other === name ? 'visible' : 'hidden');
  }
}

test.describe('start screen', () => {
  test('six levels start games with their stone counts, in Classic with Traditional stones', async ({ page }) => {
    const counts = [
      ['Easy', 80],
      ['Medium', 100],
      ['Hard', 120],
      ['Extreme', 144],
      ['Large', 144],
      ['Huge', 144],
    ] as const;
    await open(page);
    for (const [name, count] of counts) {
      // A fresh player each time, so the mode is Classic.
      await page.evaluate(() => localStorage.clear());
      await page.reload();
      await page.getByRole('button', { name, exact: true }).click();
      await expect(liveStones(page)).toHaveCount(count);
      const saved = await readGame(page);
      expect(saved?.deal).toMatchObject({ level: name.toLowerCase(), mode: 'classic', stoneSet: 'traditional' });
      await expect(page.locator('.table-host .slot:not([hidden])')).toHaveCount(0);
      await page.evaluate(() => localStorage.removeItem('mahjong.game'));
    }
  });

  test('the switch text changes without the switch moving', async ({ page }) => {
    await open(page);
    const classic = page.locator('.switch', { hasText: 'Classic mode' });
    const before = await classic.locator('.track').boundingBox();
    await classic.click();
    const shelf = page.locator('.switch', { hasText: 'Shelf mode' });
    await expect(shelf).toBeVisible();
    expect(await shelf.locator('.track').boundingBox()).toEqual(before);
  });

  test('the start card lists the mode, upside-down, padding, backs and stone set from top to bottom', async ({ page }) => {
    await open(page);
    const rows = await card(page)
      .locator('.options > label, .theme > *')
      .evaluateAll((els) => els.map((el) => ({ name: el.querySelector('.text')?.textContent ?? 'Back', top: el.getBoundingClientRect().top })));
    expect(rows.map((r) => r.name)).toEqual(['Classic mode', 'Upside-down stones', 'Selection highlight', 'Backface padding', 'Back', 'Traditional']);
    for (let i = 1; i < rows.length; i++) expect(rows[i].top).toBeGreaterThan(rows[i - 1].top);
    // The three switches at the top are evenly spaced.
    expect(rows[2].top - rows[1].top).toBeCloseTo(rows[1].top - rows[0].top, 0);
  });

  test('the holder shows at the top only in Shelf mode, centred, clear of the menu button', async ({ page }) => {
    for (const height of [640, 700, 720, 721, 760, 820, 821, 844]) {
      await page.setViewportSize({ width: 360, height });
      await page.goto('./');
      await page.evaluate(() => localStorage.clear());
      await page.reload();
      const slots = page.locator('.holder-hint .slot');
      await expect(modeSwitch(page)).toHaveText(/Classic mode/);
      for (let i = 0; i < 4; i++) await expect(slots.nth(i)).toBeHidden();
      await modeSwitch(page).click();
      await expect(slots).toHaveCount(4);
      for (let i = 0; i < 4; i++) await expect(slots.nth(i)).toBeVisible();
      const boxes = (await Promise.all([0, 1, 2, 3].map((i) => slots.nth(i).boundingBox()))).map((b) => b!);
      const button = (await page.locator('.menu-button').boundingBox())!;
      const left = boxes[0].x;
      const right = boxes[3].x + boxes[3].width;
      // The slots are shifted by one stone edge to the right and down, so the row is off the centre by that edge.
      expect(Math.abs((left + right) / 2 - 180)).toBeLessThanOrEqual(0.09 * boxes[0].width + 1);
      expect(Math.min(...boxes.map((b) => b.y))).toBeGreaterThanOrEqual(0);
      // Left of the button, or below it: the row is moved down where it would reach the button's corner, as in a game.
      const top = Math.min(...boxes.map((b) => b.y));
      expect(right <= button.x || top >= button.y + button.height).toBe(true);
    }
  });

  test('the holder slots look as the slots of a game, and all stones lie below them', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await openShelf(page);
    const style = (locator: Locator) =>
      locator.first().evaluate((el) => {
        const cs = getComputedStyle(el);
        return { border: cs.border, background: cs.backgroundColor };
      });
    const holderSlot = await style(page.locator('.holder-hint .slot'));
    await openShelf(page, seedGame({ faces: [1, 2] }));
    await expect(page.locator('.table-host .slot').first()).toBeVisible();
    expect(holderSlot).toEqual(await style(page.locator('.table-host .slot')));
  });

  test('in Shelf mode all stones lie below the holder, and each mode switch scatters them again', async ({ page }) => {
    await open(page);
    await modeSwitch(page).click();
    const slots = page.locator('.holder-hint .slot');
    const boxes = await Promise.all([0, 1, 2, 3].map((i) => slots.nth(i).boundingBox()));
    const bottom = Math.max(...boxes.map((b) => b!.y + b!.height));
    const shelf = await scatterBoxes(page);
    expect(shelf.length).toBeGreaterThan(0);
    for (const [, y] of shelf) expect(y).toBeGreaterThanOrEqual(bottom);
    await modeSwitch(page).click();
    const classic = await scatterBoxes(page);
    expect(classic).not.toEqual(shelf);
    await modeSwitch(page).click();
    expect(await scatterBoxes(page)).not.toEqual(classic);
  });

  test('settings survive a reload, including the back and padding on the start card', async ({ page }) => {
    await open(page);
    await page.locator('.switch', { hasText: 'Classic mode' }).click();
    await upsideSwitch(page).click();
    await back(page, 'Jade').click();
    await paddingSwitch(page).click({ force: true });
    await page.reload();
    await expect(modeSwitch(page)).toHaveText(/Shelf mode/);
    await expect(upsideSwitch(page).getByRole('switch')).not.toBeChecked();
    await expect(back(page, 'Jade')).toHaveAttribute('aria-checked', 'true');
    await expect(paddingSwitch(page)).not.toBeChecked();
  });

  test('the back and padding controls are on the start card', async ({ page }) => {
    await open(page);
    await expect(card(page).getByRole('radio')).toHaveCount(7);
    for (const name of ['Light blue', 'Jade', 'Bamboo', 'Blue', 'Red', 'Ink', 'Riichi']) await expect(back(page, name)).toBeVisible();
    await expect(paddingSwitch(page)).toBeVisible();
  });

  test('an existing player (only statistics saved) starts with Shelf mode', async ({ page }) => {
    await existingPlayer(page, { easy: { played: 1, won: 0 } });
    await expect(modeSwitch(page)).toHaveText(/Shelf mode/);
    expect(await page.evaluate(() => localStorage.getItem('mahjong.mode'))).toBe('"shelf"');
  });

  test('a new player starts with Classic mode, and keeps it after a finished game and a reload', async ({ page }) => {
    await open(page);
    await expect(modeSwitch(page)).toHaveText(/Classic mode/);
    // The first start has saved the choice. A finished game then counts, and must not make the player an existing one.
    await open(page, winning());
    await tap(page.locator('.table-host [data-stone="0"]'));
    await tap(page.locator('.table-host [data-stone="1"]'));
    await expect(page.locator('.result-title')).toHaveText('Won');
    await page.getByRole('button', { name: 'New game' }).click();
    await page.reload();
    await expect(modeSwitch(page)).toHaveText(/Classic mode/);
    expect(await readStats(page)).toMatchObject({ classic: { easy: { played: 1, won: 1 } } });
  });

  test('the menu shows the statistics of the selected mode only', async ({ page }) => {
    await existingPlayer(page, { easy: { played: 3, won: 1 }, classic: { easy: { played: 5, won: 2 } } });
    await openMenu(page);
    const dialog = page.getByRole('dialog', { name: 'Statistics' });
    await expect(dialog.locator('.mode-name')).toHaveText('Shelf mode');
    await expect(dialog.locator('tbody tr').nth(0)).toHaveText(/Easy\s*3\s*1/);
    await dialog.getByRole('button', { name: 'Close' }).click();
    await modeSwitch(page).click();
    await openMenu(page);
    await expect(dialog.locator('.mode-name')).toHaveText('Classic mode');
    await expect(dialog.locator('tbody tr').nth(0)).toHaveText(/Easy\s*5\s*2/);
  });

  test('the upside-down switch works on the start screen', async ({ page }) => {
    await open(page);
    await expect(upsideSwitch(page).getByRole('switch')).toBeChecked();
    await upsideSwitch(page).click();
    await expect(upsideSwitch(page).getByRole('switch')).not.toBeChecked();
  });

  test('the start card is centred in the viewport, within 1 px', async ({ page }) => {
    await open(page);
    const box = await page.locator('.choice-panel').boundingBox();
    const view = page.viewportSize()!;
    expect(Math.abs(box!.x + box!.width / 2 - view.width / 2)).toBeLessThanOrEqual(1);
    expect(Math.abs(box!.y + box!.height / 2 - view.height / 2)).toBeLessThanOrEqual(1);
  });

  test('a new game hides the table canvas until its stones are drawn, so the last game does not show', async ({ page }) => {
    await open(page, winning());
    await waitLanded(page);
    await openMenu(page);
    await menu(page).getByRole('button', { name: 'Back to main menu' }).click();
    await expect(card(page)).toBeVisible();
    // The click starts the game and shows the table at once: its canvas must already be hidden, in the same task.
    const hiddenAtOnce = await page.evaluate(() => {
      const level = [...document.querySelectorAll<HTMLButtonElement>('.choice button')].find((b) => b.textContent?.trim() === 'Easy');
      level!.click();
      return getComputedStyle(document.querySelector('.table > canvas')!).visibility;
    });
    expect(hiddenAtOnce).toBe('hidden');
    await waitLanded(page);
    await expect(page.locator('.table > canvas')).toHaveCSS('visibility', 'visible');
  });
});

test.describe('no scrolling', () => {
  test.use({ viewport: { width: 360, height: 640 } });

  test('nothing scrolls on the start card at 360 x 640', async ({ page }) => {
    await open(page);
    const noScroll = () =>
      page.evaluate(() => {
        const root = document.scrollingElement!;
        return root.scrollHeight <= root.clientHeight && root.scrollWidth <= root.clientWidth;
      });
    expect(await noScroll()).toBe(true);
  });
});

test.describe('background stones', () => {
  test('about 20 stones, all inside the screen', async ({ page }) => {
    await open(page);
    const boxes = await scatterBoxes(page);
    expect(boxes.length).toBeGreaterThanOrEqual(16);
    expect(boxes.length).toBeLessThanOrEqual(20);
    for (const [x, y, w, h] of boxes) {
      expect(x).toBeGreaterThanOrEqual(0);
      expect(y).toBeGreaterThanOrEqual(0);
      expect(x + w).toBeLessThanOrEqual(page.viewportSize()!.width);
      expect(y + h).toBeLessThanOrEqual(page.viewportSize()!.height);
    }
  });

  test('every stone is drawn, and neither a stone nor its shadow is cut off by the screen edge', async ({ page }) => {
    await open(page);
    // Several scatters: the longest shadows come from the top layer, which few stones reach.
    for (let i = 0; i < 6; i++) {
      const { stones } = await scatter(page);
      await expect.poll(() => drawn(page.locator('.scatter canvas'))).toMatchObject([{ ink: stones.map(() => 255), edge: 0 }]);
      await modeSwitch(page).click();
    }
  });

  test('a hidden screen draws nothing: in a game the start screen, and the theme page until the menu opens', async ({ page }) => {
    await open(page, winning());
    await waitLanded(page);
    const pictures = (selector: string) => page.locator(`${selector} canvas[data-picture]`);
    for (const hidden of ['.choice', '.scatter', '.menu']) await expect(pictures(hidden)).toHaveCount(0);
    await openMenu(page);
    await expect(pictures('.menu')).toHaveCount(7);
    await menu(page).getByRole('button', { name: 'Back to main menu' }).click();
    await expect(pictures('.choice')).toHaveCount(8);
    // The menu of the start screen has no theme page.
    await page.reload();
    await expect(pictures('.choice')).toHaveCount(8);
    await openMenu(page);
    await expectOnlyPage(page, 'main');
    await expect(pictures('.menu')).toHaveCount(0);
  });

  test('stones may lie behind the start card', async ({ page }) => {
    await open(page);
    const inside = async () => {
      const panel = (await page.locator('.choice-panel').boundingBox())!;
      return (await scatterBoxes(page)).some(
        ([x, y, w, h]) => x >= panel.x && y >= panel.y && x + w <= panel.x + panel.width && y + h <= panel.y + panel.height,
      );
    };
    let seen = false;
    for (let i = 0; i < 5 && !seen; i++) {
      await page.reload();
      seen = await inside();
    }
    expect(seen).toBe(true);
  });

  test('theme changes keep every stone where it is', async ({ page }) => {
    await open(page);
    const before = await scatterBoxes(page);
    await back(page, 'Ink').click();
    await paddingSwitch(page).click({ force: true });
    await upsideSwitch(page).click();
    expect(await scatterBoxes(page)).toEqual(before);
  });

  test('a new scatter appears after a reload and after New game', async ({ page }) => {
    await open(page);
    const first = await scatterBoxes(page);
    await page.reload();
    const second = await scatterBoxes(page);
    expect(second).not.toEqual(first);
    await open(page, winning());
    await tap(page.locator('.table-host [data-stone="0"]'));
    await tap(page.locator('.table-host [data-stone="1"]'));
    await expect(page.locator('.result-title')).toHaveText('Won');
    await page.getByRole('button', { name: 'New game' }).click();
    expect(await scatterBoxes(page)).not.toEqual(second);
  });

  test('about a third of the stones show their back with upside-down stones on, none with it off', async ({ page }) => {
    await open(page);
    const backs = async () => (await scatter(page)).stones.filter(({ pose }) => pose.turn !== 0).length;
    const total = (await scatterBoxes(page)).length;
    expect((await backs()) / total).toBeGreaterThan(0.25);
    expect((await backs()) / total).toBeLessThan(0.42);
    await upsideSwitch(page).click();
    expect(await backs()).toBe(0);
    expect((await scatterBoxes(page)).length).toBe(total);
  });
});

test.describe('backs', () => {
  test('each swatch shows its own back as a stone, and its shadow is not cut off', async ({ page }) => {
    await open(page);
    const swatches = card(page).locator('.backs canvas');
    await expect(swatches.and(page.locator('[data-picture]'))).toHaveCount(7);
    for (const padding of [true, false]) {
      if (!padding) await paddingSwitch(page).click({ force: true });
      await expect.poll(async () => (await drawn(swatches)).map(({ ink, edge }) => [...ink, edge])).toEqual(Array(7).fill([255, 0]));
      expect((await picture(swatches.last())).look.padding).toBe(padding);
      const looks = await swatches.evaluateAll((els) => (els as HTMLCanvasElement[]).map((el) => el.toDataURL()));
      expect(new Set(looks).size).toBe(7);
    }
    expect(near((await drawn(swatches.last()))[0].middle, [255, 55, 55])).toBe(true);
  });

  test('choosing a back changes the stones behind at once, is remembered, and shows in a game with its padding', async ({ page }) => {
    await open(page);
    await back(page, 'Riichi').click();
    await expect(back(page, 'Riichi')).toHaveAttribute('aria-checked', 'true');
    expect((await scatter(page)).look).toMatchObject({ back: 'riichi', padding: true });
    await paddingSwitch(page).click({ force: true });
    await page.reload();
    expect((await scatter(page)).look).toMatchObject({ back: 'riichi', padding: false });
    await open(page, seedGame({ mode: 'classic', faces: [7, 7, 8], upsideDown: [2] }));
    const red = [255, 55, 55];
    await expect.poll(async () => near(await colourAt(page, 2, 0.5, 0.5), red)).toBe(true);
    // With padding there would be ivory here.
    expect(near(await colourAt(page, 2, 0.055, 0.5), red)).toBe(true);
  });

  test('during a game the menu offers the theme, and a back chosen there changes the table at once and leaves the game as it was', async ({ page }) => {
    await open(page, seedGame({ mode: 'classic', faces: [7, 7, 8], upsideDown: [2] }));
    const before = await readGame(page);
    await waitLanded(page);
    const red = [255, 55, 55];
    expect(near(await colourAt(page, 2, 0.5, 0.5), red)).toBe(false);
    await openMenu(page);
    await menuTheme(page).click();
    await expectOnlyPage(page, 'theme');
    await menu(page).getByRole('radio', { name: 'Riichi', exact: true }).click();
    expect(await readGame(page)).toEqual(before);
    await page.keyboard.press('Escape');
    await expect(menu(page)).toBeHidden();
    await expect.poll(async () => near(await colourAt(page, 2, 0.5, 0.5), red)).toBe(true);
  });
});

test.describe('stone set', () => {
  /** The white dragon, and the first of the flowers and seasons. */
  const BLANK = 31;
  const FIRST_FLOWER = 34;
  /** What the stone set switch shows. */
  const setPicture = (page: Page) => picture(setSwitch(page).locator('canvas'));
  const faces = async (page: Page) => (await setPicture(page)).stones.map(({ face }) => face);

  test('Riichi stones change the background at once, are remembered, and are dealt in the next game', async ({ page }) => {
    await open(page);
    await expect(setSwitch(page)).toHaveText(/Traditional/);
    await expect(setSwitch(page).getByRole('switch')).not.toBeChecked();
    expect((await scatter(page)).set).toBe('traditional');
    const before = await scatterBoxes(page);
    await setSwitch(page).click();
    await expect(setSwitch(page)).toHaveText(/Riichi/);
    await expect(setSwitch(page).getByRole('switch')).toBeChecked();
    expect((await scatter(page)).set).toBe('riichi');
    expect(await scatterBoxes(page)).toEqual(before);
    await page.reload();
    await expect(setSwitch(page)).toHaveText(/Riichi/);
    await expect(setSwitch(page).getByRole('switch')).toBeChecked();
    await page.getByRole('button', { name: 'Extreme', exact: true }).click();
    await expect(liveStones(page)).toHaveCount(136);
    expect((await readGame(page))?.deal.stoneSet).toBe('riichi');
  });

  test('the switch shows 3 different faces of the selected set only, new ones on every opening and every switch, and Traditional always has a flower or a season', async ({ page }) => {
    // Ten page loads, which take long in software GL.
    test.slow();
    await open(page);
    const seen = new Set<string>();
    let redrawn = 0;
    for (let i = 0; i < 10; i++) {
      const traditional = await faces(page);
      expect(traditional).toHaveLength(3);
      expect(new Set(traditional).size).toBe(3);
      expect((await setPicture(page)).set).toBe('traditional');
      expect(traditional.some((f) => f >= FIRST_FLOWER)).toBe(true);
      expect(traditional).not.toContain(BLANK);
      // Toggling shows Riichi faces, and back again new Traditional ones.
      await setSwitch(page).click();
      const riichi = await faces(page);
      expect(riichi).toHaveLength(3);
      expect(new Set(riichi).size).toBe(3);
      expect((await setPicture(page)).set).toBe('riichi');
      expect(riichi).not.toContain(BLANK);
      await setSwitch(page).click();
      if ((await faces(page)).join() !== traditional.join()) redrawn++;
      seen.add(traditional.join());
      await page.reload();
    }
    expect(seen.size).toBeGreaterThan(1);
    // The same three can come up again by chance, but hardly more than once.
    expect(redrawn).toBeGreaterThan(7);
  });

  test('toggling moves neither the track nor the stones', async ({ page }) => {
    await open(page);
    const track = await setSwitch(page).locator('.track').boundingBox();
    const stones = setSwitch(page).locator('canvas');
    await expect.poll(() => drawn(stones)).toMatchObject([{ ink: [255, 255, 255], edge: 0 }]);
    const box = await stones.boundingBox();
    const places = (await setPicture(page)).stones.map(({ pose }) => pose);
    await setSwitch(page).click();
    await expect(setSwitch(page)).toHaveText(/Riichi/);
    expect(await setSwitch(page).locator('.track').boundingBox()).toEqual(track);
    expect((await setPicture(page)).stones.map(({ pose }) => pose)).toEqual(places);
    await expect.poll(() => drawn(stones)).toMatchObject([{ ink: [255, 255, 255], edge: 0 }]);
    expect(await stones.boundingBox()).toEqual(box);
  });

  test('the track of the mode and stone set switches is the same colour in both states, and the knob still slides', async ({ page }) => {
    await open(page);
    const off = 'rgba(246, 240, 222, 0.12)';
    const edge = 'rgba(246, 240, 222, 0.5)';
    const state = (locator: ReturnType<typeof setSwitch>) =>
      locator.evaluate((el) => {
        const track = el.querySelector('.track')!;
        const style = getComputedStyle(track);
        return {
          background: style.backgroundColor,
          border: style.borderTopColor,
          knob: getComputedStyle(track, '::after').backgroundColor,
          moved: getComputedStyle(track, '::after').transform !== 'none',
        };
      });
    for (const row of [modeSwitch(page), setSwitch(page)]) {
      await expect.poll(() => state(row)).toMatchObject({ background: off, border: edge, knob: 'rgb(246, 240, 222)' });
    }
    const before = [await state(modeSwitch(page)), await state(setSwitch(page))];
    await modeSwitch(page).click();
    await setSwitch(page).click();
    await expect.poll(() => state(modeSwitch(page))).toMatchObject({ background: off, border: edge, knob: 'rgb(246, 240, 222)' });
    await expect.poll(() => state(setSwitch(page))).toMatchObject({ background: off, border: edge, knob: 'rgb(246, 240, 222)' });
    // The knob slides to the other end; it takes 0.3 s.
    await expect.poll(async () => (await state(modeSwitch(page))).moved).toBe(!before[0].moved);
    await expect.poll(async () => (await state(setSwitch(page))).moved).toBe(!before[1].moved);
  });

  test('the menu of a running game does not offer it', async ({ page }) => {
    await open(page, winning());
    await openMenu(page);
    await menuTheme(page).click();
    await expectOnlyPage(page, 'theme');
    await expect(menuPage(page, 'theme').getByRole('switch')).toHaveCount(2);
    await expect(menuPage(page, 'theme').getByRole('radio')).toHaveCount(7);
  });
});

test.describe('selection highlight', () => {
  test('in the menu, turning the selection highlight off removes the outline and keeps the selection, and it stays off after a reload', async ({ page }) => {
    await open(page, seedGame({ mode: 'classic', faces: [8, 7, 7, 8], spread: true }));
    const selected = page.locator('.table-host [data-stone="1"]');
    await tap(selected);
    await waitLanded(page);
    // The outline is 3 px wide, inside the edge of the face (at the left the round rim hides the first 0.018 stone widths), and has far less blue than red. Ivory has nearly as much, also in the shade.
    const { width } = (await selected.boundingBox())!;
    const outlined = async () => {
      const [red, , blue] = await colourAt(page, 1, 0.018 + 1.5 / width, 0.6);
      return blue < red / 2;
    };
    await expect.poll(outlined).toBe(true);
    await openMenu(page);
    await menuTheme(page).click();
    await expectOnlyPage(page, 'theme');
    await menuPage(page, 'theme').locator('.switch', { hasText: 'Selection highlight' }).click();
    await page.keyboard.press('Escape');
    await expect(menu(page)).toBeHidden();
    await expect.poll(outlined).toBe(false);
    await expect(selected).toHaveAttribute('data-selected');
    await page.reload();
    await waitLanded(page);
    await expect(selected).toHaveAttribute('data-selected');
    expect(await outlined()).toBe(false);
  });
});

test.describe('back gesture', () => {
  /** Presses back as the phone does: an active CloseWatcher takes it, otherwise the browser goes back in its history. */
  const back = (page: Page) =>
    page.evaluate(async () => {
      const w = window as unknown as { watcher?: { requestClose(): void } };
      // After the menu opens or closes, the app needs a moment to be ready for the next back. No player is that fast.
      await new Promise((r) => setTimeout(r, 200));
      if (w.watcher) return w.watcher.requestClose();
      history.back();
    });

  // 'ignored': the browser has CloseWatcher, but does not pass the phone's back to it.
  /** Any tap: only from then on the browser goes back to the app's first history entry. This one does nothing in the app. */
  const tap = (page: Page) => page.mouse.click(2, 2);

  test('no history entry is added before the first tap, as Firefox would skip it for good', async ({ page }) => {
    await open(page);
    expect(await page.evaluate(() => history.state)).toBeNull();
    await tap(page);
    expect(await page.evaluate(() => history.state)).toEqual({ guard: true });
  });

  for (const way of ['CloseWatcher', 'ignored', 'history'] as const) {
    test.describe(way, () => {
      test.beforeEach(async ({ page }) => {
        await page.addInitScript((way) => {
          const w = window as any;
          if (way === 'ignored') return;
          if (way === 'history') {
            delete w.CloseWatcher;
            return;
          }
          w.CloseWatcher = class extends w.CloseWatcher {
            constructor() {
              super();
              w.watcher = this;
              (this as unknown as EventTarget).addEventListener('close', () => (w.watcher = undefined));
            }
          };
        }, way);
        // A page to go back to, in place of the phone's home screen.
        await page.goto('./licences.txt');
      });

      test('back opens the menu, and a second back leaves the app', async ({ page }) => {
        await open(page);
        await tap(page);
        await back(page);
        await expect(menu(page)).toBeVisible();
        // Or a browser would close the menu itself instead of leaving.
        await expect(menu(page)).toHaveAttribute('closedby', 'none');
        await back(page);
        await expect(page).toHaveURL(/licences\.txt$/);
      });

      test('in a running game, back opens the menu again after it was closed, and the game stays as it was', async ({ page }) => {
        await open(page, seedGame({ mode: 'classic', faces: [7, 7, 8], upsideDown: [2] }));
        const before = await readGame(page);
        await tap(page);
        for (let i = 0; i < 3; i++) {
          await back(page);
          await expect(menu(page)).toBeVisible();
          await expect(menu(page).getByRole('button', { name: 'Back to main menu' })).toBeVisible();
          if (i === 1) await menu(page).getByRole('button', { name: 'Close' }).click();
          else await page.keyboard.press('Escape');
          await expect(menu(page)).toBeHidden();
        }
        await expect(page.locator('.table-host')).toBeVisible();
        expect(await readGame(page)).toEqual(before);
      });

      test('back closes a menu opened with its button, and then opens it', async ({ page }) => {
        await open(page);
        await openMenu(page);
        // Or Firefox would drop the back.
        await expect(menu(page)).not.toHaveAttribute('closedby');
        await back(page);
        await expect(menu(page)).toBeHidden();
        await back(page);
        await expect(menu(page)).toBeVisible();
      });

      test('back works after a reload', async ({ page }) => {
        await open(page);
        await page.reload();
        await tap(page);
        await back(page);
        await expect(menu(page)).toBeVisible();
      });
    });
  }

  test('Escape does not open the menu', async ({ page }) => {
    await open(page);
    await page.keyboard.press('Escape');
    await expect(menu(page)).toBeHidden();
  });
});

test.describe('menu pages', () => {
  test('the Theme entry is shown only during a game', async ({ page }) => {
    await open(page);
    await openMenu(page);
    await expect(menuTheme(page)).toBeHidden();
    await page.keyboard.press('Escape');
    await open(page, winning());
    await openMenu(page);
    await expect(menuTheme(page)).toBeVisible();
  });

  test('Back to main menu is shown only during a game, and leaves it at once, uncounted and for good', async ({ page }) => {
    const leave = menu(page).getByRole('button', { name: 'Back to main menu' });
    await open(page);
    await openMenu(page);
    await expect(menu(page)).toBeVisible();
    await expect(leave).toBeHidden();
    await page.keyboard.press('Escape');
    await open(page, winning());
    const stats = await page.evaluate(() => localStorage.getItem('mahjong.stats'));
    await openMenu(page);
    await expect(leave).toHaveCSS('background-color', 'rgb(178, 58, 51)');
    await leave.click();
    await expect(menu(page)).toBeHidden();
    await expect(card(page)).toBeVisible();
    await expect(page.locator('.table-host')).toBeHidden();
    expect(await page.evaluate(() => localStorage.getItem('mahjong.game'))).toBeNull();
    expect(await page.evaluate(() => localStorage.getItem('mahjong.stats'))).toBe(stats);
    await page.reload();
    await expect(card(page)).toBeVisible();
    await card(page).getByRole('button', { name: 'Easy' }).click();
    await expect(page.locator('.table-host')).toBeVisible();
    await expect(page.locator('.result')).toBeHidden();
  });

  test('the dialog is centred on every page, within 1 px', async ({ page }) => {
    await open(page, winning());
    const view = page.viewportSize()!;
    const centred = async () => {
      const box = await menu(page).boundingBox();
      expect(Math.abs(box!.x + box!.width / 2 - view.width / 2)).toBeLessThanOrEqual(1);
      expect(Math.abs(box!.y + box!.height / 2 - view.height / 2)).toBeLessThanOrEqual(1);
    };
    await openMenu(page);
    await expectOnlyPage(page, 'main');
    await centred();
    await menuTheme(page).click();
    await expectOnlyPage(page, 'theme');
    await centred();
    await menuPage(page, 'theme').locator('[data-open="main"]').click();
    await menu(page).locator('[data-page="main"] [data-open="credits"]').click();
    await expectOnlyPage(page, 'credits');
    await centred();
  });

  test('a page slides in alone, and focus goes to Back and returns to the button that opened it', async ({ page }) => {
    await open(page, winning());
    await openMenu(page);
    for (const name of ['theme', 'credits'] as const) {
      const opener = menuPage(page, 'main').locator(`[data-open="${name}"]`);
      const goBack = menuPage(page, name).getByRole('button', { name: 'Back' });
      await opener.click();
      await expectOnlyPage(page, name);
      await expect(goBack).toBeFocused();
      await goBack.click();
      await expectOnlyPage(page, 'main');
      await expect(opener).toBeFocused();
    }
  });

  test('Escape and a tap on the backdrop close the menu from any page, and it reopens on the statistics', async ({ page }) => {
    await open(page, winning());
    await openMenu(page);
    await menuTheme(page).click();
    await page.keyboard.press('Escape');
    await expect(menu(page)).toBeHidden();
    await openMenu(page);
    await expectOnlyPage(page, 'main');
    await menu(page).locator('[data-page="main"] [data-open="credits"]').click();
    await tapAt(page, 2, 2);
    await expect(menu(page)).toBeHidden();
    await openMenu(page);
    await expectOnlyPage(page, 'main');
  });
});
