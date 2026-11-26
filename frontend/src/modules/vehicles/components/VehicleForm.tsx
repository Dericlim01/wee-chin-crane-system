import { useState, type FormEvent, type ReactNode } from 'react';
import { api, ApiError, type FieldError } from '../../../shared/api/client';
import { useErrors } from '../hooks/useErrors';
import { AccessError, Vehicle } from '../vehicles.types';
import { registrationLabel, statuses } from '../vehicles.utils';
import { useVehicleTypes } from '../../vehicle-types';
import { ErrorNotice } from './ErrorNotice';
import { VehicleIcon, type VehicleIconName } from './VehicleIcon';
import '../vehicle-form.css';
import { fieldCasing } from '../../../shared/forms/field-casing';

function VehicleControl({
  icon,
  children,
  multiline = false,
}: {
  icon: VehicleIconName;
  children: ReactNode;
  multiline?: boolean;
}) {
  return (
    <span className={`vehicle-control${multiline ? ' vehicle-control-multiline' : ''}`}>
      <VehicleIcon name={icon} />
      {children}
    </span>
  );
}
function RequiredLabel({ children }: { children: ReactNode }) {
  return (
    <span className="vehicle-field-label">
      <span className="vehicle-required-mark" aria-hidden="true">
        *
      </span>
      {children}
    </span>
  );
}

