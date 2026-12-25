import type { Locator, Page } from '@playwright/test';
import { expect, liveStones, open, openShelf, readGame, readStats, seedGame, tap, tapAt, test } from './helpers';

/** The start card, with its levels, switches and back choice. */
const card = (page: Page) => page.locator('.choice');
const back = (page: Page, name: string) => card(page).getByRole('radio', { name, exact: true });
const paddingSwitch = (page: Page) => card(page).getByRole('switch', { name: 'Backface padding' });
const modeSwitch = (page: Page) => page.locator('.switch', { hasText: /Shelf mode|Classic mode/ });
const setRow = (page: Page, name: 'Traditional' | 'Riichi') => page.getByRole('radio', { name: `${name} stones` });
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
/** Stone boxes of the scatter on the start screen: x, y, width, height. */
const scatterBoxes = (page: Page) =>
  page.$$eval('.scatter .stone', (els) =>
    els.map((el) => {
      const r = el.getBoundingClientRect();
      return [r.x, r.y, r.width, r.height];
    }),
  );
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
    await expect(card(page).getByRole('radio')).toHaveCount(9);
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
    const total = (await scatterBoxes(page)).length;
    const backs = await page.locator('.scatter .stone[data-side="back"]').count();
    expect(backs / total).toBeGreaterThan(0.25);
    expect(backs / total).toBeLessThan(0.42);
    await upsideSwitch(page).click();
    await expect(page.locator('.scatter .stone[data-side="back"]')).toHaveCount(0);
    expect(await page.locator('.scatter .stone').count()).toBe(total);
  });
});

test.describe('backs', () => {
  test('choosing a back changes the stones behind at once, is remembered, and shows in a game with its padding', async ({ page }) => {
    await open(page);
    await back(page, 'Jade').click();
    await expect(page.locator('#app')).toHaveAttribute('data-back', 'jade');
    await expect(back(page, 'Jade')).toHaveAttribute('aria-checked', 'true');
    await paddingSwitch(page).click({ force: true });
    await page.reload();
    await expect(page.locator('#app')).toHaveAttribute('data-back', 'jade');
    await expect(page.locator('#app')).toHaveAttribute('data-padding', 'off');
    await page.getByRole('button', { name: 'Easy', exact: true }).click();
    await expect(liveStones(page)).toHaveCount(80);
    const look = await page.locator('.table-host .stone').first().evaluate((el) => {
      const s = getComputedStyle(el);
      return { back: s.getPropertyValue('--back-background'), padding: s.getPropertyValue('--back-padding').trim() };
    });
    expect(look.back).toMatch(/jade/);
    expect(Number(look.padding)).toBe(0);
  });

  test('during a game the menu offers the theme, and a back chosen there changes the table at once and leaves the game as it was', async ({ page }) => {
    await open(page, seedGame({ mode: 'classic', faces: [7, 7, 8], upsideDown: [2] }));
    const before = await readGame(page);
    const drawn = () => page.locator('.table-host [data-stone="2"] .back').evaluate((el) => getComputedStyle(el).backgroundImage + getComputedStyle(el).backgroundColor);
    const plain = await drawn();
    await openMenu(page);
    await menuTheme(page).click();
    await expectOnlyPage(page, 'theme');
    await menu(page).getByRole('radio', { name: 'Red', exact: true }).click();
    await expect(page.locator('#app')).toHaveAttribute('data-back', 'red');
    expect(await drawn()).not.toBe(plain);
    expect(await drawn()).toContain('rgb(178, 58, 51)');
    expect(await readGame(page)).toEqual(before);
    await page.keyboard.press('Escape');
    await expect(menu(page)).toBeHidden();
  });
});

test.describe('stone set', () => {
  /** The face files shown in the scatter are all of one set. */
  const riichiFaces = (page: Page) =>
    page.$$eval('.scatter .stone img', (els) => els.filter((el) => /\/(Man|Pin|Sou|Ton|Nan|Shaa|Pei|Haku|Hatsu|Chun)[^/]*\.svg$/.test((el as HTMLImageElement).src)).length);

  test('Riichi stones change the background at once, are remembered, and are dealt in the next game', async ({ page }) => {
    await open(page);
    await expect(setRow(page, 'Traditional')).toBeChecked();
    expect(await riichiFaces(page)).toBe(0);
    const before = await scatterBoxes(page);
    await setRow(page, 'Riichi').click();
    await expect(setRow(page, 'Traditional')).not.toBeChecked();
    expect(await riichiFaces(page)).toBe(before.length);
    expect(await scatterBoxes(page)).toEqual(before);
    await page.reload();
    await expect(setRow(page, 'Riichi')).toBeChecked();
    await page.getByRole('button', { name: 'Extreme', exact: true }).click();
    await expect(liveStones(page)).toHaveCount(136);
    expect((await readGame(page))?.deal.stoneSet).toBe('riichi');
  });

  test('each row shows 5 different faces of its set, new ones on every opening, and Traditional always has a flower or a season', async ({ page }) => {
    await open(page);
    const faces = (name: 'Traditional' | 'Riichi') => setRow(page, name).locator('img').evaluateAll((els) => els.map((el) => (el as HTMLImageElement).src.split('/').pop()!));
    const seen = new Set<string>();
    for (let i = 0; i < 10; i++) {
      const [traditional, riichi] = [await faces('Traditional'), await faces('Riichi')];
      expect(new Set(traditional).size).toBe(5);
      expect(new Set(riichi).size).toBe(5);
      expect(traditional.some((f) => /^(plum|orchid|chrysanthemum|bamboo|spring|summer|autumn|winter)-/.test(f))).toBe(true);
      expect(riichi.every((f) => /^[A-Z]/.test(f))).toBe(true);
      expect([...traditional, ...riichi].some((f) => /^haku/i.test(f))).toBe(false);
      seen.add([...traditional, ...riichi].join());
      await page.reload();
    }
    expect(seen.size).toBeGreaterThan(1);
  });

  test('the menu of a running game does not offer it', async ({ page }) => {
    await open(page, winning());
    await openMenu(page);
    await menuTheme(page).click();
    await expectOnlyPage(page, 'theme');
    await expect(menuPage(page, 'theme').getByRole('switch')).toHaveCount(1);
    await expect(menuPage(page, 'theme').getByRole('radio')).toHaveCount(7);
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
