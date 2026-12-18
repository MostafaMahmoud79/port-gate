import pg from 'pg';
import { readFileSync } from 'node:fs';
const c = new pg.Client({ connectionString: readFileSync('/tmp/pgurl','utf8').trim(), ssl: { rejectUnauthorized: false } });
await c.connect(); await c.query('begin'); await c.query("select set_config('saha.position','operations_manager',true)");
for (const t of ['expenses','shifts','repairs']) {
  const r = await c.query("select column_name, data_type, is_nullable, column_default from information_schema.columns where table_schema='saha' and table_name=$1 order by ordinal_position", [t]);
  console.log('==', t); for (const x of r.rows) console.log('  ', x.column_name, x.data_type, x.is_nullable, x.column_default ?? '');
}
await c.query('rollback'); await c.end();
