import { useState, type FormEvent } from 'react';
import { api, ApiError } from '../../shared/api/client';
import type { VehicleType } from './vehicle-types.types';
const blank = {
  name: '',
  hasLiftingCapacity: false,
  capacityUnit: 'tonnes' as 'tonnes' | 'metres',
  variantLabel: 'Subtype',
  variantOptionsText: '',
  active: true,
};

function valuesFor(type: VehicleType | null) {
  return type
    ? {
        name: type.name,
        hasLiftingCapacity: type.hasLiftingCapacity,
        capacityUnit: type.capacityUnit ?? 'tonnes',
        variantLabel: type.variantLabel ?? 'Subtype',
        variantOptionsText: (type.variantOptions ?? []).join('\n'),
        active: type.active,
      }
    : blank;
}
export function VehicleTypeForm({
  record: editing,
  loading,
  loadError,
  onReload,
  onBack,
  onSaved,
  onAccessError,
}: {
  record: VehicleType | null;
  loading: boolean;
  loadError: string;
  onReload: () => void;
  onBack: () => void;
  onSaved: (type: VehicleType) => void;
  onAccessError: (error: ApiError) => void;
}) {
  const [values, setValues] = useState(() => valuesFor(editing));
  const [busy, setBusy] = useState(false),
    [error, setError] = useState(''),
    [nameError, setNameError] = useState(''),
    [variantError, setVariantError] = useState(''),
    [conflict, setConflict] = useState(false);
  async function save(event: FormEvent) {
    event.preventDefault();
    if (!values.name.trim()) {
      setNameError('Vehicle type name is required.');
      return;
    }
    setBusy(true);
    setError('');
    setNameError('');
    setVariantError('');
    setConflict(false);
    try {
      const { variantOptionsText, ...configuration } = values;
      const saved = await api<VehicleType>(
        editing ? `/vehicle-types/${editing.code}` : '/vehicle-types',
        editing ? 'PUT' : 'POST',
        {
          ...configuration,
          variantOptions: variantOptionsText
            .split('\n')
            .map((option) => option.trim())
            .filter(Boolean),
          ...(editing ? { version: editing.version } : {}),
        },
      );
      onSaved(saved);
    } catch (error) {
      setError((error as Error).message + ' Your entered values are preserved.');
      if (error instanceof ApiError) {
        setConflict(error.status === 409 && error.message.includes('changed'));
        const field = error.fields.find((field) => field.field === 'name');
        if (field) setNameError(field.message);
        setVariantError(
          error.fields
            .filter((field) => field.field.startsWith('variant'))
            .map((field) => field.message)
            .join(' '),
        );
        if ([401, 403].includes(error.status)) onAccessError(error);
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="panel vehicle-types-panel">
      <button type="button" className="back-button" disabled={busy} onClick={onBack}>
        ← Back to vehicle types
      </button>
      <h2>{editing ? 'Edit vehicle type' : 'Add vehicle type'}</h2>
      <p className="muted">Configure the type name, measurement and optional subtype choices.</p>
      {loadError && (
        <div className="notice error" role="alert">
          {loadError}{' '}
          <button type="button" disabled={loading} onClick={onReload}>
            Retry types
          </button>
        </div>
      )}
      {error && (
        <div className="notice error" role="alert">
          {error}
          {conflict && (
            <button
              type="button"
              disabled={busy || loading}
              onClick={() => {
                setValues(valuesFor(editing));
                setError('');
                setNameError('');
                setVariantError('');
                onReload();
              }}
            >
              Reload type (discards edits)
            </button>
          )}
        </div>
      )}
      <form className="vehicle-type-form" onSubmit={(event) => void save(event)}>
        <div className="form-grid vehicle-type-row">
          <label>
            Type name (required)
            <input
              required
              maxLength={80}
              value={values.name}
              disabled={busy}
              aria-invalid={!!nameError}
              aria-describedby={nameError ? 'vehicle-type-name-error' : undefined}
              onInvalid={() => setNameError('Vehicle type name is required.')}
              onChange={(event) => {
                setValues((current) => ({ ...current, name: event.target.value }));
                setNameError('');
              }}
            />
            {nameError && (
              <span className="field-error" id="vehicle-type-name-error">
                {nameError}
              </span>
            )}
          </label>
          <label>
            Measurement
            <select
              value={values.hasLiftingCapacity ? values.capacityUnit : 'none'}
              disabled={busy}
              onChange={(event) =>
                setValues((current) => ({
                  ...current,
                  hasLiftingCapacity: event.target.value !== 'none',
                  capacityUnit:
                    event.target.value === 'none'
                      ? current.capacityUnit
                      : (event.target.value as 'tonnes' | 'metres'),
                }))
              }
            >
              <option value="none">None</option>
              <option value="tonnes">Lifting capacity (tonnes)</option>
              <option value="metres">Working height (metres)</option>
            </select>
          </label>
        </div>
        <p className="help">
          Choose tonnes for lifting capacity or metres for working height. Units cannot be changed
          while vehicles of this type have recorded measurements.
        </p>
        <h3>Subtypes (optional)</h3>
        <p className="help">
          Add choices specific to this vehicle type, such as Straight and Bend. Leave the options
          empty if no subtype is needed.
        </p>
        <div className="form-grid vehicle-type-row">
          <label>
            Subtype field label
            <input
              maxLength={60}
              required
              value={values.variantLabel}
              disabled={busy}
              aria-invalid={!!variantError}
              aria-describedby={variantError ? 'vehicle-type-variant-error' : undefined}
              onInvalid={() => setVariantError('Subtype field label is required.')}
              onChange={(event) => {
                setValues((current) => ({ ...current, variantLabel: event.target.value }));
                setVariantError('');
              }}
            />
          </label>
          <label>
            Subtype options (one per line)
            <textarea
              rows={4}
              maxLength={2430}
              value={values.variantOptionsText}
              disabled={busy}
              placeholder={'Straight\nBend'}
              aria-invalid={!!variantError}
              aria-describedby={
                variantError ? 'vehicle-type-variant-error' : 'vehicle-type-variant-help'
              }
              onChange={(event) => {
                setValues((current) => ({ ...current, variantOptionsText: event.target.value }));
                setVariantError('');
              }}
            />
          </label>
        </div>
        {variantError && (
          <span className="field-error" id="vehicle-type-variant-error">
            {variantError}
          </span>
        )}
        <p className="help" id="vehicle-type-variant-help">
          Up to 30 unique options, 80 characters each. Options used by vehicles must be kept.
        </p>
        <label className="check">
          <input
            type="checkbox"
            checked={values.active}
            disabled={busy}
            onChange={(event) =>
              setValues((current) => ({ ...current, active: event.target.checked }))
            }
          />
          Active type
        </label>
        <div className="actions">
          <button className="primary" disabled={busy || loading || !!loadError}>
            {busy ? 'Saving…' : editing ? 'Save changes' : 'Add type'}
          </button>
          <button type="button" disabled={busy} onClick={onBack}>
            Discard
          </button>
        </div>
      </form>
    </section>
  );
}
