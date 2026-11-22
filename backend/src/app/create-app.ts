import express from 'express';
import helmet from 'helmet';
import { config } from '../config/environment.js';
import { pool } from '../database/pool.js';
import { errorHandler } from './middleware/error-handler.js';
import { installSessionMiddleware } from './middleware/session.js';
import type { Clock } from './modules/reminders/index.js';
import { registerRoutes } from './register-routes.js';
export function createApp({ clock = () => new Date() }: { clock?: Clock } = {}) {
  const cfg = config();
  const app = express();
  app.disable('x-powered-by');
  if (cfg.production) app.set('trust proxy', 1); // Nginx is the single trusted hop.
  app.use(helmet());
  app.use(express.json({ limit: '16kb' }));
  app.use('/api', (_req, res, next) => {
    res.set('Cache-Control', 'no-store');
    next();
  });
  app.get('/api/health', async (_req, res) => {
    await pool.query('SELECT 1');
    res.json({ status: 'ok' });
  });
  installSessionMiddleware(app, cfg);
  registerRoutes(app, cfg, clock);
  app.use('/api', (_req, res) => res.status(404).json({ error: 'Endpoint not found.' }));
  app.use(errorHandler);
  return app;
}
