export const adminOnlyPermissions = new Set([
  'users.manage',
  'roles.manage',
  'settings.manage',
  'audit.read',
]);
export const roleOrder = ['admin', 'supervisor', 'clerk', 'worker', 'guest'];
export const roleSummaries: Record<string, { title: string; description: string }> = {
  admin: {
    title: 'Administrator',
    description: 'Full access to the workspace, including system and user management.',
  },
  supervisor: {
    title: 'Supervisor',
    description:
      'Coordinates office operations and manages clerks and workers within granted access.',
  },
  clerk: {
    title: 'Clerk',
    description: 'Manages day-to-day office records and workers within granted access.',
  },
  worker: {
    title: 'Worker',
    description: 'Views assigned jobs and records their own work within granted access.',
  },
  guest: {
    title: 'Guest',
    description: 'Shared workspace access when guest viewing is enabled by an administrator.',
  },
};
export const groupDescriptions: Record<string, string> = {
  app: 'Access to the company workspace.',
  jobs: 'Manage office jobs and job information.',
  work: 'Manage and record work progress.',
  workers: 'Manage staff profiles and sign-in access.',
  vehicles: 'Manage company cranes and vehicles.',
  documents: 'Manage current documents and renewals.',
  notifications: 'Review expiry reminders and breakdown alerts.',
  maintenance: 'Record completed maintenance and parts.',
  repairs: 'Manage repair cases and their progress.',
  breakdowns: 'Report breakdowns and review submitted cases.',
  reports: 'View working reports and export records.',
  administration: 'Manage accounts, security and audit access.',
};

export function samePermissions(left: readonly string[], right: readonly string[]) {
  return JSON.stringify([...left].sort()) === JSON.stringify([...right].sort());
}
