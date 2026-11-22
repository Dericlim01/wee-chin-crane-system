import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  canOpenRoute,
  documentPath,
  documentReturnPath,
  loginPath,
  loginReturnPath,
  pagePath,
  pagePaths,
  parseRoute,
} from '../frontend/src/app/routes.js';
import { navigationFor, pageLabel } from '../frontend/src/app/navigation.js';
import { caseStage } from '../frontend/src/modules/breakdowns/case-stages.js';
import type { Session } from '../frontend/src/app/types.js';
import {
  recordActions,
  recordPagePath,
  recordReturnPath,
} from '../frontend/src/shared/records/record-navigation.js';
import {
  readRegisterQuery,
  registerPath,
} from '../frontend/src/shared/records/useRegisterQuery.js';
import {
  documentListPath,
  readDocumentQuery,
} from '../frontend/src/modules/documents/document-list-query.js';

const session = (role: string, permissions: string[]): Session => ({
  user: { id: 'test-user', username: 'test', displayName: 'Test', role, active: true },
  role,
  permissions,
  loginRequired: true,
  csrfToken: 'test',
});

test('service modules own details, forms and actions with validated origin and login context', () => {
  for (const module of ['maintenance', 'repairs', 'breakdowns'] as const) {
    const page = module[0].toUpperCase() + module.slice(1);
    const vehicleTab = `/vehicles/vehicle-123/${module}`;
    assert.equal(parseRoute(vehicleTab).view, module);
    assert.equal(pagePath('Vehicles', { recordId: 'vehicle-123', view: module }), vehicleTab);
    for (const origin of [vehicleTab, `/${module}?search=ABC+123&page=2&vehicleId=vehicle-123`]) {
      for (const target of [
        { id: 'record-123' },
        { create: true, vehicleId: 'vehicle-123' },
        ...recordActions[module].map((action) => ({ id: 'record-123', action })),
      ]) {
        const path = recordPagePath(module, target, origin);
        const url = new URL(path, 'https://workspace.invalid');
        const route = parseRoute(url.pathname, url.search);
        assert.equal(route.page, page);
        assert.equal(route.returnTo, origin);
        assert.equal(loginReturnPath(path), path);
        if ('create' in target) {
          assert.equal(route.view, 'new');
          assert.equal(route.vehicleId, 'vehicle-123');
        } else assert.equal(route.recordId, 'record-123');
      }
    }
    for (const invalid of [
      '/staff',
      `/${module}/record-123`,
      `/${module}?returnTo=//evil`,
      '//evil.example',
      '/\\evil.example',
      `/vehicles/%2f/${module}`,
    ])
      assert.equal(recordReturnPath(module, invalid), '/' + module);
    for (const invalid of [
      `/${module}/%2f`,
      `/${module}/%zz`,
      `/${module}/%2e%2e`,
      `/${module}/record-123/invalid`,
      `/${module}/record-123/edit/extra`,
    ])
      assert.equal(parseRoute(invalid).page, null);
    assert.throws(() => recordPagePath(module, { id: '../bad' }));
    assert.throws(() => recordPagePath(module, { id: 'record-123', action: 'invalid' }));
  }
});

