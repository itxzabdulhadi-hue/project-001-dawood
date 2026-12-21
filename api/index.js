'use strict';
// Vercel serverless entry point — handles ALL routes (static assets, pages, and the API).
// Vercel's filesystem is read-only except /tmp, so point the SQLite DB there.
if (process.env.VERCEL && !process.env.DATABASE_PATH) {
  process.env.DATABASE_PATH = '/tmp/store.db';
}
const app = require('../server.js');
module.exports = app;
