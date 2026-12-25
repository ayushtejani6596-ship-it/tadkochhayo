import { deductProductStock, ensureSchemaAndSeed, json, mapOrderRow, normalizeStockMap, verifyAdmin, verifyCustomer } from './_utils.js';
import { buildOrderConfirmationEmail, buildOrderSummaryEmail, hasEmailProvider, sendEmail } from './_email.js';

async function getStoreSettings(db) {
  try {
    const raw = await db.prepare("SELECT value FROM settings WHERE key = 'store_config'").first('value');
    return raw ? JSON.parse(raw) : {};
  } catch (_) {
    return {};
  }
}

async function enrichItemsWithImages(db, items = []) {
  if (!Array.isArray(items) || !items.length) return [];
  const needLookup = items.filter((i) => i.productId && (!i.image || String(i.image).startsWith('data:')));
  let imgById = new Map();
  if (needLookup.length || items.some((i) => i.productId)) {
    try {
      const res = await db.prepare('SELECT id, image FROM products').all();
      for (const r of res.results || []) {
        const raw = String(r.image || '').trim();
        const safeImg = raw && !raw.startsWith('data:') ? raw : `/api/product-image?id=${r.id}`;
        imgById.set(String(r.id), safeImg);
      }
    } catch (_) {}
  }
  return items.map((i) => {
    const existing = String(i.image || '').trim();
    const resolved = (existing && !existing.startsWith('data:'))
      ? existing
      : (imgById.get(String(i.productId)) || 'assets/products/sindoor-kurta-1.jpg');
    return { ...i, image: resolved };
  });
}

