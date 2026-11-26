import { canViewOfficeRepairCases } from '../shared/access/case-access';
import type { Session } from './types';
import { canManageAccounts, canManageWorkers } from '../modules/staff/staff-access';
import {
  recordActions,
  recordPagePath,
  recordReturnPath,
  validRecordId,
  type RecordModule,
} from '../shared/records/record-navigation';

export const pagePaths = {
  Overview: '/overview',
  Vehicles: '/vehicles',
  Documents: '/documents',
  Jobs: '/jobs',
  'Work register': '/work',
  Staff: '/staff',
  Reports: '/reports',
  'My report': '/my-report',
  Maintenance: '/maintenance',
  Repairs: '/repairs',
  Breakdowns: '/breakdowns',
  Account: '/account',
  Permissions: '/permissions',
  Security: '/security',
  'Audit log': '/audit-log',
} as const;

export type AppPage = keyof typeof pagePaths;
export type RouteSelection = {
  recordId?: string;
  documentType?: string;
  documentAction?: 'add' | 'correct' | 'renew';
  recordAction?: string;
  vehicleId?: string;
  view?:
    | 'new'
    | 'edit'
    | 'types'
    | 'type-new'
    | 'type-edit'
    | 'accounts'
    | 'documents'
    | 'maintenance'
    | 'repairs'
    | 'breakdowns';
};

