export const reminderKinds = ['due_14', 'due_7', 'expires_today', 'expired'] as const;

// The same SQL predicate is used for inbox, count, sharing and read-state writes.
export const milestone = `CASE WHEN d.expiry_date<$1::date THEN 'expired' WHEN d.expiry_date=$1::date THEN 'expires_today' WHEN d.expiry_date<=$1::date+7 THEN 'due_7' WHEN d.expiry_date<=$1::date+14 THEN 'due_14' ELSE NULL END`;

export const joins = `FROM expiry_reminders r JOIN document_terms d ON d.id=r.term_id JOIN vehicles v ON v.id=d.vehicle_id JOIN vehicle_document_settings s ON s.vehicle_id=d.vehicle_id AND s.type_code=d.type_code JOIN document_types t ON t.code=d.type_code`;

export const eligible = `r.active AND d.is_current AND r.expiry_revision=d.expiry_revision AND s.applicability='required' AND v.archived_at IS NULL AND r.kind=(${milestone})`;
