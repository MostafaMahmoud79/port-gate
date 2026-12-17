// Why does the chain break? Recompute every stored hash under two canonical
// forms: the detail exactly as the database returns it, and the detail with its
// keys sorted (which is what a jsonb column does to an object).
import pg from 'pg';
import crypto from 'node:crypto';
import { readFileSync } from 'node:fs';
const url = readFileSync('/tmp/pgurl', 'utf8').trim();
const c = new pg.Client({ connectionString: url, ssl: { rejectUnauthorized: false } });
await c.connect();
await c.query('begin'); await c.query("select set_config('saha.position','operations_manager',true)"); const res = await c.query('select seq, at, actor, action, subject, detail, prev_hash, hash from saha.audit order by seq');
const rows = res.rows;
console.log('rows', rows.length);

const sortKeys = (v) => {
  if (Array.isArray(v)) return v.map(sortKeys);
  if (v && typeof v === 'object') {
    const out = {};
    for (const k of Object.keys(v).sort()) out[k] = sortKeys(v[k]);
    return out;
  }
  return v;
};
const canon = (e, sorter) => JSON.stringify([e.seq, e.at, e.actor, e.action, e.subject, sorter(e.detail ?? null), e.prevHash]);
const iso = (v) => (v instanceof Date ? v.toISOString() : String(v));

let prev = 'GENESIS';
const problems = [];
for (const r of rows) {
  const e = { seq: r.seq, at: iso(r.at), actor: r.actor, action: r.action, subject: r.subject, detail: r.detail, prevHash: r.prev_hash };
  const asIs = crypto.createHash('sha256').update(canon(e, (x) => x)).digest('hex');
  const sorted = crypto.createHash('sha256').update(canon(e, sortKeys)).digest('hex');
  const prevOk = e.prevHash === prev;
  const hashOkAsIs = asIs === r.hash;
  const hashOkSorted = sorted === r.hash;
  if (!prevOk || (!hashOkAsIs && !hashOkSorted)) {
    problems.push({ seq: e.seq, prevOk, hashOkAsIs, hashOkSorted, detailKeys: e.detail ? Object.keys(e.detail) : null, action: e.action });
  }
  prev = r.hash;
}
console.log('problems', JSON.stringify(problems.slice(0, 12), null, 1));
console.log('problem count', problems.length);
await c.end();
