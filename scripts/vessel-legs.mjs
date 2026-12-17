// Puts the two inbound ships on their real ocean legs: Shanghai and Hamburg to
// Alexandria. Rows are behind row-level security, so the position is set on the
// transaction exactly as the app does it.
import pg from 'pg';
import { readFileSync } from 'node:fs';
const url = readFileSync('/tmp/pgurl', 'utf8').trim();
const c = new pg.Client({ connectionString: url, ssl: { rejectUnauthorized: false } });
await c.connect();
await c.query('begin');
await c.query("select set_config('saha.position', 'operations_manager', true)");

const before = await c.query("select name, eta, speed_kn, distance_nm, origin_ar, origin_country_ar, heading_deg from saha.vessels where status = 'expected' order by name");
console.log('before', JSON.stringify(before.rows));

// Shanghai to Alexandria is about 9,000 miles at 15 knots; Hamburg to
// Alexandria about 3,700 at 14. The ETA is set from that, so the miles left and
// the hours left agree.
const legs = [
  { name: 'MSC NURIA', nm: 9000, kn: 15, originAr: 'شنغهاي', originEn: 'Shanghai', lastAr: 'سنغافورة', lastEn: 'Singapore', countryAr: 'الصين', countryEn: 'China', heading: 335, transit: ['سنغافورة', 'السعودية'] },
  { name: 'HAPAG BERLIN', nm: 3700, kn: 14, originAr: 'هامبورج', originEn: 'Hamburg', lastAr: 'هامبورج', lastEn: 'Hamburg', countryAr: 'ألمانيا', countryEn: 'Germany', heading: 318, transit: ['إسبانيا', 'مالطا'] }
];
for (const leg of legs) {
  const hours = leg.nm / leg.kn;
  await c.query(
    `update saha.vessels set
       eta = now() + ($2 || ' hours')::interval,
       speed_kn = $3, distance_nm = $4,
       origin_ar = $5, origin_en = $6, last_port_ar = $5, last_port_en = $6,
       origin_country_ar = $7, origin_country_en = $8,
       heading_deg = $9, transit_countries = $10, updated_at = now()
     where name = $1`,
    [leg.name, String(hours), leg.kn, leg.nm, leg.originAr, leg.originEn, leg.countryAr, leg.countryEn, leg.heading, leg.transit]
  );
  console.log('set', leg.name, 'hours', Math.round(hours));
}
await c.query('commit');
const after = await c.query("select name, eta, speed_kn, distance_nm, origin_ar, origin_country_ar, transit_countries from saha.vessels where status = 'expected' order by name");
console.log('after', JSON.stringify(after.rows));
await c.end();
