import { ensureSchemaAndSeed, json, verifyAdmin } from '../_utils.js';

export async function onRequestPut({ request, env }) {
  if (!env || !env.DB) return json({ error: 'D1 not bound' }, 503);
  if (!(await verifyAdmin(request, env))) return json({ error: 'Unauthorized' }, 401);
  await ensureSchemaAndSeed(env.DB);

  const nextSettings = await request.json();
  const curRaw = await env.DB.prepare("SELECT value FROM settings WHERE key = 'store_config'").first('value');
  let merged = nextSettings;
  try {
    if (curRaw) merged = { ...JSON.parse(curRaw), ...nextSettings };
  } catch (_) {}

  await env.DB.prepare("INSERT OR REPLACE INTO settings (key, value) VALUES ('store_config', ?)")
    .bind(JSON.stringify(merged))
    .run();

  return json({ ok: true, settings: merged });
}
