
export async function consumeRateLimit(db, key, limit = 5, windowMs = 15 * 60 * 1000) {
  const now = Date.now();
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(String(key).slice(0, 180)));
  const rateKey = btoa(String.fromCharCode(...new Uint8Array(digest))).replace(/[^a-zA-Z0-9]/g, '').slice(0, 48);
  const row = await db.prepare(`
    INSERT INTO otp_rate_limits (rate_key, window_start, request_count)
    VALUES (?, ?, 1)
    ON CONFLICT(rate_key) DO UPDATE SET
      request_count = CASE WHEN ? - window_start >= ? THEN 1 ELSE MIN(request_count + 1, ?) END,
      window_start = CASE WHEN ? - window_start >= ? THEN ? ELSE window_start END,
      updated_at = datetime('now')
    RETURNING window_start, request_count
  `).bind(rateKey, now, now, windowMs, limit + 1, now, windowMs, now).first();
  const count = Number(row?.request_count || 0);
  if (count > limit) {
    return { allowed: false, remaining: 0, retryAfterSeconds: Math.max(1, Math.ceil((windowMs - (now - Number(row.window_start))) / 1000)) };
  }
  return { allowed: true, remaining: Math.max(0, limit - count), retryAfterSeconds: 0 };
}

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
  const secret = String((env && env.TOKEN_SECRET) || '');
  if (secret.length >= 32) return secret;
  return `${(env && env.ADMIN_PASSWORD) || 'tadko2026'}::tadko-chhayo-hmac-key`;
}

function toBase64Url(bytes) {
  let bin = '';
  for (let i = 0; i < bytes.length; i++) {
    bin += String.fromCharCode(bytes[i]);
  }
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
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
  return toBase64Url(new Uint8Array(sig));
}

export async function createObjectToken(env, payloadObj, ttlMs = 1000 * 60 * 30) {
  const payload = Object.assign({}, payloadObj, { exp: Date.now() + ttlMs });
  const payloadB64 = toBase64Url(new TextEncoder().encode(JSON.stringify(payload)));
  const sig = await signPayload(payloadB64, getSecret(env));
  return `${payloadB64}.${sig}`;
}

export async function verifySignedToken(token, env) {
  const parts = String(token || '').split('.');
  if (parts.length !== 2) return null;
  const [payloadB64, providedSig] = parts;
  const expectedSig = await signPayload(payloadB64, getSecret(env));
  if (providedSig.length !== expectedSig.length) return null;

  let diff = 0;
  for (let i = 0; i < providedSig.length; i++) {
    diff |= providedSig.charCodeAt(i) ^ expectedSig.charCodeAt(i);
  }
  if (diff !== 0) return null;

  try {
    const padded = payloadB64.replace(/-/g, '+').replace(/_/g, '/');
    const data = JSON.parse(atob(padded));
    if (!data || Number(data.exp) <= Date.now()) return null;
    return data;
  } catch (_) {
    return null;
  }
}

export function isValidAdminCredentials(env, identifier, password) {
  const id = String(identifier || '').trim().toLowerCase();
  const pass = String(password || '');
  const configuredPass = String((env && env.ADMIN_PASSWORD) || '');
  const expectedPass = configuredPass || 'tadko2026';
  if (!id || !pass || pass !== expectedPass) return false;

  const customEmail = String((env && env.ADMIN_EMAIL) || '').trim().toLowerCase();
  const customId = String((env && env.ADMIN_ID) || '').trim().toLowerCase();

  if (customEmail || customId) {
    return Boolean((customEmail && id === customEmail) || (customId && id === customId));
  }
  return id === 'tadkochhayo123@gmail.com' || id === 'tadko_admin';
}

export async function createAdminToken(env, adminId) {
  const payload = {
    role: 'admin',
    adminId: adminId || String(env.ADMIN_EMAIL || env.ADMIN_ID || ''),
    iat: Date.now(),
    exp: Date.now() + 1000 * 60 * 60 * 8
  };
  const payloadB64 = toBase64Url(new TextEncoder().encode(JSON.stringify(payload)));
  const sig = await signPayload(payloadB64, getSecret(env));
  return `${payloadB64}.${sig}`;
}