export function VehicleForm({
  vehicle,
  canWrite,
  onSaved,
  onCancel,
  onAccessError,
}: {
  vehicle?: Vehicle;
  canWrite: boolean;
  onSaved: (vehicle: Vehicle) => void;
  onCancel: () => void;
  onAccessError: AccessError;
}) {
  const [draft, setDraft] = useState({
    registrationNumber: fieldCasing('registrationNumber', vehicle?.registrationNumber ?? ''),
    type: vehicle?.type ?? '',
    variant: vehicle?.variant ?? '',
    brand: fieldCasing('brand', vehicle?.brand ?? ''),
    model: vehicle?.model ?? '',
    capacityTonnes: vehicle?.capacityTonnes?.toString() ?? '',
    workingHeightMetres: vehicle?.workingHeightMetres?.toString() ?? '',
    operationalStatus: vehicle?.operationalStatus ?? 'available',
    notes: vehicle?.notes ?? '',
  });
  const [fields, setFields] = useState<FieldError[]>([]);
  const [busy, setBusy] = useState(false);
  const [conflict, setConflict] = useState(false);
  const { error, setError, fail } = useErrors(onAccessError);

  const catalog = useVehicleTypes(onAccessError);
  const selectedType = catalog.items.find((type) => type.code === draft.type);
  const hasCapacity = selectedType?.hasLiftingCapacity ?? false;
  const isHeight = selectedType?.capacityUnit === 'metres';
  const measurementField = isHeight ? 'workingHeightMetres' : 'capacityTonnes';
  const measurementLabel = isHeight ? 'Working height in metres' : 'Lifting capacity in tonnes';

  function change(key: keyof typeof draft, value: string) {
    const nextType = key === 'type' ? catalog.items.find((type) => type.code === value) : undefined;
    setDraft((current) => ({
      ...current,
      [key]: fieldCasing(key, value),
      ...(key === 'type'
        ? {
            variant: '',
            ...(!nextType?.hasLiftingCapacity || nextType.capacityUnit === 'metres'
              ? { capacityTonnes: '' }
              : {}),
            ...(!nextType?.hasLiftingCapacity || nextType.capacityUnit !== 'metres'
              ? { workingHeightMetres: '' }
              : {}),
          }
        : {}),
    }));
  }

  function inputError(key: string) {
    const messages = fields.filter((f) => f.field === key);
    return messages.length ? (
      <span id={`error-${key}`} className="field-error">
        {messages.map((f) => f.message).join(' ')}
      </span>
    ) : null;
  }

  const invalid = (key: string) => fields.some((f) => f.field === key);
  async function save(e: FormEvent) {
    e.preventDefault();
    if (!draft.registrationNumber.trim()) {
      setFields([{ field: 'registrationNumber', message: 'Registration number is required.' }]);
      setError('Registration number is required.');
      return;
    }
    setBusy(true);
    setError('');
    setFields([]);
    setConflict(false);
    try {
      const body = {
        ...draft,
        registrationNumber: fieldCasing('registrationNumber', draft.registrationNumber.trim()),
        brand: fieldCasing('brand', draft.brand.trim()),
        variant: draft.variant || null,
        capacityTonnes: draft.capacityTonnes.trim() === '' ? null : Number(draft.capacityTonnes),
        workingHeightMetres:
          draft.workingHeightMetres.trim() === '' ? null : Number(draft.workingHeightMetres),
        ...(vehicle ? { assetCode: vehicle.assetCode, version: vehicle.version } : {}),
      };
      const saved = await api<Vehicle>(
        vehicle ? `/vehicles/${vehicle.id}` : '/vehicles',
        vehicle ? 'PUT' : 'POST',
        body,
      );
      onSaved(saved);
    } catch (e) {
      fail(e);
      if (e instanceof ApiError) {
        setFields(e.fields);
        setConflict(e.status === 409 && e.fields.length === 0);
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="panel vehicle-editor">
      <div className="vehicle-editor-header">
        <span className="vehicle-editor-mark">
          <VehicleIcon name="vehicle" />
        </span>
        <div>
          <h2>{vehicle ? `Edit ${registrationLabel(vehicle)}` : 'Add company vehicle'}</h2>
          <p className="muted">
            Fields marked * are required. Capacity or working height is optional.
          </p>
        </div>
      </div>
      <div className="vehicle-editor-body">
        <ErrorNotice error={catalog.error || error} />
        {catalog.error && (
          <button type="button" onClick={catalog.reload}>
            Retry vehicle types
          </button>
        )}
        {!canWrite && (
          <div role="alert" className="notice">
            Your role no longer permits this action. Your entered values are preserved, but saving
            is disabled.
          </div>
        )}
        {conflict && (
          <p className="notice">
            Your entered values are preserved. Reloading the current record discards unsaved
            changes.{' '}
            <button type="button" disabled={busy} onClick={onCancel}>
              Reload current record
            </button>
          </p>
        )}
        <form onSubmit={(e) => void save(e)}>
          <div className="form-grid vehicle-form-grid">
            <label>
              <RequiredLabel>Registration number</RequiredLabel>
              <VehicleControl icon="registration">
                <input
                  required
                  maxLength={32}
                  value={draft.registrationNumber}
                  onChange={(e) => change('registrationNumber', e.target.value)}
                  onInvalid={() =>
                    setFields((current) => [
                      ...current.filter((field) => field.field !== 'registrationNumber'),
                      { field: 'registrationNumber', message: 'Registration number is required.' },
                    ])
                  }
                  aria-invalid={invalid('registrationNumber')}
                  aria-describedby={
                    invalid('registrationNumber') ? 'error-registrationNumber' : undefined
                  }
                />
              </VehicleControl>
              {inputError('registrationNumber')}
            </label>
            <label>
              <RequiredLabel>Vehicle type</RequiredLabel>
              <VehicleControl icon="vehicle">
                <select
                  required
                  value={draft.type}
                  disabled={catalog.loading || !!catalog.error}
                  aria-invalid={invalid('type')}
                  aria-describedby={invalid('type') ? 'error-type' : undefined}
                  onChange={(e) => change('type', e.target.value)}
                >
                  <option value="">Choose a vehicle type</option>
                  {catalog.items
                    .filter((type) => type.active || type.code === vehicle?.type)
                    .map((type) => (
                      <option key={type.code} value={type.code}>
                        {type.name}
                        {type.active ? '' : ' (inactive)'}
                      </option>
                    ))}
                </select>
              </VehicleControl>
              {inputError('type')}
            </label>
            <label>
              <span className="vehicle-field-label">Operational status</span>
              <VehicleControl
                icon={
                  draft.operationalStatus === 'available'
                    ? 'check'
                    : draft.operationalStatus === 'working'
                      ? 'vehicle'
                      : 'operation'
                }
              >
                <select
                  value={draft.operationalStatus}
                  onChange={(e) => change('operationalStatus', e.target.value)}
                  aria-invalid={invalid('operationalStatus')}
                  aria-describedby={
                    invalid('operationalStatus') ? 'error-operationalStatus' : undefined
                  }
                >
                  {Object.entries(statuses).map(([key, label]) => (
                    <option key={key} value={key}>
                      {label}
                    </option>
                  ))}
                </select>
              </VehicleControl>
              {inputError('operationalStatus')}
            </label>
            <label>
              <RequiredLabel>Brand</RequiredLabel>
              <VehicleControl icon="brand">
                <input
                  required
                  maxLength={100}
                  value={draft.brand}
                  onChange={(e) => change('brand', e.target.value)}
                  onInvalid={() =>
                    setFields((current) => [
                      ...current.filter((field) => field.field !== 'brand'),
                      { field: 'brand', message: 'Brand is required.' },
                    ])
                  }
                  aria-invalid={invalid('brand')}
                  aria-describedby={invalid('brand') ? 'error-brand' : undefined}
                />
              </VehicleControl>
              {inputError('brand')}
            </label>
            <label>
              <RequiredLabel>Model</RequiredLabel>
              <VehicleControl icon="vehicle">
                <input
                  required
                  maxLength={100}
                  value={draft.model}
                  onChange={(e) => change('model', e.target.value)}
                  aria-invalid={invalid('model')}
                  aria-describedby={invalid('model') ? 'error-model' : undefined}
                />
              </VehicleControl>
              {inputError('model')}
            </label>
            {hasCapacity && (
              <label>
                <span className="vehicle-field-label">{measurementLabel}</span>
                <VehicleControl icon="capacity">
                  <input
                    inputMode="decimal"
                    type="number"
                    step="any"
                    min="0"
                    max="1000000"
                    value={draft[measurementField]}
                    onChange={(e) => change(measurementField, e.target.value)}
                    onInvalid={() =>
                      setFields((current) => [
                        ...current.filter((field) => field.field !== measurementField),
                        {
                          field: measurementField,
                          message: `${isHeight ? 'Working height' : 'Capacity'} must be a positive number.`,
                        },
                      ])
                    }
                    aria-invalid={invalid(measurementField)}
                    aria-describedby={
                      invalid(measurementField)
                        ? `error-${measurementField} capacity-help`
                        : 'capacity-help'
                    }
                  />
                </VehicleControl>
                {inputError(measurementField)}
                <small id="capacity-help">
                  Leave blank if unknown. Enter a positive number only when recorded.
                </small>
              </label>
            )}
            {!!selectedType?.variantOptions?.length && (
              <label>
                <span className="vehicle-field-label">
                  {selectedType.variantLabel || 'Subtype'} (optional)
                </span>
                <VehicleControl icon="subtype">
                  <select
                    value={draft.variant}
                    onChange={(event) => change('variant', event.target.value)}
                    aria-invalid={invalid('variant')}
                    aria-describedby={invalid('variant') ? 'error-variant' : undefined}
                  >
                    <option value="">Not recorded</option>
                    {selectedType.variantOptions.map((option) => (
                      <option key={option} value={option}>
                        {option}
                      </option>
                    ))}
                  </select>
                </VehicleControl>
                {inputError('variant')}
              </label>
            )}
          </div>
          <label>
            <span className="vehicle-field-label">Notes</span>
            <VehicleControl icon="notes" multiline>
              <textarea
                maxLength={4000}
                rows={4}
                value={draft.notes}
                onChange={(e) => change('notes', e.target.value)}
                aria-invalid={invalid('notes')}
                aria-describedby={invalid('notes') ? 'error-notes' : undefined}
              />
            </VehicleControl>
            {inputError('notes')}
          </label>
          <p className="help vehicle-editor-notice">
            <VehicleIcon name="info" />
            <span>Operational status does not establish legal or document compliance.</span>
          </p>
          <div className="actions vehicle-editor-actions">
            <button
              className="primary"
              disabled={
                busy ||
                !canWrite ||
                catalog.loading ||
                !!catalog.error ||
                !selectedType ||
                (!selectedType.active && selectedType.code !== vehicle?.type)
              }
            >
              <VehicleIcon name={vehicle ? 'check' : 'plus'} />
              {busy ? 'Saving…' : vehicle ? 'Save changes' : 'Create vehicle'}
            </button>
            <button type="button" disabled={busy} onClick={onCancel}>
              Cancel
            </button>
          </div>
        </form>
      </div>
    </section>
  );
}
