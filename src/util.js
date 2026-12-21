'use strict';
// Shared helpers: validation, formatting, API responses, capabilities.
function slugify(s) {
  return String(s || '').toLowerCase().trim()
    .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 80) || ('item-' + Date.now());
}
function asInt(v, def = 0) { const n = parseInt(v, 10); return Number.isFinite(n) ? n : def; }
function asFloat(v, def = 0) { const n = parseFloat(v); return Number.isFinite(n) ? n : def; }
function asBool(v) { return v === 1 || v === '1' || v === true || v === 'true' || v === 'on'; }
// Tri-state flag for DB: default def (1) unless explicitly falsy.
function flagVal(v, def = 1) { if (v === undefined || v === null) return def; if (v === false || v === 0 || v === '0' || v === 'false' || v === 'off' || v === 'no') return 0; return 1; }
function clampNum(n, min, max) { return Math.max(min, Math.min(max, n)); }
function pkr(n) { return 'Rs ' + (Number(n) || 0).toLocaleString('en-PK', { maximumFractionDigits: 0 }); }

function ok(res, data, code = 200) { return res.status(code).json({ ok: true, ...data }); }
function fail(res, message, code = 400, extra = {}) { return res.status(code).json({ ok: false, error: message, ...extra }); }

// Field extraction for create/update payloads
function pick(obj, fields) {
  const out = {};
  for (const f of fields) if (obj[f] !== undefined) out[f] = obj[f];
  return out;
}
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
function isEmail(v) { return EMAIL_RE.test(String(v || '').trim()); }

// Capability catalogue (used by seed + admin UI)
const CAPS = [
  'dashboard:view', 'analytics:view', 'audit:view', 'notifications:view',
  'products:manage', 'inventory:manage', 'collections:manage', 'categories:manage',
  'orders:view', 'orders:manage', 'orders:refund', 'customers:view', 'customers:manage',
  'discounts:manage', 'reviews:manage', 'cms:manage', 'newsletter:manage',
  'shipping:manage', 'settings:manage', 'admins:manage'
];
function fullCaps() { const o = {}; for (const c of CAPS) o[c] = 1; return o; }

module.exports = { slugify, asInt, asFloat, asBool, flagVal, clampNum, pkr, ok, fail, pick, isEmail, CAPS, fullCaps };