const documentFilterKeys = [
  'search',
  'typeCode',
  'status',
  'archived',
  'sort',
  'direction',
  'page',
  'pageSize',
];
export function documentReturnPath(value: string | null | undefined, vehicleId?: string) {
  if (!value?.startsWith('/') || value.startsWith('//') || /[\\\s\u0000-\u001f#]/.test(value))
    return '/documents';
  try {
    const url = new URL(value, 'https://workspace.invalid');
    if (url.origin !== 'https://workspace.invalid') return '/documents';
    if (
      url.pathname === '/documents' &&
      [...url.searchParams.keys()].every((key) => documentFilterKeys.includes(key))
    )
      return url.pathname + url.search;
    const route = parseRoute(url.pathname);
    if (
      !url.search &&
      route.page === 'Vehicles' &&
      route.view === 'documents' &&
      (!vehicleId || route.recordId === vehicleId)
    )
      return route.path;
  } catch {
    /* Use the document register for malformed return addresses. */
  }
  return '/documents';
}

export function documentPath(
  vehicleId: string,
  typeCode: string,
  returnTo = '/documents',
  documentAction?: RouteSelection['documentAction'],
) {
  const path = pagePath('Documents', {
    recordId: vehicleId,
    documentType: typeCode,
    documentAction,
  });
  const back = documentReturnPath(returnTo, vehicleId);
  return back === '/documents' ? path : `${path}?returnTo=${encodeURIComponent(back)}`;
}
export type AppRoute = RouteSelection & {
  page: AppPage | null;
  path: string;
  login?: boolean;
  returnTo?: string;
};

export function loginReturnPath(value: string | null | undefined) {
  if (!value?.startsWith('/') || /[\\\s\u0000-\u001f#]/.test(value)) return '/overview';
  if (value.includes('?')) {
    try {
      const url = new URL(value, 'https://workspace.invalid');
      if (url.origin !== 'https://workspace.invalid') return '/overview';
      if (url.pathname.replace(/\/+$/, '') === '/login') return '/overview';
      const route = parseRoute(url.pathname, url.search);
      if (route.page === 'Documents' && route.documentType)
        return documentPath(
          route.recordId!,
          route.documentType,
          route.returnTo,
          route.documentAction,
        );
      if (url.pathname === '/documents') return documentReturnPath(value);
      const module = url.pathname.split('/')[1] as RecordModule;
      if (Object.hasOwn(recordActions, module) && route.page) {
        if (!route.recordId && route.view !== 'new') return recordReturnPath(module, value);
        return recordPagePath(
          module,
          {
            id: route.recordId,
            action: route.recordAction,
            create: route.view === 'new',
            vehicleId: route.vehicleId,
          },
          route.returnTo,
        );
      }
      return '/overview';
    } catch {
      return '/overview';
    }
  }
  // Only known workspace routes can be resumed; never accept an external or nested login URL.
  const route = parseRoute(value);
  return route.page ? route.path : '/overview';
}

export function loginPath(returnTo?: string) {
  const path = loginReturnPath(returnTo);
  return path === '/overview' ? '/login' : `/login?returnTo=${encodeURIComponent(path)}`;
}

export function pagePath(page: string, selection: RouteSelection = {}) {
  const base = pagePaths[page as AppPage];
  if (!base) throw new Error('Unknown application page.');
  if (page === 'Vehicles' && selection.view === 'type-new') return `${base}/types/new`;
  if (['Maintenance', 'Repairs', 'Breakdowns'].includes(page))
    return recordPagePath(page.toLowerCase() as RecordModule, {
      id: selection.recordId,
      action: selection.recordAction,
      create: selection.view === 'new',
      vehicleId: selection.vehicleId,
    });
  if (selection.recordId) {
    if (
      ['.', '..'].includes(selection.recordId) ||
      /[\/\\\s\u0000-\u001f?#]/.test(selection.recordId)
    )
      throw new Error('Invalid record address.');
    const recordId = encodeURIComponent(selection.recordId);
    if (page === 'Documents') {
      const documentType = selection.documentType?.trim().toUpperCase();
      if (!documentType || !/^[A-Z][A-Z0-9_]{0,39}$/.test(documentType))
        throw new Error('A document type is required.');
      return `${base}/${recordId}/${documentType}${selection.documentAction ? '/' + selection.documentAction : ''}`;
    }
    if (
      page === 'Vehicles' &&
      ['documents', 'maintenance', 'repairs', 'breakdowns'].includes(selection.view ?? '')
    )
      return `${base}/${recordId}/${selection.view}`;
    if (page === 'Staff' && selection.view === 'edit') return `${base}/${recordId}/edit`;
    return page === 'Vehicles' && selection.view === 'type-edit'
      ? `${base}/types/${recordId}/edit`
      : `${base}/${recordId}`;
  }
  if (selection.view === 'type-edit') throw new Error('A vehicle type is required.');
  if (
    page === 'Vehicles' &&
    ['documents', 'maintenance', 'repairs', 'breakdowns'].includes(selection.view ?? '')
  )
    throw new Error('A vehicle is required.');
  if (page === 'Staff' && selection.view === 'edit') throw new Error('A staff member is required.');
  return selection.view ? `${base}/${selection.view}` : base;
}

export function parseRoute(pathname: string, search = ''): AppRoute {
  const path = pathname.replace(/\/+$/, '') || '/overview';
  if (path === '/login')
    return {
      page: null,
      path,
      login: true,
      returnTo: loginReturnPath(new URLSearchParams(search).get('returnTo')),
    };
  for (const [page, base] of Object.entries(pagePaths)) {
    if (path === base) return { page: page as AppPage, path };
    if (!path.startsWith(base + '/')) continue;
    const segment = path.slice(base.length + 1);
    if (['Maintenance', 'Repairs', 'Breakdowns'].includes(page)) {
      const module = page.toLowerCase() as RecordModule,
        params = new URLSearchParams(search);
      try {
        const parts = segment.split('/').map(decodeURIComponent);
        const context = params.has('returnTo')
          ? { returnTo: recordReturnPath(module, params.get('returnTo')) }
          : {};
        if (parts.length === 1 && parts[0] === 'new') {
          const vehicleId = params.get('vehicleId');
          return {
            page: page as AppPage,
            path,
            view: 'new',
            ...(vehicleId && validRecordId(vehicleId) ? { vehicleId } : {}),
            ...context,
          };
        }
        const action = parts.slice(1).join('/');
        if (
          parts.length <= 3 &&
          validRecordId(parts[0]) &&
          (parts.length === 1 || (recordActions[module] as readonly string[]).includes(action))
        )
          return {
            page: page as AppPage,
            path,
            recordId: parts[0],
            ...(action ? { recordAction: action } : {}),
            ...context,
          };
      } catch {
        /* Invalid record addresses render the not-found page. */
      }
      break;
    }
    if (page === 'Documents' && /^[^/]+\/[^/]+(?:\/(?:add|correct|renew))?$/.test(segment)) {
      try {
        const [recordId, rawDocumentType, documentAction] = segment
          .split('/')
          .map(decodeURIComponent);
        const documentType = rawDocumentType.trim().toUpperCase();
        if (
          recordId &&
          !['.', '..'].includes(recordId) &&
          !/[\/\\\s\u0000-\u001f?#]/.test(recordId) &&
          /^[A-Z][A-Z0-9_]{0,39}$/.test(documentType)
        )
          return {
            page,
            path,
            recordId,
            documentType,
            ...(documentAction
              ? { documentAction: documentAction as RouteSelection['documentAction'] }
              : {}),
            returnTo: documentReturnPath(new URLSearchParams(search).get('returnTo'), recordId),
          };
      } catch {
        /* Invalid document addresses render the not-found page. */
      }
      break;
    }
    if (
      page === 'Vehicles' &&
      /^[^/]+\/(?:documents|maintenance|repairs|breakdowns)$/.test(segment)
    ) {
      try {
        const recordId = decodeURIComponent(segment.split('/')[0]);
        if (
          recordId &&
          !['.', '..', 'types', 'new'].includes(recordId) &&
          !/[\/\\\s\u0000-\u001f?#]/.test(recordId)
        )
          return { page, path, recordId, view: segment.split('/')[1] as RouteSelection['view'] };
      } catch {
        /* Invalid vehicle document addresses render the not-found page. */
      }
      break;
    }
    if (page === 'Staff' && /^[^/]+\/edit$/.test(segment)) {
      try {
        const recordId = decodeURIComponent(segment.split('/')[0]);
        if (
          recordId &&
          !['.', '..'].includes(recordId) &&
          !/[\/\\\s\u0000-\u001f?#]/.test(recordId)
        )
          return { page, path, view: 'edit', recordId };
      } catch {
        /* Malformed staff addresses render the not-found page. */
      }
      break;
    }
    if (page === 'Vehicles' && segment === 'types/new') return { page, path, view: 'type-new' };
    if (page === 'Vehicles' && /^types\/[^/]+\/edit$/.test(segment)) {
      try {
        const recordId = decodeURIComponent(segment.split('/')[1]);
        if (
          recordId &&
          !['.', '..'].includes(recordId) &&
          !/[\/\\\s\u0000-\u001f?#]/.test(recordId)
        )
          return { page, path, view: 'type-edit', recordId };
      } catch {
        /* Invalid encoded type addresses use the not-found page. */
      }
      break;
    }
    if (segment.includes('/')) break;
    if (['Vehicles', 'Jobs', 'Staff'].includes(page) && segment === 'new')
      return { page: page as AppPage, path, view: 'new' };
    if (page === 'Vehicles' && segment === 'types') return { page, path, view: 'types' };
    if (page === 'Staff' && segment === 'accounts') return { page, path, view: 'accounts' };
    if (['Vehicles', 'Jobs', 'Work register', 'Breakdowns'].includes(page)) {
      try {
        const recordId = decodeURIComponent(segment);
        if (
          recordId &&
          !['.', '..'].includes(recordId) &&
          !/[\/\\\s\u0000-\u001f?#]/.test(recordId)
        )
          return { page: page as AppPage, path, recordId };
      } catch {
        /* Invalid encoded addresses render the not-found page. */
      }
    }
    break;
  }
  return { page: null, path };
}

export function canOpenRoute(route: AppRoute, session: Session | null, availablePages: string[]) {
  if (
    !route.page ||
    !session ||
    (!availablePages.includes(route.page) &&
      !(route.page === 'Repairs' && availablePages.includes('Breakdowns')) &&
      !(route.page === 'Work register' && session.permissions.includes('work.all')))
  )
    return false;
  const can = (permission: string) => session.permissions.includes(permission);
  if (!can('app.access')) return ['Overview', 'Account'].includes(route.page);
  if (route.page === 'Repairs' && route.view === 'new') return can('breakdowns.submit');
  const officeRepairs = canViewOfficeRepairCases(session.role, !!session.user, session.permissions);
  if (route.page === 'Repairs' && route.recordId && !officeRepairs) return false;
  const service = route.page === 'Vehicles' ? route.view : route.page.toLowerCase();
  if (service === 'maintenance' || service === 'repairs') {
    if (!can('vehicles.read') || !can(service + '.read')) return false;
    if (route.page === 'Vehicles') return true;
    if (route.view === 'new')
      return can(service + '.create') && (service !== 'repairs' || can('vehicles.edit'));
    const action = route.recordAction;
    const permission =
      service === 'repairs' && ['start', 'complete'].includes(action ?? '') ? 'transition' : action;
    return !permission || can(service + '.' + permission);
  }
  if (service === 'breakdowns') {
    const view = can('breakdowns.all') || (!!session.user && can('breakdowns.own'));
    if (route.page === 'Vehicles') return can('vehicles.read') && (view || officeRepairs);
    if (route.view === 'new') return can('breakdowns.submit');
    if (route.recordId && !view) return false;
    if (route.recordAction?.startsWith('repair/')) {
      if (!officeRepairs) return false;
      const action = route.recordAction.slice(7);
      return [
        'vehicles.read',
        'repairs.read',
        'repairs.' + (['start', 'complete'].includes(action) ? 'transition' : action),
      ].every(can);
    }
    if (route.recordAction) {
      if (!can('breakdowns.triage')) return false;
      if (['create-repair', 'link'].includes(route.recordAction))
        return [
          'vehicles.read',
          'vehicles.edit',
          'repairs.read',
          route.recordAction === 'link' ? 'repairs.edit' : 'repairs.create',
        ].every(can);
    }
    return view || can('breakdowns.submit') || officeRepairs;
  }
  if (route.page === 'Documents' || (route.page === 'Vehicles' && route.view === 'documents')) {
    if (!can('vehicles.read') || !can('documents.read')) return false;
    return (
      !route.documentAction ||
      can(
        `documents.${route.documentAction === 'add' ? 'create' : route.documentAction === 'correct' ? 'edit' : 'renew'}`,
      )
    );
  }
  if (route.page === 'Staff')
    return route.view === 'accounts'
      ? canManageAccounts(session)
      : canManageWorkers(session) || canManageAccounts(session);
  if (route.page === 'Vehicles') {
    if (route.view === 'new') return can('vehicles.create');
    if (['types', 'type-new', 'type-edit'].includes(route.view ?? ''))
      return session.user?.role === 'admin' && can('settings.manage');
    if (route.recordId) return can('vehicles.read');
  }
  if (route.page === 'Jobs' && route.view === 'new') return can('jobs.edit');
  if (route.page === 'Breakdowns' && route.recordId)
    return can('breakdowns.all') || (!!session.user && can('breakdowns.own'));
  return true;
}
