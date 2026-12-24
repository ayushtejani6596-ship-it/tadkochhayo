import { ensureSchemaAndSeed, json, normalizeStockMap, verifyAdmin } from './_utils.js';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export async function onRequestGet({ request, env }) {
  if (!env || !env.DB) return json({ error: 'D1 not bound' }, 503);
  if (!(await verifyAdmin(request, env))) return json({ error: 'Unauthorized' }, 401);
  await ensureSchemaAndSeed(env.DB);

  const res = await env.DB.prepare(
    'SELECT product_id, size, COUNT(*) AS waiting_count FROM stock_alerts WHERE notified = 0 GROUP BY product_id, size'
  ).all();

  return json({ alerts: res.results || [] });
}

export async function onRequestPost({ request, env }) {
  if (!env || !env.DB) return json({ error: 'D1 not bound' }, 503);
  await ensureSchemaAndSeed(env.DB);

  const body = await request.json().catch(() => ({}));
  const productId = Number(body.productId);
  const size = String(body.size || '').trim().slice(0, 30);
  const email = String(body.email || '').trim().toLowerCase();

  if (!productId || !Number.isFinite(productId)) {
    return json({ error: 'Invalid product selected.' }, 400);
  }
  if (!EMAIL_RE.test(email)) {
    return json({ error: 'Please enter a valid Email ID.' }, 400);
  }

  const prod = await env.DB.prepare(
    'SELECT id, name, sizes_json, stock_json, availability FROM products WHERE id = ?'
  ).bind(productId).first();
  if (!prod) {
    return json({ error: 'Product not found.' }, 404);
  }

  let sizes = ['Free Size'];
  let rawStock = {};
  try { sizes = JSON.parse(prod.sizes_json || '[]'); } catch (_) {}
  try { rawStock = JSON.parse(prod.stock_json || '{}'); } catch (_) {}
  const stockMap = normalizeStockMap(rawStock, sizes, prod.availability);
  const checkSize = size || sizes[0] || 'Free Size';
  const curStock = Number(stockMap[checkSize] ?? 0);

  if (prod.availability !== 'out_of_stock' && curStock > 0) {
    return json({ error: `${prod.name} (${checkSize}) is currently in stock! You can add it to your bag right now.` }, 400);
  }

  await env.DB.prepare(`
    INSERT INTO stock_alerts (product_id, size, email, notified, created_at)
    VALUES (?, ?, ?, 0, datetime('now'))
    ON CONFLICT(product_id, size, email) DO UPDATE SET notified = 0, created_at = datetime('now')
  `).bind(productId, checkSize, email).run();

  return json({
    ok: true,
    message: `Reminder set! We will email ${email} as soon as ${prod.name} (${checkSize}) is back in stock.`
  }, 201);
}
