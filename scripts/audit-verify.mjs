// Uses the app's own verifier on the stored rows, then shows the first entry
// that fails, so the difference is visible rather than guessed at.
import pg from 'pg';
import crypto from 'node:crypto';
import { readFileSync } from 'node:fs';
import * as audit from '/home/sandbox/pg/server/audit.ts';

const url = readFileSync('/tmp/pgurl', 'utf8').trim();
const c = new pg.Client({ connectionString: url, ssl: { rejectUnauthorized: false } });
await c.connect();
await c.query('begin');
await c.query("select set_config('saha.position','operations_manager',true)");
const res = await c.query('select seq, at, actor, action, subject, detail, prev_hash, hash from saha.audit order by seq');
const rows = res.rows.map((r) => ({
  seq: Number(r.seq), at: r.at instanceof Date ? r.at.toISOString() : String(r.at),
  actor: String(r.actor), action: String(r.action), subject: String(r.subject),
  detail: r.detail, prevHash: String(r.prev_hash), hash: String(r.hash)
}));
await c.query('rollback');
await c.end();

audit.restore(rows);
console.log('verify', JSON.stringify(audit.verify()));
const bad = rows.find((r) => r.seq === Number(audit.verify().brokenAt)) ?? rows[38];
console.log('first bad seq', bad.seq, 'action', bad.action, 'at', bad.at, 'detail', JSON.stringify(bad.detail));
const canon = JSON.stringify([bad.seq, bad.at, bad.actor, bad.action, bad.subject, bad.detail ?? null, bad.prevHash]);
console.log('canonical', canon);
console.log('stored hash', bad.hash);
console.log('recomputed ', crypto.createHash('sha256').update(canon).digest('hex'));
// what the row above chains to
const prevRow = rows.find((r) => r.seq === bad.seq - 1);
console.log('prev stored hash', prevRow ? prevRow.hash : 'GENESIS', 'prevHash on entry', bad.prevHash);
