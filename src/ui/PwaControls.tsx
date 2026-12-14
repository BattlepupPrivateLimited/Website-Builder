import { useCallback, useEffect, useState } from 'react';
import { useRegisterSW } from 'virtual:pwa-register/react';
import {
  installButtonVisible,
  isStandaloneDisplay,
  readInstallDismissed,
  writeInstallDismissed,
} from './pwa';

/** Minimal shape of the deferred install prompt (not in lib.dom types). */
interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

function storageOrNull(): Storage | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

function detectStandalone(): boolean {
  const media =
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(display-mode: standalone)').matches;
  const navStandalone =
    (navigator as Navigator & { standalone?: boolean }).standalone === true;
  return isStandaloneDisplay(media, navStandalone);
}

/**
 * Install affordance state (SPEC-0004 requirement 5): captures
 * `beforeinstallprompt`, hides once installed or dismissed (dismissal is
 * persisted in localStorage), and on iOS Safari — where the event never
 * fires — simply never renders.
 */
export function usePwaInstall() {
  const [deferred, setDeferred] = useState<BeforeInstallPromptEvent | null>(null);
  const [dismissed, setDismissed] = useState(() =>
    readInstallDismissed(storageOrNull()),
  );
  const [installed, setInstalled] = useState(detectStandalone);

  useEffect(() => {
    const onBeforeInstall = (event: Event) => {
      event.preventDefault();
      setDeferred(event as BeforeInstallPromptEvent);
    };
    const onInstalled = () => {
      setInstalled(true);
      setDeferred(null);
    };
    window.addEventListener('beforeinstallprompt', onBeforeInstall);
    window.addEventListener('appinstalled', onInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', onBeforeInstall);
      window.removeEventListener('appinstalled', onInstalled);
    };
  }, []);

  const promptInstall = useCallback(async () => {
    if (!deferred) return;
    await deferred.prompt();
    const choice = await deferred.userChoice;
    setDeferred(null);
    if (choice.outcome === 'accepted') setInstalled(true);
  }, [deferred]);

  const dismissInstall = useCallback(() => {
    writeInstallDismissed(storageOrNull());
    setDismissed(true);
  }, []);

  const visible = installButtonVisible({
    canPrompt: deferred !== null,
    dismissed,
    installed,
  });

  return { visible, promptInstall, dismissInstall };
}

/** Toolbar Install button + dismissal. Renders nothing when not installable. */
export function InstallButton() {
  const { visible, promptInstall, dismissInstall } = usePwaInstall();
  if (!visible) return null;
  return (
    <>
      <button
        type="button"
        className="button ghost"
        onClick={() => void promptInstall()}
        title="Install Website Builder as an app"
      >
        Install app
      </button>
      <button
        type="button"
        className="button ghost pwa-dismiss"
        onClick={dismissInstall}
        aria-label="Dismiss install prompt"
        title="Dismiss"
      >
        ×
      </button>
    </>
  );
}

/**
 * Update/offline toast (SPEC-0004 requirement 6). With
 * `registerType: 'prompt'` a new build waits until the user asks for it —
 * the editor never reloads mid-edit. Dismissal is session-only.
 */
export function UpdateToast() {
  const {
    needRefresh: [needRefresh],
    offlineReady: [offlineReady],
    updateServiceWorker,
  } = useRegisterSW();
  const [dismissedUpdate, setDismissedUpdate] = useState(false);
  const [dismissedOffline, setDismissedOffline] = useState(false);

  if (needRefresh && !dismissedUpdate) {
    return (
      <div className="pwa-toast" role="status">
        <span>New version available.</span>
        <button
          type="button"
          className="button primary"
          onClick={() => void updateServiceWorker(true)}
        >
          Reload
        </button>
        <button
          type="button"
          className="button ghost"
          onClick={() => setDismissedUpdate(true)}
        >
          Dismiss
        </button>
      </div>
    );
  }
  if (offlineReady && !dismissedOffline) {
    return (
      <div className="pwa-toast" role="status">
        <span>Ready to work offline.</span>
        <button
          type="button"
          className="button ghost"
          onClick={() => setDismissedOffline(true)}
        >
          Dismiss
        </button>
      </div>
    );
  }
  return null;
}
