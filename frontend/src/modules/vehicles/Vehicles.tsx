import { useEffect, useRef, useState } from 'react';
import { api, ApiError } from '../../shared/api/client';
import { ErrorNotice } from './components/ErrorNotice';
import { VehicleResults } from './components/VehicleResults';
import { VehicleDetail } from './components/VehicleDetail';
import { VehicleForm } from './components/VehicleForm';
import { useErrors } from './hooks/useErrors';
import {
  AccessError,
  Page,
  SortDirection,
  Vehicle,
  VehicleContext,
  VehicleSort,
  VehicleScreen,
} from './vehicles.types';
import { ManageVehicleTypes, useVehicleTypes } from '../vehicle-types';
import { registrationLabel, statuses } from './vehicles.utils';
import { VehicleSummary } from './components/VehicleSummary';
import { VehicleIcon } from './components/VehicleIcon';
import './vehicle-register.css';
import type { RecordModule, RecordTarget } from '../../shared/records/record-navigation';

export function Vehicles({
  permissions,
  onAccessError,
  initialVehicleId,
  authenticated,
  role = 'guest',
  routeScreen,
  onScreenChange,
  onOpenDocument,
  onOpenRecord,
  onVehicleContext,
}: {
  authenticated: boolean;
  role?: string;
  permissions: string[];
  onAccessError: AccessError;
  initialVehicleId?: string;
  routeScreen?: VehicleScreen;
  onScreenChange?: (screen: VehicleScreen) => void;
  onOpenDocument: (vehicleId: string, typeCode: string) => void;
  onOpenRecord: (module: RecordModule, target: RecordTarget, vehicleId: string) => void;
  onVehicleContext?: (context: VehicleContext | null) => void;
}) {
  const [localScreen, setLocalScreen] = useState<VehicleScreen>(
    initialVehicleId ? { kind: 'detail', id: initialVehicleId } : { kind: 'list' },
  );
  const screen = routeScreen ?? localScreen;
  const setScreen = onScreenChange ?? setLocalScreen;
  const [query, setQuery] = useState({
    search: '',
    type: '',
    status: '',
    archived: 'active',
    sort: 'registrationNumber' as VehicleSort,
    direction: 'asc' as SortDirection,
    page: 1,
    pageSize: 5,
  });
  const [search, setSearch] = useState('');
  const [data, setData] = useState<Page<Vehicle> | null>(null);
  const [loading, setLoading] = useState(false);
  const [success, setSuccess] = useState('');
  const { error, setError, fail } = useErrors(onAccessError);
  const can = (p: string) =>
    permissions.includes(`vehicles.${p}`) && permissions.includes('app.access');
  const canRead = can('read');
  const catalog = useVehicleTypes(onAccessError);
  const canManageTypes = authenticated && permissions.includes('settings.manage');
  const accessRef = useRef(onAccessError);
  accessRef.current = onAccessError;

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setQuery((current) =>
        current.search === search ? current : { ...current, search, page: 1 },
      );
    }, 200);
    return () => window.clearTimeout(timer);
  }, [search]);

  useEffect(() => {
    if (screen.kind !== 'list' || !canRead) return;
    let cancelled = false;
    setLoading(true);
    setError('');
    const params = new URLSearchParams();
    for (const [key, value] of Object.entries(query))
      if (value !== '') params.set(key, String(value));
    api<Page<Vehicle>>(`/vehicles?${params}`)
      .then((result) => {
        if (cancelled) return;
        const lastPage = Math.max(1, Math.ceil(result.total / query.pageSize));
        if (query.page > lastPage) {
          setQuery((current) => ({ ...current, page: lastPage }));
          return;
        }
        setData(result);
      })
      .catch((e) => {
        if (!cancelled) {
          setError(e.message);
          if (e instanceof ApiError && [401, 403].includes(e.status)) accessRef.current(e);
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [screen.kind, query, canRead]);

  function filter(key: string, value: string | number) {
    setQuery((q) => ({ ...q, [key]: value, search, page: 1 }));
  }

  function back() {
    setScreen({ kind: 'list' });
    setError('');
  }

  if (screen.kind === 'types')
    return canManageTypes ? (
      <ManageVehicleTypes
        screen={screen.selection}
        onScreenChange={(selection) => setScreen({ kind: 'types', selection })}
        items={catalog.items}
        loading={catalog.loading}
        loadError={catalog.error}
        onReload={catalog.reload}
        onBack={back}
        onAccessError={onAccessError}
        onChanged={() => {
          catalog.reload();
          setQuery((current) => ({ ...current }));
        }}
      />
    ) : (
      <section className="panel" role="alert">
        Vehicle type management requires administrator access.
      </section>
    );
  if (screen.kind === 'create')
    return (
      <>
        <button className="back-button" onClick={back}>
          ← Back to vehicles
        </button>
        <VehicleForm
          canWrite={can('create')}
          onCancel={back}
          onAccessError={onAccessError}
          onSaved={(v) => {
            setSuccess(`Vehicle ${registrationLabel(v)} created.`);
            setScreen(canRead ? { kind: 'detail', id: v.id } : { kind: 'list' });
          }}
        />
      </>
    );

  if (screen.kind === 'detail')
    return (
      <VehicleDetail
        tab={screen.tab ?? 'overview'}
        onTabChange={(tab) => setScreen({ kind: 'detail', id: screen.id, tab })}
        onOpenDocument={onOpenDocument}
        onOpenRecord={onOpenRecord}
        onVehicleContext={onVehicleContext}
        onBack={back}
        authenticated={authenticated}
        role={role}
        key={screen.id}
        id={screen.id}
        permissions={permissions}
        onAccessError={onAccessError}
      />
    );

  return (
    <div className="vehicle-list-page">
      <div className="vehicle-register-hero">
        <span className="vehicle-hero-icon">
          <VehicleIcon name="vehicle" />
        </span>
        <div>
          <span className="eyebrow">WEE CHIN / COMPANY OPERATIONS</span>
          <h1>Vehicles</h1>
          <p>Crane and vehicle records for the company office.</p>
        </div>
      </div>
      {success && (
        <div role="status" className="notice success">
          {success}
        </div>
      )}
      {canRead && <VehicleSummary onAccessError={onAccessError} />}
      <div className="vehicle-toolbar">
        <div>
          <h2>Crane & vehicle register</h2>
          <p className="muted">
            Operational records for the office. Document compliance is not assessed here.
          </p>
        </div>
        <div className="vehicle-toolbar-actions">
          {canManageTypes && (
            <button type="button" onClick={() => setScreen({ kind: 'types' })}>
              <VehicleIcon name="settings" />
              Manage vehicle types
            </button>
          )}
          {can('create') && (
            <button
              className="primary"
              onClick={() => {
                setSuccess('');
                setScreen({ kind: 'create' });
              }}
            >
              <VehicleIcon name="plus" /> Add vehicle
            </button>
          )}
        </div>
      </div>
      {!canRead ? (
        <div role="alert" className="panel">
          <h3>Vehicle viewing is restricted</h3>
          <p>
            You need vehicles.read and app.access to view the register. Contact an administrator.
          </p>
        </div>
      ) : (
        <>
          <section className="panel vehicle-filters" aria-label="Vehicle search and filters">
            <div className="vehicle-filter-row">
              <label className="vehicle-search-field">
                Search vehicles
                <span className="vehicle-search-input">
                  <input
                    type="search"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    maxLength={100}
                    placeholder="Registration, brand or model"
                  />
                  <svg
                    className="vehicle-search-icon"
                    width="19"
                    height="19"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.8"
                    aria-hidden="true"
                    focusable="false"
                  >
                    <circle cx="10.5" cy="10.5" r="6.5" />
                    <path d="m15.5 15.5 5 5" />
                  </svg>
                </span>
              </label>
              <label>
                Vehicle type
                <select value={query.type} onChange={(e) => filter('type', e.target.value)}>
                  <option value="">All types</option>
                  {catalog.items.map((type) => (
                    <option key={type.code} value={type.code}>
                      {type.name}
                      {type.active ? '' : ' (inactive)'}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Operational status
                <select value={query.status} onChange={(e) => filter('status', e.target.value)}>
                  <option value="">All statuses</option>
                  {Object.entries(statuses).map(([key, label]) => (
                    <option key={key} value={key}>
                      {label}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Archive filter
                <select value={query.archived} onChange={(e) => filter('archived', e.target.value)}>
                  <option value="active">Active records</option>
                  <option value="archived">Archived records</option>
                  <option value="all">All records</option>
                </select>
              </label>
              <button
                type="button"
                className="quiet vehicle-clear-filters"
                onClick={() => {
                  setSearch('');
                  setQuery({
                    search: '',
                    type: '',
                    status: '',
                    archived: 'active',
                    sort: 'registrationNumber' as VehicleSort,
                    direction: 'asc' as SortDirection,
                    page: 1,
                    pageSize: 5,
                  });
                }}
              >
                <VehicleIcon name="refresh" />
                Clear filters
              </button>
            </div>
          </section>
          <ErrorNotice error={catalog.error || error} />
          {error && <button onClick={() => setQuery((q) => ({ ...q }))}>Retry loading</button>}
          {loading ? (
            <div className="panel" role="status">
              Loading vehicles…
            </div>
          ) : (
            !error &&
            data && (
              <VehicleResults
                data={data}
                page={query.page}
                pageSize={query.pageSize}
                sort={query.sort}
                direction={query.direction}
                filtered={
                  !!(query.search || query.type || query.status || query.archived !== 'active')
                }
                onSort={(column) =>
                  setQuery((current) => ({
                    ...current,
                    sort: column,
                    direction:
                      current.sort === column && current.direction === 'asc' ? 'desc' : 'asc',
                    page: 1,
                  }))
                }
                onPageChange={(page) => setQuery((current) => ({ ...current, page }))}
                onPageSizeChange={(size) => filter('pageSize', size)}
                onOpen={(vehicle) => {
                  setSuccess('');
                  setScreen({ kind: 'detail', id: vehicle.id });
                }}
              />
            )
          )}
        </>
      )}
    </div>
  );
}
