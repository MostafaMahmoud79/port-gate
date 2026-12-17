-- The money side and the repair side, as rows with the links between them:
-- an invoice belongs to a customer or a line and carries lines; a payment
-- belongs to an invoice and to the person who took it; an expense belongs to the
-- shift that spent it; a repair belongs to a container and to the money it
-- carries at each step.
alter table saha.invoices add column if not exists status text not null default 'issued'
  check (status in ('draft', 'issued', 'part_paid', 'paid', 'void'));
alter table saha.invoices add column if not exists due_at timestamptz;
alter table saha.invoices add column if not exists line_id text references saha.shipping_lines(id) on delete set null;
alter table saha.invoices add column if not exists note text;

create table if not exists saha.payments (
  id text primary key,
  receipt_no text not null unique,
  invoice_id text not null references saha.invoices(id) on delete restrict,
  amount numeric(12,2) not null check (amount > 0),
  currency text not null check (currency in ('USD', 'EGP')),
  method text not null check (method in ('cash', 'bank', 'cheque')),
  reference text,
  received_by text not null references saha.staff(id) on delete restrict,
  at timestamptz not null default now(),
  note text
);

create table if not exists saha.shifts (
  id text primary key,
  name text not null,
  starts_at timestamptz not null,
  ends_at timestamptz,
  supervisor_staff_id text references saha.staff(id) on delete set null,
  closed_at timestamptz,
  cash_counted numeric(12,2) not null default 0,
  cash_expected numeric(12,2) not null default 0,
  note text
);

create table if not exists saha.expenses (
  id text primary key,
  category text not null check (category in ('labour', 'fuel', 'maintenance', 'utilities', 'equipment_hire', 'other')),
  description text not null,
  amount numeric(12,2) not null check (amount > 0),
  currency text not null check (currency in ('USD', 'EGP')),
  paid_by text not null references saha.staff(id) on delete restrict,
  shift_id text references saha.shifts(id) on delete set null,
  at timestamptz not null default now()
);

create table if not exists saha.repairs (
  id text primary key,
  container_id text not null references saha.containers(id) on delete cascade,
  damage_code text not null,
  surveyed_by text references saha.staff(id) on delete set null,
  surveyed_at timestamptz not null default now(),
  estimate numeric(12,2) not null default 0 check (estimate >= 0),
  approved_by text,
  approved_at timestamptz,
  workshop text,
  repair_cost numeric(12,2) not null default 0 check (repair_cost >= 0),
  charge_amount numeric(12,2) not null default 0 check (charge_amount >= 0),
  currency text not null check (currency in ('USD', 'EGP')),
  status text not null default 'surveyed'
    check (status in ('surveyed', 'approved', 'repaired', 'invoiced', 'rejected')),
  invoice_id text references saha.invoices(id) on delete set null,
  note text,
  check (status <> 'approved' or approved_at is not null),
  check (charge_amount >= repair_cost or status = 'surveyed')
);

create index if not exists payments_invoice_idx on saha.payments (invoice_id);
create index if not exists repairs_container_idx on saha.repairs (container_id);
create index if not exists expenses_shift_idx on saha.expenses (shift_id);

do $$
declare t text;
begin
  foreach t in array array['payments', 'shifts', 'expenses', 'repairs'] loop
    execute format('alter table saha.%I enable row level security', t);
    execute format('alter table saha.%I force row level security', t);
    execute format('drop policy if exists %I_read on saha.%I', t, t);
    execute format('drop policy if exists %I_write on saha.%I', t, t);
    execute format($f$create policy %I_read on saha.%I for select using (saha.can('reports', 'read') or saha.can('containers', 'read'))$f$, t, t);
    execute format($f$create policy %I_write on saha.%I for all using (saha.can('reports', 'write') or saha.can('containers', 'write')) with check (saha.can('reports', 'write') or saha.can('containers', 'write'))$f$, t, t);
    execute format('grant select, insert, update, delete on saha.%I to saha_app', t);
  end loop;
end $$;

insert into saha.schema_migrations (version, note)
values ('007_money_and_repairs', 'invoices, payments, shifts, expenses, repairs')
on conflict (version) do nothing;
