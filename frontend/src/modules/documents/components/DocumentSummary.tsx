import { useEffect, useRef, useState } from 'react';
import { api, ApiError } from '../../../shared/api/client';
import type { AccessError, DocumentSummaryData } from '../documents.types';
import { DocumentIcon } from './DocumentIcon';

const cards = [
  { key: 'total', label: 'Total Documents', icon: 'document' },
  { key: 'valid', label: 'Valid', icon: 'check' },
  { key: 'missing', label: 'Missing', icon: 'alert' },
  { key: 'expiringSoon', label: 'Expiring Soon', icon: 'calendar' },
] as const;

export function DocumentSummary({
  archived,
  onAccessError,
}: {
  archived: string;
  onAccessError: AccessError;
}) {
  const [data, setData] = useState<DocumentSummaryData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [revision, setRevision] = useState(0);
  const access = useRef(onAccessError);
  access.current = onAccessError;
  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError('');
    api<DocumentSummaryData>(`/documents/summary?archived=${encodeURIComponent(archived)}`)
      .then((result) => {
        if (!cancelled) setData(result);
      })
      .catch((failure) => {
        if (cancelled) return;
        setError((failure as Error).message);
        if (failure instanceof ApiError && [401, 403].includes(failure.status))
          access.current(failure);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [archived, revision]);
  return (
    <section className="document-summary" aria-label="Document summary" aria-busy={loading}>
      <div className="document-summary-grid">
        {cards.map((card) => (
          <article className={`document-stat document-stat-${card.key}`} key={card.key}>
            <span className="document-stat-icon">
              <DocumentIcon name={card.icon} />
            </span>
            <div>
              <p>{card.label}</p>
              <strong
                aria-label={`${card.label}: ${loading || error || !data ? 'unavailable' : data[card.key]}`}
              >
                {loading || error || !data ? '—' : data[card.key]}
              </strong>
            </div>
          </article>
        ))}
      </div>
      {error ? (
        <p className="document-summary-note" role="alert">
          Document totals unavailable.{' '}
          <button type="button" onClick={() => setRevision((value) => value + 1)}>
            Retry totals
          </button>
        </p>
      ) : (
        <p className="document-summary-note">
          {archived === 'all'
            ? 'All vehicles'
            : archived === 'archived'
              ? 'Archived vehicles'
              : 'Active vehicles'}{' '}
          · Totals include missing and unconfigured entries. Expiring soon: today through 14 days.
        </p>
      )}
    </section>
  );
}
