import { useEffect, useRef, useState } from 'react';
import { api, ApiError } from '../../shared/api/client';
import type { Vehicle, VehicleContext } from '../vehicles/vehicles.types';
import type { AccessError } from './documents.types';
import { DocumentSection } from './DocumentSection';
import { DocumentIcon } from './components/DocumentIcon';
import './document-detail.css';
import { DocumentHeroArt } from './components/DocumentHeroArt';

export function DocumentDetail({
  vehicleId,
  typeCode,
  permissions,
  onAccessError,
  onBack,
  backLabel,
  onViewVehicle,
  action,
  onActionChange,
  onVehicleContext,
}: {
  vehicleId: string;
  typeCode: string;
  permissions: string[];
  onAccessError: AccessError;
  onBack: () => void;
  backLabel: string;
  onViewVehicle: () => void;
  action?: 'add' | 'correct' | 'renew';
  onActionChange: (action: 'add' | 'correct' | 'renew' | null, replace?: boolean) => void;
  onVehicleContext?: (context: VehicleContext | null) => void;
}) {
  const [vehicle, setVehicle] = useState<Vehicle | null>(null),
    [error, setError] = useState(''),
    [revision, setRevision] = useState(0);
  const access = useRef(onAccessError);
  access.current = onAccessError;
  const context = useRef(onVehicleContext);
  context.current = onVehicleContext;
  const allowed = ['app.access', 'vehicles.read', 'documents.read'].every((p) =>
    permissions.includes(p),
  );
  useEffect(() => {
    if (!allowed) return;
    let cancelled = false;
    setVehicle(null);
    setError('');
    context.current?.(null);
    api<Vehicle>(`/vehicles/${vehicleId}`)
      .then((result) => {
        if (!cancelled) {
          setVehicle(result);
          context.current?.({
            vehicleId,
            registrationNumber: result.registrationNumber || 'Registration not recorded',
          });
        }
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
  }, [vehicleId, revision, allowed]);
  return (
    <div className={`document-detail-page${action ? ' document-form-page' : ''}`}>
      <div className="document-detail-heading">
        {action && (
          <span className="document-page-heading-icon">
            <DocumentIcon name="document" />
          </span>
        )}
        <div>
          <span className="eyebrow">WEE CHIN / COMPANY OPERATIONS</span>
          <h1>Documents</h1>
          <p>Current documents, missing records, and expiry dates.</p>
        </div>
        {action && <DocumentHeroArt />}
      </div>
      <div className="document-detail-toolbar">
        <button onClick={onBack}>
          <DocumentIcon name="back" />
          {backLabel}
        </button>
        {vehicle && allowed && (
          <button onClick={onViewVehicle}>
            <DocumentIcon name="vehicle" />
            View vehicle
          </button>
        )}
      </div>
      {!allowed ? (
        <p className="panel" role="alert">
          Document viewing requires vehicle access and documents.read permission.
        </p>
      ) : error ? (
        <div className="panel notice error" role="alert">
          {error}{' '}
          <button onClick={() => setRevision((value) => value + 1)}>Retry vehicle details</button>
        </div>
      ) : !vehicle ? (
        <p className="panel" role="status">
          Loading document details…
        </p>
      ) : (
        <>
          <section className="panel document-vehicle-context">
            <span className="document-vehicle-icon">
              <DocumentIcon name={vehicle.type === 'crane' ? 'crane' : 'vehicle'} />
            </span>
            <div className="document-vehicle-identity">
              <span className="eyebrow">VEHICLE DOCUMENT</span>
              <h2>{vehicle.registrationNumber || 'Registration not recorded'}</h2>
              <p>
                {vehicle.brand} {vehicle.model}
              </p>
              {vehicle.archivedAt && <span className="pill inactive">Archived vehicle</span>}
            </div>
          </section>
          <DocumentSection
            key={`${vehicleId}-${typeCode}`}
            vehicleId={vehicleId}
            typeCode={typeCode}
            archived={!!vehicle.archivedAt}
            permissions={permissions}
            onAccessError={onAccessError}
            action={action}
            onActionChange={onActionChange}
          />
        </>
      )}
    </div>
  );
}
