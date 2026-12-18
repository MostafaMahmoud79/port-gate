import pg from 'pg';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
const c = new pg.Client({ connectionString: readFileSync('/tmp/pgurl','utf8').trim(), ssl: { rejectUnauthorized: false } });
await c.connect(); await c.query('begin'); await c.query("select set_config('saha.position','operations_manager',true)");
// any migration ledger in any schema of this project
const led = await c.query("select table_schema, table_name, column_name, data_type from information_schema.columns where table_name ilike '%migration%' order by table_schema, table_name, ordinal_position");
for (const r of led.rows) console.log(r.table_schema + '.' + r.table_name, '|', r.column_name, r.data_type);
console.log('--- saha ledger rows ---');
const rows = await c.query('select version, applied_at, note from saha.schema_migrations order by version');
for (const r of rows.rows) console.log(r.version, '|', r.applied_at.toISOString(), '|', r.note);
console.log('--- first comment line of each file vs its note ---');
for (const r of rows.rows) {
  const path = 'db/migrations/' + r.version + '.sql';
  try {
    const sql = readFileSync(path, 'utf8');
    const first = (/^--\s*(.+)$/m.exec(sql)?.[1] ?? '').slice(0, 200);
    console.log(r.version, first === r.note ? 'note matches' : 'NOTE DIFFERS: file=[' + first + '] row=[' + r.note + ']', 'sha256=' + createHash('sha256').update(readFileSync(path)).digest('hex').slice(0, 16));
  } catch (e) { console.log(r.version, 'no file'); }
}
await c.query('rollback'); await c.end();