test('service detail and action addresses enforce read, write and triage grants', () => {
  const pages = Object.keys(pagePaths);
  for (const module of ['maintenance', 'repairs'] as const) {
    const actor = session('clerk', ['app.access', 'vehicles.read', module + '.read']);
    assert(canOpenRoute(parseRoute(`/${module}/record-123`), actor, pages));
    assert(canOpenRoute(parseRoute(`/vehicles/vehicle-123/${module}`), actor, pages));
    assert(!canOpenRoute(parseRoute(`/${module}/new`), actor, pages));
    actor.permissions.push(module + '.create', 'vehicles.edit', 'breakdowns.submit');
    assert(canOpenRoute(parseRoute(`/${module}/new`), actor, pages));
    for (const action of recordActions[module]) {
      const route = parseRoute(`/${module}/record-123/${action}`);
      assert(!canOpenRoute(route, actor, pages));
      const grant = module + '.' + (['start', 'complete'].includes(action) ? 'transition' : action);
      actor.permissions.push(grant);
      assert(canOpenRoute(route, actor, pages));
      actor.permissions.pop();
    }
    actor.permissions = ['app.access', module + '.read'];
    assert(!canOpenRoute(parseRoute(`/${module}/record-123`), actor, pages));
  }
  const worker = session('worker', ['app.access', 'breakdowns.submit']);
  assert(canOpenRoute(parseRoute('/breakdowns/new'), worker, pages));
  assert(!canOpenRoute(parseRoute('/breakdowns/report-123'), worker, pages));
  worker.permissions.push('breakdowns.own');
  assert(canOpenRoute(parseRoute('/breakdowns/report-123'), worker, pages));
  assert(!canOpenRoute(parseRoute('/breakdowns/report-123/acknowledge'), worker, pages));
  worker.permissions.push('breakdowns.triage');
  assert(canOpenRoute(parseRoute('/breakdowns/report-123/acknowledge'), worker, pages));
  assert(!canOpenRoute(parseRoute('/breakdowns/report-123/create-repair'), worker, pages));
  worker.permissions.push('vehicles.read', 'vehicles.edit', 'repairs.read', 'repairs.create');
  assert(canOpenRoute(parseRoute('/breakdowns/report-123/create-repair'), worker, pages));
  worker.user = null;
  assert(!canOpenRoute(parseRoute('/breakdowns/report-123'), worker, pages));
});

test('service registers restore filter and page state without copying unrelated query keys', () => {
  const defaults = { search: '', vehicleId: '', state: 'active', page: 1 };
  const query = readRegisterQuery(
    defaults,
    '?search=ABC+123&vehicleId=vehicle-123&state=completed&page=2&ignored=1',
  );
  assert.deepEqual(query, {
    search: 'ABC 123',
    vehicleId: 'vehicle-123',
    state: 'completed',
    page: 2,
  });
  const path = registerPath('repairs', query, defaults);
  assert.deepEqual(readRegisterQuery(defaults, path.split('?')[1]), query);
  assert.equal(registerPath('repairs', defaults, defaults), '/repairs');
  assert.deepEqual(readRegisterQuery(defaults, '?vehicleId=%2fbad&page=-1'), defaults);
});

test('login has its own address and preserves known workspace destinations', () => {
  assert.deepEqual(parseRoute('/login'), {
    page: null,
    path: '/login',
    login: true,
    returnTo: '/overview',
  });
  for (const path of ['/staff', '/staff/accounts', '/vehicles/record-123', '/vehicles/types/new']) {
    const url = new URL(loginPath(path), 'http://localhost:5173');
    assert.equal(url.pathname, '/login');
    assert.equal(parseRoute(url.pathname, url.search).returnTo, path);
    assert.equal(loginReturnPath(path + '/'), path);
  }
  assert.equal(loginPath('/overview'), '/login');
  assert.equal(parseRoute('/login/', '?returnTo=%2Fstaff').returnTo, '/staff');
});

