import { useEffect, useState } from 'react';
import { api, ApiError } from '../../../shared/api/client';
import { Page, Props } from '../maintenance.types';
import { fieldLabel, timestamp } from '../maintenance.utils';
export function MaintenanceHistory({
  id,
  onAccessError,
}: {
  id: string;
  onAccessError: Props['onAccessError'];
}) {
  const [page, setPage] = useState(1);
  const [data, setData] = useState<Page<{
    id: string;
    action: string;
    actor_type: string;
    actor_name: string | null;
    created_at: string;
    details: { changes: Record<string, { before: unknown; after: unknown }> };
  }> | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError('');
    api<typeof data>(`/maintenance/${id}/history?page=${page}&pageSize=10`)
      .then((r) => {
        if (!cancelled) setData(r);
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
  }, [id, page, retry]);
  return (
    <section className="maintenance-history">
      <h3>Maintenance change history</h3>
      {error && (
        <p role="alert">
          {error} <button onClick={() => setRetry((n) => n + 1)}>Retry history</button>
        </p>
      )}
      {loading ? (
        <p role="status">Loading changes…</p>
      ) : (
        data &&
        !error && (
          <>
            {data.items.map((e) => (
              <article key={e.id}>
                <h4>{e.action.replace('maintenance.', '')}</h4>
                <p>
                  {e.actor_type === 'guest'
                    ? 'Guest (individual unknown)'
                    : e.actor_name || 'Authenticated account'}{' '}
                  · {timestamp(e.created_at)}
                </p>
                {Object.entries(e.details.changes).map(([k, v]) => (
                  <details key={k}>
                    <summary>{fieldLabel(k)} changed</summary>
                    <div className="maintenance-diff">
                      <strong>Previous</strong>
                      <pre>{JSON.stringify(v.before, null, 2)}</pre>
                      <strong>New</strong>
                      <pre>{JSON.stringify(v.after, null, 2)}</pre>
                    </div>
                  </details>
                ))}
              </article>
            ))}
            <div className="pagination">
              <span>
                {data.total} events · Page {page}
              </span>
              <div className="actions">
                <button disabled={page === 1} onClick={() => setPage((p) => p - 1)}>
                  Previous changes
                </button>
                <button disabled={page * 10 >= data.total} onClick={() => setPage((p) => p + 1)}>
                  Next changes
                </button>
              </div>
            </div>
          </>
        )
      )}
    </section>
  );
}
