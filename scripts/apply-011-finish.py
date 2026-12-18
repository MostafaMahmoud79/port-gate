#!/usr/bin/env python3
"""Finish 011: the statement my splitter mangled, the backfill the new constraint
needs, and the two comments. Each one is checked after it runs."""
import json
import urllib.request

REF = "aaawvklkdjafukjbikvd"
TOKEN_FILE = "/home/sandbox/.vault/supabase-access-token-c30c6f/password"
API = f"https://api.supabase.com/v1/projects/{REF}/database/query"


def run(sql):
    body = json.dumps({"query": sql}).encode()
    req = urllib.request.Request(API, data=body, method="POST",
                                 headers={"Authorization": "Bearer " + open(TOKEN_FILE).read().strip(),
                                          "Content-Type": "application/json"})
    try:
        with urllib.request.urlopen(req, timeout=60) as res:
            return res.status, json.loads(res.read().decode() or "null")
    except urllib.error.HTTPError as e:
        return e.code, e.read().decode()


def step(label, sql, check=None):
    status, body = run(sql)
    ok = status in (200, 201)
    print(f"{'ok ' if ok else 'ERR'} {label} [{status}] {'' if ok else str(body)[:220]}")
    if check:
        print("    ", json.dumps(run(check)[1])[:420])
    return ok


step("float_amount",
     "alter table saha.shifts add column if not exists float_amount numeric(14,2) not null default 0",
     "select column_name, data_type, is_nullable, column_default from information_schema.columns where table_schema='saha' and table_name='shifts' and column_name='float_amount'")

print("== the rows closed before these columns existed ==")
print("   ", json.dumps(run("select id, closed_at is not null as closed, cash_counted, cash_expected, note from saha.shifts order by starts_at")[1])[:700])
step("opened_by on every row",
     "update saha.shifts set opened_by = supervisor_staff_id where opened_by is null")
step("difference on the closed rows",
     "update saha.shifts set difference = cash_counted - cash_expected where closed_at is not null and difference is null")
step("closed_by on the closed rows",
     "update saha.shifts set closed_by = supervisor_staff_id where closed_at is not null and closed_by is null")
print("   ", json.dumps(run("select id, opened_by, closed_by, cash_expected, cash_counted, difference from saha.shifts order by starts_at")[1])[:600])

print("== the constraint the close needs ==")
step("drop old", "alter table saha.shifts drop constraint if exists shifts_close_whole")
step("add it",
     "alter table saha.shifts add constraint shifts_close_whole check ((closed_at is null and difference is null and closed_by is null) or (closed_at is not null and difference is not null and closed_by is not null))")
step("comment float", "comment on column saha.shifts.float_amount is 'the cash the drawer opened with'")
step("comment difference", "comment on column saha.shifts.difference is 'counted minus expected, written at the close'")
step("comment opened_by", "comment on column saha.shifts.opened_by is 'the person who took the drawer'")
step("comment closed_by", "comment on column saha.shifts.closed_by is 'the person who closed it; a closed shift is not edited'")

print("== final shape ==")
print("    columns:", json.dumps(run("select column_name from information_schema.columns where table_schema='saha' and table_name='shifts' order by ordinal_position")[1]))
print("    constraints:", json.dumps(run("select conname from pg_constraint where conrelid='saha.shifts'::regclass order by conname")[1]))
print("    indexes:", json.dumps(run("select indexname from pg_indexes where schemaname='saha' and tablename='shifts' order by indexname")[1]))
print("    comments:", json.dumps(run("select a.attname, d.description from pg_description d join pg_attribute a on a.attrelid=d.objoid and a.attnum=d.objsubid where d.objoid='saha.shifts'::regclass")[1])[:400])
print("    ledger:", json.dumps(run("select version, left(checksum,16) as c, note from saha.schema_migrations order by version")[1])[:900])
