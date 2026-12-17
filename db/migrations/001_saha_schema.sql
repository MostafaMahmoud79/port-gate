-- Saha container yard: the schema the app runs on.
-- One schema of its own inside the shared free Supabase project, so this app
-- cannot touch the other products' tables and they cannot touch ours.
create schema if not exists saha;
create table if not exists saha.schema_migrations (
  version text primary key,
  applied_at timestamptz not null default now(),
  note text
);

-- ---------- reference data ----------
create table if not exists saha.positions (
  key text primary key,
  name_ar text not null,
  name_en text not null,
  grp text not null check (grp in ('vessel', 'yard', 'office'))
);

create table if not exists saha.staff (
  id text primary key,
  name_ar text not null check (length(btrim(name_ar)) between 2 and 60),
  name_en text not null check (length(btrim(name_en)) between 2 and 60),
  position_key text not null references saha.positions(key) on delete restrict,
  shift text not null check (shift in ('morning', 'evening', 'night')),
  pay_basis text not null check (pay_basis in ('day', 'move', 'salary')),
  rate numeric(12,2) not null check (rate >= 0),
  phone text not null default '',
  active boolean not null default true
);

create table if not exists saha.customers (
  id text primary key,
  name_ar text not null,
  name_en text not null
);

create table if not exists saha.shipping_lines (
  id text primary key,
  name_ar text not null,
  name_en text not null
);

create table if not exists saha.tariff (
  yard_id text primary key,
  yard_name_ar text not null,
  yard_name_en text not null,
  currency text not null check (currency in ('USD', 'EGP')),
  free_days int not null check (free_days between 0 and 30),
  rate20 numeric(12,2) not null check (rate20 >= 0),
  rate40 numeric(12,2) not null check (rate40 >= 0),
  dg_multiplier numeric(6,2) not null check (dg_multiplier >= 1),
  oog_multiplier numeric(6,2) not null check (oog_multiplier >= 1),
  source_ar text not null default '',
  source_en text not null default '',
  updated_at timestamptz not null default now(),
  updated_by text not null
);

-- ---------- the yard ----------
create table if not exists saha.vessels (
  id text primary key,
  name text not null check (length(btrim(name)) between 2 and 60),
  voyage text not null,
  call_no text not null unique,
  agent_ar text not null,
  agent_en text not null,
  berth text not null default '',
  eta timestamptz not null,
  ata timestamptz,
  atd timestamptz,
  status text not null check (status in ('expected', 'alongside', 'working', 'completed')),
  updated_at timestamptz not null default now(),
  check (status <> 'completed' or atd is not null)
);

create table if not exists saha.containers (
  id text primary key,
  number text not null unique check (number ~ '^[A-Z]{4}[0-9]{7}$'),
  iso_type text not null,
  size int not null check (size in (20, 40)),
  line_id text not null references saha.shipping_lines(id) on delete restrict,
  customer_id text not null references saha.customers(id) on delete restrict,
  vessel_id text references saha.vessels(id) on delete set null,
  bl_no text not null default '',
  acid text,
  seal_no text not null default '',
  status text not null check (status in ('on_quay', 'in_yard', 'pending', 'delivered')),
  block text check (block is null or block ~ '^[A-Z]$'),
  row_no int check (row_no is null or row_no between 1 and 99),
  tier int check (tier is null or tier between 1 and 6),
  dg boolean not null default false,
  oog boolean not null default false,
  gross_kg int not null check (gross_kg between 1 and 60000),
  condition text not null check (condition in ('good', 'damaged')),
  damage_note text,
  discharged_at timestamptz not null,
  gate_out_at timestamptz,
  released_to text,
  invoice_no text,
  updated_at timestamptz not null default now(),
  check (gate_out_at is null or gate_out_at >= discharged_at),
  check (condition <> 'damaged' or damage_note is not null),
  check ((block is null and row_no is null and tier is null) or (block is not null and row_no is not null and tier is not null)),
  check (status <> 'delivered' or gate_out_at is not null)
);

create table if not exists saha.moves (
  id text primary key,
  container_id text not null references saha.containers(id) on delete cascade,
  kind text not null check (kind in ('discharge', 'gate_in', 'yard_move', 'gate_out')),
  at timestamptz not null,
  staff_id text not null references saha.staff(id) on delete restrict,
  doc_no text,
  note text,
  signature_name text
);

