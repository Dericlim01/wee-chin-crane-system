// Old repair-read grants also exist on worker/guest roles. They do not grant office case access.
export function canViewOfficeRepairCases(
  role: string,
  authenticated: boolean,
  permissions: string[],
) {
  return (
    ['vehicles.read', 'repairs.read'].every((p) => permissions.includes(p)) &&
    (permissions.includes('breakdowns.all') ||
      (authenticated && ['admin', 'supervisor', 'clerk'].includes(role)))
  );
}
