'use strict';
// Admin API — auth + all administration modules. Server-side RBAC enforced.
const express = require('express');
const multer = require('multer');
const fs = require('fs');
const path = require('path');
const { nanoid } = require('nanoid');
const { q, getRow, run, transaction, notify, audit, nowISO } = require('../db');
const { ok, fail, isEmail, slugify, asInt, asFloat, asBool, flagVal, pick, fullCaps } = require('../util');
const auth = require('../auth');

const router = express.Router();

// ---------- helpers ----------
function getSettings() {
  const rows = q('SELECT key,value FROM settings'); const o = {};
  rows.forEach(r => { let v; try { v = JSON.parse(r.value); } catch { v = r.value; } if (typeof v === 'string' && (v === '1' || v === '0')) v = v === '1'; o[r.key] = v; }); return o;
}
function rangeToBounds(range, from, to) {
  const now = new Date();
  const startOfDay = d => { const x = new Date(d); x.setHours(0, 0, 0, 0); return x; };
  let f, t = new Date(now.getTime()); t.setHours(23, 59, 59, 999);
  switch (range) {
    case 'today': f = startOfDay(now); break;
    case 'yesterday': { const y = new Date(now); y.setDate(y.getDate() - 1); f = startOfDay(y); t = new Date(y); t.setHours(23, 59, 59, 999); break; }
    case 'last7': f = new Date(now.getTime() - 6 * 86400000); f = startOfDay(f); break;
    case 'last30': f = new Date(now.getTime() - 29 * 86400000); f = startOfDay(f); break;
    case 'thisMonth': f = new Date(now.getFullYear(), now.getMonth(), 1); break;
    case 'lastMonth': f = new Date(now.getFullYear(), now.getMonth() - 1, 1); t = new Date(now.getFullYear(), now.getMonth(), 0, 23, 59, 59, 999); break;
    case 'custom': f = from ? new Date(from) : startOfDay(now); t = to ? new Date(to + 'T23:59:59') : new Date(); break;
    default: f = new Date(0);
  }
  return { from: f.toISOString().slice(0, 19).replace('T', ' '), to: t.toISOString().slice(0, 19).replace('T', ' ') };
}

// ---------- public auth ----------
router.post('/login', (req, res) => {
  const { email, password } = req.body || {};
  if (!email || !password) return fail(res, 'Email and password required', 400);
  const u = getRow('SELECT * FROM users WHERE email=?', [String(email).trim().toLowerCase()]);
  if (!u || u.status !== 'active' || !auth.verifyPassword(password, u.password_hash)) return fail(res, 'Invalid credentials', 401);
  const user = { id: u.id, role_id: u.role_id, email: u.email };
  const csrf = nanoid(24);
  auth.issueSession(res, user, { csrfToken: csrf });
  run('UPDATE users SET last_login_at=? WHERE id=?', [nowISO(), u.id]);
  audit({ user_id: u.id, action: 'login', entity: 'user', record_id: u.id, ip: req.ip });
  return ok(res, { user: { id: u.id, name: u.name, email: u.email, role: u.role_id } });
});
router.post('/logout', (req, res) => {
  res.clearCookie(auth.SESSION_COOKIE, { path: '/' });
  res.clearCookie(auth.CSRF_COOKIE, { path: '/' });
  return ok(res, { message: 'Logged out' });
});
// issue a fresh csrf token (call after login or when needed)
router.get('/csrf', (req, res) => { const csrf = nanoid(24); res.cookie(auth.CSRF_COOKIE, csrf, { httpOnly: false, sameSite: 'strict', path: '/', maxAge: 12 * 3600 * 1000 }); return ok(res, { csrf }); });

// ---------- authenticated sub-router ----------
const api = express.Router();
api.use(auth.authenticate);
api.use(auth.csrf);

api.get('/me', (req, res) => ok(res, { user: { id: req.user.id, name: req.user.name, email: req.user.email, role: req.user.role_name, role_slug: req.user.role_slug }, permissions: req.user.perms }));

// file upload (product / banner images)
const uploadDir = process.env.VERCEL
  ? '/tmp/3meem-uploads' // Vercel's FS is read-only; stage uploads in /tmp (demo only — not served)
  : path.join(__dirname, '..', '..', 'public', 'uploads');
