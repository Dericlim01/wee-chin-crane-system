// Upgrade tests check that later migrations leave existing permission rows and grants untouched.
// Permissions introduced by those later migrations are new rows, not changes, so they are left
// out of that comparison. Add the prefix of any newly introduced permission family here.
const introducedLater = ['jobs.prices.'];

export function withoutLaterPermissions<Row extends Record<string, unknown>>(
  table: string,
  rows: Row[],
): Row[] {
  const column =
    table === 'permissions' ? 'name' : table === 'role_permissions' ? 'permission' : null;
  if (!column) return rows;
  return rows.filter(
    (row) => !introducedLater.some((prefix) => String(row[column]).startsWith(prefix)),
  );
}
