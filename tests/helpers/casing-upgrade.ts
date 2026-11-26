// Upgrade tests still compare every column; only the explicit casing migration's
// fields have different expected values after upgrading to the current release.
export function expectedCasingRows<Row extends Record<string, unknown>>(
  table: string,
  rows: Row[],
): Row[] {
  return rows.map((row) => {
    const expected = { ...row };
    const fields =
      table === 'vehicles'
        ? ['registration_number', 'brand']
        : table === 'document_types'
          ? ['name']
          : table === 'maintenance_parts'
            ? ['brand']
            : [];
    for (const field of fields)
      if (typeof expected[field] === 'string')
        (expected as Record<string, unknown>)[field] = expected[field].toUpperCase();
    if (table === 'users' && typeof expected.username === 'string')
      (expected as Record<string, unknown>).username = expected.username.trim().toLowerCase();
    return expected;
  });
}
