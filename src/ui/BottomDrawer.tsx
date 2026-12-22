import {
  useEffect,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from 'react';
import { clampDrawerHeight, DEFAULT_DRAWER_HEIGHT, MAX_DRAWER_HEIGHT, MIN_DRAWER_HEIGHT } from './panel-resize';

export type DrawerTab = 'tokens' | 'assets' | 'animation';

const STORAGE_KEY = 'website-builder:bottom-drawer:v1';

interface DrawerState {
  tab: DrawerTab | null;
  lastTab: DrawerTab;
  height: number;
  maximized: boolean;
}

function viewportHeight(): number | undefined {
  return typeof window === 'undefined' ? undefined : window.innerHeight;
}

function loadState(): DrawerState {
  const fallback: DrawerState = { tab: null, lastTab: 'tokens', height: DEFAULT_DRAWER_HEIGHT, maximized: false };
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as Partial<DrawerState>;
    const tab: DrawerTab | null =
      parsed.tab === 'tokens' || parsed.tab === 'assets' || parsed.tab === 'animation' ? parsed.tab : null;
    const lastTab: DrawerTab =
      parsed.lastTab === 'assets' || parsed.lastTab === 'animation' ? parsed.lastTab : 'tokens';
    return {
      tab,
      lastTab,
      height: clampDrawerHeight(
        typeof parsed.height === 'number' ? parsed.height : DEFAULT_DRAWER_HEIGHT,
        viewportHeight(),
      ),
      maximized: parsed.maximized === true && tab !== null,
    };
  } catch {
    return fallback;
  }
}

interface BottomDrawerProps {
  tokens: ReactNode;
  assets: ReactNode;
  animation?: ReactNode;
  tokenCount: number;
  assetCount: number;
  animationCount?: number;
  /** Contextual header action shown while the Tokens tab is active. */
  tokensAction?: ReactNode;
  /** Contextual header action shown while the Assets tab is active. */
  assetsAction?: ReactNode;
}

/**
 * Godot-style bottom dock (SPEC-0007 R1–R4): folded by default behind a slim
 * tab bar in the centre workspace column; click a tab (or the active tab
 * again), drag or keyboard-resize the sash, maximize over the workspace.
 * Open tab, height and maximized state persist in localStorage (editor
 * layout only — never project data). Both panes stay mounted while hidden
 * so in-progress panel drafts survive tab switches.
 */
