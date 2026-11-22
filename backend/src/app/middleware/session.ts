import pgSession from 'connect-pg-simple';
import type { Express } from 'express';
import session from 'express-session';
import { randomBytes, timingSafeEqual } from 'node:crypto';
import type { AppConfig } from '../../config/environment.js';
import { pool } from '../../database/pool.js';
import { DEFAULT_SESSION_MS } from './session-lifetime.js';
declare module 'express-session' {
  interface SessionData {
    userId?: string;
    version?: number;
    csrf?: string;
    rememberUntil?: number;
  }
}
export function installSessionMiddleware(app: Express, cfg: AppConfig) {
  const store = new (pgSession(session))({ pool, pruneSessionInterval: false });
  app.use(
    session({
      store,
      name: 'fleet.sid',
      secret: cfg.secret,
      resave: false,
      saveUninitialized: false,
      rolling: true,
      cookie: {
        httpOnly: true,
        sameSite: 'lax',
        secure: cfg.production,
        maxAge: DEFAULT_SESSION_MS,
      },
    }),
  );
  app.use('/api', (req, _res, next) => {
    const deadline = req.session.rememberUntil;
    if (deadline === undefined) return next();
    const remaining = deadline - Date.now();
    if (!Number.isFinite(remaining) || remaining <= 0) {
      // Replace an expired login with a fresh guest session and CSRF token.
      return req.session.regenerate((error) => next(error));
    }
    // Activity may refresh the cookie, but cannot extend the 30-day login deadline.
    req.session.cookie.maxAge = remaining;
    next();
  });
  app.use('/api', (req, res, next) => {
    if (!req.session.csrf) req.session.csrf = randomBytes(32).toString('hex');
    if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next();
    const token = req.get('X-CSRF-Token') ?? '';
    const expected = req.session.csrf;
    if (
      req.get('Origin') !== cfg.origin ||
      Buffer.byteLength(token) !== Buffer.byteLength(expected) ||
      !timingSafeEqual(Buffer.from(token), Buffer.from(expected))
    )
      return res.status(403).json({ error: 'Invalid security token. Refresh and try again.' });
    next();
  });
}
