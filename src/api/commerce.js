'use strict';
// Commerce: persistent cart + coupon + checkout (Pakistan-first, no payment simulation).
const express = require('express');
const router = express.Router();
const { q, getRow, run, transaction, notify, audit, nowISO } = require('../db');
const { ok, fail, isEmail, asInt, asFloat } = require('../util');

function getSettings() {
  const rows = q('SELECT key,value FROM settings'); const o = {};
  rows.forEach(r => {
    let v; try { v = JSON.parse(r.value); } catch { v = r.value; }
    if (typeof v === 'string' && (v === '1' || v === '0')) v = v === '1';
    o[r.key] = v;
  });
  return o;
}
function shippingFor(city, subtotal, settings) {
  if (subtotal >= asFloat(settings.free_shipping_threshold, 1e9)) return 0;
  let zones = [];
  try { zones = JSON.parse(settings.shipping_zones || '[]'); } catch { zones = []; }
  const match = zones.find(z => city && z.city && city.toLowerCase().includes(z.city.toLowerCase()));
  return match ? asFloat(match.rate, 0) : asFloat(settings.flat_shipping, 250);
}

// ---- cart token ----
function getCart(req, res) {
  let token = req.cookies && req.cookies.cart;
  if (!token) {
    token = 'c_' + Math.random().toString(36).slice(2) + Date.now().toString(36);
    run('INSERT INTO carts (token) VALUES (?)', [token]);
    res.cookie('cart', token, { httpOnly: true, sameSite: 'lax', maxAge: 30 * 24 * 3600 * 1000 });
  } else {
    const c = getRow('SELECT id FROM carts WHERE token=?', [token]);
    if (!c) { run('INSERT INTO carts (token) VALUES (?)', [token]); }
  }
  return getRow('SELECT id FROM carts WHERE token=?', [token]).id;
}
function cartView(cartId) {
  const items = q(`SELECT ci.product_size_id AS sizeId, ci.qty, ps.size_ml AS sizeMl, ps.price, ps.sale_price AS salePrice, ps.stock,
                          p.id AS productId, p.name, p.slug, p.family, pi.url AS image, ps.sku
                   FROM cart_items ci
                   JOIN product_sizes ps ON ps.id=ci.product_size_id
                   JOIN products p ON p.id=ps.product_id
                   LEFT JOIN product_images pi ON pi.product_id=p.id AND pi.is_primary=1
                   WHERE ci.cart_id=?`, [cartId]);
  let subtotal = 0;
  for (const it of items) {
    const price = it.salePrice || it.price;
    subtotal += price * it.qty;
  }
  return { items, subtotal, count: items.reduce((a, b) => a + b.qty, 0) };
}

router.get('/cart', (req, res) => { const cid = getCart(req, res); return ok(res, cartView(cid)); });

router.post('/cart/add', (req, res) => {
  const cid = getCart(req, res);
  const sizeId = asInt(req.body.sizeId); const qty = Math.max(1, asInt(req.body.qty, 1));
  const size = getRow('SELECT id,stock,status,product_id FROM product_sizes WHERE id=?', [sizeId]);
  if (!size || size.status !== 'active') return fail(res, 'Invalid product size');
  if (qty > size.stock) return fail(res, 'Requested quantity exceeds available stock', 409);
  const existing = getRow('SELECT qty FROM cart_items WHERE cart_id=? AND product_size_id=?', [cid, sizeId]);
  if (existing) run('UPDATE cart_items SET qty=? WHERE cart_id=? AND product_size_id=?', [existing.qty + qty, cid, sizeId]);
  else run('INSERT INTO cart_items (cart_id,product_size_id,qty) VALUES (?,?,?)', [cid, sizeId, qty]);
  run('UPDATE carts SET updated_at=? WHERE id=?', [nowISO(), cid]);
  return ok(res, { cart: cartView(cid), message: 'Added to cart' });
});
router.post('/cart/update', (req, res) => {
  const cid = getCart(req, res);
  const sizeId = asInt(req.body.sizeId); const qty = asInt(req.body.qty, 1);
  const size = getRow('SELECT id,stock FROM product_sizes WHERE id=?', [sizeId]);
  if (!size) return fail(res, 'Invalid product size');
  if (qty <= 0) { run('DELETE FROM cart_items WHERE cart_id=? AND product_size_id=?', [cid, sizeId]); }
  else {
    if (qty > size.stock) return fail(res, 'Requested quantity exceeds available stock', 409);
    run('UPDATE cart_items SET qty=? WHERE cart_id=? AND product_size_id=?', [qty, cid, sizeId]);
  }
  run('UPDATE carts SET updated_at=? WHERE id=?', [nowISO(), cid]);
  return ok(res, { cart: cartView(cid) });
});
router.post('/cart/remove', (req, res) => {
  const cid = getCart(req, res);
  const sizeId = asInt(req.body.sizeId);
  run('DELETE FROM cart_items WHERE cart_id=? AND product_size_id=?', [cid, sizeId]);
  run('UPDATE carts SET updated_at=? WHERE id=?', [nowISO(), cid]);
  return ok(res, { cart: cartView(cid) });
});
router.post('/cart/clear', (req, res) => {
  const cid = getCart(req, res);
  run('DELETE FROM cart_items WHERE cart_id=?', [cid]);
  return ok(res, { cart: cartView(cid) });
});