export function BottomDrawer({ tokens, assets, animation, tokenCount, assetCount, animationCount = 0, tokensAction, assetsAction }: BottomDrawerProps) {
  const [initial] = useState(loadState);
  const [tab, setTab] = useState<DrawerTab | null>(initial.tab);
  const [lastTab, setLastTab] = useState<DrawerTab>(initial.lastTab);
  const [height, setHeight] = useState(initial.height);
  const [maximized, setMaximized] = useState(initial.maximized);
  // Panes mount on first visit only (lazy chunks stay unloaded until then);
  // once opened they stay mounted so drafts survive tab switches (R3).
  const [seenTabs, setSeenTabs] = useState<ReadonlySet<DrawerTab>>(
    () => (initial.tab ? new Set<DrawerTab>([initial.tab]) : new Set<DrawerTab>()),
  );
  const tabRefs = useRef<Partial<Record<DrawerTab, HTMLButtonElement | null>>>({});
  const dragRef = useRef<{ startY: number; startHeight: number } | null>(null);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({ tab, lastTab, height, maximized }));
    } catch {
      // Storage unavailable (private mode): layout simply stays session-only.
    }
  }, [tab, lastTab, height, maximized]);

  const open = tab !== null;

  const activate = (next: DrawerTab) => {
    if (tab === next) {
      setTab(null);
    } else {
      setTab(next);
      setLastTab(next);
      setSeenTabs((seen) => (seen.has(next) ? seen : new Set(seen).add(next)));
    }
  };

  const close = () => setTab(null);

  const resizeBy = (delta: number) => {
    setHeight((current) => clampDrawerHeight(current + delta, viewportHeight()));
  };

  const toggleFromSash = () => {
    if (tab !== null) setTab(null);
    else setTab(lastTab);
  };

  const beginDrag = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return;
    event.preventDefault();
    dragRef.current = { startY: event.clientY, startHeight: height };
    event.currentTarget.setPointerCapture(event.pointerId);
  };
  const moveDrag = (event: ReactPointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (!drag) return;
    setHeight(clampDrawerHeight(drag.startHeight + (drag.startY - event.clientY), viewportHeight()));
  };
  const endDrag = () => {
    dragRef.current = null;
  };

  const onSashKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    const step = event.shiftKey ? 48 : 16;
    if (event.key === 'ArrowUp') {
      event.preventDefault();
      resizeBy(step);
    } else if (event.key === 'ArrowDown') {
      event.preventDefault();
      resizeBy(-step);
    } else if (event.key === 'Home') {
      event.preventDefault();
      setHeight(clampDrawerHeight(MIN_DRAWER_HEIGHT, viewportHeight()));
    } else if (event.key === 'End') {
      event.preventDefault();
      setHeight(clampDrawerHeight(MAX_DRAWER_HEIGHT, viewportHeight()));
    }
  };

  const onSectionKeyDown = (event: ReactKeyboardEvent<HTMLElement>) => {
    if (event.key !== 'Escape' || tab === null) return;
    event.preventDefault();
    close();
    tabRefs.current[lastTab]?.focus();
  };

  const tabs: { id: DrawerTab; label: string; count: number }[] = [
    { id: 'tokens', label: 'Tokens', count: tokenCount },
    { id: 'assets', label: 'Assets', count: assetCount },
    ...(animation !== undefined ? [{ id: 'animation' as DrawerTab, label: 'Animation', count: animationCount }] : []),
  ];

  // Standard tablist keyboard model: arrows (and Home/End) move focus and
  // activate in one step; only the current tab sits in the page tab order.
  const onTabListKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    const keys = ['ArrowLeft', 'ArrowRight', 'Home', 'End'];
    if (!keys.includes(event.key)) return;
    event.preventDefault();
    const ids = tabs.map((entry) => entry.id);
    const index = Math.max(0, ids.indexOf(tab ?? ids[0]));
    let next = index;
    if (event.key === 'ArrowLeft') next = (index - 1 + ids.length) % ids.length;
    else if (event.key === 'ArrowRight') next = (index + 1) % ids.length;
    else if (event.key === 'Home') next = 0;
    else next = ids.length - 1;
    const target = ids[next];
    activate(target);
    tabRefs.current[target]?.focus();
  };
  const tabInOrder = tab ?? tabs[0]?.id;

  return (
    <section
      className={`bottom-drawer${open ? ' is-open' : ''}${open && maximized ? ' is-maximized' : ''}`}
      aria-label="Bottom panels"
      onKeyDown={onSectionKeyDown}
    >
      {open && !maximized && (
        <div
          role="separator"
          aria-orientation="horizontal"
          aria-label="Resize bottom panel"
          aria-valuemin={MIN_DRAWER_HEIGHT}
          aria-valuemax={MAX_DRAWER_HEIGHT}
          aria-valuenow={height}
          tabIndex={0}
          className="bottom-drawer-sash"
          onPointerDown={beginDrag}
          onPointerMove={moveDrag}
          onPointerUp={endDrag}
          onPointerCancel={endDrag}
          onKeyDown={onSashKeyDown}
          onDoubleClick={toggleFromSash}
        />
      )}
      <div className="bottom-drawer-bar">
        <div className="bottom-drawer-tabs" role="tablist" aria-label="Bottom panels" onKeyDown={onTabListKeyDown}>
          {tabs.map(({ id, label, count }) => (
            <button
              key={id}
              type="button"
              role="tab"
              id={`bottom-tab-${id}`}
              aria-selected={tab === id}
              aria-controls={`bottom-panel-${id}`}
              tabIndex={tabInOrder === id ? 0 : -1}
              className={`bottom-drawer-tab${tab === id ? ' is-active' : ''}`}
              ref={(element) => {
                tabRefs.current[id] = element;
              }}
              onClick={() => activate(id)}
            >
              {label} <span className="bottom-drawer-count">· {count}</span>
            </button>
          ))}
        </div>
        <span className="bottom-drawer-spacer" />
        {tab === 'tokens' ? tokensAction : tab === 'assets' ? assetsAction : null}
        <button
          type="button"
          className="button ghost bottom-drawer-icon-button"
          disabled={!open}
          aria-label={maximized ? 'Restore bottom panel' : 'Maximize bottom panel'}
          title={maximized ? 'Restore bottom panel' : 'Maximize bottom panel'}
          onClick={() => setMaximized((value) => !value)}
        >
          <span aria-hidden>{maximized ? '⤡' : '⤢'}</span>
        </button>
        <button
          type="button"
          className="button ghost bottom-drawer-icon-button"
          disabled={!open}
          aria-label="Close bottom panel"
          title="Close bottom panel"
          onClick={close}
        >
          <span aria-hidden>×</span>
        </button>
      </div>
      <div
        className="bottom-drawer-body"
        style={open && !maximized ? { height: `${height}px` } : undefined}
        hidden={!open}
      >
        <div
          role="tabpanel"
          id="bottom-panel-tokens"
          aria-labelledby="bottom-tab-tokens"
          className="bottom-drawer-pane"
          hidden={tab !== 'tokens'}
        >
          {seenTabs.has('tokens') ? tokens : null}
        </div>
        <div
          role="tabpanel"
          id="bottom-panel-assets"
          aria-labelledby="bottom-tab-assets"
          className="bottom-drawer-pane"
          hidden={tab !== 'assets'}
        >
          {seenTabs.has('assets') ? assets : null}
        </div>
        {animation !== undefined && (
          <div
            role="tabpanel"
            id="bottom-panel-animation"
            aria-labelledby="bottom-tab-animation"
            className="bottom-drawer-pane"
            hidden={tab !== 'animation'}
          >
            {seenTabs.has('animation') ? animation : null}
          </div>
        )}
      </div>
    </section>
  );
}
