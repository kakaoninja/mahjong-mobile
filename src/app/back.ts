/** Not in TypeScript's DOM types yet. */
declare class CloseWatcher extends EventTarget {
  destroy(): void;
}

/**
 * Runs `action` on the next system back (gesture or button) instead of leaving the app. That works once: until the returned
 * function arms it again, a back leaves the app as usual.
 *
 * Two ways are armed together, and the first one that gets the back also ends the other:
 * - A CloseWatcher. In Chrome it works right after opening the app. But a browser may have it and never pass the phone's back to
 *   it, and a page cannot find that out.
 * - A history entry (the guard) on top of the app's first one. Firefox needs it for the CloseWatcher too: without an entry to go
 *   back to, it closes the app and asks nobody. And it counts only entries that were tapped while they were the current one. So
 *   the guard comes with the first tap, not before: the tap has to belong to the first entry. Until then, back closes the app there.
 */
export function onBack(action: () => void): () => void {
  let armed = false;
  let moving = false;
  let watcher: CloseWatcher | undefined;
  let tapped = false;
  const atGuard = () => Boolean(history.state?.guard);
  let hasGuard = atGuard();

  /** Goes to the guard while armed, and to the first entry otherwise. One step at a time, as history moves with a delay. */
  function settle() {
    if (moving || atGuard() === armed) return;
    if (!hasGuard) {
      if (!tapped) return;
      hasGuard = true;
      history.pushState({ guard: true }, '');
      return;
    }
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
  addEventListener('click', () => {
    tapped = true;
    settle();
  });
  arm();
  return arm;
}