export async function verifyAdmin(request, env) {
  const auth = request.headers.get('Authorization') || '';
  if (!auth.startsWith('Bearer ')) return false;
  const data = await verifySignedToken(auth.slice(7).trim(), env);
  return Boolean(data && data.role === 'admin' && data.adminId && data.iat && data.exp - data.iat <= 1000 * 60 * 60 * 8);
}

export async function createCustomerToken(env, user) {
  const payload = {
    role: 'customer',
    id: user.id,
    name: user.name,
    email: user.email,
    phone: user.phone,
    exp: Date.now() + 1000 * 60 * 60 * 24 * 30
  };
  const payloadB64 = toBase64Url(new TextEncoder().encode(JSON.stringify(payload)));
  const sig = await signPayload(payloadB64, getSecret(env));
  return `${payloadB64}.${sig}`;
}

function normPhone10(phone) {
  return String(phone || '').replace(/\D/g, '').slice(-10);
}

export async function createOtpVerifiedToken(env, email, phone) {
  const payload = {
    role: 'otp_verified',
    email: String(email || '').trim().toLowerCase(),
    phone: normPhone10(phone),
    exp: Date.now() + 1000 * 60 * 10 // 10 minutes to finish signup
  };
  const payloadB64 = toBase64Url(new TextEncoder().encode(JSON.stringify(payload)));
  const sig = await signPayload(payloadB64, getSecret(env));
  return `${payloadB64}.${sig}`;
}

export async function verifyOtpVerifiedToken(token, env, email, phone) {
  const data = await verifySignedToken(token, env);
  return Boolean(
    data &&
    data.role === 'otp_verified' &&
    data.email === String(email || '').trim().toLowerCase() &&
    data.phone === normPhone10(phone)
  );
}
export async function createPasswordResetToken(env, email) {
  return await createObjectToken(env, {
    role: 'pwd_reset',
    email: String(email || '').trim().toLowerCase()
  }, 1000 * 60 * 10);
}

export async function verifyPasswordResetToken(token, env, email) {
  const data = await verifySignedToken(token, env);
  return Boolean(data && data.role === 'pwd_reset' && data.email === String(email || '').trim().toLowerCase());
}

export async function verifyCustomer(request, env) {
  const auth = request.headers.get('Authorization') || '';
  if (!auth.startsWith('Bearer ')) return null;
  const data = await verifySignedToken(auth.slice(7).trim(), env);
  if (!data || data.role !== 'customer') return null;
  return {
    id: data.id,
    name: data.name,
    email: data.email,
    phone: data.phone
  };
}

export async function hashPassword(password, existingSalt = null) {
  const enc = new TextEncoder();
  const isLegacy = Boolean(existingSalt);
  const saltBytes = existingSalt
    ? Uint8Array.from(atob(existingSalt), (c) => c.charCodeAt(0))
    : crypto.getRandomValues(new Uint8Array(16));
  const saltB64 = existingSalt || btoa(String.fromCharCode(...saltBytes));
  const keyMaterial = await crypto.subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, ['deriveBits']);
  const iterations = isLegacy ? 10000 : 310000;
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', salt: saltBytes, iterations, hash: 'SHA-256' }, keyMaterial, 256
  );
  const hashB64 = btoa(String.fromCharCode(...new Uint8Array(bits)));
  return { hash: isLegacy ? hashB64 : `v2:${hashB64}`, salt: saltB64 };
}

export async function verifyPassword(password, salt, expectedHash) {
  const stored = String(expectedHash || '');
  const version2 = stored.startsWith('v2:');
  const iterations = version2 ? 310000 : 10000;
  const enc = new TextEncoder();
  let saltBytes;
  try { saltBytes = Uint8Array.from(atob(salt), (c) => c.charCodeAt(0)); } catch (_) { return false; }
  const keyMaterial = await crypto.subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', salt: saltBytes, iterations, hash: 'SHA-256' }, keyMaterial, 256);
  const hash = btoa(String.fromCharCode(...new Uint8Array(bits)));
  const expected = version2 ? stored.slice(3) : stored;
  if (hash.length !== expected.length) return false;
  let diff = 0;
  for (let i = 0; i < hash.length; i++) diff |= hash.charCodeAt(i) ^ expected.charCodeAt(i);
  return diff === 0;
}

