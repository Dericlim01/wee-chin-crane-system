import { pool } from '../database/pool.js';
import { createApp } from './create-app.js';
import { createReminderService } from './modules/reminders/index.js';
const stopReminders = createReminderService().start();
const server = createApp().listen(
  Number(process.env.PORT ?? 3000),
  process.env.NODE_ENV === 'production' ? '0.0.0.0' : '127.0.0.1',
  () => console.log('Fleet API listening.'),
);
const cleanup = setInterval(
  () => {
    pool
      .query(
        'DELETE FROM session WHERE expire < now(); DELETE FROM login_attempts WHERE expires_at < now()',
      )
      .catch(() => console.error('Database cleanup failed.'));
  },
  15 * 60 * 1000,
).unref();
for (const signal of ['SIGTERM', 'SIGINT'])
  process.on(signal, () => {
    clearInterval(cleanup);
    server.close(() => {
      void stopReminders().then(() => pool.end());
    });
  });
