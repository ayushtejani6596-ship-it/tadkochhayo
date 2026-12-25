import {
  createCustomerToken,
  consumeRateLimit,
  ensureSchemaAndSeed,
  hashPassword,
  json,
  verifyCustomer,
  verifyOtpVerifiedToken,
  verifyPassword,
  verifyPasswordResetToken
} from './_utils.js';

const LOWERCASE_EMAIL_RE = /^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$/;
const NAME_WORDS_RE = /^[A-Za-z]+(?:\s+[A-Za-z]+)*$/;
const TEN_DIGITS_RE = /^\d{10}$/;

function parseAddresses(raw) {
  try {
    const arr = JSON.parse(raw || '[]');
    return Array.isArray(arr) ? arr : [];
  } catch (_) {
    return [];
  }
}

export async function onRequestGet({ request, env }) {
  if (!env || !env.DB) return json({ error: 'D1 not bound' }, 503);
  await ensureSchemaAndSeed(env.DB);
  const customer = await verifyCustomer(request, env);
  if (!customer) return json({ error: 'Unauthorized' }, 401);

  const row = await env.DB.prepare(
    'SELECT id, name, email, phone, saved_addresses_json FROM customers WHERE id = ?'
  ).bind(customer.id).first();

  if (!row) return json({ ok: true, user: { ...customer, savedAddresses: [] } });
  return json({
    ok: true,
    user: {
      id: row.id,
      name: row.name,
      email: row.email,
      phone: row.phone,
      savedAddresses: parseAddresses(row.saved_addresses_json)
    }
  });
}

export async function onRequestPost({ request, env }) {
  if (!env || !env.DB) return json({ error: 'D1 not bound' }, 503);
  await ensureSchemaAndSeed(env.DB);

  const body = await request.json().catch(() => ({}));
  const action = String(body.action || '').toLowerCase();

  if (action === 'signup') {
    const name = String(body.name || '').trim().replace(/\s+/g, ' ');
    const rawEmail = String(body.email || '').trim();
    const phone = String(body.phone || '').trim();
    const password = String(body.password || '');

    if (name.length < 2 || !NAME_WORDS_RE.test(name)) {
      return json({ error: 'Full Name must contain letters/words only (no numbers or symbols).' }, 400);
    }
    if (!TEN_DIGITS_RE.test(phone)) {
      return json({ error: 'Mobile number must be exactly 10 digits (numbers only).' }, 400);
    }
    if (/[A-Z]/.test(rawEmail)) {
      return json({ error: 'Email ID must be in small (lowercase) letters only.' }, 400);
    }
    if (!LOWERCASE_EMAIL_RE.test(rawEmail)) {
      return json({ error: 'Please enter a valid lowercase Email ID (e.g. name@gmail.com).' }, 400);
    }
    if (password.length < 10) {
      return json({ error: 'Password must be at least 10 characters.' }, 400);
    }

    const otpToken = String(body.otpToken || '').trim();
    if (!(await verifyOtpVerifiedToken(otpToken, env, rawEmail, phone))) {
      return json({ error: 'Please verify your 6-digit OTP before creating your account.' }, 403);
    }

    const email = rawEmail;
    const existing = await env.DB.prepare('SELECT id FROM customers WHERE email = ?').bind(email).first('id');
    if (existing) {
      return json({ error: 'An account with this Email ID already exists. Please Sign In.' }, 409);
    }
    const existingPhone = await env.DB.prepare('SELECT id FROM customers WHERE phone = ? OR phone = ?').bind(phone, `+91${phone}`).first('id');
    if (existingPhone) {
      return json({ error: 'This mobile number is already registered. Please Sign In.' }, 409);
    }

    const { hash, salt } = await hashPassword(password);
    const res = await env.DB.prepare(
      'INSERT INTO customers (name, email, phone, password_hash, salt) VALUES (?, ?, ?, ?, ?)'
    ).bind(name, email, phone, hash, salt).run();

    const user = { id: res.meta?.last_row_id, name, email, phone, savedAddresses: [] };
    const token = await createCustomerToken(env, user);
    return json({ ok: true, token, user }, 201);
  }

  if (action === 'signin') {
    const ip = request.headers.get('CF-Connecting-IP') || 'unknown';
    const emailForLimit = String(body.email || '').trim().toLowerCase().slice(0, 160);
    const ipLimit = await consumeRateLimit(env.DB, `customer-login-ip:${ip}`, 20, 15 * 60 * 1000);
    const accountLimit = await consumeRateLimit(env.DB, `customer-login-account:${emailForLimit}`, 8, 15 * 60 * 1000);
    if (!ipLimit.allowed || !accountLimit.allowed) return json({ error: 'Too many sign-in attempts. Please wait and try again.' }, 429);
    const email = String(body.email || '').trim().toLowerCase();
    const password = String(body.password || '');
    if (!email || !password) {
      return json({ error: 'Please enter your Email ID and Password.' }, 400);
    }

    // Customer password sign-in only. Admin authentication uses /api/admin/login.
    const row = await env.DB.prepare(
      'SELECT id, name, email, phone, password_hash, salt, saved_addresses_json FROM customers WHERE email = ?'
    ).bind(email).first();

    if (!row || !(await verifyPassword(password, row.salt, row.password_hash))) {
      return json({ error: 'Invalid Email ID or Password.' }, 401);
    }

    const user = {
      id: row.id,
      name: row.name,
      email: row.email,
      phone: row.phone,
      savedAddresses: parseAddresses(row.saved_addresses_json)
    };
    const token = await createCustomerToken(env, user);
    return json({ ok: true, isAdmin: false, token, user });
  }

  if (action === 'reset_password') {
    const email = String(body.email || '').trim().toLowerCase();
    const newPassword = String(body.newPassword || '');
    const resetToken = String(body.resetToken || '').trim();
    if (!LOWERCASE_EMAIL_RE.test(email)) {
      return json({ error: 'Please enter a valid Email ID.' }, 400);
    }
    if (newPassword.length < 10) {
      return json({ error: 'New password must be at least 10 characters.' }, 400);
    }
    if (!(await verifyPasswordResetToken(resetToken, env, email))) {
      return json({ error: 'Reset OTP session expired. Please verify OTP again.' }, 403);
    }
    const { hash, salt } = await hashPassword(newPassword);
    await env.DB.prepare('UPDATE customers SET password_hash = ?, salt = ? WHERE email = ?')
      .bind(hash, salt, email).run();
    const row = await env.DB.prepare(
      'SELECT id, name, email, phone, saved_addresses_json FROM customers WHERE email = ?'
    ).bind(email).first();
    if (!row) return json({ error: 'Account not found.' }, 404);
    const user = {
      id: row.id,
      name: row.name,
      email: row.email,
      phone: row.phone,
      savedAddresses: parseAddresses(row.saved_addresses_json)
    };
    const token = await createCustomerToken(env, user);
    return json({ ok: true, token, user });
  }

  return json({ error: 'Unknown auth action' }, 400);
}

