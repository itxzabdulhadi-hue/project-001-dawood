'use strict';
// Core database layer — Node built-in SQLite (node:sqlite). No native deps.
const fs = require('fs');
const path = require('path');
const { DatabaseSync } = require('node:sqlite');

// On Vercel (read-only FS) the DB must live in /tmp; derive the data dir from DATABASE_PATH when set.
const DATA_DIR = process.env.DATABASE_PATH
  ? path.dirname(process.env.DATABASE_PATH)
  : path.join(__dirname, '..', 'data');
try {
  if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
} catch (e) {
  // Read-only filesystem (e.g. Vercel). Only fatal if the DB file path itself is unwritable.
  console.warn('[db] could not create DATA_DIR', DATA_DIR, '-', e.message);
}

const DB_PATH = process.env.DATABASE_PATH || path.join(DATA_DIR, 'store.db');
const db = new DatabaseSync(DB_PATH);

db.exec('PRAGMA journal_mode = WAL;');
db.exec('PRAGMA foreign_keys = ON;');
db.exec('PRAGMA busy_timeout = 5000;');
db.exec('PRAGMA synchronous = NORMAL;');

// ---- query helpers -------------------------------------------------------
const _stmts = new Map();
function stmt(sql) {
  if (!_stmts.has(sql)) _stmts.set(sql, db.prepare(sql));
  return _stmts.get(sql);
}
function q(sql, params = []) { return stmt(sql).all(...params); }
function getRow(sql, params = []) { return stmt(sql).get(...params); }
function run(sql, params = []) { const s = stmt(sql); s.run(...params); return { lastInsertRowid: s.lastInsertRowid, changes: s.changes }; }
function exec(sql) { return db.exec(sql); }
function nowISO() { return new Date().toISOString().slice(0, 19).replace('T', ' '); }

// Manual transaction wrapper (node:sqlite lacks db.transaction in this build)
function transaction(fn) {
  db.exec('BEGIN');
  try {
    const r = fn();
    db.exec('COMMIT');
    return r;
  } catch (e) {
    db.exec('ROLLBACK');
    throw e;
  }
}

// ---- audit & notifications ----------------------------------------------
function audit({ user_id = null, action, entity, record_id = null, details = null, ip = null }) {
  try {
    run(
      'INSERT INTO audit_logs (user_id, action, entity, record_id, details, ip) VALUES (?,?,?,?,?,?)',
      [user_id, action, entity, record_id == null ? null : String(record_id), details ? JSON.stringify(details) : null, ip]
    );
  } catch (e) { console.error('audit failed', e.message); }
}

function notify({ type, title, body = null, record_type = null, record_id = null, roles = null }) {
  try {
    run(
      'INSERT INTO notifications (type, title, body, record_type, record_id, roles) VALUES (?,?,?,?,?,?)',
      [type, title, body, record_type, record_id, roles ? JSON.stringify(roles) : null]
    );
  } catch (e) { console.error('notify failed', e.message); }
}

// ---- migrations ----------------------------------------------------------
function runMigrations() {
  exec(`CREATE TABLE IF NOT EXISTS migrations (
    id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL UNIQUE, applied_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);`);
  const dir = path.join(__dirname, 'migrations');
  const files = fs.readdirSync(dir).filter(f => f.endsWith('.sql')).sort();
  const applied = new Set(q('SELECT name FROM migrations').map(r => r.name));
  for (const f of files) {
    if (applied.has(f)) continue;
    const sql = fs.readFileSync(path.join(dir, f), 'utf8');
    db.exec('BEGIN');
    try {
      db.exec(sql);
      run('INSERT INTO migrations (name) VALUES (?)', [f]);
      db.exec('COMMIT');
      console.log('  migration applied:', f);
    } catch (e) {
      db.exec('ROLLBACK');
      console.error('  migration FAILED:', f, e.message);
      throw e;
    }
  }
}

module.exports = { db, q, getRow, run, exec, nowISO, transaction, audit, notify, runMigrations, DB_PATH };
