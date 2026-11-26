import { useEffect, useState } from 'react';
import { api, ApiError } from '../../../shared/api/client';
import { Page, Props } from '../repairs.types';
import { timestamp } from '../repairs.utils';
export function RepairEvents({
  id,
  kind,
  onAccessError,
}: {
  id: string;
  kind: 'notes' | 'history';
  onAccessError: Props['onAccessError'];
}) {
  const [page, setPage] = useState(1);
  const [rows, setRows] = useState<Page<{
    id: string;
    note?: string;
    action?: string;
    details?: object;
    actor_type: string;
    actor_name: string | null;
    created_at: string;
  }> | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError('');
    api<typeof rows>(`/repairs/${id}/${kind}?page=${page}&pageSize=10`)
      .then((r) => {
        if (!cancelled) setRows(r);
      })
      .catch((e) => {
        if (!cancelled) {
          setError(e.message);
          if (e instanceof ApiError && [401, 403].includes(e.status)) onAccessError(e);
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [id, kind, page, retry]);
  return (
    <section className="maintenance-history">
      <h3>{kind === 'notes' ? 'Progress timeline' : 'Repair change history'}</h3>
      {error && (
        <p role="alert">
          {error} <button onClick={() => setRetry((n) => n + 1)}>Retry {kind}</button>
        </p>
      )}
      {loading ? (
        <p role="status">Loading {kind}…</p>
      ) : (
        rows &&
        !error && (
          <>
            {!rows.items.length && (
              <p>No {kind === 'notes' ? 'progress notes' : 'changes'} recorded.</p>
            )}
            {rows.items.map((r) => (
              <article key={r.id}>
                <p>
                  {r.actor_type === 'guest'
                    ? 'Guest (individual unknown)'
                    : r.actor_name || 'Authenticated account'}{' '}
                  · {timestamp(r.created_at)}
                </p>
                {r.note ? (
                  <p className="maintenance-text">{r.note}</p>
                ) : (
                  <>
                    <h4>{r.action?.replace('repair.', '')}</h4>
                    <details>
                      <summary>Previous / new values</summary>
                      <pre className="maintenance-diff">{JSON.stringify(r.details, null, 2)}</pre>
                    </details>
                  </>
                )}
              </article>
            ))}
            <div className="pagination">
              <span>
                {rows.total} entries · Page {page}
              </span>
              <div className="actions">
                <button disabled={page === 1} onClick={() => setPage((p) => p - 1)}>
                  Previous {kind}
                </button>
                <button disabled={page * 10 >= rows.total} onClick={() => setPage((p) => p + 1)}>
                  Next {kind}
                </button>
              </div>
            </div>
          </>
        )
      )}
    </section>
  );
}
