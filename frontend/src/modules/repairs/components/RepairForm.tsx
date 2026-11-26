import { useState, type FormEvent } from 'react';
import { api, ApiError } from '../../../shared/api/client';
import { Case, Props } from '../repairs.types';
import { localTime } from '../repairs.utils';
import { DateField } from '../../../shared/forms/DateField';
export function RepairForm({
  mode,
  record,
  vehicleId,
  vehicleVersion,
  now,
  onSaved,
  onCancel,
  onAccessError,
}: {
  mode: string;
  record: Case | null;
  vehicleId: string;
  vehicleVersion?: number;
  now: string;
  onSaved: (r: Case) => void;
  onCancel: () => void;
  onAccessError: Props['onAccessError'];
}) {
  const [draft, setDraft] = useState({
    problemSummary: record?.problemSummary || '',
    reportedAt: localTime(record?.reportedAt || now),
    workshop: record?.workshop || '',
    expectedCompletion: record?.expectedCompletion || '',
    vehicleStatus: '',
    text: '',
  });
  const [error, setError] = useState('');
  const [conflict, setConflict] = useState(false);
  const [busy, setBusy] = useState(false);
  const detail = mode === 'create' || mode === 'edit';
  const titles: Record<string, string> = {
    create: 'Report office repair',
    edit: 'Edit repair case',
    start: 'Start repair work',
    complete: 'Complete repair',
    cancel: 'Cancel repair case',
    notes: 'Add progress note',
  };
  const change = (k: string, v: string) => setDraft((d) => ({ ...d, [k]: v }));
  async function save(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError('');
    setConflict(false);
    try {
      const body = detail
        ? {
            problemSummary: draft.problemSummary,
            reportedAt: new Date(draft.reportedAt + '+08:00').toISOString(),
            workshop: draft.workshop || null,
            expectedCompletion: draft.expectedCompletion || null,
            ...(mode === 'create'
              ? { vehicleStatus: draft.vehicleStatus, vehicleVersion }
              : { version: record!.version }),
          }
        : {
            version: record!.version,
            ...(mode === 'complete'
              ? { resolutionSummary: draft.text }
              : mode === 'cancel'
                ? { reason: draft.text }
                : mode === 'notes'
                  ? { note: draft.text }
                  : {}),
          };
      onSaved(
        await api<Case>(
          mode === 'create'
            ? `/vehicles/${vehicleId}/repairs`
            : mode === 'edit'
              ? `/repairs/${record!.id}`
              : `/repairs/${record!.id}/${mode}`,
          mode === 'edit' ? 'PUT' : 'POST',
          body,
        ),
      );
    } catch (e) {
      setError(
        e instanceof Error
          ? e.message +
              (e instanceof ApiError && e.fields.length
                ? ' ' + e.fields.map((f) => `${f.field}: ${f.message}`).join('; ')
                : '')
          : 'Unable to save repair.',
      );
      if (e instanceof ApiError) {
        setConflict(e.status === 409);
        if ([401, 403].includes(e.status)) onAccessError(e);
      }
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="panel">
      <h2>{titles[mode]}</h2>
      {error && (
        <p className="notice error" role="alert">
          {error}
        </p>
      )}
      {conflict && (
        <p className="notice">
          Entered values are preserved. Reload discards unsaved changes.{' '}
          <button disabled={busy} onClick={onCancel}>
            Reload current case / vehicle
          </button>
        </p>
      )}
      <form onSubmit={(e) => void save(e)}>
        {detail ? (
          <>
            <label>
              Problem summary (required)
              <textarea
                required
                maxLength={2000}
                value={draft.problemSummary}
                onChange={(e) => change('problemSummary', e.target.value)}
              />
            </label>
            <div className="form-grid">
              <DateField
                time
                required
                label="Reported at · Malaysia time"
                value={draft.reportedAt}
                onChange={(v) => change('reportedAt', v)}
              />
              <label>
                Workshop / service provider
                <input
                  maxLength={200}
                  value={draft.workshop}
                  onChange={(e) => change('workshop', e.target.value)}
                />
              </label>
              <DateField
                label="Expected completion date (estimate, optional)"
                value={draft.expectedCompletion}
                onChange={(v) => change('expectedCompletion', v)}
              />
              {mode === 'create' && (
                <label>
                  Explicit vehicle status choice
                  <select
                    required
                    value={draft.vehicleStatus}
                    onChange={(e) => change('vehicleStatus', e.target.value)}
                  >
                    <option value="">Choose after checking the vehicle</option>
                    <option value="under_repair">Under repair</option>
                    <option value="out_of_service">Out of service</option>
                  </select>
                </label>
              )}
            </div>
          </>
        ) : mode === 'start' ? (
          <p>
            Confirm that office repair work is starting. Vehicle operational status will remain
            unchanged.
          </p>
        ) : (
          <label>
            {mode === 'complete'
              ? 'Resolution summary (required)'
              : mode === 'cancel'
                ? 'Cancellation reason (required)'
                : 'Progress note (required)'}
            <textarea
              required
              maxLength={2000}
              value={draft.text}
              onChange={(e) => change('text', e.target.value)}
            />
          </label>
        )}
        {['complete', 'cancel'].includes(mode) && (
          <p className="notice">
            Closing this case preserves vehicle status. Check the vehicle and explicitly update
            status only after all active cases are resolved.
          </p>
        )}
        <div className="actions">
          <button className="primary" disabled={busy}>
            {busy ? 'Saving…' : 'Save repair action'}
          </button>
          <button type="button" disabled={busy} onClick={onCancel}>
            Back without saving
          </button>
        </div>
      </form>
    </section>
  );
}
