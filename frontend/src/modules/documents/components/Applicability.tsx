import { useState, type FormEvent } from 'react';
import { api, ApiError } from '../../../shared/api/client';
import { AccessError, Document } from '../documents.types';
import { Notice } from './Notice';
export function Applicability({
  vehicleId,
  document: d,
  onSaved,
  onAccessError,
}: {
  vehicleId: string;
  document: Document;
  onSaved: () => void;
  onAccessError: AccessError;
}) {
  const [value, setValue] = useState(d.applicability ?? '');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [conflict, setConflict] = useState(false);
  async function save(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      await api(`/vehicles/${vehicleId}/documents/${d.code}/applicability`, 'PUT', {
        applicability: value,
        version: d.settingsVersion,
      });
      onSaved();
    } catch (e) {
      setError((e as Error).message);
      if (e instanceof ApiError) {
        setConflict(e.status === 409);
        if ([401, 403].includes(e.status)) onAccessError(e);
      }
    } finally {
      setBusy(false);
    }
  }
  return (
    <form className="applicability-form" onSubmit={(e) => void save(e)}>
      <label htmlFor={`applicability-${d.code}`}>
        {d.name} applicability
        <select
          id={`applicability-${d.code}`}
          required
          value={value}
          onChange={(e) => setValue(e.target.value as typeof value)}
        >
          <option disabled value="">
            Choose applicability
          </option>
          <option value="required">Required</option>
          <option value="not_applicable">Not applicable</option>
        </select>
      </label>
      <button disabled={busy}>Save applicability</button>
      <p className="help">Changing this setting preserves all document terms.</p>
      <Notice error={error} />
      {conflict && (
        <button type="button" onClick={onSaved}>
          Reload current documents
        </button>
      )}
    </form>
  );
}
