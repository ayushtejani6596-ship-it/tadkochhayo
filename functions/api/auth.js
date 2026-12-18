import {
  createCustomerToken,
  ensureSchemaAndSeed,
  hashPassword,
  json,
  verifyCustomer,
  verifyPassword
} from './_utils.js';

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
    const name = String(body.name || '').trim();
    const email = String(body.email || '').trim().toLowerCase();
    const phone = String(body.phone || '').trim();
    const password = String(body.password || '');

    if (!name || !email || !phone || password.length < 4) {
      return json({ error: 'Please fill name, email, phone, and password (min 4 chars).' }, 400);
    }

    const existing = await env.DB.prepare('SELECT id FROM customers WHERE email = ?').bind(email).first('id');
    if (existing) {
      return json({ error: 'An account with this email already exists. Please sign in.' }, 409);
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
      return json({ error: 'Please enter email and password.' }, 400);
    }

    const row = await env.DB.prepare(
      'SELECT id, name, email, phone, password_hash, salt FROM customers WHERE email = ?'
    ).bind(email).first();

    if (!row || !(await verifyPassword(password, row.salt, row.password_hash))) {
      return json({ error: 'Invalid email or password.' }, 401);
    }

    const user = { id: row.id, name: row.name, email: row.email, phone: row.phone };
    const token = await createCustomerToken(env, user);
    return json({ ok: true, token, user });
  }

  return json({ error: 'Unknown auth action' }, 400);
}
