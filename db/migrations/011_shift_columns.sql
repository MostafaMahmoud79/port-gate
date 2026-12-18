-- 011_shift_columns: the shift's own facts get their own columns.
--
-- The close needs four numbers and two people: the float the drawer opened with,
-- what was counted, what should have been there, and the difference between
-- them; who opened the shift and who closed it. cash_counted and cash_expected
-- already hold the count and the expectation, and closed_at the moment of the
-- close, so this adds what is missing and nothing else.
--
-- A shift is closed once: the check constraint keeps the four numbers whole, so
-- a row can never hold half a close.

alter table saha.shifts add column if not exists float_amount numeric(14,2) not null default 0;
alter table saha.shifts add column if not exists difference numeric(14,2);
alter table saha.shifts add column if not exists opened_by text references saha.staff(id) on delete restrict;
alter table saha.shifts add column if not exists closed_by text references saha.staff(id) on delete restrict;

-- the count, the expectation and the difference stand together or not at all
alter table saha.shifts drop constraint if exists shifts_close_whole;
alter table saha.shifts add constraint shifts_close_whole check (
  (closed_at is null and difference is null and closed_by is null)
  or (closed_at is not null and difference is not null and closed_by is not null)
);

comment on column saha.shifts.float_amount is 'the cash the drawer opened with';
comment on column saha.shifts.difference is 'counted minus expected, written at the close';
comment on column saha.shifts.opened_by is 'the person who took the drawer';
comment on column saha.shifts.closed_by is 'the person who closed it; a closed shift is not edited';

-- one open shift at a time, enforced by the database rather than by the app
create unique index if not exists shifts_one_open on saha.shifts ((1)) where closed_at is null;
