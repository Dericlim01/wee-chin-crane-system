import { useEffect, useRef, useState } from 'react';
import { api, ApiError } from '../../../shared/api/client';
import type { Props } from '../breakdowns.types';
import { time } from '../breakdowns.utils';
import { states, date } from '../../repairs/repairs.utils';

type Progress = {
  repair: null | {
    reference: string;
    state: string;
    workshop: string | null;
    expectedCompletion: string | null;
    startedAt: string | null;
    closedAt: string | null;
    resolutionSummary: string | null;
    cancellationReason: string | null;
  };
  notes: {
    items: { id: string; note: string; created_at: string; actor_name: string | null }[];
    total: number;
  };
};
export function ReportedRepairProgress({
  reportId,
  onAccessError,
}: {
  reportId: string;
  onAccessError: Props['onAccessError'];
}) {
  const [data, setData] = useState<Progress | null>(null),
    [error, setError] = useState(''),
    [page, setPage] = useState(1),
    [revision, setRevision] = useState(0);
  const access = useRef(onAccessError);
  access.current = onAccessError;
  useEffect(() => {
    let cancelled = false;
    setError('');
    api<Progress>(`/breakdowns/${reportId}/repair-progress?page=${page}&pageSize=10`)
      .then((r) => {
        if (!cancelled) setData(r);
      })
      .catch((e) => {
        if (!cancelled) {
          setError(e.message);
          if (e instanceof ApiError && [401, 403].includes(e.status)) access.current(e);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [reportId, page, revision]);
  const repair = data?.repair;
  return (
    <section className="panel reported-repair-progress">
      <h2>Repair progress</h2>
      {error ? (
        <p role="alert">
          {error} <button onClick={() => setRevision((n) => n + 1)}>Retry repair progress</button>
        </p>
      ) : !data ? (
        <p role="status">Loading repair progress…</p>
      ) : !repair ? (
        <p>Repair has not been arranged yet.</p>
      ) : (
        <>
          <p>
            {repair.reference} · <strong>{states[repair.state]}</strong>
          </p>
          <dl className="maintenance-facts">
            <div>
              <dt>Workshop / provider</dt>
              <dd>{repair.workshop || 'Not recorded'}</dd>
            </div>
            <div>
              <dt>Expected completion</dt>
              <dd>
                {repair.expectedCompletion ? date(repair.expectedCompletion) : 'Not recorded'}
              </dd>
            </div>
            <div>
              <dt>Started</dt>
              <dd>{repair.startedAt ? time(repair.startedAt) : 'Not started'}</dd>
            </div>
            <div>
              <dt>Completed / closed</dt>
              <dd>{repair.closedAt ? time(repair.closedAt) : 'In progress'}</dd>
            </div>
          </dl>
          {repair.resolutionSummary && (
            <>
              <h3>Work done / resolution</h3>
              <p className="maintenance-text">{repair.resolutionSummary}</p>
            </>
          )}
          {repair.cancellationReason && <p>Cancellation reason: {repair.cancellationReason}</p>}
          <h3>Progress notes</h3>
          {!data.notes.items.length ? (
            <p>No progress notes yet.</p>
          ) : (
            data.notes.items.map((note) => (
              <article key={note.id}>
                <p className="maintenance-text">{note.note}</p>
                <small>
                  {time(note.created_at)} · {note.actor_name || 'Office'}
                </small>
              </article>
            ))
          )}
          <div className="pagination">
            <span>
              {data.notes.total} notes · Page {page}
            </span>
            <button disabled={page === 1} onClick={() => setPage((p) => p - 1)}>
              Previous notes
            </button>
            <button disabled={page * 10 >= data.notes.total} onClick={() => setPage((p) => p + 1)}>
              Next notes
            </button>
          </div>
        </>
      )}
    </section>
  );
}
