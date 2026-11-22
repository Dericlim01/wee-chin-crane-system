import { useEffect, useRef, useState } from 'react';
import { api, ApiError } from '../api/client';
import { canViewOfficeRepairCases } from '../access/case-access';
import type { RecordModule } from './record-navigation';
type Row = {
  id: string;
  reference?: string;
  summary?: string;
  problemSummary?: string;
  state?: string;
  maintenanceDate?: string;
  voidedAt?: string | null;
  source?: 'breakdown' | 'repair';
  stage?: string;
};
const titles = {
  maintenance: 'Maintenance',
  repairs: 'Repairs',
  breakdowns: 'Breakdowns & Repairs',
};
export function VehicleRecordSummary({
  module,
  vehicleId,
  archived,
  permissions,
  authenticated,
  role = 'guest',
  onOpen,
  onViewAll,
  onCreate,
  onAccessError,
}: {
  module: RecordModule;
  vehicleId: string;
  archived: boolean;
  permissions: string[];
  authenticated: boolean;
  role?: string;
  onOpen?: (id: string, source?: 'breakdown' | 'repair') => void;
  onViewAll?: () => void;
  onCreate: () => void;
  onAccessError: (e: ApiError) => void;
}) {
  const [data, setData] = useState<{ items: Row[]; total: number } | null>(null),
    [error, setError] = useState(''),
    [loading, setLoading] = useState(true),
    [revision, setRevision] = useState(0),
    [page, setPage] = useState(1);
  const readable =
    module === 'breakdowns'
      ? permissions.includes('breakdowns.all') ||
        (authenticated && permissions.includes('breakdowns.own')) ||
        canViewOfficeRepairCases(role, authenticated, permissions)
      : permissions.includes(module + '.read');
  const create =
    !archived &&
    (module === 'breakdowns'
      ? permissions.includes('breakdowns.submit')
      : permissions.includes(module + '.create') &&
        (module !== 'repairs' || permissions.includes('vehicles.edit')));
  // Access errors are forwarded by the caller; summaries never embed mutation forms.
  const access = useRef(onAccessError);
  access.current = onAccessError;
  useEffect(() => {
    if (!readable) return;
    let cancelled = false;
    setLoading(true);
    setError('');
    const params = new URLSearchParams({
      vehicleId,
      page: String(page),
      pageSize: '5',
      ...(module === 'maintenance'
        ? { voided: 'all' }
        : module === 'breakdowns'
          ? { stage: 'all' }
          : { state: 'all' }),
    });
    api<{ items: Row[]; total: number }>(
      '/' + (module === 'breakdowns' ? 'breakdown-cases' : module) + '?' + params,
    )
      .then((r) => {
        if (!cancelled) setData(r);
      })
      .catch((e) => {
        if (!cancelled) {
          setError(e.message);
          if (e instanceof ApiError && [401, 403].includes(e.status)) access.current(e);
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [module, vehicleId, readable, revision, page]);
  if (!readable) return null;
  return (
    <section
      className="panel vehicle-record-summary"
      aria-label={'Vehicle ' + titles[module].toLowerCase()}
    >
      <div className="actions">
        <h2>{titles[module]}</h2>
        {onViewAll && readable && (
          <button onClick={onViewAll}>View all {titles[module].toLowerCase()}</button>
        )}
        {create && onOpen && (
          <button onClick={onCreate}>
            {module === 'maintenance'
              ? 'Add completed maintenance'
              : module === 'repairs'
                ? 'Report office repair'
                : 'Report breakdown'}
          </button>
        )}
      </div>
      {error ? (
        <p role="alert">
          {error}{' '}
          <button onClick={() => setRevision((v) => v + 1)}>
            Retry {titles[module].toLowerCase()}
          </button>
        </p>
      ) : loading ? (
        <p role="status">Loading {titles[module].toLowerCase()}…</p>
      ) : (
        <>
          <p>
            {data?.total ?? 0} records ·{' '}
            {onOpen
              ? `Page ${page} of ${Math.max(1, Math.ceil((data?.total ?? 0) / 5))}`
              : `Latest ${data?.items.length ?? 0} shown`}
          </p>
          {!data?.items.length ? (
            <p>No {titles[module].toLowerCase()} records found.</p>
          ) : (
            data.items.map((row) => (
              <article className="maintenance-row" key={row.id}>
                <div>
                  <h3>
                    {row.reference ? row.reference + ' · ' : ''}
                    {row.summary || row.problemSummary}
                  </h3>
                  <p>
                    {row.maintenanceDate
                      ? row.maintenanceDate.split('-').reverse().join('/')
                      : (row.stage || row.state)?.replaceAll('_', ' ') || 'Completed'}
                    {row.voidedAt ? ' · Voided' : ''}
                  </p>
                </div>
                {onOpen && (
                  <button onClick={() => onOpen(row.id, row.source)}>
                    Open{' '}
                    {module === 'maintenance'
                      ? 'maintenance'
                      : module === 'repairs'
                        ? 'repair'
                        : 'case'}
                  </button>
                )}
              </article>
            ))
          )}
          {onOpen && (
            <div className="pagination">
              <button disabled={page === 1} onClick={() => setPage((p) => p - 1)}>
                Previous
              </button>
              <button
                disabled={page * 5 >= (data?.total ?? 0)}
                onClick={() => setPage((p) => p + 1)}
              >
                Next
              </button>
            </div>
          )}
        </>
      )}
    </section>
  );
}
