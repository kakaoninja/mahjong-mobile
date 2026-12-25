import { expect } from 'vitest';
import { isFree, neighbours } from '../src/game/free';
import { kindOf } from '../src/game/faces';
import { newGame, tapStone } from '../src/game/rules';
import type { Deal, Level, Mode, StoneSet } from '../src/game/types';
import { FIRST_FLOWER } from '../src/game/faces';

export const DEALS_PER_COMBO = 4;
export const TEST_TIMEOUT_MS = 60_000;

/** Expected shape per level, written out from docs/DESIGN.md, "Levels". */
export const LEVEL_CHECKS: Record<Level, { width: number; height: number; layers: [number, number]; upsideDown: number; stones: Record<StoneSet, number> }> = {
  easy: { width: 5, height: 7, layers: [2, 3], upsideDown: 8, stones: { traditional: 80, riichi: 80 } },
  medium: { width: 5, height: 7, layers: [3, 4], upsideDown: 20, stones: { traditional: 100, riichi: 100 } },
  hard: { width: 5, height: 7, layers: [4, 5], upsideDown: 48, stones: { traditional: 120, riichi: 120 } },
  extreme: { width: 5, height: 7, layers: [5, 6], upsideDown: 48, stones: { traditional: 144, riichi: 136 } },
  large: { width: 6, height: 8, layers: [4, 5], upsideDown: 48, stones: { traditional: 144, riichi: 136 } },
  huge: { width: 7, height: 9, layers: [4, 5], upsideDown: 48, stones: { traditional: 144, riichi: 136 } },
};

/** Shelf Extreme, Large and Huge use the buried dealing, which keeps a kind from showing all four stones. */
export function isBuried(level: Level, mode: Mode): boolean {
  return mode === 'shelf' && (level === 'extreme' || level === 'large' || level === 'huge');
}

/** Asserts every rule a generated deal must meet, and replays its solution by the rules of its mode. */
export function checkDeal(deal: Deal, level: Level, mode: Mode, stoneSet: StoneSet, withUpsideDown = true): void {
  const expected = LEVEL_CHECKS[level];
  const n = expected.stones[stoneSet];
  const { positions, faces, upsideDown, solution } = deal;

  expect(deal.level).toBe(level);
  expect(deal.mode).toBe(mode);
  expect(deal.stoneSet).toBe(stoneSet);
  expect(positions).toHaveLength(n);
  expect(faces).toHaveLength(n);
  expect(upsideDown).toHaveLength(n);

  // Board: x 0..2w-2 and y 0..2h-2 in half stones.
  const maxX = Math.max(...positions.map((p) => p[1]));
  const maxY = Math.max(...positions.map((p) => p[2]));
  expect(Math.min(...positions.map((p) => p[1]))).toBe(0);
  expect(Math.min(...positions.map((p) => p[2]))).toBe(0);
  expect(maxX).toBeLessThanOrEqual(2 * expected.width - 2);
  expect(maxY).toBeLessThanOrEqual(2 * expected.height - 2);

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

  // Faces 0..33: at most 4 each, even count. Flowers and seasons: at most 1 each, even count of the kind.
  const counts = new Map<number, number>();
  for (const face of faces) {
    expect(face).toBeGreaterThanOrEqual(0);
    expect(face).toBeLessThanOrEqual(stoneSet === 'traditional' ? 41 : 33);
    counts.set(face, (counts.get(face) ?? 0) + 1);
  }
  for (const [face, count] of counts) {
    expect(count, `face ${face} appears ${count} times`).toBeLessThanOrEqual(face >= FIRST_FLOWER ? 1 : 4);
  }
  for (let kind = 0; kind < FIRST_FLOWER; kind++) {
    expect((counts.get(kind) ?? 0) % 2, `face ${kind} count is odd`).toBe(0);
  }
  for (const first of [FIRST_FLOWER, 38]) {
    const kindCount = [0, 1, 2, 3].reduce((sum, i) => sum + (counts.get(first + i) ?? 0), 0);
    expect(kindCount % 2, `kind of face ${first} count is odd`).toBe(0);
  }
  expect(faces.length).toBe(n);
  if (stoneSet === 'riichi') {
    expect(Math.max(...faces)).toBeLessThan(FIRST_FLOWER);
  } else {
    expect(counts.size).toBeGreaterThan(0);
  }

  expect(new Set(solution).size).toBe(n);
  replay(deal, mode);

  if (isBuried(level, mode)) {
    checkBuried(deal);
  }
}

/**
 * Clears the board with the solution. In Shelf each stone is tapped once, a second tap if it waits in the holder.
 * In Classic the solution is a list of pairs: tap a, then b, and tap b again if they are not yet gone.
 */
function replay(deal: Deal, mode: Mode): void {
  const { solution } = deal;
  let state = newGame(deal);
  if (mode === 'classic') {
    for (let i = 0; i < solution.length; i += 2) {
      const [a, b] = [solution[i], solution[i + 1]];
      state = tapStone(state, a).state;
      state = tapStone(state, b).state;
      if (!state.gone[b]) state = tapStone(state, b).state;
      expect(state.gone[a], `stone ${a} did not leave the board`).toBe(true);
      expect(state.gone[b], `stone ${b} did not leave the board`).toBe(true);
    }
  } else {
    let mostHeld = 0;
    for (const s of solution) {
      state = tapStone(state, s).state;
      if (!state.gone[s]) state = tapStone(state, s).state;
      expect(state.gone[s], `stone ${s} did not leave the board`).toBe(true);
      mostHeld = Math.max(mostHeld, state.holder.length);
    }
    if (deal.level === 'extreme' || deal.level === 'large' || deal.level === 'huge') {
      expect(mostHeld).toBe(3);
    }
  }
  expect(state.status).toBe('won');
}

/** Buried levels: no kind shows all four stones, and most free stones are completed by a blocked one. */
function checkBuried({ positions, faces, solution }: Deal): void {
  const covered = ([z, x, y]: Deal['positions'][number]) =>
    [0, 1].every((dx) =>
      [0, 1].every((dy) =>
        positions.some((q) => q[0] > z && [0, 1].includes(x + dx - q[1]) && [0, 1].includes(y + dy - q[2])),
      ),
    );
  const shown = faces.filter((_, i) => !covered(positions[i])).map(kindOf);
  for (const kind of new Set(shown)) {
    expect(shown.filter((k) => k === kind).length, `visible stones of kind ${kind}`).toBeLessThan(4);
  }

  const all = neighbours(positions);
  const start = positions.map(() => false);
  const waiting = new Map<number, number>();
  let free = 0;
  let buried = 0;
  for (const s of solution) {
    const partner = waiting.get(kindOf(faces[s]));
    if (partner === undefined) {
      waiting.set(kindOf(faces[s]), s);
      continue;
    }
    waiting.delete(kindOf(faces[s]));
    const count = [s, partner].filter((i) => isFree(all, start, i)).length;
    free += count;
    if (count === 1) buried++;
  }
  expect(buried / free).toBeGreaterThan(0.5);
}