function buildAngles(base, ext = 'jpg') {
  return [
    `assets/products/${base}-1.${ext}`,
    `assets/products/${base}-2.${ext}`,
    `assets/products/${base}-3.${ext}`,
    `assets/products/${base}-4.${ext}`
  ];
}

const SEED_CATEGORIES = [
  ['Ethnic Wear', 'ethnic-wear', '', 'Timeless Indian silhouettes for every celebration', 'assets/products/bandhani-saree-1.jpg', 1, 1],
  ['Co-ord Sets', 'coord-sets', '', 'Effortless matching sets for a polished look', 'assets/products/marigold-kurta-set-1.jpg', 2, 1],
  ['Kurtis', 'kurtis', '', 'Everyday elegance in comfortable modern kurtis', 'assets/products/sindoor-kurta-1.jpg', 3, 1]
];

const SEED_PRODUCTS = [
  ['TC-KRT-101', 'Sindoor Zari Yoke Straight Kurta', 'kurtis', 1799, 2599, '["XS","S","M","L","XL","XXL"]', 'Crimson Red', '#9E1422', 'Chanderi Silk', 'Festive', 'Straight', 'in_stock', 'Bestseller', 1, 'assets/products/sindoor-kurta-1.jpg', JSON.stringify(buildAngles('sindoor-kurta', 'jpg')), 'Hand-finished Chanderi silk straight kurta in royal sindoor red with antique gold gota-patti neckline and scalloped zari hem.'],
  ['TC-KRT-102', 'Rajwadi Ivory & Maroon Heritage Kurta', 'kurtis', 1499, 2199, '["S","M","L","XL"]', 'Ivory Cream', '#EFE4D4', 'Pure Cotton', 'Everyday Ethnic', 'A-Line', 'warehouse_only', 'New', 1, 'assets/products/ivory-chanderi-kurta-1.jpg', JSON.stringify(buildAngles('ivory-chanderi-kurta', 'jpg')), 'Breathable handloom cotton A-line kurta accented with deep maroon yoke work and subtle golden butti.'],
  ['TC-SET-201', 'Marigold & Crimson 3-Piece Kurta Set', 'coord-sets', 2999, 4299, '["XS","S","M","L","XL","XXL"]', 'Marigold', '#D9821E', 'Silk Blend', 'Haldi & Mehendi', 'Straight', 'in_stock', 'Festive Edit', 1, 'assets/products/marigold-kurta-set-1.jpg', JSON.stringify(buildAngles('marigold-kurta-set', 'jpg')), 'Vibrant marigold-saffron kurta paired with crimson zari palazzo trousers and a bordered festive dupatta.'],
  ['TC-SET-202', 'Panna Emerald Zardozi Kurta Suit Set', 'coord-sets', 3499, 4999, '["S","M","L","XL","XXL"]', 'Emerald Green', '#145943', 'Gajji Silk', 'Wedding & Bridal', 'Straight', 'warehouse_only', 'Bestseller', 1, 'assets/products/emerald-kurta-set-1.jpg', JSON.stringify(buildAngles('emerald-kurta-set', 'jpg')), 'Rich royal emerald Gajji silk kurta set contrasted with deep sindoor-red silk dupatta and gold zari border.'],
  ['TC-SET-203', 'Noor Ivory & Sindoor Festive Kurta Set', 'coord-sets', 2699, 3799, '["XS","S","M","L","XL"]', 'Ivory Cream', '#EFE4D4', 'Muslin', 'Festive', 'Straight', 'in_stock', 'New', 0, 'assets/products/ivory-festive-set-1.jpg', JSON.stringify(buildAngles('ivory-festive-set', 'jpg')), 'Featherlight festive muslin set featuring hand-embroidered antique gold motifs and contrast crimson trim.'],
  ['TC-ANR-301', 'Rani Padmavati Kalidar Anarkali', 'ethnic-wear', 4499, 6299, '["S","M","L","XL","XXL"]', 'Rani Pink', '#B3194F', 'Georgette', 'Wedding & Bridal', 'Anarkali', 'in_stock', 'Rajwadi Royal', 1, 'assets/products/rani-anarkali-1.jpg', JSON.stringify(buildAngles('rani-anarkali', 'jpg')), '24-kali flowing Rani pink georgette Anarkali detailed with antique gold zari panels and wide ceremonial border.'],
  ['TC-ANR-302', 'Mehendi Bagh Flared Anarkali Suit', 'ethnic-wear', 3899, 5499, '["XS","S","M","L","XL"]', 'Emerald Green', '#285C3A', 'Chanderi Silk', 'Haldi & Mehendi', 'Anarkali', 'made_to_order', 'New', 0, 'assets/products/mehendi-anarkali-1.jpg', JSON.stringify(buildAngles('mehendi-anarkali', 'jpg')), 'Mehendi-green Chanderi silk kalidar silhouette highlighted with hand-woven golden neckline medallion.'],
  ['TC-SAR-401', 'Kutch Bandhani Zari Border Saree', 'ethnic-wear', 4999, 6999, '["Free Size"]', 'Crimson Red', '#A6111F', 'Gajji Silk', 'Wedding & Bridal', 'Draped', 'in_stock', 'Bestseller', 1, 'assets/products/bandhani-saree-1.jpg', JSON.stringify(buildAngles('bandhani-saree', 'jpg')), 'Authentic crimson Gajji silk saree adorned with fine Kutchi bandhej dots and golden woven pallu.'],
  ['TC-SAR-402', 'Patan Heritage Patola Silk Saree', 'ethnic-wear', 6499, 8999, '["Free Size"]', 'Maroon', '#6E1432', 'Gajji Silk', 'Wedding & Bridal', 'Draped', 'warehouse_only', 'Heirloom', 1, 'assets/products/patola-saree-1.jpg', JSON.stringify(buildAngles('patola-saree', 'jpg')), 'Timeless deep wine-maroon Patola-inspired silk saree with teal-emerald contrast blouse and gold border.'],
  ['TC-LEH-501', 'Maharani Sindoor Bridal Lehenga', 'ethnic-wear', 11999, 15999, '["S","M","L","XL"]', 'Crimson Red', '#8E0D19', 'Velvet', 'Wedding & Bridal', 'Flared', 'made_to_order', 'Bridal Edit', 1, 'assets/products/royal-bridal-lehenga-1.jpg', JSON.stringify(buildAngles('royal-bridal-lehenga', 'jpg')), 'Grand crimson bridal velvet lehenga crafted with intricate Rajwadi arch embroidery, matching choli, and net dupatta.'],
  ['TC-LEH-502', 'Kesariya Haldi Festive Lehenga Set', 'ethnic-wear', 5999, 8499, '["XS","S","M","L","XL"]', 'Marigold', '#E09D2B', 'Organza', 'Haldi & Mehendi', 'Flared', 'in_stock', 'Festive Edit', 0, 'assets/products/haldi-lehenga-1.jpg', JSON.stringify(buildAngles('haldi-lehenga', 'jpg')), 'Luminous marigold organza lehenga set with deep maroon velvet blouse and sunlit golden gota arches.'],
  ['TC-DUP-601', 'Shahi Bandhej Gold Zari Dupatta', 'ethnic-wear', 1299, 1899, '["Free Size"]', 'Crimson Red', '#9A1322', 'Gajji Silk', 'Festive', 'Draped', 'in_stock', 'New', 0, 'assets/products/zari-dupatta-1.jpg', JSON.stringify(buildAngles('zari-dupatta', 'jpg')), 'Pure Gajji silk crimson dupatta studded with fine golden bandhej chakras and rich four-sided zari pallu.']
];

