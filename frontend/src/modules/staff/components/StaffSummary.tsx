import { useEffect, useRef, useState } from 'react';
import { api, ApiError } from '../../../shared/api/client';
import { SummaryCards } from '../../../shared/ui/SummaryCards';

type Summary = { total: number; active: number; signInEnabled: number };
export function StaffSummary({ onAccessError }: { onAccessError: (error: Error) => void }) {
  const [data, setData] = useState<Summary | null>(null);
  const [loading, setLoading] = useState(true),
    [error, setError] = useState(''),
    [revision, setRevision] = useState(0);
  const access = useRef(onAccessError);
  access.current = onAccessError;
  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError('');
    api<Summary>('/staff/summary')
      .then((result) => {
        if (!cancelled) setData(result);
      })
      .catch((e) => {
        if (!cancelled) {
          setError(e.message);
          if (e instanceof ApiError && [401, 403].includes(e.status)) access.current(e);
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [revision]);
  const value = (key: keyof Summary) => (loading || error || !data ? null : data[key]);
  return (
    <>
      <SummaryCards
        label="Staff summary"
        cards={[
          { key: 'total', label: 'Total staff', value: value('total'), icon: 'users' },
          { key: 'active', label: 'Active', value: value('active'), icon: 'check' },
          {
            key: 'signInEnabled',
            label: 'Sign-in enabled',
            value: value('signInEnabled'),
            icon: 'lock',
            tone: 'blue',
          },
        ]}
      />
      {error && (
        <p className="staff-summary-error" role="alert">
          Staff totals unavailable.{' '}
          <button onClick={() => setRevision((value) => value + 1)}>Retry totals</button>
        </p>
      )}
    </>
  );
}
