import { expect } from 'vitest';
import { isFree, neighbours } from '../src/game/free';
import type { Deal, Level } from '../src/game/types';

export const DEALS_PER_LEVEL = 30;
export const TEST_TIMEOUT_MS = 60_000;

/** Expected shape per level, written out from docs/DESIGN.md. */
export const LEVEL_CHECKS: Record<Level, { stones: number; layers: [number, number]; upsideDownShare: number }> = {
  easy: { stones: 48, layers: [2, 3], upsideDownShare: 0.1 },
  medium: { stones: 72, layers: [3, 4], upsideDownShare: 0.2 },
  hard: { stones: 100, layers: [4, 5], upsideDownShare: 0.4 },
};

/** Asserts every rule a generated deal must meet, and replays its solution. */
export function checkDeal(deal: Deal, level: Level): void {
  const expected = LEVEL_CHECKS[level];
  const n = expected.stones;
  const { positions, faces, upsideDown, solution } = deal;

  expect(deal.level).toBe(level);
  expect(positions).toHaveLength(n);
  expect(faces).toHaveLength(n);
  expect(upsideDown).toHaveLength(n);

  const maxX = Math.max(...positions.map((p) => p[1]));
  const maxY = Math.max(...positions.map((p) => p[2]));
  expect(Math.min(...positions.map((p) => p[1]))).toBe(0);
  expect(Math.min(...positions.map((p) => p[2]))).toBe(0);
  expect(maxX).toBeLessThanOrEqual(8); // 5 stones wide
  expect(maxY).toBeLessThanOrEqual(12); // 7 stones tall

  const layers = Math.max(...positions.map((p) => p[0])) + 1;
  expect(layers).toBeGreaterThanOrEqual(expected.layers[0]);
  expect(layers).toBeLessThanOrEqual(expected.layers[1]);

  for (let i = 0; i < n; i++) {
    for (let j = i + 1; j < n; j++) {
      const [zi, xi, yi] = positions[i];
      const [zj, xj, yj] = positions[j];
      const overlap = zi === zj && Math.abs(xi - xj) < 2 && Math.abs(yi - yj) < 2;
      expect(overlap, `stones ${i} and ${j} overlap`).toBe(false);
    }
  }

  expect(upsideDown.filter(Boolean)).toHaveLength(Math.round(n * expected.upsideDownShare));

  const counts = new Map<number, number>();
  for (const face of faces) {
    expect(face).toBeGreaterThanOrEqual(0);
    expect(face).toBeLessThanOrEqual(33);
    counts.set(face, (counts.get(face) ?? 0) + 1);
  }
  for (const [face, count] of counts) {
    expect(count % 2, `face ${face} appears ${count} times`).toBe(0);
  }

  // Replay: both stones of a pair must be free before either is removed.
  const all = neighbours(positions);
  const gone = positions.map(() => false);
  const removed = new Set<number>();
  expect(solution).toHaveLength(n / 2);
  for (const [a, b] of solution) {
    expect(a).not.toBe(b);
    expect(faces[a]).toBe(faces[b]);
    expect(isFree(all, gone, a), `stone ${a} is not free`).toBe(true);
    expect(isFree(all, gone, b), `stone ${b} is not free`).toBe(true);
    gone[a] = true;
    gone[b] = true;
    removed.add(a);
    removed.add(b);
  }
  expect(removed.size).toBe(n);
}
