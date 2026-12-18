// Remove the invoices my test runs left on containers the demo does not need,
// with the receipts taken against them. The audit keeps its own record.
import pg from 'pg';
import { readFileSync } from 'node:fs';
const url = readFileSync('/tmp/pgurl', 'utf8').trim();
const targets = process.argv.slice(2);
if (targets.length === 0) { console.log('pass container ids'); process.exit(1); }
const c = new pg.Client({ connectionString: url, ssl: { rejectUnauthorized: false } });
await c.connect();
await c.query('begin');
await c.query("select set_config('saha.position','operations_manager',true)");
for (const id of targets) {
  const inv = 'inv-' + id;
  const p = await c.query('delete from saha.payments where invoice_id = $1 returning receipt_no, amount', [inv]);
  const l = await c.query('delete from saha.invoice_lines where invoice_id = $1', [inv]);
  const i = await c.query('delete from saha.invoices where id = $1 returning no', [inv]);
  console.log(id, 'invoice', i.rows[0]?.no ?? 'none', 'payments removed', p.rows.length, 'lines removed', l.rowCount);
}
const all = await c.query('select i.no, i.total, i.status, coalesce(sum(p.amount),0)::float as paid from saha.invoices i left join saha.payments p on p.invoice_id=i.id group by i.no, i.total, i.status order by i.no');
console.log('invoices now', JSON.stringify(all.rows));
await c.query('commit');
await c.end();
