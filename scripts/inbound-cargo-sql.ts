/* Puts the import boxes on board the two ships still at sea, in the database,
   from the same rule the seed uses. */
import { buildSeed } from '../server/yard.ts';
import { writeFileSync } from 'node:fs';
const q = (v: string) => "'" + String(v).replace(/'/g, "''") + "'";
const seed = buildSeed(Date.now());
const inbound = seed.vessels.filter((v) => v.status === 'expected');
const out: string[] = ['begin;', "set role saha_app;", "select set_config('saha.position','operations_manager', true);"];
for (const c of seed.containers) {
  if (!c.vesselId || !inbound.some((v) => v.id === c.vesselId)) continue;
  out.push(`update saha.containers set vessel_id=${q(c.vesselId)}, trade='import', status=${q(c.status)}, block=null, row_no=null, tier=null where id=${q(c.id)};`);
}
out.push('commit;');
writeFileSync('/tmp/inbound.sql', out.join('\n'));
console.log('boxes on board', out.length - 3);
