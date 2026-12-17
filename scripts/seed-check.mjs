import * as yard from '/home/sandbox/pg/server/yard.ts';
const s = yard.snapshot();
for (const v of s.vessels) {
  if (v.status === 'expected') console.log(v.name, '|', v.originCountry.ar, '|', v.origin.ar, '|', v.speedKn, '|', v.eta);
}