create table if not exists saha.vessel_services (
  id text primary key,
  vessel_id text not null references saha.vessels(id) on delete cascade,
  kind text not null check (kind in ('pilotage', 'towage', 'mooring', 'lashing', 'other')),
  provider_staff_id text references saha.staff(id) on delete set null,
  provider_ar text not null,
  provider_en text not null,
  qty numeric(10,2) not null check (qty > 0),
  unit_price numeric(12,2) not null check (unit_price >= 0),
  currency text not null check (currency in ('USD', 'EGP')),
  at timestamptz not null
);

create table if not exists saha.invoices (
  id text primary key,
  no text not null unique,
  kind text not null check (kind in ('container', 'vessel')),
  container_id text references saha.containers(id) on delete cascade,
  vessel_id text references saha.vessels(id) on delete cascade,
  customer_id text references saha.customers(id) on delete set null,
  currency text not null check (currency in ('USD', 'EGP')),
  total numeric(12,2) not null check (total >= 0),
  issued_at timestamptz not null default now(),
  issued_by text not null,
  check ((container_id is null) <> (vessel_id is null))
);

create table if not exists saha.invoice_lines (
  id text primary key,
  invoice_id text not null references saha.invoices(id) on delete cascade,
  label_ar text not null,
  label_en text not null,
  day date,
  qty numeric(10,2) not null check (qty > 0),
  rate numeric(12,2) not null check (rate >= 0),
  amount numeric(12,2) not null check (amount >= 0)
);

create table if not exists saha.warehouses (
  id text primary key,
  name_ar text not null,
  name_en text not null,
  zone_ar text not null default '',
  zone_en text not null default '',
  area_m2 int not null check (area_m2 > 0),
  capacity_m3 int not null check (capacity_m3 > 0),
  manager_staff_id text references saha.staff(id) on delete set null
);

create table if not exists saha.warehouse_items (
  id text primary key,
  warehouse_id text not null references saha.warehouses(id) on delete cascade,
  description_ar text not null,
  description_en text not null,
  qty numeric(12,2) not null check (qty > 0),
  volume_m3 numeric(12,2) not null check (volume_m3 > 0),
  customer_id text references saha.customers(id) on delete set null,
  in_at timestamptz not null default now()
);

create table if not exists saha.warehouse_moves (
  id text primary key,
  warehouse_id text not null references saha.warehouses(id) on delete cascade,
  kind text not null check (kind in ('in', 'out')),
  doc_no text not null check (length(btrim(doc_no)) >= 2),
  description_ar text not null,
  description_en text not null,
  qty numeric(12,2) not null check (qty > 0),
  volume_m3 numeric(12,2) not null check (volume_m3 > 0),
  staff_id text not null references saha.staff(id) on delete restrict,
  at timestamptz not null default now()
);

-- a warehouse can never be loaded past its capacity
create or replace function saha.check_warehouse_capacity() returns trigger
language plpgsql as $$
declare
  cap numeric;
  used numeric;
begin
  select capacity_m3 into cap from saha.warehouses where id = new.warehouse_id;
  select coalesce(sum(volume_m3), 0) into used from saha.warehouse_items where warehouse_id = new.warehouse_id;
  if used + new.volume_m3 > cap then
    raise exception 'warehouse % is full: % of % m3 used', new.warehouse_id, used, cap
      using errcode = 'check_violation';
  end if;
  return new;
end;
$$;

drop trigger if exists warehouse_capacity on saha.warehouse_items;
create trigger warehouse_capacity before insert or update on saha.warehouse_items
  for each row execute function saha.check_warehouse_capacity();

create table if not exists saha.audit (
  seq bigserial primary key,
  at timestamptz not null default now(),
  actor text not null,
  action text not null,
  subject text not null default '',
  detail jsonb,
  prev_hash text not null,
  hash text not null
);

-- ---------- permissions: section × position × read/write/approve ----------
create table if not exists saha.permissions (
  section text not null check (section in ('containers', 'vessels', 'gate', 'yard', 'warehouses', 'people', 'reports', 'tariff', 'audit')),
  position_key text not null references saha.positions(key) on delete cascade,
  can_read boolean not null default false,
  can_write boolean not null default false,
  can_approve boolean not null default false,
  primary key (section, position_key)
);

create or replace function saha.can(p_section text, p_level text) returns boolean
language sql stable as $$
  select coalesce((
    select case p_level
      when 'read' then can_read
      when 'write' then can_write
      else can_approve
    end
    from saha.permissions
    where section = p_section and position_key = current_setting('saha.position', true)
  ), false);
$$;

-- ---------- row level security ----------
-- The app sets saha.position for the signed-in person on every transaction, so
-- a position without a write right cannot write even if the API were bypassed.
do $$
declare
  t text;
