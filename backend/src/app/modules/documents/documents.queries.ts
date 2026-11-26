// Explicit DATE casts prevent pg's default date parser converting calendar dates into JS Date.
export const termSelect = `id,vehicle_id AS "vehicleId",type_code AS "typeCode",document_number AS "documentNumber",issue_date::text AS "issueDate",expiry_date::text AS "expiryDate",notes,is_current AS "isCurrent",previous_term_id AS "previousTermId",version,created_at AS "createdAt",updated_at AS "updatedAt",created_by AS "createdBy",updated_by AS "updatedBy"`;

// Both the register and its summary use the same Malaysia business date ($1).
export const documentStatusSql = `CASE WHEN s.applicability IS NULL THEN 'not_configured' WHEN s.applicability='not_applicable' THEN 'not_applicable' WHEN d.id IS NULL THEN 'missing' WHEN d.expiry_date<$1::date THEN 'expired' WHEN d.expiry_date=$1::date THEN 'expires_today' WHEN d.expiry_date<=$1::date+7 THEN 'due_7' WHEN d.expiry_date<=$1::date+14 THEN 'due_14' ELSE 'valid' END`;
