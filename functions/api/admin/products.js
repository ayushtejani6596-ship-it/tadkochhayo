import { ensureSchemaAndSeed, json, normalizeStockMap, verifyAdmin } from '../_utils.js';

function normalizeImages(p) {
  if (Array.isArray(p.images) && p.images.length) {
    return p.images.filter(Boolean).slice(0, 6);
  }
  return p.image ? [p.image] : ['assets/products/sindoor-kurta-1.jpg'];
}

export async function onRequestPost({ request, env }) {
  if (!env || !env.DB) return json({ error: 'D1 not bound' }, 503);
  if (!(await verifyAdmin(request, env))) return json({ error: 'Unauthorized' }, 401);
  await ensureSchemaAndSeed(env.DB);

  const p = await request.json();
  if (!p.name || !p.sku || !p.categorySlug) {
    return json({ error: 'Missing product name, sku, or category' }, 400);
  }

  const sizes = Array.isArray(p.sizes) && p.sizes.length ? p.sizes : ['Free Size'];
  const availability = p.availability || 'in_stock';
  const stockMap = normalizeStockMap(p.stockBySize, sizes, availability);
  const images = normalizeImages(p);
  const res = await env.DB.prepare(`
    INSERT INTO products (sku, name, category_slug, price, mrp, sizes_json, stock_json, color, color_hex, fabric, occasion, silhouette, availability, badge, featured, image, images_json, description)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).bind(
    p.sku,
    p.name,
    p.categorySlug,
    Number(p.price || 0),
    Number(p.mrp || p.price || 0),
    JSON.stringify(sizes),
    JSON.stringify(stockMap),
    p.color || '',
    p.colorHex || '#9E1422',
    p.fabric || '',
    p.occasion || '',
    p.silhouette || '',
    availability,
    p.badge || '',
    p.featured ? 1 : 0,
    images[0],
    JSON.stringify(images),
    p.description || ''
  ).run();

  return json({ ok: true, id: res.meta?.last_row_id }, 201);
}

export async function onRequestPut({ request, env }) {
  if (!env || !env.DB) return json({ error: 'D1 not bound' }, 503);
  if (!(await verifyAdmin(request, env))) return json({ error: 'Unauthorized' }, 401);
  await ensureSchemaAndSeed(env.DB);

  const p = await request.json();
  if (!p.id) return json({ error: 'Missing product id' }, 400);

  const sizes = Array.isArray(p.sizes) && p.sizes.length ? p.sizes : ['Free Size'];
  const availability = p.availability || 'in_stock';
  const stockMap = normalizeStockMap(p.stockBySize, sizes, availability);
  const images = normalizeImages(p);
  await env.DB.prepare(`
    UPDATE products SET
      sku = ?, name = ?, category_slug = ?, price = ?, mrp = ?, sizes_json = ?, stock_json = ?,
      color = ?, color_hex = ?, fabric = ?, occasion = ?, silhouette = ?,
      availability = ?, badge = ?, featured = ?, image = ?, images_json = ?, description = ?
    WHERE id = ?
  `).bind(
    p.sku,
    p.name,
    p.categorySlug,
    Number(p.price || 0),
    Number(p.mrp || p.price || 0),
    JSON.stringify(sizes),
    JSON.stringify(stockMap),
    p.color || '',
    p.colorHex || '#9E1422',
    p.fabric || '',
    p.occasion || '',
    p.silhouette || '',
    availability,
    p.badge || '',
    p.featured ? 1 : 0,
    images[0],
    JSON.stringify(images),
    p.description || '',
    Number(p.id)
  ).run();

  return json({ ok: true });
}

export async function onRequestDelete({ request, env }) {
  if (!env || !env.DB) return json({ error: 'D1 not bound' }, 503);
  if (!(await verifyAdmin(request, env))) return json({ error: 'Unauthorized' }, 401);

  const id = new URL(request.url).searchParams.get('id');
  if (!id) return json({ error: 'Missing product id' }, 400);

  await env.DB.prepare('DELETE FROM products WHERE id = ?').bind(Number(id)).run();
  return json({ ok: true });
}
