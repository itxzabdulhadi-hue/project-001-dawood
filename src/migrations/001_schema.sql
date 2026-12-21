-- 3MEEM platform — migration 001: core relational schema
-- SQLite. Applied idempotently by src/db.js via the `migrations` table.
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS roles (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  name          TEXT NOT NULL,
  slug          TEXT NOT NULL UNIQUE,
  permissions   TEXT NOT NULL DEFAULT '{}', -- JSON map capability -> 1/0
  created_at    TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS users (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  role_id       INTEGER NOT NULL REFERENCES roles(id) ON DELETE RESTRICT,
  name          TEXT NOT NULL,
  email         TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  phone         TEXT,
  status        TEXT NOT NULL DEFAULT 'active', -- active | disabled
  last_login_at TEXT,
  created_at    TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS customers (
  id              INTEGER PRIMARY KEY AUTOINCREMENT,
  name            TEXT NOT NULL,
  email           TEXT,
  phone           TEXT,
  status          TEXT NOT NULL DEFAULT 'active',
  notes           TEXT,
  total_spent     REAL NOT NULL DEFAULT 0,
  orders_count    INTEGER NOT NULL DEFAULT 0,
  avg_order_value REAL NOT NULL DEFAULT 0,
  last_order_at   TEXT,
  created_at      TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_customers_email ON customers(email);

CREATE TABLE IF NOT EXISTS addresses (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  customer_id INTEGER NOT NULL REFERENCES customers(id) ON DELETE CASCADE,
  label      TEXT,
  line1      TEXT,
  city       TEXT,
  postal     TEXT,
  country    TEXT DEFAULT 'Pakistan',
  phone      TEXT,
  is_default INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS categories (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  name        TEXT NOT NULL,
  slug        TEXT NOT NULL UNIQUE,
  parent_id   INTEGER REFERENCES categories(id) ON DELETE SET NULL,
  description TEXT
);

CREATE TABLE IF NOT EXISTS collections (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  name        TEXT NOT NULL,
  slug        TEXT NOT NULL UNIQUE,
  description TEXT,
  image       TEXT,
  visible     INTEGER NOT NULL DEFAULT 1,
  sort_order  INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS products (
  id              INTEGER PRIMARY KEY AUTOINCREMENT,
  name            TEXT NOT NULL,
  slug            TEXT NOT NULL UNIQUE,
  brand           TEXT DEFAULT '3MEEM',
  description     TEXT,
  gender          TEXT,                       -- unisex | male | female
  family          TEXT,                       -- Woody | Floral | Fresh | Warm
  notes_top       TEXT,
  notes_middle    TEXT,
  notes_base      TEXT,
  longevity       TEXT,
  projection      TEXT,
  tags            TEXT,
  seo_title       TEXT,
  seo_description TEXT,
  status          TEXT NOT NULL DEFAULT 'active', -- active | draft
  featured        INTEGER NOT NULL DEFAULT 0,
  created_at      TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at      TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_products_status ON products(status);

CREATE TABLE IF NOT EXISTS product_sizes (
  id                  INTEGER PRIMARY KEY AUTOINCREMENT,
  product_id          INTEGER NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  size_ml             INTEGER NOT NULL,
  sku                 TEXT NOT NULL UNIQUE,
  price               REAL NOT NULL,
  sale_price          REAL,
  stock               INTEGER NOT NULL DEFAULT 0,
  low_stock_threshold INTEGER NOT NULL DEFAULT 5,
  status              TEXT NOT NULL DEFAULT 'active'
);
CREATE INDEX IF NOT EXISTS idx_sizes_product ON product_sizes(product_id);

CREATE TABLE IF NOT EXISTS product_images (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  product_id INTEGER NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  url        TEXT NOT NULL,
  sort_order INTEGER NOT NULL DEFAULT 0,
  is_primary INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS product_collections (
  product_id    INTEGER NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  collection_id INTEGER NOT NULL REFERENCES collections(id) ON DELETE CASCADE,
  PRIMARY KEY (product_id, collection_id)
);

CREATE TABLE IF NOT EXISTS inventory_movements (
  id              INTEGER PRIMARY KEY AUTOINCREMENT,
  product_size_id INTEGER NOT NULL REFERENCES product_sizes(id),
  type            TEXT NOT NULL, -- sale|adjustment|restock|return|reserve|release
  qty             INTEGER NOT NULL, -- signed delta
  balance         INTEGER NOT NULL, -- stock after change
  reason          TEXT,
  ref             TEXT,
  created_by      INTEGER,          -- user id
  created_at      TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_inv_size ON inventory_movements(product_size_id);

CREATE TABLE IF NOT EXISTS orders (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  order_number   TEXT NOT NULL UNIQUE,
  customer_id    INTEGER REFERENCES customers(id) ON DELETE SET NULL,
  customer_name  TEXT,
  email          TEXT,
  phone          TEXT,
  address        TEXT,
  city           TEXT,
  postal         TEXT,
  status         TEXT NOT NULL DEFAULT 'pending', -- pending|confirmed|processing|shipped|delivered|cancelled|returned
  payment_method TEXT,                             -- cod|bank|card|...
  payment_status TEXT NOT NULL DEFAULT 'unpaid',  -- unpaid|paid|refunded|failed
  subtotal       REAL NOT NULL DEFAULT 0,
  discount       REAL NOT NULL DEFAULT 0,
  shipping       REAL NOT NULL DEFAULT 0,
  total          REAL NOT NULL DEFAULT 0,
  coupon_code    TEXT,
  notes          TEXT,
  tracking       TEXT,
  courier        TEXT,
  created_at     TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at     TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_orders_status  ON orders(status);
CREATE INDEX IF NOT EXISTS idx_orders_created ON orders(created_at);
CREATE INDEX IF NOT EXISTS idx_orders_customer ON orders(customer_id);

CREATE TABLE IF NOT EXISTS order_items (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  order_id       INTEGER NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  product_id     INTEGER REFERENCES products(id),
  product_size_id INTEGER REFERENCES product_sizes(id),
  name           TEXT NOT NULL,
  size_ml        INTEGER,
  sku            TEXT,
  price          REAL NOT NULL,
  qty            INTEGER NOT NULL,
  line_total     REAL NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_oi_order ON order_items(order_id);

CREATE TABLE IF NOT EXISTS payments (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  order_id   INTEGER NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  method     TEXT NOT NULL,
  status     TEXT NOT NULL DEFAULT 'pending',
  amount     REAL NOT NULL,
  reference  TEXT,
  meta       TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS discounts (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  code          TEXT NOT NULL UNIQUE,
  type          TEXT NOT NULL,   -- percent | fixed | free_shipping
  value         REAL NOT NULL DEFAULT 0,
  min_order     REAL NOT NULL DEFAULT 0,
  max_uses      INTEGER,
  used          INTEGER NOT NULL DEFAULT 0,
  applies_to    TEXT NOT NULL DEFAULT 'all', -- all | product | collection
  target_id     INTEGER,
  free_shipping INTEGER NOT NULL DEFAULT 0,
  active        INTEGER NOT NULL DEFAULT 1,
  expires_at    TEXT
);

CREATE TABLE IF NOT EXISTS reviews (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  product_id     INTEGER NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  customer_id    INTEGER REFERENCES customers(id) ON DELETE SET NULL,
  order_id       INTEGER REFERENCES orders(id) ON DELETE SET NULL,
  rating         INTEGER NOT NULL,
  title          TEXT,
  body           TEXT,
  status         TEXT NOT NULL DEFAULT 'pending', -- pending|approved|rejected
  featured       INTEGER NOT NULL DEFAULT 0,
  verified       INTEGER NOT NULL DEFAULT 0,
  admin_response TEXT,
  created_at     TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_reviews_product ON reviews(product_id);
CREATE INDEX IF NOT EXISTS idx_reviews_status ON reviews(status);

CREATE TABLE IF NOT EXISTS newsletter_subscribers (
  id        INTEGER PRIMARY KEY AUTOINCREMENT,
  email     TEXT NOT NULL UNIQUE,
  status    TEXT NOT NULL DEFAULT 'subscribed', -- subscribed|unsubscribed
  source    TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS banners (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  title      TEXT,
  subtitle   TEXT,
  cta        TEXT,
  cta_url    TEXT,
  image      TEXT,
  placement  TEXT NOT NULL DEFAULT 'homepage',
  active     INTEGER NOT NULL DEFAULT 1,
  sort_order INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS cms (
  key   TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS settings (
  key   TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS notifications (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  type        TEXT NOT NULL,
  title       TEXT NOT NULL,
  body        TEXT,
  record_type TEXT,
  record_id   INTEGER,
  roles       TEXT, -- JSON array of role slugs to notify
  "read"      INTEGER NOT NULL DEFAULT 0,
  created_at  TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_notif_read ON notifications("read");

CREATE TABLE IF NOT EXISTS audit_logs (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id    INTEGER REFERENCES users(id) ON DELETE SET NULL,
  action     TEXT NOT NULL,
  entity     TEXT NOT NULL,
  record_id  TEXT,
  details    TEXT, -- JSON
  ip         TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_audit_created ON audit_logs(created_at);

CREATE TABLE IF NOT EXISTS carts (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  token      TEXT NOT NULL UNIQUE,
  customer_id INTEGER REFERENCES customers(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS cart_items (
  cart_id         INTEGER NOT NULL REFERENCES carts(id) ON DELETE CASCADE,
  product_size_id INTEGER NOT NULL REFERENCES product_sizes(id),
  qty             INTEGER NOT NULL DEFAULT 1,
  PRIMARY KEY (cart_id, product_size_id)
);

CREATE TABLE IF NOT EXISTS migrations (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  name        TEXT NOT NULL UNIQUE,
  applied_at  TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
