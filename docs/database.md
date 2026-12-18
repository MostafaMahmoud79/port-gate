# Database: what is applied, and what proves it

The app's tables live in **schema `saha`** inside the shared free Supabase project
`mostafa-products` (eu-central-1), not in a project of its own: the free plan has no
spare project, and a schema of its own keeps this app's tables apart from the other
products' tables.

Migration: **001_saha_schema**, recorded in `saha.schema_migrations`
(applied 2026-12-17 19:18:59 UTC). The SQL is in `db/migrations/001_saha_schema.sql`.

## How a migration is applied

`db/migrations/*.sql`, in name order, each in its own transaction, recorded in
`saha.schema_migrations` with its first comment line as the note. The runner is
`scripts/migrate.mjs`:

```
node scripts/migrate.mjs --dry-run     # what is pending
node scripts/migrate.mjs               # apply it
```

Each row carries the **sha256 of the file's bytes** in `checksum`, so a file that
changed after it was applied shows up as drift on the next `--dry-run` instead of
being silently believed. The rows from before the column existed were backfilled
from the files they name.

It connects with an **owner** credential, never the app's: `saha_api` does not
own the tables and cannot create one or add a column, which is the point. The
owner connection string comes from `SAHA_OWNER_DSN` or `~/.saha-owner-dsn` and is
never in the repo. Without it the runner stops and says so, and with the app's
own string it fails with `must be owner of table ...`.

## Tables and the foreign keys between them

| table | points at |
| --- | --- |
| `vessels` | — |
| `shipping_lines`, `customers` | — |
| `containers` | `shipping_lines`, `customers`, `vessels` |
| `moves` | `containers`, `staff` |
| `vessel_services` | `vessels`, `staff` |
| `invoices` | `containers`, `vessels`, `customers` |
| `invoice_lines` | `invoices` |
| `warehouses` | `staff` (the responsible person) |
| `warehouse_items` | `warehouses`, `customers` |
| `warehouse_moves` | `warehouses`, `staff` |
| `staff` | `positions` |
| `permissions` | `positions` |

Seventeen tables in the schema, all foreign keys `on delete restrict` where a
deletion would orphan a record, `cascade` only where the child is meaningless
without the parent (a move without its container, an invoice line without its
invoice).

## The constraints that stop bad rows

- `containers.number` must match `^[A-Z]{4}[0-9]{7}$`, and is unique.
- `size` is 20 or 40; `gross_kg` is between 1 and 60,000.
- a delivered box must have a `gate_out_at`, and it cannot be before `discharged_at`.
- a damaged box must carry a `damage_note`.
- a position is either all three of block/row/tier or none of them.
- a completed vessel must have an `atd`.
- a warehouse can never be loaded past its capacity: a trigger on
  `warehouse_items` refuses the row.

Proved: inserting `size = 45` fails with
`23514: new row for relation "containers" violates check constraint "containers_size_check"`.

## Permissions and row-level security

`saha.permissions` holds **section × position × read/write/approve** — 180 rows
(20 positions × 9 sections), 32 of them with a write right. `saha.can(section, level)`
reads that matrix for the position the app sets on the transaction
(`set_config('saha.position', …)`).

Every table that carries yard data has row-level security **enabled and forced**,
so the policy applies to the owner as well; the runtime role is `saha_app`, which
does not bypass RLS.

Proved against the live database:

| attempt | result |
| --- | --- |
| Harbour Pilot (read-only on vessels) inserts a container | `42501: new row violates row-level security policy for table "containers"` |
| Tally Clerk inserts the same row | accepted |
| Gate Clerk updates the tariff | no row is visible to that position (`tariff_rows_visible = 0`), so nothing changes |
| Operations Manager reads the matrix | 180 permission rows, 20 positions |

## Two things that will bite the next migration

Both of these happened applying 011, and both cost a second pass:

1. **A semicolon inside a comment splits a statement.** If a migration is applied
   by anything that cuts the file on `;` — a management-API loop, a shell heredoc,
   a hand-rolled splitter — a comment line like «them; who opened the shift» turns
   the rest of that line into SQL. Strip whole comment lines *before* splitting on
   semicolons, and check the catalogue afterwards to see that every statement
   landed, because a skipped `alter` looks exactly like a successful call.
2. **A new constraint is refused by the rows that predate it.** `shifts_close_whole`
   rejects a closed shift with no difference and no closer, which is every shift
   closed before those columns existed. Backfill the old rows from their own
   numbers first, then add the constraint, then read it back. A migration that
   adds a rule and backfills must do it in that order, in one file.

A third, worth knowing when writing one: the ledger row must be written only when
every statement has been verified. Writing it early makes the ledger say a
migration is applied while the schema is still half-built.

## The shift columns

**011_shift_columns** (applied 2026-12-18 08:38 UTC, sha256 `12c0c547…`) gives the
shift its own facts: `float_amount`, `difference`, `opened_by`, `closed_by`, with
`shifts_close_whole` so a row can never hold half a close, and the partial unique
index `shifts_one_open` so the database itself permits one open shift. The app
reads and writes those columns; nothing about a shift rides in `note` any more,
which holds the closing note and nothing else.

## Still to do before the app runs on it

The app's data layer still reads the key-value store. Next step: connect the API
as `saha_app`, seed the demo data into these tables, move the reads and writes onto
SQL, and prove a change survives a reload in a clean session.

## How the running app uses it

- Login role `saha_api` (no bypassrls) with `set role saha_app` as its default, so
  every connection acts as the app role. Its password lives in the Vercel env var
  `PG_DATABASE_URL` (pooler host, port 6543) and in `~/.saha-dsn` on the build
  machine, never in the repo.
- Each request runs inside `pg.asPosition(position)`, where the position comes
  from the signed-in role: manager → operations_manager, supervisor →
  shift_supervisor, clerk → gate_clerk, accountant → shift_supervisor.
- `server/pg.ts` reads the whole yard under that position (cached 800 ms per
  position) and writes one collection per change, in one transaction, as
  `jsonb_to_recordset` upserts plus a delete of the rows that left the collection.
- The audit chain is appended by `saha.writeAudit`: an advisory lock, then
  `saha.audit_head()` (security definer, so every position may append without
  being able to read the trail), then the insert with the hash.
- Files: bytes in the private Supabase Storage bucket `saha-files`, the record in
  `saha.attachments`. `SUPABASE_SECRET_KEY` in the Vercel env var and
  `~/.saha-storage-key` locally. Nothing in the database holds file bytes.
- Without `PG_DATABASE_URL` the app falls back to the seed in memory, which is
  how the unit tests run.
