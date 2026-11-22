import {
  useEffect,
  useId,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import { sidebarMinWidth } from '../hooks/useSidebar';
import { pageLabel } from '../navigation';
import { NavigationIcon } from './NavigationIcon';
import { pagePath } from '../routes';
import '../styles/sidebar.css';
import { Brand } from './Brand';
import { ProfileMenu } from './ProfileMenu';
import type { Session } from '../types';

const generalPages = ['Overview', 'Reports', 'My report', 'Jobs'];
const adminPages = ['Permissions', 'Security', 'Audit log'];

type Props = {
  expanded: boolean;
  mobile: boolean;
  page: string;
  nav: string[];
  onToggle: () => void;
  onNavigate: (page: string) => Promise<void>;
  width: number | null;
  onResize: (width: number | null) => void;
  session: Session;
  busy: boolean;
  onSignOut: () => void;
  onSignIn: () => void;
};

export function Sidebar({
  expanded,
  mobile,
  page,
  nav,
  onToggle,
  onNavigate,
  width,
  onResize,
  session,
  busy,
  onSignOut,
  onSignIn,
}: Props) {
  const navId = useId();
  const asideRef = useRef<HTMLElement>(null);
  const visible = nav.filter((name) => name !== 'Account');
  const groups = [
    { label: 'GENERAL', items: visible.filter((name) => generalPages.includes(name)) },
    {
      label: 'WORKSPACE',
      items: visible.filter((name) => !generalPages.includes(name) && !adminPages.includes(name)),
    },
    { label: 'ADMIN', items: visible.filter((name) => adminPages.includes(name)) },
  ].filter((group) => group.items.length > 0);
  const [resizing, setResizing] = useState(false);

  function currentWidth() {
    return asideRef.current?.getBoundingClientRect().width ?? sidebarMinWidth;
  }

  function startResize(event: ReactPointerEvent<HTMLDivElement>) {
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    setResizing(true);
    document.body.classList.add('sidebar-resizing');
  }

  function stopResize() {
    setResizing(false);
    document.body.classList.remove('sidebar-resizing');
  }

  function handleKey(event: ReactKeyboardEvent<HTMLDivElement>) {
    const step = event.shiftKey ? 40 : 10;
    if (event.key === 'ArrowLeft') onResize(currentWidth() - step);
    else if (event.key === 'ArrowRight') onResize(currentWidth() + step);
    else if (event.key === 'Home' || event.key === 'Enter') onResize(null);
    else return;
    event.preventDefault();
  }
  const [hovered, setHovered] = useState(false);
  const [keyboardFocus, setKeyboardFocus] = useState(false);
  const previewing = !expanded && !mobile && (hovered || keyboardFocus);

  function toggle() {
    setHovered(false);
    setKeyboardFocus(false);
    onToggle();
  }

  // On phones the open sidebar is a drawer over the page: lock page scroll and let Escape close it.
  const drawerOpen = mobile && expanded;
  useEffect(() => {
    if (!drawerOpen) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onToggle();
    };
    document.addEventListener('keydown', closeOnEscape);
    return () => {
      document.body.style.overflow = previousOverflow;
      document.removeEventListener('keydown', closeOnEscape);
    };
  }, [drawerOpen, onToggle]);

  return (
    <div className="sidebar-region">
      <aside
        ref={asideRef}
        className={`sidebar ${expanded ? 'is-expanded' : 'is-collapsed'}${previewing ? ' is-previewing' : ''}`}
        aria-label="Workspace sidebar"
        onPointerEnter={(event) => {
          if (
            !mobile &&
            event.pointerType !== 'touch' &&
            window.matchMedia('(hover: hover)').matches
          )
            setHovered(true);
        }}
        onPointerLeave={() => setHovered(false)}
        onFocusCapture={(event) => {
          if (event.target.matches(':focus-visible')) setKeyboardFocus(true);
        }}
        onBlurCapture={(event) => {
          if (!event.currentTarget.contains(event.relatedTarget)) setKeyboardFocus(false);
        }}
        onKeyDown={(event) => {
          if (event.key === 'Escape' && !expanded) {
            setHovered(false);
            setKeyboardFocus(false);
          }
        }}
      >
        <div className="sidebar-brand">
          <button
            type="button"
            className="sidebar-brand-toggle"
            aria-label={expanded ? 'Collapse sidebar' : 'Expand sidebar'}
            aria-expanded={expanded || previewing}
            aria-controls={navId}
            title={expanded ? 'Collapse sidebar' : 'Expand sidebar'}
            onClick={toggle}
          >
            <Brand subtitle={false} />
            <span className="sidebar-menu-icon" aria-hidden="true">
              <svg
                width="22"
                height="22"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
              >
                {drawerOpen ? (
                  <path d="M6 6l12 12M18 6 6 18" />
                ) : (
                  <path d="M4 7h16M4 12h16M4 17h16" />
                )}
              </svg>
            </span>
          </button>
        </div>
        <nav id={navId} className="sidebar-nav" aria-label="Main navigation">
          {groups.map((group) => (
            <div key={group.label} className="sidebar-group" role="group" aria-label={group.label}>
              <div className="workspace-label" aria-hidden="true">
                {group.label}
              </div>
              {group.items.map((name) => (
                <a
                  key={name}
                  href={pagePath(name)}
                  className={
                    page === name || (page === 'Repairs' && name === 'Breakdowns') ? 'selected' : ''
                  }
                  aria-label={pageLabel(name)}
                  aria-current={
                    page === name || (page === 'Repairs' && name === 'Breakdowns')
                      ? 'page'
                      : undefined
                  }
                  title={pageLabel(name)}
                  onClick={(event) => {
                    if (
                      event.button !== 0 ||
                      event.metaKey ||
                      event.ctrlKey ||
                      event.shiftKey ||
                      event.altKey
                    )
                      return;
                    event.preventDefault();
                    if (drawerOpen) toggle();
                    void onNavigate(name);
                  }}
                >
                  <span className="nav-icon" aria-hidden="true">
                    <NavigationIcon page={name} />
                  </span>
                  <span className="sidebar-link-label">{pageLabel(name)}</span>
                </a>
              ))}
            </div>
          ))}
        </nav>
        <div className="sidebar-foot">
          <span className="status-dot" /> Private company network
        </div>
        <ProfileMenu
          session={session}
          busy={busy}
          direction="up"
          variant="sidebar"
          compact={!expanded && !previewing && !mobile}
          onNavigate={onNavigate}
          onSignOut={onSignOut}
          onSignIn={onSignIn}
        />
        {expanded && !mobile && (
          <div
            className={`sidebar-resize-handle${resizing ? ' is-active' : ''}`}
            role="separator"
            aria-orientation="vertical"
            aria-label="Resize sidebar"
            aria-valuemin={sidebarMinWidth}
            aria-valuenow={Math.round(width ?? currentWidth())}
            tabIndex={0}
            title="Drag to resize, double-click to reset"
            onPointerDown={startResize}
            onPointerMove={(event) => {
              if (resizing) onResize(event.clientX);
            }}
            onPointerUp={stopResize}
            onPointerCancel={stopResize}
            onDoubleClick={() => onResize(null)}
            onKeyDown={handleKey}
          />
        )}
      </aside>
      {drawerOpen && <div className="sidebar-backdrop" aria-hidden="true" onClick={toggle} />}
    </div>
  );
}