export async function trySendOrderEmail(env, orderObj, mode = 'shipped') {
  const email = String(orderObj.email || '').trim();
  if (!email || !hasEmailProvider(env)) return { sent: false };
  try {
    const settings = await getStoreSettings(env.DB);
    const mail = mode === 'summary'
      ? buildOrderSummaryEmail(orderObj, settings)
      : buildOrderConfirmationEmail(orderObj, settings);
    await sendEmail(env, {
      to: email,
      name: orderObj.customerName,
      subject: mail.subject,
      html: mail.html,
      text: mail.text,
      attachments: mail.attachments || []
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

  const trackId = String(url.searchParams.get('track') || '').trim();
  if (trackId) {
    const isAdmin = await verifyAdmin(request, env).catch(() => false);
    const customer = await verifyCustomer(request, env).catch(() => null);
    if (!isAdmin && !customer) {
      return json({ error: 'Please sign in to your account to track your order.', requiresLogin: true }, 401);
    }

    const row = await env.DB.prepare('SELECT * FROM orders WHERE UPPER(id) = UPPER(?)').bind(trackId).first();
    if (!row) {
      return json({ error: `No order found with ID "${trackId}". Please double-check your Order ID.` }, 404);
    }
    const mapped = mapOrderRow(row);
    const rEmail = String(mapped.email || '').trim().toLowerCase();
    const rPhone10 = String(mapped.phone || '').replace(/\D/g, '').slice(-10);
    const rAlt10 = String((mapped.addressDetails && mapped.addressDetails.altPhone) || '').replace(/\D/g, '').slice(-10);

    const custMatch = Boolean(
      customer &&
      ((customer.email && rEmail && customer.email.toLowerCase() === rEmail) ||
       (customer.phone && rPhone10 && String(customer.phone).replace(/\D/g, '').slice(-10) === rPhone10))
    );

    const rawContact = String(url.searchParams.get('contact') || '').trim();
    const contactEmail = rawContact.toLowerCase();
    const contactPhone10 = rawContact.replace(/\D/g, '').slice(-10);
    const contactMatch = Boolean(
      rawContact &&
      ((rEmail && contactEmail === rEmail) ||
       (contactPhone10.length === 10 && (contactPhone10 === rPhone10 || contactPhone10 === rAlt10)))
    );

    if (!isAdmin && !custMatch && !contactMatch) {
      return json({
        error: 'This Order ID belongs to another account. Enter its registered Email ID or 10-digit Mobile to verify.',
        requiresContact: true
      }, 403);
    }

    mapped.items = await enrichItemsWithImages(env.DB, mapped.items);
    return json({ ok: true, order: mapped });
  }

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

  const rawPay = String(body.paymentMethod || 'COD').trim().toUpperCase();
  if (rawPay !== 'COD' && rawPay !== 'WHATSAPP') {
    return json({ error: 'Use the secure payment checkout for online payments.' }, 400);
  }
  const paymentMethodLabel = rawPay === 'WHATSAPP' ? 'WhatsApp' : 'COD';
  if (!/^\d{10}$/.test(String(body.phone).replace(/\D/g, '').slice(-10))) return json({ error: 'Enter a valid 10-digit mobile number.' }, 400);
  if (String(body.customerName).trim().length < 2 || String(body.address).trim().length < 10) return json({ error: 'Please enter complete customer and delivery details.' }, 400);
  if (body.items.length > 20) return json({ error: 'Too many different products in one order.' }, 400);

  // Rebuild every line item from D1. Never trust prices, names, images or totals from the browser.
  const verifiedItems = [];
  let subtotal = 0;
  const groupedRequests = new Map();
  for (const raw of body.items) {
    const key = `${Number(raw.productId)}:${String(raw.size || '')}`;
    const prev = groupedRequests.get(key);
    groupedRequests.set(key, { ...raw, qty: Number(raw.qty || 1) + Number(prev?.qty || 0) });
  }
  if (groupedRequests.size > 20) return json({ error: 'Too many different products in one order.' }, 400);
  for (const requested of groupedRequests.values()) {
    const productId = Number(requested.productId);
    const qty = Math.floor(Number(requested.qty || 1));
    if (!Number.isInteger(productId) || productId <= 0 || !Number.isInteger(qty) || qty < 1 || qty > 10) {
      return json({ error: 'Invalid product or quantity in your bag.' }, 400);
    }
    const prod = await env.DB.prepare('SELECT id, sku, name, price, image, sizes_json, stock_json, availability FROM products WHERE id = ?').bind(productId).first();
    if (!prod || prod.availability === 'out_of_stock') return json({ error: 'One or more selected products are unavailable.' }, 400);
    let sizes = ['Free Size']; let rawStock = {};
    try { sizes = JSON.parse(prod.sizes_json || '["Free Size"]'); } catch (_) {}
    try { rawStock = JSON.parse(prod.stock_json || '{}'); } catch (_) {}
    const size = String(requested.size || sizes[0] || 'Free Size');
    if (!sizes.includes(size)) return json({ error: `Selected size is not available for ${prod.name}.` }, 400);
    const stockMap = normalizeStockMap(rawStock, sizes, prod.availability);
    const available = Number(stockMap[size] || 0);
    if (qty > available) return json({ error: `Only ${available} piece(s) available in ${prod.name} (${size}).` }, 400);
    const unitPrice = Math.max(0, Math.round(Number(prod.price) || 0));
    subtotal += unitPrice * qty;
    verifiedItems.push({ productId: prod.id, sku: prod.sku, name: prod.name, size, qty, price: unitPrice, image: String(prod.image || '') });
  }

  const settings = await getStoreSettings(env.DB);
  const requestedCode = String(body.promoCode || '').trim().toUpperCase();
  const configuredCode = String(settings.promoCode || '').trim().toUpperCase();
  const promoPct = Math.min(50, Math.max(0, Number(settings.promoDiscountPct || 10)));
  const discount = requestedCode && configuredCode && requestedCode === configuredCode
    ? Math.min(subtotal, Math.round(subtotal * promoPct / 100)) : 0;
  const afterDiscount = Math.max(0, subtotal - discount);
  const freeShippingAbove = Math.max(0, Math.round(Number(settings.freeShippingAbove || 1999)));
  const shippingFee = subtotal === 0 || afterDiscount >= freeShippingAbove ? 0 : Math.max(0, Math.round(Number(settings.shippingFee || 99)));
  const total = Math.max(0, afterDiscount + shippingFee);
  const enrichedItems = await enrichItemsWithImages(env.DB, verifiedItems);
  const orderId = `TC-${new Date().getFullYear()}-${crypto.randomUUID().slice(0, 8).toUpperCase()}`;
  const addrDetails = body.addressDetails && typeof body.addressDetails === 'object' ? body.addressDetails : {};
  await env.DB.prepare(`
    INSERT INTO orders (id, customer_name, phone, email, address, address_json, payment_method, items_json, subtotal, discount, shipping, total, status)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Pending')
  `).bind(
    orderId,
    String(body.customerName).trim().slice(0, 120),
    String(body.phone).replace(/\D/g, '').slice(-10),
    email,
    String(body.address).trim().slice(0, 500),
    JSON.stringify(addrDetails),
    paymentMethodLabel,
    JSON.stringify(enrichedItems), subtotal, discount, shippingFee, total
  ).run();

  await deductProductStock(env.DB, enrichedItems);

  // Email #1: Send Order Summary + Product Photo + Track Order link immediately on placement
  const orderObj = {
    id: orderId,
    customerName: String(body.customerName).slice(0, 120),
    phone: String(body.phone).slice(0, 40),
    email,
    address: String(body.address).slice(0, 500),
    addressDetails: addrDetails,
    paymentMethod: paymentMethodLabel,
    items: enrichedItems,
    subtotal,
    discount,
    shipping: shippingFee,
    total,
    status: 'Pending',
    createdAt: new Date().toISOString()
  };
  const mailRes = await trySendOrderEmail(env, orderObj, 'summary');

  return json({
    ok: true,
    order: { id: orderId, status: 'Pending' },
    summaryEmailSent: mailRes.sent,
    emailSent: false,
    emailRecipient: mailRes.to || ''
  }, 201);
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
      mapped.items = await enrichItemsWithImages(env.DB, mapped.items);
      mailRes = await trySendOrderEmail(env, mapped, 'shipped');
    }
  }

  return json({ ok: true, emailSent: mailRes.sent, emailRecipient: mailRes.to || '' });
}
