import { useEffect, useRef, useState } from 'react';
import { api, ApiError } from '../../../shared/api/client';
import type { AccessError, VehicleFleetSummary } from '../vehicles.types';
import { VehicleIcon, type VehicleIconName } from './VehicleIcon';

const cards: { key: keyof VehicleFleetSummary; label: string; icon: VehicleIconName }[] = [
  { key: 'total', label: 'Total vehicles', icon: 'vehicle' },
  { key: 'available', label: 'Available', icon: 'check' },
  { key: 'working', label: 'In operation', icon: 'operation' },
  { key: 'archived', label: 'Archived', icon: 'archive' },
];

export function VehicleSummary({ onAccessError }: { onAccessError: AccessError }) {
  const [data, setData] = useState<VehicleFleetSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [revision, setRevision] = useState(0);
  const access = useRef(onAccessError);
  access.current = onAccessError;
  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError('');
    api<VehicleFleetSummary>('/vehicles/summary')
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
  }, [revision]);
  return (
    <section className="vehicle-summary-section" aria-label="Fleet summary" aria-busy={loading}>
      <div className="vehicle-summary-grid">
        {cards.map((card) => (
          <article className={`vehicle-stat vehicle-stat-${card.key}`} key={card.key}>
            <span className="vehicle-stat-icon">
              <VehicleIcon name={card.icon} />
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
        <p className="vehicle-summary-note" role="alert">
          Fleet totals unavailable.{' '}
          <button type="button" onClick={() => setRevision((value) => value + 1)}>
            Retry totals
          </button>
        </p>
      ) : (
        <p className="vehicle-summary-note">
          Fleet totals include archived vehicles; Available and In operation count active records.
        </p>
      )}
    </section>
  );
}
