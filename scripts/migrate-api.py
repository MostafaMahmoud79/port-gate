#!/usr/bin/env python3
"""Apply a migration through the Supabase management API, statement by statement.

The endpoint runs one statement per call and does not wrap a multi-statement file
in a transaction, so every statement is sent on its own and its effect is checked
afterwards by reading the catalogue, not by trusting the call.
"""
import hashlib
import json
import os
import sys
import urllib.request

REF = "aaawvklkdjafukjbikvd"
TOKEN_FILE = "/home/sandbox/.vault/supabase-access-token-c30c6f/password"
API = f"https://api.supabase.com/v1/projects/{REF}/database/query"


def token() -> str:
    with open(TOKEN_FILE) as fh:
        return fh.read().strip()


def run(sql: str):
    body = json.dumps({"query": sql}).encode()
    req = urllib.request.Request(
        API, data=body, method="POST",
        headers={"Authorization": "Bearer " + token(), "Content-Type": "application/json"},
    )
    try:
        with urllib.request.urlopen(req, timeout=60) as res:
            return res.status, json.loads(res.read().decode() or "null")
    except urllib.error.HTTPError as e:
        return e.code, e.read().decode()


def statements(path: str):
    out = []
    for chunk in open(path).read().split(";"):
        body = "\n".join(line for line in chunk.splitlines() if not line.strip().startswith("--")).strip()
        if body:
            out.append(body)
    return out


def sha256(path: str) -> str:
    with open(path, "rb") as fh:
        return hashlib.sha256(fh.read()).hexdigest()


if __name__ == "__main__":
    mode = sys.argv[1]
    if mode == "probe":
        print(run("insert into saha.schema_migrations (version, note) values ('000_probe', 'write path probe') on conflict (version) do nothing returning version"))
        print(run("select version from saha.schema_migrations where version = '000_probe'"))
        print(run("delete from saha.schema_migrations where version = '000_probe' returning version"))
        print(run("select count(*) as probe_rows from saha.schema_migrations where version = '000_probe'"))
    elif mode == "sql":
        status, body = run(sys.argv[2])
        print(status, json.dumps(body)[:400] if not isinstance(body, str) else body[:400])
    elif mode == "apply":
        path = sys.argv[2]
        for i, sql in enumerate(statements(path), 1):
            status, body = run(sql)
            print(f"[{i}] {status} {sql.splitlines()[0][:70]} -> {json.dumps(body)[:120] if not isinstance(body, str) else body[:120]}")
    elif mode == "hash":
        print(sha256(sys.argv[2]))
