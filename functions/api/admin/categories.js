import { ensureSchemaAndSeed, json, verifyAdmin } from '../_utils.js';

export async function onRequestPost({ request, env }) {
  if (!env || !env.DB) return json({ error: 'D1 not bound' }, 503);
  if (!(await verifyAdmin(request, env))) return json({ error: 'Unauthorized' }, 401);
  await ensureSchemaAndSeed(env.DB);

  const c = await request.json();
  if (!c.name || !c.slug) return json({ error: 'Missing category name or slug' }, 400);

  await env.DB.prepare(`
    INSERT INTO categories (name, slug, gujarati, description, image, sort_order, active)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `).bind(
    c.name,
    c.slug,
    c.gujarati || '',
    c.description || '',
    c.image || 'assets/products/sindoor-kurta.svg',
    Number(c.sortOrder || 1),
    c.active === false ? 0 : 1
  ).run();

  return json({ ok: true }, 201);
}

export async function onRequestPut({ request, env }) {
  if (!env || !env.DB) return json({ error: 'D1 not bound' }, 503);
  if (!(await verifyAdmin(request, env))) return json({ error: 'Unauthorized' }, 401);

  const c = await request.json();
  if (!c.id) return json({ error: 'Missing category id' }, 400);

  await env.DB.prepare(`
    UPDATE categories SET name = ?, slug = ?, gujarati = ?, description = ?, image = ?, sort_order = ?, active = ?
    WHERE id = ?
  `).bind(
    c.name,
    c.slug,
    c.gujarati || '',
    c.description || '',
    c.image || 'assets/products/sindoor-kurta.svg',
    Number(c.sortOrder || 1),
    c.active === false ? 0 : 1,
    Number(c.id)
  ).run();

  return json({ ok: true });
}

export async function onRequestDelete({ request, env }) {
  if (!env || !env.DB) return json({ error: 'D1 not bound' }, 503);
  if (!(await verifyAdmin(request, env))) return json({ error: 'Unauthorized' }, 401);

  const id = new URL(request.url).searchParams.get('id');
  if (!id) return json({ error: 'Missing category id' }, 400);

  await env.DB.prepare('DELETE FROM categories WHERE id = ?').bind(Number(id)).run();
  return json({ ok: true });
}
