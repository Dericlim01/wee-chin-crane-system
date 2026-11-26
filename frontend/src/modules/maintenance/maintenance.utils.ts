export const categories = {
  service: 'Service',
  repair: 'Repair',
  inspection: 'Inspection',
  other: 'Other',
};

export function fieldLabel(key: string): string {
  const labels: Record<string, string> = {
    maintenanceDate: 'Maintenance date',
    category: 'Category',
    summary: 'Work summary',
    workshop: 'Workshop',
    odometerKm: 'Odometer (km)',
    operatingHours: 'Operating hours',
    notes: 'Notes',
    parts: 'Parts used',
    voidedAt: 'Voided at',
    voidedBy: 'Voided by',
    voidReason: 'Void reason',
    name: 'Part name',
    brand: 'Brand',
    partNumber: 'Model / part number',
    quantity: 'Quantity',
    unit: 'Unit',
  };
  const match = key.match(/^parts\.(\d+)\.(.+)$/);
  return match
    ? `Part line ${Number(match[1]) + 1} · ${labels[match[2]] || match[2]}`
    : labels[key] || key;
}

export const date = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}`;

export const timestamp = (d: string) =>
  new Date(d).toLocaleString('en-MY', { timeZone: 'Asia/Kuala_Lumpur' });
