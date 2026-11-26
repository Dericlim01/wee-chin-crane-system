import { useEffect, useState } from 'react';
import type { RecordModule } from './record-navigation';
import { validRecordId } from './record-navigation';

export function readRegisterQuery<T extends { search: string; page: number }>(
  defaults: T,
  search: string,
): T {
  const next = { ...defaults },
    params = new URLSearchParams(search);
  for (const key of Object.keys(defaults) as (keyof T & string)[]) {
    const value = params.get(key);
    if (value === null) continue;
    if (key === 'page') {
      const page = Number(value);
      if (Number.isInteger(page) && page > 0 && page <= 100000) next[key] = page as T[typeof key];
    } else if (key === 'pageSize') {
      const size = Number(value);
      if ([5, 10, 20, 50, 100].includes(size)) next[key] = size as T[typeof key];
    } else if (
      typeof defaults[key] === 'string' &&
      value.length <= 100 &&
      (key !== 'vehicleId' || !value || validRecordId(value))
    )
      next[key] = value as T[typeof key];
  }
  return next;
}
export function registerPath<T extends { search: string; page: number }>(
  module: RecordModule,
  query: T,
  defaults: T,
) {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query))
    if (value !== defaults[key as keyof T]) params.set(key, String(value));
  return '/' + module + (params.size ? '?' + params : '');
}
export function useRegisterQuery<T extends { search: string; page: number }>(
  module: RecordModule,
  defaults: T,
  enabled: boolean,
) {
  const [query, setQuery] = useState(() => readRegisterQuery(defaults, window.location.search));
  useEffect(() => {
    if (enabled && window.location.pathname === '/' + module)
      window.history.replaceState(window.history.state, '', registerPath(module, query, defaults));
  }, [query, enabled, module]);
  return [query, setQuery] as const;
}
