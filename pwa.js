const LAUNCH_KEY = 'positionlab_launch_screen';
const LAST_SCREEN_KEY = 'positionlab_last_screen';
const routes = {
  calculator: '?view=calculator',
  positionlab: 'beta/',
  screener: 'screener/'
};

function readPreference(key) {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function writePreference(key, value) {
  try {
    localStorage.setItem(key, value);
    return true;
  } catch {
    return false;
  }
}

function launchPreference() {
  const preference = readPreference(LAUNCH_KEY);
  return preference === 'last' || Object.hasOwn(routes, preference) ? preference : 'calculator';
}

export function initializePwa() {
  const screen = document.body.dataset.pwaView;
  const page = new URL(location.href);
  const base = new URL(screen === 'calculator' ? './' : '../', page);

  if (screen === 'calculator' && page.pathname === base.pathname && !page.searchParams.has('view')) {
    const preference = launchPreference();
    const destination = preference === 'last' ? readPreference(LAST_SCREEN_KEY) : preference;
    if (destination !== 'calculator' && Object.hasOwn(routes, destination)) {
      location.replace(new URL(routes[destination], base));
      return;
    }
  }

  if (!document.querySelector('link[rel="manifest"]')) {
    const manifest = document.createElement('link');
    manifest.rel = 'manifest';
    manifest.href = new URL('manifest.json', base);
    document.head.append(manifest);
  }

  writePreference(LAST_SCREEN_KEY, screen);
  window.addEventListener('pageshow', () => writePreference(LAST_SCREEN_KEY, screen));

  document.body.insertAdjacentHTML('beforeend', `
    <nav class="pwa-nav" aria-label="App navigation">
      <a data-pwa-screen="calculator">Calculator</a>
      <a data-pwa-screen="positionlab">PositionLab</a>
      <a data-pwa-screen="screener">Screener</a>
      <button type="button" data-pwa-settings>Settings</button>
    </nav>
    <dialog class="pwa-settings" aria-labelledby="pwa-settings-title">
      <h2 id="pwa-settings-title">App settings</h2>
      <label for="pwa-launch-screen">Default opening screen</label>
      <select id="pwa-launch-screen">
        <option value="calculator">Calculator</option>
        <option value="positionlab">PositionLab</option>
        <option value="screener">Screener</option>
        <option value="last">Last used</option>
      </select>
      <p class="pwa-preference-status" role="status" hidden></p>
      <p class="pwa-offline-status" role="status">Preparing offline access…</p>
      <p class="pwa-install-help" hidden></p>
      <div class="pwa-settings-actions">
        <button type="button" data-pwa-install hidden>Install app</button>
        <form method="dialog"><button type="submit" autofocus>Done</button></form>
      </div>
    </dialog>
  `);

  for (const [destination, path] of Object.entries(routes)) {
    const link = document.querySelector(`[data-pwa-screen="${destination}"]`);
    link.href = new URL(path, base).href;
    if (destination === screen) link.setAttribute('aria-current', 'page');
    link.addEventListener('click', event => {
      if (!event.defaultPrevented && event.button === 0 &&
          !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey) {
        writePreference(LAST_SCREEN_KEY, destination);
      }
    });
  }

  const dialog = document.querySelector('.pwa-settings');
  const launchSelect = dialog.querySelector('#pwa-launch-screen');
  const preferenceStatus = dialog.querySelector('.pwa-preference-status');
  document.querySelector('[data-pwa-settings]').addEventListener('click', () => {
    launchSelect.value = launchPreference();
    preferenceStatus.hidden = true;
    dialog.showModal();
  });
  launchSelect.addEventListener('change', () => {
    preferenceStatus.hidden = writePreference(LAUNCH_KEY, launchSelect.value);
    preferenceStatus.textContent = 'Unable to save this preference on this device.';
  });

  setupInstall(dialog);
  setupOffline(dialog.querySelector('.pwa-offline-status'), base);

  const viewport = window.visualViewport;
  if (viewport) {
    const updateKeyboardLayout = () => {
      const editing = document.activeElement?.matches('input, textarea, [contenteditable]');
      document.documentElement.classList.toggle(
        'pwa-keyboard-open',
        editing && viewport.scale === 1 && window.innerHeight - viewport.height > 120
      );
    };
    viewport.addEventListener('resize', updateKeyboardLayout);
    document.addEventListener('focusin', updateKeyboardLayout);
    document.addEventListener('focusout', () => requestAnimationFrame(updateKeyboardLayout));
  }
}

function setupInstall(dialog) {
  const button = dialog.querySelector('[data-pwa-install]');
  const help = dialog.querySelector('.pwa-install-help');
  let installPrompt;
  const standalone = matchMedia('(display-mode: standalone)').matches || navigator.standalone;

  if (!standalone) {
    help.hidden = false;
    help.textContent = /iPhone|iPad|iPod/.test(navigator.userAgent) ||
      (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
      ? 'In Safari, open Share and choose Add to Home Screen.'
      : 'Open the browser menu and choose Install app or Add to Home Screen.';
  }

  window.addEventListener('beforeinstallprompt', event => {
    event.preventDefault();
    installPrompt = event;
    button.hidden = false;
    help.hidden = true;
  });

  button.addEventListener('click', async () => {
    const prompt = installPrompt;
    installPrompt = null;
    button.hidden = true;
    await prompt?.prompt();
  });

  window.addEventListener('appinstalled', () => {
    button.hidden = true;
    help.hidden = true;
  });
}

async function setupOffline(status, base) {
  const unavailable = () => {
    status.textContent = 'Offline access is unavailable. Open the app online to try again.';
  };

  if (!('serviceWorker' in navigator)) {
    unavailable();
    return;
  }

  try {
    const registration = await navigator.serviceWorker.register(new URL('sw.js', base), {
      scope: base.pathname,
      updateViaCache: 'none'
    });
    const worker = registration.installing;
    worker?.addEventListener('statechange', () => {
      if (worker.state === 'redundant' && !registration.active) unavailable();
    });
    const checkOffline = () => {
      (navigator.serviceWorker.controller ?? registration.active)?.postMessage('positionlab:offline-status');
    };
    navigator.serviceWorker.addEventListener('message', event => {
      if (event.source?.scriptURL === new URL('sw.js', base).href && event.data === 'positionlab:offline-ready') {
        status.textContent = 'Calculators and watchlists are ready to use offline.';
      }
    });
    navigator.serviceWorker.addEventListener('controllerchange', checkOffline);
    await navigator.serviceWorker.ready;
    checkOffline();
  } catch {
    unavailable();
  }
}
