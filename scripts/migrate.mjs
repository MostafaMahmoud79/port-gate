#!/usr/bin/env node
// The migrate path: apply every file in db/migrations that the ledger does not
// have yet, in name order, each in its own transaction, and record it.
//
// Migrations change the shape of the database, so they run as the owner, not as
// the app's role: the app role cannot create a table or add a column, and it
// should not be able to. The owner connection string comes from
// SAHA_OWNER_DSN, or from ~/.saha-owner-dsn, and is never written to the repo.
//
//   node scripts/migrate.mjs            apply what is pending
//   node scripts/migrate.mjs --dry-run  list what is pending and stop
//   node scripts/migrate.mjs --to 011_shift_columns
import pg from 'pg';
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, existsSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

const DIR = join(process.cwd(), 'db', 'migrations');
const dry = process.argv.includes('--dry-run');
const toIndex = process.argv.indexOf('--to');
const stopAt = toIndex === -1 ? null : process.argv[toIndex + 1];

const dsnFrom = () => {
  const env = (process.env.SAHA_OWNER_DSN || process.env.OWNER_DATABASE_URL || '').trim();
  if (env) return { dsn: env, from: 'env' };
  const file = join(homedir(), '.saha-owner-dsn');
  if (existsSync(file)) return { dsn: readFileSync(file, 'utf8').trim(), from: file };
  return { dsn: '', from: '' };
};

const { dsn, from } = dsnFrom();
if (!dsn) {
  console.error('migrate: no owner connection string.');
  console.error('  set SAHA_OWNER_DSN, or write it to ~/.saha-owner-dsn.');
  console.error('  the app role (PG_DATABASE_URL) cannot run migrations: it does not own the tables.');
  process.exit(2);
}

const files = readdirSync(DIR).filter((f) => f.endsWith('.sql')).sort();
const digestOf = (file) => createHash('sha256').update(readFileSync(join(DIR, file))).digest('hex');
const client = new pg.Client({ connectionString: dsn, ssl: { rejectUnauthorized: false } });
await client.connect();

// the ledger itself, in case this database has never seen one
const hasLedger = await client.query("select to_regclass('saha.schema_migrations') as t");
if (!hasLedger.rows[0].t) {
  await client.query(`create table saha.schema_migrations (
    version text primary key,
    applied_at timestamptz not null default now(),
    note text
  )`);
}
const ledger = await client.query('select version, checksum from saha.schema_migrations');
const applied = new Map(ledger.rows.map((r) => [r.version, r.checksum]));
const pending = files.filter((f) => !applied.has(f.replace(/\.sql$/, '')));

// a file that changed after it was applied is drift, and it is worth knowing
// before anything else is applied on top of it
for (const [version, checksum] of applied) {
  if (!files.includes(version + '.sql')) continue;
  const now = digestOf(version + '.sql');
  if (checksum && checksum !== now) console.log('migrate: DRIFT ' + version + ' (file ' + now.slice(0, 12) + ', ledger ' + checksum.slice(0, 12) + ')');
}

if (pending.length === 0) {
  console.log('migrate: nothing pending (' + applied.size + ' applied)');
  await client.end();
  process.exit(0);
}
console.log('migrate: ' + pending.length + ' pending, owner credential from ' + from);
for (const file of pending) {
  const version = file.replace(/\.sql$/, '');
  if (dry) { console.log('  would apply ' + version); continue; }
  const sql = readFileSync(join(DIR, file), 'utf8');
  process.stdout.write('  ' + version + ' ... ');
  try {
    await client.query('begin');
    await client.query(sql);
    const note = (/^--\s*(.+)$/m.exec(sql)?.[1] ?? '').slice(0, 200);
    await client.query('insert into saha.schema_migrations (version, note, checksum) values ($1, $2, $3)', [version, note, digestOf(file)]);
    await client.query('commit');
    console.log('applied');
  } catch (e) {
    await client.query('rollback');
    console.log('FAILED');
    console.error('  ' + (e && e.message ? e.message : String(e)));
    await client.end();
    process.exit(1);
  }
  if (stopAt && version === stopAt) break;
}
await client.end();
console.log('migrate: done');
