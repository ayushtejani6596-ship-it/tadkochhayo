import {
  createAdminToken,
  createCustomerToken,
  ensureSchemaAndSeed,
  hashPassword,
  isValidAdminCredentials,
  json,
  verifyCustomer,
  verifyOtpVerifiedToken,
  verifyPassword
} from './_utils.js';

const LOWERCASE_EMAIL_RE = /^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$/;
const NAME_WORDS_RE = /^[A-Za-z]+(?:\s+[A-Za-z]+)*$/;
const TEN_DIGITS_RE = /^\d{10}$/;

export async function onRequestGet({ request, env }) {
  if (!env || !env.DB) return json({ error: 'D1 not bound' }, 503);
  const customer = await verifyCustomer(request, env);
  if (!customer) return json({ error: 'Unauthorized' }, 401);
  return json({ ok: true, user: customer });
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
    if (password.length < 4) {
      return json({ error: 'Password must be at least 4 characters.' }, 400);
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

    const user = { id: res.meta?.last_row_id, name, email, phone };
    const token = await createCustomerToken(env, user);
    return json({ ok: true, token, user }, 201);
  }

  if (action === 'signin') {
    const email = String(body.email || '').trim().toLowerCase();
    const password = String(body.password || '');
    if (!email || !password) {
      return json({ error: 'Please enter your Email ID and Password.' }, 400);
    }

    // Allow Admin Email ID + Password directly through Sign In -> opens Admin Panel
    if (isValidAdminCredentials(env || {}, email, password)) {
      const adminToken = await createAdminToken(env || {}, email);
      return json({ ok: true, isAdmin: true, token: adminToken });
    }

    const row = await env.DB.prepare(
      'SELECT id, name, email, phone, password_hash, salt FROM customers WHERE email = ?'
    ).bind(email).first();

    if (!row || !(await verifyPassword(password, row.salt, row.password_hash))) {
      return json({ error: 'Invalid Email ID or Password.' }, 401);
    }

    const user = { id: row.id, name: row.name, email: row.email, phone: row.phone };
    const token = await createCustomerToken(env, user);
    return json({ ok: true, isAdmin: false, token, user });
  }

  return json({ error: 'Unknown auth action' }, 400);
}
