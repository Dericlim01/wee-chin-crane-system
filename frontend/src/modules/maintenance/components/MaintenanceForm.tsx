import { useState, type FormEvent } from 'react';
import { api, ApiError, type FieldError } from '../../../shared/api/client';
import { Props, RecordRow } from '../maintenance.types';
import { categories, fieldLabel } from '../maintenance.utils';
import { DateField } from '../../../shared/forms/DateField';
export function MaintenanceForm({
  record,
  vehicleId,
  today,
  canWrite,
  onAccessError,
  onSaved,
  onCancel,
}: {
  record?: RecordRow;
  vehicleId: string;
  today: string;
  canWrite: boolean;
  onAccessError: Props['onAccessError'];
  onSaved: (r: RecordRow) => void;
  onCancel: () => void;
}) {
  const [draft, setDraft] = useState({
    maintenanceDate: record?.maintenanceDate || today,
    category: record?.category || 'service',
    summary: record?.summary || '',
    workshop: record?.workshop || '',
    odometerKm: record?.odometerKm?.toString() || '',
    operatingHours: record?.operatingHours?.toString() || '',
    notes: record?.notes || '',
  });
  const [parts, setParts] = useState(
    (record?.parts || []).map((p) => ({
      ...p,
      brand: p.brand || '',
      partNumber: p.partNumber || '',
      quantity: String(p.quantity),
    })),
  );
  const [error, setError] = useState('');
  const [fields, setFields] = useState<FieldError[]>([]);
  const [busy, setBusy] = useState(false);
  const [conflict, setConflict] = useState(false);
  function change(k: string, v: string) {
    setDraft((d) => ({ ...d, [k]: v }));
  }
  async function save(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError('');
    setFields([]);
    setConflict(false);
    try {
      const body = {
        ...draft,
        workshop: draft.workshop || null,
        odometerKm: draft.odometerKm === '' ? null : Number(draft.odometerKm),
        operatingHours: draft.operatingHours === '' ? null : Number(draft.operatingHours),
        parts: parts.map((p) => ({
          ...p,
          quantity: Number(p.quantity),
          brand: p.brand || null,
          partNumber: p.partNumber || null,
        })),
        ...(record ? { version: record.version } : {}),
      };
      onSaved(
        await api<RecordRow>(
          record ? `/maintenance/${record.id}` : `/vehicles/${vehicleId}/maintenance`,
          record ? 'PUT' : 'POST',
          body,
        ),
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Unable to save.');
      if (e instanceof ApiError) {
        setFields(e.fields);
        setConflict(e.status === 409);
        if ([401, 403].includes(e.status)) onAccessError(e);
      }
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="panel">
      <h2>{record ? 'Edit maintenance record' : 'Add completed maintenance'}</h2>
      <p className="help">
        Calendar dates use Asia/Kuala_Lumpur. Optional readings need not increase across historical
        work.
      </p>
      {error && (
        <div className="notice error" role="alert">
          {error}
          {fields.length > 0 && (
            <ul>
              {fields.map((f, i) => (
                <li key={i}>
                  {fieldLabel(f.field)}: {f.message}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
      {conflict && (
        <div className="notice">
          Entered values are preserved. Reload discards unsaved changes.{' '}
          <button disabled={busy} onClick={onCancel}>
            Reload current record
          </button>
        </div>
      )}
      {!canWrite && <p role="alert">Saving is restricted; your entered values are preserved.</p>}
      <form onSubmit={(e) => void save(e)}>
        <div className="form-grid">
          <DateField
            required
            label="Maintenance date (completed work)"
            max={today || undefined}
            value={draft.maintenanceDate}
            onChange={(v) => change('maintenanceDate', v)}
          />
          <label>
            Category
            <select value={draft.category} onChange={(e) => change('category', e.target.value)}>
              {Object.entries(categories).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </select>
          </label>
          <label>
            Workshop / service provider (optional)
            <input
              maxLength={200}
              value={draft.workshop}
              onChange={(e) => change('workshop', e.target.value)}
            />
          </label>
          <label>
            Odometer reading (km, optional)
            <input
              type="number"
              min="0"
              step="any"
              value={draft.odometerKm}
              onChange={(e) => change('odometerKm', e.target.value)}
            />
          </label>
          <label>
            Operating-hour reading (optional)
            <input
              type="number"
              min="0"
              step="any"
              value={draft.operatingHours}
              onChange={(e) => change('operatingHours', e.target.value)}
            />
          </label>
        </div>
        <label>
          Required summary of work performed
          <textarea
            required
            maxLength={2000}
            value={draft.summary}
            onChange={(e) => change('summary', e.target.value)}
          />
        </label>
        <label>
          Maintenance notes
          <textarea
            maxLength={4000}
            value={draft.notes}
            onChange={(e) => change('notes', e.target.value)}
          />
        </label>
        <h3>Parts used</h3>
        {!parts.length && <p>No parts recorded. Inspections can be saved without parts.</p>}
        {parts.map((p, i) => (
          <fieldset className="maintenance-part" key={i}>
            <legend>Part line {i + 1}</legend>
            <div className="form-grid">
              {(['name', 'brand', 'partNumber', 'quantity', 'unit', 'notes'] as const).map((k) => (
                <label key={k}>
                  {
                    (
                      {
                        name: 'Part name (required)',
                        brand: 'Brand (optional)',
                        partNumber: 'Model / part number (optional)',
                        quantity: 'Quantity (positive)',
                        unit: 'Unit (piece, litre, etc.)',
                        notes: 'Part notes',
                      } as const
                    )[k]
                  }
                  <input
                    required={['name', 'quantity', 'unit'].includes(k)}
                    type={k === 'quantity' ? 'number' : 'text'}
                    min={k === 'quantity' ? '0' : undefined}
                    step={k === 'quantity' ? 'any' : undefined}
                    maxLength={k === 'notes' ? 1000 : k === 'brand' ? 100 : k === 'unit' ? 50 : 200}
                    value={p[k]}
                    onChange={(e) =>
                      setParts((items) =>
                        items.map((item, n) =>
                          n === i
                            ? {
                                ...item,
                                [k]: k === 'brand' ? e.target.value.toUpperCase() : e.target.value,
                              }
                            : item,
                        ),
                      )
                    }
                  />
                </label>
              ))}
            </div>
            <button
              type="button"
              onClick={() => setParts((items) => items.filter((_, n) => n !== i))}
            >
              Remove part line {i + 1}
            </button>
          </fieldset>
        ))}
        <button
          type="button"
          disabled={parts.length >= 30 || busy}
          onClick={() =>
            setParts((p) => [
              ...p,
              { name: '', brand: '', partNumber: '', quantity: '1', unit: 'piece', notes: '' },
            ])
          }
        >
          Add part line
        </button>
        <p className="help">Up to 30 lines; exact descriptions are retained on this record. </p>
        <div className="actions">
          <button className="primary" disabled={busy || !canWrite}>
            {busy ? 'Saving…' : 'Save maintenance'}
          </button>
          <button type="button" disabled={busy} onClick={onCancel}>
            Cancel
          </button>
        </div>
      </form>
    </section>
  );
}
