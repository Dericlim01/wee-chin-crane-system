import { useCallback, useEffect, useRef, useState } from 'react';
import { api, ApiError } from '../../shared/api/client';
import type { VehicleType } from './vehicle-types.types';

export function useVehicleTypes(onAccessError: (error: ApiError) => void) {
  const [items, setItems] = useState<VehicleType[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [revision, setRevision] = useState(0);
  const access = useRef(onAccessError);
  access.current = onAccessError;
  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError('');
    api<{ items: VehicleType[] }>('/vehicle-types')
      .then((result) => {
        if (!cancelled) setItems(result.items);
      })
      .catch((error) => {
        if (cancelled) return;
        setError(error.message);
        if (error instanceof ApiError && [401, 403].includes(error.status)) access.current(error);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [revision]);
  const reload = useCallback(() => setRevision((current) => current + 1), []);
  return { items, loading, error, reload };
}
