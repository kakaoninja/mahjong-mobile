import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { readFile, readdir } from 'node:fs/promises';
import { extname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, test, type Page } from '@playwright/test';
import * as rules from '../src/game/rules';
import type { GameState } from '../src/game/types';
import { readGame, recordPointerUp, snapshot, stone, tap, waitLanded } from './helpers';

// These tests run against the production build: `npm run build` first.
const DIST = fileURLToPath(new URL('../dist/', import.meta.url));
const MOUNT = '/mahjong-mobile/';

// The only tests that need the service worker, see playwright.config.ts.
test.use({ serviceWorkers: 'allow' });

const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.webmanifest': 'application/manifest+json',
  '.txt': 'text/plain; charset=utf-8',
};

interface Site {
  origin: string;
  /** Files served instead of the ones in dist, by path under the mount. */
  overrides: Map<string, Buffer>;
  /** Shuts the server down. Calling it again does nothing. */
  close(): Promise<void>;
}

/** Serves dist under /mahjong-mobile/ on a free port. Closing it takes the app's network away for real. */
async function serveDist(): Promise<Site> {
  const overrides = new Map<string, Buffer>();
  const server: Server = createServer(async (req, res) => {
    const path = new URL(req.url ?? '/', 'http://localhost').pathname;
    let rel = path.startsWith(MOUNT) ? path.slice(MOUNT.length) : '';
    if (rel === '' || rel.endsWith('/')) rel += 'index.html';
    try {
      const body = overrides.get(rel) ?? (await readFile(join(DIST, rel)));
      res.writeHead(200, { 'Content-Type': TYPES[extname(rel)] ?? 'application/octet-stream' });
      res.end(body);
    } catch {
      res.writeHead(404).end();
    }
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address() as AddressInfo;
  let closed = false;
  return {
    origin: `http://127.0.0.1:${port}`,
    overrides,
    close: () =>
      new Promise((resolve, reject) => {
        if (closed) return resolve();
        closed = true;
        server.closeAllConnections();
        server.close((err) => (err ? reject(err) : resolve()));
      }),
  };
}

/** Every file dist holds that the service worker must precache. sw.js and the workbox runtime are left out. */
async function precachedFiles(dir = DIST, prefix = ''): Promise<string[]> {
  const out: string[] = [];
  for (const entry of await readdir(join(dir, prefix), { withFileTypes: true })) {
    const rel = prefix + entry.name;
    if (entry.isDirectory()) out.push(...(await precachedFiles(dir, rel + '/')));
    else if (rel !== 'sw.js' && !/^workbox-.*\.js$/.test(rel)) out.push(rel);
  }
  return out;
}

/** Collects console and page errors from every page of the context. */
function watchErrors(context: import('@playwright/test').BrowserContext, page: Page, errors: string[]) {
  const watch = (p: Page) => {
    p.on('console', (m) => {
      if (m.type() === 'error') errors.push(m.text());
    });
    p.on('pageerror', (e) => errors.push(e.message));
  };
  watch(page);
  context.on('page', watch);
}

/** Opens the app online, waits until the service worker is active and controls the page. */
async function installOnline(page: Page, site: Site) {
  await page.goto(site.origin + MOUNT);
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => true));
  await page.reload();
  await expect.poll(() => page.evaluate(() => navigator.serviceWorker.controller !== null)).toBe(true);

  const cached = await page.evaluate(async () => {
    const urls: string[] = [];
    for (const name of await caches.keys()) {
      // Precache keys carry a ?__WB_REVISION__ query; the file is the URL before it.
      for (const request of await (await caches.open(name)).keys()) urls.push(request.url.split('?')[0]);
    }
    return urls;
  });
  const expected = (await precachedFiles()).map((f) => site.origin + MOUNT + f);
  expect(cached).toEqual(expect.arrayContaining(expected));
}

async function startGame(page: Page, level: 'Easy' | 'Medium' | 'Hard' | 'Extreme' | 'Huge') {
  await tap(page.getByRole('button', { name: level, exact: true }));
  await expect(page.locator('.table-host')).toBeVisible();
  await waitLanded(page);
}

/** Every stone has its face image. Each one must have really loaded and have an intrinsic size. */
async function expectFacesLoaded(page: Page, game: GameState) {
  const faces = page.locator('.table-host .stone img');
  await expect(faces).toHaveCount(game.deal.faces.length);
  // All in one call: a round trip for each of up to 144 stones takes seconds.
  await expect
    .poll(() =>
      faces.evaluateAll((els) =>
        (els as HTMLImageElement[]).filter((el) => !(el.complete && el.naturalWidth > 0 && el.naturalHeight > 0)).map((el) => el.src),
      ),
    )
    .toEqual([]);
}

/** Taps free face-up stones from the saved game. Each tap changes the saved game. */
async function makeMoves(page: Page, count: number) {
  for (let i = 0; i < count; i++) {
    const game = (await readGame(page))!;
    const s = game.deal.faces.findIndex((_, k) => !game.deal.upsideDown[k] && rules.canTap(game, k));
    if (s < 0) throw new Error('no free face-up stone');
    await tap(stone(page, s));
    await expect.poll(() => readGame(page)).not.toEqual(game);
  }
}

/** Reloads and checks the game and the board are exactly as they were. */
async function expectReloadKeepsGame(page: Page) {
  const game = await readGame(page);
  const shape = await snapshot(page);
  await page.reload();
  await expect(page.locator('.table-host')).toBeVisible();
  expect(await readGame(page)).toEqual(game);
  await expect.poll(() => snapshot(page)).toEqual(shape);
}