test('documents have one detail URL and safely retain either entry point', () => {
  const vehicleId = 'vehicle-123';
  const detail = pagePath('Documents', { recordId: vehicleId, documentType: 'ROAD_TAX' });
  assert.equal(detail, '/documents/vehicle-123/ROAD_TAX');
  assert.deepEqual(parseRoute(detail), {
    page: 'Documents',
    path: detail,
    recordId: vehicleId,
    documentType: 'ROAD_TAX',
    returnTo: '/documents',
  });
  const vehicleDocuments = pagePath('Vehicles', { recordId: vehicleId, view: 'documents' });
  assert.deepEqual(parseRoute(vehicleDocuments), {
    page: 'Vehicles',
    path: vehicleDocuments,
    recordId: vehicleId,
    view: 'documents',
  });
  for (const back of ['/documents?search=ABC+123&typeCode=ROAD_TAX&page=2', vehicleDocuments]) {
    const url = new URL(documentPath(vehicleId, 'ROAD_TAX', back), 'https://workspace.invalid');
    assert.equal(parseRoute(url.pathname, url.search).returnTo, back);
    const login = new URL(loginPath(url.pathname + url.search), 'https://workspace.invalid');
    assert.equal(parseRoute('/login', login.search).returnTo, url.pathname + url.search);
  }
  for (const target of [
    'https://evil.example',
    '//evil.example',
    '/staff',
    '/documents?returnTo=//evil',
    '/vehicles/other/documents',
    '/vehicles/vehicle-123',
    '/documents/vehicle-123/ROAD_TAX',
  ])
    assert.equal(documentReturnPath(target, vehicleId), '/documents');
  assert.equal(loginReturnPath('//[?'), '/overview');
  assert.equal(loginReturnPath('/login?returnTo=%2Flogin%3FreturnTo%3D%252Fstaff'), '/overview');
  assert.throws(() => pagePath('Documents', { recordId: vehicleId, documentType: 'bad/type' }));
  assert.throws(() => pagePath('Vehicles', { view: 'documents' }));
  for (const action of ['add', 'correct', 'renew'] as const) {
    const path = documentPath(vehicleId, 'ROAD_TAX', vehicleDocuments, action);
    const url = new URL(path, 'https://workspace.invalid');
    const route = parseRoute(url.pathname, url.search);
    assert.equal(route.documentAction, action);
    assert.equal(route.returnTo, vehicleDocuments);
    assert.equal(loginReturnPath(path), path);
    assert(
      !canOpenRoute(route, session('clerk', ['app.access', 'vehicles.read', 'documents.read']), [
        'Documents',
      ]),
    );
    const permission =
      action === 'add'
        ? 'documents.create'
        : action === 'correct'
          ? 'documents.edit'
          : 'documents.renew';
    assert(
      canOpenRoute(
        route,
        session('clerk', ['app.access', 'vehicles.read', 'documents.read', permission]),
        ['Documents'],
      ),
    );
  }
  for (const path of [
    '/documents/vehicle-123/bad-type',
    '/documents/%2Fsecret/PMA',
    '/documents/vehicle-123/%zz',
    '/documents/vehicle-123/PMA/extra',
    '/vehicles/%2Fsecret/documents',
  ])
    assert.equal(parseRoute(path).page, null, path);
  for (const path of [detail, vehicleDocuments]) {
    assert(
      canOpenRoute(
        parseRoute(path),
        session('clerk', ['app.access', 'vehicles.read', 'documents.read']),
        ['Vehicles', 'Documents'],
      ),
    );
    for (const permissions of [
      ['app.access', 'vehicles.read'],
      ['app.access', 'documents.read'],
    ])
      assert(
        !canOpenRoute(parseRoute(path), session('clerk', permissions), ['Vehicles', 'Documents']),
      );
  }
});

test('document filter URLs restore search, sorting, filters and pagination with safe defaults', () => {
  const query = readDocumentQuery(
    '?search=ABC+123&typeCode=ROAD_TAX&status=missing&archived=all&sort=expiryDate&direction=desc&page=2&pageSize=10',
  );
  assert.equal(query.search, 'ABC 123');
  assert.equal(query.page, 2);
  assert.equal(query.typeCode, 'ROAD_TAX');
  assert.deepEqual(readDocumentQuery(documentListPath(query).split('?')[1]), query);
  assert.equal(documentListPath(readDocumentQuery('')), '/documents');
  const invalid = readDocumentQuery(
    '?page=-1&pageSize=10000&sort=unknown&direction=bad&status=bad&typeCode=../bad&archived=bad',
  );
  assert.equal(invalid.page, 1);
  assert.equal(invalid.pageSize, 5);
  assert.equal(invalid.sort, 'registrationNumber');
  assert.equal(invalid.status, '');
  assert.equal(invalid.typeCode, '');
  assert.equal(invalid.archived, 'active');
});

test('login return destinations reject external, unknown, malformed and nested login addresses', () => {
  for (const path of [
    null,
    undefined,
    '',
    'https://example.com/staff',
    '//example.com/staff',
    '/\\example.com/staff',
    '/staff\n',
    '/missing',
    '/staff?next=external',
    '/staff#hash',
    '/login',
    '/login?returnTo=/staff',
    '/vehicles/%2Fsecret',
    '/vehicles/%zz',
  ]) {
    assert.equal(loginReturnPath(path), '/overview', String(path));
    assert.equal(loginPath(path ?? undefined), '/login', String(path));
  }
  assert.equal(parseRoute('/login', '?returnTo=https%3A%2F%2Fexample.com').returnTo, '/overview');
  assert.equal(parseRoute('/login', '?returnTo=%2F%2Fevil.com').returnTo, '/overview');
});

