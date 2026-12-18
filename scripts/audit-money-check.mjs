// What the stored trail says about the money actions, straight from the table.
import pg from 'pg';
import { readFileSync } from 'node:fs';
const url = readFileSync('/tmp/pgurl', 'utf8').trim();
const c = new pg.Client({ connectionString: url, ssl: { rejectUnauthorized: false } });
await c.connect();
await c.query('begin');
await c.query("select set_config('saha.position','operations_manager',true)");
const cols = await c.query("select column_name from information_schema.columns where table_schema='saha' and table_name='audit' order by ordinal_position");
console.log('audit columns', cols.rows.map((r) => r.column_name).join(','));
const rows = await c.query("select * from saha.audit where action in ('invoice_issued','payment_taken') limit 20");
for (const r of rows.rows) console.log(JSON.stringify(r).slice(0, 260));
const n = await c.query('select count(*)::int as n from saha.audit');
console.log('audit rows', n.rows[0].n);
await c.query('rollback');
await c.end();
