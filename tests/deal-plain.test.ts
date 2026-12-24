import { test } from 'vitest';
import { generateDeal } from '../src/game/deal';
import { checkDeal, TEST_TIMEOUT_MS } from './deal-checks';

const LEVELS = ['easy', 'medium', 'hard', 'extreme'] as const;
const DEALS = 3;

for (const level of LEVELS) {
  for (let i = 1; i <= DEALS; i++) {
    test(`${level} deal ${i} without upside-down stones is generated and cleared by its solution`, () => {
      checkDeal(generateDeal(level, false), level, false);
    }, TEST_TIMEOUT_MS);
  }
}