test('Jobs consolidates the work register while existing work links still honor permissions', () => {
  const office = session('clerk', ['app.access', 'jobs.all', 'work.all']);
  const nav = navigationFor(office, false, false);
  assert(nav.includes('Jobs')); assert(!nav.includes('Work register'));
  assert.equal(canOpenRoute(parseRoute('/work/session-123'), office, nav), true);
  const restricted = session('clerk', ['app.access', 'jobs.all']);
  assert.equal(canOpenRoute(parseRoute('/work/session-123'), restricted, navigationFor(restricted, false, false)), false);
  const workOnly = session('clerk', ['app.access', 'work.all']);
  assert(navigationFor(workOnly, false, false).includes('Work register'));
});

test('every workspace page has a distinct bookmarkable path, with overview as the root alias', () => {
  assert.equal(new Set(Object.values(pagePaths)).size, Object.keys(pagePaths).length);
  for (const [page, path] of Object.entries(pagePaths)) {
    assert.equal(pagePath(page), path);
    assert.equal(parseRoute(path).page, page);
    assert.equal(parseRoute(path + '/').page, page);
  }
  assert.deepEqual(parseRoute('/'), { page: 'Overview', path: '/overview' });
  assert.throws(() => pagePath('Removed page'));
});

test('record, creation and management paths restore their intended screen', () => {
  for (const page of ['Vehicles', 'Jobs', 'Work register', 'Breakdowns']) {
    const path = pagePath(page, { recordId: 'record-123' });
    assert.deepEqual(parseRoute(path), { page, path, recordId: 'record-123' });
  }
  for (const [page, view] of [
    ['Vehicles', 'new'],
    ['Vehicles', 'types'],
    ['Jobs', 'new'],
    ['Staff', 'accounts'],
    ['Staff', 'new'],
  ] as const) {
    const path = pagePath(page, { view });
    assert.deepEqual(parseRoute(path), { page, path, view });
  }
});

test('staff forms have bookmarkable create/edit addresses and safe login return paths', () => {
  const id = 'worker:12345678-1234-4234-8234-123456789abc';
  const path = pagePath('Staff', { view: 'edit', recordId: id });
  assert.equal(path, '/staff/' + encodeURIComponent(id) + '/edit');
  assert.deepEqual(parseRoute(path), { page: 'Staff', path, view: 'edit', recordId: id });
  assert.equal(loginReturnPath(path), path);
  assert.equal(loginReturnPath('/staff/new'), '/staff/new');
  assert.throws(() => pagePath('Staff', { view: 'edit' }));
  const pages = Object.keys(pagePaths);
  for (const role of ['admin', 'supervisor', 'clerk', 'worker', 'guest']) {
    const actor = session(role, ['app.access', 'workers.manage', 'users.manage']);
    for (const address of [path, '/staff/new'])
      assert.equal(
        canOpenRoute(parseRoute(address), actor, pages),
        ['admin', 'supervisor', 'clerk'].includes(role),
      );
  }
  for (const address of [
    '/staff/%2Fsecret/edit',
    '/staff/%2e%2e/edit',
    '/staff/%zz/edit',
    '/staff/a/b/edit',
    '/staff/new/extra',
    '/staff/%00/edit',
  ])
    assert.equal(parseRoute(address).page, null, address);
});

