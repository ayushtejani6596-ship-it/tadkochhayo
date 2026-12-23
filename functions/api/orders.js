import { ensureSchemaAndSeed, json, mapOrderRow, verifyAdmin, verifyCustomer } from './_utils.js';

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

  const orderId = `TC-${new Date().getFullYear()}-${Math.floor(1000 + Math.random() * 9000)}`;
  const addrDetails = body.addressDetails && typeof body.addressDetails === 'object' ? body.addressDetails : {};
  await env.DB.prepare(`
    INSERT INTO orders (id, customer_name, phone, email, address, address_json, payment_method, items_json, subtotal, discount, shipping, total, status)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Pending')
  `).bind(
    orderId,
    String(body.customerName).slice(0, 120),
    String(body.phone).slice(0, 40),
    String(body.email || '').slice(0, 120),
    String(body.address).slice(0, 500),
    JSON.stringify(addrDetails),
    String(body.paymentMethod || 'COD').slice(0, 40),
    JSON.stringify(body.items),
    Number(body.subtotal || 0),
    Number(body.discount || 0),
    Number(body.shipping || 0),
    Number(body.total || 0)
  ).run();

  return json({ ok: true, order: { id: orderId, status: 'Pending' } }, 201);
}

export async function onRequestPatch({ request, env }) {
  if (!env || !env.DB) return json({ error: 'D1 not bound' }, 503);
  if (!(await verifyAdmin(request, env))) return json({ error: 'Unauthorized' }, 401);

  const body = await request.json();
  if (!body.id || !body.status) return json({ error: 'Missing order id or status' }, 400);

  await env.DB.prepare('UPDATE orders SET status = ? WHERE id = ?')
    .bind(String(body.status), String(body.id))
    .run();
  return json({ ok: true });
}
