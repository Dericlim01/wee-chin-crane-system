import { useState } from 'react';
import { ApiError } from '../../../shared/api/client';
import { AccessError } from '../vehicles.types';
export function useErrors(onAccessError: AccessError) {
  const [error, setError] = useState('');
  function fail(e: unknown) {
    setError(e instanceof Error ? e.message : 'Unable to complete the request.');
    if (e instanceof ApiError && [401, 403].includes(e.status)) onAccessError(e);
  }
  return { error, setError, fail };
}
