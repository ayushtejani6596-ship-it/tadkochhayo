import { createAdminToken, json } from '../_utils.js';

export async function onRequestPost({ request, env }) {
  const body = await request.json().catch(() => ({}));
  const expectedId = (env && env.ADMIN_ID) || 'tadko_admin';
  const expectedPass = (env && env.ADMIN_PASSWORD) || 'tadko2026';

  const providedId = String(body.adminId || '').trim();
  const providedPass = String(body.password || '');

  if (!providedId || !providedPass || providedId !== expectedId || providedPass !== expectedPass) {
    return json({ error: 'Invalid Admin ID or Password' }, 401);
  }

  const token = await createAdminToken(env || {}, expectedId);
  return json({ ok: true, token, adminId: expectedId });
}
