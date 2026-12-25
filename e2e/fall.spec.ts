import type { GameState, Position } from '../src/game/types';
import { expect, holderStones, open, stone, tap, test, waitLanded } from './helpers';

type FallWindow = Window & { startFall(): number };

/** A pyramid of three layers, 16 + 9 + 4 stones, all face up and all different: any four stones in the holder lose. */
function pyramid(): GameState {
  const positions = [4, 3, 2].flatMap((size, z) =>
    Array.from({ length: size * size }, (_, i): Position => [z, z + 2 * (i % size), z + 2 * Math.floor(i / size)]),
  );
  const none = positions.map(() => false);
  return {
    deal: { level: 'easy', mode: 'shelf', stoneSet: 'traditional', positions, faces: positions.map((_, i) => i), upsideDown: none, solution: [] },
    gone: none,
    holder: [],
    flipped: null,
    selected: null,
    seen: none,
    previous: null,
    status: 'playing',
  };
}

// Whole and fractional pixel ratios place the stones differently on the screen's pixels.
for (const deviceScaleFactor of [1, 2.625]) {
  test.describe(`pixel ratio ${deviceScaleFactor}`, () => {
    test.use({ deviceScaleFactor });

    test('the fourth stone in the holder starts the fall, and no stone changes its place at that moment', async ({ page }, testInfo) => {
      // Holds back the fall. startFall() then starts it for all stones at once, so slowly that it stays at its first frame.
      // It has to run: browsers may draw a paused animation like a resting stone.
      await page.addInitScript(() => {
        const animate = Element.prototype.animate;
        const held: (() => void)[] = [];
        Element.prototype.animate = function (frames, options) {
          const o = options as KeyframeAnimationOptions;
          if (o.fill !== 'forwards' || (o.duration !== 800 && o.duration !== 150)) return animate.call(this, frames, options);
          held.push(() => {
            animate.call(this, frames, { ...o, delay: 0 }).playbackRate = 1e-6;
          });
          return {} as Animation;
        };
        (window as unknown as FallWindow).startFall = () => held.splice(0).map((start) => start()).length;
      });
      const game = pyramid();
      await open(page, game);
      await page.addStyleTag({ content: '.result { display: none !important; }' });

      // The four stones of the top layer.
      const top = game.deal.positions.flatMap(([z], s) => (z === 2 ? [s] : []));
      for (const s of top) await tap(stone(page, s));
      await expect(holderStones(page)).toHaveCount(4);
      await waitLanded(page);

      const before = await page.screenshot();
      // Three for each stone: the stone, its shadow and its outline.
      expect(await page.evaluate(() => (window as unknown as FallWindow).startFall())).toBe(3 * game.deal.positions.length);
      await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
      const after = await page.screenshot();
      await testInfo.attach('before', { body: before, contentType: 'image/png' });
      await testInfo.attach('after', { body: after, contentType: 'image/png' });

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
      // Blending changes a few colours by up to 9. A shift by a part of a pixel changes thousands of them, by up to 70 and more.
      expect(largest, 'largest change of a colour').toBeLessThan(20);
    });
  });
}
