export const joins =
  'FROM breakdown_reports b JOIN vehicles v ON v.id=b.vehicle_id LEFT JOIN users u ON u.id=b.reporter_id LEFT JOIN repair_cases r ON r.id=b.repair_id';
