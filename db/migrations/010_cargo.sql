-- What a ship is carrying, and where the voyage goes. A box knows its goods,
-- what they are worth and where it is being discharged; a ship knows the
-- country it is discharging into and the countries it passes on the way.
alter table saha.containers add column if not exists commodity text not null default 'general';
alter table saha.containers add column if not exists cargo_value numeric(12,2) not null default 0;
alter table saha.containers add column if not exists dest_country_ar text not null default '';
alter table saha.containers add column if not exists dest_country_en text not null default '';
alter table saha.containers add column if not exists discharge_port_ar text not null default '';
alter table saha.containers add column if not exists discharge_port_en text not null default '';
alter table saha.vessels add column if not exists dest_country_ar text not null default '';
alter table saha.vessels add column if not exists dest_country_en text not null default '';
alter table saha.vessels add column if not exists transit_countries text[] not null default '{}';
insert into saha.schema_migrations (version, note)
values ('010_cargo', 'goods, value and voyage geography')
on conflict (version) do nothing;
