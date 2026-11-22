const uppercase = new Set(['registrationNumber', 'brand', 'typeCode']);
const lowercase = new Set(['username', 'actor_username', 'role']);

export function fieldCasing(field: string, value: string) {
  if (uppercase.has(field)) return value.toUpperCase();
  if (lowercase.has(field)) return value.toLowerCase();
  return value;
}

// Apply the same display rules to current records and saved assignment snapshots.
// Names, passwords and other free text keep their original casing.
export function recordCasing(value: unknown, field = ''): unknown {
  if (typeof value === 'string') return fieldCasing(field, value);
  if (Array.isArray(value)) return value.map((item) => recordCasing(item, field));
  if (value && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value).map(([key, item]) => [
        key,
        recordCasing(item, key === 'before' || key === 'after' ? field : key),
      ]),
    );
  }
  return value;
}
