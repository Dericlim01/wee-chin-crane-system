import { useVehicleTypes } from '../../vehicle-types';
import { useEffect, useState } from 'react';
import { api } from '../../../shared/api/client';
import { useErrors } from '../hooks/useErrors';
import { AccessError, History, Page } from '../vehicles.types';
import { date, display, labels } from '../vehicles.utils';
import { ErrorNotice } from './ErrorNotice';

export function VehicleHistory({ id, onAccessError }: { id: string; onAccessError: AccessError }) {
  const catalog = useVehicleTypes(onAccessError);
  const typeNames = Object.fromEntries(catalog.items.map((type) => [type.code, type.name]));
  const [page, setPage] = useState(1);
  const [data, setData] = useState<Page<History> | null>(null);
  const [loading, setLoading] = useState(true);
  const [attempt, setAttempt] = useState(0);
  const { error, setError, fail } = useErrors(onAccessError);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError('');
    api<Page<History>>(`/vehicles/${id}/history?page=${page}&pageSize=10`)
      .then((r) => {
        if (!cancelled) setData(r);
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
  }, [id, page, attempt]);

  return (
    <section className="panel">
      <h2>Vehicle change history</h2>
      <ErrorNotice error={error} />
      {error && <button onClick={() => setAttempt((n) => n + 1)}>Retry history</button>}
      {loading ? (
        <p role="status">Loading history…</p>
      ) : (
        data &&
        !error && (
          <>
            {data.items.length === 0 ? (
              <p>No vehicle changes recorded.</p>
            ) : (
              <div className="audit-list">
                {data.items.map((event) => (
                  <article key={event.id}>
                    <div>
                      <strong>{event.action.replace('vehicle.', '').replaceAll('_', ' ')}</strong>
                      <small>
                        {event.actor_type === 'guest'
                          ? 'Guest (individual unknown)'
                          : (event.actor_name ?? 'Authenticated account')}{' '}
                        · Version {event.details.version}
                      </small>
                      <ul className="change-list">
                        {Object.entries(event.details.changes ?? {})
                          .filter(([key]) => key !== 'assetCode')
                          .map(([key, value]) => (
                            <li key={key}>
                              <span>{labels[key] ?? key}</span>:{' '}
                              {display(key, value.before, typeNames)} →{' '}
                              {display(key, value.after, typeNames)}
                            </li>
                          ))}
                      </ul>
                    </div>
                    <time>{date(event.created_at)}</time>
                  </article>
                ))}
              </div>
            )}
            <div className="pagination">
              <span>
                {data.total} events · Page {page}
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
