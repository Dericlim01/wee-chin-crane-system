import { useEffect, useState } from 'react';
import { api, ApiError } from '../../../shared/api/client';
import { AccessError, Page, Term } from '../documents.types';
import { calendarLabel } from '../documents.utils';
import { Notice } from './Notice';
export function RenewalHistory({
  vehicleId,
  typeCode,
  onAccessError,
}: {
  vehicleId: string;
  typeCode: string;
  onAccessError: AccessError;
}) {
  const [page, setPage] = useState(1);
  const [data, setData] = useState<Page<Term> | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError('');
    api<Page<Term>>(`/vehicles/${vehicleId}/documents/${typeCode}/history?page=${page}&pageSize=10`)
      .then((d) => {
        if (!cancelled) setData(d);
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
  }, [vehicleId, typeCode, page, attempt]);
  return (
    <section className="renewal-history">
      <h4>Renewal history</h4>
      <Notice error={error} />
      {error && <button onClick={() => setAttempt((n) => n + 1)}>Retry history</button>}
      {loading ? (
        <p role="status">Loading renewal history…</p>
      ) : (
        data &&
        !error && (
          <>
            {!data.total ? (
              <p>No terms recorded.</p>
            ) : (
              data.items.map((term) => (
                <article key={term.id}>
                  <strong>{term.isCurrent ? 'Current term' : 'Historical term (read-only)'}</strong>
                  <p>
                    {term.documentNumber ?? 'Number not recorded'} · Issue:{' '}
                    {calendarLabel(term.issueDate)} · Expiry: {calendarLabel(term.expiryDate)}
                  </p>
                  {term.notes && <p className="vehicle-notes">{term.notes}</p>}
                  <small>
                    Term {term.id}
                    {term.previousTermId ? ` · Preceding term ${term.previousTermId}` : ''} ·
                    Version {term.version}
                  </small>
                </article>
              ))
            )}
            <div className="pagination">
              <span>
                {data.total} terms · Page {page}
              </span>
              <div className="actions">
                <button disabled={page === 1} onClick={() => setPage((p) => p - 1)}>
                  Previous history
                </button>
                <button disabled={page * 10 >= data.total} onClick={() => setPage((p) => p + 1)}>
                  Next history
                </button>
              </div>
            </div>
          </>
        )
      )}
    </section>
  );
}
