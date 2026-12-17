-- The vessel's whole file, and the trade a box belongs to. A vessel that is
-- still at sea carries where it is and where it came from; the app labels it as
-- simulated because no AIS feed covers Alexandria on a free plan.
alter table saha.vessels add column if not exists imo text;
alter table saha.vessels add column if not exists mmsi text;
alter table saha.vessels add column if not exists call_sign text;
alter table saha.vessels add column if not exists flag_ar text not null default '';
alter table saha.vessels add column if not exists flag_en text not null default '';
alter table saha.vessels add column if not exists type_ar text not null default '';
alter table saha.vessels add column if not exists type_en text not null default '';
alter table saha.vessels add column if not exists gt int;
alter table saha.vessels add column if not exists dwt int;
alter table saha.vessels add column if not exists owner_ar text not null default '';
alter table saha.vessels add column if not exists owner_en text not null default '';
alter table saha.vessels add column if not exists operator_ar text not null default '';
alter table saha.vessels add column if not exists operator_en text not null default '';
alter table saha.vessels add column if not exists origin_ar text not null default '';
alter table saha.vessels add column if not exists origin_en text not null default '';
alter table saha.vessels add column if not exists last_port_ar text not null default '';
alter table saha.vessels add column if not exists last_port_en text not null default '';
alter table saha.vessels add column if not exists next_port_ar text not null default '';
alter table saha.vessels add column if not exists next_port_en text not null default '';
alter table saha.vessels add column if not exists draft_m numeric(5,2);
alter table saha.vessels add column if not exists heading_deg int check (heading_deg is null or heading_deg between 0 and 359);
alter table saha.vessels add column if not exists distance_nm numeric(8,1) not null default 0;
alter table saha.vessels add column if not exists speed_kn numeric(5,1) not null default 0;
alter table saha.vessels add column if not exists simulated boolean not null default true;

alter table saha.containers add column if not exists trade text not null default 'import'
  check (trade in ('import', 'export', 'transshipment'));

insert into saha.schema_migrations (version, note)
values ('008_vessel_file', 'the vessel file and the trade a box belongs to')
on conflict (version) do nothing;
