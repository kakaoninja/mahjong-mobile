/** Not in TypeScript's DOM types yet. */
declare class CloseWatcher extends EventTarget {}

/**
 * Runs `action` on the next system back (gesture or button) instead of leaving the app. That works once: until the returned
 * function arms it again, a back leaves the app as usual.
 *
 * Chrome has CloseWatcher for this. History alone is not enough there: Chrome skips entries that were added without a tap, so a back
 * right after opening the app would leave it. Other browsers get a history entry (the guard) on top of the app's first one.
 */
export function onBack(action: () => void): () => void {
  if ('CloseWatcher' in window) {
    let armed = false;
    const arm = () => {
      if (armed) return;
      armed = true;
      new CloseWatcher().addEventListener('close', () => {
        armed = false;
        action();
      });
    };
    arm();
    return arm;
  }
  if (!history.state?.guard) history.pushState({ guard: true }, '');
  addEventListener('popstate', () => {
    // Our own return to the guard: nothing to do.
    if (!history.state?.guard) action();
  });
  return () => {
    if (!history.state?.guard) history.forward();
  };
}
