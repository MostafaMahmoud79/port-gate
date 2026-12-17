-- The audit chain's next number and the hash it chains to, read by a function
-- that runs as the schema owner. The app cannot read the whole trail from every
-- position, but every position may append, and an append needs the head.
create or replace function saha.audit_head()
returns table (next_seq bigint, prev_hash text)
language sql
security definer
set search_path = saha
as $$
  select coalesce(max(seq), 0) + 1,
         coalesce((select hash from saha.audit order by seq desc limit 1), 'GENESIS')
  from saha.audit
$$;

revoke all on function saha.audit_head() from public;
grant execute on function saha.audit_head() to saha_app;

insert into saha.schema_migrations (version, note)
values ('006_audit_head', 'the chain head is read by a function, so every position may append')
on conflict (version) do nothing;
