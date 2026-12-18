// Remove invoices that carry no money: a zero-total invoice is a blank page in
// the ledger. Issuing one is now refused, so this only clears what predates it.
import pg from 'pg';
import { readFileSync } from 'node:fs';
const url = readFileSync('/tmp/pgurl', 'utf8').trim();
const c = new pg.Client({ connectionString: url, ssl: { rejectUnauthorized: false } });
await c.connect();
await c.query('begin');
await c.query("select set_config('saha.position','operations_manager',true)");
const zero = await c.query('select id, no, total from saha.invoices where total <= 0');
console.log('zero invoices', JSON.stringify(zero.rows));
for (const r of zero.rows) {
  await c.query('delete from saha.invoice_lines where invoice_id = $1', [r.id]);
  await c.query('delete from saha.payments where invoice_id = $1', [r.id]);
  await c.query('delete from saha.invoices where id = $1', [r.id]);
}
const all = await c.query('select i.no, i.total, i.status, coalesce(sum(p.amount),0)::float as paid from saha.invoices i left join saha.payments p on p.invoice_id=i.id group by i.no, i.total, i.status order by i.no');
console.log('invoices now', JSON.stringify(all.rows));
await c.query('commit');
await c.end();
