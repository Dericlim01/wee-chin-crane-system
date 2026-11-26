import { useEffect, useState } from 'react';
import { api, ApiError } from '../../../shared/api/client';
import { Case, Page, Props } from '../repairs.types';
import { date } from '../repairs.utils';
export function RepairLinks({
  record,
  editable,
  onUpdated,
  onReload,
  onAccessError,
}: {
  record: Case;
  editable: boolean;
  onUpdated: (r: Case) => void;
  onReload: () => void;
  onAccessError: Props['onAccessError'];
}) {
  type M = { id: string; summary: string; maintenanceDate: string; voidedAt: string | null };
  const [links, setLinks] = useState<M[]>([]);
  const [available, setAvailable] = useState<Page<M> | null>(null);
  const [ids, setIds] = useState<string[]>([]);
  const [search, setSearch] = useState('');
  const [q, setQ] = useState('');
  const [page, setPage] = useState(1);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [retry, setRetry] = useState(0);
  function fail(e: unknown) {
    setError(e instanceof Error ? e.message : 'Unable to load maintenance links.');
    if (e instanceof ApiError && [401, 403].includes(e.status)) onAccessError(e);
  }
  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    api<{ items: M[] }>(`/repairs/${record.id}/maintenance`)
      .then((r) => {
        if (!cancelled) {
          setLinks(r.items);
          setIds(r.items.map((m) => m.id));
        }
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
  }, [record.id, retry]);
  useEffect(() => {
    if (!editable) return;
    let cancelled = false;
    api<Page<M>>(
      `/maintenance?vehicleId=${record.vehicleId}&voided=all&pageSize=10&page=${page}&search=${encodeURIComponent(q)}`,
    )
      .then((r) => {
        if (!cancelled) setAvailable(r);
      })
      .catch((e) => {
        if (!cancelled) fail(e);
      });
    return () => {
      cancelled = true;
    };
  }, [record.vehicleId, editable, q, page, retry]);
  return (
    <section className="maintenance-history">
      <h3>Linked completed maintenance</h3>
      {error && (
        <p className="notice error" role="alert">
          {error} Entered link choices are preserved.{' '}
          <button onClick={onReload}>Reload current case (discards link choices)</button>
        </p>
      )}
      {loading ? (
        <p role="status">Loading linked maintenance…</p>
      ) : (
        <>
          {links.length === 0 && <p>No maintenance linked.</p>}
          {links.map((m) => (
            <article key={m.id}>
              <strong>{m.summary}</strong>
              <p>
                {date(m.maintenanceDate)} ·{' '}
                {m.voidedAt ? 'Voided · historical link retained' : 'Completed'}
              </p>
            </article>
          ))}
          {editable && (
            <>
              <form
                className="search-row"
                onSubmit={(e) => {
                  e.preventDefault();
                  setQ(search);
                  setPage(1);
                }}
              >
                <label>
                  Find maintenance to link
                  <input
                    value={search}
                    maxLength={100}
                    onChange={(e) => setSearch(e.target.value)}
                  />
                </label>
                <button>Search maintenance</button>
              </form>
              <p>
                Same-vehicle records only. Up to 30 links. Voiding maintenance retains this link and
                shows its current void status.
              </p>
              {available ? (
                available.items.map((m) => (
                  <label className="check" key={m.id}>
                    <input
                      type="checkbox"
                      checked={ids.includes(m.id)}
                      onChange={(e) =>
                        setIds((ids) =>
                          e.target.checked ? [...ids, m.id] : ids.filter((id) => id !== m.id),
                        )
                      }
                    />
                    {m.summary} · {date(m.maintenanceDate)} · {m.voidedAt ? 'Voided' : 'Completed'}
                  </label>
                ))
              ) : (
                <p>Loading link choices…</p>
              )}
              <p>{ids.length} selected links across pages</p>
              <div className="actions">
                <button disabled={page === 1} onClick={() => setPage((p) => p - 1)}>
                  Previous maintenance choices
                </button>
                <button
                  disabled={!available || page * 10 >= available.total}
                  onClick={() => setPage((p) => p + 1)}
                >
                  Next maintenance choices
                </button>
                <button
                  disabled={busy || loading || ids.length > 30}
                  onClick={async () => {
                    setBusy(true);
                    setError('');
                    try {
                      onUpdated(
                        await api<Case>(`/repairs/${record.id}/maintenance`, 'PUT', {
                          version: record.version,
                          maintenanceIds: ids,
                        }),
                      );
                    } catch (e) {
                      fail(e);
                    } finally {
                      setBusy(false);
                    }
                  }}
                >
                  Save maintenance links
                </button>
              </div>
            </>
          )}
        </>
      )}
    </section>
  );
}
