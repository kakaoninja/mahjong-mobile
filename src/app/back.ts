/** Not in TypeScript's DOM types yet. */
declare class CloseWatcher extends EventTarget {
  destroy(): void;
}

/**
 * Runs `action` on the next system back (gesture or button) instead of leaving the app. That works once: until the returned
 * function arms it again, a back leaves the app as usual.
 *
 * Two ways are armed together, and the first one that gets the back also ends the other:
 * - A CloseWatcher. It works right after opening the app. But a browser may have it and never pass the phone's back to it, and a
 *   page cannot find that out.
 * - A history entry (the guard) on top of the app's first one. It works everywhere, but Chrome skips it until the first tap.
 */
export function onBack(action: () => void): () => void {
  let armed = false;
  let moving = false;
  let watcher: CloseWatcher | undefined;
  const atGuard = () => Boolean(history.state?.guard);

  /** Goes to the guard while armed, and to the first entry otherwise. One step at a time, as history moves with a delay. */
  function settle() {
    if (moving || atGuard() === armed) return;
    moving = true;
    if (armed) history.forward();
    else history.back();
  }

  function spend() {
    armed = false;
    watcher?.destroy();
    settle();
    action();
  }

  function arm() {
    if (armed) return;
    armed = true;
    if ('CloseWatcher' in window) {
      watcher = new CloseWatcher();
      watcher.addEventListener('close', spend);
    }
    settle();
  }

  addEventListener('popstate', () => {
    if (moving) {
      moving = false;
      settle();
    } else if (armed && !atGuard()) spend();
  });
  if (!atGuard()) history.pushState({ guard: true }, '');
  arm();
  return arm;
}
