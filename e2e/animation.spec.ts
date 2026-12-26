import { matches } from '../src/game/faces';
import { canTap } from '../src/game/rules';
import type { GameState } from '../src/game/types';
import { centre, emptyPoint, expect, glideMs, openShelf, pointerDown, readGame, stone, tap, tapAt, test, waitLanded } from './helpers';
import type { Page } from '@playwright/test';

/** The way back from a peek (at most, see wayBack) and a flip last this long, in ms. The way back eases out, a flip more gently; a glide to the holder eases in and out. */
const MS = 300;
const FLIP_MS = 200;
const EASE = [0.22, 1, 0.36, 1] as const;
const IN_OUT_EASE = [0.45, 0, 0.55, 1] as const;
/** CSS ease-out. */
const FLIP_EASE = [0, 0, 0.58, 1] as const;
/** A stone of a new game flies this long. The last one starts after FLY_DOUBLING_MS per doubling of the stones. */
const FLY_MS = 800;
const FLY_DOUBLING_MS = 250;
/** A slow machine draws few frames, so an animation may end late, but never early. */
const EARLIEST = 0.8;
/** Position against the ease curve at the animation's own time. Dropped frames do not matter here, only rounding does. */
const TOLERANCE = 0.03;

type Bezier = readonly [number, number, number, number];
/** Or the y at a time fraction. */
type Curve = Bezier | ((t: number) => number);

/** The y of the ease curve at time fraction t (0..1). */
function easeAt(t: number, [x1, y1, x2, y2]: Bezier): number {
  const bezier = (s: number, p1: number, p2: number) => 3 * (1 - s) ** 2 * s * p1 + 3 * (1 - s) * s * s * p2 + s ** 3;
  let lo = 0;
  let hi = 1;
  for (let i = 0; i < 60; i++) {
    const mid = (lo + hi) / 2;
    if (bezier(mid, x1, x2) < t) lo = mid;
    else hi = mid;
  }
  return bezier((lo + hi) / 2, y1, y2);
}

/** The way back of a released stone over `way` stone widths: EASE over MS, but never slower than 2 stone widths per second. */
function wayBack(way: number): { ms: number; curve: Curve } {
  const at = (ms: number) => way * easeAt(ms / MS, EASE);
  let from = 0;
  while (at(from + 1) - at(from) > 0.002) from++;
  const ms = from + (way - at(from)) / 0.002;
  return { ms, curve: (t) => (t * ms < from ? at(t * ms) : at(from) + 0.002 * (t * ms - from)) / way };
}

/** What moves: the place of the stone, or the angle of a flip, in degrees. A pair is only timed. */
type Kind = 'place' | 'turn' | 'pair';

interface Track {
  /** Animations of the stone right after the release. */
  anims: { duration: number; end: number; playbackRate: number }[];
  /** Real ms from the release until the animations were over. */
  wall: number;
  from: number[];
  to: number[];
  /** On each drawn frame: the animation's own time in ms, and where the stone is. */
  samples: { time: number; at: number[] }[];
}

/** Waits for the next pointer release, then follows the animations it starts on one stone until they are over. */
async function track(page: Page, s: number, kind: Kind, act: () => Promise<unknown>): Promise<Track> {
  const armed = await page.evaluateHandle(
    ([s, kind]) => {
      const el = document.querySelector<HTMLElement>(`.table-host .stone[data-stone="${s}"][data-place]`)!;
      const read = () => {
        if (kind === 'turn') {
          const turn = el.querySelector('.turn');
          return [turn ? (Math.acos(new DOMMatrix(getComputedStyle(turn).transform).m11) * 180) / Math.PI : NaN, 0];
        }
        const r = el.getBoundingClientRect();
        return [r.x, r.y];
      };
      const done = new Promise<Track>((resolve) => {
        // The table handles the release first, further down the tree. Then its animations exist.
        const onUp = () => {
          const up = performance.now();
          const all = el.getAnimations({ subtree: true });
          const timing = (a: Animation) => (a.effect as KeyframeEffect).getComputedTiming();
          const anims = all.map((a) => ({
            duration: Number(timing(a).duration),
            end: Number(timing(a).endTime),
            playbackRate: a.playbackRate,
          }));
          const from = read();
          const samples: Track['samples'] = [];
          const step = () => {
            const time = Number(all[0]?.currentTime ?? 0);
            const running = all.some((a) => a.playState === 'running');
            if (running && el.isConnected) {
              samples.push({ time, at: read() });
              requestAnimationFrame(step);
            } else resolve({ anims, wall: performance.now() - up, from, to: kind === 'turn' ? [180 - from[0], 0] : read(), samples });
          };
          requestAnimationFrame(step);
        };
        addEventListener('pointerup', onUp, { once: true });
      });
      return { done };
    },
    [s, kind] as const,
  );
  await act();
  return armed.evaluate((a) => a.done);
}

function check(step: string, t: Track, ms: number, kind: Kind, curve: Curve) {
  expect(t.anims.length, `${step}: animations started by the release`).toBeGreaterThan(0);
  for (const a of t.anims) expect(a.playbackRate, `${step}: playback rate`).toBe(1);
  expect(Math.max(...t.anims.map((a) => a.end)), `${step}: nominal length`).toBeCloseTo(ms, 0);
  expect(t.wall, `${step}: real length`).toBeGreaterThan(ms * EARLIEST);
  if (kind === 'pair') return;
  const [dx, dy] = [t.to[0] - t.from[0], t.to[1] - t.from[1]];
  expect(Math.hypot(dx, dy), `${step}: way`).toBeGreaterThan(10);
  expect(t.samples.length, `${step}: drawn frames`).toBeGreaterThan(0);
  for (const { time, at } of t.samples) {
    const progress = ((at[0] - t.from[0]) * dx + (at[1] - t.from[1]) * dy) / (dx * dx + dy * dy);
    expect(Math.abs(progress - (typeof curve === 'function' ? curve(time / ms) : easeAt(time / ms, curve))), `${step}: progress ${progress.toFixed(2)} at ${time.toFixed(0)} ms`).toBeLessThan(TOLERANCE);
  }
}

