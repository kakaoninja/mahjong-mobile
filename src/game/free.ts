import type { Position } from './types';

export interface Neighbours {
  readonly above: readonly number[];
  readonly left: readonly number[];
  readonly right: readonly number[];
}

const overlaps = (a: number, b: number) => Math.abs(a - b) < 2;

/** For each stone, the stones that can block it. */
export function neighbours(positions: readonly Position[]): Neighbours[] {
  const where = (test: (q: Position) => boolean) => positions.flatMap((q, i) => (test(q) ? [i] : []));
  return positions.map(([z, x, y]) => ({
    above: where((q) => q[0] > z && overlaps(q[1], x) && overlaps(q[2], y)),
    left: where((q) => q[0] === z && q[1] === x - 2 && overlaps(q[2], y)),
    right: where((q) => q[0] === z && q[1] === x + 2 && overlaps(q[2], y)),
  }));
}

/** Free: still on the board, nothing on top, and the left or the right side is open. */
export function isFree(all: readonly Neighbours[], gone: readonly boolean[], stone: number): boolean {
  const n = all[stone];
  const open = (stones: readonly number[]) => stones.every((s) => gone[s]);
  return !gone[stone] && open(n.above) && (open(n.left) || open(n.right));
}
