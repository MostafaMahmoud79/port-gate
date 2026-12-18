// Can the app's role create its own table, and how are the money tables guarded?
import pg from 'pg';
import { readFileSync } from 'node:fs';
const c = new pg.Client({ connectionString: readFileSync('/tmp/pgurl', 'utf8').trim(), ssl: { rejectUnauthorized: false } });
await c.connect();
await c.query('begin');
await c.query("select set_config('saha.position','operations_manager',true)");
try {
  await c.query('create table if not exists saha.probe_shift (id text primary key)');
  console.log('create ok');
  await c.query('drop table saha.probe_shift');
  console.log('drop ok');
} catch (e) {
  console.log('create failed:', e.message);
}
const pol = await c.query("select tablename, policyname, cmd, qual, with_check from pg_policies where schemaname='saha' and tablename in ('shifts','payments','expenses')");
for (const r of pol.rows) console.log(r.tablename, '|', r.policyname, '|', r.cmd, '|', r.qual, '|', r.with_check);
const rls = await c.query("select relname, relrowsecurity, relforcerowsecurity from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='saha' and relname in ('shifts','payments')");
for (const r of rls.rows) console.log(r.relname, 'rls', r.relrowsecurity, 'force', r.relforcerowsecurity);
await c.query('rollback');
await c.end();
