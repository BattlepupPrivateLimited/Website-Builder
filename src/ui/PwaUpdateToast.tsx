import { useState } from 'react';
import { useRegisterSW } from 'virtual:pwa-register/react';

/**
 * Update/offline toast (SPEC-0004 requirement 6). With
 * `registerType: 'prompt'` a new build waits until the user asks for it —
 * the editor never reloads mid-edit. Dismissal is session-only.
 * Split from PwaControls so the install button can lazy-load without
 * dragging this toast (and vice versa) into the initial bundle.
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
