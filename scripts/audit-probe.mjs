import { readFileSync } from 'node:fs';
import { Pool } from 'pg';
const url = readFileSync('/tmp/pgurl','utf8').trim();
const pool = new Pool({ connectionString: url, max: 4, ssl: { rejectUnauthorized: false } });
const run = async (i) => {
  const c = await pool.connect();
  try {
    await c.query('begin');
    await c.query("select set_config('saha.position','operations_manager',true)");
    await c.query('lock table saha.audit in exclusive mode');
    const r = await c.query("select coalesce(max(seq),0)+1 as next, coalesce((select hash from saha.audit order by seq desc limit 1),'GENESIS') as prev from saha.audit");
    await new Promise((ok) => setTimeout(ok, 20));
    await c.query("insert into saha.audit (seq, at, actor, action, subject, detail, prev_hash, hash) values ($1, now(), 'test', 'probe', $2, null, $3, $4)",
      [Number(r.rows[0].next), 'probe-' + i, r.rows[0].prev, 'h' + i]);
    await c.query('commit');
    return r.rows[0].next;
  } catch (e) { await c.query('rollback'); return 'ERR ' + e.message; } finally { c.release(); }
};
console.log(await Promise.all([1,2,3,4].map(run)));
const after = await pool.query("select count(*) from saha.audit");
console.log('rows', after.rows[0].count);
await pool.query("delete from saha.audit where actor = 'test'");
await pool.end();
