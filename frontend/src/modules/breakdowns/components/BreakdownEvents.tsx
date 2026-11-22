import { useEffect, useState } from 'react';
import { api, ApiError } from '../../../shared/api/client';
import { Page, Props } from '../breakdowns.types';
import { time } from '../breakdowns.utils';
export function BreakdownEvents({
  id,
  history,
  onAccessError,
}: {
  id: string;
  history: boolean;
  onAccessError: Props['onAccessError'];
}) {
  const [page, setPage] = useState(1);
  const [data, setData] = useState<Page<{
    id: string;
    note?: string;
    action?: string;
    details?: object;
    actor_type: string;
    actor_name: string | null;
    created_at: string;
  }> | null>(null);
  const [error, setError] = useState('');
  const [retry, setRetry] = useState(0);
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    let c = false;
    setLoading(true);
    setError('');
    api<typeof data>(`/breakdowns/${id}/${history ? 'history' : 'notes'}?page=${page}&pageSize=10`)
      .then((r) => {
        if (!c) setData(r);
      })
      .catch((e) => {
        if (!c) {
          setError(e.message);
          if (e instanceof ApiError && [401, 403].includes(e.status)) onAccessError(e);
        }
      })
      .finally(() => {
        if (!c) setLoading(false);
      });
    return () => {
      c = true;
    };
  }, [id, history, page, retry]);
  return (
    <section className="maintenance-history">
      <h3>{history ? 'Breakdown change history' : 'Office clarification timeline'}</h3>
      {error && (
        <p role="alert">
          {error} <button onClick={() => setRetry((n) => n + 1)}>Retry timeline</button>
        </p>
      )}
      {loading ? (
        <p role="status">Loading timeline…</p>
      ) : (
        data &&
        !error && (
          <>
            {!data.items.length && <p>No entries yet.</p>}
            {data.items.map((e) => (
              <article key={e.id}>
                <p>
                  {e.actor_type === 'guest'
                    ? 'Guest (individual unknown)'
                    : e.actor_name || 'Authenticated account'}{' '}
                  · {time(e.created_at)}
                </p>
                {e.note ? (
                  <p className="maintenance-text">{e.note}</p>
                ) : (
                  <details>
                    <summary>{e.action}</summary>
                    <pre className="maintenance-diff">{JSON.stringify(e.details, null, 2)}</pre>
                  </details>
                )}
              </article>
            ))}
            <div className="pagination">
              <span>{data.total} entries</span>
              <button disabled={page === 1} onClick={() => setPage((p) => p - 1)}>
                Previous timeline
              </button>
              <button disabled={page * 10 >= data.total} onClick={() => setPage((p) => p + 1)}>
                Next timeline
              </button>
            </div>
          </>
        )
      )}
    </section>
  );
}
