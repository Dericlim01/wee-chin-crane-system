import { randomUUID } from 'node:crypto';
import type { PoolClient } from 'pg';

type DB = Pick<PoolClient, 'query'>;

export type NotificationKind =
  | 'document_expiry'
  | 'job_created'
  | 'job_assigned'
  | 'breakdown_reported';

/** What the bell should open: a page plus the record it is about. */
export type NotificationTarget =
  | { page: 'Jobs'; recordId: string }
  | { page: 'Breakdowns'; recordId: string }
  | { page: 'Documents'; vehicleId: string; documentType: string };

/** Active accounts whose role has every listed permission. */
const recipientsWith = (permissions: string[]) =>
  `SELECT u.id FROM users u WHERE u.active AND (SELECT count(*) FROM role_permissions rp WHERE rp.role=u.role AND rp.permission=ANY('{${permissions.join(',')}}'::text[]))=${permissions.length}`;

async function send(
  db: DB,
  recipientsSql: string,
  params: unknown[],
  n: {
    kind: NotificationKind;
    title: string;
    body: string;
    target: NotificationTarget;
    dedupeKey: string;
  },
) {
  // gen_random_uuid() is not assumed to exist; ids come from Node, one per recipient.
  const recipients = (await db.query(recipientsSql, params)).rows as { id: string }[];
  for (const { id } of recipients)
    await db.query(
      'INSERT INTO notifications(id,user_id,kind,title,body,target,dedupe_key) VALUES($1,$2,$3,$4,$5,$6,$7) ON CONFLICT(user_id,dedupe_key) DO NOTHING',
      [randomUUID(), id, n.kind, n.title, n.body, JSON.stringify(n.target), n.dedupeKey],
    );
}

const malaysiaTime = (value: string | Date) =>
  new Date(value).toLocaleString('en-GB', {
    timeZone: 'Asia/Kuala_Lumpur',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  });

type JobFacts = {
  id: string;
  reference: string;
  title: string;
  site: string;
  plannedStart: string | Date;
  state: string;
};

/** Office staff who see all jobs hear about every new job, except the person who created it. */
export async function notifyJobCreated(db: DB, job: JobFacts, actorUserId: string | null) {
  await send(
    db,
    `${recipientsWith(['jobs.all'])} AND ($1::uuid IS NULL OR u.id<>$1)`,
    [actorUserId],
    {
      kind: 'job_created',
      title: `New job ${job.reference}: ${job.title}`,
      body: `${job.site} · starts ${malaysiaTime(job.plannedStart)}`,
      target: { page: 'Jobs', recordId: job.id },
      dedupeKey: `job_created:${job.id}`,
    },
  );
}

/**
 * Workers with an account hear when they are assigned to a scheduled job (draft jobs are not
 * visible to workers). Each worker is told once per job.
 */
export async function notifyJobAssigned(db: DB, job: JobFacts) {
  if (job.state !== 'scheduled') return;
  await send(
    db,
    `SELECT w.account_id AS id FROM job_workers jw JOIN worker_profiles w ON w.id=jw.worker_id JOIN users u ON u.id=w.account_id WHERE jw.job_id=$1 AND u.active AND w.active`,
    [job.id],
    {
      kind: 'job_assigned',
      title: `You are assigned to ${job.reference}: ${job.title}`,
      body: `${job.site} · starts ${malaysiaTime(job.plannedStart)}`,
      target: { page: 'Jobs', recordId: job.id },
      dedupeKey: `job_assigned:${job.id}`,
    },
  );
}

/** Office staff who handle the breakdown inbox hear about every reported crane breakdown. */
export async function notifyBreakdownReported(db: DB, reportId: string, reporterId: string | null) {
  const report = (
    await db.query(
      `SELECT b.reference,b.problem_summary AS "problem",b.site,COALESCE(v.registration_number,v.asset_code) AS vehicle FROM breakdown_reports b JOIN vehicles v ON v.id=b.vehicle_id WHERE b.id=$1`,
      [reportId],
    )
  ).rows[0] as { reference: string; problem: string; site: string; vehicle: string } | undefined;
  if (!report) return;
  await send(
    db,
    `${recipientsWith(['breakdowns.notifications', 'breakdowns.all'])} AND ($1::uuid IS NULL OR u.id<>$1)`,
    [reporterId],
    {
      kind: 'breakdown_reported',
      title: `Breakdown reported: ${report.vehicle}`,
      body: `${report.reference} · ${report.problem.slice(0, 160)} · ${report.site}`,
      target: { page: 'Breakdowns', recordId: reportId },
      dedupeKey: `breakdown:${reportId}`,
    },
  );
}

const documentPermissions = ['vehicles.read', 'documents.read', 'reminders.read'];

/**
 * Crane documents expiring soon. Raised when the user checks notifications, so no scheduler is
 * needed: one notice when a document enters the 14-day window, then one each day once it is
 * within 7 days (the date is part of the key, so each day is sent at most once).
 */
export async function raiseDocumentExpiry(db: DB, userId: string, today: string) {
  const allowed = (await db.query(`${recipientsWith(documentPermissions)} AND u.id=$1`, [userId]))
    .rowCount;
  if (!allowed) return;
  const due = (
    await db.query(
      `SELECT d.id,d.expiry_revision AS revision,d.vehicle_id AS "vehicleId",d.type_code AS "typeCode",t.name AS "typeName",COALESCE(v.registration_number,v.asset_code) AS vehicle,to_char(d.expiry_date,'DD/MM/YYYY') AS "expiry",(d.expiry_date-$1::date) AS days
       FROM document_terms d
       JOIN vehicles v ON v.id=d.vehicle_id
       JOIN vehicle_document_settings s ON s.vehicle_id=d.vehicle_id AND s.type_code=d.type_code
       JOIN document_types t ON t.code=d.type_code
       WHERE d.is_current AND s.applicability='required' AND v.archived_at IS NULL
         AND d.expiry_date BETWEEN $1::date AND $1::date+14`,
      [today],
    )
  ).rows as {
    id: string;
    revision: number;
    vehicleId: string;
    typeCode: string;
    typeName: string;
    vehicle: string;
    expiry: string;
    days: number;
  }[];
  for (const d of due) {
    const when =
      d.days === 0
        ? 'expires today'
        : d.days === 1
          ? 'expires tomorrow'
          : `expires in ${d.days} days`;
    await db.query(
      'INSERT INTO notifications(id,user_id,kind,title,body,target,dedupe_key) VALUES($1,$2,$3,$4,$5,$6,$7) ON CONFLICT(user_id,dedupe_key) DO NOTHING',
      [
        randomUUID(),
        userId,
        'document_expiry',
        `${d.vehicle} ${d.typeName} ${when}`,
        `Expiry date ${d.expiry}. Renew it before it lapses.`,
        JSON.stringify({ page: 'Documents', vehicleId: d.vehicleId, documentType: d.typeCode }),
        d.days <= 7
          ? `document:${d.id}:${d.revision}:${today}`
          : `document:${d.id}:${d.revision}:due14`,
      ],
    );
  }
}
