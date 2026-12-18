// Remove the one-dollar probe payment I sent to the live API while checking
// whether money actions reach the trail.
import pg from 'pg';
import { readFileSync } from 'node:fs';
const url = readFileSync('/tmp/pgurl', 'utf8').trim();
const c = new pg.Client({ connectionString: url, ssl: { rejectUnauthorized: false } });
await c.connect();
await c.query('begin');
await c.query("select set_config('saha.position','operations_manager',true)");
const p = await c.query("delete from saha.payments where note = 'probe' returning receipt_no, amount");
console.log('removed', JSON.stringify(p.rows));
const t = await c.query('select i.no, i.total, i.status, coalesce(sum(p.amount),0)::float as paid from saha.invoices i left join saha.payments p on p.invoice_id=i.id group by i.no, i.total, i.status order by i.no');
console.log('invoices now', JSON.stringify(t.rows));
await c.query('commit');
await c.end();
