// @vitest-environment jsdom
import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const sw = vi.hoisted(() => ({
  needRefresh: false,
  offlineReady: false,
  updateServiceWorker: vi.fn(async () => {}),
}));

vi.mock('virtual:pwa-register/react', () => ({
  useRegisterSW: () => ({
    needRefresh: [sw.needRefresh, () => {}],
    offlineReady: [sw.offlineReady, () => {}],
    updateServiceWorker: sw.updateServiceWorker,
  }),
}));

import { InstallButton } from './PwaControls';
import { UpdateToast } from './PwaUpdateToast';
import { INSTALL_DISMISSED_KEY } from './pwa';

function fakeInstallEvent(outcome: 'accepted' | 'dismissed' = 'accepted') {
  const prompt = vi.fn(async () => {});
  const event = new Event('beforeinstallprompt', { cancelable: true });
  Object.assign(event, {
    prompt,
    userChoice: Promise.resolve({ outcome }),
  });
  return { event, prompt };
}

beforeEach(() => {
  localStorage.clear();
  sw.needRefresh = false;
  sw.offlineReady = false;
  sw.updateServiceWorker.mockClear();
});

describe('InstallButton', () => {
  it('renders nothing until beforeinstallprompt fires, then prompts on click', async () => {
    render(<InstallButton />);
    expect(screen.queryByText('Install app')).toBeNull();

    const { event, prompt } = fakeInstallEvent();
    fireEvent(window, event);
    const button = await screen.findByText('Install app');
    fireEvent.click(button);
    expect(prompt).toHaveBeenCalledTimes(1);
  });

  it('dismissal persists in localStorage and hides the button', async () => {
    render(<InstallButton />);
    fireEvent(window, fakeInstallEvent().event);
    fireEvent.click(await screen.findByLabelText('Dismiss install prompt'));
    expect(localStorage.getItem(INSTALL_DISMISSED_KEY)).toBe('1');
    expect(screen.queryByText('Install app')).toBeNull();
  });

  it('stays hidden when previously dismissed', async () => {
    localStorage.setItem(INSTALL_DISMISSED_KEY, '1');
    render(<InstallButton />);
    fireEvent(window, fakeInstallEvent().event);
    expect(screen.queryByText('Install app')).toBeNull();
  });
});

describe('UpdateToast', () => {
  it('renders nothing without an update or offline-ready state', () => {
    render(<UpdateToast />);
    expect(screen.queryByText(/New version available/)).toBeNull();
    expect(screen.queryByText(/Ready to work offline/)).toBeNull();
  });

  it('Reload activates the waiting worker; Dismiss hides the toast', async () => {
    sw.needRefresh = true;
    const { rerender } = render(<UpdateToast />);
    fireEvent.click(await screen.findByText('Reload'));
    expect(sw.updateServiceWorker).toHaveBeenCalledWith(true);

    fireEvent.click(screen.getByText('Dismiss'));
    expect(screen.queryByText(/New version available/)).toBeNull();

    rerender(<UpdateToast />);
    expect(screen.queryByText(/New version available/)).toBeNull();
  });

  it('shows the offline-ready note dismissibly', async () => {
    sw.offlineReady = true;
    render(<UpdateToast />);
    expect(await screen.findByText(/Ready to work offline/)).toBeTruthy();
    fireEvent.click(screen.getByText('Dismiss'));
    expect(screen.queryByText(/Ready to work offline/)).toBeNull();
  });
});
