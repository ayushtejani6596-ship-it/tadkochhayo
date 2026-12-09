export function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json',
      'Cache-Control': 'no-store'
    }
  });
}

function getSecret(env) {
  return env.TOKEN_SECRET || `${env.ADMIN_PASSWORD || 'tadko2026'}::tadko-chhayo-hmac-key`;
}

async function signPayload(payloadB64, secret) {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey(
    'raw',
    enc.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const sig = await crypto.subtle.sign('HMAC', key, enc.encode(payloadB64));
  return btoa(String.fromCharCode(...new Uint8Array(sig)))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
}

export async function createAdminToken(env) {
  const payload = {
    role: 'admin',
    exp: Date.now() + 1000 * 60 * 60 * 24 * 7 // 7 days
  };
  const payloadB64 = btoa(JSON.stringify(payload))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
  const sig = await signPayload(payloadB64, getSecret(env));
  return `${payloadB64}.${sig}`;
}

export async function verifyAdmin(request, env) {
  const auth = request.headers.get('Authorization') || '';
  if (!auth.startsWith('Bearer ')) return false;
  const token = auth.slice(7).trim();
  const parts = token.split('.');
  if (parts.length !== 2) return false;

  const [payloadB64, providedSig] = parts;
  const expectedSig = await signPayload(payloadB64, getSecret(env));
  if (providedSig.length !== expectedSig.length) return false;

  let diff = 0;
  for (let i = 0; i < providedSig.length; i++) {
    diff |= providedSig.charCodeAt(i) ^ expectedSig.charCodeAt(i);
  }
  if (diff !== 0) return false;

  try {
    const padded = payloadB64.replace(/-/g, '+').replace(/_/g, '/');
    const data = JSON.parse(atob(padded));
    return data && data.role === 'admin' && Number(data.exp) > Date.now();
  } catch (_) {
    return false;
  }
}

const SEED_CATEGORIES = [
  ['Kurtas', 'kurtas', 'કુર્તા', 'Straight, A-line & festive zari-yoke kurtas', 'assets/products/sindoor-kurta.svg', 1, 1],
  ['Kurta Sets', 'kurta-sets', 'કુર્તા સેટ', '3-piece heritage kurta, palazzo & dupatta ensembles', 'assets/products/marigold-kurta-set.svg', 2, 1],
  ['Sarees', 'sarees', 'સાડી', 'Handcrafted Bandhani, Patola & silk drapes', 'assets/products/bandhani-saree.svg', 3, 1],
  ['Lehengas', 'lehengas', 'લહેંગા', 'Bridal & sangeet flared zari ghagra cholis', 'assets/products/royal-bridal-lehenga.svg', 4, 1],
  ['Anarkali & Suits', 'anarkali-suits', 'અનારકલી', 'Kalidar royal silhouettes for grand celebrations', 'assets/products/rani-anarkali.svg', 5, 1],
  ['Dupattas', 'dupattas', 'દુપટ્ટા', 'Gajji silk, organza & bandhej finishing drapes', 'assets/products/zari-dupatta.svg', 6, 1]
];

const SEED_PRODUCTS = [
  ['TC-KRT-101', 'Sindoor Zari Yoke Straight Kurta', 'kurtas', 1799, 2599, '["XS","S","M","L","XL","XXL"]', 'Crimson Red', '#9E1422', 'Chanderi Silk', 'Festive', 'Straight', 'in_stock', 'Bestseller', 1, 'assets/products/sindoor-kurta.svg', 'Hand-finished Chanderi silk straight kurta in royal sindoor red with antique gold gota-patti neckline and scalloped zari hem.'],
  ['TC-KRT-102', 'Rajwadi Ivory & Maroon Heritage Kurta', 'kurtas', 1499, 2199, '["S","M","L","XL"]', 'Ivory Cream', '#EFE4D4', 'Pure Cotton', 'Everyday Ethnic', 'A-Line', 'warehouse_only', 'New', 1, 'assets/products/ivory-chanderi-kurta.svg', 'Breathable handloom cotton A-line kurta accented with deep maroon yoke work and subtle golden butti.'],
  ['TC-SET-201', 'Marigold & Crimson 3-Piece Kurta Set', 'kurta-sets', 2999, 4299, '["XS","S","M","L","XL","XXL"]', 'Marigold', '#D9821E', 'Silk Blend', 'Haldi & Mehendi', 'Straight', 'in_stock', 'Festive Edit', 1, 'assets/products/marigold-kurta-set.svg', 'Vibrant marigold-saffron kurta paired with crimson zari palazzo trousers and a bordered festive dupatta.'],
  ['TC-SET-202', 'Panna Emerald Zardozi Kurta Suit Set', 'kurta-sets', 3499, 4999, '["S","M","L","XL","XXL"]', 'Emerald Green', '#145943', 'Gajji Silk', 'Wedding & Bridal', 'Straight', 'warehouse_only', 'Bestseller', 1, 'assets/products/emerald-kurta-set.svg', 'Rich royal emerald Gajji silk kurta set contrasted with deep sindoor-red silk dupatta and gold zari border.'],
  ['TC-SET-203', 'Noor Ivory & Sindoor Festive Kurta Set', 'kurta-sets', 2699, 3799, '["XS","S","M","L","XL"]', 'Ivory Cream', '#EFE4D4', 'Muslin', 'Festive', 'Straight', 'in_stock', 'New', 0, 'assets/products/ivory-festive-set.svg', 'Featherlight festive muslin set featuring hand-embroidered antique gold motifs and contrast crimson trim.'],
  ['TC-ANR-301', 'Rani Padmavati Kalidar Anarkali', 'anarkali-suits', 4499, 6299, '["S","M","L","XL","XXL"]', 'Rani Pink', '#B3194F', 'Georgette', 'Wedding & Bridal', 'Anarkali', 'in_stock', 'Rajwadi Royal', 1, 'assets/products/rani-anarkali.svg', '24-kali flowing Rani pink georgette Anarkali detailed with antique gold zari panels and wide ceremonial border.'],
  ['TC-ANR-302', 'Mehendi Bagh Flared Anarkali Suit', 'anarkali-suits', 3899, 5499, '["XS","S","M","L","XL"]', 'Emerald Green', '#285C3A', 'Chanderi Silk', 'Haldi & Mehendi', 'Anarkali', 'made_to_order', 'New', 0, 'assets/products/mehendi-anarkali.svg', 'Mehendi-green Chanderi silk kalidar silhouette highlighted with hand-woven golden neckline medallion.'],
  ['TC-SAR-401', 'Kutch Bandhani Zari Border Saree', 'sarees', 4999, 6999, '["Free Size"]', 'Crimson Red', '#A6111F', 'Gajji Silk', 'Wedding & Bridal', 'Draped', 'in_stock', 'Bestseller', 1, 'assets/products/bandhani-saree.svg', 'Authentic crimson Gajji silk saree adorned with fine Kutchi bandhej dots and golden woven pallu.'],
  ['TC-SAR-402', 'Patan Heritage Patola Silk Saree', 'sarees', 6499, 8999, '["Free Size"]', 'Maroon', '#6E1432', 'Gajji Silk', 'Wedding & Bridal', 'Draped', 'warehouse_only', 'Heirloom', 1, 'assets/products/patola-saree.svg', 'Timeless deep wine-maroon Patola-inspired silk saree with teal-emerald contrast blouse and gold border.'],
  ['TC-LEH-501', 'Maharani Sindoor Bridal Lehenga', 'lehengas', 11999, 15999, '["S","M","L","XL"]', 'Crimson Red', '#8E0D19', 'Velvet', 'Wedding & Bridal', 'Flared', 'made_to_order', 'Bridal Edit', 1, 'assets/products/royal-bridal-lehenga.svg', 'Grand crimson bridal velvet lehenga crafted with intricate Rajwadi arch embroidery, matching choli, and net dupatta.'],
  ['TC-LEH-502', 'Kesariya Haldi Festive Lehenga Set', 'lehengas', 5999, 8499, '["XS","S","M","L","XL"]', 'Marigold', '#E09D2B', 'Organza', 'Haldi & Mehendi', 'Flared', 'in_stock', 'Festive Edit', 0, 'assets/products/haldi-lehenga.svg', 'Luminous marigold organza lehenga set with deep maroon velvet blouse and sunlit golden gota arches.'],
  ['TC-DUP-601', 'Shahi Bandhej Gold Zari Dupatta', 'dupattas', 1299, 1899, '["Free Size"]', 'Crimson Red', '#9A1322', 'Gajji Silk', 'Festive', 'Draped', 'in_stock', 'New', 0, 'assets/products/zari-dupatta.svg', 'Pure Gajji silk crimson dupatta studded with fine golden bandhej chakras and rich four-sided zari pallu.']
];

const DEFAULT_SETTINGS = {
  storeName: 'Tadko Chhayo',
  gujaratiName: 'તડકો છાંયો',
  tagline: 'Royal Rajwadi Women’s Ethnic Wear',
  announcementText: '✦ RAJWADI FESTIVE EDIT LIVE • USE CODE RAJWADI10 FOR 10% OFF • FREE SHIPPING ABOVE ₹1,999 ✦',
  whatsappNumber: '919999999999',
  supportEmail: 'hello@tadkochhayo.com',
  freeShippingAbove: 1999,
  shippingFee: 99,
  promoCode: 'RAJWADI10',
  promoDiscountPct: 10,
  comingSoonMode: false
};

export async function ensureSchemaAndSeed(db) {
  await db.batch([
    db.prepare(`CREATE TABLE IF NOT EXISTS categories (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      slug TEXT NOT NULL UNIQUE,
      gujarati TEXT DEFAULT '',
      description TEXT DEFAULT '',
      image TEXT DEFAULT '',
      sort_order INTEGER DEFAULT 1,
      active INTEGER DEFAULT 1
    )`),
    db.prepare(`CREATE TABLE IF NOT EXISTS products (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      sku TEXT NOT NULL,
      name TEXT NOT NULL,
      category_slug TEXT NOT NULL,
      price INTEGER NOT NULL,
      mrp INTEGER NOT NULL,
      sizes_json TEXT DEFAULT '["S","M","L","XL"]',
      color TEXT DEFAULT '',
      color_hex TEXT DEFAULT '#9E1422',
      fabric TEXT DEFAULT '',
      occasion TEXT DEFAULT '',
      silhouette TEXT DEFAULT '',
      availability TEXT DEFAULT 'in_stock',
      badge TEXT DEFAULT '',
      featured INTEGER DEFAULT 0,
      image TEXT DEFAULT '',
      description TEXT DEFAULT '',
      created_at TEXT DEFAULT (datetime('now'))
    )`),
    db.prepare(`CREATE TABLE IF NOT EXISTS orders (
      id TEXT PRIMARY KEY,
      customer_name TEXT NOT NULL,
      phone TEXT NOT NULL,
      email TEXT DEFAULT '',
      address TEXT NOT NULL,
      payment_method TEXT DEFAULT 'COD',
      items_json TEXT NOT NULL,
      subtotal INTEGER NOT NULL,
      discount INTEGER DEFAULT 0,
      shipping INTEGER DEFAULT 0,
      total INTEGER NOT NULL,
      status TEXT DEFAULT 'Pending',
      created_at TEXT DEFAULT (datetime('now'))
    )`),
    db.prepare(`CREATE TABLE IF NOT EXISTS settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    )`)
  ]);

  const catCount = await db.prepare('SELECT COUNT(*) AS cnt FROM categories').first('cnt');
  if (!catCount) {
    const stmts = SEED_CATEGORIES.map((row) =>
      db.prepare('INSERT OR IGNORE INTO categories (name, slug, gujarati, description, image, sort_order, active) VALUES (?, ?, ?, ?, ?, ?, ?)').bind(...row)
    );
    await db.batch(stmts);
  }

  const prodCount = await db.prepare('SELECT COUNT(*) AS cnt FROM products').first('cnt');
  if (!prodCount) {
    const stmts = SEED_PRODUCTS.map((row) =>
      db.prepare(`INSERT INTO products (sku, name, category_slug, price, mrp, sizes_json, color, color_hex, fabric, occasion, silhouette, availability, badge, featured, image, description)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).bind(...row)
    );
    await db.batch(stmts);
  }

  const settingsRow = await db.prepare("SELECT value FROM settings WHERE key = 'store_config'").first('value');
  if (!settingsRow) {
    await db.prepare("INSERT OR IGNORE INTO settings (key, value) VALUES ('store_config', ?)").bind(JSON.stringify(DEFAULT_SETTINGS)).run();
  }
}

export function mapCategoryRow(r) {
  return {
    id: r.id,
    name: r.name,
    slug: r.slug,
    gujarati: r.gujarati || '',
    description: r.description || '',
    image: r.image || '',
    sortOrder: Number(r.sort_order || 1),
    active: Boolean(r.active)
  };
}

export function mapProductRow(r) {
  let sizes = ['S', 'M', 'L', 'XL'];
  try {
    sizes = JSON.parse(r.sizes_json || '[]');
  } catch (_) {}
  return {
    id: r.id,
    sku: r.sku,
    name: r.name,
    categorySlug: r.category_slug,
    price: Number(r.price),
    mrp: Number(r.mrp),
    sizes,
    color: r.color || '',
    colorHex: r.color_hex || '#9E1422',
    fabric: r.fabric || '',
    occasion: r.occasion || '',
    silhouette: r.silhouette || '',
    availability: r.availability || 'in_stock',
    badge: r.badge || '',
    featured: Boolean(r.featured),
    image: r.image || '',
    description: r.description || ''
  };
}

export function mapOrderRow(r) {
  let items = [];
  try {
    items = JSON.parse(r.items_json || '[]');
  } catch (_) {}
  return {
    id: r.id,
    customerName: r.customer_name,
    phone: r.phone,
    email: r.email || '',
    address: r.address,
    paymentMethod: r.payment_method || 'COD',
    items,
    subtotal: Number(r.subtotal),
    discount: Number(r.discount || 0),
    shipping: Number(r.shipping || 0),
    total: Number(r.total),
    status: r.status || 'Pending',
    createdAt: r.created_at
  };
}