test('vehicle type list, add and edit paths stay separate and require administrator access', () => {
  assert.equal(pagePath('Vehicles', { view: 'type-new' }), '/vehicles/types/new');
  assert.deepEqual(parseRoute('/vehicles/types/new'), {
    page: 'Vehicles',
    path: '/vehicles/types/new',
    view: 'type-new',
  });
  assert.equal(
    pagePath('Vehicles', { view: 'type-edit', recordId: 'vt_123' }),
    '/vehicles/types/vt_123/edit',
  );
  assert.deepEqual(parseRoute('/vehicles/types/vt_123/edit'), {
    page: 'Vehicles',
    path: '/vehicles/types/vt_123/edit',
    view: 'type-edit',
    recordId: 'vt_123',
  });
  assert.throws(() => pagePath('Vehicles', { view: 'type-edit' }));
  const admin = session('admin', ['app.access', 'settings.manage']);
  const worker = session('worker', ['app.access', 'settings.manage', 'vehicles.read']);
  for (const path of ['/vehicles/types', '/vehicles/types/new', '/vehicles/types/vt_123/edit']) {
    assert(canOpenRoute(parseRoute(path), admin, ['Vehicles']));
    assert(!canOpenRoute(parseRoute(path), worker, ['Vehicles']));
    assert(!canOpenRoute(parseRoute(path), session('admin', ['app.access']), ['Vehicles']));
  }
  for (const path of [
    '/vehicles/types/new/extra',
    '/vehicles/types/%2f/edit',
    '/vehicles/types/%2e%2e/edit',
    '/vehicles/types/%zz/edit',
  ])
    assert.equal(parseRoute(path).page, null, path);
});

test('unknown, removed and malformed paths do not resolve to a privileged screen', () => {
  for (const path of [
    '/my-work',
    '/my-assignments',
    '/users',
    '/workers',
    '/missing',
    '/staff/missing',
    '/documents/record',
    '/jobs/a/b',
    '/vehicles/%2Fsecret',
    '/vehicles/%5Csecret',
    '/vehicles/%00',
    '/vehicles/%20',
    '/vehicles/%2e%2e',
    '/vehicles/%zz',
  ])
    assert.equal(parseRoute(path).page, null, path);
  for (const id of [
    '..',
    '.',
    '../permissions',
    'bad\\path',
    'bad\npath',
    'record?query',
    'record#hash',
  ])
    assert.throws(() => pagePath('Vehicles', { recordId: id }));
});

test('deep links require the same account and feature permissions as the corresponding controls', () => {
  const pages = Object.keys(pagePaths);
  const worker = session('worker', [
    'app.access',
    'vehicles.read',
    'workers.manage',
    'jobs.all',
    'breakdowns.submit',
  ]);
  const can = (path: string) => canOpenRoute(parseRoute(path), worker, pages);
  assert(can('/vehicles/record-123'));
  assert(!can('/staff'));
  assert(can('/jobs'));
  for (const path of [
    '/vehicles/new',
    '/vehicles/types',
    '/staff/accounts',
    '/jobs/new',
    '/breakdowns/record-123',
  ])
    assert(!can(path), path);
  // An injected admin-only permission does not make a worker an administrator.
  worker.permissions.push('users.manage', 'settings.manage');
  assert(!can('/staff/accounts'));
  assert(!can('/vehicles/types'));
  const admin = session('admin', [
    'app.access',
    'users.manage',
    'settings.manage',
    'vehicles.create',
    'jobs.edit',
    'breakdowns.all',
  ]);
  for (const path of [
    '/staff/accounts',
    '/vehicles/types',
    '/vehicles/new',
    '/jobs/new',
    '/breakdowns/record-123',
  ])
    assert(canOpenRoute(parseRoute(path), admin, pages), path);
  assert(!canOpenRoute(parseRoute('/permissions'), admin, ['Overview', 'Account']));
  assert(!canOpenRoute(parseRoute('/missing'), admin, pages));
});

test('absent sessions or revoked workspace access cannot open operational routes', () => {
  const pages = Object.keys(pagePaths),
    revoked = session('admin', ['users.manage', 'workers.manage', 'vehicles.read']);
  assert(!canOpenRoute(parseRoute('/staff/accounts'), null, pages));
  assert(!canOpenRoute(parseRoute('/vehicles'), revoked, pages));
  assert(canOpenRoute(parseRoute('/overview'), revoked, pages));
  assert(canOpenRoute(parseRoute('/account'), revoked, pages));
});