function sanitizeAddress(a) {
  return {
    id: String(a.id || `addr_${Date.now()}_${Math.floor(Math.random() * 1000)}`).slice(0, 50),
    label: String(a.label || 'Home').slice(0, 30),
    orderFor: a.orderFor === 'other' ? 'other' : 'self',
    recipientName: String(a.recipientName || '').trim().slice(0, 100),
    phone: String(a.phone || '').replace(/\D/g, '').slice(0, 10),
    altPhone: String(a.altPhone || '').replace(/\D/g, '').slice(0, 10),
    flatNo: String(a.flatNo || '').trim().slice(0, 120),
    societyName: String(a.societyName || '').trim().slice(0, 140),
    landmark: String(a.landmark || '').trim().slice(0, 140),
    postOffice: String(a.postOffice || '').trim().slice(0, 100),
    district: String(a.district || '').trim().slice(0, 80),
    state: String(a.state || '').trim().slice(0, 80),
    pincode: String(a.pincode || '').replace(/\D/g, '').slice(0, 6),
    isDefault: Boolean(a.isDefault)
  };
}

export async function onRequestPatch({ request, env }) {
  if (!env || !env.DB) return json({ error: 'D1 not bound' }, 503);
  await ensureSchemaAndSeed(env.DB);
  const customer = await verifyCustomer(request, env);
  if (!customer) return json({ error: 'Unauthorized' }, 401);

  const body = await request.json().catch(() => ({}));
  const action = String(body.action || '').toLowerCase();

  if (action === 'update_profile') {
    const name = String(body.name || '').trim().replace(/\s+/g, ' ');
    const phone = String(body.phone || '').replace(/\D/g, '');
    if (name.length < 2 || !NAME_WORDS_RE.test(name)) {
      return json({ error: 'Full Name must contain letters/words only (no numbers or symbols).' }, 400);
    }
    if (!TEN_DIGITS_RE.test(phone)) {
      return json({ error: 'Mobile number must be exactly 10 digits.' }, 400);
    }

    const dupPhone = await env.DB.prepare('SELECT id FROM customers WHERE (phone = ? OR phone = ?) AND id != ?')
      .bind(phone, `+91${phone}`, customer.id).first('id');
    if (dupPhone) {
      return json({ error: 'This mobile number is already registered with another account.' }, 409);
    }

    await env.DB.prepare('UPDATE customers SET name = ?, phone = ? WHERE id = ?')
      .bind(name, phone, customer.id).run();

    const row = await env.DB.prepare('SELECT id, name, email, phone, saved_addresses_json FROM customers WHERE id = ?')
      .bind(customer.id).first();
    const user = {
      id: row.id,
      name: row.name,
      email: row.email,
      phone: row.phone,
      savedAddresses: parseAddresses(row.saved_addresses_json)
    };
    const token = await createCustomerToken(env, user);
    return json({ ok: true, token, user });
  }

  if (action === 'save_addresses') {
    const rawList = Array.isArray(body.addresses) ? body.addresses : [];
    const cleaned = rawList.slice(0, 8).map(sanitizeAddress).filter((a) => a.flatNo && a.pincode);
    if (cleaned.length > 0 && !cleaned.some((a) => a.isDefault)) {
      cleaned[0].isDefault = true;
    }

    await env.DB.prepare('UPDATE customers SET saved_addresses_json = ? WHERE id = ?')
      .bind(JSON.stringify(cleaned), customer.id).run();

    const row = await env.DB.prepare('SELECT id, name, email, phone, saved_addresses_json FROM customers WHERE id = ?')
      .bind(customer.id).first();
    const user = {
      id: row.id,
      name: row.name,
      email: row.email,
      phone: row.phone,
      savedAddresses: parseAddresses(row.saved_addresses_json)
    };
    return json({ ok: true, user });
  }

  return json({ error: 'Unknown update action' }, 400);
}