const DEFAULT_SETTINGS = {
  storeName: 'TADKO CHHAYO',
  tagline: 'Effortless Elegance',
  announcementText: '✦ TADKO CHHAYO · EFFORTLESS ELEGANCE • USE CODE RAJWADI10 FOR 10% OFF • FREE SHIPPING ABOVE ₹1,999 ✦',
  whatsappNumber: '916356095706',
  supportEmail: 'tadkochhayo123@gmail.com',
  freeShippingAbove: 1999,
  shippingFee: 99,
  promoCode: 'RAJWADI10',
  promoDiscountPct: 10,
  comingSoonMode: false
};

const UPGRADE_IMAGES = {
  'TC-KRT-101': buildAngles('sindoor-kurta', 'jpg'),
  'TC-KRT-102': buildAngles('ivory-chanderi-kurta', 'jpg'),
  'TC-SET-201': buildAngles('marigold-kurta-set', 'jpg'),
  'TC-SET-202': buildAngles('emerald-kurta-set', 'jpg'),
  'TC-SET-203': buildAngles('ivory-festive-set', 'jpg'),
  'TC-ANR-301': buildAngles('rani-anarkali', 'jpg'),
  'TC-ANR-302': buildAngles('mehendi-anarkali', 'jpg'),
  'TC-SAR-401': buildAngles('bandhani-saree', 'jpg'),
  'TC-SAR-402': buildAngles('patola-saree', 'jpg'),
  'TC-LEH-501': buildAngles('royal-bridal-lehenga', 'jpg'),
  'TC-LEH-502': buildAngles('haldi-lehenga', 'jpg'),
  'TC-DUP-601': buildAngles('zari-dupatta', 'jpg')
};

