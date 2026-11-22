import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { api } from '../../shared/api/client';
import { documentPath, pagePath } from '../routes';

type Target =
  | { page: 'Jobs'; recordId: string }
  | { page: 'Breakdowns'; recordId: string }
  | { page: 'Documents'; vehicleId: string; documentType: string };

type Notification = {
  id: string;
  kind: 'document_expiry' | 'job_created' | 'job_assigned' | 'breakdown_reported';
  title: string;
  body: string;
  target: Target;
  createdAt: string;
  readAt: string | null;
};

const kindLabels: Record<Notification['kind'], string> = {
  document_expiry: 'Document expiry',
  job_created: 'New job',
  job_assigned: 'Job assigned to you',
  breakdown_reported: 'Crane breakdown',
};

function pathFor(target: Target) {
  if (target.page === 'Documents') return documentPath(target.vehicleId, target.documentType);
  return pagePath(target.page, { recordId: target.recordId });
}

function ago(value: string) {
  const minutes = Math.max(0, Math.round((Date.now() - Date.parse(value)) / 60000));
  if (minutes < 1) return 'Just now';
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours} h ago`;
  return new Date(value).toLocaleDateString('en-GB', {
    timeZone: 'Asia/Kuala_Lumpur',
    day: 'numeric',
    month: 'short',
  });
}

function KindIcon({ kind }: { kind: Notification['kind'] }) {
  const paths: Record<Notification['kind'], ReactNode> = {
    document_expiry: (
      <>
        <path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8l-5-5Z" />
        <path d="M14 3v5h5M12 12v3l2 1" />
      </>
    ),
    job_created: (
      <>
        <rect x="3" y="5" width="18" height="16" rx="2" />
        <path d="M7 2v6m10-6v6M3 11h18M12 14v4m-2-2h4" />
      </>
    ),
    job_assigned: (
      <>
        <circle cx="12" cy="7" r="4" />
        <path d="M4 21v-1a8 8 0 0 1 16 0v1" />
      </>
    ),
    breakdown_reported: (
      <>
        <path d="m10.3 3.8-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.7-3.2l-8-14a2 2 0 0 0-3.4 0Z" />
        <path d="M12 9v4m0 3h.01" />
      </>
    ),
  };
  return (
    <svg
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {paths[kind]}
    </svg>
  );
}

/** The top bar bell: a dropdown of the signed-in user's notifications. */
export function NotificationMenu({
  unread,
  onOpenPath,
  onChanged,
}: {
  unread: number | null;
  onOpenPath: (path: string) => void;
  onChanged: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<Notification[] | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const id = useId();

  async function load() {
    setBusy(true);
    setError('');
    try {
      const result = await api<{ items: Notification[] }>('/notifications?limit=30');
      setItems(result.items);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Notifications could not be loaded.');
    } finally {
      setBusy(false);
    }
  }
  useEffect(() => {
    if (open) void load();
  }, [open]);
  useEffect(() => {
    if (!open) return;
    const close = (event: PointerEvent) => {
      if (root.current && !root.current.contains(event.target as Node)) setOpen(false);
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    document.addEventListener('pointerdown', close);
    document.addEventListener('keydown', escape);
    return () => {
      document.removeEventListener('pointerdown', close);
      document.removeEventListener('keydown', escape);
    };
  }, [open]);

  async function openItem(item: Notification) {
    setOpen(false);
    if (!item.readAt) {
      try {
        await api(`/notifications/${item.id}/read`, 'POST', {});
      } catch {
        // Opening the record matters more than the read mark; the count refreshes anyway.
      }
      onChanged();
    }
    onOpenPath(pathFor(item.target));
  }
  async function markAll() {
    setBusy(true);
    try {
      await api('/notifications/read-all', 'POST', {});
      const now = new Date().toISOString();
      setItems((current) => current?.map((n) => ({ ...n, readAt: n.readAt ?? now })) ?? null);
      onChanged();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not mark notifications read.');
    } finally {
      setBusy(false);
    }
  }

  const count = unread ?? 0;
  return (
    <div className="notification-menu" ref={root}>
      <button
        type="button"
        className="header-notifications"
        aria-label={count ? `Notifications, ${count} unread` : 'Notifications'}
        aria-expanded={open}
        aria-haspopup="dialog"
        aria-controls={id}
        title="Notifications"
        onClick={() => setOpen(!open)}
      >
        <svg
          width="21"
          height="21"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.8"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9M10 21h4" />
        </svg>
        {count > 0 && (
          <span className="notification-badge" aria-hidden="true">
            {count > 99 ? '99+' : count}
          </span>
        )}
      </button>
      {open && (
        <div className="notification-panel" id={id} role="dialog" aria-label="Notifications">
          <div className="notification-panel-head">
            <strong>Notifications</strong>
            <button
              type="button"
              disabled={busy || !items?.some((n) => !n.readAt)}
              onClick={() => void markAll()}
            >
              Mark all as read
            </button>
          </div>
          {error && (
            <p className="notification-message" role="alert">
              {error}
            </p>
          )}
          {!items && !error && (
            <p className="notification-message" role="status">
              Loading…
            </p>
          )}
          {items && items.length === 0 && (
            <p className="notification-message">
              You're all caught up. New notices will appear here.
            </p>
          )}
          {items && items.length > 0 && (
            <ul className="notification-list">
              {items.map((item) => (
                <li key={item.id}>
                  <button
                    type="button"
                    className={`notification-item kind-${item.kind}${item.readAt ? '' : ' is-unread'}`}
                    onClick={() => void openItem(item)}
                  >
                    <span className="notification-icon">
                      <KindIcon kind={item.kind} />
                    </span>
                    <span className="notification-copy">
                      <small>
                        {kindLabels[item.kind]} · {ago(item.createdAt)}
                      </small>
                      <strong>{item.title}</strong>
                      {item.body && <span>{item.body}</span>}
                    </span>
                    {!item.readAt && <span className="notification-dot" aria-label="Unread" />}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
