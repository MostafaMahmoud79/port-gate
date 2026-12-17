import pg from 'pg';
import { readFileSync } from 'node:fs';
const url = readFileSync('/tmp/pgurl', 'utf8').trim();
const c = new pg.Client({ connectionString: url, ssl: { rejectUnauthorized: false } });
await c.connect();
await c.query('begin');
await c.query("select set_config('saha.position', 'operations_manager', true)");
const rows = await c.query(`select id, number, status, discharged_at, gate_out_at, dg, oog
  from saha.containers where gate_out_at is not null order by number limit 3`);
console.log(JSON.stringify(rows.rows, null, 1));
await c.query('rollback');
await c.end();
