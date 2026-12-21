'use strict';
// Authentication & role-based access control. Server-side only.
const jwt = require('jsonwebtoken');
const bcrypt = require('bcryptjs');
const { getRow, run, q } = require('./db');

const SECRET = process.env.AUTH_SECRET || '3meem-dev-secret-change-me-in-production';
const SESSION_COOKIE = 'sess';
const CSRF_COOKIE = 'csrf';
const TOKEN_TTL = '12h';

function hashPassword(pw) { return bcrypt.hashSync(pw, 10); }
function verifyPassword(pw, hash) { return bcrypt.compareSync(pw, hash); }
function signToken(user) {
  return jwt.sign({ uid: user.id, rid: user.role_id, em: user.email }, SECRET, { expiresIn: TOKEN_TTL });
}
function verifyToken(t) { try { return jwt.verify(t, SECRET); } catch { return null; } }

function issueSession(res, user, { csrfToken, ip } = {}) {
  const token = signToken(user);
  res.cookie(SESSION_COOKIE, token, {
    httpOnly: true, sameSite: 'strict', secure: process.env.NODE_ENV === 'production',
    path: '/', maxAge: 12 * 3600 * 1000
  });
  res.cookie(CSRF_COOKIE, csrfToken, {
    httpOnly: false, sameSite: 'strict', secure: process.env.NODE_ENV === 'production',
    path: '/', maxAge: 12 * 3600 * 1000
  });
}

function loadUserById(id) {
  return getRow(`SELECT u.id,u.name,u.email,u.phone,u.status,u.role_id,r.name AS role_name,r.slug AS role_slug,r.permissions
                 FROM users u JOIN roles r ON r.id=u.role_id WHERE u.id=?`, [id]);
}

// Authenticate middleware: reads httpOnly session cookie, attaches req.user
function authenticate(req, res, next) {
  const t = req.cookies ? req.cookies[SESSION_COOKIE] : null;
  const payload = t ? verifyToken(t) : null;
  if (!payload) return res.status(401).json({ ok: false, error: 'Not authenticated' });
  const u = loadUserById(payload.uid);
  if (!u || u.status !== 'active') return res.status(401).json({ ok: false, error: 'Account inactive' });
  let perms = {};
  try { perms = JSON.parse(u.permissions || '{}'); } catch { perms = {}; }
  req.user = { id: u.id, name: u.name, email: u.email, role_id: u.role_id, role_name: u.role_name, role_slug: u.role_slug, perms };
  next();
}

// Require a capability; returns 403 if missing
function requireCap(cap) {
  return (req, res, next) => {
    if (!req.user) return res.status(401).json({ ok: false, error: 'Not authenticated' });
    if (req.user.role_slug === 'super_admin') return next();
    if (!req.user.perms[cap]) return res.status(403).json({ ok: false, error: 'Forbidden: missing ' + cap });
    next();
  };
}
// Allow any of a set of caps (role super_admin always passes)
function requireAny(caps) {
  return (req, res, next) => {
    if (!req.user) return res.status(401).json({ ok: false, error: 'Not authenticated' });
    if (req.user.role_slug === 'super_admin') return next();
    if (!caps.some(c => req.user.perms[c])) return res.status(403).json({ ok: false, error: 'Forbidden' });
    next();
  };
}

// CSRF protection for state-changing requests
function csrf(req, res, next) {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next();
  const cookie = req.cookies ? req.cookies[CSRF_COOKIE] : null;
  const header = req.headers['x-csrf-token'];
  if (!cookie || cookie !== header) return res.status(403).json({ ok: false, error: 'CSRF token mismatch' });
  next();
}

function userCan(req, cap) { return req.user && (req.user.role_slug === 'super_admin' || !!req.user.perms[cap]); }

module.exports = {
  SECRET, SESSION_COOKIE, CSRF_COOKIE, hashPassword, verifyPassword,
  issueSession, authenticate, requireCap, requireAny, csrf, userCan, loadUserById
};
