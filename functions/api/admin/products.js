import { ensureSchemaAndSeed, json, normalizeStockMap, verifyAdmin } from '../_utils.js';
import { buildRestockAlertEmail, hasEmailProvider, sendEmail } from '../_email.js';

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
  const prodId = Number(p.id);

  const prevRow = await env.DB.prepare(
    'SELECT id, name, availability, sizes_json, stock_json FROM products WHERE id = ?'
  ).bind(prodId).first();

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
    prodId
  ).run();

  // Trigger Restock Reminder Emails when product or size comes back in stock
  let restockEmailsSent = 0;
  if (prevRow && availability !== 'out_of_stock') {
    let prevSizes = [];
    let prevRawStock = {};
    try { prevSizes = JSON.parse(prevRow.sizes_json || '[]'); } catch (_) {}
    try { prevRawStock = JSON.parse(prevRow.stock_json || '{}'); } catch (_) {}
    const prevStockMap = normalizeStockMap(prevRawStock, prevSizes.length ? prevSizes : sizes, prevRow.availability);

    const restockedSizes = sizes.filter((sz) => {
      const nowQty = Number(stockMap[sz] || 0);
      if (nowQty <= 0) return false;
      const wasQty = prevRow.availability === 'out_of_stock' ? 0 : Number(prevStockMap[sz] || 0);
      return wasQty <= 0;
    });

    if (restockedSizes.length > 0 && hasEmailProvider(env)) {
      const alertsRes = await env.DB.prepare(
        'SELECT id, email, size FROM stock_alerts WHERE product_id = ? AND notified = 0'
      ).bind(prodId).all();
      const pending = (alertsRes.results || []).filter((a) => {
        if (!a.size) return true;
        return Number(stockMap[a.size] || 0) > 0;
      });

      if (pending.length > 0) {
        let settings = {};
        try {
          const rawCfg = await env.DB.prepare("SELECT value FROM settings WHERE key = 'store_config'").first('value');
          if (rawCfg) settings = JSON.parse(rawCfg);
        } catch (_) {}

        const prodInfo = {
          id: prodId,
          name: p.name,
          price: Number(p.price || 0),
          image: images[0]
        };

        // Group unique emails so one person isn't spammed twice in the same update
        const byEmail = new Map();
        for (const a of pending) {
          if (!byEmail.has(a.email)) byEmail.set(a.email, { ids: [], sizes: new Set() });
          const entry = byEmail.get(a.email);
          entry.ids.push(a.id);
          if (a.size) entry.sizes.add(a.size);
        }

        for (const [email, info] of byEmail.entries()) {
          try {
            const availList = Array.from(info.sizes).filter((s) => Number(stockMap[s] || 0) > 0);
            const mail = buildRestockAlertEmail(prodInfo, availList.length ? availList : restockedSizes, settings);
            await sendEmail(env, { to: email, subject: mail.subject, html: mail.html, text: mail.text });
            restockEmailsSent += 1;
            for (const alertId of info.ids) {
              await env.DB.prepare('UPDATE stock_alerts SET notified = 1 WHERE id = ?').bind(alertId).run();
            }
          } catch (_) {}
        }
      }
    }
  }

  return json({ ok: true, restockEmailsSent });
}

export async function onRequestDelete({ request, env }) {
  if (!env || !env.DB) return json({ error: 'D1 not bound' }, 503);
  if (!(await verifyAdmin(request, env))) return json({ error: 'Unauthorized' }, 401);

  const id = new URL(request.url).searchParams.get('id');
  if (!id) return json({ error: 'Missing product id' }, 400);

  await env.DB.prepare('DELETE FROM products WHERE id = ?').bind(Number(id)).run();
  return json({ ok: true });
}
