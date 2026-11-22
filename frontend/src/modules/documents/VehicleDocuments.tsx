import type { AccessError } from './documents.types';
import { useVehicleDocuments } from './hooks/useVehicleDocuments';
import { Indicator } from './components/Indicator';
import { calendarLabel, caution } from './documents.utils';
import { DocumentIcon } from './components/DocumentIcon';

export function VehicleDocuments({
  vehicleId,
  permissions,
  onAccessError,
  onOpenDocument,
  onViewAll,
}: {
  vehicleId: string;
  permissions: string[];
  onAccessError: AccessError;
  onOpenDocument?: (vehicleId: string, typeCode: string) => void;
  onViewAll?: () => void;
}) {
  const { data, loading, error, allowed, reload } = useVehicleDocuments(
    vehicleId,
    permissions,
    onAccessError,
  );
  if (!allowed) return null;
  return (
    <section className="panel vehicle-document-summary" aria-label="Vehicle documents">
      <div className="actions">
        {onOpenDocument ? (
          <div className="vehicle-documents-heading">
            <span className="vehicle-documents-heading-icon">
              <DocumentIcon name="document" />
            </span>
            <div>
              <h2>Vehicle documents</h2>
              <p className="help">{caution}</p>
            </div>
          </div>
        ) : (
          <h2>Vehicle documents</h2>
        )}
        {onViewAll && <button onClick={onViewAll}>View all documents</button>}
      </div>
      {!onOpenDocument && <p className="help">{caution}</p>}
      {error ? (
        <div role="alert" className="notice error">
          {error} <button onClick={reload}>Retry documents</button>
        </div>
      ) : loading ? (
        <p role="status">Loading documents…</p>
      ) : !data?.items.length ? (
        <p>No document types configured.</p>
      ) : (
        <div className="vehicle-document-list">
          {data.items.map((document) => (
            <article key={document.code}>
              <div>
                <h3>{document.name}</h3>
                <p>
                  {document.current?.documentNumber ?? 'Number not recorded'} · Expiry:{' '}
                  {calendarLabel(document.current?.expiryDate ?? null)}
                </p>
              </div>
              <Indicator status={document.status} showIcon={!!onOpenDocument} warningIcon="alert" />
              {onOpenDocument && (
                <button
                  aria-label={`Open ${document.name} document`}
                  onClick={() => onOpenDocument(vehicleId, document.code)}
                >
                  Open document
                </button>
              )}
            </article>
          ))}
        </div>
      )}
    </section>
  );
}
