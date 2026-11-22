import { useRegisterQuery } from '../../shared/records/useRegisterQuery';
import { VehicleTargetPicker } from '../../shared/records/VehicleTargetPicker';
import { useVehicleTypes } from '../vehicle-types';
import { useEffect, useState } from 'react';
import { api, ApiError } from '../../shared/api/client';
import { RepairEvents } from './components/RepairEvents';
import { RepairForm } from './components/RepairForm';
import { RepairLinks } from './components/RepairLinks';
import { Case, Page, Props } from './repairs.types';
import { date, states, statuses, timestamp } from './repairs.utils';
export function Repairs({
  permissions,
  vehicleId,
  onAccessError,
  onOpenVehicle,
  initialRecordId,
  routeAction,
  routeCreate,
  onNavigate,
  onBack,
  backLabel,
  embedded = false,
}: Props) {
  const can = (p: string) =>
    ['app.access', 'vehicles.read', 'repairs.read', `repairs.${p}`].every((p) =>
      permissions.includes(p),
    );
  const catalog = useVehicleTypes(onAccessError);
  const [q, setQ] = useRegisterQuery(
    'repairs',
    {
      search: '',
      state: 'active',
      type: '',
      vehicleId: vehicleId || '',
      page: 1,
    },
    !initialRecordId && !routeCreate && can('read'),
  );
  const [search, setSearch] = useState(q.search);
  const [rows, setRows] = useState<Page<Case> | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [revision, setRevision] = useState(0);
  const [record, setRecord] = useState<Case | null>(null);
  const [mode, setMode] = useState(routeCreate ? 'create' : routeAction || '');
  const [vehicleSearch, setVehicleSearch] = useState('');
  const [vehicles, setVehicles] = useState<
    { id: string; assetCode: string; archivedAt: string | null; version: number }[]
  >([]);
  function fail(e: unknown) {
    setError(e instanceof Error ? e.message : 'Unable to load repairs.');
    if (e instanceof ApiError && [401, 403].includes(e.status)) onAccessError(e);
  }
  useEffect(() => {
    if (initialRecordId || !can('read')) return;
    let cancel = false;
    setLoading(true);
    setError('');
    const params = new URLSearchParams();
    for (const [k, v] of Object.entries(q)) if (v !== '') params.set(k, String(v));
    api<Page<Case>>(`/repairs?${params}`)
      .then((r) => {
        if (!cancel) setRows(r);
      })
      .catch((e) => {
        if (!cancel) fail(e);
      })
      .finally(() => {
        if (!cancel) setLoading(false);
      });
    return () => {
      cancel = true;
    };
  }, [q, revision, permissions.join(',')]);
  useEffect(() => {
    if (initialRecordId || !can('read')) return;
    let cancel = false;
    const timer = setTimeout(
      () =>
        void (
          vehicleId
            ? api<{ id: string; assetCode: string; archivedAt: string | null; version: number }>(
                `/vehicles/${vehicleId}`,
              ).then((r) => ({ items: [r] }))
            : api<
                Page<{ id: string; assetCode: string; archivedAt: string | null; version: number }>
              >(`/vehicles?archived=all&pageSize=100&search=${encodeURIComponent(vehicleSearch)}`)
        )
          .then((r) => {
            if (!cancel) setVehicles(r.items);
          })
          .catch((e) => {
            if (!cancel) fail(e);
          }),
      200,
    );
    return () => {
      cancel = true;
      clearTimeout(timer);
    };
  }, [vehicleId, vehicleSearch, revision, permissions.join(',')]);
  async function open(id: string) {
    setLoading(true);
    setError('');
    try {
      setRecord(await api<Case>(`/repairs/${id}`));
      setMode(routeAction || '');
    } catch (e) {
      fail(e);
    } finally {
      setLoading(false);
    }
  }
  useEffect(() => {
    if (initialRecordId && can('read')) void open(initialRecordId);
  }, [initialRecordId]);
  function back() {
    if (onBack) {
      onBack();
      return;
    }
    setRecord(null);
    setMode('');
    setError('');
    setRevision((n) => n + 1);
  }
  const target = vehicleId || q.vehicleId;
  const selected = vehicles.find((v) => v.id === target);
  if (!can('read'))
    return (
      <section className="panel" role="alert">
        <h2>Repair viewing is restricted</h2>
        <p>Repair and vehicle viewing permissions are required.</p>
      </section>
    );
  if (initialRecordId && !record)
    return (
      <section className="panel">
        {!embedded && <button onClick={back}>← {backLabel || 'Back to cases'}</button>}
        {error ? (
          <p role="alert">
            {error} <button onClick={() => void open(initialRecordId)}>Retry case</button>
          </p>
        ) : (
          <p role="status">Loading repair case…</p>
        )}
      </section>
    );
  if (routeCreate && !target)
    return (
      <VehicleTargetPicker
        onPick={(id) => onNavigate?.({ create: true, vehicleId: id }, true)}
        onBack={back}
        onAccessError={onAccessError}
      />
    );
  if (routeCreate && (!selected || !rows || selected.archivedAt))
    return (
      <section className="panel">
        <button onClick={back}>Back to repairs</button>
        {selected?.archivedAt ? (
          <p role="alert">This vehicle is archived. Restore it before reporting a repair.</p>
        ) : error ? (
          <p role="alert">
            {error} <button onClick={() => setRevision((n) => n + 1)}>Retry vehicle</button>
          </p>
        ) : (
          <p role="status">Loading vehicle…</p>
        )}
      </section>
    );
  if (
    routeAction &&
    record &&
    (!['reported', 'in_progress'].includes(record.state) ||
      record.vehicleArchivedAt ||
      (routeAction === 'start' && record.state !== 'reported'))
  )
    return (
      <section className="panel" role="alert">
        This action is not available for the current repair state.
        <button onClick={() => onNavigate?.({ id: record.id }, true)}>Back to repair case</button>
      </section>
    );
  if (mode)
    return (
      <RepairForm
        key={mode}
        mode={mode}
        record={record}
        vehicleId={target}
        vehicleVersion={selected?.version}
        now={rows?.now || new Date().toISOString()}
        onAccessError={onAccessError}
        onCancel={() =>
          onNavigate
            ? record
              ? onNavigate({ id: record.id }, true)
              : back()
            : record
              ? void open(record.id)
              : back()
        }
        onSaved={(r) => {
          if (onNavigate) {
            onNavigate({ id: r.id }, true);
            return;
          }
          setRecord(r);
          setMode('');
          setRevision((n) => n + 1);
        }}
      />
    );
  if (record) {
    const active = ['reported', 'in_progress'].includes(record.state);
    const mutable = active && !record.vehicleArchivedAt;
    return (
      <section className="panel maintenance-detail">
        {!embedded && <button onClick={back}>← {backLabel || 'Back to cases'}</button>}
        {embedded && <h2>Repair record</h2>}
        <h2>
          {record.reference} · {record.problemSummary}
        </h2>
        <p>{record.registrationNumber || 'Registration not recorded'}</p>
        <span className="pill">{states[record.state]}</span>
        <p>
          Vehicle: <strong>{statuses[record.vehicleStatus]}</strong> · {record.activeCaseCount}{' '}
          active repair cases
        </p>
        <p className="help">
          Operational status does not establish document compliance or legal authorization to
          operate.
        </p>
        {!active && (
          <p className="notice">
            Closed · read-only. Vehicle status was preserved. An authorized office user must check
            the vehicle and explicitly update its operational status.
          </p>
        )}
        {record.vehicleArchivedAt && (
          <p className="notice">Archived vehicle · repairs are read-only until restored.</p>
        )}
        {error && <p role="alert">{error}</p>}
        <dl className="maintenance-facts">
          <div>
            <dt>Reported · Malaysia time</dt>
            <dd>{timestamp(record.reportedAt)}</dd>
          </div>
          <div>
            <dt>Workshop / provider</dt>
            <dd>{record.workshop || 'Not recorded'}</dd>
          </div>
          <div>
            <dt>Expected completion · estimate</dt>
            <dd>{record.expectedCompletion ? date(record.expectedCompletion) : 'Not recorded'}</dd>
          </div>
          <div>
            <dt>Started · Malaysia time</dt>
            <dd>{record.startedAt ? timestamp(record.startedAt) : 'Not started'}</dd>
          </div>
          <div>
            <dt>Closed · Malaysia time</dt>
            <dd>{record.closedAt ? timestamp(record.closedAt) : 'Active'}</dd>
          </div>
        </dl>
        {record.resolutionSummary && (
          <>
            <h3>Resolution</h3>
            <p className="maintenance-text">{record.resolutionSummary}</p>
          </>
        )}
        {record.cancellationReason && (
          <>
            <h3>Cancellation reason</h3>
            <p className="maintenance-text">{record.cancellationReason}</p>
          </>
        )}
        <div className="actions">
          {mutable && can('edit') && (
            <button
              onClick={() =>
                onNavigate ? onNavigate({ id: record.id, action: 'edit' }) : setMode('edit')
              }
            >
              Edit case details
            </button>
          )}
          {mutable && can('notes') && (
            <button
              onClick={() =>
                onNavigate ? onNavigate({ id: record.id, action: 'notes' }) : setMode('notes')
              }
            >
              Add progress note
            </button>
          )}
          {mutable && can('transition') && (
            <>
              {record.state === 'reported' && (
                <button
                  onClick={() =>
                    onNavigate ? onNavigate({ id: record.id, action: 'start' }) : setMode('start')
                  }
                >
                  Start work
                </button>
              )}
              <button
                onClick={() =>
                  onNavigate
                    ? onNavigate({ id: record.id, action: 'complete' })
                    : setMode('complete')
                }
              >
                Complete repair
              </button>
            </>
          )}
          {mutable && can('cancel') && (
            <button
              onClick={() =>
                onNavigate ? onNavigate({ id: record.id, action: 'cancel' }) : setMode('cancel')
              }
            >
              Cancel case
            </button>
          )}
          {onOpenVehicle && !embedded && (
            <button onClick={() => onOpenVehicle(record.vehicleId)}>Review vehicle status</button>
          )}
        </div>
        <RepairEvents
          key={'n' + record.version}
          id={record.id}
          kind="notes"
          onAccessError={onAccessError}
        />
        {permissions.includes('maintenance.read') ? (
          <RepairLinks
            key={'l' + record.version}
            record={record}
            editable={mutable && can('edit')}
            onUpdated={(r) => setRecord(r)}
            onReload={() => void open(record.id)}
            onAccessError={onAccessError}
          />
        ) : (
          <p>Maintenance viewing permission is required to see linked maintenance.</p>
        )}
        {can('history') ? (
          <RepairEvents
            key={'h' + record.version}
            id={record.id}
            kind="history"
            onAccessError={onAccessError}
          />
        ) : (
          <p className="help">Repair history permission is required to view changes.</p>
        )}
      </section>
    );
  }
  const filter = (k: string, v: string) => setQ((q) => ({ ...q, [k]: v, page: 1 }));
  return (
    <section className="panel maintenance-section">
      <div className="actions">
        <h2>{vehicleId ? 'Vehicle repairs' : 'Office repair register'}</h2>
      </div>
      <p>
        Active cases are shown by default. Multiple faults may coexist. Expected completion is an
        estimate.
      </p>
      <form
        className="search-row"
        onSubmit={(e) => {
          e.preventDefault();
          filter('search', search);
        }}
      >
        <label>
          Search repairs
          <input
            type="search"
            maxLength={100}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Case, asset, registration, problem or provider"
          />
        </label>
        <button>Search</button>
      </form>
      <div className="form-grid filter-form-grid">
        {!vehicleId && (
          <>
            <label>
              Find vehicle
              <input
                maxLength={100}
                value={vehicleSearch}
                onChange={(e) => setVehicleSearch(e.target.value)}
              />
            </label>
            <label>
              Vehicle filter / new case target
              <select value={q.vehicleId} onChange={(e) => filter('vehicleId', e.target.value)}>
                <option value="">All vehicles · select one to report repair</option>
                {vehicles.map((v) => (
                  <option value={v.id} key={v.id}>
                    {v.assetCode}
                    {v.archivedAt ? ' (archived)' : ''}
                  </option>
                ))}
              </select>
              <small>Up to 100 matches; narrow the vehicle search.</small>
            </label>
          </>
        )}
        <label>
          Repair state
          <select value={q.state} onChange={(e) => filter('state', e.target.value)}>
            <option value="active">Active cases</option>
            <option value="all">All cases</option>
            {Object.entries(states).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </select>
        </label>
        <label>
          Vehicle type
          <select value={q.type} onChange={(e) => filter('type', e.target.value)}>
            <option value="">All types</option>
            {catalog.items.map((t) => (
              <option key={t.code} value={t.code}>
                {t.name}
              </option>
            ))}
          </select>
        </label>
      </div>
      {error && (
        <p className="notice error" role="alert">
          {error} <button onClick={() => setRevision((n) => n + 1)}>Retry repairs</button>
        </p>
      )}
      {loading ? (
        <p role="status">Loading repairs…</p>
      ) : (
        rows &&
        !error && (
          <>
            {rows.items.length === 0 ? (
              <p>No repair cases found.</p>
            ) : (
              rows.items.map((r) => (
                <article className="maintenance-row" key={r.id}>
                  <div>
                    <h3>
                      {r.reference} · {r.problemSummary}
                    </h3>
                    <p>
                      {r.assetCode} · {states[r.state]} · Vehicle: {statuses[r.vehicleStatus]} ·{' '}
                      {r.activeCaseCount} active cases
                    </p>
                    <p>
                      {r.workshop || 'Provider not recorded'} · Expected:{' '}
                      {r.expectedCompletion ? date(r.expectedCompletion) : 'Not recorded'}{' '}
                      (estimate)
                    </p>
                  </div>
                  <button
                    aria-label={`View repair ${r.reference}`}
                    onClick={() => (onNavigate ? onNavigate({ id: r.id }) : void open(r.id))}
                  >
                    View repair
                  </button>
                </article>
              ))
            )}
            <div className="pagination">
              <span>
                {rows.total} cases · Page {q.page}
              </span>
              <div className="actions">
                <button
                  disabled={q.page === 1}
                  onClick={() => setQ((q) => ({ ...q, page: q.page - 1 }))}
                >
                  Previous repairs
                </button>
                <button
                  disabled={q.page * 20 >= rows.total}
                  onClick={() => setQ((q) => ({ ...q, page: q.page + 1 }))}
                >
                  Next repairs
                </button>
              </div>
            </div>
          </>
        )
      )}
    </section>
  );
}
