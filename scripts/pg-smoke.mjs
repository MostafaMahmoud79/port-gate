import { Pool } from 'pg';
import { readFileSync } from 'node:fs';
const url = readFileSync('/tmp/pgurl', 'utf8').trim();
const pool = new Pool({ connectionString: url, max: 2, ssl: { rejectUnauthorized: false } });
const c = await pool.connect();
try {
  await c.query('begin');
  await c.query("select set_config('saha.position', 'operations_manager', true)");
  const who = await c.query('select current_user, session_user');
  const rows = await c.query("select (select count(*) from saha.containers) containers, (select count(*) from saha.moves) moves, (select count(*) from saha.audit) audit");
  await c.query("select set_config('saha.position', 'harbour_pilot', true)");
  const hidden = await c.query('select count(*) from saha.containers');
  await c.query('commit');
  console.log('users', who.rows[0]);
  console.log('counts', rows.rows[0]);
  console.log('containers visible to harbour pilot:', hidden.rows[0].count);
} finally { c.release(); await pool.end(); }
