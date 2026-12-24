import { registerSW } from 'virtual:pwa-register';
import { startApp } from './app/app';

startApp(document.querySelector<HTMLElement>('#app')!);

registerSW({
  onRegisteredSW(_url, registration) {
    // A phone resumes the app without loading it again, so the browser would not look for a new version.
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') registration?.update().catch(() => {}); // Offline: try next time.
    });
  },
});
