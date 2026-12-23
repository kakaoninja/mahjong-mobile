import { test } from 'vitest';
import { generateDeal } from '../src/game/deal';
import { checkDeal, DEALS_PER_LEVEL, TEST_TIMEOUT_MS } from './deal-checks';

for (let i = 1; i <= DEALS_PER_LEVEL; i++) {
  test('easy deal ' + i + ' is generated and cleared by its solution', () => {
    checkDeal(generateDeal('easy'), 'easy');
  }, TEST_TIMEOUT_MS);
}
