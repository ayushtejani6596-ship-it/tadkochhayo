import { createAdminToken, isValidAdminCredentials, json } from '../_utils.js';

export async function onRequestPost({ request, env }) {
  const body = await request.json().catch(() => ({}));
  const providedId = String(body.adminId || body.email || '').trim();
  const providedPass = String(body.password || '');

  if (!isValidAdminCredentials(env || {}, providedId, providedPass)) {
    return json({ error: 'Invalid Admin Email ID or Password' }, 401);
  }

  const token = await createAdminToken(env || {}, providedId.toLowerCase());
  return json({ ok: true, token, adminId: providedId.toLowerCase() });
}
