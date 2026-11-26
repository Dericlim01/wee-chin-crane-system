import { canViewOfficeRepairCases } from '../shared/access/case-access';
import type { Session } from './types';
import { canManageAccounts, canManageWorkers } from '../modules/staff/staff-access';
export function navigationFor(
  session: Session | null,
  reminderAccess: boolean,
  breakdownInboxAccess: boolean,
) {
  const admin = session?.user?.role === 'admin';
  const nav = [
    'Overview',
    ...(session?.permissions.includes('reports.office.read') ? ['Reports'] : []),
    ...(session?.user && session.permissions.includes('reports.own.read') ? ['My report'] : []),
    // Office staff see all jobs; workers with an account see the jobs they are assigned to.
    ...(session?.permissions.includes('app.access') &&
    (session.permissions.includes('jobs.all') ||
      (!!session.user && session.permissions.includes('jobs.own')))
      ? ['Jobs']
      : []),
    ...(session?.permissions.includes('work.all') && !session.permissions.includes('jobs.all')
      ? ['Work register']
      : []),
    ...(canManageWorkers(session) || canManageAccounts(session) ? ['Staff'] : []),
    ...(session?.permissions.includes('app.access') &&
    session.permissions.some((p) => p.startsWith('vehicles.'))
      ? ['Vehicles']
      : []),
    ...(session &&
    ['app.access', 'vehicles.read', 'documents.read'].every((p) => session.permissions.includes(p))
      ? ['Documents']
      : []),
    ...(session &&
    ['app.access', 'vehicles.read', 'maintenance.read'].every((p) =>
      session.permissions.includes(p),
    )
      ? ['Maintenance']
      : []),
    ...(session?.permissions.includes('app.access') &&
    (session.permissions.some((p) =>
      ['breakdowns.submit', 'breakdowns.own', 'breakdowns.all'].includes(p),
    ) ||
      canViewOfficeRepairCases(session.role, !!session.user, session.permissions))
      ? ['Breakdowns']
      : []),
    'Account',
    ...(admin ? ['Permissions', 'Security', 'Audit log'] : []),
  ];
  return nav;
}
const pageDescriptions: Record<string, string> = {
  'Page not found': 'This address does not match an available page.',
  Overview: 'A shared workspace for the people keeping your fleet moving.',
  Jobs: 'Daily and monthly jobs, hire dates, cranes and workers in one place.',
  Reports: 'Daily working reports and worker date ranges.',
  'My report': 'Your recorded work and precise completed time.',
  'Work register': 'Actual work, office corrections and explicit locations.',
  Staff: 'Your team, roles and sign-in access in one place.',
  Vehicles: 'Crane and vehicle records for the company office.',
  Documents: 'Current documents, missing records, and expiry dates.',
  Breakdowns: 'Report breakdowns and follow repair progress in one place.',
  Repairs: 'Office repair cases and explicit operational status.',
  Maintenance: 'Completed work, exact parts and vehicle maintenance history.',
  Permissions: 'Choose what each role can do across the workspace.',
  Security: 'Control how people enter the company workspace.',
  'Audit log': 'A record of account, permission, and security changes.',
};
export function pageDescription(page: string) {
  return pageDescriptions[page] ?? 'Your identity and current workspace access.';
}
export function pageLabel(page: string) {
  return ['Breakdowns', 'Repairs'].includes(page) ? 'Breakdowns & Repairs' : page;
}