begin
  foreach t in array array['containers', 'moves', 'vessels', 'vessel_services', 'invoices', 'invoice_lines', 'warehouses', 'warehouse_items', 'warehouse_moves', 'staff', 'tariff', 'audit']
  loop
    execute format('alter table saha.%I enable row level security', t);
    execute format('alter table saha.%I force row level security', t);
  end loop;
end;
$$;

drop policy if exists containers_read on saha.containers;
create policy containers_read on saha.containers for select using (saha.can('containers', 'read'));
drop policy if exists containers_write on saha.containers;
create policy containers_write on saha.containers for all
  using (saha.can('containers', 'write')) with check (saha.can('containers', 'write'));

drop policy if exists moves_read on saha.moves;
create policy moves_read on saha.moves for select using (saha.can('containers', 'read'));
drop policy if exists moves_write on saha.moves;
create policy moves_write on saha.moves for all
  using (saha.can('containers', 'write')) with check (saha.can('containers', 'write'));

drop policy if exists vessels_read on saha.vessels;
create policy vessels_read on saha.vessels for select using (saha.can('vessels', 'read'));
drop policy if exists vessels_write on saha.vessels;
create policy vessels_write on saha.vessels for all
  using (saha.can('vessels', 'write')) with check (saha.can('vessels', 'write'));

drop policy if exists services_read on saha.vessel_services;
create policy services_read on saha.vessel_services for select using (saha.can('vessels', 'read'));
drop policy if exists services_write on saha.vessel_services;
create policy services_write on saha.vessel_services for all
  using (saha.can('vessels', 'write')) with check (saha.can('vessels', 'write'));

drop policy if exists invoices_read on saha.invoices;
create policy invoices_read on saha.invoices for select using (saha.can('containers', 'read') or saha.can('reports', 'read'));
drop policy if exists invoices_write on saha.invoices;
create policy invoices_write on saha.invoices for all
  using (saha.can('gate', 'approve')) with check (saha.can('gate', 'approve'));

drop policy if exists invoice_lines_read on saha.invoice_lines;
create policy invoice_lines_read on saha.invoice_lines for select using (saha.can('containers', 'read') or saha.can('reports', 'read'));
drop policy if exists invoice_lines_write on saha.invoice_lines;
create policy invoice_lines_write on saha.invoice_lines for all
  using (saha.can('gate', 'approve')) with check (saha.can('gate', 'approve'));

drop policy if exists warehouses_read on saha.warehouses;
create policy warehouses_read on saha.warehouses for select using (saha.can('warehouses', 'read'));
drop policy if exists warehouses_write on saha.warehouses;
create policy warehouses_write on saha.warehouses for all
  using (saha.can('warehouses', 'write')) with check (saha.can('warehouses', 'write'));

drop policy if exists wh_items_read on saha.warehouse_items;
create policy wh_items_read on saha.warehouse_items for select using (saha.can('warehouses', 'read'));
drop policy if exists wh_items_write on saha.warehouse_items;
create policy wh_items_write on saha.warehouse_items for all
  using (saha.can('warehouses', 'write')) with check (saha.can('warehouses', 'write'));

drop policy if exists wh_moves_read on saha.warehouse_moves;
create policy wh_moves_read on saha.warehouse_moves for select using (saha.can('warehouses', 'read'));
drop policy if exists wh_moves_write on saha.warehouse_moves;
create policy wh_moves_write on saha.warehouse_moves for all
  using (saha.can('warehouses', 'write')) with check (saha.can('warehouses', 'write'));

drop policy if exists staff_read on saha.staff;
create policy staff_read on saha.staff for select using (saha.can('people', 'read') or saha.can('containers', 'read'));
drop policy if exists staff_write on saha.staff;
create policy staff_write on saha.staff for all
  using (saha.can('people', 'approve')) with check (saha.can('people', 'approve'));

drop policy if exists tariff_read on saha.tariff;
create policy tariff_read on saha.tariff for select using (saha.can('tariff', 'read'));
drop policy if exists tariff_write on saha.tariff;
create policy tariff_write on saha.tariff for all
  using (saha.can('tariff', 'approve')) with check (saha.can('tariff', 'approve'));

drop policy if exists audit_read on saha.audit;
create policy audit_read on saha.audit for select using (saha.can('audit', 'read'));
drop policy if exists audit_write on saha.audit;
create policy audit_write on saha.audit for insert with check (true);