// ---- coupon preview ----
router.get('/discount/:code', (req, res) => {
  const code = (req.params.code || '').trim().toUpperCase();
  const subtotal = asFloat(req.query.subtotal, 0);
  const d = getRow('SELECT * FROM discounts WHERE code=? AND active=1', [code]);
  if (!d) return fail(res, 'Invalid or inactive code', 404);
  if (d.expires_at && new Date(d.expires_at) < new Date()) return fail(res, 'Code expired', 410);
  if (d.min_order && subtotal < d.min_order) return fail(res, `Minimum order Rs ${d.min_order} required`);
  if (d.max_uses && d.used >= d.max_uses) return fail(res, 'Code usage limit reached', 410);
  let discount = 0, freeShip = !!d.free_shipping;
  if (d.type === 'percent') discount = Math.round(subtotal * (d.value / 100));
  else if (d.type === 'fixed') discount = Math.min(d.value, subtotal);
  else if (d.type === 'free_shipping') { discount = 0; freeShip = true; }
  return ok(res, { code: d.code, type: d.type, discount, free_shipping: freeShip });
});

// ---- checkout ----
router.post('/checkout', (req, res) => {
  const settings = getSettings();
  const cid = getCart(req, res);
  const b = req.body || {};
  const name = (b.name || '').trim(); const email = (b.email || '').trim().toLowerCase();
  const phone = (b.phone || '').trim(); const address = (b.address || '').trim();
  const city = (b.city || '').trim(); const postal = (b.postal || '').trim();
  const method = (b.payment_method || '').trim();
  const coupon = (b.coupon || '').trim().toUpperCase();

  if (!name || !phone || !address || !city) return fail(res, 'Name, phone, address and city are required');
  if (email && !isEmail(email)) return fail(res, 'Invalid email');
  const enabled = { cod: !!settings.cod_enabled, bank: !!settings.bank_enabled, card: !!settings.card_enabled };
  if (!method || !enabled[method]) return fail(res, 'Selected payment method is not available');

  const items = q(`SELECT ci.product_size_id AS sizeId, ci.qty, ps.size_ml AS sizeMl, ps.price, ps.sale_price AS salePrice, ps.stock, ps.sku,
                          p.id AS productId, p.name FROM cart_items ci
                   JOIN product_sizes ps ON ps.id=ci.product_size_id JOIN products p ON p.id=ps.product_id WHERE ci.cart_id=?`, [cid]);
  if (!items.length) return fail(res, 'Cart is empty');

  // recompute server-side
  let subtotal = 0;
  for (const it of items) { subtotal += (it.salePrice || it.price) * it.qty; }

  // coupon
  let discount = 0, freeShip = false, couponRow = null;
  if (coupon) {
    const d = getRow('SELECT * FROM discounts WHERE code=? AND active=1', [coupon]);
    if (!d) return fail(res, 'Invalid coupon code');
    if (d.expires_at && new Date(d.expires_at) < new Date()) return fail(res, 'Coupon expired');
    if (d.min_order && subtotal < d.min_order) return fail(res, 'Coupon minimum not met');
    if (d.max_uses && d.used >= d.max_uses) return fail(res, 'Coupon usage limit reached');
    if (d.type === 'percent') discount = Math.round(subtotal * (d.value / 100));
    else if (d.type === 'fixed') discount = Math.min(d.value, subtotal);
    else if (d.type === 'free_shipping') freeShip = true;
    couponRow = d;
  }
  const shipBase = shippingFor(city, subtotal - discount, settings);
  const shipping = freeShip ? 0 : shipBase;
  const total = Math.max(0, subtotal - discount + shipping);

  try {
    const result = transaction(() => {
      // customer (guest or match)
      let custId = null;
      if (email) { const ex = getRow('SELECT id FROM customers WHERE email=?', [email]); if (ex) custId = ex.id; }
      if (!custId) { run('INSERT INTO customers (name,email,phone,status) VALUES (?,?,?,?)', [name, email || null, phone, 'active']); custId = getRow('SELECT last_insert_rowid() id').id; }

      // order number
      const prefix = settings.order_prefix || '3M';
      const last = getRow("SELECT order_number FROM orders WHERE order_number LIKE ? ORDER BY id DESC LIMIT 1", [prefix + '-%']);
      let num = 1001;
      if (last) num = parseInt(last.order_number.split('-')[1], 10) + 1;
      const orderNumber = `${prefix}-${num}`;

      run(`INSERT INTO orders (order_number,customer_id,customer_name,email,phone,address,city,postal,status,payment_method,payment_status,subtotal,discount,shipping,total,coupon_code,created_at,updated_at)
           VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
        [orderNumber, custId, name, email || null, phone, address, city, postal, 'pending', method, 'unpaid', subtotal, discount, shipping, total, coupon || null, nowISO(), nowISO()]);
      const oid = getRow('SELECT last_insert_rowid() id').id;

      // record initial status in history (powers admin order timeline)
      run('INSERT INTO order_status_history (order_id,status,note,created_at) VALUES (?,?,?,?)',
        [oid, 'pending', 'Order placed (' + (method === 'bank' ? 'bank transfer' : 'cash on delivery') + ')', nowISO()]);

      // items + stock reservation (prevent overselling)
      for (const it of items) {
        if (it.qty > it.stock) throw new Error('Item "' + it.name + '" is no longer available in requested quantity');
        const line = (it.salePrice || it.price) * it.qty;
        run('INSERT INTO order_items (order_id,product_id,product_size_id,name,size_ml,sku,price,qty,line_total) VALUES (?,?,?,?,?,?,?,?,?)',
          [oid, it.productId, it.sizeId, it.name, it.sizeMl, it.sku, it.salePrice || it.price, it.qty, line]);
        const newStock = it.stock - it.qty;
        run('UPDATE product_sizes SET stock=? WHERE id=?', [newStock, it.sizeId]);
        run('INSERT INTO inventory_movements (product_size_id,type,qty,balance,reason,ref,created_at) VALUES (?,?,?,?,?,?,?)',
          [it.sizeId, 'sale', -it.qty, newStock, 'Checkout reservation', orderNumber, nowISO()]);
      }
      // payment record (not simulated success)
      run('INSERT INTO payments (order_id,method,status,amount,reference) VALUES (?,?,?,?,?)',
        [oid, method, method === 'bank' ? 'pending' : 'unpaid', total, method === 'bank' ? 'BT-' + oid : null]);

      if (couponRow) run('UPDATE discounts SET used=used+1 WHERE id=?', [couponRow.id]);

      // customer aggregates
      const before = getRow('SELECT total_spent, orders_count FROM customers WHERE id=?', [custId]);
      run('UPDATE customers SET orders_count=orders_count+1, total_spent=total_spent+?, last_order_at=? WHERE id=?',
        [total, nowISO(), custId]);
      const after = getRow('SELECT total_spent, orders_count FROM customers WHERE id=?', [custId]);
      run('UPDATE customers SET avg_order_value = CASE WHEN orders_count>0 THEN total_spent/orders_count ELSE 0 END WHERE id=?', [custId]);

      // clear cart
      run('DELETE FROM cart_items WHERE cart_id=?', [cid]);

      // notifications
      notify({ type: 'new_order', title: 'New order ' + orderNumber, body: name + ' · Rs ' + total, record_type: 'order', record_id: oid, roles: ['super_admin','order_manager','store_manager'] });

      return { oid, orderNumber, total, method };
    });
    return ok(res, { order: { id: result.oid, order_number: result.orderNumber, total: result.total, payment_method: result.method }, message: 'Order placed' });
  } catch (e) {
    return fail(res, e.message || 'Checkout failed', 400);
  }
});

module.exports = router;
