import { createAdminToken, json } from '../_utils.js';

export async function onRequestPost({ request, env }) {
  const body = await request.json().catch(() => ({}));
  const expected = (env && env.ADMIN_PASSWORD) || 'tadko2026';

  if (!body.password || body.password !== expected) {
    return json({ error: 'Invalid admin password' }, 401);
  }

  const token = await createAdminToken(env || {});
  return json({ ok: true, token });
}
