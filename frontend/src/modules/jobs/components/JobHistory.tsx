import { useEffect, useState } from 'react';
import { api, ApiError } from '../../../shared/api/client';
import { display, errorText } from '../jobs.utils';
import { JobIcon } from './JobIcon';
import { JobHistoryDetails } from './JobHistoryDetails';
import { historyActionLabel } from '../job-history';
type HistoryEntry = {
  id: string;
  action: string;
  actor_type: string;
  actor_name?: string;
  created_at: string;
  details?: { reason?: string; [key: string]: unknown };
};
export function JobHistory({
  id,
  onAccessError,
}: {
  id: string;
  onAccessError: (e: Error) => void;
}) {
  const [page, setPage] = useState(1);
  const [rows, setRows] = useState<HistoryEntry[] | null>(null);
  const [error, setError] = useState('');
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    let gone = false;
    setRows(null);
    setError('');
    api<{ items: HistoryEntry[] }>(`/jobs/${id}/history?page=${page}&pageSize=10`)
      .then((r) => {
        if (!gone) setRows(r.items);
      })
      .catch((e) => {
        if (!gone) {
          setError(errorText(e));
          if (e instanceof ApiError && [401, 403].includes(e.status)) onAccessError(e);
        }
      });
    return () => {
      gone = true;
    };
  }, [id, page, revision]);
  return (
    <section className="panel job-history-panel" aria-label="Job change history">
      <h3>
        <JobIcon name="history" />
        Job change history
      </h3>
      <p className="job-history-help">
        Select an entry to see what changed. All times are Malaysia time.
      </p>
      {error ? (
        <p className="notice error" role="alert">
          {error} <button onClick={() => setRevision((value) => value + 1)}>Retry history</button>
        </p>
      ) : rows === null ? (
        <p role="status">Loading history…</p>
      ) : rows.length ? (
        <ol className="job-history-list">
          {rows.map((r) => (
            <li key={r.id}>
              <details className="job-history-event">
                <summary>
                  <span>
                    <strong>{historyActionLabel(r.action, r.details)}</strong> ·{' '}
                    {r.actor_type === 'guest'
                      ? 'Guest (individual unknown)'
                      : r.actor_name || 'Account'}{' '}
                    · {display(r.created_at)}
                  </span>
                  <span className="job-history-toggle">
                    <span className="job-history-view">View changes</span>
                    <span className="job-history-hide">Hide changes</span>
                    <JobIcon name="next" />
                  </span>
                </summary>
                <JobHistoryDetails details={r.details} />
              </details>
            </li>
          ))}
        </ol>
      ) : (
        <p>No events.</p>
      )}
      <div className="job-history-pagination">
        <button disabled={page === 1 || rows === null} onClick={() => setPage((p) => p - 1)}>
          <span className="job-previous-icon">
            <JobIcon name="next" />
          </span>
          Previous history
        </button>
        <button disabled={(rows?.length ?? 0) < 10} onClick={() => setPage((p) => p + 1)}>
          Next history
          <JobIcon name="next" />
        </button>
      </div>
    </section>
  );
}
