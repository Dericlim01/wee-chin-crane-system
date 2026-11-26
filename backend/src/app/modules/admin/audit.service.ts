import type { z } from 'zod';
import { pool } from '../../../database/pool.js';
import type { auditQuery } from './admin.schemas.js';

const targetKind = `CASE split_part(a.action,'.',1)
  WHEN 'account' THEN 'accounts' WHEN 'permissions' THEN 'permissions'
  WHEN 'security' THEN 'security' WHEN 'guest' THEN 'security' WHEN 'admin' THEN 'security'
  WHEN 'job' THEN 'jobs' WHEN 'vehicle' THEN 'vehicles' WHEN 'document' THEN 'documents'
  WHEN 'worker' THEN 'staff' WHEN 'staff' THEN 'staff' WHEN 'work' THEN 'work'
  WHEN 'maintenance' THEN 'maintenance' WHEN 'repair' THEN 'repairs'
  WHEN 'breakdown' THEN 'breakdowns' ELSE 'other' END`;

export async function auditPage(query: z.infer<typeof auditQuery>) {
  const columns = {
    createdAt: 'created_at',
    actor: 'actor_label',
    action: 'action',
    target: 'target',
  };
  // Page, matching totals and filter options share one database snapshot.
  const result = await pool.query(
    `WITH entries AS (
      SELECT a.*,u.username AS actor_username,
        CASE WHEN a.actor_type='guest' THEN 'Guest (individual unknown)' ELSE COALESCE(u.username,'System') END AS actor_label,
        ${targetKind} AS target_kind
      FROM audit_log a LEFT JOIN users u ON u.id=a.actor_id
    ), filtered AS (
      SELECT * FROM entries WHERE
        ($1='' OR strpos(lower(concat_ws(' ',actor_label,action,target,details::text)),lower($1))>0)
        AND ($2='' OR action=$2) AND ($3='' OR target_kind=$3)
        AND ($4::date IS NULL OR created_at>=($4::date::timestamp AT TIME ZONE 'Asia/Kuala_Lumpur'))
        AND ($5::date IS NULL OR created_at<(($5::date+1)::timestamp AT TIME ZONE 'Asia/Kuala_Lumpur'))
    )
    SELECT count(*)::int AS total,
      json_build_object('total',count(*)::int,
        'accounts',count(*) FILTER(WHERE target_kind='accounts')::int,
        'permissions',count(*) FILTER(WHERE target_kind='permissions')::int,
        'security',count(*) FILTER(WHERE target_kind='security')::int) AS summary,
      COALESCE((SELECT json_agg(entry) FROM (
        SELECT id::text AS id,created_at,actor_type,actor_id,action,target,details,actor_username
        FROM filtered ORDER BY filtered.${columns[query.sort]} ${query.direction} NULLS LAST,filtered.id ${query.direction}
        LIMIT $6 OFFSET $7
      ) entry),'[]') AS items,
      COALESCE((SELECT json_agg(action ORDER BY action) FROM (SELECT DISTINCT action FROM entries) actions),'[]') AS actions,
      COALESCE((SELECT json_agg(target_kind ORDER BY target_kind) FROM (SELECT DISTINCT target_kind FROM entries) targets),'[]') AS targetTypes
    FROM filtered`,
    [
      query.search,
      query.action,
      query.targetType,
      query.from ?? null,
      query.to ?? null,
      query.pageSize,
      (query.page - 1) * query.pageSize,
    ],
  );
  return { ...result.rows[0], page: query.page, pageSize: query.pageSize };
}
