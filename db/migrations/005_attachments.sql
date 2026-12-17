-- Files: the bytes live in object storage, the record of the file lives here.
-- A document is attached to exactly one record, so the foreign keys stay real:
-- a file cannot point at a container that does not exist, and deleting the
-- record takes its files with it.
create table if not exists saha.attachments (
  id text primary key,
  subject_type text not null check (subject_type in ('container', 'vessel', 'warehouse', 'invoice', 'move')),
  subject_id text not null,
  container_id text references saha.containers(id) on delete cascade,
  vessel_id text references saha.vessels(id) on delete cascade,
  warehouse_id text references saha.warehouses(id) on delete cascade,
  invoice_id text references saha.invoices(id) on delete cascade,
  move_id text references saha.moves(id) on delete cascade,
  kind text not null check (kind in ('photo', 'bill_of_lading', 'delivery_order', 'customs_release', 'eir', 'invoice', 'damage_report', 'other')),
  filename text not null check (length(btrim(filename)) between 1 and 120),
  mime_type text not null,
  byte_size int not null check (byte_size > 0 and byte_size <= 6291456),
  storage_path text not null unique,
  uploaded_by text not null,
  uploaded_role text not null default '',
  note text,
  at timestamptz not null default now(),
  check (num_nonnulls(container_id, vessel_id, warehouse_id, invoice_id, move_id) = 1),
  check (
    (subject_type = 'container' and container_id is not null) or
    (subject_type = 'vessel' and vessel_id is not null) or
    (subject_type = 'warehouse' and warehouse_id is not null) or
    (subject_type = 'invoice' and invoice_id is not null) or
    (subject_type = 'move' and move_id is not null)
  )
);

create index if not exists attachments_subject_idx on saha.attachments (subject_type, subject_id);

alter table saha.attachments enable row level security;
alter table saha.attachments force row level security;
drop policy if exists attachments_read on saha.attachments;
create policy attachments_read on saha.attachments for select using (
  saha.can('containers', 'read') or saha.can('vessels', 'read') or saha.can('warehouses', 'read')
);
drop policy if exists attachments_write on saha.attachments;
create policy attachments_write on saha.attachments for all using (
  saha.can('containers', 'write') or saha.can('vessels', 'write') or saha.can('warehouses', 'write')
) with check (
  saha.can('containers', 'write') or saha.can('vessels', 'write') or saha.can('warehouses', 'write')
);

grant select, insert, update, delete on saha.attachments to saha_app;

-- Photo bytes moved out of the database and into object storage.
drop table if exists saha.container_photos;

insert into saha.schema_migrations (version, note)
values ('005_attachments', 'files recorded here, bytes in object storage')
on conflict (version) do nothing;
