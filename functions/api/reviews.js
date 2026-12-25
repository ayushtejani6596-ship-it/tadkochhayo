import { ensureSchemaAndSeed, json, verifyAdmin, verifyCustomer } from './_utils.js';

export async function onRequestGet({ request, env }) {
  if (!env || !env.DB) return json({ error: 'D1 not bound' }, 503);
  await ensureSchemaAndSeed(env.DB);

  const url = new URL(request.url);
  const productId = Number(url.searchParams.get('productId'));
  if (!productId) return json({ error: 'Missing productId' }, 400);

  const res = await env.DB.prepare(
    'SELECT id, product_id, customer_name, rating, comment, photo_data, created_at FROM product_reviews WHERE product_id = ? ORDER BY id DESC'
  ).bind(productId).all();

  const reviews = (res.results || []).map((r) => ({
    id: r.id,
    productId: r.product_id,
    customerName: r.customer_name,
    rating: Number(r.rating || 5),
    comment: r.comment,
    photoData: r.photo_data || '',
    createdAt: r.created_at
  }));

  const breakdown = { 5: 0, 4: 0, 3: 0, 2: 0, 1: 0 };
  reviews.forEach((r) => {
    const k = Math.max(1, Math.min(5, Math.round(r.rating)));
    breakdown[k] = (breakdown[k] || 0) + 1;
  });

  const count = reviews.length;
  const avgRating = count
    ? Number((reviews.reduce((sum, r) => sum + r.rating, 0) / count).toFixed(1))
    : 0;

  return json({ ok: true, reviews, avgRating, count, breakdown });
}

export async function onRequestPost({ request, env }) {
  if (!env || !env.DB) return json({ error: 'D1 not bound' }, 503);
  await ensureSchemaAndSeed(env.DB);

  const customer = await verifyCustomer(request, env).catch(() => null);
  if (!customer) {
    return json({ error: 'Please sign in to submit a review.' }, 401);
  }

  const body = await request.json().catch(() => ({}));
  const productId = Number(body.productId);
  const rating = Math.floor(Number(body.rating));
  const comment = String(body.comment || '').trim().slice(0, 600);
  const photoData = String(body.photoData || '').trim();

  if (!productId) return json({ error: 'Missing product' }, 400);
  if (!Number.isFinite(rating) || rating < 1 || rating > 5) {
    return json({ error: 'Please select a star rating from 1 to 5.' }, 400);
  }
  if (comment.length < 3) {
    return json({ error: 'Please write a short review description.' }, 400);
  }
  if (photoData && (!photoData.startsWith('data:image/') || photoData.length > 450000)) {
    return json({ error: 'Review photo is invalid or too large.' }, 400);
  }

  // Verify customer actually received this product in a Delivered order
  const custEmail = String(customer.email || '').trim().toLowerCase();
  const custPhone10 = String(customer.phone || '').replace(/\D/g, '').slice(-10);
  const delivOrders = await env.DB.prepare(
    "SELECT email, phone, items_json FROM orders WHERE LOWER(status) = 'delivered'"
  ).all();

  let hasDeliveredProduct = false;
  for (const row of delivOrders.results || []) {
    const rEmail = String(row.email || '').trim().toLowerCase();
    const rPhone10 = String(row.phone || '').replace(/\D/g, '').slice(-10);
    const ownsOrder = (custEmail && rEmail === custEmail) || (custPhone10 && rPhone10 === custPhone10);
    if (!ownsOrder) continue;
    try {
      const items = JSON.parse(row.items_json || '[]');
      if (Array.isArray(items) && items.some((i) => Number(i.productId) === productId)) {
        hasDeliveredProduct = true;
        break;
      }
    } catch (_) {}
  }

  if (!hasDeliveredProduct) {
    return json({ error: 'Reviews can only be submitted from Order History after your product is Delivered.' }, 403);
  }

  const info = await env.DB.prepare(
    'INSERT INTO product_reviews (product_id, customer_name, customer_email, rating, comment, photo_data) VALUES (?, ?, ?, ?, ?, ?)'
  ).bind(
    productId,
    String(customer.name || 'Verified Customer').slice(0, 80),
    custEmail.slice(0, 120),
    rating,
    comment,
    photoData
  ).run();

  return json({
    ok: true,
    review: {
      id: info.meta && info.meta.last_row_id ? info.meta.last_row_id : Date.now(),
      productId,
      customerName: customer.name || 'Verified Customer',
      rating,
      comment,
      photoData,
      createdAt: new Date().toISOString()
    }
  }, 201);
}

export async function onRequestDelete({ request, env }) {
  if (!env || !env.DB) return json({ error: 'D1 not bound' }, 503);
  if (!(await verifyAdmin(request, env))) return json({ error: 'Unauthorized' }, 401);
  const id = Number(new URL(request.url).searchParams.get('id'));
  if (!id) return json({ error: 'Missing review id' }, 400);
  await env.DB.prepare('DELETE FROM product_reviews WHERE id = ?').bind(id).run();
  return json({ ok: true });
}
