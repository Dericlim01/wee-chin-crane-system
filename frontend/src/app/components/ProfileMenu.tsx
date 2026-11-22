import { useEffect, useId, useRef, useState, type CSSProperties } from 'react';
import type { Session } from '../types';
import '../styles/profile-menu.css';

type Props = {
  session: Session;
  busy: boolean;
  /** Where the menu opens relative to the button. */
  direction: 'up' | 'down';
  /** Style the button for the dark sidebar or the light top bar. */
  variant: 'sidebar' | 'header';
  /** Show only the avatar (used when the sidebar is collapsed). */
  compact?: boolean;
  onNavigate: (page: string) => Promise<void>;
  onSignOut: () => void;
  onSignIn: () => void;
};

export function ProfileMenu({
  session,
  busy,
  direction,
  variant,
  compact = false,
  onNavigate,
  onSignOut,
  onSignIn,
}: Props) {
  const menuId = useId();
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [position, setPosition] = useState<CSSProperties>({});

  const name = session.user?.displayName ?? 'Guest';
  const role = session.role;

  function openMenu() {
    const rect = triggerRef.current?.getBoundingClientRect();
    if (rect) {
      // Fixed positioning so the menu is never clipped by the sidebar.
      setPosition(
        direction === 'up'
          ? { left: rect.left, bottom: window.innerHeight - rect.top + 8 }
          : { right: window.innerWidth - rect.right, top: rect.bottom + 8 },
      );
    }
    setOpen(true);
  }

  function close(returnFocus = false) {
    setOpen(false);
    if (returnFocus) triggerRef.current?.focus();
  }

  useEffect(() => {
    if (!open) return;
    menuRef.current?.querySelector<HTMLButtonElement>('button:not(:disabled)')?.focus();
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as Node;
      if (!menuRef.current?.contains(target) && !triggerRef.current?.contains(target)) close();
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') close(true);
    };
    const onViewportChange = () => close();
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    window.addEventListener('resize', onViewportChange);
    window.addEventListener('scroll', onViewportChange, true);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('resize', onViewportChange);
      window.removeEventListener('scroll', onViewportChange, true);
    };
  }, [open]);

  function go(page: string) {
    close();
    void onNavigate(page);
  }

  return (
    <div className={`profile-menu profile-menu-${variant}${compact ? ' is-compact' : ''}`}>
      <button
        ref={triggerRef}
        type="button"
        className="profile-trigger"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        aria-label={`Profile menu: ${name}, ${role}`}
        title={compact ? `${name} · ${role}` : undefined}
        onClick={() => (open ? close() : openMenu())}
      >
        <span className="avatar">{name.slice(0, 1).toUpperCase()}</span>
        <span className="profile-identity">
          <span className="profile-name">{name}</span>
          <small className="profile-role">{role}</small>
        </span>
        <svg
          className="profile-chevron"
          width="16"
          height="16"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          aria-hidden="true"
        >
          <path d="m6 9 6 6 6-6" />
        </svg>
      </button>
      {open && (
        <div
          ref={menuRef}
          id={menuId}
          className="profile-dropdown"
          role="menu"
          aria-label="Profile menu"
          style={position}
        >
          <button type="button" role="menuitem" onClick={() => go('Account')}>
            Profile
          </button>
          <button type="button" role="menuitem" onClick={() => go('Account')}>
            Settings
          </button>
          {session.user ? (
            <button
              type="button"
              role="menuitem"
              className="profile-signout"
              disabled={busy}
              onClick={() => {
                close();
                onSignOut();
              }}
            >
              Sign out
            </button>
          ) : (
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                close();
                onSignIn();
              }}
            >
              Sign in
            </button>
          )}
        </div>
      )}
    </div>
  );
}
