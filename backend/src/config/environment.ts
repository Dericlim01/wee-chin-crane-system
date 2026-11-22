export function config() {
  const secret = process.env.SESSION_SECRET ?? '';
  if (secret.length < 32 || secret.startsWith('REPLACE'))
    throw new Error('Set a random SESSION_SECRET of at least 32 characters.');
  if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL is required.');
  const origin = process.env.APP_ORIGIN ?? 'http://localhost:5173';
  const production = process.env.NODE_ENV === 'production';
  if (production && !origin.startsWith('https://'))
    throw new Error('Production APP_ORIGIN must use HTTPS.');
  return { secret, origin: new URL(origin).origin, production };
}

export type AppConfig = ReturnType<typeof config>;