test.describe('installed app', () => {
  test.setTimeout(180_000);

  test('plays offline after the network is gone', async ({ context, page }) => {
    await context.addInitScript(recordPointerUp);
    const errors: string[] = [];
    watchErrors(context, page, errors);
    const site = await serveDist();

    await installOnline(page, site);

    // The manifest and everything it points to exist, with the declared icon sizes.
    const manifestUrl = new URL(await page.locator('link[rel="manifest"]').getAttribute('href') ?? '', site.origin + MOUNT).href;
    const manifest = (await (await fetch(manifestUrl)).json()) as {
      start_url: string;
      scope: string;
      icons: { src: string; sizes: string; purpose: string }[];
    };
    for (const url of [manifest.start_url, manifest.scope]) {
      expect((await fetch(new URL(url, manifestUrl))).status).toBe(200);
    }
    expect(manifest.icons.map((i) => i.purpose)).toEqual(['any', 'any', 'maskable']);
    for (const icon of manifest.icons) {
      const res = await fetch(new URL(icon.src, manifestUrl));
      expect(res.status).toBe(200);
      const png = Buffer.from(await res.arrayBuffer());
      expect(png.subarray(1, 4).toString()).toBe('PNG');
      const [width, height] = icon.sizes.split('x').map(Number);
      expect(png.readUInt32BE(16)).toBe(width);
      expect(png.readUInt32BE(20)).toBe(height);
    }

    // From here the app has no server at all.
    await context.setOffline(true);
    await site.close();

    const offline = await context.newPage();
    await offline.goto(site.origin + MOUNT);
    await expect(offline.getByRole('heading', { name: 'Mahjong' })).toBeVisible();
    await page.close();

    // Classic with Traditional stones is what a new player gets; Shelf and Riichi stones are set by hand.
    const games = [
      { level: 'Easy', mode: 'classic', stoneSet: 'traditional' },
      { level: 'Extreme', mode: 'shelf', stoneSet: 'riichi' },
      { level: 'Huge', mode: 'classic', stoneSet: 'traditional' },
    ] as const;
    for (const { level, mode, stoneSet } of games) {
      await offline.evaluate(() => localStorage.clear());
      if (mode === 'shelf') await offline.evaluate(() => localStorage.setItem('mahjong.mode', '"shelf"'));
      if (stoneSet === 'riichi') await offline.evaluate(() => localStorage.setItem('mahjong.stones', '"riichi"'));
      await offline.reload();
      await startGame(offline, level);
      const game = (await readGame(offline))!;
      expect(game.deal.level).toBe(level.toLowerCase());
      expect(game.deal.mode).toBe(mode);
      expect(game.deal.stoneSet).toBe(stoneSet);
      await expectFacesLoaded(offline, game);
      await makeMoves(offline, 2);
      await expectReloadKeepsGame(offline);
    }

    // All seven backs: the artwork of five of them is an image, which must really load. The other two are drawn in CSS.
    await offline.evaluate(() => localStorage.removeItem('mahjong.game'));
    await offline.reload();
    const backs = await offline.locator('.choice .backs').getByRole('radio').all();
    expect(backs).toHaveLength(7);
    let images = 0;
    for (const back of backs) {
      await tap(back);
      const width = await back.evaluate(async (el) => {
        const url = /url\("(.+?)"\)/.exec(getComputedStyle(el.querySelector('.back')!).backgroundImage)?.[1];
        if (!url) return null;
        const image = new Image();
        image.src = url;
        await image.decode();
        return image.naturalWidth;
      });
      if (width === null) continue;
      images++;
      expect(width).toBeGreaterThan(0);
    }
    expect(images, 'backs with an image').toBe(5);

    // The menu's licences link opens licences.txt from the cache, not the home page.
    await tap(offline.getByRole('button', { name: 'Menu' }));
    await tap(offline.getByRole('button', { name: 'Licences and credits' }));
    const [licences] = await Promise.all([
      context.waitForEvent('page'),
      tap(offline.getByRole('link', { name: 'Licences' })),
    ]);
    await licences.waitForLoadState();
    expect(licences.url()).toBe(site.origin + MOUNT + 'licences.txt');
    await expect(licences.locator('body')).toContainText('Mahjong Mobile - licences and sources');

    expect(errors, 'console and page errors').toEqual([]);
  });

  test('a new version takes over when the app comes back into view and keeps the running game', async ({ context, page }) => {
    await context.addInitScript(recordPointerUp);
    const errors: string[] = [];
    watchErrors(context, page, errors);
    const site = await serveDist();
    try {
      await installOnline(page, site);
      await startGame(page, 'Easy');
      await makeMoves(page, 1);
      const game = await readGame(page);
      const shape = await snapshot(page);

      // The new version differs in index.html, and so in the revision the service worker lists for it.
      const html = await readFile(join(DIST, 'index.html'), 'utf8');
      const sw = await readFile(join(DIST, 'sw.js'), 'utf8');
      const newSw = sw.replace(/(url:"index\.html",revision:")[^"]+/, '$1new-version');
      expect(newSw).not.toBe(sw);
      site.overrides.set('index.html', Buffer.from(html.replace('<title>Mahjong<', '<title>Mahjong new<')));
      site.overrides.set('sw.js', Buffer.from(newSw));

      await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
      await expect(page).toHaveTitle('Mahjong new');
      await expect(page.locator('.table-host')).toBeVisible();
      expect(await readGame(page)).toEqual(game);
      await expect.poll(() => snapshot(page)).toEqual(shape);
    } finally {
      await site.close();
    }

    expect(errors, 'console and page errors').toEqual([]);
  });
});
