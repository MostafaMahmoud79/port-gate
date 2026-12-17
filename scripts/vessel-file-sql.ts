/* Fills the vessel file and the trade of every box on the six ships already in
   the database, from the same seed the app builds. */
import { buildSeed } from '../server/yard.ts';
import { writeFileSync } from 'node:fs';
const q = (v: string) => "'" + String(v).replace(/'/g, "''") + "'";
const seed = buildSeed(Date.now());
const out: string[] = ['begin;', "set local role saha_app;", "select set_config('saha.position','operations_manager', true);"];
for (const v of seed.vessels) {
  // a ship the seed knows and the database does not is inserted, not skipped
  out.push(`insert into saha.vessels (id, name, voyage, call_no, agent_ar, agent_en, berth, eta, ata, atd, status, updated_at)
    select ${q(v.id)}, ${q(v.name)}, ${q(v.voyage)}, ${q(v.callNo)}, ${q(v.agent.ar)}, ${q(v.agent.en)},
      ${q(v.berth)}, ${q(v.eta)}::timestamptz, ${v.ata ? q(v.ata) + '::timestamptz' : 'null'}, ${v.atd ? q(v.atd) + '::timestamptz' : 'null'},
      ${q(v.status)}, now()
    where not exists (select 1 from saha.vessels where id = ${q(v.id)});`);
  out.push(`update saha.vessels set imo=${q(v.imo)}, mmsi=${q(v.mmsi)}, call_sign=${q(v.callSign)},
    flag_ar=${q(v.flag.ar)}, flag_en=${q(v.flag.en)}, flag_code=${q(v.flagCode)},
    origin_country_ar=${q(v.originCountry.ar)}, origin_country_en=${q(v.originCountry.en)},
    type_ar=${q(v.type.ar)}, type_en=${q(v.type.en)},
    gt=${v.gt}, dwt=${v.dwt}, owner_ar=${q(v.owner.ar)}, owner_en=${q(v.owner.en)},
    operator_ar=${q(v.operator.ar)}, operator_en=${q(v.operator.en)},
    origin_ar=${q(v.origin.ar)}, origin_en=${q(v.origin.en)},
    last_port_ar=${q(v.lastPort.ar)}, last_port_en=${q(v.lastPort.en)},
    next_port_ar=${q(v.nextPort.ar)}, next_port_en=${q(v.nextPort.en)},
    draft_m=${v.draftM}, heading_deg=${v.headingDeg}, speed_kn=${v.speedKn}, simulated=true
    where id=${q(v.id)};`);
}
// a box's trade, spread the way the seed spreads it
out.push(`update saha.containers set trade = case
  when (abs(hashtext(number)) % 100) < 24 then 'export'
  when (abs(hashtext(number)) % 100) < 30 then 'transshipment'
  else 'import' end;`);
out.push(`update saha.vessels set distance_nm = greatest(0, round((extract(epoch from (eta - now())) / 3600.0) * speed_kn, 1))
  where status = 'expected';`);
out.push('commit;');
writeFileSync('/tmp/vessel-file.sql', out.join('\n'));
console.log('statements', out.length);
