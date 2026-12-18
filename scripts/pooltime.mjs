import pg from 'pg';
import { readFileSync } from 'node:fs';
const dsn = readFileSync('/tmp/pgurl', 'utf8').trim();
const pool = new pg.Pool({ connectionString: dsn, max: 3, idleTimeoutMillis: 10000, connectionTimeoutMillis: 8000, ssl: { rejectUnauthorized: false } });
const t = async (label, fn) => { const s = Date.now(); try { await fn(); console.log(label, (Date.now() - s) + 'ms'); } catch (e) { console.log(label, 'ERR', String(e).slice(0, 80), (Date.now() - s) + 'ms'); } };
await t('connect #1', async () => { const c = await pool.connect(); await c.query('select 1'); c.release(); });
await t('connect #2 (warm)', async () => { const c = await pool.connect(); await c.query('select 1'); c.release(); });
await t('transaction', async () => { const c = await pool.connect(); await c.query('begin'); await c.query("select set_config('saha.position','manager',true)"); await c.query('commit'); c.release(); });
await t('bill-ish tx', async () => {
  const c = await pool.connect();
  await c.query('begin');
  await c.query("select set_config('saha.position','manager',true)");
  await c.query('select pg_advisory_xact_lock(918273646)');
  await c.query("select id from saha.repairs where status='repaired' limit 1");
  await c.query('commit'); c.release();
});
await t('idle 12s then connect', async () => { await new Promise((r) => setTimeout(r, 12000)); const c = await pool.connect(); await c.query('select 1'); c.release(); });
await pool.end();
