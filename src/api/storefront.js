'use strict';
// Public storefront API — catalog, product details, collections, reviews, CMS/settings, newsletter.
const express = require('express');
const router = express.Router();
const { q, getRow, run } = require('../db');
const { ok, fail, isEmail, slugify } = require('../util');

function productCard(p) {
  const sizes = q('SELECT id,size_ml,price,sale_price,stock,status FROM product_sizes WHERE product_id=? ORDER BY size_ml', [p.id]);
  const img = getRow('SELECT url FROM product_images WHERE product_id=? AND is_primary=1', [p.id]);
  const rating = getRow('SELECT AVG(rating) a, COUNT(*) c FROM reviews WHERE product_id=? AND status=?', [p.id, 'approved']);
  const minPrice = sizes.length ? Math.min(...sizes.map(s => s.sale_price || s.price)) : 0;
  const maxPrice = sizes.length ? Math.max(...sizes.map(s => s.price)) : 0;
  const cols = q('SELECT c.id,c.name,c.slug FROM collections c JOIN product_collections pc ON pc.collection_id=c.id WHERE pc.product_id=?', [p.id]);
  return {
    id: p.id, name: p.name, slug: p.slug, brand: p.brand, family: p.family, gender: p.gender,
    description: p.description, notes_top: p.notes_top, notes_middle: p.notes_middle, notes_base: p.notes_base,
    longevity: p.longevity, projection: p.projection, featured: !!p.featured,
    image: img ? img.url : null, price_from: minPrice, price_to: maxPrice,
    rating: rating && rating.a ? Math.round(rating.a * 10) / 10 : 0, rating_count: rating ? rating.c : 0,
    in_stock: sizes.some(s => s.stock > 0 && s.status === 'active'),
    sizes, collections: cols
  };
}

// ---- settings & cms ----
router.get('/settings', (req, res) => {
  const rows = q('SELECT key,value FROM settings');
  const o = {}; rows.forEach(r => { try { o[r.key] = JSON.parse(r.value); } catch { o[r.key] = r.value; } });
  return ok(res, { settings: o });
});
router.get('/cms', (req, res) => {
  const rows = q('SELECT key,value FROM cms');
  const o = {}; rows.forEach(r => { try { o[r.key] = JSON.parse(r.value); } catch { o[r.key] = r.value; } });
  return ok(res, { cms: o });
});

// ---- homepage aggregate ----
router.get('/home', (req, res) => {
  const featured = q(`SELECT * FROM products WHERE status='active' AND featured=1 ORDER BY id LIMIT 8`).map(productCard);
  const best = q(`SELECT p.* FROM products p JOIN product_collections pc ON pc.product_id=p.id WHERE p.status='active' ORDER BY p.id LIMIT 3`).map(productCard);
  const all = q(`SELECT * FROM products WHERE status='active' ORDER BY id`).map(productCard);
  const collections = q('SELECT id,name,slug,description,image FROM collections WHERE visible=1 ORDER BY sort_order');
  const reviews = q(`SELECT r.id,r.rating,r.title,r.body,r.featured,p.name AS product,p.slug
                     FROM reviews r JOIN products p ON p.id=r.product_id WHERE r.status='approved' ORDER BY r.featured DESC, r.id DESC LIMIT 8`);
  const banners = q("SELECT id,title,subtitle,cta,cta_url,image FROM banners WHERE active=1 AND placement='homepage' ORDER BY sort_order");
  const announcement = getRow("SELECT value FROM cms WHERE key='announcement'");
  return ok(res, { featured, bestsellers: best, products: all, collections, reviews, banners, announcement: announcement ? announcement.value : null });
});

// ---- products list ----
router.get('/products', (req, res) => {
  const { collection, family, gender, search, featured, limit } = req.query;
  let sql = "SELECT p.* FROM products p WHERE p.status='active'";
  const params = [];
  if (collection) { sql = `SELECT p.* FROM products p JOIN product_collections pc ON pc.product_id=p.id JOIN collections c ON c.id=pc.collection_id WHERE p.status='active' AND c.slug=?`; params.push(collection); }
  if (family) { sql += ' AND p.family=?'; params.push(family); }
  if (gender) { sql += ' AND p.gender=?'; params.push(gender); }
  if (search) { sql += ' AND (p.name LIKE ? OR p.description LIKE ? OR p.tags LIKE ?)'; const s = '%' + search + '%'; params.push(s, s, s); }
  if (featured === '1') { sql += " AND p.featured=1"; }
  sql += ' ORDER BY p.featured DESC, p.id';
  if (limit) { sql += ' LIMIT ?'; params.push(parseInt(limit, 10)); }
  return ok(res, { products: q(sql, params).map(productCard) });
});

