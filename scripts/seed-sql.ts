/* Turns the app's own demo seed into SQL for the saha schema, so the database
   holds the same yard the screens were built around. */
import { buildSeed } from '../server/yard.ts';
import { writeFileSync } from 'node:fs';

const q = (v: string) => "'" + String(v).replace(/'/g, "''") + "'";
const n = (v: number) => Number(v).toFixed(2);
const t = (v: string | null) => (v ? q(v) : 'null');

const seed = buildSeed(Date.UTC(2026, 11, 17, 18));
const out: string[] = ['begin;', "set local role saha_app;", "select set_config('saha.position','operations_manager', true);"];

// reference rows, deduplicated by name
const lineId = new Map<string, string>();
const custId = new Map<string, string>();
for (const c of seed.containers) {
  if (!lineId.has(c.line.en)) lineId.set(c.line.en, 'L' + (lineId.size + 1));
  if (!custId.has(c.customer.en)) custId.set(c.customer.en, 'C' + (custId.size + 1));
}
for (const [name, id] of lineId) out.push(`insert into saha.shipping_lines (id,name_ar,name_en) values (${q(id)},${q(name)},${q(name)}) on conflict (id) do nothing;`);
for (const [name, id] of custId) out.push(`insert into saha.customers (id,name_ar,name_en) values (${q(id)},${q(name)},${q(name)}) on conflict (id) do nothing;`);

for (const s of seed.staff) {
  out.push(`insert into saha.staff (id,name_ar,name_en,position_key,shift,pay_basis,rate,phone,active) values (${q(s.id)},${q(s.name.ar)},${q(s.name.en)},${q(s.position)},${q(s.shift)},${q(s.payBasis)},${n(s.rate)},${q(s.phone)},${s.active}) on conflict (id) do nothing;`);
}
for (const v of seed.vessels) {
  out.push(`insert into saha.vessels (id,name,voyage,call_no,agent_ar,agent_en,berth,eta,ata,atd,status) values (${q(v.id)},${q(v.name)},${q(v.voyage)},${q(v.callNo)},${q(v.agent.ar)},${q(v.agent.en)},${q(v.berth)},${q(v.eta)},${t(v.ata)},${t(v.atd)},${q(v.status)}) on conflict (id) do nothing;`);
}
const tr = seed.tariff;
out.push(`insert into saha.tariff (yard_id,yard_name_ar,yard_name_en,currency,free_days,rate20,rate40,dg_multiplier,oog_multiplier,source_ar,source_en,updated_by) values (${q(tr.yardId)},${q(tr.yardName.ar)},${q(tr.yardName.en)},${q(tr.currency)},${tr.freeDays},${n(tr.rate20)},${n(tr.rate40)},${n(tr.dgMultiplier)},${n(tr.oogMultiplier)},${q(tr.source.ar)},${q(tr.source.en)},${q(tr.updatedBy)}) on conflict (yard_id) do nothing;`);

for (const c of seed.containers) {
  const line = lineId.get(c.line.en) ?? 'L1';
  const cust = custId.get(c.customer.en) ?? 'C1';
  out.push(`insert into saha.containers (id,number,iso_type,size,line_id,customer_id,vessel_id,bl_no,acid,seal_no,status,block,row_no,tier,dg,oog,gross_kg,condition,damage_note,discharged_at,gate_out_at,released_to,invoice_no) values (${q(c.id)},${q(c.number)},${q(c.isoType)},${c.size},${q(line)},${q(cust)},${t(c.vesselId)},${q(c.blNo)},${t(c.acid)},${q(c.sealNo)},${q(c.status)},${c.position ? q(c.position.block) : 'null'},${c.position ? c.position.row : 'null'},${c.position ? c.position.tier : 'null'},${c.dg},${c.oog},${c.grossKg},${q(c.condition)},${t(c.damageNote)},${q(c.dischargedAt)},${t(c.gateOutAt)},${t(c.releasedTo)},${t(c.invoiceNo)}) on conflict (id) do nothing;`);
}
for (const m of seed.moves) {
  out.push(`insert into saha.moves (id,container_id,kind,at,staff_id,doc_no,note,signature_name) values (${q(m.id)},${q(m.containerId)},${q(m.kind)},${q(m.at)},${q(m.staffId)},${t(m.docNo)},${t(m.note)},${t(m.signatureName)}) on conflict (id) do nothing;`);
}
for (const s of seed.services) {
  out.push(`insert into saha.vessel_services (id,vessel_id,kind,provider_staff_id,provider_ar,provider_en,qty,unit_price,currency,at) values (${q(s.id)},${q(s.vesselId)},${q(s.kind)},${t(s.staffId)},${q(s.provider.ar)},${q(s.provider.en)},${n(s.qty)},${n(s.unitPrice)},${q(s.currency)},${q(s.at)}) on conflict (id) do nothing;`);
}
for (const w of seed.warehouses) {
  out.push(`insert into saha.warehouses (id,name_ar,name_en,zone_ar,zone_en,area_m2,capacity_m3,manager_staff_id) values (${q(w.id)},${q(w.name.ar)},${q(w.name.en)},${q(w.zone.ar)},${q(w.zone.en)},${w.areaM2},${w.capacityM3},${t(w.managerStaffId)}) on conflict (id) do nothing;`);
  for (const item of w.items) {
    const cust = custId.get(item.customer.en) ?? null;
    out.push(`insert into saha.warehouse_items (id,warehouse_id,description_ar,description_en,qty,volume_m3,customer_id,in_at) values (${q(item.id)},${q(w.id)},${q(item.description.ar)},${q(item.description.en)},${n(item.qty)},${n(item.volumeM3)},${t(cust)},${q(item.inAt)}) on conflict (id) do nothing;`);
  }
}
for (const m of seed.warehouseMoves) {
  out.push(`insert into saha.warehouse_moves (id,warehouse_id,kind,doc_no,description_ar,description_en,qty,volume_m3,staff_id,at) values (${q(m.id)},${q(m.warehouseId)},${q(m.kind)},${q(m.docNo)},${q(m.description.ar)},${q(m.description.en)},${n(m.qty)},${n(m.volumeM3)},${q(m.staffId)},${q(m.at)}) on conflict (id) do nothing;`);
}
out.push('commit;');
writeFileSync('/tmp/seed.sql', out.join('\n'));
console.log('statements', out.length, 'containers', seed.containers.length, 'moves', seed.moves.length, 'staff', seed.staff.length, 'warehouses', seed.warehouses.length);