test('staff navigation and deep links follow the manager role hierarchy and live grants', () => {
  const pages = Object.keys(pagePaths);
  for (const role of ['admin', 'supervisor', 'clerk', 'worker', 'guest']) {
    const actor = session(role, ['app.access', 'workers.manage', 'users.manage']);
    const expected = ['admin', 'supervisor', 'clerk'].includes(role);
    for (const path of ['/staff', '/staff/accounts'])
      assert.equal(canOpenRoute(parseRoute(path), actor, pages), expected, role + ' ' + path);
  }
  const clerk = session('clerk', ['app.access', 'users.manage']);
  assert(!canOpenRoute(parseRoute('/staff/accounts'), clerk, pages));
  const supervisor = session('supervisor', ['app.access', 'workers.manage']);
  assert(canOpenRoute(parseRoute('/staff/accounts'), supervisor, pages));
  supervisor.permissions = ['workers.manage'];
  assert(!canOpenRoute(parseRoute('/staff/accounts'), supervisor, pages));
});

test('one combined navigation entry supports reporting and repair-only access with scoped nested actions', () => {
  for (const permissions of [
    ['app.access', 'breakdowns.submit', 'breakdowns.own'],
    ['app.access', 'vehicles.read', 'repairs.read'],
    ['app.access', 'vehicles.read', 'repairs.read', 'breakdowns.all'],
  ]) {
    const actor = session('supervisor', permissions),
      nav = navigationFor(actor, false, false);
    assert(nav.includes('Breakdowns'));
    assert(!nav.includes('Repairs'));
    assert.equal(pageLabel('Breakdowns'), 'Breakdowns & Repairs');
    assert(canOpenRoute(parseRoute('/breakdowns'), actor, nav));
  }
  const actor = session('supervisor', [
    'app.access',
    'breakdowns.all',
    'vehicles.read',
    'repairs.read',
  ]);
  for (const action of ['edit', 'notes', 'start', 'complete', 'cancel']) {
    const path = recordPagePath(
      'breakdowns',
      { id: 'report-123', action: 'repair/' + action },
      '/breakdowns?stage=under_repair&page=2&pageSize=10',
    );
    const url = new URL(path, 'https://workspace.invalid'),
      route = parseRoute(url.pathname, url.search);
    assert.equal(route.recordAction, 'repair/' + action);
    assert.equal(loginReturnPath(path), path);
    assert(!canOpenRoute(route, actor, ['Breakdowns']));
    actor.permissions.push(
      'repairs.' + (['start', 'complete'].includes(action) ? 'transition' : action),
    );
    assert(canOpenRoute(route, actor, ['Breakdowns']));
    actor.permissions.pop();
  }
  assert(canOpenRoute(parseRoute('/repairs/legacy-123'), actor, ['Breakdowns']));
  assert.equal(
    recordReturnPath('repairs', '/vehicles/vehicle-123/breakdowns'),
    '/vehicles/vehicle-123/breakdowns',
  );
  assert.equal(
    recordReturnPath('repairs', '/breakdowns?stage=completed&page=2'),
    '/breakdowns?stage=completed&page=2',
  );
  assert.equal(parseRoute('/breakdowns/report-123/repair/delete').page, null);
  assert.equal(
    readRegisterQuery({ search: '', page: 1, pageSize: 5 }, '?page=2&pageSize=10').pageSize,
    10,
  );
});

test('case stages follow actual linked repair progress without changing the original report state', () => {
  assert.equal(caseStage({ state: 'submitted', repairState: null }), 'reported');
  assert.equal(caseStage({ state: 'acknowledged', repairState: null }), 'reported');
  for (const [repairState, stage] of [
    ['reported', 'awaiting_repair'],
    ['in_progress', 'under_repair'],
    ['completed', 'completed'],
    ['cancelled', 'cancelled'],
  ])
    assert.equal(caseStage({ state: 'linked', repairState }), stage);
  assert.equal(caseStage({ state: 'dismissed', repairState: null }), 'dismissed');
});


test('old worker and guest repair-read grants do not provide office case access', () => {
  for(const role of ['worker','guest']) {
    const actor=session(role,['app.access','vehicles.read','repairs.read','breakdowns.submit',...(role==='worker'?['breakdowns.own']:[])]);
    if(role==='guest')actor.user=null;
    const nav=navigationFor(actor,false,false);assert(nav.includes('Breakdowns'));
    assert(!canOpenRoute(parseRoute('/repairs/legacy-123'),actor,nav));
    assert(!canOpenRoute(parseRoute('/breakdowns/report-123/repair/start'),actor,nav));
  }
});
