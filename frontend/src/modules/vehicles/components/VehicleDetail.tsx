import { useEffect, useState } from 'react';
import { api, ApiError } from '../../../shared/api/client';
import { DocumentIcon, VehicleDocuments } from '../../documents/index';
import { VehicleRecordSummary } from '../../../shared/records/VehicleRecordSummary';
import type { RecordModule, RecordTarget } from '../../../shared/records/record-navigation';
import '../../../shared/styles/maintenance.css';
import { useErrors } from '../hooks/useErrors';
import { AccessError, Vehicle, VehicleContext } from '../vehicles.types';
import { date, measurementSummary, registrationLabel } from '../vehicles.utils';
import { ErrorNotice } from './ErrorNotice';
import { Status } from './Status';
import { VehicleForm } from './VehicleForm';
import { VehicleHistory } from './VehicleHistory';
import { VehicleIcon } from './VehicleIcon';
import { VehicleFact } from './VehicleFact';
import '../vehicle-documents.css';
import { canViewOfficeRepairCases } from '../../../shared/access/case-access';

export function VehicleDetail({
  id,
  permissions,
  onAccessError,
  authenticated,
  role = 'guest',
  onBack,
  tab,
  onTabChange,
  onOpenDocument,
  onOpenRecord,
  onVehicleContext,
}: {
  authenticated: boolean;
  role?: string;
  id: string;
  permissions: string[];
  onAccessError: AccessError;
  onBack: () => void;
  tab: 'overview' | 'documents' | RecordModule;
  onTabChange: (tab: 'overview' | 'documents' | RecordModule) => void;
  onOpenDocument: (vehicleId: string, typeCode: string) => void;
  onOpenRecord: (module: RecordModule, target: RecordTarget, vehicleId: string) => void;
  onVehicleContext?: (context: VehicleContext | null) => void;
}) {
  const [vehicle, setVehicle] = useState<Vehicle | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [editing, setEditing] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [conflict, setConflict] = useState(false);
  const [message, setMessage] = useState('');
  const { error, setError, fail } = useErrors(onAccessError);
  const can = (p: string) =>
    permissions.includes(`vehicles.${p}`) && permissions.includes('app.access');

  useEffect(() => {
    onVehicleContext?.(
      vehicle?.id === id ? { vehicleId: id, registrationNumber: registrationLabel(vehicle) } : null,
    );
  }, [vehicle, id, onVehicleContext]);

  async function reload() {
    setLoading(true);
    setError('');
    try {
      const v = await api<Vehicle>(`/vehicles/${id}`);
      setVehicle(v);
      setEditing(false);
      setConflict(false);
      setConfirm(false);
    } catch (e) {
      fail(e);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void reload();
  }, [id]);

  async function act(action: 'archive' | 'restore') {
    if (!vehicle) return;
    setBusy(true);
    setError('');
    setMessage('');
    try {
      const saved = await api<Vehicle>(`/vehicles/${id}/${action}`, 'POST', {
        version: vehicle.version,
      });
      setVehicle(saved);
      setConfirm(false);
      setMessage(
        action === 'archive'
          ? 'Vehicle archived. Its identifiers remain reserved.'
          : 'Vehicle restored.',
      );
    } catch (e) {
      fail(e);
      setConflict(e instanceof ApiError && e.status === 409);
    } finally {
      setBusy(false);
    }
  }

  const toolbar = (
    <div className="vehicle-detail-toolbar" role="group" aria-label="Vehicle actions">
      <button type="button" className="back-button" disabled={busy} onClick={onBack}>
        ← Back to vehicles
      </button>
      {!loading && !editing && vehicle && tab === 'overview' && (
        <div className="vehicle-detail-actions">
          {!vehicle.archivedAt && can('edit') && (
            <button
              type="button"
              disabled={busy}
              onClick={() => {
                setMessage('');
                setEditing(true);
              }}
            >
              <VehicleIcon name="edit" />
              Edit vehicle
            </button>
          )}
          {!vehicle.archivedAt && can('archive') && (
            <button
              type="button"
              className="vehicle-archive-button"
              disabled={busy}
              onClick={() => setConfirm(true)}
            >
              <VehicleIcon name="archive" />
              Archive vehicle
            </button>
          )}
          {vehicle.archivedAt && can('restore') && (
            <button
              type="button"
              className="primary"
              disabled={busy}
              onClick={() => void act('restore')}
            >
              Restore vehicle
            </button>
          )}
        </div>
      )}
    </div>
  );
  const tabs = (
    <nav className="vehicle-detail-tabs" aria-label="Vehicle sections">
      <button
        aria-current={tab === 'overview' ? 'page' : undefined}
        onClick={() => onTabChange('overview')}
      >
        Overview
      </button>
      {['app.access', 'vehicles.read', 'documents.read'].every((p) => permissions.includes(p)) && (
        <button
          aria-current={tab === 'documents' ? 'page' : undefined}
          onClick={() => onTabChange('documents')}
        >
          Documents
        </button>
      )}
      {(['maintenance', 'breakdowns'] as const)
        .filter((module) =>
          module === 'breakdowns'
            ? permissions.includes('breakdowns.all') ||
              (authenticated && permissions.includes('breakdowns.own')) ||
              canViewOfficeRepairCases(role, authenticated, permissions)
            : permissions.includes(module + '.read'),
        )
        .map((module) => (
          <button
            key={module}
            aria-current={tab === module ? 'page' : undefined}
            onClick={() => onTabChange(module)}
          >
            {module === 'breakdowns' ? 'Breakdowns & Repairs' : 'Maintenance'}
          </button>
        ))}
    </nav>
  );

  if (loading)
    return (
      <>
        {toolbar}
        <div className="panel" role="status">
          Loading vehicle…
        </div>
      </>
    );

  if (!vehicle)
    return (
      <>
        {toolbar}
        <section className="panel">
          <ErrorNotice error={error} />
          <button onClick={() => void reload()}>Retry loading</button>
        </section>
      </>
    );

  if (tab === 'documents')
    return (
      <div className="vehicle-detail-view vehicle-document-page">
        <div className="vehicle-document-page-heading">
          <span className="eyebrow">WEE CHIN / COMPANY OPERATIONS</span>
          <h1>Vehicles</h1>
          <p>Crane and vehicle records for the company office.</p>
        </div>
        {toolbar}
        {tabs}
        <section className="panel vehicle-document-banner" aria-label="Vehicle details">
          <span className="vehicle-document-banner-icon">
            <DocumentIcon name={vehicle.type === 'crane' ? 'crane' : 'vehicle'} />
          </span>
          <div className="vehicle-document-banner-identity">
            <h2>{registrationLabel(vehicle)}</h2>
            <p>
              {vehicle.brand} {vehicle.model} · Documents
            </p>
            {vehicle.archivedAt && <span className="pill inactive">Archived vehicle</span>}
          </div>
        </section>
        <VehicleDocuments
          vehicleId={id}
          permissions={permissions}
          onAccessError={onAccessError}
          onOpenDocument={onOpenDocument}
        />
      </div>
    );
  if (tab !== 'overview')
    return (
      <div className="vehicle-detail-view">
        {toolbar}
        {tabs}
        <section className="panel">
          <h2>{registrationLabel(vehicle)}</h2>
          <p>
            {vehicle.brand} {vehicle.model}
          </p>
        </section>
        <VehicleRecordSummary
          key={tab}
          module={tab}
          vehicleId={id}
          archived={!!vehicle.archivedAt}
          permissions={permissions}
          authenticated={authenticated}
          role={role}
          onAccessError={onAccessError}
          onOpen={(recordId, source) =>
            onOpenRecord(source === 'repair' ? 'repairs' : tab, { id: recordId }, id)
          }
          onCreate={() => onOpenRecord(tab, { create: true, vehicleId: id }, id)}
        />
      </div>
    );
  if (editing)
    return (
      <>
        {toolbar}
        <VehicleForm
          key={vehicle.version}
          vehicle={vehicle}
          canWrite={can('edit')}
          onAccessError={onAccessError}
          onCancel={() => void reload()}
          onSaved={(saved) => {
            setVehicle(saved);
            setEditing(false);
            setMessage('Vehicle changes saved.');
          }}
        />
      </>
    );

  return (
    <div className="vehicle-detail-view">
      {toolbar}
      {tabs}
      <ErrorNotice error={error} />
      {conflict && (
        <div className="notice">
          This view is out of date.{' '}
          <button disabled={busy} onClick={() => void reload()}>
            Reload current record
          </button>
        </div>
      )}
      {message && (
        <p role="status" className="notice success">
          {message}
        </p>
      )}
      <section className="panel vehicle-summary-card" aria-label="Vehicle summary">
        <div className="vehicle-detail-summary">
          <div className="vehicle-detail-heading">
            <span className="vehicle-type-badge">{vehicle.typeName ?? vehicle.type}</span>
            <h2>{registrationLabel(vehicle)}</h2>
            <div className="vehicle-identity-meta">
              <p>
                {vehicle.brand} {vehicle.model}
              </p>
              <Status vehicle={vehicle} />
            </div>
          </div>
          <dl className="vehicle-facts">
            {vehicle.variant && (
              <VehicleFact label={vehicle.variantLabel || 'Subtype'} icon="subtype">
                {vehicle.variant}
              </VehicleFact>
            )}
            <VehicleFact
              label={vehicle.capacityUnit === 'metres' ? 'Working height' : 'Lifting capacity'}
              icon="capacity"
              emphasis
            >
              {measurementSummary(vehicle)}
            </VehicleFact>
            <VehicleFact label="Created" icon="calendar">
              {date(vehicle.createdAt)}
            </VehicleFact>
            <VehicleFact label="Last updated" icon="updated">
              {date(vehicle.updatedAt)} · Version {vehicle.version}
            </VehicleFact>
            {vehicle.archivedAt && (
              <VehicleFact label="Archived" icon="archive">
                {date(vehicle.archivedAt)}
              </VehicleFact>
            )}
          </dl>
        </div>
        {confirm && can('archive') && (
          <section
            className="archive-confirm"
            role="alertdialog"
            aria-labelledby="archive-title"
            aria-describedby="archive-description"
          >
            <h3 id="archive-title">Archive {registrationLabel(vehicle)}?</h3>
            <p id="archive-description">
              This hides the record from the active register. Its operational status and identifiers
              are preserved. An authorized user can restore it later.
            </p>
            <div className="actions">
              <button disabled={busy} onClick={() => void act('archive')}>
                Confirm archive
              </button>
              <button disabled={busy} onClick={() => setConfirm(false)}>
                Cancel archive
              </button>
            </div>
          </section>
        )}
      </section>
      <section className="panel vehicle-notes-card" aria-labelledby="vehicle-notes-heading">
        <h3 id="vehicle-notes-heading">
          <span className="vehicle-fact-icon">
            <VehicleIcon name="notes" />
          </span>
          Notes
        </h3>
        <p className="vehicle-notes">{vehicle.notes || 'No notes recorded.'}</p>
      </section>
      <p className="vehicle-detail-disclaimer">
        <VehicleIcon name="info" />
        <span>
          Dates shown in Asia/Kuala_Lumpur. Operational status does not establish legal or document
          compliance.
        </span>
      </p>
      <VehicleDocuments
        vehicleId={id}
        permissions={permissions}
        onAccessError={onAccessError}
        onViewAll={() => onTabChange('documents')}
      />
      {(['maintenance', 'breakdowns'] as const).map((module) => (
        <VehicleRecordSummary
          key={module}
          module={module}
          vehicleId={id}
          archived={!!vehicle.archivedAt}
          permissions={permissions}
          authenticated={authenticated}
          role={role}
          onAccessError={onAccessError}
          onViewAll={() => onTabChange(module)}
          onCreate={() => onOpenRecord(module, { create: true, vehicleId: id }, id)}
        />
      ))}
      {can('history') && can('read') ? (
        <VehicleHistory key={vehicle.version} id={id} onAccessError={onAccessError} />
      ) : (
        <p className="help">
          Vehicle change history requires vehicles.history and vehicles.read permissions.
        </p>
      )}
    </div>
  );
}
