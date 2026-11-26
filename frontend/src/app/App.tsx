import React, { lazy, Suspense, useEffect, useState } from 'react';
import { Account } from '../modules/account/Account';
import { AuditLog } from '../modules/admin/AuditLog';
import { Permissions } from '../modules/admin/Permissions';
import { Security } from '../modules/admin/Security';
import { Login } from '../modules/auth/Login';
import { Overview } from '../modules/overview/Overview';
import { hasOfficeOverview } from '../modules/overview/overview.utils';
import { api, ApiError, setCsrf } from '../shared/api/client';
import { WorkspaceLayout } from './components/WorkspaceLayout';
import { breadcrumbsFor } from './breadcrumbs';
import { navigationFor } from './navigation';
import { useAppRoute } from './hooks/useAppRoute';
import { canOpenRoute, documentPath, loginPath, pagePath, parseRoute } from './routes';
import type { Permission, Role, Session } from './types';
import type { VehicleContext } from '../modules/vehicles/vehicles.types';
import {
  recordPagePath,
  recordReturnPath,
  type RecordModule,
  type RecordTarget,
} from '../shared/records/record-navigation';
const DocumentsOverview = lazy(() =>
  import('../modules/documents/index').then((module) => ({ default: module.DocumentsOverview })),
);
const DocumentDetail = lazy(() =>
  import('../modules/documents/index').then((module) => ({ default: module.DocumentDetail })),
);
const Repairs = lazy(() =>
  import('../modules/repairs/index').then((module) => ({ default: module.Repairs })),
);
const Maintenance = lazy(() =>
  import('../modules/maintenance/index').then((module) => ({ default: module.Maintenance })),
);
const Vehicles = lazy(() =>
  import('../modules/vehicles/index').then((module) => ({ default: module.Vehicles })),
);
const Breakdowns = lazy(() =>
  import('../modules/breakdowns/index').then((m) => ({ default: m.Breakdowns })),
);
const Jobs = lazy(() => import('../modules/jobs/index').then((m) => ({ default: m.Jobs })));
const Reports = lazy(() =>
  import('../modules/reports/index').then((m) => ({ default: m.Reports })),
);
const Work = lazy(() => import('../modules/work/index').then((m) => ({ default: m.Work })));
const Staff = lazy(() => import('../modules/staff/index').then((m) => ({ default: m.Staff })));
export function App() {
  const [session, setSession] = useState<Session | null>(null);
  const { route, navigationKey, navigate, navigateTo } = useAppRoute();
  const page = route.page ?? 'Page not found';
  const [pageLoading, setPageLoading] = useState(false);
  const [loadedPage, setLoadedPage] = useState('');
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [roles, setRoles] = useState<Role[]>([]);
  const [permissions, setPermissions] = useState<Permission[]>([]);
  const [loginRequired, setLoginRequired] = useState(true);
  const [unread, setUnread] = useState<number | null>(null);
  const [countRevision, setCountRevision] = useState(0);
  const [vehicleContext, setVehicleContext] = useState<VehicleContext | null>(null);
  const [jobContext, setJobContext] = useState<{ id: string; reference: string } | null>(null);
  const reminderAccess =
    !!session &&
    (!!session.user || !session.loginRequired) &&
    ['app.access', 'vehicles.read', 'documents.read', 'reminders.read'].every((p) =>
      session.permissions.includes(p),
    );
  const breakdownInboxAccess =
    !!session &&
    (!!session.user || !session.loginRequired) &&
    session.permissions.includes('app.access') &&
    session.permissions.includes('breakdowns.notifications') &&
    (session.permissions.includes('breakdowns.all') ||
      (!!session.user && session.permissions.includes('breakdowns.own')));
  useEffect(() => {
    setUnread(null);
    // Notifications are personal: only signed-in accounts have a bell count.
    if (!session?.user || !session.permissions.includes('app.access')) return;
    let cancelled = false;
    async function update() {
      try {
        const result = await api<{ unread: number }>('/notifications/count');
        if (!cancelled) setUnread(result.unread);
      } catch {
        if (!cancelled) setUnread(null);
      }
    }
    void update();
    const timer = setInterval(() => void update(), 60_000);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [
    reminderAccess,
    breakdownInboxAccess,
    session?.user?.id,
    session?.permissions.join(','),
    countRevision,
  ]);
  async function refresh() {
    const s = await api<Session>('/session');
    setCsrf(s.csrfToken);
    setSession(s);
    return s;
  }
  async function run(work: () => Promise<void>) {
    setBusy(true);
    setError('');
    setMessage('');
    try {
      await work();
    } catch (e) {
      setError(
        (e as Error).message +
          (e instanceof ApiError && e.fields.length
            ? ' ' + e.fields.map((f) => `${f.field}: ${f.message}`).join('; ')
            : ''),
      );
      if (e instanceof ApiError && [401, 403].includes(e.status)) {
        try {
          await refresh();
        } catch {
          setSession(null);
        }
      }
    } finally {
      setBusy(false);
    }
  }
  useEffect(() => {
    void run(async () => {
      await refresh();
    });
  }, []);
  async function loadPage(next: string) {
    navigate(next);
  }
  function recordRoute(module: RecordModule) {
    const back = recordReturnPath(module, route.returnTo);
    const noun =
      module === 'maintenance'
        ? 'maintenance record'
        : module === 'repairs'
          ? 'repair case'
          : 'case';
    return {
      initialRecordId: route.recordId,
      routeAction: route.recordAction,
      routeCreate: route.view === 'new',
      backLabel: route.recordAction
        ? 'Back to ' + noun
        : back.startsWith('/vehicles/')
          ? 'Back to vehicle ' + (module === 'breakdowns' ? 'breakdowns & repairs' : module)
          : module === 'breakdowns'
            ? 'Back to cases'
            : 'Back to ' + module,
      onNavigate: (target: RecordTarget, replace?: boolean) =>
        navigateTo(
          recordPagePath(
            module,
            target,
            route.returnTo ??
              (route.recordId || route.view === 'new'
                ? '/' + module
                : window.location.pathname + window.location.search),
          ),
          replace,
        ),
      onBack: () =>
        navigateTo(
          route.recordAction
            ? recordPagePath(module, { id: route.recordId }, route.returnTo)
            : back,
          true,
        ),
    };
  }
  const canEnter =
    !!session &&
    (session.user || !session.loginRequired) &&
    session.permissions.includes('app.access');
  useEffect(() => {
    if (!canEnter || !session) return;
    if (route.page === 'Repairs' && !route.recordId) {
      navigateTo(
        recordPagePath('breakdowns', {
          create: route.view === 'new' && session.permissions.includes('breakdowns.submit'),
          vehicleId: route.vehicleId,
        }),
        true,
      );
    } else if (route.page === 'Vehicles' && route.view === 'repairs') {
      navigate('Vehicles', { recordId: route.recordId, view: 'breakdowns' }, true);
    }
  }, [canEnter, route.path, session, navigateTo, navigate]);
  const admin = session?.user?.role === 'admin';
  const nav = navigationFor(session, reminderAccess, breakdownInboxAccess);
  const pageAllowed = canOpenRoute(route, session, nav);
  useEffect(() => {
    if (!session) return;
    if (!session.user && session.loginRequired && !route.login) {
      navigateTo(loginPath(window.location.pathname + window.location.search), true);
    } else if (session.user && route.login) {
      const url = new URL(route.returnTo ?? '/overview', window.location.origin);
      const destination = parseRoute(url.pathname, url.search);
      navigateTo(
        canOpenRoute(destination, session, nav) ? url.pathname + url.search : '/overview',
        true,
      );
    }
  }, [session, route, nav.join(','), navigateTo]);
  useEffect(() => {
    if (!canEnter || !pageAllowed || !route.page) return;
    let cancelled = false;
    setError('');
    setMessage('');
    if (!['Overview', 'Permissions', 'Security'].includes(page)) {
      setPageLoading(false);
      return;
    }
    setPageLoading(true);
    setLoadedPage('');
    async function load() {
      try {
        if (page === 'Overview') await api('/workspace');
        if (page === 'Permissions') {
          const result = await api<{ roles: Role[]; permissions: Permission[] }>('/admin/roles');
          if (!cancelled) {
            setRoles(result.roles);
            setPermissions(result.permissions);
          }
        }
        if (page === 'Security') {
          const result = await api<{ loginRequired: boolean }>('/admin/settings');
          if (!cancelled) setLoginRequired(result.loginRequired);
        }
        if (!cancelled) setLoadedPage(page);
      } catch (error) {
        if (cancelled) return;
        setError((error as Error).message);
        if (error instanceof ApiError && [401, 403].includes(error.status)) void refresh();
      } finally {
        if (!cancelled) setPageLoading(false);
      }
    }
    void load();
    return () => {
      cancelled = true;
    };
  }, [route, canEnter, pageAllowed, session?.user?.id, session?.permissions.join(',')]);
  const alert = (
    <>
      {error && (
        <div role="alert" className="notice error">
          {error}
        </div>
      )}
      {message && (
        <div role="status" className="notice success">
          {message}
        </div>
      )}
    </>
  );
  function login(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    void run(async () => {
      await api('/login', 'POST', {
        username: f.get('username'),
        password: f.get('password'),
        rememberMe: f.get('rememberMe') === 'on',
      });
      await refresh();
    });
  }
  if (!session)
    return (
      <main className="loading">
        <div className="brand-mark">WC</div>
        <h1>Fleet office</h1>
        {error ? (
          <>
            {alert}
            <button
              onClick={() =>
                void run(async () => {
                  await refresh();
                })
              }
            >
              Retry connection
            </button>
          </>
        ) : (
          <p>Connecting to your company workspace…</p>
        )}
      </main>
    );
  if (route.login || (!session.user && session.loginRequired))
    return (
      <Login
        session={session}
        alert={alert}
        busy={busy}
        login={login}
        onContinueAsGuest={() => navigateTo(route.returnTo ?? '/overview', true)}
      />
    );
  return (
    <WorkspaceLayout
      hidePageHeading={
        (page === 'Audit log' && pageAllowed) ||
        (page === 'Permissions' && pageAllowed) ||
        (page === 'Overview' && !!canEnter && hasOfficeOverview(session)) ||
        (page === 'Vehicles' && !route.view && !route.recordId) ||
        (page === 'Staff' && pageAllowed) ||
        (page === 'Jobs' && !route.recordId && pageAllowed) ||
        // Register lists with their own illustrated header (record and form screens keep the default).
        (['Maintenance', 'Breakdowns'].includes(page ?? '') &&
          !route.recordId &&
          route.view !== 'new' &&
          pageAllowed) ||
        (page === 'Documents' && !route.documentType && pageAllowed) ||
        (page === 'Documents' && !!route.documentType && pageAllowed) ||
        (page === 'Vehicles' && route.view === 'documents' && pageAllowed)
      }
      breadcrumbs={breadcrumbsFor(page, route, { vehicle: vehicleContext, job: jobContext })}
      session={session}
      page={page}
      nav={nav}
      unread={unread}
      busy={busy}
      onNavigate={loadPage}
      onOpenPath={(path) => navigateTo(path)}
      onNotificationsChanged={() => setCountRevision((n) => n + 1)}
      onSignOut={() =>
        void run(async () => {
          await api('/logout', 'POST');
          await refresh();
          navigate('Overview', {}, true);
        })
      }
      onSignIn={() => navigateTo(loginPath(window.location.pathname + window.location.search))}
    >
      {alert}
      {!route.page ? (
        <section className="panel">
          <h2>Page not found</h2>
          <p>This address does not match an available page.</p>
          <button onClick={() => void loadPage('Overview')}>Go to overview</button>
        </section>
      ) : !pageAllowed ? (
        <section className="panel" role="alert">
          <h2>Page access is restricted</h2>
          <p>Your account does not have access to this page.</p>
          <button onClick={() => void loadPage('Overview')}>Go to overview</button>
        </section>
      ) : (
        <>
          {pageLoading && (
            <p className="panel" role="status">
              Loading page…
            </p>
          )}
          {['Reports', 'My report'].includes(page) && (
            <Suspense fallback={<p>Loading reports…</p>}>
              <Reports
                own={page === 'My report'}
                permissions={session.permissions}
                onAccessError={() => void refresh()}
                onOpenWork={(id) => {
                  navigate('Work register', { recordId: id });
                }}
              />
            </Suspense>
          )}
          {page === 'Overview' && (
            <Overview
              canEnter={!!canEnter}
              session={session}
              loadPage={loadPage}
              onNavigate={navigateTo}
              onAccessError={() => void refresh()}
            />
          )}
          {page === 'Work register' && (
            <Suspense fallback={<p role="status">Loading work…</p>}>
              <Work
                key={route.path}
                sessionId={route.recordId}
                onNavigate={(id) => navigate('Work register', id ? { recordId: id } : {})}
                permissions={session.permissions}
                onAccessError={(e) =>
                  void run(async () => {
                    throw e;
                  })
                }
              />
            </Suspense>
          )}
          {page === 'Jobs' && (
            <Suspense fallback={<p role="status">Loading jobs…</p>}>
              <Jobs
                key={route.path}
                onJobContext={setJobContext}
                initialJobId={route.recordId}
                initialMode={route.view === 'new' ? 'create' : undefined}
                onNavigate={(id, create) =>
                  navigate('Jobs', id ? { recordId: id } : create ? { view: 'new' } : {})
                }
                permissions={session.permissions}
                onAccessError={(e) =>
                  void run(async () => {
                    throw e;
                  })
                }
              />
            </Suspense>
          )}
          {page === 'Staff' && (
            <Suspense fallback={<p role="status">Loading staff…</p>}>
              <Staff
                screen={
                  route.view === 'new'
                    ? { kind: 'create' }
                    : route.view === 'edit' && route.recordId
                      ? { kind: 'edit', id: route.recordId }
                      : { kind: 'list' }
                }
                onScreenChange={(screen, replace) =>
                  navigate(
                    'Staff',
                    screen.kind === 'create'
                      ? { view: 'new' }
                      : screen.kind === 'edit'
                        ? { view: 'edit', recordId: screen.id }
                        : {},
                    replace,
                  )
                }
                session={session}
                refresh={refresh}
                onAccessError={(error) =>
                  void run(async () => {
                    throw error;
                  })
                }
              />
            </Suspense>
          )}
          {page === 'Vehicles' && (
            <Suspense
              fallback={
                <div className="panel" role="status">
                  Loading vehicle register…
                </div>
              }
            >
              <Vehicles
                routeScreen={
                  route.view === 'new'
                    ? { kind: 'create' }
                    : route.view === 'types'
                      ? { kind: 'types' }
                      : route.view === 'type-new'
                        ? { kind: 'types', selection: { kind: 'create' } }
                        : route.view === 'type-edit'
                          ? { kind: 'types', selection: { kind: 'edit', code: route.recordId! } }
                          : route.recordId
                            ? {
                                kind: 'detail',
                                id: route.recordId,
                                tab: ['documents', 'maintenance', 'repairs', 'breakdowns'].includes(
                                  route.view ?? '',
                                )
                                  ? (route.view as
                                      | 'documents'
                                      | 'maintenance'
                                      | 'repairs'
                                      | 'breakdowns')
                                  : 'overview',
                              }
                            : { kind: 'list' }
                }
                onScreenChange={(screen) =>
                  navigate(
                    'Vehicles',
                    screen.kind === 'detail'
                      ? {
                          recordId: screen.id,
                          ...(screen.tab && screen.tab !== 'overview' ? { view: screen.tab } : {}),
                        }
                      : screen.kind === 'create'
                        ? { view: 'new' }
                        : screen.kind === 'types'
                          ? screen.selection?.kind === 'create'
                            ? { view: 'type-new' }
                            : screen.selection?.kind === 'edit'
                              ? { view: 'type-edit', recordId: screen.selection.code }
                              : { view: 'types' }
                          : {},
                  )
                }
                authenticated={!!session.user}
                role={session.role}
                onOpenDocument={(vehicleId, typeCode) =>
                  navigateTo(
                    documentPath(
                      vehicleId,
                      typeCode,
                      pagePath('Vehicles', { recordId: vehicleId, view: 'documents' }),
                    ),
                  )
                }
                onOpenRecord={(module, target, vehicleId) =>
                  navigateTo(
                    recordPagePath(
                      module,
                      target,
                      pagePath('Vehicles', {
                        recordId: vehicleId,
                        view: module === 'repairs' ? 'breakdowns' : module,
                      }),
                    ),
                  )
                }
                onVehicleContext={setVehicleContext}
                initialVehicleId={route.recordId}
                permissions={session.permissions}
                onAccessError={(e) =>
                  void run(async () => {
                    throw e;
                  })
                }
              />
            </Suspense>
          )}
          {page === 'Documents' && (
            <Suspense
              fallback={
                <p role="status" className="panel">
                  Loading documents…
                </p>
              }
            >
              {route.recordId && route.documentType ? (
                <DocumentDetail
                  key={`${route.recordId}-${route.documentType}`}
                  vehicleId={route.recordId}
                  typeCode={route.documentType}
                  onVehicleContext={setVehicleContext}
                  action={route.documentAction}
                  onActionChange={(action, replace) =>
                    navigateTo(
                      documentPath(
                        route.recordId!,
                        route.documentType!,
                        route.returnTo,
                        action ?? undefined,
                      ),
                      replace,
                    )
                  }
                  permissions={session.permissions}
                  onAccessError={(e) =>
                    void run(async () => {
                      throw e;
                    })
                  }
                  onBack={() =>
                    navigateTo(
                      route.documentAction
                        ? documentPath(route.recordId!, route.documentType!, route.returnTo)
                        : (route.returnTo ?? '/documents'),
                      true,
                    )
                  }
                  backLabel={
                    route.documentAction
                      ? 'Back to document details'
                      : route.returnTo?.startsWith('/vehicles/')
                        ? 'Back to vehicle documents'
                        : 'Back to documents'
                  }
                  onViewVehicle={() => navigate('Vehicles', { recordId: route.recordId })}
                />
              ) : (
                <DocumentsOverview
                  key={navigationKey}
                  permissions={session.permissions}
                  onAccessError={(e) =>
                    void run(async () => {
                      throw e;
                    })
                  }
                  onOpenDocument={(vehicleId, typeCode) =>
                    navigateTo(
                      documentPath(
                        vehicleId,
                        typeCode,
                        window.location.pathname + window.location.search,
                      ),
                    )
                  }
                />
              )}
            </Suspense>
          )}
          {page === 'Breakdowns' && (
            <Suspense fallback={<p role="status">Loading breakdowns…</p>}>
              <Breakdowns
                key={navigationKey}
                {...recordRoute('breakdowns')}
                role={session.role}
                onOpenRepair={(id) =>
                  navigateTo(
                    recordPagePath(
                      'repairs',
                      { id },
                      route.returnTo ?? window.location.pathname + window.location.search,
                    ),
                  )
                }
                vehicleId={route.view === 'new' ? route.vehicleId : undefined}
                initialReportId={route.recordId}
                onOpenVehicle={(id) => navigate('Vehicles', { recordId: id })}
                permissions={session.permissions}
                authenticated={!!session.user}
                onAccessError={(e) =>
                  void run(async () => {
                    throw e;
                  })
                }
              />
            </Suspense>
          )}
          {page === 'Repairs' && (
            <Suspense fallback={<p role="status">Loading repairs…</p>}>
              <Repairs
                key={navigationKey}
                {...recordRoute('repairs')}
                onBack={() =>
                  navigateTo(
                    recordReturnPath('repairs', route.returnTo).startsWith('/repairs')
                      ? '/breakdowns'
                      : recordReturnPath('repairs', route.returnTo),
                    true,
                  )
                }
                backLabel="Back to cases"
                vehicleId={route.view === 'new' ? route.vehicleId : undefined}
                permissions={session.permissions}
                onAccessError={(e) =>
                  void run(async () => {
                    throw e;
                  })
                }
                onOpenVehicle={(id) => {
                  navigate('Vehicles', { recordId: id });
                }}
              />
            </Suspense>
          )}
          {page === 'Maintenance' && (
            <Suspense fallback={<p role="status">Loading maintenance…</p>}>
              <Maintenance
                key={navigationKey}
                {...recordRoute('maintenance')}
                vehicleId={route.view === 'new' ? route.vehicleId : undefined}
                permissions={session.permissions}
                onAccessError={(e) =>
                  void run(async () => {
                    throw e;
                  })
                }
                onOpenVehicle={(id) => {
                  navigate('Vehicles', { recordId: id });
                }}
              />
            </Suspense>
          )}
          {page === 'Account' && <Account session={session} />}
          {page === 'Permissions' && admin && loadedPage === page && (
            <Permissions
              roles={roles}
              permissions={permissions}
              busy={busy}
              run={run}
              refresh={refresh}
              setMessage={setMessage}
            />
          )}
          {page === 'Security' && admin && loadedPage === page && (
            <Security
              loginRequired={loginRequired}
              setLoginRequired={setLoginRequired}
              busy={busy}
              run={run}
              refresh={refresh}
              setMessage={setMessage}
            />
          )}
          {page === 'Audit log' && admin && (
            <AuditLog
              key={session.user?.id}
              onAccessError={(e) =>
                void run(async () => {
                  throw e;
                })
              }
            />
          )}
        </>
      )}
    </WorkspaceLayout>
  );
}
