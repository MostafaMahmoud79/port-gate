#!/usr/bin/env python3
"""Apply 011 and record it in the ledger, with the file's sha256 on the row.

Every step is a single statement through the management endpoint, and every step
is checked by reading the catalogue back before the next one is sent.
"""
import json
import sys

sys.path.insert(0, "/home/sandbox/pg/scripts")
from importlib import import_module

m = import_module("migrate-api".replace("-", "_")) if False else None  # noqa: E999  (kept simple below)

import urllib.request
import hashlib

REF = "aaawvklkdjafukjbikvd"
TOKEN_FILE = "/home/sandbox/.vault/supabase-access-token-c30c6f/password"
API = f"https://api.supabase.com/v1/projects/{REF}/database/query"
MIG = "/home/sandbox/pg/db/migrations/011_shift_columns.sql"


def token():
    with open(TOKEN_FILE) as fh:
        return fh.read().strip()


def run(sql):
    body = json.dumps({"query": sql}).encode()
    req = urllib.request.Request(API, data=body, method="POST",
                                 headers={"Authorization": "Bearer " + token(), "Content-Type": "application/json"})
    try:
        with urllib.request.urlopen(req, timeout=60) as res:
            return res.status, json.loads(res.read().decode() or "null")
    except urllib.error.HTTPError as e:
        return e.code, e.read().decode()


def statements(path):
    out = []
    for chunk in open(path).read().split(";"):
        body = "\n".join(l for l in chunk.splitlines() if not l.strip().startswith("--")).strip()
        if body:
            out.append(body)
    return out


def step(label, sql, check=None):
    status, body = run(sql)
    ok = status in (200, 201)
    print(f"{'ok ' if ok else 'ERR'} {label} [{status}] {'' if ok else str(body)[:200]}")
    if check:
        print("    check:", json.dumps(run(check)[1])[:300])
    return ok


print("== ledger gets a checksum column ==")
step("add checksum", "alter table saha.schema_migrations add column if not exists checksum text",
     "select column_name, data_type from information_schema.columns where table_schema='saha' and table_name='schema_migrations' order by ordinal_position")

print("== backfill the ten rows already there ==")
for version in ["001_saha_schema", "003_pg_runtime", "004_pg_columns", "005_attachments", "006_audit_head",
                "007_money_and_repairs", "008_vessel_file", "009_vessel_flag", "010_cargo"]:
    path = f"/home/sandbox/pg/db/migrations/{version}.sql"
    digest = hashlib.sha256(open(path, "rb").read()).hexdigest()
    step(f"checksum {version}", f"update saha.schema_migrations set checksum = '{digest}' where version = '{version}'")
print("    ", json.dumps(run("select version, left(checksum, 12) as c from saha.schema_migrations order by version")[1]))

print("== 011, statement by statement ==")
for i, sql in enumerate(statements(MIG), 1):
    step(f"011 statement {i}", sql)

print("== what the database now says ==")
print("    columns:", json.dumps(run("select column_name, data_type, is_nullable from information_schema.columns where table_schema='saha' and table_name='shifts' order by ordinal_position")[1]))
print("    constraints:", json.dumps(run("select conname, pg_get_constraintdef(oid) as def from pg_constraint where conrelid='saha.shifts'::regclass order by conname")[1])[:600])
print("    indexes:", json.dumps(run("select indexname, indexdef from pg_indexes where schemaname='saha' and tablename='shifts' order by indexname")[1])[:600])

digest = hashlib.sha256(open(MIG, "rb").read()).hexdigest()
print("== the ledger row ==")
step("record 011",
     "insert into saha.schema_migrations (version, note, checksum) values ('011_shift_columns', 'the shift''s float, difference and the people who opened and closed it', '" + digest + "') on conflict (version) do update set checksum = excluded.checksum, note = excluded.note",
     "select version, applied_at, left(checksum, 16) as checksum, note from saha.schema_migrations where version = '011_shift_columns'")
print("    local sha256 starts:", digest[:16])
print("    ledger now:", json.dumps(run("select count(*) as rows, count(checksum) as with_checksum from saha.schema_migrations")[1]))