-- ---------- the permission matrix ----------
insert into saha.positions (key, name_ar, name_en, grp) values
  ('shipping_agent', 'الوكيل الملاحي', 'Shipping Agent', 'vessel'),
  ('harbour_pilot', 'المرشد', 'Harbour Pilot', 'vessel'),
  ('tug_master', 'قبطان القاطرة', 'Tug Master', 'vessel'),
  ('mooring_gang', 'عمال الرباط', 'Mooring Gang', 'vessel'),
  ('berth_planner', 'مخطط الأرصفة', 'Berth Planner', 'vessel'),
  ('quay_crane', 'مشغل ونش الرصيف', 'Quay Crane Operator', 'vessel'),
  ('stevedore', 'مشرف التفريغ', 'Stevedore Supervisor', 'vessel'),
  ('lashing', 'عمال التربيط', 'Lashing Gang', 'vessel'),
  ('yard_planner', 'مخطط الساحة', 'Yard Planner', 'yard'),
  ('tally_clerk', 'التالي', 'Tally Clerk', 'yard'),
  ('reach_stacker', 'مشغل الرافعة', 'Reach Stacker Operator', 'yard'),
  ('terminal_tractor', 'سائق الشاسيه', 'Terminal Tractor Driver', 'yard'),
  ('gate_clerk', 'موظف البوابة', 'Gate Clerk', 'yard'),
  ('weighbridge', 'الوزّان', 'Weighbridge Operator', 'yard'),
  ('reefer_tech', 'فني المبردة', 'Reefer Technician', 'yard'),
  ('mr_tech', 'فني الصيانة والإصلاح', 'M&R Technician', 'yard'),
  ('security', 'الأمن', 'Security Officer', 'yard'),
  ('shift_supervisor', 'مشرف الوردية', 'Shift Supervisor', 'office'),
  ('operations_manager', 'مدير التشغيل', 'Operations Manager', 'office'),
  ('customs_broker', 'المخلص الجمركي', 'Customs Broker', 'office')
on conflict (key) do nothing;

insert into saha.permissions (section, position_key, can_read, can_write, can_approve)
select s.section, p.key,
       case
         when p.key = 'operations_manager' then true
         when p.key = 'shift_supervisor' then true
         when p.key = 'gate_clerk' then s.section in ('containers', 'gate', 'vessels', 'yard', 'warehouses')
         when p.key = 'tally_clerk' then s.section in ('containers', 'yard', 'vessels')
         when p.key in ('yard_planner', 'reach_stacker', 'terminal_tractor', 'quay_crane', 'stevedore') then s.section in ('containers', 'yard')
         when p.key in ('mr_tech', 'reefer_tech', 'weighbridge', 'security') then s.section in ('containers', 'yard')
         when p.key in ('shipping_agent', 'berth_planner') then s.section in ('vessels', 'reports')
         when p.key in ('harbour_pilot', 'tug_master', 'mooring_gang', 'lashing') then s.section = 'vessels'
         when p.key = 'customs_broker' then s.section in ('containers', 'reports')
         else false
       end as can_read,
       case
         when p.key = 'operations_manager' then true
         when p.key = 'shift_supervisor' then s.section in ('containers', 'gate', 'vessels', 'warehouses', 'yard')
         when p.key = 'gate_clerk' then s.section in ('containers', 'gate', 'warehouses')
         when p.key = 'tally_clerk' then s.section in ('containers', 'yard')
         when p.key in ('yard_planner', 'reach_stacker', 'terminal_tractor') then s.section in ('containers', 'yard')
         when p.key in ('quay_crane', 'stevedore') then s.section = 'containers'
         when p.key in ('mr_tech', 'reefer_tech') then s.section = 'containers'
         when p.key in ('shipping_agent', 'berth_planner') then s.section = 'vessels'
         when p.key = 'security' then s.section = 'gate'
         else false
       end as can_write,
       case
         when p.key = 'operations_manager' then true
         when p.key = 'shift_supervisor' then s.section in ('containers', 'gate', 'reports', 'warehouses')
         when p.key = 'berth_planner' then s.section = 'vessels'
         else false
       end as can_approve
from (values ('containers'), ('vessels'), ('gate'), ('yard'), ('warehouses'), ('people'), ('reports'), ('tariff'), ('audit')) as s(section)
cross join saha.positions p
on conflict (section, position_key) do update
  set can_read = excluded.can_read, can_write = excluded.can_write, can_approve = excluded.can_approve;

insert into saha.schema_migrations (version, note) values ('001_saha_schema', 'saha schema, constraints, RLS and the permission matrix')
on conflict (version) do nothing;
