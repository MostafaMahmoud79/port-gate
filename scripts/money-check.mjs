import pg from 'pg';
import { readFileSync } from 'node:fs';
const url = readFileSync('/tmp/pgurl', 'utf8').trim();
const c = new pg.Client({ connectionString: url, ssl: { rejectUnauthorized: false } });
await c.connect();
await c.query('begin');
await c.query("select set_config('saha.position','operations_manager',true)");
for (const t of ['invoices', 'invoice_lines', 'payments', 'expenses', 'shifts', 'repairs']) {
  const r = await c.query('select count(*)::int as n from saha.' + t);
  console.log(t, r.rows[0].n);
}
const cols = await c.query("select column_name, data_type from information_schema.columns where table_schema='saha' and table_name='invoices' order by ordinal_position");
console.log(JSON.stringify(cols.rows));
await c.query('rollback');
await c.end();
