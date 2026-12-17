// Proves the app reads and writes the database: sign in, read the dashboard,
// release a box, and check the row in the database afterwards.
import { Pool } from 'pg';
import { readFileSync } from 'node:fs';

const url = readFileSync('/tmp/pgurl', 'utf8').trim();
// the app role reads under a position, so the check does too
const asManager = async (c, sql, args) => {
  await c.query('begin');
  await c.query("select set_config('saha.position', 'operations_manager', true)");
  const r = await c.query(sql, args);
  await c.query('commit');
  return r;
};
const base = process.env.BASE || 'http://127.0.0.1:3100';
const pool = new Pool({ connectionString: url, max: 2, ssl: { rejectUnauthorized: false } });

const call = async (path, init = {}) => {
  const res = await fetch(base + path, { ...init, headers: { 'content-type': 'application/json', ...(init.headers || {}) } });
  const text = await res.text();
  let body = null;
  try { body = JSON.parse(text); } catch { body = text.slice(0, 200); }
  return { status: res.status, body, cookie: res.headers.get('set-cookie') };
};

const login = await call('/api/auth/login', { method: 'POST', body: JSON.stringify({ email: 'manager@yard.demo', password: 'yard2026' }) });
console.log('login', login.status, login.body?.user?.role ?? login.body);
const cookie = (login.cookie || '').split(';')[0];

const dash = await call('/api/dashboard', { headers: { cookie } });
console.log('dashboard', dash.status, 'inYard', dash.body?.containers?.inYard, 'moves today', dash.body?.today?.moves);

const list = await call('/api/containers?status=in_yard', { headers: { cookie } });
const target = (list.body?.containers ?? [])[0];
console.log('first in-yard box', target?.number, target?.id, target?.status);

if (target) {
  const c1 = await pool.connect();
  const before = await asManager(c1, 'select status, gate_out_at, invoice_no from saha.containers where id = $1', [target.id]);
  const out = await call('/api/containers/' + encodeURIComponent(target.id) + '/gate-out', {
    method: 'POST', headers: { cookie },
    body: JSON.stringify({ releasedTo: 'Nile Trading', docNo: 'EIR-TEST-1', staffId: 'ST-013', condition: 'good' })
  });
  console.log('gate out', out.status, JSON.stringify(out.body).slice(0, 160));
  const after = await asManager(c1, 'select status, gate_out_at, invoice_no from saha.containers where id = $1', [target.id]);
  const moves = await asManager(c1, 'select count(*) from saha.moves where container_id = $1', [target.id]);
  const aud = await asManager(c1, 'select count(*) as n from saha.audit');
  c1.release();
  console.log('db before', before.rows[0]);
  console.log('db after ', after.rows[0], 'moves', moves.rows[0].count, 'audit rows', aud.rows[0].n);
}
await pool.end();
