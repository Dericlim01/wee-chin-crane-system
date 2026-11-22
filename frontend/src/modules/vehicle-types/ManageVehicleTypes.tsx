import { useState } from 'react';
import type { ApiError } from '../../shared/api/client';
import type { VehicleType, VehicleTypeScreen } from './vehicle-types.types';
import { VehicleTypeForm } from './VehicleTypeForm';
import { VehicleTypeList } from './VehicleTypeList';
import './vehicle-types.css';
type Props = {
  items: VehicleType[];
  loading: boolean;
  loadError: string;
  onReload: () => void;
  onBack: () => void;
  onChanged: () => void;
  onAccessError: (error: ApiError) => void;
  screen?: VehicleTypeScreen;
  onScreenChange?: (screen: VehicleTypeScreen) => void;
};
export function ManageVehicleTypes({
  items,
  loading,
  loadError,
  onReload,
  onBack,
  onChanged,
  onAccessError,
  screen,
  onScreenChange,
}: Props) {
  const [localScreen, setLocalScreen] = useState<VehicleTypeScreen>({ kind: 'list' });
  const [success, setSuccess] = useState('');
  const current = screen ?? localScreen;
  const navigate = onScreenChange ?? setLocalScreen;
  const toList = () => navigate({ kind: 'list' });
  if (current.kind === 'list')
    return (
      <VehicleTypeList
        items={items}
        loading={loading}
        loadError={loadError}
        success={success}
        onReload={onReload}
        onBack={onBack}
        onAdd={() => {
          setSuccess('');
          navigate({ kind: 'create' });
        }}
        onEdit={(type) => {
          setSuccess('');
          navigate({ kind: 'edit', code: type.code });
        }}
      />
    );
  const record = current.kind === 'edit' ? items.find((type) => type.code === current.code) : null;
  if (current.kind === 'edit' && !record)
    return (
      <section className="panel vehicle-types-panel">
        <button type="button" className="back-button" onClick={toList}>
          ← Back to vehicle types
        </button>
        <h2>Edit vehicle type</h2>
        {loading ? (
          <p role="status">Loading vehicle type…</p>
        ) : loadError ? (
          <div className="notice error" role="alert">
            {loadError}{' '}
            <button type="button" onClick={onReload}>
              Retry types
            </button>
          </div>
        ) : (
          <p role="alert">This vehicle type could not be found.</p>
        )}
      </section>
    );
  return (
    <VehicleTypeForm
      key={record ? record.code + ':' + record.version : 'new'}
      record={record ?? null}
      loading={loading}
      loadError={loadError}
      onReload={onReload}
      onBack={toList}
      onAccessError={onAccessError}
      onSaved={(saved) => {
        setSuccess(
          'Vehicle type “' +
            saved.name +
            '” ' +
            (current.kind === 'edit' ? 'updated' : 'added') +
            '.',
        );
        onChanged();
        toList();
      }}
    />
  );
}
