import {
  createObjectToken,
  deductProductStock,
  ensureSchemaAndSeed,
  json,
  normalizeStockMap,
  verifyCustomer,
  verifySignedToken
} from '../_utils.js';
import { trySendOrderEmail } from '../orders.js';

function getRazorpayCreds(env) {
  const keyId = String((env && env.RAZORPAY_KEY_ID) || '').trim();
  const keySecret = String((env && env.RAZORPAY_KEY_SECRET) || '').trim();
  return { keyId, keySecret, configured: Boolean(keyId && keySecret) };
}

async function hmacSha256Hex(secret, message) {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey(
    'raw',
    enc.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const sigBuf = await crypto.subtle.sign('HMAC', key, enc.encode(message));
  return Array.from(new Uint8Array(sigBuf))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function timingSafeEqualStr(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

export async function onRequestGet({ env }) {
  const { keyId, configured } = getRazorpayCreds(env);
  const mode = !configured ? 'unconfigured' : (keyId.startsWith('rzp_live_') ? 'live' : 'test');
  return json({ ok: true, configured, mode });
}

export async function onRequestPost({ request, env }) {
  if (!env || !env.DB) return json({ error: 'D1 not bound' }, 503);
  await ensureSchemaAndSeed(env.DB);

  const { keyId, keySecret, configured } = getRazorpayCreds(env);
  if (!configured) {
    return json({
      error: 'Razorpay API keys are not connected yet. Add RAZORPAY_KEY_ID & RAZORPAY_KEY_SECRET in Cloudflare Settings -> Variables, or choose Cash on Delivery.',
      code: 'RAZORPAY_NOT_CONFIGURED'
    }, 503);
  }

  const body = await request.json().catch(() => ({}));
  const action = String(body.action || '').toLowerCase();

  if (action === 'create_order') {
    if (!body.customerName || !body.phone || !body.address || !Array.isArray(body.items) || body.items.length === 0) {
      return json({ error: 'Missing required delivery details or bag items.' }, 400);
    }

    // Recompute authoritative prices & shipping from D1 so client cannot tamper with totals
    const prodRes = await env.DB.prepare('SELECT id, name, price, image, availability, sizes_json, stock_json FROM products').all();
    const prodMap = new Map((prodRes.results || []).map((r) => [String(r.id), r]));

    const verifiedItems = [];
    let subtotal = 0;
    for (const reqItem of body.items) {
      const dbProd = prodMap.get(String(reqItem.productId));
      if (!dbProd) {
        return json({ error: 'One or more selected items are no longer available.' }, 400);
      }
      let sizes = ['Free Size'];
      let rawStock = {};
      try { sizes = JSON.parse(dbProd.sizes_json || '[]'); } catch (_) {}
      try { rawStock = JSON.parse(dbProd.stock_json || '{}'); } catch (_) {}
      const stockMap = normalizeStockMap(rawStock, sizes, dbProd.availability);
      const chosenSize = String(reqItem.size || sizes[0] || 'Free Size').slice(0, 30);
      const qty = Math.max(1, Math.min(20, Math.floor(Number(reqItem.qty || 1))));
      const availQty = Number(stockMap[chosenSize] ?? 0);

      if (dbProd.availability === 'out_of_stock' || availQty <= 0) {
        return json({ error: `${dbProd.name} (${chosenSize}) is currently out of stock.` }, 400);
      }
      if (qty > availQty) {
        return json({ error: `Only ${availQty} piece(s) left in ${dbProd.name} (${chosenSize}).` }, 400);
      }

      const unitPrice = Number(dbProd.price || 0);
      subtotal += unitPrice * qty;
      const rawImg = String(dbProd.image || '').trim();
      const safeImg = (rawImg && !rawImg.startsWith('data:')) ? rawImg : `/api/product-image?id=${dbProd.id}`;
      verifiedItems.push({
        productId: dbProd.id,
        name: dbProd.name,
        size: chosenSize,
        qty,
        price: unitPrice,
        image: safeImg
      });
    }

    const settingsRaw = await env.DB.prepare("SELECT value FROM settings WHERE key = 'store_config'").first('value');
    const settings = settingsRaw ? JSON.parse(settingsRaw) : {};
    const promoInput = String(body.promoCode || '').trim().toUpperCase();
    const validPromo = String(settings.promoCode || 'RAJWADI10').trim().toUpperCase();
    const promoPct = Number(settings.promoDiscountPct || 0);
    const discount = promoInput && promoInput === validPromo && promoPct > 0
      ? Math.round((subtotal * promoPct) / 100)
      : 0;

    const afterDisc = Math.max(0, subtotal - discount);
    const freeAbove = Number(settings.freeShippingAbove ?? 1999);
    const stdFee = Number(settings.shippingFee ?? 99);
    const shipping = subtotal === 0 || afterDisc >= freeAbove ? 0 : stdFee;
    const total = afterDisc + shipping;
    const amountPaise = Math.round(total * 100);
    if (amountPaise < 100) {
      return json({ error: 'Minimum payable amount is ₹1.' }, 400);
    }

    const customer = await verifyCustomer(request, env).catch(() => null);
    const email = String(body.email || (customer && customer.email) || '').trim().slice(0, 120);
    const receipt = `TC-${new Date().getFullYear()}-${Math.floor(1000 + Math.random() * 9000)}`;

    const rzpRes = await fetch('https://api.razorpay.com/v1/orders', {
      method: 'POST',
      headers: {
        Authorization: `Basic ${btoa(`${keyId}:${keySecret}`)}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        amount: amountPaise,
        currency: 'INR',
        receipt,
        notes: {
          store: 'Tadko Chhayo',
          customerName: String(body.customerName).slice(0, 80),
          phone: String(body.phone).slice(0, 20)
        }
      })
    });

    const rzpData = await rzpRes.json().catch(() => ({}));
    if (!rzpRes.ok || !rzpData.id) {
      const msg = (rzpData.error && rzpData.error.description) || 'Unable to create Razorpay payment order.';
      return json({ error: msg }, 502);
    }

    const addrDetails = body.addressDetails && typeof body.addressDetails === 'object' ? body.addressDetails : {};
    const orderPayloadToken = await createObjectToken(env, {
      role: 'rzp_checkout',
      receipt,
      razorpayOrderId: rzpData.id,
      customerName: String(body.customerName).slice(0, 120),
      phone: String(body.phone).slice(0, 40),
      email,
      address: String(body.address).slice(0, 500),
      addressDetails: addrDetails,
      items: verifiedItems,
      subtotal,
      discount,
      shipping,
      total
    }, 1000 * 60 * 30);

    return json({
      ok: true,
      keyId,
      razorpayOrderId: rzpData.id,
      amount: rzpData.amount,
      currency: rzpData.currency || 'INR',
      receipt,
      totals: { subtotal, discount, shipping, total },
      orderPayloadToken
    });
  }

  if (action === 'verify') {
    const rzpOrderId = String(body.razorpay_order_id || '').trim();
    const rzpPaymentId = String(body.razorpay_payment_id || '').trim();
    const rzpSignature = String(body.razorpay_signature || '').trim().toLowerCase();
    const orderPayloadToken = String(body.orderPayloadToken || '').trim();

    if (!rzpOrderId || !rzpPaymentId || !rzpSignature || !orderPayloadToken) {
      return json({ error: 'Incomplete payment verification data.' }, 400);
    }

    const tokenData = await verifySignedToken(orderPayloadToken, env);
    if (!tokenData || tokenData.role !== 'rzp_checkout' || tokenData.razorpayOrderId !== rzpOrderId) {
      return json({ error: 'Payment session expired or mismatched. Please contact support if amount was debited.' }, 403);
    }

    const expectedSig = await hmacSha256Hex(keySecret, `${rzpOrderId}|${rzpPaymentId}`);
    if (!timingSafeEqualStr(expectedSig, rzpSignature)) {
      return json({ error: 'Invalid payment signature. Payment could not be verified.' }, 400);
    }

    const existing = await env.DB.prepare('SELECT id FROM orders WHERE id = ?').bind(tokenData.receipt).first('id');
    const finalAddrDetails = Object.assign({}, tokenData.addressDetails || {}, {
      razorpayOrderId: rzpOrderId,
      razorpayPaymentId: rzpPaymentId
    });

    let summaryMailRes = { sent: false };
    if (!existing) {
      await env.DB.prepare(`
        INSERT INTO orders (id, customer_name, phone, email, address, address_json, payment_method, items_json, subtotal, discount, shipping, total, status)
        VALUES (?, ?, ?, ?, ?, ?, 'Razorpay Online', ?, ?, ?, ?, ?, 'Confirmed')
      `).bind(
        tokenData.receipt,
        tokenData.customerName,
        tokenData.phone,
        tokenData.email || '',
        tokenData.address,
        JSON.stringify(finalAddrDetails),
        JSON.stringify(tokenData.items || []),
        Number(tokenData.subtotal || 0),
        Number(tokenData.discount || 0),
        Number(tokenData.shipping || 0),
        Number(tokenData.total || 0)
      ).run();
      await deductProductStock(env.DB, tokenData.items || []);

      // Email #1: Order Summary + Product Photo + Track Link
      summaryMailRes = await trySendOrderEmail(env, {
        id: tokenData.receipt,
        customerName: tokenData.customerName,
        phone: tokenData.phone,
        email: tokenData.email || '',
        address: tokenData.address,
        addressDetails: finalAddrDetails,
        paymentMethod: 'Razorpay Online',
        items: tokenData.items || [],
        subtotal: Number(tokenData.subtotal || 0),
        discount: Number(tokenData.discount || 0),
        shipping: Number(tokenData.shipping || 0),
        total: Number(tokenData.total || 0),
        status: 'Confirmed',
        createdAt: new Date().toISOString()
      }, 'summary');
    }

    return json({
      ok: true,
      order: { id: tokenData.receipt, status: 'Confirmed', paymentId: rzpPaymentId },
      summaryEmailSent: summaryMailRes.sent,
      emailSent: false,
      emailRecipient: summaryMailRes.to || ''
    }, 201);
  }

  return json({ error: 'Unknown payment action.' }, 400);
}
