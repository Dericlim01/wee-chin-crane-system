import bcrypt from 'bcryptjs';
import type { Express } from 'express';
import { createHmac, randomBytes } from 'node:crypto';
import { z } from 'zod';
import type { AppConfig } from '../../../config/environment.js';
import { pool } from '../../../database/pool.js';
import { HttpError } from '../../../shared/access.js';
import { audit } from '../../../shared/audit.js';
import { safeUser } from './auth.presenter.js';
import { identity, requirePermission } from './auth.service.js';
import { DEFAULT_SESSION_MS, REMEMBERED_SESSION_MS } from '../../middleware/session-lifetime.js';
export function installAuthRoutes(app: Express, cfg: AppConfig) {
  app.get('/api/session', async (req, res) => {
    const actor = await identity(req);
    res.json({
      user: actor.user ? safeUser(actor.user) : null,
      role: actor.role,
      permissions: actor.permissions,
      loginRequired: actor.loginRequired,
      csrfToken: req.session.csrf,
    });
  });
  const dummyHash = bcrypt.hashSync(randomBytes(32).toString('hex'), 12);
  app.post('/api/login', async (req, res) => {
    const { username, password, rememberMe } = z
      .object({
        username: z.string().trim().toLowerCase().max(50),
        password: z.string().max(200),
        rememberMe: z.boolean().default(false),
      })
      .strict()
      .parse(req.body);
    const keys = [`ip:${req.ip}`, `account:${username}`].map((v) =>
      createHmac('sha256', cfg.secret).update(v).digest('hex'),
    );
    // Persistent limits survive restarts and are atomic across processes.
    for (const key of keys) {
      const counter = (
        await pool.query(
          `INSERT INTO login_attempts(key,attempts,expires_at) VALUES($1,1,now()+interval '15 minutes')
        ON CONFLICT(key) DO UPDATE SET attempts=CASE WHEN login_attempts.expires_at < now() THEN 1 ELSE login_attempts.attempts+1 END,
        expires_at=CASE WHEN login_attempts.expires_at < now() THEN now()+interval '15 minutes' ELSE login_attempts.expires_at END RETURNING attempts`,
          [key],
        )
      ).rows[0];
      if (counter.attempts > 10) {
        res.set('Retry-After', '900');
        throw new HttpError(429, 'Too many sign-in attempts. Try again later.');
      }
    }
    const user = (await pool.query('SELECT * FROM users WHERE username=$1', [username])).rows[0];
    const valid = await bcrypt.compare(password, user?.password_hash ?? dummyHash);
    if (!user?.active || !valid) throw new HttpError(401, 'Invalid username or password.');
    await new Promise<void>((resolve, reject) =>
      req.session.regenerate((e) => (e ? reject(e) : resolve())),
    );
    req.session.userId = user.id;
    req.session.version = user.session_version;
    req.session.csrf = randomBytes(32).toString('hex');
    req.session.cookie.maxAge = rememberMe ? REMEMBERED_SESSION_MS : DEFAULT_SESSION_MS;
    if (rememberMe) req.session.rememberUntil = Date.now() + REMEMBERED_SESSION_MS;
    await audit(
      pool,
      { user, role: user.role, permissions: [], loginRequired: true },
      'account.login',
      user.id,
    );
    res.json({ ok: true });
  });
  app.post('/api/logout', async (req, res) => {
    const actor = await identity(req);
    await audit(pool, actor, 'account.logout');
    await new Promise<void>((resolve, reject) =>
      req.session.destroy((e) => (e ? reject(e) : resolve())),
    );
    res.clearCookie('fleet.sid', { httpOnly: true, sameSite: 'lax', secure: cfg.production });
    res.json({ ok: true });
  });
  app.get('/api/workspace', async (req, res) => {
    const actor = await requirePermission(req, 'app.access');
    if (!actor.user) await audit(pool, actor, 'guest.workspace.access');
    res.json({
      company: 'Wee Chin',
      phase: 4,
      increment: 'A',
      businessTimezone: 'Asia/Kuala_Lumpur',
    });
  });
}
