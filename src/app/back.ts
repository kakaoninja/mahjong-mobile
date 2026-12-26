/**
 * Runs `action` on the system back gesture instead of leaving the app. The app puts one history entry (the guard) on top of its
 * first one. A back then only goes to the first entry, and forward() returns to the guard for the next back.
 *
 * Why forward() and not a new guard on every back: Chrome skips history entries that were added without a tap when the user goes
 * back. Pushing a new guard on every back would mark the first entry as such, and the next back would leave the app. Going forward
 * to the existing guard does not.
 */
export function onBack(action: () => void): void {
  if (!history.state?.guard) history.pushState({ guard: true }, '');
  addEventListener('popstate', () => {
    // Our own return to the guard: nothing to do.
    if (history.state?.guard) return;
    history.forward();
    action();
  });
}