const UPGRADE_CAT_IMAGES = {
  'kurtas': 'assets/products/sindoor-kurta-1.jpg',
  'kurta-sets': 'assets/products/marigold-kurta-set-1.jpg',
  'sarees': 'assets/products/bandhani-saree-1.jpg',
  'lehengas': 'assets/products/royal-bridal-lehenga-1.jpg',
  'anarkali-suits': 'assets/products/rani-anarkali-1.jpg',
  'dupattas': 'assets/products/zari-dupatta-1.jpg'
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
      images_json TEXT DEFAULT '[]',
      description TEXT DEFAULT '',
      created_at TEXT DEFAULT (datetime('now'))
    )`),
    db.prepare(`CREATE TABLE IF NOT EXISTS customers (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      email TEXT NOT NULL UNIQUE,
      phone TEXT NOT NULL,
      password_hash TEXT NOT NULL,
      salt TEXT NOT NULL,
      created_at TEXT DEFAULT (datetime('now'))
    )`),
    db.prepare(`CREATE TABLE IF NOT EXISTS otp_verifications (
      email TEXT PRIMARY KEY,
      phone TEXT NOT NULL,
      otp_hash TEXT NOT NULL,
      salt TEXT NOT NULL,
      attempts INTEGER DEFAULT 0,
      expires_at INTEGER NOT NULL,
      created_at TEXT DEFAULT (datetime('now'))
    )`),
    db.prepare(`CREATE TABLE IF NOT EXISTS otp_rate_limits (
      rate_key TEXT PRIMARY KEY,
      window_start INTEGER NOT NULL,
      request_count INTEGER NOT NULL DEFAULT 0,
      updated_at TEXT DEFAULT (datetime('now'))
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
    )`),
    db.prepare(`CREATE TABLE IF NOT EXISTS stock_alerts (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      product_id INTEGER NOT NULL,
      size TEXT NOT NULL DEFAULT '',
      email TEXT NOT NULL,
      notified INTEGER DEFAULT 0,
      created_at TEXT DEFAULT (datetime('now')),
      UNIQUE(product_id, size, email)
    )`),
    db.prepare(`CREATE TABLE IF NOT EXISTS product_reviews (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      product_id INTEGER NOT NULL,
      customer_name TEXT NOT NULL,
      customer_email TEXT NOT NULL DEFAULT '',
      rating INTEGER NOT NULL,
      comment TEXT NOT NULL,
      photo_data TEXT NOT NULL DEFAULT '',
      created_at TEXT DEFAULT (datetime('now'))
    )`)
  ]);

  try {
    await db.prepare("ALTER TABLE products ADD COLUMN images_json TEXT DEFAULT '[]'").run();
  } catch (_) {}
  try {
    await db.prepare("ALTER TABLE products ADD COLUMN stock_json TEXT DEFAULT '{}'").run();
  } catch (_) {}
  try {
    await db.prepare("ALTER TABLE customers ADD COLUMN saved_addresses_json TEXT DEFAULT '[]'").run();
  } catch (_) {}
  try {
    await db.prepare("ALTER TABLE orders ADD COLUMN address_json TEXT DEFAULT '{}'").run();
  } catch (_) {}

  const catCount = await db.prepare('SELECT COUNT(*) AS cnt FROM categories').first('cnt');
  if (!catCount) {
    const stmts = SEED_CATEGORIES.map((row) =>
      db.prepare('INSERT OR IGNORE INTO categories (name, slug, gujarati, description, image, sort_order, active) VALUES (?, ?, ?, ?, ?, ?, ?)').bind(...row)
    );
    await db.batch(stmts);
  } else {
    // Strip Gujarati text & upgrade old single-SVG category thumbnails
    await db.prepare("UPDATE categories SET gujarati = '' WHERE gujarati != ''").run();
    const catUpgrades = Object.entries(UPGRADE_CAT_IMAGES).map(([slug, img]) =>
      db.prepare("UPDATE categories SET image = ? WHERE slug = ? AND (image LIKE 'assets/products/%.svg' OR image = '')").bind(img, slug)
    );
    await db.batch(catUpgrades);
  }

  // Brand taxonomy migration: consolidate the catalogue into the three current collections.
  await db.batch([
    db.prepare("UPDATE products SET category_slug = 'kurtis' WHERE category_slug IN ('kurtas','kurta')"),
    db.prepare("UPDATE products SET category_slug = 'coord-sets' WHERE category_slug IN ('kurta-sets','co-ord-sets')"),
    db.prepare("UPDATE products SET category_slug = 'ethnic-wear' WHERE category_slug IN ('sarees','lehengas','anarkali-suits','dupattas','ethnic')"),
    db.prepare("DELETE FROM categories WHERE slug IN ('kurtas','kurta-sets','sarees','lehengas','anarkali-suits','dupattas')")
  ]);
  const brandCats = [
    ['Ethnic Wear','ethnic-wear','','Timeless Indian silhouettes for every celebration','assets/products/bandhani-saree-1.jpg',1,1],
    ['Co-ord Sets','coord-sets','','Effortless matching sets for a polished look','assets/products/marigold-kurta-set-1.jpg',2,1],
    ['Kurtis','kurtis','','Everyday elegance in comfortable modern kurtis','assets/products/sindoor-kurta-1.jpg',3,1]
  ];
  await db.batch(brandCats.map((c) => db.prepare('INSERT OR IGNORE INTO categories (name,slug,gujarati,description,image,sort_order,active) VALUES (?,?,?,?,?,?,?)').bind(...c)));
  await db.batch([
    db.prepare("UPDATE categories SET name='Ethnic Wear', sort_order=1, active=1 WHERE slug='ethnic-wear'"),
    db.prepare("UPDATE categories SET name='Co-ord Sets', sort_order=2, active=1 WHERE slug='coord-sets'"),
    db.prepare("UPDATE categories SET name='Kurtis', sort_order=3, active=1 WHERE slug='kurtis'")
  ]);

  const prodCount = await db.prepare('SELECT COUNT(*) AS cnt FROM products').first('cnt');
  if (!prodCount) {
    const stmts = SEED_PRODUCTS.map((row) =>
      db.prepare(`INSERT INTO products (sku, name, category_slug, price, mrp, sizes_json, color, color_hex, fabric, occasion, silhouette, availability, badge, featured, image, images_json, description)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).bind(...row)
    );
    await db.batch(stmts);
  } else {
    // Upgrade existing seeded products to multi-angle gallery when still on old single SVGs or SVG previews
    const prodUpgrades = Object.entries(UPGRADE_IMAGES).map(([sku, imgs]) =>
      db.prepare("UPDATE products SET image = ?, images_json = ? WHERE sku = ? AND (images_json IS NULL OR images_json = '[]' OR image LIKE '%.svg' OR images_json LIKE '%.svg%')")
        .bind(imgs[0], JSON.stringify(imgs), sku)
    );
    await db.batch(prodUpgrades);
  }

  const settingsRow = await db.prepare("SELECT value FROM settings WHERE key = 'store_config'").first('value');
  if (!settingsRow) {
    await db.prepare("INSERT OR IGNORE INTO settings (key, value) VALUES ('store_config', ?)").bind(JSON.stringify(DEFAULT_SETTINGS)).run();
  } else {
    try {
      const parsed = JSON.parse(settingsRow);
      let changed = false;
      if (!parsed.whatsappNumber || parsed.whatsappNumber === '919999999999') {
        parsed.whatsappNumber = '916356095706';
        changed = true;
      }
      if (!parsed.supportEmail || parsed.supportEmail === 'hello@tadkochhayo.com' || parsed.supportEmail === 'tadkochhayo123@gamail.com') {
        parsed.supportEmail = 'tadkochhayo123@gmail.com';
        changed = true;
      }
      if (!parsed.storeName || parsed.storeName === 'Tadko Chhayo') {
        parsed.storeName = 'TADKO CHHAYO';
        changed = true;
      }
      if (changed) {
        await db.prepare("UPDATE settings SET value = ? WHERE key = 'store_config'").bind(JSON.stringify(parsed)).run();
      }
    } catch (_) {}
  }
}

