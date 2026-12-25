import { ensureSchemaAndSeed, json, mapCategoryRow, mapProductRow } from './_utils.js';

export async function onRequestGet({ request, env }) {
  if (!env || !env.DB) {
    return json({ error: 'D1 database binding "DB" is not configured' }, 503);
  }

  await ensureSchemaAndSeed(env.DB);
  const url = new URL(request.url);
  const includeInactive = url.searchParams.get('includeInactive') === '1';

  const [catRes, prodRes, setRes, revRes] = await Promise.all([
    env.DB.prepare(
      includeInactive
        ? 'SELECT * FROM categories ORDER BY sort_order ASC, id ASC'
        : 'SELECT * FROM categories WHERE active = 1 ORDER BY sort_order ASC, id ASC'
    ).all(),
    env.DB.prepare('SELECT * FROM products ORDER BY featured DESC, id DESC').all(),
    env.DB.prepare("SELECT value FROM settings WHERE key = 'store_config'").first('value'),
    env.DB.prepare('SELECT product_id, COUNT(*) AS cnt, AVG(rating) AS avg_rating FROM product_reviews GROUP BY product_id').all().catch(() => ({ results: [] }))
  ]);

  let settings = {};
  try {
    settings = setRes ? JSON.parse(setRes) : {};
  } catch (_) {}

  const revMap = new Map();
  for (const r of (revRes && revRes.results) || []) {
    revMap.set(String(r.product_id), {
      reviewCount: Number(r.cnt || 0),
      avgRating: r.cnt ? Number(Number(r.avg_rating || 0).toFixed(1)) : 0
    });
  }

  const products = (prodRes.results || []).map((row) => {
    const mapped = mapProductRow(row);
    const stats = revMap.get(String(mapped.id)) || { reviewCount: 0, avgRating: 0 };
    return { ...mapped, ...stats };
  });

  return json({
    settings,
    categories: (catRes.results || []).map(mapCategoryRow),
    products
  });
}
