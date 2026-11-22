import { useState } from 'react';
import { useVehicleDocuments } from './hooks/useVehicleDocuments';
import { Applicability } from './components/Applicability';
import { DocumentForm } from './components/DocumentForm';
import { Indicator } from './components/Indicator';
import { Notice } from './components/Notice';
import { RenewalHistory } from './components/RenewalHistory';
import { AccessError, Document } from './documents.types';
import { calendarLabel, caution } from './documents.utils';
import { DocumentIcon } from './components/DocumentIcon';

export function DocumentSection({
  vehicleId,
  archived,
  permissions,
  onAccessError,
  typeCode,
  action,
  onActionChange,
}: {
  vehicleId: string;
  archived: boolean;
  permissions: string[];
  onAccessError: AccessError;
  typeCode?: string;
  action?: 'add' | 'correct' | 'renew';
  onActionChange?: (action: 'add' | 'correct' | 'renew' | null, replace?: boolean) => void;
}) {
  const {
    data,
    loading,
    error,
    revision: attempt,
    reload: reloadSnapshot,
  } = useVehicleDocuments(vehicleId, permissions, onAccessError);
  const [history, setHistory] = useState('');
  const [localForm, setForm] = useState<{
    document: Document;
    action: 'add' | 'correct' | 'renew';
  } | null>(null);
  const selected = data?.items.find((document) => document.code === typeCode);
  const form =
    action && selected && !loading && !error ? { document: selected, action } : localForm;
  function openForm(document: Document, action: 'add' | 'correct' | 'renew') {
    if (onActionChange) onActionChange(action);
    else setForm({ document, action });
  }
  const can = (action: string) =>
    permissions.includes('app.access') &&
    permissions.includes('vehicles.read') &&
    permissions.includes('documents.read') &&
    permissions.includes(`documents.${action}`);

  function reload() {
    setForm(null);
    if (onActionChange && action) onActionChange(null, true);
    reloadSnapshot();
  }

  if (!can('read'))
    return (
      <section className="panel">
        <h2>{typeCode ? 'Document details' : 'Vehicle documents'}</h2>
        <p role="alert">Document viewing requires vehicle access and documents.read permission.</p>
      </section>
    );

  if (
    form &&
    (form.document.applicability !== 'required' ||
      (form.action === 'add' ? !!form.document.current : !form.document.current))
  )
    return (
      <section className="panel" role="alert">
        {form.document.applicability !== 'required'
          ? 'Mark this document as required before changing its term.'
          : form.action === 'add'
            ? 'This document already has a current term. Use Edit details or Renew instead.'
            : 'There is no current term. Add the document first.'}
        <button onClick={() => (onActionChange ? onActionChange(null, true) : setForm(null))}>
          Back to document details
        </button>
      </section>
    );
  if (form)
    return (
      <DocumentForm
        key={`${form.document.code}-${form.action}`}
        vehicleId={vehicleId}
        document={form.document}
        action={form.action}
        canWrite={
          !archived &&
          can(form.action === 'add' ? 'create' : form.action === 'correct' ? 'edit' : 'renew')
        }
        onAccessError={onAccessError}
        onCancel={() => (onActionChange ? onActionChange(null, true) : setForm(null))}
        onSaved={reload}
        onReload={reload}
      />
    );

  return (
    <section className="panel document-section">
      <div className="actions document-section-heading">
        <h2>{typeCode ? 'Document details' : 'Vehicle documents'}</h2>
        <button onClick={reload}>
          <DocumentIcon name="refresh" />
          Refresh documents
        </button>
      </div>
      <p className="help">
        {caution}
        {data && ` Business date: ${calendarLabel(data.today)} · Asia/Kuala_Lumpur.`}
      </p>
      {archived && (
        <p className="notice">
          This vehicle is archived. Restore it before changing documents or applicability.
        </p>
      )}
      <Notice error={error} />
      {error && <button onClick={reload}>Retry documents</button>}
      {loading ? (
        <p role="status">Loading documents…</p>
      ) : (
        data &&
        !error && (
          <div className="document-cards">
            {(typeCode ? data.items.filter((document) => document.code === typeCode) : data.items)
              .length === 0 ? (
              <p role="alert">
                {typeCode
                  ? 'Document type not found for this vehicle.'
                  : 'No document types configured.'}
              </p>
            ) : (
              data.items
                .filter((document) => !typeCode || document.code === typeCode)
                .map((d) => (
                  <article key={d.code} className="document-card" data-status={d.status}>
                    <div className="actions document-card-heading">
                      <h3>
                        <DocumentIcon name="document" />
                        {d.name}
                      </h3>
                      <Indicator status={d.status} showIcon />
                    </div>
                    <dl className="document-facts">
                      <div>
                        <dt>Document number</dt>
                        <dd>{d.current?.documentNumber ?? 'Not recorded'}</dd>
                      </div>
                      <div>
                        <dt>Issue date</dt>
                        <dd>{calendarLabel(d.current?.issueDate ?? null)}</dd>
                      </div>
                      <div>
                        <dt>Expiry date</dt>
                        <dd>{calendarLabel(d.current?.expiryDate ?? null)}</dd>
                      </div>
                    </dl>
                    {d.current?.notes && <p className="vehicle-notes">{d.current.notes}</p>}
                    <div className="actions document-actions">
                      {!archived && d.applicability === 'required' && (
                        <>
                          {!d.current && can('create') && (
                            <button className="primary" onClick={() => openForm(d, 'add')}>
                              <DocumentIcon name="plus" />
                              Add {d.name}
                            </button>
                          )}
                          {d.current && can('edit') && (
                            <button
                              onClick={() => openForm(d, 'correct')}
                              title={`Fix a mistake in the current ${d.name}. To record a new ${d.name}, use Renew.`}
                            >
                              <DocumentIcon name="edit" />
                              Edit {d.name} details
                            </button>
                          )}
                          {d.current && can('renew') && (
                            <button className="primary" onClick={() => openForm(d, 'renew')}>
                              <DocumentIcon name="refresh" />
                              Renew {d.name}
                            </button>
                          )}
                        </>
                      )}
                      {can('history') && (
                        <button onClick={() => setHistory(history === d.code ? '' : d.code)}>
                          <DocumentIcon name="history" />
                          {history === d.code ? 'Hide' : 'View'} {d.name} renewal history
                        </button>
                      )}
                    </div>
                    {!archived && can('applicability') && (
                      <Applicability
                        key={d.settingsVersion}
                        vehicleId={vehicleId}
                        document={d}
                        onSaved={reload}
                        onAccessError={onAccessError}
                      />
                    )}{' '}
                    {history === d.code && can('history') && (
                      <RenewalHistory
                        key={`${d.code}-${attempt}`}
                        vehicleId={vehicleId}
                        typeCode={d.code}
                        onAccessError={onAccessError}
                      />
                    )}
                  </article>
                ))
            )}
          </div>
        )
      )}
    </section>
  );
}
