import { describe, expect, it } from 'vitest';
import { bezier, createMotions, neverSlower, timeOf } from '../src/view/motion';

const linear = bezier(1 / 3, 1 / 3, 2 / 3, 2 / 3);

describe('eases', () => {
  it('bezier follows cubic-bezier() of CSS', () => {
    // Values of ease-out and ease-in at half the time, as browsers give them.
    expect(bezier(0, 0, 0.58, 1)(0.5)).toBeCloseTo(0.6846, 3);
    expect(bezier(0.42, 0, 1, 1)(0.5)).toBeCloseTo(0.3154, 3);
    for (const t of [0, 0.2, 0.7, 1]) expect(linear(t)).toBeCloseTo(t, 5);
  });

  it('timeOf is the inverse of an ease', () => {
    const ease = bezier(0.45, 0, 0.55, 1);
    for (const far of [0.05, 0.5, 0.9]) expect(ease(timeOf(ease, far))).toBeCloseTo(far, 4);
  });

  it('neverSlower keeps the lowest speed until it arrives, and so arrives earlier', () => {
    const { ms, ease } = neverSlower(bezier(0.22, 1, 0.36, 1), 300, 0.002);
    expect(ms).toBeLessThan(300);
    expect(ease(1)).toBeCloseTo(1, 6);
    for (let t = 0; t < ms - 1; t++) expect(ease((t + 1) / ms) - ease(t / ms), `at ${t} ms`).toBeGreaterThan(0.0019);
  });
});

describe('motions', () => {
  it('begins with the frame after the start, however late that is', () => {
    const m = createMotions();
    m.rest(1, { left: 10 });
    m.tick(1000);
    m.start(1, { left: [[100, 20]] });
    expect(m.values(1).left).toBe(10);
    m.tick(5000);
    expect(m.values(1).left).toBe(10);
    m.tick(5050);
    expect(m.values(1).left).toBeCloseTo(15);
  });

  it('goes from step to step, waits, and stays at the last one', () => {
    const m = createMotions();
    m.start(1, { top: [[100, 0], [200, 10], [300, 10], [400, 0]] });
    m.tick(0);
    const at = (ms: number) => {
      m.tick(ms);
      return m.values(1).top;
    };
    expect([50, 150, 250, 350, 400, 9000].map(at)).toEqual([0, 5, 10, 5, 0, 0]);
  });

  it('a new movement goes on from where the stone is now, and leaves other values alone', () => {
    const m = createMotions();
    m.start(1, { left: [[100, 100]], turn: [[100, 1]] });
    m.tick(0);
    m.tick(50);
    m.start(1, { left: [[100, 0]] });
    expect(m.values(1).left).toBeCloseTo(50);
    m.tick(60);
    m.tick(110);
    expect(m.values(1).left).toBeCloseTo(25);
    expect(m.values(1).turn).toBe(1);
  });

  it('is over also when the frames in between were dropped, and then has nothing to draw', () => {
    const m = createMotions();
    m.start(1, { left: [[100, 100]] });
    expect(m.busy()).toBe(true);
    m.tick(0);
    expect(m.tick(60_000)).toEqual([1]);
    expect(m.values(1).left).toBe(100);
    expect(m.busy()).toBe(false);
    expect(m.tick(60_016)).toEqual([]);
  });

  it('a stone put somewhere is drawn once', () => {
    const m = createMotions();
    m.rest(3, { layer: 2 });
    expect(m.tick(0)).toEqual([3]);
    expect(m.busy()).toBe(false);
    expect(m.goal(3, 'layer')).toBe(2);
  });

  it('a stone that waits in its place for its fall is not on its way yet', () => {
    const motions = createMotions();
    motions.rest(0, { left: 10 });
    motions.start(0, { dy: [[100, 0], [200, 50]] });
    motions.tick(0);
    expect(motions.onItsWay(0)).toBe(false);
    motions.tick(150);
    expect(motions.onItsWay(0)).toBe(true);
    motions.start(0, { dy: [[100, 0]] });
    motions.tick(160);
    motions.tick(260);
    expect(motions.onItsWay(0)).toBe(false);
  });
});
