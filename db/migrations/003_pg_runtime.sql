-- What the running app needs on top of the first migration: the photo bytes,
-- the two columns the records carry that the first pass did not need, the name
-- keys the upserts resolve against, and a counter for new record ids.
alter table saha.vessel_services add column if not exists note text;
alter table saha.warehouse_items add column if not exists unit_ar text not null default '';
alter table saha.warehouse_items add column if not exists unit_en text not null default '';

create table if not exists saha.container_photos (
  id text primary key,
  container_id text not null references saha.containers(id) on delete cascade,
  filename text not null default '',
  mime_type text not null,
  byte_size int not null default 0 check (byte_size >= 0),
  at timestamptz not null default now(),
  by_user text not null default '',
  data text not null
);
alter table saha.container_photos enable row level security;
alter table saha.container_photos force row level security;
drop policy if exists photos_read on saha.container_photos;
create policy photos_read on saha.container_photos for select using (saha.can('containers', 'read'));
drop policy if exists photos_write on saha.container_photos;
create policy photos_write on saha.container_photos for all
  using (saha.can('containers', 'write')) with check (saha.can('containers', 'write'));

create table if not exists saha.counters (
  name text primary key,
  value bigint not null default 0
);
insert into saha.counters (name, value) values ('id', 1000) on conflict (name) do nothing;

-- The seed grew one reference row per name it met, and a name met twice made
-- two rows. Fold them onto one id per English name before the name becomes the
-- key an upsert resolves against.
with d as (
  select id, first_value(id) over (partition by name_en order by id) as keep
  from saha.shipping_lines
)
update saha.containers c set line_id = d.keep from d where c.line_id = d.id and d.id <> d.keep;
delete from saha.shipping_lines l using (
  select id, first_value(id) over (partition by name_en order by id) as keep from saha.shipping_lines
) d where l.id = d.id and d.id <> d.keep;

with d as (
  select id, first_value(id) over (partition by name_en order by id) as keep
  from saha.customers
)
update saha.containers c set customer_id = d.keep from d where c.customer_id = d.id and d.id <> d.keep;
delete from saha.customers l using (
  select id, first_value(id) over (partition by name_en order by id) as keep from saha.customers
) d where l.id = d.id and d.id <> d.keep;

create unique index if not exists shipping_lines_name_en_key on saha.shipping_lines (name_en);
create unique index if not exists customers_name_en_key on saha.customers (name_en);
create index if not exists containers_status_idx on saha.containers (status);
create index if not exists moves_at_idx on saha.moves (at desc);
create index if not exists photos_container_idx on saha.container_photos (container_id);

grant select, insert, update, delete on saha.container_photos to saha_app;
grant select, insert, update on saha.counters to saha_app;
grant usage, select on all sequences in schema saha to saha_app;

insert into saha.schema_migrations (version, note)
values ('003_pg_runtime', 'photos, unit and note columns, upsert keys, id counter')
on conflict (version) do nothing;
