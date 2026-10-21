import express, { type Request, type Response, type NextFunction } from 'express';
import session from 'express-session';
import pgSession from 'connect-pg-simple';
import helmet from 'helmet';
import bcrypt from 'bcryptjs';
import { randomBytes, randomUUID, timingSafeEqual, createHmac } from 'node:crypto';
import { z } from 'zod';
import type { PoolClient } from 'pg';
import { pool } from './db.js';
import { config } from './config.js';
import { userInput, userUpdate } from './validation.js';
import { HttpError, type User, type Identity } from './access.js';
import { installBreakdownRoutes } from './breakdowns.js';
import { installWorkRoutes } from './work.js';
import { installReportRoutes } from './reports.js';
import { installJobRoutes } from './jobs.js';
import { installVehicleRoutes } from './vehicles.js';
import { installRepairRoutes } from './repairs.js';
import { installMaintenanceRoutes } from './maintenance.js';
import { installDocumentRoutes } from './documents.js';
import { installReminderRoutes,type Clock } from './reminders.js';

declare module 'express-session' { interface SessionData { userId?: string; version?: number; csrf?: string } }
const safeUser = (u: User) => ({ id: u.id, username: u.username, displayName: u.display_name, role: u.role, active: u.active });
export function createApp({clock=()=>new Date()}:{clock?:Clock}={}) {
  const cfg = config();
  const app = express();
  app.disable('x-powered-by');
  if (cfg.production) app.set('trust proxy', 1); // API has no published port; Nginx is the single trusted hop.
  app.use(helmet());
  app.use(express.json({ limit: '16kb' }));
  app.use('/api', (_req,res,next) => { res.set('Cache-Control','no-store'); next(); });
  app.get('/api/health', async (_req,res) => { await pool.query('SELECT 1'); res.json({ status: 'ok' }); });
  const store = new (pgSession(session))({ pool, pruneSessionInterval: false });
  app.use(session({ store, name: 'fleet.sid', secret: cfg.secret, resave: false, saveUninitialized: false, rolling: true,
    cookie: { httpOnly: true, sameSite: 'lax', secure: cfg.production, maxAge: 8 * 60 * 60 * 1000 } }));
  app.use('/api', (req,res,next) => {
    if (!req.session.csrf) req.session.csrf = randomBytes(32).toString('hex');
    if (['GET','HEAD','OPTIONS'].includes(req.method)) return next();
    const token = req.get('X-CSRF-Token') ?? '';
    const expected = req.session.csrf;
    if (req.get('Origin') !== cfg.origin || Buffer.byteLength(token) !== Buffer.byteLength(expected) ||
      !timingSafeEqual(Buffer.from(token),Buffer.from(expected))) return res.status(403).json({ error: 'Invalid security token. Refresh and try again.' });
    next();
  });
  async function identity(req: Request, db: Pick<PoolClient,'query'> = pool): Promise<Identity> {
    let user: User | null = null;
    if (req.session.userId) {
      const found = (await db.query('SELECT id,username,display_name,role,active,session_version FROM users WHERE id=$1',[req.session.userId])).rows[0];
      if (!found?.active || found.session_version !== req.session.version) {
        await new Promise<void>((resolve,reject) => req.session.destroy(e => e ? reject(e) : resolve()));
        throw new HttpError(401,'Session expired. Sign in again.');
      }
      user = found;
    }
    const loginRequired = (await db.query('SELECT login_required FROM security_settings WHERE id=1')).rows[0].login_required;
    const role = user?.role ?? 'guest';
    const permissions = (await db.query('SELECT permission FROM role_permissions WHERE role=$1',[role])).rows.map(r => r.permission);
    return { user,role,permissions,loginRequired };
  }
  async function requirePermission(req: Request, permission: string, admin = false, db: Pick<PoolClient,'query'> = pool) {
    const actor = await identity(req,db);
    if (!actor.user && (actor.loginRequired || admin)) throw new HttpError(401,'Sign in to continue.');
    if ((admin && actor.role !== 'admin') || !actor.permissions.includes(permission)) throw new HttpError(403,'You do not have permission for this action.');
    return actor;
  }
  async function audit(db: Pick<PoolClient,'query'>, actor: Identity, action: string, target: string | null = null, details: object = {}) {
    await db.query('INSERT INTO audit_log(actor_type,actor_id,action,target,details) VALUES($1,$2,$3,$4,$5)',[actor.user ? 'user' : 'guest',actor.user?.id ?? null,action,target,JSON.stringify(details)]);
  }
  // All admin mutations share a transaction lock, including a fresh authorization check.
  // This serializes concurrent demotions and prevents two admins removing each other.
  async function adminChange(req: Request, permission: string, work: (db: PoolClient, actor: Identity) => Promise<unknown>) {
    const db = await pool.connect();
    try {
      await db.query('BEGIN'); await db.query('SELECT pg_advisory_xact_lock(842092)');
      const actor = await requirePermission(req,permission,true,db);
      const result = await work(db,actor);
      await db.query('COMMIT'); return result;
    } catch(e) { await db.query('ROLLBACK'); throw e; } finally { db.release(); }
  }
  app.get('/api/session', async (req,res) => {
    const actor = await identity(req);
    res.json({ user: actor.user ? safeUser(actor.user) : null, role: actor.role, permissions: actor.permissions,
      loginRequired: actor.loginRequired, csrfToken: req.session.csrf });
  });
  const dummyHash = bcrypt.hashSync(randomBytes(32).toString('hex'),12);
  app.post('/api/login', async (req,res) => {
    const { username,password } = z.object({ username: z.string().trim().toLowerCase().max(50), password: z.string().max(200) }).strict().parse(req.body);
    const keys = [`ip:${req.ip}`,`account:${username}`].map(v => createHmac('sha256',cfg.secret).update(v).digest('hex'));
    // Persistent limits survive restarts and are atomic across processes.
    for (const key of keys) {
      const counter = (await pool.query(`INSERT INTO login_attempts(key,attempts,expires_at) VALUES($1,1,now()+interval '15 minutes')
        ON CONFLICT(key) DO UPDATE SET attempts=CASE WHEN login_attempts.expires_at < now() THEN 1 ELSE login_attempts.attempts+1 END,
        expires_at=CASE WHEN login_attempts.expires_at < now() THEN now()+interval '15 minutes' ELSE login_attempts.expires_at END RETURNING attempts`,[key])).rows[0];
      if (counter.attempts > 10) { res.set('Retry-After','900'); throw new HttpError(429,'Too many sign-in attempts. Try again later.'); }
    }
    const user = (await pool.query('SELECT * FROM users WHERE username=$1',[username])).rows[0];
    const valid = await bcrypt.compare(password,user?.password_hash ?? dummyHash);
    if (!user?.active || !valid) throw new HttpError(401,'Invalid username or password.');
    await new Promise<void>((resolve,reject) => req.session.regenerate(e => e ? reject(e) : resolve()));
    req.session.userId = user.id; req.session.version = user.session_version; req.session.csrf = randomBytes(32).toString('hex');
    await audit(pool,{user,role:user.role,permissions:[],loginRequired:true},'account.login',user.id);
    res.json({ ok: true });
  });
  app.post('/api/logout', async (req,res) => {
    const actor = await identity(req);
    await audit(pool,actor,'account.logout');
    await new Promise<void>((resolve,reject) => req.session.destroy(e => e ? reject(e) : resolve()));
    res.clearCookie('fleet.sid',{ httpOnly:true,sameSite:'lax',secure:cfg.production }); res.json({ ok: true });
  });
  app.get('/api/workspace', async (req,res) => {
    const actor = await requirePermission(req,'app.access');
    if (!actor.user) await audit(pool,actor,'guest.workspace.access');
    res.json({ company: 'Wee Chin', phase: 4, increment: 'A', businessTimezone: 'Asia/Kuala_Lumpur' });
  });
  app.get('/api/admin/users', async (req,res) => {
    await requirePermission(req,'users.manage',true);
    res.json((await pool.query('SELECT id,username,display_name,role,active FROM users ORDER BY username')).rows.map(safeUser));
  });
  app.post('/api/admin/users', async (req,res) => {
    await requirePermission(req,'users.manage',true);
    const data = userInput.parse(req.body); const hash = await bcrypt.hash(data.password,12);
    const result = await adminChange(req,'users.manage',async (db,actor) => {
      const id = randomUUID();
      await db.query('INSERT INTO users(id,username,display_name,password_hash,role) VALUES($1,$2,$3,$4,$5)',[id,data.username,data.displayName,hash,data.role]);
      await audit(db,actor,'account.created',id,{ username:data.username,role:data.role }); return { id };
    }); res.status(201).json(result);
  });
  app.patch('/api/admin/users/:id', async (req,res) => {
    await requirePermission(req,'users.manage',true);
    const id = z.uuid().parse(req.params.id); const data = userUpdate.parse(req.body);
    const hash = data.password ? await bcrypt.hash(data.password,12) : null;
    res.json(await adminChange(req,'users.manage',async (db,actor) => {
      const old = (await db.query('SELECT * FROM users WHERE id=$1 FOR UPDATE',[id])).rows[0];
      if (!old) throw new HttpError(404,'Account not found.');
      if (old.active && old.role === 'admin' && (!data.active || data.role !== 'admin') &&
        Number((await db.query("SELECT count(*) FROM users WHERE active AND role='admin'")).rows[0].count) <= 1)
        throw new HttpError(409,'The final active administrator must remain active and an admin.');
      await db.query(`UPDATE users SET display_name=$2,role=$3,active=$4,password_hash=COALESCE($5,password_hash),
        session_version=session_version+CASE WHEN $5::text IS NOT NULL OR active<>$4 OR role<>$3 THEN 1 ELSE 0 END WHERE id=$1`,[id,data.displayName,data.role,data.active,hash]);
      await audit(db,actor,'account.updated',id,{ before:{role:old.role,active:old.active,displayName:old.display_name}, after:{role:data.role,active:data.active,displayName:data.displayName},passwordReset:!!hash });
      return { ok:true };
    }));
  });
  app.get('/api/admin/roles', async (req,res) => {
    await requirePermission(req,'roles.manage',true);
    res.json({ permissions:(await pool.query('SELECT * FROM permissions ORDER BY name')).rows,
      roles:(await pool.query("SELECT r.name,COALESCE(array_agg(rp.permission ORDER BY rp.permission) FILTER(WHERE rp.permission IS NOT NULL),'{}') AS permissions FROM roles r LEFT JOIN role_permissions rp ON rp.role=r.name GROUP BY r.name ORDER BY r.name")).rows });
  });
  app.put('/api/admin/roles/:role', async (req,res) => {
    res.json(await adminChange(req,'roles.manage',async (db,actor) => {
      const role = z.enum(['supervisor','clerk','worker','guest']).parse(req.params.role);
      const { permissions } = z.object({ permissions: z.array(z.string().max(60)).max(100) }).strict().parse(req.body);
      const known = (await db.query('SELECT name FROM permissions')).rows.map(p=>p.name);
      if (permissions.some(p => !known.includes(p))) throw new HttpError(400,'Unknown permission.');
      if (permissions.some(p => ['users.manage','roles.manage','settings.manage','audit.read'].includes(p))) throw new HttpError(400,'Admin permissions are reserved for authenticated administrators.');
      const before = (await db.query('SELECT permission FROM role_permissions WHERE role=$1',[role])).rows.map(p=>p.permission);
      await db.query('DELETE FROM role_permissions WHERE role=$1',[role]);
      for (const p of new Set(permissions)) await db.query('INSERT INTO role_permissions VALUES($1,$2)',[role,p]);
      await audit(db,actor,'permissions.updated',role,{before,after:permissions}); return { ok:true };
    }));
  });
  app.get('/api/admin/settings', async (req,res) => {
    await requirePermission(req,'settings.manage',true);
    res.json({loginRequired:(await pool.query('SELECT login_required FROM security_settings WHERE id=1')).rows[0].login_required});
  });
  app.put('/api/admin/settings', async (req,res) => {
    res.json(await adminChange(req,'settings.manage',async (db,actor) => {
      const data = z.object({loginRequired:z.boolean()}).strict().parse(req.body);
      const before = (await db.query('SELECT login_required FROM security_settings WHERE id=1')).rows[0].login_required;
      await db.query('UPDATE security_settings SET login_required=$1 WHERE id=1',[data.loginRequired]);
      await audit(db,actor,'security.login_requirement.updated',null,{before,after:data.loginRequired}); return {ok:true};
    }));
  });
  app.get('/api/admin/audit', async (req,res) => {
    await requirePermission(req,'audit.read',true);
    res.json((await pool.query('SELECT a.*,u.username AS actor_username FROM audit_log a LEFT JOIN users u ON u.id=a.actor_id ORDER BY a.id DESC LIMIT 200')).rows);
  });
  installJobRoutes(app,{requirePermission,audit});
  installWorkRoutes(app,{requirePermission,audit},clock);
  installReportRoutes(app,{requirePermission},clock);
  installBreakdownRoutes(app,{requirePermission,audit},clock);
  installVehicleRoutes(app,{ requirePermission, audit });
  installRepairRoutes(app,{ requirePermission, audit },clock);
  installMaintenanceRoutes(app,{ requirePermission, audit },clock);
  installDocumentRoutes(app,{ requirePermission, audit });
  installReminderRoutes(app,{ requirePermission, audit },clock);
  app.use('/api', (_req,res) => res.status(404).json({error:'Endpoint not found.'}));
  app.use((err: unknown,_req: Request,res: Response,_next: NextFunction) => {
    if (err instanceof z.ZodError) return res.status(400).json({error:'Invalid input.',fields:err.issues.map(i=>({field:i.path.join('.'),message:i.message}))});
    if (err instanceof HttpError) return res.status(err.status).json({error:err.message});
    const code = (err as {code?:string})?.code;
    if (code === '23505') {
      const constraint = (err as {constraint?:string}).constraint;
      if (constraint === 'document_one_current' || constraint === 'document_terms_previous_term_id_key') return res.status(409).json({error:'This document changed. Reload the current record before trying again.'});
      const field = constraint === 'vehicles_asset_code_unique' ? 'assetCode' : constraint === 'vehicles_registration_unique' ? 'registrationNumber' : null;
      if (field) return res.status(409).json({error:`This ${field === 'assetCode' ? 'asset code' : 'registration number'} is already used by an active or archived vehicle.`,fields:[{field,message:'Already in use.'}]});
      return res.status(409).json({error:'This username is already in use.'});
    }
    if ((err as {type?:string})?.type === 'entity.parse.failed') return res.status(400).json({error:'Invalid JSON.'});
    if ((err as {type?:string})?.type === 'entity.too.large') return res.status(413).json({error:'Request too large.'});
    console.error('Request failed', { code: code ?? 'internal' }); // Never log request bodies or session data.
    res.status(500).json({error:'Unable to complete the request.'});
  });
  return app;
}
