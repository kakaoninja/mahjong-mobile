import type { GameState, Position } from '../src/game/types';
import { centre, expect, glideMs, holderStones, imageData, open, stone, stopClock, test, waitLanded, type TableElement } from './helpers';

/** All stones face up and all different: any four stones in the holder lose. */
function game(positions: Position[], holder: number[] = []): GameState {
  const none = positions.map(() => false);
  return {
    deal: { level: 'easy', mode: 'shelf', stoneSet: 'traditional', positions, faces: positions.map((_, i) => i), upsideDown: none, solution: [] },
    gone: positions.map((_, i) => holder.includes(i)),
    holder,
    flipped: null,
    selected: null,
    seen: none,
    previous: null,
    status: 'playing',
  };
}

/** A pyramid of three layers, 16 + 9 + 4 stones. The four of the top layer come last. */
const pyramid = [4, 3, 2].flatMap((size, z) =>
  Array.from({ length: size * size }, (_, i): Position => [z, z + 2 * (i % size), z + 2 * Math.floor(i / size)]),
);
const row = Array.from({ length: 8 }, (_, i): Position => [0, 2 * i, 0]);

// Whole and fractional pixel ratios place the stones differently on the screen's pixels.
for (const deviceScaleFactor of [1, 2.625]) {
  for (const [name, positions, toHolder] of [
    ['pyramid', pyramid, [25, 26, 27, 28]],
    ['row', row, [0, 1, 2, 3]],
  ] as const) {
    test.describe(`pixel ratio ${deviceScaleFactor}`, () => {
      // A small screen: without a graphics card, every picture takes long.
      test.use({ deviceScaleFactor, viewport: { width: 480, height: 640 } });

      test(`${name}: the fourth stone in the holder starts the fall, and no stone changes its place at that moment`, async ({ page }, testInfo) => {
        const hideResult = () => page.addStyleTag({ content: '.result { display: none !important; }' });
        // Only places count here. The light around a stone comes when it rests, but the last one may fall in the very frame in which it lands.
        // Chromium leaves that light out on test machines, Firefox when it is told that software draws.
        await page.addInitScript(() => {
          const getParameter = WebGL2RenderingContext.prototype.getParameter;
          WebGL2RenderingContext.prototype.getParameter = function (name) {
            return name === this.RENDERER ? 'llvmpipe' : getParameter.call(this, name);
          };
        });
        // The same board at rest, with the four stones in the holder.
        await open(page, game([...positions], [...toHolder]));
        await hideResult();
        await waitLanded(page);
        const before = await page.screenshot();

        // The clock is stopped at the first frame of the fall.
        await page.clock.install();
        await open(page, game([...positions]));
        await hideResult();
        await waitLanded(page);
        await stopClock(page);
        for (const s of toHolder.slice(0, 3)) {
          const { x, y } = await centre(stone(page, s));
          await page.mouse.click(x, y);
          // Few frames, as each takes long here: the first and, once it is over, the last.
          await page.clock.runFor(20);
          await page.clock.fastForward(1000);
          await page.clock.runFor(20);
        }
        await expect(holderStones(page)).toHaveCount(3);
        const last = toHolder[3];
        const [at, glide] = [await centre(stone(page, last)), await glideMs(page, last, 3)];
        await page.mouse.click(at.x, at.y);
        const now = () => page.evaluate((s) => document.querySelector<TableElement>('.table')!.motionOf(s).now(), last);
        await page.clock.runFor(20);
        await page.clock.fastForward(Math.floor(glide - 40));
        while ((await now()) < glide) await page.clock.runFor(16);
        expect(await now(), 'one of the first frames').toBeLessThan(glide + 40);
        // The clock stands still, but the browser may not have shown the last frame yet: it has once two pictures are the same.
        let after = await page.screenshot();
        for (let last: typeof after | null = null; !last || !after.equals(last); ) [last, after] = [after, await page.screenshot()];
        const falls = await page.evaluate(
          (count) => {
            const table = document.querySelector<TableElement>('.table')!;
            return Array.from({ length: count }, (_, s) => table.motionOf(s)).every((c) => c.at(c.length).top > innerHeight);
          },
          positions.length,
        );
        expect(falls, 'all stones fall').toBe(true);
        await testInfo.attach('before', { body: before, contentType: 'image/png' });
        await testInfo.attach('after', { body: after, contentType: 'image/png' });

        const [a, b] = [await imageData(page, before), await imageData(page, after)];
        const changed = a.data.reduce((n, v, i) => n + (Math.abs(v - b.data[i]) >= 15 ? 1 : 0), 0);
        // A shift by a part of a pixel changes thousands of colours, by up to 70 and more. Rounding changes a few, by up to 20.
        expect(changed, 'colours that clearly changed').toBeLessThan(30);
      });
    });
  }
}
