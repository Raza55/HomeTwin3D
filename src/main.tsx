import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { HashRouter } from 'react-router';
import { registerSW } from 'virtual:pwa-register';
import { isPhoneRoute, startSharedInstallation, watchSharedUpdates } from './services/sharedStore';
import { reloadOnce, watchBuildUpdates } from './services/buildWatch';
import { mayReload } from './services/reloadGuard';
import { loadStartPage, startPath } from './services/startPage';
import { getSetting } from './services/settingsStore';
import './App.css';
import './kiosk.css';
import './uiScale.css';

// Shared assets and lazy chunks can take a moment on the first visit.
const root = document.getElementById('root')!;
root.innerHTML = '<div class="app-loading" role="status">HomeTwin3D … <span class="app-loading-progress"></span></div>';

// After an update the server no longer has the old hashed chunks. Reload once
// (at most once a minute) to get the new version instead of a blank page.
window.addEventListener('vite:preloadError', (event) => {
  if (reloadOnce()) event.preventDefault();
});

/** Phone pages (also the automatic start page on small screens) do not need the 3D model. */
function startsOnPhonePage(): boolean {
  const hash = window.location.hash;
  if (isPhoneRoute(hash)) return true;
  const path = hash.replace(/^#/, '').split('?')[0];
  if (path && path !== '/') return false;
  return startPath(loadStartPage(), window.matchMedia('(max-width: 600px)').matches) === '/mobile';
}

/** Last resort before React exists: plain text in the stored language and a reload button. */
function showStartFailure(): void {
  const english = getSetting('misc').language === 'en-GB';
  root.innerHTML = '<div class="app-loading" role="alert"><p></p><button type="button"></button></div>';
  root.querySelector('p')!.textContent = english ? 'HomeTwin3D could not be loaded.' : 'HomeTwin3D konnte nicht geladen werden.';
  const action = root.querySelector('button')!;
  action.textContent = english ? 'Reload' : 'Neu laden';
  action.addEventListener('click', () => window.location.reload());
}

async function importApp(): Promise<typeof import('./App')> {
  const waits = [1000, 3000];
  for (let attempt = 0; ; attempt++) {
    try {
      return await import('./App');
    } catch (error) {
      if (attempt >= waits.length) throw error;
      await new Promise(resolve => setTimeout(resolve, waits[attempt]));
    }
  }
}

// Take the newest shared installation (config, model, objects, installation
// values) before the app reads its local copies; offline or without a server
// this returns quickly. The app is imported afterwards: its modules read the
// installation's entity IDs when they load. Phone pages skip the model download;
// the board and the editor fetch it with progress (ensureSharedModel).
const progress = root.querySelector<HTMLElement>('.app-loading-progress');
void startSharedInstallation({
  model: !startsOnPhonePage(),
  onProgress: fraction => { if (progress && fraction !== null) progress.textContent = `${Math.round(fraction * 100)} %`; },
}).finally(async () => {
  let App: (typeof import('./App'))['default'];
  try {
    App = (await importApp()).default;
  } catch (error) {
    console.error('[Start] App could not be loaded:', error);
    if (!reloadOnce()) showStartFailure();
    return;
  }
  createRoot(root).render(
    <StrictMode>
      <HashRouter>
        <App />
      </HashRouter>
    </StrictMode>,
  );
  watchSharedUpdates();
  watchBuildUpdates();
});

if (import.meta.env.PROD) {
  // Auto-update the installed app when a new production version is available.
  const reload = () => { if (mayReload(0)) window.location.reload(); else setTimeout(reload, 5000); };
  registerSW({ immediate: true, onNeedReload: reload });
} else if ('serviceWorker' in navigator) {
  // A previously installed production worker can otherwise serve stale UI during development.
  const appScope = new URL(import.meta.env.BASE_URL, window.location.origin).href;
  void navigator.serviceWorker.getRegistrations().then(async (registrations) => {
    const matching = registrations.filter((registration) => registration.scope.startsWith(appScope));
    if (!matching.length) return;
    const wasControlled = navigator.serviceWorker.controller !== null;
    const results = await Promise.all(matching.map((registration) => registration.unregister()));
    if (wasControlled && results.some(Boolean) && !sessionStorage.getItem('dev-service-worker-cleared')) {
      sessionStorage.setItem('dev-service-worker-cleared', 'true');
      window.location.reload();
    }
  });
}
