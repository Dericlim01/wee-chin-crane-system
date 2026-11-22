import { useRegisterQuery } from '../../shared/records/useRegisterQuery';
import { VehicleTargetPicker } from '../../shared/records/VehicleTargetPicker';
import { useEffect, useState } from 'react';
import { api, ApiError } from '../../shared/api/client';
import { MaintenanceForm } from './components/MaintenanceForm';
import { MaintenanceHistory } from './components/MaintenanceHistory';
import { Page, Props, RecordRow } from './maintenance.types';
import { categories, date, fieldLabel, timestamp } from './maintenance.utils';
import { DateField } from '../../shared/forms/DateField';
import { Icon } from '../../shared/ui/Icon';
import { PageHero } from '../../shared/ui/PageHero';
import { SummaryCards } from '../../shared/ui/SummaryCards';
export function Maintenance({
  permissions,
  onAccessError,
  vehicleId,
  archived,
  onOpenVehicle,
  initialRecordId,
  routeAction,
  routeCreate,
  onNavigate,
  onBack,
  backLabel,
}: Props) {
  const can = (action: string) =>
    ['app.access', 'vehicles.read', 'maintenance.read', `maintenance.${action}`].every((p) =>
      permissions.includes(p),
    );
  const [query, setQuery] = useRegisterQuery(
    'maintenance',
    {
      search: '',
      vehicleId: vehicleId || '',
      category: '',
      from: '',
      to: '',
      voided: 'active',
      page: 1,
    },
    !initialRecordId && !routeCreate && can('read'),
  );
  const [search, setSearch] = useState(query.search);
  const [data, setData] = useState<Page<RecordRow> | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [revision, setRevision] = useState(0);
  const [record, setRecord] = useState<RecordRow | null>(null);
  const [editing, setEditing] = useState(false);
  const [adding, setAdding] = useState(!!routeCreate);
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [reason, setReason] = useState('');
  const [vehicles, setVehicles] = useState<
    { id: string; assetCode: string; archivedAt: string | null }[]
  >([]);
  const [vehicleSearch, setVehicleSearch] = useState('');
  const [vehicleError, setVehicleError] = useState('');
  function fail(e: unknown) {
    setError(
      e instanceof Error
        ? e.message +
            (e instanceof ApiError && e.fields.length
              ? ' ' + e.fields.map((f) => `${fieldLabel(f.field)}: ${f.message}`).join('; ')
              : '')
        : 'Unable to complete request.',
    );
    if (e instanceof ApiError && [401, 403].includes(e.status)) onAccessError(e);
  }
  useEffect(() => {
    if (initialRecordId || !can('read')) return;
    let cancelled = false;
    const timer = setTimeout(() => {
      setVehicleError('');
      (vehicleId
        ? api<{ id: string; assetCode: string; archivedAt: string | null }>(
            `/vehicles/${vehicleId}`,
          ).then((vehicle) => ({ items: [vehicle] }))
        : api<Page<{ id: string; assetCode: string; archivedAt: string | null }>>(
            `/vehicles?archived=all&pageSize=100&search=${encodeURIComponent(vehicleSearch)}`,
          )
      )
        .then((r) => {
          if (!cancelled) setVehicles(r.items);
        })
        .catch((e) => {
          if (!cancelled) {
            setVehicleError(e.message);
            if (e instanceof ApiError && [401, 403].includes(e.status)) onAccessError(e);
          }
        });
    }, 200);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [vehicleSearch, vehicleId, revision, permissions.join(',')]);
  useEffect(() => {
    if (initialRecordId) return;
    if (!can('read')) {
      setLoading(false);
      return;
    }
    let cancelled = false;
    setLoading(true);
    setError('');
    const params = new URLSearchParams({ pageSize: '20' });
    for (const [k, v] of Object.entries(query)) if (v !== '') params.set(k, String(v));
    api<Page<RecordRow>>(`/maintenance?${params}`)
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
  }, [query, revision, permissions.join(',')]);
  // Register-wide counts for the summary cards (completed records, by category).
  const [summary, setSummary] = useState<Record<string, number> | null>(null);
  useEffect(() => {
    if (vehicleId || initialRecordId || !can('read')) return;
    let cancelled = false;
    Promise.all(
      ['', 'service', 'repair', 'inspection'].map((category) =>
        api<Page<RecordRow>>(
          '/maintenance?pageSize=1&voided=active' + (category ? '&category=' + category : ''),
        ).then((r) => [category || 'all', r.total] as const),
      ),
    )
      .then((rows) => {
        if (!cancelled) setSummary(Object.fromEntries(rows));
      })
      .catch(() => {
        if (!cancelled) setSummary(null);
      });
    return () => {
      cancelled = true;
    };
  }, [vehicleId, initialRecordId, revision, permissions.join(',')]);
  // Search applies as the user types, like the other registers.
  useEffect(() => {
    if (search === query.search) return;
    const timer = setTimeout(() => setQuery((q) => ({ ...q, search, page: 1 })), 300);
    return () => clearTimeout(timer);
  }, [search]);
  async function open(id: string) {
    setError('');
    setBusy(true);
    try {
      setRecord(await api<RecordRow>(`/maintenance/${id}`));
      setEditing(routeAction === 'edit');
      setConfirm(routeAction === 'void');
      setReason('');
    } catch (e) {
      fail(e);
    } finally {
      setBusy(false);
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
    setAdding(false);
    setEditing(false);
    setError('');
    setConfirm(false);
    setRevision((r) => r + 1);
  }
  const target = vehicleId || query.vehicleId;
  const targetArchived = archived || !!vehicles.find((v) => v.id === target)?.archivedAt;
  if (!can('read'))
    return (
      <section className="panel" role="alert">
        <h2>Maintenance viewing is restricted</h2>
        <p>Maintenance and linked vehicle viewing permissions are required.</p>
      </section>
    );
  if (initialRecordId && !record)
    return (
      <section className="panel">
        <button onClick={back}>← {backLabel || 'Back to maintenance'}</button>
        {error ? (
          <p role="alert">
            {error} <button onClick={() => void open(initialRecordId)}>Retry record</button>
          </p>
        ) : (
          <p role="status">Loading maintenance record…</p>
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
  if (
    routeCreate &&
    (!vehicles.some((v) => v.id === target) || !data || targetArchived || vehicleError)
  )
    return (
      <section className="panel">
        <button onClick={back}>Back to maintenance</button>
        {targetArchived ? (
          <p role="alert">This vehicle is archived. Restore it before adding maintenance.</p>
        ) : vehicleError || error ? (
          <p role="alert">
            {vehicleError || error}{' '}
            <button onClick={() => setRevision((n) => n + 1)}>Retry vehicle</button>
          </p>
        ) : (
          <p role="status">Loading vehicle and business date…</p>
        )}
      </section>
    );
  if (routeAction && record && (record.voidedAt || record.vehicleArchivedAt))
    return (
      <section className="panel" role="alert">
        This maintenance record is read-only.
        <button onClick={() => onNavigate?.({ id: record.id }, true)}>
          Back to maintenance record
        </button>
      </section>
    );
  if (adding || editing)
    return (
      <MaintenanceForm
        record={editing ? record! : undefined}
        vehicleId={target}
        today={data?.today || ''}
        canWrite={can(editing ? 'edit' : 'create')}
        onAccessError={onAccessError}
        onCancel={() =>
          onNavigate
            ? record
              ? onNavigate({ id: record.id }, true)
              : back()
            : editing && record
              ? void open(record.id)
              : back()
        }
        onSaved={(r) => {
          if (onNavigate) {
            onNavigate({ id: r.id }, true);
            return;
          }
          setRecord(r);
          setAdding(false);
          setEditing(false);
          setRevision((n) => n + 1);
        }}
      />
    );
  if (record)
    return (
      <section className="panel maintenance-detail">
        <button onClick={back}>← {backLabel || 'Back to maintenance'}</button>
        <h2>{record.summary}</h2>
        <p>
          {record.assetCode} · {date(record.maintenanceDate)} ·{' '}
          {categories[record.category as keyof typeof categories]}
        </p>
        <span className="pill">{record.voidedAt ? 'Voided · read-only' : 'Completed'}</span>
        {record.vehicleArchivedAt && (
          <p className="notice">Vehicle archived. Restore it before changing maintenance.</p>
        )}
        {record.voidedAt && (
          <p className="notice">
            Void reason: {record.voidReason} · {timestamp(record.voidedAt)}
          </p>
        )}
        {error && (
          <p className="notice error" role="alert">
            {error}
          </p>
        )}
        {error && <button onClick={() => void open(record.id)}>Reload current record</button>}
        <dl className="maintenance-facts">
          <div>
            <dt>Workshop / provider</dt>
            <dd>{record.workshop || 'Not recorded'}</dd>
          </div>
          <div>
            <dt>Odometer (km)</dt>
            <dd>{record.odometerKm ?? 'Not recorded'}</dd>
          </div>
          <div>
            <dt>Operating hours</dt>
            <dd>{record.operatingHours ?? 'Not recorded'}</dd>
          </div>
          <div>
            <dt>Updated · Malaysia time</dt>
            <dd>
              {timestamp(record.updatedAt)} · Version {record.version}
            </dd>
          </div>
        </dl>
        <h3>Notes</h3>
        <p className="maintenance-text">{record.notes || 'No notes recorded.'}</p>
        <h3>Parts used</h3>
        {!record.parts.length ? (
          <p>No parts used.</p>
        ) : (
          record.parts.map((p, i) => (
            <article className="maintenance-part" key={i}>
              <h4>
                {i + 1}. {p.name}
              </h4>
              <p>
                {p.quantity} {p.unit}
              </p>
              <dl>
                <dt>Brand</dt>
                <dd>{p.brand || 'Not recorded'}</dd>
                <dt>Model / part number</dt>
                <dd>{p.partNumber || 'Not recorded'}</dd>
              </dl>
              <p className="maintenance-text">{p.notes || 'No part notes.'}</p>
            </article>
          ))
        )}
        <div className="actions">
          {!record.voidedAt && !record.vehicleArchivedAt && can('edit') && (
            <button
              onClick={() =>
                onNavigate ? onNavigate({ id: record.id, action: 'edit' }) : setEditing(true)
              }
            >
              Edit maintenance record
            </button>
          )}
          {!record.voidedAt && !record.vehicleArchivedAt && can('void') && (
            <button
              onClick={() =>
                onNavigate ? onNavigate({ id: record.id, action: 'void' }) : setConfirm(true)
              }
            >
              Void record
            </button>
          )}
          {onOpenVehicle && (
            <button onClick={() => onOpenVehicle(record.vehicleId)}>Open vehicle</button>
          )}
        </div>
        {confirm && (
          <form
            className="notice"
            role="alertdialog"
            aria-label="Void maintenance confirmation"
            onSubmit={async (e) => {
              e.preventDefault();
              setBusy(true);
              setError('');
              try {
                setRecord(
                  await api<RecordRow>(`/maintenance/${record.id}/void`, 'POST', {
                    version: record.version,
                    reason,
                  }),
                );
                setConfirm(false);
                onNavigate?.({ id: record.id }, true);
                setRevision((r) => r + 1);
              } catch (e) {
                fail(e);
              } finally {
                setBusy(false);
              }
            }}
          >
            <h3>Void this incorrect record?</h3>
            <p>
              This preserves the record and makes it read-only. It cannot be restored in this phase.
            </p>
            <label>
              Required void reason
              <textarea
                required
                maxLength={1000}
                value={reason}
                onChange={(e) => setReason(e.target.value)}
              />
            </label>
            <button disabled={busy}>Confirm void</button>{' '}
            <button
              type="button"
              disabled={busy}
              onClick={() => (onNavigate ? onNavigate({ id: record.id }, true) : setConfirm(false))}
            >
              Cancel void
            </button>
          </form>
        )}
        {can('history') ? (
          <MaintenanceHistory key={record.version} id={record.id} onAccessError={onAccessError} />
        ) : (
          <p className="help">Change history requires maintenance.history permission.</p>
        )}
      </section>
    );
  function filter(k: string, v: string) {
    setQuery((q) => ({ ...q, [k]: v, page: 1 }));
  }
  const pageCount = Math.max(1, Math.ceil((data?.total ?? 0) / 20));
  const panel = (
    <section className="panel register-panel maintenance-section">
      <div className="register-toolbar">
        <div>
          <h2>{vehicleId ? 'Vehicle maintenance history' : 'Maintenance records'}</h2>
          <p>
            Completed work and exact parts used. Recording maintenance does not change operational
            status.
          </p>
        </div>
        <div className="register-actions">
          {can('create') && (onNavigate || target) && !targetArchived && (
            <button
              className="primary"
              onClick={() =>
                onNavigate ? onNavigate({ create: true, vehicleId: target }) : setAdding(true)
              }
            >
              <Icon name="plus" size={18} /> Add completed maintenance
            </button>
          )}
          <button onClick={() => setRevision((r) => r + 1)} aria-label="Refresh maintenance">
            <Icon name="refresh" size={18} /> Refresh
          </button>
        </div>
      </div>
      {targetArchived && (
        <p className="notice">
          Archived vehicle: history is available; changes require restoration.
        </p>
      )}
      <div className="register-filters">
        <label className="span-2">
          Search maintenance
          <span className="register-control">
            <Icon name="search" size={19} />
            <input
              type="search"
              maxLength={100}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Asset, registration, work or provider…"
            />
          </span>
        </label>
        {!vehicleId && (
          <>
            <label>
              Find vehicle
              <span className="register-control">
                <Icon name="search" size={19} />
                <input
                  value={vehicleSearch}
                  onChange={(e) => setVehicleSearch(e.target.value)}
                  maxLength={100}
                  placeholder="Asset or registration"
                />
              </span>
            </label>
            <label>
              Vehicle
              <span className="register-control">
                <Icon name="vehicle" size={19} />
                <select
                  value={query.vehicleId}
                  onChange={(e) => filter('vehicleId', e.target.value)}
                >
                  <option value="">All vehicles</option>
                  {vehicles.map((v) => (
                    <option value={v.id} key={v.id}>
                      {v.assetCode}
                      {v.archivedAt ? ' (archived)' : ''}
                    </option>
                  ))}
                </select>
              </span>
              {vehicleError && <span role="alert">{vehicleError}</span>}
            </label>
          </>
        )}
        <label>
          Category
          <span className="register-control">
            <Icon name="layers" size={19} />
            <select value={query.category} onChange={(e) => filter('category', e.target.value)}>
              <option value="">All categories</option>
              {Object.entries(categories).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </select>
          </span>
        </label>
        <DateField
          label="From maintenance date"
          value={query.from}
          onChange={(v) => filter('from', v)}
        />
        <DateField label="To maintenance date" value={query.to} onChange={(v) => filter('to', v)} />
        <label>
          Record visibility
          <span className="register-control">
            <Icon name="filter" size={19} />
            <select value={query.voided} onChange={(e) => filter('voided', e.target.value)}>
              <option value="active">Completed (not voided)</option>
              <option value="voided">Voided only</option>
              <option value="all">All records</option>
            </select>
          </span>
        </label>
      </div>
      {error && (
        <div className="notice error" role="alert">
          {error}
          <button onClick={() => setRevision((r) => r + 1)}>Retry loading</button>
        </div>
      )}
      {loading ? (
        <p role="status">Loading maintenance…</p>
      ) : (
        !error &&
        data && (
          <>
            {!data.items.length ? (
              <p className="register-empty">
                No maintenance records found. Change the filters or record completed work.
              </p>
            ) : (
              <div className="register-results">
                {data.items.map((r) => (
                  <article className="register-card" key={r.id}>
                    <span className="register-card-icon">
                      <Icon name="wrench" size={30} />
                    </span>
                    <div className="register-card-main">
                      <h3>{r.summary}</h3>
                      <p className="register-meta">
                        <span>
                          <Icon name="vehicle" size={17} />
                          {r.assetCode} · {r.registrationNumber || 'Registration not recorded'}
                        </span>
                        <span>
                          <Icon name="calendar" size={17} />
                          {date(r.maintenanceDate)}
                        </span>
                        <span>
                          <Icon name="layers" size={17} />
                          {categories[r.category as keyof typeof categories]}
                        </span>
                        <span>
                          <Icon name="tool" size={17} />
                          {r.workshop || 'Provider not recorded'} · {r.parts.length}{' '}
                          {r.parts.length === 1 ? 'part line' : 'part lines'}
                        </span>
                      </p>
                    </div>
                    <div className="register-card-side">
                      <span className={'status-badge' + (r.voidedAt ? ' tone-grey' : '')}>
                        <Icon name={r.voidedAt ? 'cancel' : 'check'} size={16} />
                        {r.voidedAt ? 'Voided' : 'Completed'}
                      </span>
                      <button
                        disabled={busy}
                        aria-label={`View maintenance ${r.summary}`}
                        onClick={() => (onNavigate ? onNavigate({ id: r.id }) : void open(r.id))}
                      >
                        View details <Icon name="next" size={16} />
                      </button>
                    </div>
                  </article>
                ))}
              </div>
            )}
            <div className="register-pagination">
              <p>
                {data.total} {data.total === 1 ? 'record' : 'records'} · Page {query.page} of{' '}
                {pageCount}
              </p>
              <div className="register-pagination-controls">
                <button
                  disabled={query.page === 1}
                  onClick={() => setQuery((q) => ({ ...q, page: q.page - 1 }))}
                >
                  Previous
                </button>
                <button
                  disabled={query.page * 20 >= data.total}
                  onClick={() => setQuery((q) => ({ ...q, page: q.page + 1 }))}
                >
                  Next
                </button>
              </div>
            </div>
          </>
        )
      )}
    </section>
  );
  if (vehicleId) return panel;
  return (
    <div className="register-page maintenance-page">
      <PageHero
        icon={<Icon name="wrench" />}
        title="Maintenance"
        description="Completed servicing, repairs and inspections, with the exact parts used."
      />
      <SummaryCards
        label="Maintenance totals"
        active={query.voided === 'active' ? query.category || 'all' : undefined}
        onSelect={(key) =>
          setQuery((q) => ({
            ...q,
            category: key === 'all' ? '' : key,
            voided: 'active',
            page: 1,
          }))
        }
        cards={[
          { key: 'all', label: 'Completed records', value: summary?.all ?? null, icon: 'wrench' },
          { key: 'service', label: 'Service', value: summary?.service ?? null, icon: 'tool' },
          {
            key: 'repair',
            label: 'Repair',
            value: summary?.repair ?? null,
            icon: 'wrench',
            tone: 'amber',
          },
          {
            key: 'inspection',
            label: 'Inspection',
            value: summary?.inspection ?? null,
            icon: 'check',
            tone: 'blue',
          },
        ]}
      />
      {panel}
    </div>
  );
}
