import type { Session } from '../../app/types';

const roleHierarchy: Record<string, readonly string[]> = {
  admin: ['worker', 'clerk', 'supervisor', 'admin'],
  supervisor: ['worker', 'clerk'],
  clerk: ['worker'],
};

export function staffRoles(session: Session | null) {
  return session?.user ? (roleHierarchy[session.user.role] ?? []) : [];
}

export function canManageWorkers(session: Session | null) {
  return !!session?.permissions.includes('workers.manage') && staffRoles(session).length > 0;
}

export function canManageAccounts(session: Session | null) {
  return (
    staffRoles(session).length > 0 &&
    !!session?.permissions.includes(
      session.user?.role === 'admin' ? 'users.manage' : 'workers.manage',
    )
  );
}
