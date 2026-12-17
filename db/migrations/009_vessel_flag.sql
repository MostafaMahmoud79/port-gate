-- Where a ship comes from, on the marker itself: the flag it flies (by code, so
-- the app can draw it) and the country of the port it sailed from.
alter table saha.vessels add column if not exists flag_code text not null default '';
alter table saha.vessels add column if not exists origin_country_ar text not null default '';
alter table saha.vessels add column if not exists origin_country_en text not null default '';
insert into saha.schema_migrations (version, note)
values ('009_vessel_flag', 'flag code and country of origin on the vessel')
on conflict (version) do nothing;