export function mapCategoryRow(r) {
  return {
    id: r.id,
    name: r.name,
    slug: r.slug,
    description: r.description || '',
    image: r.image || '',
    sortOrder: Number(r.sort_order || 1),
    active: Boolean(r.active)
  };
}

export function normalizeStockMap(rawStock, sizes = ['S', 'M', 'L', 'XL'], availability = 'in_stock') {
  const out = {};
  const src = rawStock && typeof rawStock === 'object' ? rawStock : {};
  const hasExplicit = Object.keys(src).length > 0;
  for (const s of sizes) {
    if (hasExplicit && src[s] != null && src[s] !== '') {
      out[s] = Math.max(0, Math.floor(Number(src[s]) || 0));
    } else if (!hasExplicit) {
      out[s] = availability === 'out_of_stock' ? 0 : 12;
    } else {
      out[s] = availability === 'out_of_stock' ? 0 : 10;
    }
  }
  return out;
}

export async function deductProductStock(db, items = []) {
  for (const item of items) {
    const row = await db.prepare('SELECT id, sizes_json, stock_json, availability FROM products WHERE id = ?')
      .bind(Number(item.productId)).first();
    if (!row) continue;
    let sizes = ['Free Size'];
    let rawStock = {};
    try { sizes = JSON.parse(row.sizes_json || '[]'); } catch (_) {}
    try { rawStock = JSON.parse(row.stock_json || '{}'); } catch (_) {}
    const stockMap = normalizeStockMap(rawStock, sizes, row.availability);
    const chosenSize = String(item.size || sizes[0] || 'Free Size');
    if (stockMap[chosenSize] != null) {
      stockMap[chosenSize] = Math.max(0, Number(stockMap[chosenSize]) - Math.max(1, Number(item.qty || 1)));
    }
    const totalLeft = sizes.reduce((sum, sz) => sum + Number(stockMap[sz] || 0), 0);
    const nextAvail = totalLeft <= 0 ? 'out_of_stock' : row.availability;
    await db.prepare('UPDATE products SET stock_json = ?, availability = ? WHERE id = ?')
      .bind(JSON.stringify(stockMap), nextAvail, row.id).run();
  }
}

