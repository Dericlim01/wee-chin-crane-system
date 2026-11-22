export const recordActions = {
  maintenance: ['edit', 'void'],
  repairs: ['edit', 'notes', 'start', 'complete', 'cancel'],
  breakdowns: [
    'acknowledge',
    'dismiss',
    'notes',
    'create-repair',
    'link',
    'repair/edit',
    'repair/notes',
    'repair/start',
    'repair/complete',
    'repair/cancel',
  ],
} as const;
export type RecordModule = keyof typeof recordActions;
export type RecordTarget = {
  id?: string;
  action?: string;
  create?: boolean;
  vehicleId?: string;
  receipt?: string;
};
export type RecordRouteProps = {
  initialRecordId?: string;
  routeAction?: string;
  routeCreate?: boolean;
  onNavigate?: (target: RecordTarget, replace?: boolean) => void;
  onBack?: () => void;
  backLabel?: string;
};
export const registerKeys = {
  maintenance: ['search', 'vehicleId', 'category', 'from', 'to', 'voided', 'page'],
  repairs: ['search', 'state', 'type', 'vehicleId', 'page'],
  breakdowns: ['search', 'state', 'stage', 'vehicleId', 'from', 'to', 'page', 'pageSize'],
} as const;
export function validRecordId(value: string) {
  return !!value && !['.', '..'].includes(value) && !/[\/\\\s\u0000-\u001f?#]/.test(value);
}
export function recordReturnPath(module: RecordModule, value?: string | null) {
  const fallback = '/' + module;
  if (!value?.startsWith('/') || value.startsWith('//') || /[\\\s\u0000-\u001f#]/.test(value))
    return fallback;
  try {
    const url = new URL(value, 'https://workspace.invalid');
    if (url.origin !== 'https://workspace.invalid') return fallback;
    if (
      module === 'repairs' &&
      url.pathname === '/breakdowns' &&
      [...url.searchParams.keys()].every((key) =>
        (registerKeys.breakdowns as readonly string[]).includes(key),
      )
    )
      return url.pathname + url.search;
    if (
      url.pathname === fallback &&
      [...url.searchParams.keys()].every((key) =>
        (registerKeys[module] as readonly string[]).includes(key),
      )
    )
      return url.pathname + url.search;
    const segments = url.pathname.split('/');
    if (
      !url.search &&
      segments.length === 4 &&
      segments[1] === 'vehicles' &&
      (segments[3] === module || (module === 'repairs' && segments[3] === 'breakdowns')) &&
      validRecordId(decodeURIComponent(segments[2]))
    )
      return url.pathname;
  } catch {
    /* Invalid context falls back to the module register. */
  }
  return fallback;
}
export function recordPagePath(
  module: RecordModule,
  target: RecordTarget = {},
  returnTo?: string | null,
) {
  let path = '/' + module;
  if (target.id) {
    if (!validRecordId(target.id)) throw Error('Invalid record address.');
    path += '/' + encodeURIComponent(target.id);
    if (target.action) {
      if (!(recordActions[module] as readonly string[]).includes(target.action))
        throw Error('Invalid record action.');
      path += '/' + target.action;
    }
  } else if (target.create) path += '/new';
  else if (target.action) throw Error('A record is required.');
  const params = new URLSearchParams();
  if (target.create && target.vehicleId) {
    if (!validRecordId(target.vehicleId)) throw Error('Invalid vehicle address.');
    params.set('vehicleId', target.vehicleId);
  }
  if (module === 'breakdowns' && target.receipt && /^[A-Za-z0-9-]{1,80}$/.test(target.receipt))
    params.set('receipt', target.receipt);
  const back = recordReturnPath(module, returnTo);
  if (back !== '/' + module) params.set('returnTo', back);
  return path + (params.size ? '?' + params : '');
}
