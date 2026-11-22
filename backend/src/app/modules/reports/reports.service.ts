// Quote every field. Leading whitespace must not conceal spreadsheet formulas.
export function csvCell(value: unknown): string {
  let text = String(value ?? '');
  if (/^\s*[=+@-]/u.test(text) || /^[\t\r\n]/u.test(text)) text = "'" + text;
  return '"' + text.replaceAll('"', '""') + '"';
}

export function csv(rows: any[], at: string) {
  const columns = [
    'business_date',
    'timezone',
    'session_id',
    'worker_code',
    'worker_name',
    'job_reference',
    'job_title',
    'vehicle_asset_code',
    'registration',
    'planned_site',
    'initial_actual_site',
    'applicable_actual_location',
    'location_recorded_at_utc',
    'actual_start_utc',
    'actual_end_utc',
    'segment_start_utc',
    'segment_end_utc',
    'completed_seconds',
    'provisional_seconds',
    'state',
    'recorded_by',
    'response_at_utc',
  ];
  const lines = rows.map((r) =>
    [
      r.date,
      'Asia/Kuala_Lumpur',
      r.sessionId,
      r.worker.code,
      r.worker.displayName,
      r.jobReference,
      r.jobTitle,
      r.vehicle.assetCode,
      r.vehicle.registrationNumber,
      r.plannedSite,
      r.initialSite,
      r.actualSite,
      r.locationRecordedAt,
      r.actualStart,
      r.actualEnd,
      r.segmentStart,
      r.segmentEnd,
      r.completedSeconds,
      r.provisionalSeconds,
      r.running ? 'running' : 'completed',
      r.recordedAs,
      at,
    ]
      .map(csvCell)
      .join(','),
  );
  return (
    '\uFEFF' +
    columns.map(csvCell).join(',') +
    '\r\n' +
    lines.join('\r\n') +
    (lines.length ? '\r\n' : '')
  );
}
