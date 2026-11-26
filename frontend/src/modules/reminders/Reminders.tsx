import { useEffect, useRef, useState } from 'react';
import { api, ApiError } from '../../shared/api/client';
import { calendarLabel } from '../documents/index';
import { Page, Reminder } from './reminders.types';
import { reminderLabels } from './reminders.utils';
export function Reminders({
  permissions,
  authenticated,
  onAccessError,
  onOpenVehicle,
  onRead,
}: {
  permissions: string[];
  authenticated: boolean;
  onAccessError: (error: ApiError) => void;
  onOpenVehicle: (id: string) => void;
  onRead: () => void;
}) {
  const allowed = ['app.access', 'vehicles.read', 'documents.read', 'reminders.read'].every((p) =>
    permissions.includes(p),
  );
  const canRead = authenticated && permissions.includes('reminders.acknowledge');
  const [query, setQuery] = useState({ read: 'all', kind: '', page: 1 });
  const [data, setData] = useState<Page | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [refresh, setRefresh] = useState(0);
  const [message, setMessage] = useState('');
  const [share, setShare] = useState<{ id: string; message: string; url: string } | null>(null);
  const access = useRef(onAccessError);
  access.current = onAccessError;
  function fail(e: unknown) {
    setError((e as Error).message);
    if (e instanceof ApiError && [401, 403].includes(e.status)) access.current(e);
  }
  useEffect(() => {
    if (!allowed) return;
    let cancelled = false;
    setLoading(true);
    setError('');
    setShare(null);
    const params = new URLSearchParams({
      page: String(query.page),
      pageSize: '20',
      read: authenticated ? query.read : 'all',
      ...(query.kind ? { kind: query.kind } : {}),
    });
    api<Page>(`/reminders?${params}`)
      .then((d) => {
        if (!cancelled) setData(d);
      })
      .catch((e) => {
        if (!cancelled) fail(e);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [query, refresh, allowed, authenticated]);
  // Refresh visible information as the backend evaluates; no client-side reminder generation.
  useEffect(() => {
    if (!allowed) return;
    const timer = setInterval(() => setRefresh((n) => n + 1), 60_000);
    return () => clearInterval(timer);
  }, [allowed]);
  async function mark(id?: string) {
    setBusy(true);
    setError('');
    setMessage('');
    try {
      const r = await api<{ marked: number }>(
        id ? `/reminders/${id}/read` : '/reminders/read-all',
        'POST',
        {},
      );
      setMessage(
        `${r.marked} reminder${r.marked === 1 ? '' : 's'} marked read for your account. The document issue remains active.`,
      );
      setRefresh((n) => n + 1);
      onRead();
    } catch (e) {
      fail(e);
    } finally {
      setBusy(false);
    }
  }
  async function prepare(row: Reminder) {
    setBusy(true);
    setError('');
    setShare(null);
    try {
      const result = await api<{ message: string; url: string }>(`/reminders/${row.id}/share`);
      setShare({ id: row.id, ...result });
    } catch (e) {
      fail(e);
    } finally {
      setBusy(false);
    }
  }
  if (!allowed)
    return (
      <section className="panel" role="alert">
        Reminder access requires app, vehicle, document and reminders.read permissions.
      </section>
    );
  return (
    <>
      <section className="panel">
        <div className="actions">
          <h2>Document expiry inbox</h2>
          <button
            disabled={busy}
            onClick={() => {
              setMessage('');
              setRefresh((n) => n + 1);
              onRead();
            }}
          >
            Refresh reminders
          </button>
        </div>
        <p className="help">
          Current required documents on active vehicles. Date indicators do not establish legal
          compliance. {data && `Business date: ${calendarLabel(data.today)} · Asia/Kuala_Lumpur.`}
        </p>
        {!authenticated && (
          <p className="notice">
            Guest viewing has no personal read state. Sign in to use your account's read state if
            permitted.
          </p>
        )}
        <div className="reminder-filters">
          <label htmlFor="reminder-read">
            Read state
            <select
              id="reminder-read"
              disabled={!authenticated}
              value={authenticated ? query.read : 'all'}
              onChange={(e) => setQuery((q) => ({ ...q, read: e.target.value, page: 1 }))}
            >
              <option value="all">All reminders</option>
              <option value="unread">Unread reminders</option>
            </select>
          </label>
          <label htmlFor="reminder-kind">
            Reminder type
            <select
              id="reminder-kind"
              value={query.kind}
              onChange={(e) => setQuery((q) => ({ ...q, kind: e.target.value, page: 1 }))}
            >
              <option value="">All types</option>
              {Object.entries(reminderLabels).map(([key, label]) => (
                <option key={key} value={key}>
                  {label}
                </option>
              ))}
            </select>
          </label>
        </div>
        {canRead && (
          <button disabled={busy || !data} onClick={() => void mark()}>
            Mark all active reminders read
          </button>
        )}
        <p className="help">
          Reading affects only your account and does not dismiss the document issue. Manual WhatsApp
          sharing prepares text; you choose the recipient and send it yourself. Opening WhatsApp
          does not mean it was sent.
        </p>
      </section>
      {error && (
        <div className="notice error" role="alert">
          {error} <button onClick={() => setRefresh((n) => n + 1)}>Retry inbox</button>
        </div>
      )}
      {message && (
        <p role="status" className="notice success">
          {message}
        </p>
      )}
      {loading ? (
        <p className="panel" role="status">
          Loading reminders…
        </p>
      ) : (
        data &&
        !error && (
          <>
            {!data.items.length ? (
              <section className="panel empty-state">
                <h3>No matching reminders</h3>
                <p>
                  There are no active expiry reminders matching these filters. Missing documents
                  remain in the Documents overview.
                </p>
                {query.page > 1 && (
                  <button onClick={() => setQuery((q) => ({ ...q, page: 1 }))}>
                    Go to first page
                  </button>
                )}
              </section>
            ) : (
              <section className="panel reminder-list">
                {data.items.map((row) => (
                  <article key={row.id}>
                    <div className="actions">
                      <h3>
                        {row.assetCode} · {row.typeName}
                      </h3>
                      <span className={`pill ${row.kind === 'expired' ? 'inactive' : ''}`}>
                        {reminderLabels[row.kind]}
                      </span>
                      {authenticated && (
                        <span className="pill">{row.readAt ? 'Read' : 'Unread'}</span>
                      )}
                    </div>
                    <p>
                      {row.registrationNumber ?? 'Registration not recorded'} ·{' '}
                      {row.documentNumber ?? 'Document number not recorded'}
                    </p>
                    <p>
                      <strong>Expiry: {calendarLabel(row.expiryDate)}</strong> ·{' '}
                      {row.daysRemaining < 0
                        ? `${-row.daysRemaining} days overdue`
                        : row.daysRemaining === 0
                          ? 'Expires today'
                          : `${row.daysRemaining} days remaining`}
                    </p>
                    <div className="actions">
                      <button onClick={() => onOpenVehicle(row.vehicleId)}>
                        Open {row.assetCode} documents
                      </button>
                      {canRead && !row.readAt && (
                        <button disabled={busy} onClick={() => void mark(row.id)}>
                          Mark {row.assetCode} {row.typeName} read
                        </button>
                      )}
                      <button disabled={busy} onClick={() => void prepare(row)}>
                        Share {row.assetCode} {row.typeName} via WhatsApp
                      </button>
                    </div>
                    {share?.id === row.id && (
                      <section className="manual-share" aria-label="Manual WhatsApp sharing">
                        <h4>Manual WhatsApp sharing</h4>
                        <pre>{share.message}</pre>
                        <a
                          className="whatsapp-link"
                          href={share.url}
                          target="_blank"
                          rel="noopener noreferrer"
                        >
                          Open WhatsApp — choose recipient and send
                        </a>
                        <p className="help">
                          Prepared from current information. Review before sending. Nothing has been
                          sent by this app.
                        </p>
                      </section>
                    )}
                  </article>
                ))}
              </section>
            )}
            <div className="reminder-pagination">
              <span>
                {data.total} reminders · Page {query.page} of{' '}
                {Math.max(1, Math.ceil(data.total / data.pageSize))}
              </span>
              <div className="actions">
                <button
                  disabled={query.page === 1}
                  onClick={() => setQuery((q) => ({ ...q, page: q.page - 1 }))}
                >
                  Previous reminders
                </button>
                <button
                  disabled={query.page * data.pageSize >= data.total}
                  onClick={() => setQuery((q) => ({ ...q, page: q.page + 1 }))}
                >
                  Next reminders
                </button>
              </div>
            </div>
          </>
        )
      )}
    </>
  );
}
