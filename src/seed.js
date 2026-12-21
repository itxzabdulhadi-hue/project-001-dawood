'use strict';
// Idempotent seed: real catalog, roles/RBAC, settings, CMS, and demo orders.
const { q, getRow, run, transaction, nowISO, notify, audit } = require('./db');
const { slugify, fullCaps } = require('./util');
const { hashPassword } = require('./auth');

function seed() {
  const productCount = getRow('SELECT COUNT(*) c FROM products').c;
  if (productCount > 0) { console.log('  seed: products exist, skipping'); return; }

  transaction(() => {
    // ---------- ROLES ----------
    const ROLES = {
      super_admin: fullCaps(),
      store_manager: { 'dashboard:view':1,'analytics:view':1,'notifications:view':1,'products:manage':1,'inventory:manage':1,'collections:manage':1,'categories:manage':1,'orders:view':1,'orders:manage':1,'customers:view':1,'customers:manage':1,'reviews:manage':1 },
      order_manager: { 'dashboard:view':1,'notifications:view':1,'orders:view':1,'orders:manage':1,'customers:view':1 },
      marketing_manager: { 'dashboard:view':1,'analytics:view':1,'notifications:view':1,'discounts:manage':1,'cms:manage':1,'newsletter:manage':1,'reviews:manage':1,'collections:manage':1 },
      viewer: { 'dashboard:view':1,'analytics:view':1,'audit:view':1,'notifications:view':1,'orders:view':1,'customers:view':1 }
    };
    const roleId = {};
    for (const [slug, perms] of Object.entries(ROLES)) {
      const name = slug.split('_').map(s => s[0].toUpperCase() + s.slice(1)).join(' ');
      run('INSERT INTO roles (name,slug,permissions) VALUES (?,?,?)', [name, slug, JSON.stringify(perms)]);
      roleId[slug] = getRow('SELECT last_insert_rowid() id').id;
    }

    // ---------- SUPER ADMIN ----------
    const adminEmail = process.env.ADMIN_EMAIL || 'admin@3meem.com';
    const adminPw = process.env.ADMIN_PASSWORD || 'Admin@3meem2024';
    run('INSERT INTO users (role_id,name,email,password_hash,phone) VALUES (?,?,?,?,?)',
      [roleId.super_admin, '3MEEM Admin', adminEmail, hashPassword(adminPw), '+92 300 0000000']);
    console.log(`  seed: super admin ${adminEmail} / ${adminPw}`);

    // ---------- CATEGORIES ----------
    const cats = [['Unisex','unisex'],['Men','men'],['Women','women']];
    const catId = {};
    for (const [name, slug] of cats) { run('INSERT INTO categories (name,slug) VALUES (?,?)', [name, slug]); catId[slug] = getRow('SELECT last_insert_rowid() id').id; }

    // ---------- COLLECTIONS ----------
    const collections = [
      ['Woody & Oud','woody-oud','Deep, resinous compositions built around oud and warm woods.','/assets/bottle-oud.png'],
      ['Floral & Soft','floral-soft','Airy blossoms and powdery musks for an effortless elegance.','/assets/bottle-rose.png'],
      ['Fresh & Bright','fresh-bright','Citrus and clean musks that feel like morning light.','/assets/bottle-musk.png'],
      ['Warm & Gourmand','warm-gourmand','Amber, vanilla and spice for a lingering comfort.','/assets/bottle-amber.png']
    ];
    const colId = {};
    collections.forEach(([name, slug, desc, img], i) => {
      run('INSERT INTO collections (name,slug,description,image,visible,sort_order) VALUES (?,?,?,?,1,?)', [name, slug, desc, img, i]);
      colId[slug] = getRow('SELECT last_insert_rowid() id').id;
    });

    // ---------- PRODUCTS ----------
    const PRODUCTS = [
      { key:'oud', name:'Oud Royale', family:'Woody', gender:'unisex',
        desc:'A regal interpretation of Pakistani oud — smoky, resinous and unmistakably luxurious. Saffron and bergamot open into a heart of rose and oud, settling on amber, musk and sandalwood.',
        top:'Saffron, Bergamot', mid:'Rose, Oud', base:'Amber, Musk, Sandalwood',
        longevity:'8–10 hrs', projection:'Strong',
        prices:[14500,24000], low:[6,3] },
      { key:'amber', name:'Amber Noir', family:'Warm', gender:'unisex',
        desc:'A velvet blanket of amber and vanilla wrapped in cinnamon and pink pepper, with a balsamic trail of tonka and patchouli.',
        top:'Cinnamon, Pink Pepper', mid:'Amber, Vanilla', base:'Tonka, Benzoin, Patchouli',
        longevity:'7–9 hrs', projection:'Moderate',
        prices:[12900,21500], low:[4,2] },
      { key:'rose', name:'Rose Elysée', family:'Floral', gender:'female',
        desc:'A luminous damask rose lifted by lychee and raspberry, cushioned on peony and finished with white musk and cedar.',
        top:'Lychee, Raspberry', mid:'Damask Rose, Peony', base:'White Musk, Cedar',
        longevity:'6–8 hrs', projection:'Moderate',
        prices:[11900,19900], low:[8,5] },
      { key:'musk', name:'White Musk', family:'Fresh', gender:'unisex',
        desc:'An immaculate, breezy musk built on lemon and green tea, a whisper of jasmine, and a clean ambergris dry-down.',
        top:'Lemon, Green Tea', mid:'Jasmine, Lily', base:'White Musk, Ambergris',
        longevity:'5–7 hrs', projection:'Soft',
        prices:[9900,16900], low:[3,4] },
      { key:'saffron', name:'Saffron Gold', family:'Warm', gender:'male',
        desc:'Saffron and mandarin ignite a leathery oud heart over cedar, closing on warm amber — opulent and thoroughly masculine.',
        top:'Saffron, Mandarin', mid:'Oud, Cedar', base:'Leather, Amber',
        longevity:'8–10 hrs', projection:'Strong',
        prices:[13900,22900], low:[5,2] }
    ];
    const SIZE_ML = [50, 100];
    const prodId = {};
    PRODUCTS.forEach((p, i) => {
      const slug = slugify(p.name);
      run(`INSERT INTO products (name,slug,brand,description,gender,family,notes_top,notes_middle,notes_base,longevity,projection,tags,status,featured,seo_title,seo_description)
           VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
        [p.name, slug, '3MEEM', p.desc, p.gender, p.family, p.top, p.mid, p.base, p.longevity, p.projection,
         `${p.family.toLowerCase()},luxury,${p.gender}`, 'active', i < 3 ? 1 : 0,
         `${p.name} by 3MEEM — Premium Pakistani Perfume`, p.desc.slice(0, 150)]);
      const pid = getRow('SELECT last_insert_rowid() id').id;
      prodId[p.key] = pid;
      // images
      run('INSERT INTO product_images (product_id,url,sort_order,is_primary) VALUES (?,?,0,1)', [pid, `/assets/bottle-${p.key}.png`]);
      run('INSERT INTO product_images (product_id,url,sort_order,is_primary) VALUES (?,?,1,0)', [pid, `/assets/ing-${p.key}.png`]);
      run('INSERT INTO product_images (product_id,url,sort_order,is_primary) VALUES (?,?,2,0)', [pid, `/assets/bottle-${p.key}.png`]);
      // sizes / variants
      SIZE_ML.forEach((ml, j) => {
        const sku = `3M-${p.key.toUpperCase().slice(0,3)}-${ml}`;
        const stock = [12, 9, 7, 10, 8][i] + j; // varied
        run('INSERT INTO product_sizes (product_id,size_ml,sku,price,sale_price,stock,low_stock_threshold,status) VALUES (?,?,?,?,?,?,?,?)',
          [pid, ml, sku, p.prices[j], j === 1 ? Math.round(p.prices[j] * 0.9) : null, stock, p.low[j], 'active']);
      });
      // collection membership
      const colMap = { oud:'woody-oud', saffron:'woody-oud', rose:'floral-soft', musk:'fresh-bright', amber:'warm-gourmand' };
      run('INSERT INTO product_collections (product_id,collection_id) VALUES (?,?)', [pid, colId[colMap[p.key]]]);
    });

    // ---------- REVIEWS (approved, verified) ----------
    const REVIEWS = [
      [prodId.oud,5,'Liquid royalty','Projection is insane and it lasts all day. Worth every rupee.'],
      [prodId.oud,4,'Beautiful but strong','Gorgeous oud, a little goes a long way.'],
      [prodId.rose,5,'My signature scent','The rose is so natural, not soapy at all.'],
      [prodId.amber,5,'Cozy evenings','Warm and sweet without being cloying.'],
      [prodId.musk,4,'Clean and easy','Perfect office fragrance, very inoffensive.'],
      [prodId.saffron,5,'Masculine masterpiece','Gets compliments every single time.']
    ];
    for (const [pid, rating, title, body] of REVIEWS) {
      run('INSERT INTO reviews (product_id,customer_id,order_id,rating,title,body,status,verified) VALUES (?,?,?,?,?,?,?,?)',
        [pid, null, null, rating, title, body, 'approved', 1]);
    }

    // ---------- NEWSLETTER ----------
    ['amara.k@example.com','daniel.r@example.com','mei.l@example.com'].forEach(e =>
      run('INSERT OR IGNORE INTO newsletter_subscribers (email,status,source) VALUES (?,?,?)', [e, 'subscribed', 'website']));

    // ---------- SETTINGS ----------
    const settings = {
      store_name: '3MEEM', currency: 'PKR', currency_symbol: 'Rs',
      tax_rate: '0', tax_included: '0',
      free_shipping_threshold: '15000', flat_shipping: '250',
      cod_enabled: '1', bank_enabled: '1', card_enabled: '0',
      bank_title: 'Bank Transfer (Manual)',
      bank_details: 'Account: 3MEEM Fragrances\nBank: Habib Bank Limited\nIBAN: PK00 HABB 0000 0000 0000 0000\nTitle: 3MEEM (Pvt) Ltd',
      card_gateway: 'stripe', card_note: 'Online card payments are configured via the payment gateway interface (see PAYMENT_INTEGRATION.md). Disabled by default — no test transactions are simulated.',
      order_prefix: '3M', maintenance: '0',
      contact_email: 'care@3meem.com', contact_phone: '+92 21 0000000',
      address: '3MEEM Fragrances, Karachi, Pakistan',
      social_instagram: 'https://instagram.com/3meem', social_tiktok: 'https://tiktok.com/@3meem',
      social_pinterest: 'https://pinterest.com/3meem', social_x: 'https://x.com/3meem',
      seo_title: '3MEEM — Premium Pakistani Perfumes', seo_description: 'Luxury fragrances crafted in Pakistan. Oud, amber, rose and more.',
      shipping_zones: JSON.stringify([
        { city: 'Karachi', rate: 250 }, { city: 'Lahore', rate: 250 }, { city: 'Islamabad', rate: 300 },
        { city: 'Rawalpindi', rate: 300 }, { city: 'Faisalabad', rate: 300 }, { city: 'Other', rate: 400 }
      ])
    };
    for (const [k, v] of Object.entries(settings)) run('INSERT INTO settings (key,value) VALUES (?,?)', [k, v]);

    // ---------- CMS ----------
    const cms = {
      announcement: 'Complimentary engraving on every 100ml bottle — this festive season only.',
      hero_eyebrow: '3MEEM · Crafted in Pakistan',
      hero_title: 'Oud Royale',
      hero_subtitle: 'The signature fragrance',
      hero_desc: 'A regal interpretation of Pakistani oud — smoky, resinous and unmistakably luxurious.',
      hero_price_label: 'From Rs 14,500',
      hero_cta: 'Shop Now',
      hero_discover: 'Discover the fragrance',
      brand_story_title: 'A new language of scent',
      brand_story_body: '3MEEM began in Karachi with a single obsession: to bottle the warmth of Pakistani oud for a global audience. Every composition is blended in small batches, aged, and finished by hand. We believe luxury is not loud — it is unmistakable.',
      footer_about: '3MEEM is an independent fragrance house crafting premium perfumes in Pakistan since 2021.',
      footer_contact: 'care@3meem.com · +92 21 0000000 · Karachi, Pakistan',
      social_links: JSON.stringify([
        { label: 'Instagram', url: 'https://instagram.com/3meem' },
        { label: 'TikTok', url: 'https://tiktok.com/@3meem' },
        { label: 'Pinterest', url: 'https://pinterest.com/3meem' },
        { label: 'X', url: 'https://x.com/3meem' }
      ])
    };
    for (const [k, v] of Object.entries(cms)) run('INSERT INTO cms (key,value) VALUES (?,?)', [k, v]);

    // ---------- BANNERS ----------
    run('INSERT INTO banners (title,subtitle,cta,cta_url,placement,active,sort_order) VALUES (?,?,?,?,?,1,0)',
      ['The Oud Collection', 'Discover resinous, regal compositions', 'Shop Oud', '/shop?collection=woody-oud', 'homepage']);
    run('INSERT INTO banners (title,subtitle,cta,cta_url,placement,active,sort_order) VALUES (?,?,?,?,?,1,1)',
      ['Free engraving', 'On every 100ml bottle this season', 'Explore', '/shop', 'homepage']);

    // ---------- DEMO ORDERS (real DB records so the dashboard computes real numbers) ----------
    const customers = [
      ['Amara Khan','amara.k@example.com','+92 300 1112233','Karachi'],
      ['Daniel Rego','daniel.r@example.com','+92 321 2223344','Lahore'],
      ['Mei Lin','mei.l@example.com','+92 333 3334455','Islamabad'],
      ['Tom Brecker','tom.b@example.com','+92 345 4445566','Rawalpindi'],
      ['Sara Ali','sara.a@example.com','+92 312 5556677','Karachi'],
      ['Hassan Raza','hassan.r@example.com','+92 300 6667788','Faisalabad']
    ];
    const custId = [];
    for (const [name, email, phone, city] of customers) {
      run('INSERT INTO customers (name,email,phone,status) VALUES (?,?,?,?)', [name, email, phone, 'active']);
      const id = getRow('SELECT last_insert_rowid() id').id;
      run('INSERT INTO addresses (customer_id,label,line1,city,postal,country,phone,is_default) VALUES (?,?,?,?,?,?,?,1)',
        [id, 'Home', 'House ' + (100 + id) + ', Block ' + String.fromCharCode(64 + id) + ', DHA', city, '74000', 'Pakistan', phone]);
      custId.push(id);
    }
    // gather sizes
    const sizes = q('SELECT ps.id, ps.product_id, ps.size_ml, ps.price, ps.sku, p.name FROM product_sizes ps JOIN products p ON p.id=ps.product_id ORDER BY ps.id');
    const statuses = ['delivered','delivered','shipped','processing','confirmed','pending','delivered','shipped','delivered','processing','pending','delivered','shipped','confirmed'];
    const methods = ['cod','bank','cod','cod','bank','cod','cod','bank','cod','cod','bank','cod','cod','bank'];
    let onum = 1001;
    for (let i = 0; i < statuses.length; i++) {
      const cid = custId[i % custId.length];
      const city = getRow('SELECT city FROM addresses WHERE customer_id=? AND is_default=1', [cid]).city;
      const customer = getRow('SELECT name,email,phone FROM customers WHERE id=?', [cid]);
      const nItems = 1 + (i % 3);
      const items = [];
      let subtotal = 0;
      for (let k = 0; k < nItems; k++) {
        const s = sizes[(i * 3 + k) % sizes.length];
        const qty = 1 + ((i + k) % 2);
        const line = s.price * qty;
        subtotal += line;
        items.push({ s, qty, line });
      }
      const shipping = subtotal >= 15000 ? 0 : 250;
      const discount = 0;
      const total = subtotal + shipping - discount;
      const status = statuses[i];
      const method = methods[i];
      const payStatus = ['delivered','shipped'].includes(status) ? 'paid' : (method === 'bank' ? 'pending' : 'unpaid');
      const orderNumber = `3M-${onum++}`;
      const created = new Date(Date.now() - (statuses.length - i) * 2 * 86400000).toISOString().slice(0, 19).replace('T', ' ');
      run(`INSERT INTO orders (order_number,customer_id,customer_name,email,phone,address,city,postal,status,payment_method,payment_status,subtotal,discount,shipping,total,created_at,updated_at)
           VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
        [orderNumber, cid, customer.name, customer.email, customer.phone, 'DHA', city, '74000', status, method, payStatus, subtotal, discount, shipping, total, created, created]);
      const oid = getRow('SELECT last_insert_rowid() id').id;
      for (const it of items) {
        run('INSERT INTO order_items (order_id,product_id,product_size_id,name,size_ml,sku,price,qty,line_total) VALUES (?,?,?,?,?,?,?,?,?)',
          [oid, it.s.product_id, it.s.id, it.s.name, it.s.size_ml, it.s.sku, it.s.price, it.qty, it.line]);
        // decrement stock + movement (only for non-cancelled)
        if (status !== 'cancelled') {
          const cur = getRow('SELECT stock FROM product_sizes WHERE id=?', [it.s.id]).stock;
          const newStock = Math.max(0, cur - it.qty);
          run('UPDATE product_sizes SET stock=? WHERE id=?', [newStock, it.s.id]);
          run('INSERT INTO inventory_movements (product_size_id,type,qty,balance,reason,ref) VALUES (?,?,?,?,?,?)',
            [it.s.id, 'sale', -it.qty, newStock, 'Demo order', orderNumber]);
        }
      }
      run('INSERT INTO payments (order_id,method,status,amount,reference) VALUES (?,?,?,?,?)',
        [oid, method, payStatus, total, method === 'bank' ? 'BT-' + oid : null]);
      // update customer aggregates
      run('UPDATE customers SET orders_count=orders_count+1, total_spent=total_spent+?, last_order_at=? WHERE id=?',
        [total, created, cid]);
    }
    q('UPDATE customers SET avg_order_value = CASE WHEN orders_count>0 THEN total_spent/orders_count ELSE 0 END');

    // ---------- NOTIFICATIONS ----------
    notify({ type: 'system', title: 'Platform seeded', body: 'Initial catalog, settings and demo orders created.', roles: ['super_admin'] });
    const low = q(`SELECT ps.id, p.name, ps.size_ml, ps.stock FROM product_sizes ps JOIN products p ON p.id=ps.product_id WHERE ps.stock<=ps.low_stock_threshold`);
    for (const l of low) notify({ type: 'low_stock', title: 'Low stock: ' + l.name + ' ' + l.size_ml + 'ml', body: 'Only ' + l.stock + ' left.', record_type: 'product_size', record_id: l.id, roles: ['super_admin','store_manager'] });

    audit({ action: 'seed', entity: 'system', details: { products: PRODUCTS.length, orders: statuses.length } });
    console.log('  seed: complete (' + PRODUCTS.length + ' products, ' + statuses.length + ' demo orders)');
  });
}

if (require.main === module) { seed(); }

module.exports = { seed };
