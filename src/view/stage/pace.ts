/** Shares of the full resolution, tried one after the other. */
const SHARES = [1, 0.7, 0.5, 0.35];
/** So many frames are looked at together. */
const WINDOW = 8;
/** Longer than this from one frame to the next is slow, in ms. */
const SLOW = 26;

/**
 * Finds the resolution at which a device can keep up, from the time between the frames of its animations.
 * One slow frame does not count, only a typical one. If less resolution does not help, the device is not slow but, for example,
 * saves power by drawing only 30 times a second: then it takes the last step back and stays there.
 * `slow`: the device has no graphics card, so there is no need to try the high ones.
 */
export function createPace(slow: boolean) {
  let level = slow ? 2 : 0;
  let fixed = false;
  /** The typical time before the resolution was lowered, until it is clear whether that helped. */
  let before = 0;
  let last = 0;
  const times: number[] = [];

  return {
    get share() {
      return SHARES[level]!;
    },
    /** A frame of a running animation is about to be drawn, `now` in ms. */
    frame(now: number) {
      if (last > 0) times.push(now - last);
      last = now;
      if (fixed || times.length < WINDOW) return;
      const typical = times.sort((a, b) => a - b)[WINDOW / 2]!;
      times.length = 0;
      if (before > 0 && typical > before * 0.85) {
        level--;
        fixed = true;
        return;
      }
      before = 0;
      if (typical > SLOW && level < SHARES.length - 1) {
        before = typical;
        level++;
      }
    },
    /** The animation is over. */
    rest() {
      last = 0;
    },
  };
}
