-- Two adjustments the runtime layer needs: a photo is stored the moment it is
-- uploaded, before the container it belongs to is saved, so the link is set
-- when the container is written; and a warehouse movement carries the customer
-- it belongs to, as the record in the app does.
alter table saha.container_photos alter column container_id drop not null;
alter table saha.warehouse_moves add column if not exists customer_ar text not null default '';
alter table saha.warehouse_moves add column if not exists customer_en text not null default '';
insert into saha.schema_migrations (version, note)
values ('004_pg_columns', 'nullable photo owner, customer on warehouse moves')
on conflict (version) do nothing;
