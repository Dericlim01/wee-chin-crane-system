import { useEffect, useState } from 'react';
import { api, ApiError } from '../../shared/api/client';
import { Page, Props, Report } from './breakdowns.types';
import { states } from './breakdowns.utils';
export function BreakdownInbox({
  permissions,
  authenticated,
  onAccessError,
  onRead,
  onOpenReport,
}: {
  permissions: string[];
  authenticated: boolean;
  onAccessError: Props['onAccessError'];
  onRead: () => void;
  onOpenReport: (id: string) => void;
}) {
  const [read, setRead] = useState('all');
  const [page, setPage] = useState(1);
  const [data, setData] = useState<Page<Report> | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [revision, setRevision] = useState(0);
  const [share, setShare] = useState<{ id: string; message: string; url: string } | null>(null);
  const [busy, setBusy] = useState(false);
  function fail(e: unknown) {
    setError(e instanceof Error ? e.message : 'Unable to load notifications.');
    if (e instanceof ApiError && [401, 403].includes(e.status)) onAccessError(e);
  }
  useEffect(() => {
    let c = false;
    setLoading(true);
    setError('');
    setShare(null);
    api<Page<Report>>(`/breakdown-notifications?page=${page}&pageSize=20&read=${read}`)
      .then((r) => {
        if (!c) setData(r);
      })
      .catch((e) => {
        if (!c) fail(e);
      })
      .finally(() => {
        if (!c) setLoading(false);
      });
    return () => {
      c = true;
    };
  }, [page, read, revision]);
  useEffect(() => {
    const t = setInterval(() => setRevision((n) => n + 1), 60000);
    return () => clearInterval(t);
  }, []);
  async function mark(id?: string) {
    setBusy(true);
    setError('');
    try {
      await api(
        id ? `/breakdown-notifications/${id}/read` : '/breakdown-notifications/read-all',
        'POST',
        {},
      );
      setRevision((n) => n + 1);
      onRead();
    } catch (e) {
      fail(e);
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="panel">
      <h2>Breakdown submission inbox</h2>
      <p>
        These are persistent submission notifications. Reading is personal and does not acknowledge
        or resolve the report. Seen while using the app; no background push or automatic WhatsApp
        delivery.
      </p>
      <div className="actions">
        <button
          onClick={() => {
            setRevision((n) => n + 1);
            onRead();
          }}
        >
          Refresh breakdown inbox
        </button>
        {authenticated && (
          <button disabled={busy} onClick={() => void mark()}>
            Mark all breakdown notifications read
          </button>
        )}
      </div>
      <label>
        Breakdown notification read state
        <select
          value={read}
          disabled={!authenticated}
          onChange={(e) => {
            setRead(e.target.value);
            setPage(1);
          }}
        >
          <option value="all">All submissions</option>
          <option value="unread">Unread submissions</option>
        </select>
      </label>
      {error && (
        <p role="alert">
          {error} <button onClick={() => setRevision((n) => n + 1)}>Retry breakdown inbox</button>
        </p>
      )}
      {loading ? (
        <p role="status">Loading breakdown notifications…</p>
      ) : (
        data &&
        !error && (
          <>
            {!data.items.length && <p>No matching breakdown notifications.</p>}
            {data.items.map((r) => (
              <article className="maintenance-row" key={r.id}>
                <div>
                  <h3>
                    {r.reference} · {r.assetCode}
                  </h3>
                  <p>
                    {r.problemSummary} · Site: {r.site}
                  </p>
                  <p>
                    {states[r.state]} {r.repairId && `· ${r.repairReference} ${r.repairState}`}
                  </p>
                  {authenticated && <span className="pill">{r.readAt ? 'Read' : 'Unread'}</span>}
                  <div className="actions">
                    <button onClick={() => onOpenReport(r.id)}>Open report {r.reference}</button>
                    {authenticated && !r.readAt && (
                      <button disabled={busy} onClick={() => void mark(r.id)}>
                        Mark report {r.reference} read
                      </button>
                    )}
                    {permissions.includes('breakdowns.all') && (
                      <button
                        disabled={busy}
                        onClick={async () => {
                          setBusy(true);
                          try {
                            setShare({
                              id: r.id,
                              ...(await api<{ message: string; url: string }>(
                                `/breakdowns/${r.id}/share`,
                              )),
                            });
                          } catch (e) {
                            fail(e);
                          } finally {
                            setBusy(false);
                          }
                        }}
                      >
                        Prepare WhatsApp {r.reference}
                      </button>
                    )}
                  </div>
                  {share?.id === r.id && (
                    <section className="manual-share">
                      <pre>{share.message}</pre>
                      <a href={share.url} target="_blank" rel="noopener noreferrer">
                        Open WhatsApp — choose recipient and send
                      </a>
                      <p>Nothing has been sent. Review text and send it yourself.</p>
                    </section>
                  )}
                </div>
              </article>
            ))}
            <div className="pagination">
              <span>
                {data.total} notifications · Page {page}
              </span>
              <button disabled={page === 1} onClick={() => setPage((p) => p - 1)}>
                Previous breakdown notifications
              </button>
              <button disabled={page * 20 >= data.total} onClick={() => setPage((p) => p + 1)}>
                Next breakdown notifications
              </button>
            </div>
          </>
        )
      )}
    </section>
  );
}
