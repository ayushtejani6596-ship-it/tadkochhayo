import { ensureSchemaAndSeed, json, mapCategoryRow, mapProductRow } from './_utils.js';

export async function onRequestGet({ request, env }) {
  if (!env || !env.DB) {
    return json({ error: 'D1 database binding "DB" is not configured' }, 503);
  }

  await ensureSchemaAndSeed(env.DB);
  const url = new URL(request.url);
  const includeInactive = url.searchParams.get('includeInactive') === '1';

  const [catRes, prodRes, setRes] = await Promise.all([
    env.DB.prepare(
      includeInactive
        ? 'SELECT * FROM categories ORDER BY sort_order ASC, id ASC'
        : 'SELECT * FROM categories WHERE active = 1 ORDER BY sort_order ASC, id ASC'
    ).all(),
    env.DB.prepare('SELECT * FROM products ORDER BY featured DESC, id DESC').all(),
    env.DB.prepare("SELECT value FROM settings WHERE key = 'store_config'").first('value')
  ]);

  let settings = {};
  try {
    settings = setRes ? JSON.parse(setRes) : {};
  } catch (_) {}

  return json({
    settings,
    categories: (catRes.results || []).map(mapCategoryRow),
    products: (prodRes.results || []).map(mapProductRow)
  });
}