try {
  if (!fs.existsSync(uploadDir)) fs.mkdirSync(uploadDir, { recursive: true });
} catch (e) {
  console.warn('[admin] could not create uploadDir', uploadDir, '-', e.message);
}
const upload = multer({ storage: multer.diskStorage({ destination: (r, f, cb) => cb(null, uploadDir), filename: (r, f, cb) => cb(null, nanoid(12) + path.extname(f.originalname).toLowerCase()) }), limits: { fileSize: 5 * 1024 * 1024 }, fileFilter: (r, f, cb) => cb(null, /^image\//.test(f.mimetype)) });
api.post('/upload', auth.requireAny(['products:manage', 'cms:manage', 'collections:manage']), upload.single('file'), (req, res) => {
  if (!req.file) return fail(res, 'No file uploaded'); return ok(res, { url: '/uploads/' + req.file.filename }); });

// ================= DASHBOARD =================
api.get('/dashboard', auth.requireCap('dashboard:view'), (req, res) => {
  const { from, to } = rangeToBounds(req.query.range, req.query.from, req.query.to);
  const r = (sql, p = []) => getRow(sql, p);
  const totals = r(`SELECT
      (SELECT COALESCE(SUM(total),0) FROM orders WHERE payment_status='paid') AS totalRevenue,
      (SELECT COUNT(*) FROM orders) AS totalOrders,
      (SELECT COUNT(*) FROM orders WHERE status='pending') AS pendingOrders,
      (SELECT COUNT(*) FROM orders WHERE status='delivered') AS completedOrders,
      (SELECT COUNT(*) FROM orders WHERE status='cancelled') AS cancelledOrders,
      (SELECT COUNT(*) FROM customers) AS totalCustomers`);
  const today = rangeToBounds('today');
  const month = rangeToBounds('thisMonth');
  const todayRev = r(`SELECT COALESCE(SUM(total),0) t FROM orders WHERE payment_status='paid' AND created_at BETWEEN ? AND ?`, [today.from, today.to]).t;
  const monthRev = r(`SELECT COALESCE(SUM(total),0) t FROM orders WHERE payment_status='paid' AND created_at BETWEEN ? AND ?`, [month.from, month.to]).t;
  const inRange = r(`SELECT COUNT(*) c, COALESCE(SUM(total),0) paid FROM orders WHERE created_at BETWEEN ? AND ?`, [from, to]);
  const paidRange = r(`SELECT COALESCE(SUM(total),0) s FROM orders WHERE payment_status='paid' AND created_at BETWEEN ? AND ?`, [from, to]).s;
  const newCust = r(`SELECT COUNT(*) c FROM customers WHERE created_at BETWEEN ? AND ?`, [from, to]).c;
  const aov = paidRange > 0 ? paidRange / Math.max(1, r(`SELECT COUNT(*) c FROM orders WHERE payment_status='paid' AND created_at BETWEEN ? AND ?`, [from, to]).c) : 0;
  const stock = r(`SELECT
      (SELECT COUNT(*) FROM products WHERE status='active') AS products,
      (SELECT COUNT(*) FROM product_sizes WHERE stock>0) AS inStock,
      (SELECT COUNT(*) FROM product_sizes WHERE stock>0 AND stock<=low_stock_threshold) AS low,
      (SELECT COUNT(*) FROM product_sizes WHERE stock<=0) AS out`);
  const recentOrders = q(`SELECT o.id,o.order_number,o.customer_name,o.status,o.payment_method,o.payment_status,o.total,o.created_at FROM orders o ORDER BY o.id DESC LIMIT 8`);
  const topProducts = q(`SELECT p.id,p.name,p.slug,SUM(oi.qty) qty,SUM(oi.line_total) revenue
                        FROM order_items oi JOIN orders o ON o.id=oi.order_id JOIN products p ON p.id=oi.product_id
                        WHERE o.payment_status='paid' AND o.created_at BETWEEN ? AND ? GROUP BY p.id ORDER BY revenue DESC LIMIT 5`, [from, to]);
  const recentCustomers = q(`SELECT id,name,email,total_spent,orders_count,created_at FROM customers ORDER BY id DESC LIMIT 6`);
  const statusDist = q(`SELECT status, COUNT(*) c FROM orders GROUP BY status`);
  const alerts = q(`SELECT ps.id,p.name,ps.size_ml,ps.stock,ps.low_stock_threshold FROM product_sizes ps JOIN products p ON p.id=ps.product_id WHERE ps.stock<=ps.low_stock_threshold ORDER BY ps.stock ASC`);
  // charts
  const days = []; const d = new Date(from); const e = new Date(to);
  while (d <= e) { days.push(d.toISOString().slice(0, 10)); d.setDate(d.getDate() + 1); }
  const revSeries = q(`SELECT strftime('%Y-%m-%d',created_at) day, COALESCE(SUM(total),0) v FROM orders WHERE payment_status='paid' AND created_at BETWEEN ? AND ? GROUP BY day`, [from, to]);
  const ordSeries = q(`SELECT strftime('%Y-%m-%d',created_at) day, COUNT(*) v FROM orders WHERE created_at BETWEEN ? AND ? GROUP BY day`, [from, to]);
  const revMap = Object.fromEntries(revSeries.map(x => [x.day, x.v]));
  const ordMap = Object.fromEntries(ordSeries.map(x => [x.day, x.v]));
  const revenueChart = days.map(day => ({ day, value: revMap[day] || 0 }));
  const ordersChart = days.map(day => ({ day, value: ordMap[day] || 0 }));
  const byFamily = q(`SELECT p.family, COALESCE(SUM(oi.line_total),0) revenue FROM order_items oi JOIN orders o ON o.id=oi.order_id JOIN products p ON p.id=oi.product_id WHERE o.payment_status='paid' AND o.created_at BETWEEN ? AND ? GROUP BY p.family`, [from, to]);
  const byCity = q(`SELECT o.city, COUNT(*) c, COALESCE(SUM(o.total),0) revenue FROM orders o WHERE o.payment_status='paid' AND o.created_at BETWEEN ? AND ? GROUP BY o.city ORDER BY revenue DESC`, [from, to]);
  return ok(res, {
    kpis: {
      totalRevenue: totals.totalRevenue, todayRevenue: todayRev, monthRevenue: monthRev,
      totalOrders: totals.totalOrders, pendingOrders: totals.pendingOrders, completedOrders: totals.completedOrders, cancelledOrders: totals.cancelledOrders,
      avgOrderValue: Math.round(aov), totalCustomers: totals.totalCustomers, newCustomers: newCust,
      productsInStock: stock.inStock, lowStock: stock.low, outOfStock: stock.out,
      rangeOrders: inRange.c, rangeRevenue: paidRange
    },
    recentOrders, topProducts, recentCustomers, statusDist, alerts,
    charts: { revenue: revenueChart, orders: ordersChart, byFamily, byCity }
  });
});

// ================= PRODUCTS =================
api.get('/products', auth.requireAny(['products:manage', 'dashboard:view']), (req, res) => {
  const rows = q(`SELECT p.*,(SELECT url FROM product_images WHERE product_id=p.id AND is_primary=1) image,
                  (SELECT COUNT(*) FROM product_sizes WHERE product_id=p.id) variants,
                  (SELECT SUM(stock) FROM product_sizes WHERE product_id=p.id) stock
                  FROM products p ORDER BY p.id DESC`);
  return ok(res, { products: rows });
});
function serializeProduct(id) {
  const p = getRow('SELECT * FROM products WHERE id=?', [id]); if (!p) return null;
  p.sizes = q('SELECT * FROM product_sizes WHERE product_id=? ORDER BY size_ml', [id]);
  p.images = q('SELECT * FROM product_images WHERE product_id=? ORDER BY sort_order', [id]);
  p.collections = q('SELECT collection_id FROM product_collections WHERE product_id=?', [id]).map(r => r.collection_id);
  const r = getRow('SELECT AVG(rating) a, COUNT(*) c FROM reviews WHERE product_id=? AND status=?', [id, 'approved']);
  p.rating = r && r.a ? Math.round(r.a * 10) / 10 : 0; p.rating_count = r ? r.c : 0;
  return p;
}
api.get('/products/:id', auth.requireAny(['products:manage', 'dashboard:view']), (req, res) => {
  const p = serializeProduct(asInt(req.params.id)); if (!p) return fail(res, 'Not found', 404); return ok(res, { product: p });
});
api.post('/products', auth.requireCap('products:manage'), (req, res) => {
  const b = req.body || {};
  if (!b.name) return fail(res, 'Name required');
  const slug = b.slug ? slugify(b.slug) : slugify(b.name);
  if (getRow('SELECT id FROM products WHERE slug=?', [slug])) return fail(res, 'Slug already exists');
  const cols = ['name', 'slug', 'brand', 'description', 'gender', 'family', 'notes_top', 'notes_middle', 'notes_base', 'longevity', 'projection', 'tags', 'seo_title', 'seo_description', 'status'];
  const data = pick(b, cols); data.slug = slug; if (!data.status) data.status = 'active'; data.featured = flagVal(b.featured, 0);
  const keys = Object.keys(data); const ph = keys.map(() => '?').join(',');
  run(`INSERT INTO products (${keys.join(',')},created_at,updated_at) VALUES (${ph},?,?)`, [...Object.values(data), nowISO(), nowISO()]);
  const id = getRow('SELECT last_insert_rowid() id').id;
  (b.collections || []).forEach(cid => run('INSERT OR IGNORE INTO product_collections (product_id,collection_id) VALUES (?,?)', [id, asInt(cid)]));
  (b.sizes || []).forEach(s => run('INSERT INTO product_sizes (product_id,size_ml,sku,price,sale_price,stock,low_stock_threshold,status) VALUES (?,?,?,?,?,?,?,?)',
    [id, asInt(s.size_ml), s.sku || ('3M-' + id + '-' + s.size_ml), asFloat(s.price), s.sale_price ? asFloat(s.sale_price) : null, asInt(s.stock), asInt(s.low_stock_threshold, 5), s.status || 'active']));
  (b.images || []).forEach((u, i) => run('INSERT INTO product_images (product_id,url,sort_order,is_primary) VALUES (?,?,?,?)', [id, u, i, i === 0 ? 1 : 0]));
  audit({ user_id: req.user.id, action: 'create', entity: 'product', record_id: id, details: { name: b.name }, ip: req.ip });
  notify({ type: 'product', title: 'Product created', body: b.name, record_type: 'product', record_id: id, roles: ['super_admin', 'store_manager'] });
  return ok(res, { product: serializeProduct(id) }, 201);
});
api.put('/products/:id', auth.requireCap('products:manage'), (req, res) => {
  const id = asInt(req.params.id); if (!getRow('SELECT id FROM products WHERE id=?', [id])) return fail(res, 'Not found', 404);
  const b = req.body || {};
  const cols = ['name', 'brand', 'description', 'gender', 'family', 'notes_top', 'notes_middle', 'notes_base', 'longevity', 'projection', 'tags', 'seo_title', 'seo_description', 'status'];
  const data = pick(b, cols); if (b.slug) data.slug = slugify(b.slug); if (b.featured !== undefined) data.featured = flagVal(b.featured, 0); data.updated_at = nowISO();
  const keys = Object.keys(data);
  run(`UPDATE products SET ${keys.map(k => k + '=?').join(',')} WHERE id=?`, [...Object.values(data), id]);
  if (Array.isArray(b.collections)) { run('DELETE FROM product_collections WHERE product_id=?', [id]); b.collections.forEach(cid => run('INSERT OR IGNORE INTO product_collections (product_id,collection_id) VALUES (?,?)', [id, asInt(cid)])); }
  audit({ user_id: req.user.id, action: 'update', entity: 'product', record_id: id, ip: req.ip });
  return ok(res, { product: serializeProduct(id) });
});
api.delete('/products/:id', auth.requireCap('products:manage'), (req, res) => {
  const id = asInt(req.params.id); const p = getRow('SELECT name FROM products WHERE id=?', [id]); if (!p) return fail(res, 'Not found', 404);
  run('DELETE FROM products WHERE id=?', [id]);
  audit({ user_id: req.user.id, action: 'delete', entity: 'product', record_id: id, details: { name: p.name }, ip: req.ip });
  return ok(res, { message: 'Deleted' });
});
api.post('/products/:id/duplicate', auth.requireCap('products:manage'), (req, res) => {
  const id = asInt(req.params.id); const p = getRow('SELECT * FROM products WHERE id=?', [id]); if (!p) return fail(res, 'Not found', 404);
  run(`INSERT INTO products (name,slug,brand,description,gender,family,notes_top,notes_middle,notes_base,longevity,projection,tags,status,featured,created_at,updated_at)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,0,?,?)`,
    [p.name + ' (copy)', slugify(p.name + '-' + nanoid(4)), p.brand, p.description, p.gender, p.family, p.notes_top, p.notes_middle, p.notes_base, p.longevity, p.projection, p.tags, 'draft', nowISO(), nowISO()]);
  const nid = getRow('SELECT last_insert_rowid() id').id;
  q('SELECT * FROM product_sizes WHERE product_id=?', [id]).forEach(s => run('INSERT INTO product_sizes (product_id,size_ml,sku,price,sale_price,stock,low_stock_threshold,status) VALUES (?,?,?,?,?,?,?,?)', [nid, s.size_ml, s.sku + '-C', s.price, s.sale_price, s.stock, s.low_stock_threshold, s.status]));
  q('SELECT * FROM product_images WHERE product_id=?', [id]).forEach(im => run('INSERT INTO product_images (product_id,url,sort_order,is_primary) VALUES (?,?,?,?)', [nid, im.url, im.sort_order, im.is_primary]));
  q('SELECT collection_id FROM product_collections WHERE product_id=?', [id]).forEach(c => run('INSERT OR IGNORE INTO product_collections (product_id,collection_id) VALUES (?,?)', [nid, c.collection_id]));
  return ok(res, { product: serializeProduct(nid) }, 201);
});
// sizes / variants
api.post('/products/:id/sizes', auth.requireCap('products:manage'), (req, res) => {
  const id = asInt(req.params.id); const s = req.body || {};
  if (!s.size_ml || !s.price) return fail(res, 'size_ml and price required');
  run('INSERT INTO product_sizes (product_id,size_ml,sku,price,sale_price,stock,low_stock_threshold,status) VALUES (?,?,?,?,?,?,?,?)',
    [id, asInt(s.size_ml), s.sku || ('3M-' + id + '-' + s.size_ml), asFloat(s.price), s.sale_price ? asFloat(s.sale_price) : null, asInt(s.stock, 0), asInt(s.low_stock_threshold, 5), s.status || 'active']);
  return ok(res, { size: getRow('SELECT * FROM product_sizes WHERE id=?', [getRow('SELECT last_insert_rowid() id').id]) }, 201);
});
api.put('/sizes/:id', auth.requireCap('products:manage'), (req, res) => {
  const id = asInt(req.params.id); const s = getRow('SELECT * FROM product_sizes WHERE id=?', [id]); if (!s) return fail(res, 'Not found', 404);
  const b = req.body || {};
  const data = pick(b, ['size_ml', 'sku', 'price', 'sale_price', 'stock', 'low_stock_threshold', 'status']);
  if (b.sale_price === '' || b.sale_price == null) data.sale_price = null;
  const keys = Object.keys(data); if (!keys.length) return ok(res, { size: s });
  run(`UPDATE product_sizes SET ${keys.map(k => k + '=?').join(',')} WHERE id=?`, [...Object.values(data), id]);
  return ok(res, { size: getRow('SELECT * FROM product_sizes WHERE id=?', [id]) });
});
api.delete('/sizes/:id', auth.requireCap('products:manage'), (req, res) => {
  const id = asInt(req.params.id); run('DELETE FROM product_sizes WHERE id=?', [id]); return ok(res, { message: 'Deleted' });
});
// images
api.post('/products/:id/images', auth.requireCap('products:manage'), (req, res) => {
  const id = asInt(req.params.id); const { url, is_primary } = req.body || {}; if (!url) return fail(res, 'url required');
  const cnt = getRow('SELECT COUNT(*) c FROM product_images WHERE product_id=?', [id]).c;
  run('INSERT INTO product_images (product_id,url,sort_order,is_primary) VALUES (?,?,?,?)', [id, url, cnt, asBool(is_primary) || cnt === 0 ? 1 : 0]);
  if (asBool(is_primary)) run('UPDATE product_images SET is_primary=0 WHERE product_id=? AND id!=?', [id, getRow('SELECT last_insert_rowid() id').id]);
  return ok(res, { image: getRow('SELECT * FROM product_images WHERE id=?', [getRow('SELECT last_insert_rowid() id').id]) }, 201);
});
api.delete('/images/:id', auth.requireCap('products:manage'), (req, res) => {
  const id = asInt(req.params.id); run('DELETE FROM product_images WHERE id=?', [id]); return ok(res, { message: 'Deleted' });
});
api.post('/products/:id/publish', auth.requireCap('products:manage'), (req, res) => {
  const id = asInt(req.params.id); const p = getRow('SELECT status FROM products WHERE id=?', [id]); if (!p) return fail(res, 'Not found', 404);
  const ns = p.status === 'active' ? 'draft' : 'active'; run('UPDATE products SET status=?,updated_at=? WHERE id=?', [ns, nowISO(), id]);
  return ok(res, { status: ns });
});

// ================= COLLECTIONS =================
api.get('/collections', auth.requireAny(['collections:manage', 'products:manage', 'dashboard:view']), (req, res) =>
  ok(res, { collections: q('SELECT * FROM collections ORDER BY sort_order') }));
api.post('/collections', auth.requireCap('collections:manage'), (req, res) => {
  const b = req.body || {}; if (!b.name) return fail(res, 'Name required');
  const slug = b.slug ? slugify(b.slug) : slugify(b.name);
  run('INSERT INTO collections (name,slug,description,image,visible,sort_order) VALUES (?,?,?,?,?,?)',
    [b.name, slug, b.description || '', b.image || '', flagVal(b.visible, 1), asInt(b.sort_order, 0)]);
  return ok(res, { collection: getRow('SELECT * FROM collections WHERE id=?', [getRow('SELECT last_insert_rowid() id').id]) }, 201);
});
api.put('/collections/:id', auth.requireCap('collections:manage'), (req, res) => {
  const id = asInt(req.params.id); const b = req.body || {};
  const data = pick(b, ['name', 'description', 'image', 'sort_order']); if (b.slug) data.slug = slugify(b.slug); if (b.visible !== undefined) data.visible = flagVal(b.visible, 1);
  const keys = Object.keys(data);
  run(`UPDATE collections SET ${keys.map(k => k + '=?').join(',')} WHERE id=?`, [...Object.values(data), id]);
  return ok(res, { collection: getRow('SELECT * FROM collections WHERE id=?', [id]) });
});
api.delete('/collections/:id', auth.requireCap('collections:manage'), (req, res) => {
  run('DELETE FROM collections WHERE id=?', [asInt(req.params.id)]); return ok(res, { message: 'Deleted' });
});

// ================= CATEGORIES =================
api.get('/categories', auth.requireAny(['categories:manage', 'products:manage']), (req, res) => ok(res, { categories: q('SELECT * FROM categories ORDER BY id') }));
api.post('/categories', auth.requireCap('categories:manage'), (req, res) => {
  const b = req.body || {}; if (!b.name) return fail(res, 'Name required');
  run('INSERT INTO categories (name,slug,parent_id,description) VALUES (?,?,?,?)', [b.name, slugify(b.name), b.parent_id ? asInt(b.parent_id) : null, b.description || '']);
  return ok(res, { category: getRow('SELECT * FROM categories WHERE id=?', [getRow('SELECT last_insert_rowid() id').id]) }, 201);
});
api.put('/categories/:id', auth.requireCap('categories:manage'), (req, res) => {
  const id = asInt(req.params.id); const b = req.body || {};
  const data = pick(b, ['name', 'parent_id', 'description']); if (b.slug) data.slug = slugify(b.slug);
  const keys = Object.keys(data);
  run(`UPDATE categories SET ${keys.map(k => k + '=?').join(',')} WHERE id=?`, [...Object.values(data), id]);
  return ok(res, { category: getRow('SELECT * FROM categories WHERE id=?', [id]) });
});
api.delete('/categories/:id', auth.requireCap('categories:manage'), (req, res) => { run('DELETE FROM categories WHERE id=?', [asInt(req.params.id)]); return ok(res, { message: 'Deleted' }); });

// ================= INVENTORY =================
api.get('/inventory', auth.requireAny(['inventory:manage', 'products:manage', 'dashboard:view']), (req, res) => {
  const rows = q(`SELECT ps.id,ps.product_id,ps.size_ml,ps.sku,ps.stock,ps.low_stock_threshold,ps.status,p.name,p.family
                  FROM product_sizes ps JOIN products p ON p.id=ps.product_id ORDER BY p.name, ps.size_ml`);
  return ok(res, { inventory: rows });
});
api.post('/inventory/adjust', auth.requireCap('inventory:manage'), (req, res) => {
  const b = req.body || {}; const sizeId = asInt(b.sizeId); const delta = asInt(b.qty, 0);
  const s = getRow('SELECT * FROM product_sizes WHERE id=?', [sizeId]); if (!s) return fail(res, 'Size not found', 404);
  if (delta === 0) return fail(res, 'Quantity change required');
  const newStock = Math.max(0, s.stock + delta);
  run('UPDATE product_sizes SET stock=? WHERE id=?', [newStock, sizeId]);
  run('INSERT INTO inventory_movements (product_size_id,type,qty,balance,reason,ref,created_by,created_at) VALUES (?,?,?,?,?,?,?,?)',
    [sizeId, delta > 0 ? 'restock' : 'adjustment', delta, newStock, b.reason || 'Manual adjustment', b.ref || null, req.user.id, nowISO()]);
  if (newStock <= s.low_stock_threshold) notify({ type: 'low_stock', title: 'Low stock: ' + s.sku, body: 'Stock at ' + newStock, record_type: 'product_size', record_id: sizeId, roles: ['super_admin', 'store_manager'] });
  audit({ user_id: req.user.id, action: 'inventory_adjust', entity: 'product_size', record_id: sizeId, details: { delta, balance: newStock }, ip: req.ip });
  return ok(res, { size: getRow('SELECT * FROM product_sizes WHERE id=?', [sizeId]), movement: { delta, balance: newStock } });
});
api.get('/inventory/movements', auth.requireAny(['inventory:manage', 'products:manage']), (req, res) => {
  const rows = q(`SELECT m.*,ps.sku,p.name FROM inventory_movements m JOIN product_sizes ps ON ps.id=m.product_size_id JOIN products p ON p.id=ps.product_id ORDER BY m.id DESC LIMIT 100`);
  return ok(res, { movements: rows });
});

// ================= ORDERS =================
api.get('/orders', auth.requireAny(['orders:view', 'orders:manage', 'dashboard:view']), (req, res) => {
  const { status, payment_status, search, from, to } = req.query;
  let sql = 'SELECT o.*,c.email AS customer_email FROM orders o LEFT JOIN customers c ON c.id=o.customer_id WHERE 1=1';
  const p = [];
  if (status) { sql += ' AND o.status=?'; p.push(status); }
  if (payment_status) { sql += ' AND o.payment_status=?'; p.push(payment_status); }
  if (from && to) { sql += ' AND o.created_at BETWEEN ? AND ?'; p.push(from, to); }
  if (search) { sql += ' AND (o.order_number LIKE ? OR o.customer_name LIKE ? OR o.email LIKE ? OR o.phone LIKE ?)'; const s = '%' + search + '%'; p.push(s, s, s, s); }
  sql += ' ORDER BY o.id DESC LIMIT 200';
  return ok(res, { orders: q(sql, p) });
});
api.get('/orders/export', auth.requireCap('orders:manage'), (req, res) => {
  const rows = q(`SELECT order_number,customer_name,email,phone,city,status,payment_method,payment_status,subtotal,discount,shipping,total,created_at FROM orders ORDER BY id DESC LIMIT 1000`);
  const header = ['Order', 'Customer', 'Email', 'Phone', 'City', 'Status', 'Payment', 'PayStatus', 'Subtotal', 'Discount', 'Shipping', 'Total', 'Date'];
  const csv = [header.join(',')].concat(rows.map(r => [r.order_number, r.customer_name, r.email, r.phone, r.city, r.status, r.payment_method, r.payment_status, r.subtotal, r.discount, r.shipping, r.total, r.created_at].map(v => '"' + String(v == null ? '' : v).replace(/"/g, '""') + '"').join(','))).join('\n');
  res.setHeader('Content-Type', 'text/csv'); res.setHeader('Content-Disposition', 'attachment; filename=orders.csv'); return res.send(csv);
});
api.get('/orders/:id', auth.requireAny(['orders:view', 'orders:manage', 'dashboard:view']), (req, res) => {
  const id = asInt(req.params.id); const o = getRow('SELECT * FROM orders WHERE id=?', [id]); if (!o) return fail(res, 'Not found', 404);
  o.items = q('SELECT * FROM order_items WHERE order_id=?', [id]);
  o.history = q('SELECT h.*,u.name AS by_name FROM order_status_history h LEFT JOIN users u ON u.id=h.created_by WHERE h.order_id=? ORDER BY h.id', [id]);
  o.notes = q('SELECT n.*,u.name AS by_name FROM order_notes n LEFT JOIN users u ON u.id=n.created_by WHERE n.order_id=? ORDER BY n.id', [id]);
  o.payments = q('SELECT * FROM payments WHERE order_id=?', [id]);
  o.customer = o.customer_id ? getRow('SELECT id,name,email,phone,total_spent,orders_count FROM customers WHERE id=?', [o.customer_id]) : null;
  return ok(res, { order: o });
});
api.post('/orders/:id/status', auth.requireCap('orders:manage'), (req, res) => {
  const id = asInt(req.params.id); const o = getRow('SELECT * FROM orders WHERE id=?', [id]); if (!o) return fail(res, 'Not found', 404);
  const { status, note } = req.body || {};
  const allowed = ['pending', 'confirmed', 'processing', 'shipped', 'delivered', 'cancelled', 'returned'];
  if (!allowed.includes(status)) return fail(res, 'Invalid status');
  const prevStock = o.status;
  transaction(() => {
    run('UPDATE orders SET status=?,updated_at=? WHERE id=?', [status, nowISO(), id]);
    run('INSERT INTO order_status_history (order_id,status,payment_status,note,created_by,created_at) VALUES (?,?,?,?,?,?)',
      [id, status, o.payment_status, note || null, req.user.id, nowISO()]);
    // stock restore on cancel / re-reserve on un-cancel
    if (status === 'cancelled' && prevStock !== 'cancelled') {
      q('SELECT * FROM order_items WHERE order_id=?', [id]).forEach(it => {
        const s = getRow('SELECT stock FROM product_sizes WHERE id=?', [it.product_size_id]); if (!s) return;
        const ns = s.stock + it.qty; run('UPDATE product_sizes SET stock=? WHERE id=?', [ns, it.product_size_id]);
        run('INSERT INTO inventory_movements (product_size_id,type,qty,balance,reason,ref,created_by,created_at) VALUES (?,?,?,?,?,?,?,?)',
          [it.product_size_id, 'return', it.qty, ns, 'Order cancelled', o.order_number, req.user.id, nowISO()]);
      });
    }
  });
  notify({ type: 'order_status', title: 'Order ' + o.order_number + ' → ' + status, body: note || '', record_type: 'order', record_id: id, roles: ['super_admin', 'order_manager', 'store_manager'] });
  audit({ user_id: req.user.id, action: 'order_status', entity: 'order', record_id: id, details: { from: prevStock, to: status }, ip: req.ip });
  return ok(res, { order: getRow('SELECT * FROM orders WHERE id=?', [id]) });
});
api.post('/orders/:id/payment', auth.requireCap('orders:refund'), (req, res) => {
  const id = asInt(req.params.id); const o = getRow('SELECT * FROM orders WHERE id=?', [id]); if (!o) return fail(res, 'Not found', 404);
  const { payment_status } = req.body || {}; const allowed = ['unpaid', 'paid', 'refunded', 'failed'];
  if (!allowed.includes(payment_status)) return fail(res, 'Invalid payment status');
  run('UPDATE orders SET payment_status=?,updated_at=? WHERE id=?', [payment_status, nowISO(), id]);
  run('INSERT INTO payments (order_id,method,status,amount,created_at) VALUES (?,?,?,?,?)', [id, o.payment_method, payment_status, o.total, nowISO()]);
  run('INSERT INTO order_status_history (order_id,status,payment_status,note,created_by,created_at) VALUES (?,?,?,?,?,?)', [id, o.status, payment_status, 'Payment status update', req.user.id, nowISO()]);
  audit({ user_id: req.user.id, action: 'payment_status', entity: 'order', record_id: id, details: { to: payment_status }, ip: req.ip });
  return ok(res, { order: getRow('SELECT * FROM orders WHERE id=?', [id]) });
});
api.post('/orders/:id/tracking', auth.requireCap('orders:manage'), (req, res) => {
  const id = asInt(req.params.id); const { tracking, courier } = req.body || {};
  run('UPDATE orders SET tracking=?,courier=?,updated_at=? WHERE id=?', [tracking || '', courier || '', nowISO(), id]);
  audit({ user_id: req.user.id, action: 'tracking', entity: 'order', record_id: id, ip: req.ip });
  return ok(res, { order: getRow('SELECT * FROM orders WHERE id=?', [id]) });
});
api.post('/orders/:id/note', auth.requireAny(['orders:manage', 'orders:view']), (req, res) => {
  const id = asInt(req.params.id); const { body, internal } = req.body || {}; if (!body) return fail(res, 'Note body required');
  run('INSERT INTO order_notes (order_id,body,internal,created_by,created_at) VALUES (?,?,?,?,?)', [id, body, asBool(internal) ? 1 : 0, req.user.id, nowISO()]);
  return ok(res, { note: getRow('SELECT * FROM order_notes WHERE id=?', [getRow('SELECT last_insert_rowid() id').id]) }, 201);
});

// ================= CUSTOMERS / CRM =================
function segmentOf(c) {
  if (c.orders_count === 0) return 'new';
  if (c.total_spent >= 50000) return 'high_value';
  const last = c.last_order_at ? new Date(c.last_order_at) : null;
  if (last && (Date.now() - last.getTime()) > 180 * 86400000) return 'inactive';
  return 'returning';
}
api.get('/customers', auth.requireAny(['customers:view', 'customers:manage', 'dashboard:view']), (req, res) => {
  const { segment, search } = req.query;
  let sql = 'SELECT * FROM customers WHERE 1=1'; const p = [];
  if (search) { sql += ' AND (name LIKE ? OR email LIKE ? OR phone LIKE ?)'; const s = '%' + search + '%'; p.push(s, s, s); }
  const rows = q(sql + ' ORDER BY id DESC', p).map(c => ({ ...c, segment: segmentOf(c) }));
  if (segment) return ok(res, { customers: rows.filter(c => c.segment === segment) });
  return ok(res, { customers: rows });
});
api.get('/customers/:id', auth.requireAny(['customers:view', 'customers:manage']), (req, res) => {
  const id = asInt(req.params.id); const c = getRow('SELECT * FROM customers WHERE id=?', [id]); if (!c) return fail(res, 'Not found', 404);
  c.segment = segmentOf(c);
  c.addresses = q('SELECT * FROM addresses WHERE customer_id=?', [id]);
  c.orders = q('SELECT id,order_number,status,total,created_at FROM orders WHERE customer_id=? ORDER BY id DESC', [id]);
  return ok(res, { customer: c });
});
api.post('/customers', auth.requireCap('customers:manage'), (req, res) => {
  const b = req.body || {}; if (!b.name) return fail(res, 'Name required');
  run('INSERT INTO customers (name,email,phone,status,notes) VALUES (?,?,?,?,?)', [b.name, b.email || null, b.phone || null, asBool(b.status) ? 'active' : 'inactive', b.notes || '']);
  const id = getRow('SELECT last_insert_rowid() id').id;
  if (b.address) run('INSERT INTO addresses (customer_id,label,line1,city,postal,country,phone,is_default) VALUES (?,?,?,?,?,?,?,1)', [id, 'Home', b.address, b.city || '', b.postal || '', 'Pakistan', b.phone || '']);
  audit({ user_id: req.user.id, action: 'create', entity: 'customer', record_id: id, ip: req.ip });
  return ok(res, { customer: getRow('SELECT * FROM customers WHERE id=?', [id]) }, 201);
});
api.put('/customers/:id', auth.requireCap('customers:manage'), (req, res) => {
  const id = asInt(req.params.id); const b = req.body || {};
  const data = pick(b, ['name', 'email', 'phone', 'status', 'notes']);
  const keys = Object.keys(data);
  run(`UPDATE customers SET ${keys.map(k => k + '=?').join(',')} WHERE id=?`, [...Object.values(data), id]);
  audit({ user_id: req.user.id, action: 'update', entity: 'customer', record_id: id, ip: req.ip });
  return ok(res, { customer: getRow('SELECT * FROM customers WHERE id=?', [id]) });
});
api.delete('/customers/:id', auth.requireCap('customers:manage'), (req, res) => { run('DELETE FROM customers WHERE id=?', [asInt(req.params.id)]); return ok(res, { message: 'Deleted' }); });

// ================= DISCOUNTS =================
api.get('/discounts', auth.requireCap('discounts:manage'), (req, res) => ok(res, { discounts: q('SELECT * FROM discounts ORDER BY id DESC') }));
api.post('/discounts', auth.requireCap('discounts:manage'), (req, res) => {
  const b = req.body || {}; if (!b.code || !b.type) return fail(res, 'code and type required');
  const code = String(b.code).toUpperCase();
  if (getRow('SELECT id FROM discounts WHERE code=?', [code])) return fail(res, 'Code exists');
  run('INSERT INTO discounts (code,type,value,min_order,max_uses,applies_to,target_id,free_shipping,active,expires_at) VALUES (?,?,?,?,?,?,?,?,?,?)',
    [code, b.type, asFloat(b.value, 0), asFloat(b.min_order, 0), b.max_uses ? asInt(b.max_uses) : null, b.applies_to || 'all', b.target_id ? asInt(b.target_id) : null, flagVal(b.free_shipping, 0), flagVal(b.active, 1), b.expires_at || null]);
  return ok(res, { discount: getRow('SELECT * FROM discounts WHERE id=?', [getRow('SELECT last_insert_rowid() id').id]) }, 201);
});
api.put('/discounts/:id', auth.requireCap('discounts:manage'), (req, res) => {
  const id = asInt(req.params.id); const b = req.body || {};
  const data = pick(b, ['code', 'type', 'value', 'min_order', 'max_uses', 'applies_to', 'target_id', 'expires_at']);
  if (b.code) data.code = String(b.code).toUpperCase();
  if (b.free_shipping !== undefined) data.free_shipping = flagVal(b.free_shipping, 0);
  if (b.active !== undefined) data.active = flagVal(b.active, 1);
  const keys = Object.keys(data);
  run(`UPDATE discounts SET ${keys.map(k => k + '=?').join(',')} WHERE id=?`, [...Object.values(data), id]);
  return ok(res, { discount: getRow('SELECT * FROM discounts WHERE id=?', [id]) });
});
api.delete('/discounts/:id', auth.requireCap('discounts:manage'), (req, res) => { run('DELETE FROM discounts WHERE id=?', [asInt(req.params.id)]); return ok(res, { message: 'Deleted' }); });

// ================= REVIEWS =================
api.get('/reviews', auth.requireCap('reviews:manage'), (req, res) => {
  const { status, rating } = req.query;
  let sql = 'SELECT r.*,p.name AS product FROM reviews r JOIN products p ON p.id=r.product_id WHERE 1=1'; const p = [];
  if (status) { sql += ' AND r.status=?'; p.push(status); }
  if (rating) { sql += ' AND r.rating=?'; p.push(rating); }
  return ok(res, { reviews: q(sql + ' ORDER BY r.id DESC', p) });
});
api.post('/reviews/:id/moderate', auth.requireCap('reviews:manage'), (req, res) => {
  const id = asInt(req.params.id); const { action, admin_response } = req.body || {};
  if (action === 'approve') run("UPDATE reviews SET status='approved' WHERE id=?", [id]);
  else if (action === 'reject') run("UPDATE reviews SET status='rejected' WHERE id=?", [id]);
  else if (action === 'feature') { const r = getRow('SELECT featured FROM reviews WHERE id=?', [id]); run('UPDATE reviews SET featured=? WHERE id=?', [r.featured ? 0 : 1, id]); }
  else if (action === 'respond') run('UPDATE reviews SET admin_response=? WHERE id=?', [admin_response || '', id]);
  else return fail(res, 'Invalid action');
  audit({ user_id: req.user.id, action: 'review_' + action, entity: 'review', record_id: id, ip: req.ip });
  return ok(res, { review: getRow('SELECT * FROM reviews WHERE id=?', [id]) });
});

// ================= CMS =================
api.get('/cms', auth.requireCap('cms:manage'), (req, res) => { const rows = q('SELECT key,value FROM cms'); const o = {}; rows.forEach(r => { try { o[r.key] = JSON.parse(r.value); } catch { o[r.key] = r.value; } }); return ok(res, { cms: o }); });
api.put('/cms', auth.requireCap('cms:manage'), (req, res) => {
  const b = req.body || {};
  for (const [k, v] of Object.entries(b)) {
    const val = (typeof v === 'object') ? JSON.stringify(v) : String(v);
    if (getRow('SELECT key FROM cms WHERE key=?', [k])) run('UPDATE cms SET value=? WHERE key=?', [val, k]); else run('INSERT INTO cms (key,value) VALUES (?,?)', [k, val]);
  }
  audit({ user_id: req.user.id, action: 'cms_update', entity: 'cms', ip: req.ip });
  return ok(res, { message: 'CMS updated' });
});

// ================= SETTINGS =================
api.get('/settings', auth.requireAny(['settings:manage', 'shipping:manage', 'dashboard:view']), (req, res) => { const rows = q('SELECT key,value FROM settings'); const o = {}; rows.forEach(r => { try { o[r.key] = JSON.parse(r.value); } catch { o[r.key] = r.value; } }); return ok(res, { settings: o }); });
api.put('/settings', auth.requireCap('settings:manage'), (req, res) => {
  const b = req.body || {};
  for (const [k, v] of Object.entries(b)) {
    const val = (typeof v === 'object') ? JSON.stringify(v) : String(v);
    if (getRow('SELECT key FROM settings WHERE key=?', [k])) run('UPDATE settings SET value=? WHERE key=?', [val, k]); else run('INSERT INTO settings (key,value) VALUES (?,?)', [k, val]);
  }
  audit({ user_id: req.user.id, action: 'settings_update', entity: 'settings', ip: req.ip });
  return ok(res, { message: 'Settings updated' });
});

// ================= SHIPPING =================
api.get('/shipping', auth.requireAny(['shipping:manage', 'settings:manage']), (req, res) => {
  const s = getRow("SELECT value FROM settings WHERE key='shipping_zones'");
  let zones = []; try { zones = JSON.parse(s.value); } catch {}
  const settings = getSettings();
  return ok(res, { zones, free_shipping_threshold: settings.free_shipping_threshold, flat_shipping: settings.flat_shipping });
});
api.put('/shipping', auth.requireCap('shipping:manage'), (req, res) => {
  const b = req.body || {}; const zones = Array.isArray(b.zones) ? b.zones : [];
  run('UPDATE settings SET value=? WHERE key=?', [JSON.stringify(zones), 'shipping_zones']);
  if (b.free_shipping_threshold != null) run('UPDATE settings SET value=? WHERE key=?', [String(b.free_shipping_threshold), 'free_shipping_threshold']);
  if (b.flat_shipping != null) run('UPDATE settings SET value=? WHERE key=?', [String(b.flat_shipping), 'flat_shipping']);
  audit({ user_id: req.user.id, action: 'shipping_update', entity: 'shipping', ip: req.ip });
  return ok(res, { message: 'Shipping updated' });
});

// ================= BANNERS =================
api.get('/banners', auth.requireAny(['cms:manage', 'discounts:manage']), (req, res) => ok(res, { banners: q('SELECT * FROM banners ORDER BY sort_order') }));
api.post('/banners', auth.requireCap('cms:manage'), (req, res) => {
  const b = req.body || {}; if (!b.title) return fail(res, 'Title required');
  run('INSERT INTO banners (title,subtitle,cta,cta_url,image,placement,active,sort_order) VALUES (?,?,?,?,?,?,?,?)',
    [b.title, b.subtitle || '', b.cta || '', b.cta_url || '', b.image || '', b.placement || 'homepage', flagVal(b.active, 1), asInt(b.sort_order, 0)]);
  return ok(res, { banner: getRow('SELECT * FROM banners WHERE id=?', [getRow('SELECT last_insert_rowid() id').id]) }, 201);
});
api.put('/banners/:id', auth.requireCap('cms:manage'), (req, res) => {
  const id = asInt(req.params.id); const b = req.body || {};
  const data = pick(b, ['title', 'subtitle', 'cta', 'cta_url', 'image', 'placement', 'sort_order']); if (b.active !== undefined) data.active = flagVal(b.active, 1);
  const keys = Object.keys(data);
  run(`UPDATE banners SET ${keys.map(k => k + '=?').join(',')} WHERE id=?`, [...Object.values(data), id]);
  return ok(res, { banner: getRow('SELECT * FROM banners WHERE id=?', [id]) });
});
api.delete('/banners/:id', auth.requireCap('cms:manage'), (req, res) => { run('DELETE FROM banners WHERE id=?', [asInt(req.params.id)]); return ok(res, { message: 'Deleted' }); });

// ================= ADMIN USERS & ROLES =================
api.get('/roles', auth.requireCap('admins:manage'), (req, res) => ok(res, { roles: q('SELECT id,name,slug,permissions FROM roles ORDER BY id') }));
api.get('/users', auth.requireCap('admins:manage'), (req, res) =>
  ok(res, { users: q('SELECT u.id,u.name,u.email,u.phone,u.status,u.last_login_at,u.role_id,r.name AS role FROM users u JOIN roles r ON r.id=u.role_id ORDER BY u.id') }));
api.post('/users', auth.requireCap('admins:manage'), (req, res) => {
  const b = req.body || {}; if (!b.name || !b.email || !b.password) return fail(res, 'name, email and password required');
  if (!isEmail(b.email)) return fail(res, 'Invalid email');
  if (getRow('SELECT id FROM users WHERE email=?', [b.email.toLowerCase()])) return fail(res, 'Email exists');
  const role = getRow('SELECT id FROM roles WHERE id=? OR slug=?', [asInt(b.role_id), b.role_slug || 'viewer']);
  if (!role) return fail(res, 'Invalid role');
  const status = b.status === 'disabled' ? 'disabled' : 'active';
  run('INSERT INTO users (role_id,name,email,password_hash,phone,status) VALUES (?,?,?,?,?,?)',
    [role.id, b.name, b.email.toLowerCase(), auth.hashPassword(b.password), b.phone || null, status]);
  audit({ user_id: req.user.id, action: 'create', entity: 'admin_user', record_id: getRow('SELECT last_insert_rowid() id').id, details: { email: b.email }, ip: req.ip });
  return ok(res, { user: getRow('SELECT id,name,email,role_id,status FROM users WHERE id=?', [getRow('SELECT last_insert_rowid() id').id]) }, 201);
});
api.put('/users/:id', auth.requireCap('admins:manage'), (req, res) => {
  const id = asInt(req.params.id); const b = req.body || {};
  if (id === req.user.id && b.status === 'disabled') return fail(res, 'You cannot disable your own account');
  const data = pick(b, ['name', 'email', 'phone', 'role_id', 'status']);
  if (b.password) data.password_hash = auth.hashPassword(b.password);
  const keys = Object.keys(data);
  run(`UPDATE users SET ${keys.map(k => k + '=?').join(',')} WHERE id=?`, [...Object.values(data), id]);
  audit({ user_id: req.user.id, action: 'update', entity: 'admin_user', record_id: id, ip: req.ip });
  return ok(res, { user: getRow('SELECT id,name,email,role_id,status FROM users WHERE id=?', [id]) });
});
api.delete('/users/:id', auth.requireCap('admins:manage'), (req, res) => {
  const id = asInt(req.params.id); if (id === req.user.id) return fail(res, 'Cannot delete yourself');
  run('DELETE FROM users WHERE id=?', [id]); return ok(res, { message: 'Deleted' });
});

// ================= NOTIFICATIONS & AUDIT =================
api.get('/notifications', auth.requireAny(['notifications:view', 'dashboard:view']), (req, res) => ok(res, { notifications: q('SELECT * FROM notifications ORDER BY id DESC LIMIT 50') }));
api.post('/notifications/:id/read', auth.requireAny(['notifications:view', 'dashboard:view']), (req, res) => { run('UPDATE notifications SET "read"=1 WHERE id=?', [asInt(req.params.id)]); return ok(res, { ok: true }); });
api.post('/notifications/read-all', auth.requireAny(['notifications:view', 'dashboard:view']), (req, res) => { run('UPDATE notifications SET "read"=1'); return ok(res, { ok: true }); });
api.get('/audit', auth.requireCap('audit:view'), (req, res) => {
  const { entity, from, to, search } = req.query;
  let sql = 'SELECT a.*,u.name AS user_name FROM audit_logs a LEFT JOIN users u ON u.id=a.user_id WHERE 1=1'; const p = [];
  if (entity) { sql += ' AND a.entity=?'; p.push(entity); }
  if (from && to) { sql += ' AND a.created_at BETWEEN ? AND ?'; p.push(from, to); }
  if (search) { sql += ' AND (a.action LIKE ? OR a.entity LIKE ?)'; const s = '%' + search + '%'; p.push(s, s); }
  return ok(res, { logs: q(sql + ' ORDER BY a.id DESC LIMIT 200', p) });
});

// ================= NEWSLETTER =================
api.get('/newsletter', auth.requireAny(['newsletter:manage', 'cms:manage']), (req, res) => {
  const rows = q('SELECT * FROM newsletter_subscribers ORDER BY id DESC');
  return ok(res, { subscribers: rows, count: rows.length, active: rows.filter(r => r.status === 'subscribed').length });
});
api.post('/newsletter/:id/unsubscribe', auth.requireCap('newsletter:manage'), (req, res) => { run("UPDATE newsletter_subscribers SET status='unsubscribed' WHERE id=?", [asInt(req.params.id)]); return ok(res, { ok: true }); });

router.use('/', api);
module.exports = router;