/**
 * The speed of the browser's animation clock against real time, and the length of the fly-in.
 * The fly-in lasts over 2 s, so a late frame at either end changes the result by a few percent only.
 */
const measureFlyIn = (page: Page) =>
  page.evaluate(async () => {
    const timing = (a: Animation) => (a.effect as KeyframeEffect).getComputedTiming();
    const all = [...document.querySelectorAll('.table-host .stone')].flatMap((el) => el.getAnimations());
    const last = all.reduce((a, b) => (Number(timing(b).endTime) > Number(timing(a).endTime) ? b : a));
    await last.ready;
    const read = () =>
      new Promise<{ real: number; clock: number }>((resolve) =>
        requestAnimationFrame(() => resolve({ real: performance.now(), clock: Number(last.currentTime) })),
      );
    const begin = await read();
    let end = begin;
    while (last.playState === 'running') {
      const now = await read();
      if (last.playState === 'running') end = now;
    }
    return {
      span: end.real - begin.real,
      rate: (end.clock - begin.clock) / (end.real - begin.real),
      end: Number(timing(last).endTime),
      durations: [...new Set(all.map((a) => Number(timing(a).duration)))],
    };
  });

// Shelf mode, where the holder is.
for (const [name, stones] of [
  ['Easy', 80],
  ['Extreme', 144],
] as const) {
  test(`animations run at the same speed in every browser: ${name}, ${stones} stones`, async ({ page }, testInfo) => {
    test.setTimeout(60_000);
    await openShelf(page);
    await page.getByRole('button', { name, exact: true }).click();

    const fly = await measureFlyIn(page);
    expect(fly.durations, 'fly-in: length of one flight').toContain(FLY_MS);
    expect(fly.end, 'fly-in: nominal length').toBeCloseTo(FLY_DOUBLING_MS * Math.log2(stones) + FLY_MS, 0);
    expect(fly.span, 'fly-in: time measured').toBeGreaterThan(1000);
    expect(Math.abs(fly.rate - 1), `animation clock runs at ${fly.rate.toFixed(2)}x real time`).toBeLessThan(0.2);
    await waitLanded(page);

    const game = (await readGame(page)) as GameState;
    const { solution, upsideDown, faces } = game.deal;
    const free = faces.map((_, s) => s).filter((s) => canTap(game, s));
    const walls: Record<string, number> = { clockRate: fly.rate };
    const run = async (step: string, s: number, kind: Kind, ms: number, act: () => Promise<unknown>, curve: Curve = EASE) => {
      const t = await track(page, s, kind, act);
      walls[step] = t.wall;
      check(step, t, ms, kind, curve);
      await waitLanded(page);
    };

    const peeked = free[0];
    const at = await centre(stone(page, peeked));
    const press = await pointerDown(page, at);
    await press.move({ x: at.x, y: at.y - 30 });
    await press.move({ x: at.x, y: at.y - 60 });
    // A stone released before its drag was ever drawn has nothing to glide back from.
    await expect.poll(async () => Math.abs((await centre(stone(page, peeked))).y - (at.y - 60))).toBeLessThan(1);
    await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
    const glide = wayBack(60 / (await stone(page, peeked).evaluate((el) => parseFloat(getComputedStyle(el).width))));
    expect(glide.ms, 'the way back: shorter than the whole curve').toBeLessThan(MS);
    await run('peek', peeked, 'place', glide.ms, press.up, glide.curve);

    const back = free.find((s) => upsideDown[s]);
    if (back !== undefined) {
      await run('flip', back, 'turn', FLIP_MS, () => tap(stone(page, back)), FLIP_EASE);
      const outside = await emptyPoint(page);
      await run('turn back', back, 'turn', FLIP_MS, () => tapAt(page, outside.x, outside.y), FLIP_EASE);
    }

    // Follow the winning path up to its first pair. In Extreme the partner of the first stone comes much later.
    const holder: number[] = [];
    for (const s of solution) {
      const step = `stone ${s}`;
      if (holder.some((h) => matches(faces[h], faces[s]))) {
        // Flip if needed, then glide, rest for 50 ms, meet and fade. The stones meet at one speed: 300 ms for the 2.3 stone widths between the outer slots.
        const apart = holder.length - holder.findIndex((h) => matches(faces[h], faces[s]));
        await run('pair', s, 'pair', (upsideDown[s] ? FLIP_MS : 0) + MS + 50 + (await glideMs(page, s, holder.length, true)) + (MS * (1.1 * apart - 1)) / 2.3, () => tap(stone(page, s)));
        break;
      }
      if (upsideDown[s]) await run(`${step} flip`, s, 'turn', FLIP_MS, () => tap(stone(page, s)), FLIP_EASE);
      await run(`${step} glide`, s, 'place', await glideMs(page, s, holder.length), () => tap(stone(page, s)), IN_OUT_EASE);
      holder.push(s);
    }
    expect(walls, 'a pair was measured').toHaveProperty('pair');

    await testInfo.attach('measured', { body: JSON.stringify(walls), contentType: 'application/json' });
  });
}
