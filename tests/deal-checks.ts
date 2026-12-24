import { expect } from 'vitest';
import { isFree, neighbours } from '../src/game/free';
import { newGame, tapStone } from '../src/game/rules';
import type { Deal, Level } from '../src/game/types';

export const DEALS_PER_LEVEL = 30;
export const TEST_TIMEOUT_MS = 60_000;

/** Expected shape per level, written out from docs/DESIGN.md. */
export const LEVEL_CHECKS: Record<Level, { stones: number; layers: [number, number]; upsideDown: number }> = {
  easy: { stones: 48, layers: [2, 3], upsideDown: 5 },
  medium: { stones: 72, layers: [3, 4], upsideDown: 14 },
  hard: { stones: 100, layers: [4, 5], upsideDown: 40 },
  extreme: { stones: 120, layers: [5, 6], upsideDown: 40 },
};

/** Asserts every rule a generated deal must meet, and replays its solution. */
export function checkDeal(deal: Deal, level: Level, withUpsideDown = true): void {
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

  expect(upsideDown.filter(Boolean)).toHaveLength(withUpsideDown ? expected.upsideDown : 0);

  const counts = new Map<number, number>();
  for (const face of faces) {
    expect(face).toBeGreaterThanOrEqual(0);
    expect(face).toBeLessThanOrEqual(33);
    counts.set(face, (counts.get(face) ?? 0) + 1);
  }
  for (const [face, count] of counts) {
    expect(count % 2, `face ${face} appears ${count} times`).toBe(0);
  }

  // Replay by the rules of the game. An upside-down stone without a partner in the holder needs a second tap.
  expect(new Set(solution).size).toBe(n);
  let state = newGame(deal);
  let mostHeld = 0;
  for (const s of solution) {
    state = tapStone(state, s).state;
    if (!state.gone[s]) state = tapStone(state, s).state;
    expect(state.gone[s], `stone ${s} did not leave the board`).toBe(true);
    mostHeld = Math.max(mostHeld, state.holder.length);
  }
  expect(state.status).toBe('won');

  if (level === 'extreme') {
    expect(mostHeld).toBe(3);
    checkBuried(deal);
  }
}

/** Extreme only: no face shows all 4 stones, and most free stones are completed by a blocked one. */
function checkBuried({ positions, faces, solution }: Deal): void {
  const covered = ([z, x, y]: Deal['positions'][number]) =>
    [0, 1].every((dx) =>
      [0, 1].every((dy) =>
        positions.some((q) => q[0] > z && [0, 1].includes(x + dx - q[1]) && [0, 1].includes(y + dy - q[2])),
      ),
    );
  const shown = faces.filter((_, i) => !covered(positions[i]));
  for (const face of new Set(shown)) {
    expect(shown.filter((f) => f === face).length, `visible stones of face ${face}`).toBeLessThan(4);
  }

  const all = neighbours(positions);
  const start = positions.map(() => false);
  const waiting = new Map<number, number>();
  let free = 0;
  let buried = 0;
  for (const s of solution) {
    const partner = waiting.get(faces[s]);
    if (partner === undefined) {
      waiting.set(faces[s], s);
      continue;
    }
    waiting.delete(faces[s]);
    const count = [s, partner].filter((i) => isFree(all, start, i)).length;
    free += count;
    if (count === 1) buried++;
  }
  expect(buried / free).toBeGreaterThan(0.5);
}
