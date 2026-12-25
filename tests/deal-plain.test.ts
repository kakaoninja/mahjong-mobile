import { test } from 'vitest';
import { generateDeal } from '../src/game/deal';
import { checkDeal, TEST_TIMEOUT_MS } from './deal-checks';
import { LEVELS } from '../src/game/types';
import type { Mode, StoneSet } from '../src/game/types';

// Without upside-down stones: one deal per level, mode and stone set.
for (const level of LEVELS) {
  for (const mode of ['shelf', 'classic'] as Mode[]) {
    for (const stoneSet of ['riichi', 'traditional'] as StoneSet[]) {
      test(`${level} ${mode} ${stoneSet} without upside-down stones is cleared by its solution`, () => {
        checkDeal(generateDeal(level, { mode, stoneSet, upsideDown: false }), level, mode, stoneSet, false);
      }, TEST_TIMEOUT_MS);
    }
  }
}
