import { useEffect, useRef, useState } from 'react';
import { api, ApiError } from '../../../shared/api/client';
import type { AccessError, Snapshot } from '../documents.types';

export function useVehicleDocuments(
  vehicleId: string,
  permissions: string[],
  onAccessError: AccessError,
) {
  const [data, setData] = useState<Snapshot | null>(null),
    [loading, setLoading] = useState(true),
    [error, setError] = useState(''),
    [revision, setRevision] = useState(0);
  const access = useRef(onAccessError);
  access.current = onAccessError;
  const allowed = ['app.access', 'vehicles.read', 'documents.read'].every((p) =>
    permissions.includes(p),
  );
  useEffect(() => {
    if (!allowed) return;
    let cancelled = false;
    setLoading(true);
    setError('');
    api<Snapshot>(`/vehicles/${vehicleId}/documents`)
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
  }, [vehicleId, allowed, revision]);
  return {
    data,
    loading,
    error,
    allowed,
    revision,
    reload: () => {
      setLoading(true);
      setRevision((value) => value + 1);
    },
  };
}
