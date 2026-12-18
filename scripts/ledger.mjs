import pg from 'pg';
import { readFileSync } from 'node:fs';
const c = new pg.Client({ connectionString: readFileSync('/tmp/pgurl','utf8').trim(), ssl: { rejectUnauthorized: false } });
await c.connect(); await c.query('begin'); await c.query("select set_config('saha.position','operations_manager',true)");
try { const r = await c.query('select * from saha.schema_migrations order by 1'); console.log(JSON.stringify(r.rows)); } catch (e) { console.log('ledger err', e.message); }
await c.query('rollback'); await c.end();
