// Can the API role change the shift table? The close needs the opening float and
// the person who closed it, and neither has a column yet.
import pg from 'pg';
import { readFileSync } from 'node:fs';
const c = new pg.Client({ connectionString: readFileSync('/tmp/pgurl', 'utf8').trim(), ssl: { rejectUnauthorized: false } });
await c.connect();
await c.query('begin');
await c.query("select set_config('saha.position','operations_manager',true)");
try {
  await c.query('alter table saha.shifts add column if not exists float_amount numeric not null default 0');
  await c.query('alter table saha.shifts add column if not exists closed_by text');
  await c.query('alter table saha.shifts add column if not exists difference numeric not null default 0');
  console.log('alter ok');
  const r = await c.query("select column_name from information_schema.columns where table_schema='saha' and table_name='shifts' order by ordinal_position");
  console.log(r.rows.map((x) => x.column_name).join(','));
  await c.query('commit');
} catch (e) {
  console.log('alter failed', e.message);
  await c.query('rollback');
}
await c.end();
