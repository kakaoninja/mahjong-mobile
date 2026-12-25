import { test } from 'vitest';
import { generateDeal } from '../src/game/deal';
import type { Level, Mode, StoneSet } from '../src/game/types';
import { checkDeal, DEALS_PER_COMBO, TEST_TIMEOUT_MS } from './deal-checks';

const MODES: Mode[] = ['shelf', 'classic'];
const STONE_SETS: StoneSet[] = ['riichi', 'traditional'];

/** One test per deal of every mode and stone set of a level. */
export function levelTests(level: Level): void {
  for (const mode of MODES) {
    for (const stoneSet of STONE_SETS) {
      for (let i = 1; i <= DEALS_PER_COMBO; i++) {
        test(`${level} ${mode} ${stoneSet} deal ${i} is generated and cleared by its solution`, () => {
          checkDeal(generateDeal(level, { mode, stoneSet, upsideDown: true }), level, mode, stoneSet);
        }, TEST_TIMEOUT_MS);
      }
    }
  }
}
