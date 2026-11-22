const categories = [
  { key: 'app', label: 'Workspace access' },
  { key: 'jobs', label: 'Jobs' },
  { key: 'work', label: 'Work register' },
  { key: 'workers', label: 'Staff' },
  { key: 'vehicles', label: 'Vehicles' },
  { key: 'documents', label: 'Documents' },
  { key: 'notifications', label: 'Notifications' },
  { key: 'maintenance', label: 'Maintenance' },
  { key: 'repairs', label: 'Repairs' },
  { key: 'breakdowns', label: 'Breakdowns' },
  { key: 'reports', label: 'Reports' },
  { key: 'administration', label: 'Administration' },
];

type PermissionGroup<T> = { key: string; label: string; permissions: T[] };

export function groupPermissions<T extends { name: string }>(
  permissions: readonly T[],
): PermissionGroup<T>[] {
  const groups = new Map<string, PermissionGroup<T>>();
  for (const permission of permissions) {
    const prefix = permission.name.split('.')[0];
    const key =
      prefix === 'reminders' || permission.name === 'breakdowns.notifications'
        ? 'notifications'
        : ['users', 'roles', 'settings', 'audit'].includes(prefix)
          ? 'administration'
          : prefix;
    if (!groups.has(key))
      groups.set(key, {
        key,
        label:
          categories.find((category) => category.key === key)?.label ??
          key.replace(/[-_]/g, ' ').replace(/\b\w/g, (letter) => letter.toUpperCase()),
        permissions: [],
      });
    groups.get(key)!.permissions.push(permission);
  }
  const order = new Map(categories.map((category, index) => [category.key, index]));
  return [...groups.values()]
    .sort(
      (a, b) =>
        (order.get(a.key) ?? categories.length) - (order.get(b.key) ?? categories.length) ||
        a.label.localeCompare(b.label),
    )
    .map((group) => ({
      ...group,
      permissions: group.permissions.sort((a, b) => a.name.localeCompare(b.name)),
    }));
}
