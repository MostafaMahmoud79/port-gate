// What the database itself allows on the money tables.
import pg from 'pg';
import { readFileSync } from 'node:fs';
const c = new pg.Client({ connectionString: readFileSync('/tmp/pgurl', 'utf8').trim(), ssl: { rejectUnauthorized: false } });
await c.connect();
await c.query('begin');
await c.query("select set_config('saha.position','operations_manager',true)");
for (const t of ['expenses', 'shifts', 'payments']) {
  const r = await c.query('select conname, pg_get_constraintdef(oid) as def from pg_constraint where conrelid = $1::regclass', ['saha.' + t]);
  for (const x of r.rows) console.log(t, x.conname, '=>', x.def);
}
await c.query('rollback');
await c.end();
