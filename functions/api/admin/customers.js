import { ensureSchemaAndSeed, json, verifyAdmin } from '../_utils.js';

export async function onRequestGet({ request, env }) {
  if (!env || !env.DB) return json({ error: 'D1 not bound' }, 503);
  if (!(await verifyAdmin(request, env))) return json({ error: 'Unauthorized' }, 401);

  await ensureSchemaAndSeed(env.DB);

  const [custRes, ordRes] = await Promise.all([
    env.DB.prepare('SELECT id, name, email, phone, created_at FROM customers ORDER BY created_at DESC').all(),
    env.DB.prepare('SELECT email, phone, total, status FROM orders').all()
  ]);

  const orders = ordRes.results || [];
  const customers = (custRes.results || []).map((c) => {
    const cEmail = String(c.email || '').toLowerCase();
    const cPhone10 = String(c.phone || '').replace(/\D/g, '').slice(-10);
    const matching = orders.filter((o) => {
      const oEmail = String(o.email || '').toLowerCase();
      const oPhone10 = String(o.phone || '').replace(/\D/g, '').slice(-10);
      return (cEmail && oEmail === cEmail) || (cPhone10 && oPhone10 === cPhone10);
    });
    const totalSpent = matching
      .filter((o) => o.status !== 'Cancelled')
      .reduce((sum, o) => sum + Number(o.total || 0), 0);

    return {
      id: c.id,
      name: c.name,
      email: c.email,
      phone: c.phone,
      createdAt: c.created_at,
      orderCount: matching.length,
      totalSpent
    };
  });

  return json({ customers });
}
