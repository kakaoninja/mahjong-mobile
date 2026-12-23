import { expect, test } from 'vitest';
import { isFree, neighbours } from '../src/game/free';
import type { Position } from '../src/game/types';

const row: Position[] = [[0, 0, 0], [0, 2, 1], [0, 4, 0], [1, 0, 0]];

test('a stone is blocked from above or when both sides are closed', () => {
  const n = neighbours(row);
  const gone = [false, false, false, false];
  expect(row.map((_, i) => isFree(n, gone, i))).toEqual([false, false, true, true]);
});

test('removing a neighbour frees a stone, and a gone stone is never free', () => {
  const n = neighbours(row);
  const gone = [false, false, true, true];
  expect(row.map((_, i) => isFree(n, gone, i))).toEqual([true, true, false, false]);
});
