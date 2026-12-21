'use strict';
// 3MEEM platform server — Express API + static storefront/admin.
const express = require('express');
const cookieParser = require('cookie-parser');
const path = require('path');
const fs = require('fs');

const { runMigrations } = require('./src/db');
const { seed } = require('./src/seed');
const storefront = require('./src/api/storefront');
const commerce = require('./src/api/commerce');
const admin = require('./src/api/admin');

const PORT = process.env.PORT || 8080;
const ROOT = __dirname;
const PUBLIC = path.join(ROOT, 'public');

const app = express();
app.disable('x-powered-by');
app.use(cookieParser());
app.use(express.json({ limit: '5mb' }));

// ---- boot DB ----
try {
  console.log('Running migrations…');
  runMigrations();
  console.log('Seeding…');
  seed();
} catch (e) {
  console.error('DB boot error:', e);
  process.exit(1);
}

// ---- API ----
app.use('/api/store', storefront);
app.use('/api', commerce);
app.use('/api/admin', admin);

// ---- static ----
app.use('/assets', express.static(path.join(PUBLIC, 'assets'), { maxAge: '1d' }));
app.use('/uploads', express.static(path.join(PUBLIC, 'uploads'), { maxAge: '1d' }));
app.use(express.static(PUBLIC, { maxAge: '1h' }));

// ---- SPA / page routes ----
const pages = {
  '/': 'index.html',
  '/shop': 'shop.html',
  '/product': 'product.html',
  '/cart': 'cart.html',
  '/checkout': 'checkout.html',
  '/admin': 'admin/index.html',
  '/admin/': 'admin/index.html'
};
for (const [route, file] of Object.entries(pages)) {
  app.get(route, (req, res) => {
    const f = path.join(PUBLIC, file);
    if (fs.existsSync(f)) res.sendFile(f);
    else res.status(404).send('Page not found: ' + route);
  });
}

// graceful fallback for unknown admin/* (SPA)
app.get(/^\/admin\/.*/, (req, res) => {
  const f = path.join(PUBLIC, 'admin', 'index.html');
  if (fs.existsSync(f)) res.sendFile(f); else res.status(404).send('Admin not found');
});

// API 404
app.use('/api', (req, res) => res.status(404).json({ ok: false, error: 'Unknown API route' }));

// Export the app so serverless platforms (Vercel) can import it as a request handler.
module.exports = app;

// Only bind a TCP port when run as a standalone server (local `npm start`),
// not when required by a serverless runtime (Vercel imports this module).
if (require.main === module) {
  app.listen(PORT, '0.0.0.0', () => {
    console.log(`3MEEM platform listening on http://0.0.0.0:${PORT}`);
  });
}
