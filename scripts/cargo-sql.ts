/* Fills the goods, the value and the destination on every box already in the
   database, and the voyage geography on every ship, from the same seed. */
import { buildSeed } from '../server/yard.ts';
import { writeFileSync } from 'node:fs';
const q = (v: string) => "'" + String(v).replace(/'/g, "''") + "'";
const seed = buildSeed(Date.now());
const out: string[] = ['begin;', "set role saha_app;", "select set_config('saha.position','operations_manager', true);"];
for (const c of seed.containers) {
  out.push(`update saha.containers set commodity=${q(c.commodity ?? 'general')}, cargo_value=${c.cargoValue},
    dest_country_ar=${q(c.destCountry?.ar ?? '')}, dest_country_en=${q(c.destCountry?.en ?? '')},
    discharge_port_ar=${q(c.dischargePort?.ar ?? '')}, discharge_port_en=${q(c.dischargePort?.en ?? '')}
    where id=${q(c.id)};`);
}
for (const v of seed.vessels) {
  out.push(`update saha.vessels set dest_country_ar=${q(v.destCountry.ar)}, dest_country_en=${q(v.destCountry.en)},
    transit_countries=array[${v.transitCountries.map(q).join(',')}]::text[] where id=${q(v.id)};`);
}
out.push('commit;');
writeFileSync('/tmp/cargo.sql', out.join('\n'));
console.log('statements', out.length);
