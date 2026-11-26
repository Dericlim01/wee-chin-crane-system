import { useState, type FormEvent } from 'react';
import { api, ApiError, type FieldError } from '../../../shared/api/client';
import { AccessError, Document } from '../documents.types';
import { calendarLabel, caution } from '../documents.utils';
import { Notice } from './Notice';
import { DateField } from '../../../shared/forms/DateField';
import { DocumentIcon } from './DocumentIcon';
import '../document-form.css';
export function DocumentForm({
  vehicleId,
  document: d,
  action,
  canWrite,
  onAccessError,
  onCancel,
  onSaved,
  onReload,
}: {
  vehicleId: string;
  document: Document;
  action: 'add' | 'correct' | 'renew';
  canWrite: boolean;
  onAccessError: AccessError;
  onCancel: () => void;
  onSaved: () => void;
  onReload: () => void;
}) {
  const initial = action === 'correct' ? d.current : null;
  const [draft, setDraft] = useState({
    documentNumber: initial?.documentNumber ?? '',
    issueDate: initial?.issueDate ?? '',
    expiryDate: initial?.expiryDate ?? '',
    notes: initial?.notes ?? '',
  });
  const [error, setError] = useState('');
  const [fields, setFields] = useState<FieldError[]>([]);
  const [busy, setBusy] = useState(false);
  const [conflict, setConflict] = useState(false);
  const errors = (field: string) =>
    fields
      .filter((f) => f.field === field)
      .map((f) => f.message)
      .join(' ');
  const edit = (field: keyof typeof draft, value: string) =>
    setDraft((d) => ({ ...d, [field]: value }));
  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError('');
    setFields([]);
    setConflict(false);
    try {
      await api(
        `/vehicles/${vehicleId}/documents/${d.code}${action === 'add' ? '' : `/${action}`}`,
        'POST',
        {
          ...draft,
          documentNumber: draft.documentNumber.trim() || null,
          issueDate: draft.issueDate || null,
          settingsVersion: d.settingsVersion,
          ...(action === 'add' ? {} : { version: d.current!.version, termId: d.current!.id }),
        },
      );
      onSaved();
    } catch (e) {
      setError((e as Error).message);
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
    <section className="panel document-form-panel">
      <div className="document-form-heading">
        <span className="document-form-heading-icon">
          <DocumentIcon
            name={action === 'add' ? 'addDocument' : action === 'renew' ? 'refresh' : 'edit'}
          />
        </span>
        <div>
          <h2>
            {action === 'add'
              ? `Add ${d.name}`
              : action === 'correct'
                ? `Edit ${d.name} details`
                : `Renew ${d.name}`}
          </h2>
          <p className="muted">
            {action === 'renew'
              ? `Current expiry: ${calendarLabel(d.current!.expiryDate)}. The new expiry must be later. The preceding term is preserved.`
              : action === 'correct'
                ? `Fix any wrong details in the current ${d.name}. To record a new ${d.name} after it expires, use Renew instead.`
                : 'Expiry is required. Document number and issue date are optional.'}
          </p>
        </div>
      </div>
      <Notice error={error} />
      {!canWrite && (
        <p role="alert" className="notice">
          Saving is restricted. Your values are preserved.
        </p>
      )}
      {conflict && (
        <div className="notice">
          Your entered values are preserved. Reloading discards unsaved values and fetches the
          current record.{' '}
          <button type="button" onClick={onReload}>
            Reload current documents
          </button>
        </div>
      )}
      <form onSubmit={(e) => void submit(e)}>
        <div className="document-form-grid">
          <label htmlFor="document-documentNumber">
            Document number (optional)
            <span className="document-form-control">
              <DocumentIcon name="document" />
              <input
                id="document-documentNumber"
                type="text"
                maxLength={100}
                placeholder="Enter document number"
                value={draft.documentNumber}
                onChange={(e) => edit('documentNumber', e.target.value)}
                aria-invalid={!!errors('documentNumber')}
                aria-describedby={
                  errors('documentNumber') ? 'document-error-documentNumber' : undefined
                }
              />
            </span>
            {errors('documentNumber') && (
              <span className="field-error" id="document-error-documentNumber">
                {errors('documentNumber')}
              </span>
            )}
          </label>
          <DateField
            id="document-issueDate"
            label="Issue date (optional)"
            value={draft.issueDate}
            onChange={(value) => edit('issueDate', value)}
            error={errors('issueDate')}
          />
          <DateField
            id="document-expiryDate"
            label="Expiry date"
            required
            value={draft.expiryDate}
            onChange={(value) => edit('expiryDate', value)}
            error={errors('expiryDate')}
          />
          <label htmlFor="document-notes">
            Notes
            <span className="document-form-control document-notes-control">
              <DocumentIcon name="edit" />
              <textarea
                id="document-notes"
                rows={4}
                maxLength={4000}
                placeholder="Add notes (optional)"
                value={draft.notes}
                onChange={(e) => edit('notes', e.target.value)}
                aria-invalid={!!errors('notes')}
                aria-describedby={errors('notes') ? 'document-error-notes' : undefined}
              />
            </span>
            {errors('notes') && (
              <span className="field-error" id="document-error-notes">
                {errors('notes')}
              </span>
            )}
          </label>
        </div>
        <div className="document-form-info">
          <DocumentIcon name="info" />
          <p>Calendar dates are saved exactly as entered. {caution}</p>
        </div>
        <div className="actions document-form-actions">
          <button className="primary" disabled={busy || !canWrite}>
            <DocumentIcon name="save" />
            {busy ? 'Saving…' : action === 'renew' ? 'Save renewal' : 'Save document'}
          </button>
          <button type="button" disabled={busy} onClick={onCancel}>
            Cancel
          </button>
        </div>
      </form>
    </section>
  );
}
