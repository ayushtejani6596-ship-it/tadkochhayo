import { consumeRateLimit, createAdminToken, ensureSchemaAndSeed, isValidAdminCredentials, json } from '../_utils.js';

export async function onRequestPost({ request, env }) {
  if (!env || !env.DB) return json({ error: 'Database unavailable.' }, 503);
  await ensureSchemaAndSeed(env.DB);
  const ip = request.headers.get('CF-Connecting-IP') || 'unknown';
  const limit = await consumeRateLimit(env.DB, `admin-login:${ip}`, 5, 15 * 60 * 1000);
  if (!limit.allowed) return json({ error: 'Too many login attempts. Try again later.' }, 429);
  const body = await request.json().catch(() => ({}));
  const providedId = String(body.adminId || body.email || '').trim();
  const providedPass = String(body.password || '');
  const accountLimit = await consumeRateLimit(env.DB, `admin-account:${providedId.toLowerCase()}`, 8, 15 * 60 * 1000);
  if (!accountLimit.allowed) return json({ error: 'Too many login attempts for this account. Try again later.' }, 429);
  if (!isValidAdminCredentials(env, providedId, providedPass)) return json({ error: 'Invalid Admin Email ID or Password' }, 401);
  const token = await createAdminToken(env, providedId.toLowerCase());
  return json({ ok: true, token, adminId: providedId.toLowerCase(), expiresInSeconds: 28800 });
}