router.get('/products/:slug', (req, res) => {
  const p = getRow('SELECT * FROM products WHERE slug=?', [req.params.slug]);
  if (!p) return fail(res, 'Product not found', 404);
  const card = productCard(p);
  const images = q('SELECT id,url,sort_order,is_primary FROM product_images WHERE product_id=? ORDER BY sort_order', [p.id]);
  const collections = q('SELECT c.id,c.name,c.slug,c.description FROM collections c JOIN product_collections pc ON pc.collection_id=c.id WHERE pc.product_id=?', [p.id]);
  const reviews = q("SELECT id,rating,title,body,featured,created_at FROM reviews WHERE product_id=? AND status='approved' ORDER BY featured DESC, id DESC", [p.id]);
  const ratingAgg = getRow('SELECT AVG(rating) a, COUNT(*) c FROM reviews WHERE product_id=? AND status=?', [p.id, 'approved']);
  const related = q(`SELECT p.* FROM products p
                     LEFT JOIN product_collections pc ON pc.product_id=p.id
                     WHERE p.status='active' AND p.id!=? AND (p.family=? OR pc.collection_id IN (SELECT collection_id FROM product_collections WHERE product_id=?))
                     GROUP BY p.id LIMIT 4`, [p.id, p.family, p.id]).map(productCard);
  return ok(res, { product: { ...card, images, collections }, reviews, rating: ratingAgg && ratingAgg.a ? Math.round(ratingAgg.a * 10) / 10 : 0, rating_count: ratingAgg ? ratingAgg.c : 0, related });
});

router.get('/collections', (req, res) => {
  const cols = q('SELECT id,name,slug,description,image FROM collections ORDER BY sort_order');
  return ok(res, { collections: cols });
});
router.get('/collections/:slug', (req, res) => {
  const c = getRow('SELECT * FROM collections WHERE slug=?', [req.params.slug]);
  if (!c) return fail(res, 'Collection not found', 404);
  const products = q('SELECT p.* FROM products p JOIN product_collections pc ON pc.product_id=p.id WHERE pc.collection_id=? AND p.status=? ORDER BY p.id', [c.id, 'active']).map(productCard);
  return ok(res, { collection: c, products });
});

router.get('/reviews', (req, res) => {
  const { product, rating } = req.query;
  let sql = "SELECT r.id,r.product_id,r.rating,r.title,r.body,r.featured,r.created_at,p.name AS product,p.slug FROM reviews r JOIN products p ON p.id=r.product_id WHERE r.status='approved'";
  const params = [];
  if (product) { sql += ' AND r.product_id=?'; params.push(product); }
  if (rating) { sql += ' AND r.rating=?'; params.push(rating); }
  sql += ' ORDER BY r.featured DESC, r.id DESC';
  return ok(res, { reviews: q(sql, params) });
});

router.get('/banners', (req, res) => {
  const b = q("SELECT id,title,subtitle,cta,cta_url,image FROM banners WHERE active=1 AND placement='homepage' ORDER BY sort_order");
  return ok(res, { banners: b });
});

// ---- newsletter ----
router.post('/newsletter', (req, res) => {
  const email = (req.body.email || '').trim().toLowerCase();
  if (!isEmail(email)) return fail(res, 'Valid email required');
  const existing = getRow('SELECT id,status FROM newsletter_subscribers WHERE email=?', [email]);
  if (existing) {
    if (existing.status === 'unsubscribed') run('UPDATE newsletter_subscribers SET status=? WHERE id=?', ['subscribed', existing.id]);
    return ok(res, { message: 'You are subscribed.' });
  }
  run('INSERT INTO newsletter_subscribers (email,status,source) VALUES (?,?,?)', [email, 'subscribed', 'website']);
  return ok(res, { message: 'Subscribed successfully.' });
});

module.exports = router;