export function mapProductRow(r) {
  let sizes = ['S', 'M', 'L', 'XL'];
  let images = [];
  let rawStock = {};
  try {
    sizes = JSON.parse(r.sizes_json || '[]');
  } catch (_) {}
  try {
    images = JSON.parse(r.images_json || '[]');
  } catch (_) {}
  try {
    rawStock = JSON.parse(r.stock_json || '{}');
  } catch (_) {}
  if (!Array.isArray(images) || images.length === 0) {
    images = r.image ? [r.image] : ['assets/products/sindoor-kurta-1.jpg'];
  }
  const stockBySize = normalizeStockMap(rawStock, sizes, r.availability);
  const totalStock = sizes.reduce((sum, s) => sum + Number(stockBySize[s] || 0), 0);
  return {
    id: r.id,
    sku: r.sku,
    name: r.name,
    categorySlug: r.category_slug,
    price: Number(r.price),
    mrp: Number(r.mrp),
    sizes,
    stockBySize,
    totalStock,
    color: r.color || '',
    colorHex: r.color_hex || '#9E1422',
    fabric: r.fabric || '',
    occasion: r.occasion || '',
    silhouette: r.silhouette || '',
    availability: r.availability || 'in_stock',
    badge: r.badge || '',
    featured: Boolean(r.featured),
    image: images[0],
    images,
    description: r.description || ''
  };
}

export function mapOrderRow(r) {
  let items = [];
  let addressDetails = {};
  try {
    items = JSON.parse(r.items_json || '[]');
  } catch (_) {}
  try {
    const parsed = JSON.parse(r.address_json || '{}');
    if (parsed && typeof parsed === 'object') addressDetails = parsed;
  } catch (_) {}
  return {
    id: r.id,
    customerName: r.customer_name,
    phone: r.phone,
    email: r.email || '',
    address: r.address,
    addressDetails,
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
