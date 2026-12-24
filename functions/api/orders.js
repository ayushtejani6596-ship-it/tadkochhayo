import { deductProductStock, ensureSchemaAndSeed, json, mapOrderRow, normalizeStockMap, verifyAdmin, verifyCustomer } from './_utils.js';
import { buildOrderConfirmationEmail, hasEmailProvider, sendEmail } from './_email.js';

async function getStoreSettings(db) {
  try {
    const raw = await db.prepare("SELECT value FROM settings WHERE key = 'store_config'").first('value');
    return raw ? JSON.parse(raw) : {};
  } catch (_) {
    return {};
  }
}

export async function trySendOrderEmail(env, orderObj) {
  const email = String(orderObj.email || '').trim();
  if (!email || !hasEmailProvider(env)) return { sent: false };
  try {
    const settings = await getStoreSettings(env.DB);
    const mail = buildOrderConfirmationEmail(orderObj, settings);
    await sendEmail(env, {
      to: email,
      name: orderObj.customerName,
      subject: mail.subject,
      html: mail.html,
      text: mail.text,
      attachments: mail.attachments
    });
    return { sent: true, to: email };
  } catch (_) {
    return { sent: false };
  }
}

export async function onRequestGet({ request, env }) {
  if (!env || !env.DB) return json({ error: 'D1 not bound' }, 503);
  await ensureSchemaAndSeed(env.DB);

  const url = new URL(request.url);
  if (url.searchParams.get('mine') === '1') {
    const customer = await verifyCustomer(request, env);
    if (!customer) return json({ error: 'Unauthorized' }, 401);

    const phone10 = String(customer.phone || '').replace(/\D/g, '').slice(-10);
    const res = await env.DB.prepare('SELECT * FROM orders ORDER BY created_at DESC').all();
    const mine = (res.results || [])
      .filter((r) => {
        const rEmail = String(r.email || '').toLowerCase();
        const rPhone10 = String(r.phone || '').replace(/\D/g, '').slice(-10);
        return (customer.email && rEmail === customer.email.toLowerCase()) || (phone10 && rPhone10 === phone10);
      })
      .map(mapOrderRow);
    return json({ orders: mine });
  }

  if (!(await verifyAdmin(request, env))) return json({ error: 'Unauthorized' }, 401);

  const res = await env.DB.prepare('SELECT * FROM orders ORDER BY created_at DESC').all();
  return json({ orders: (res.results || []).map(mapOrderRow) });
}

export async function onRequestPost({ request, env }) {
  if (!env || !env.DB) return json({ error: 'D1 not bound' }, 503);
  await ensureSchemaAndSeed(env.DB);

  const body = await request.json();
  if (!body.customerName || !body.phone || !body.address || !Array.isArray(body.items) || body.items.length === 0) {
    return json({ error: 'Missing required order fields' }, 400);
  }

  const customer = await verifyCustomer(request, env).catch(() => null);
  const email = String(body.email || (customer && customer.email) || '').trim().slice(0, 120);

  // Verify stock for ordered items before inserting
  for (const item of body.items) {
    const prodRow = await env.DB.prepare('SELECT id, name, sizes_json, stock_json, availability FROM products WHERE id = ?')
      .bind(Number(item.productId)).first();
    if (prodRow) {
      let sizes = ['Free Size'];
      let rawStock = {};
      try { sizes = JSON.parse(prodRow.sizes_json || '[]'); } catch (_) {}
      try { rawStock = JSON.parse(prodRow.stock_json || '{}'); } catch (_) {}
      const stockMap = normalizeStockMap(rawStock, sizes, prodRow.availability);
      const sz = String(item.size || sizes[0] || 'Free Size');
      const availQty = Number(stockMap[sz] ?? 0);
      if (prodRow.availability === 'out_of_stock' || availQty <= 0) {
        return json({ error: `${prodRow.name} (${sz}) is currently out of stock.` }, 400);
      }
      if (Number(item.qty || 1) > availQty) {
        return json({ error: `Only ${availQty} piece(s) available in ${prodRow.name} (${sz}).` }, 400);
      }
    }
  }

  const orderId = `TC-${new Date().getFullYear()}-${Math.floor(1000 + Math.random() * 9000)}`;
  const addrDetails = body.addressDetails && typeof body.addressDetails === 'object' ? body.addressDetails : {};
  await env.DB.prepare(`
    INSERT INTO orders (id, customer_name, phone, email, address, address_json, payment_method, items_json, subtotal, discount, shipping, total, status)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Pending')
  `).bind(
    orderId,
    String(body.customerName).slice(0, 120),
    String(body.phone).slice(0, 40),
    email,
    String(body.address).slice(0, 500),
    JSON.stringify(addrDetails),
    String(body.paymentMethod || 'COD').slice(0, 40),
    JSON.stringify(body.items),
    Number(body.subtotal || 0),
    Number(body.discount || 0),
    Number(body.shipping || 0),
    Number(body.total || 0)
  ).run();

  await deductProductStock(env.DB, body.items);

  // Per store policy: Bill/Invoice PDF email is sent only when Admin marks order as Shipped.
  return json({ ok: true, order: { id: orderId, status: 'Pending' }, emailSent: false, emailRecipient: '' }, 201);
}

export async function onRequestPatch({ request, env }) {
  if (!env || !env.DB) return json({ error: 'D1 not bound' }, 503);
  if (!(await verifyAdmin(request, env))) return json({ error: 'Unauthorized' }, 401);

  const body = await request.json();
  if (!body.id || !body.status) return json({ error: 'Missing order id or status' }, 400);

  const nextStatus = String(body.status);
  await env.DB.prepare('UPDATE orders SET status = ? WHERE id = ?')
    .bind(nextStatus, String(body.id))
    .run();

  let mailRes = { sent: false };
  if (nextStatus === 'Shipped') {
    const row = await env.DB.prepare('SELECT * FROM orders WHERE id = ?').bind(String(body.id)).first();
    if (row) {
      const mapped = mapOrderRow(row);
      mapped.status = nextStatus;
      mailRes = await trySendOrderEmail(env, mapped);
    }
  }

  return json({ ok: true, emailSent: mailRes.sent, emailRecipient: mailRes.to || '' });
}
