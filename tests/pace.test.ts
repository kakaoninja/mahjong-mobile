import { describe, expect, it } from 'vitest';
import { createPace } from '../src/view/stage/pace';

/** Draws frames whose time depends on the resolution, one animation after the other. */
function run(pace: ReturnType<typeof createPace>, frames: number, ms: (share: number, i: number) => number) {
  let now = 1000;
  for (let i = 0; i < frames; i++) pace.frame((now += ms(pace.share, i)));
  pace.rest();
}

describe('createPace', () => {
  it('keeps the full resolution on a fast device, also after single slow frames', () => {
    const pace = createPace(false);
    run(pace, 200, (_, i) => (i % 5 === 0 ? 120 : 16.7));
    expect(pace.share).toBe(1);
  });

  it('lowers the resolution until the device keeps up, and stays there', () => {
    const pace = createPace(false);
    const slow = (share: number) => 60 * share * share;
    run(pace, 200, slow);
    expect(slow(pace.share)).toBeLessThanOrEqual(30);
    const found = pace.share;
    run(pace, 200, slow);
    expect(pace.share).toBe(found);
  });

  it('goes back to the full resolution if less does not help, as with 30 frames a second to save power', () => {
    const pace = createPace(false);
    run(pace, 200, () => 33.3);
    expect(pace.share).toBe(1);
  });

  it('does not count the pause between two animations', () => {
    const pace = createPace(false);
    for (let i = 0; i < 50; i++) run(pace, 2, () => 16.7);
    expect(pace.share).toBe(1);
  });
});
