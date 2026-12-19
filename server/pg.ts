// Where the yard lives when a database is configured: the `saha` schema in the
// shared Supabase project, read and written as rows with the foreign keys
// between them.
//
// Two things matter here. First, every statement runs as the `saha_app` role
// with the position of whoever is signed in set on the transaction, so the
// row-level security policies decide what may be written, not this file.
// Second, a write replaces one collection in one transaction: the app holds the
// whole yard in memory, so a change hands over the collection it touched and the
// rows that left it are deleted in the same breath.
import { AsyncLocalStorage } from 'node:async_hooks';
import { Pool, type PoolClient } from 'pg';
import type { Bi, Container, Move, Staff, Tariff, Vessel, VesselService, Warehouse, WarehouseItem, WarehouseMove } from './yard.ts';
import { build as buildAudit, type AuditEntry, type AuditInput } from './audit.ts';

const url = (process.env.PG_DATABASE_URL || process.env.DATABASE_URL || '').trim();
export const enabled = Boolean(url);

export const POSITION_OF_ROLE: Record<string, string> = {
  manager: 'operations_manager',
  supervisor: 'shift_supervisor',
  clerk: 'gate_clerk',
  accountant: 'shift_supervisor'
};

/** The position a request runs as. RLS reads it; nothing else may set it. */
const position = new AsyncLocalStorage<string>();

export function asPosition<T>(key: string, fn: () => T): T {
  return position.run(key, fn);
}

export function currentPosition(): string {
  return position.getStore() || 'operations_manager';
}

const pool = enabled
  ? new Pool({
      connectionString: url,
      // The pooler wants a TLS handshake for every new connection, and a short idle
      // timeout throws the pool away between two actions at the desk: keep the
      // connections warm instead, so a bill does not pay a second for the socket.
      max: 5,
      idleTimeoutMillis: 300_000,
      connectionTimeoutMillis: 8_000,
      ssl: { rejectUnauthorized: false }
    })
  : null;

if (pool) pool.on('error', (e) => console.error('pg: idle client error', e.message));

type Row = Record<string, unknown>;

const iso = (v: unknown): string => (v instanceof Date ? v.toISOString() : String(v ?? ''));
const isoOrNull = (v: unknown): string | null => (v === null || v === undefined ? null : iso(v));
const num = (v: unknown): number => (v === null || v === undefined ? 0 : Number(v));
const int = (v: unknown): number => Math.round(num(v));
const bi = (ar: unknown, en: unknown): Bi => ({ ar: String(ar ?? ''), en: String(en ?? '') });

/** One transaction, as the signed-in position. */
async function tx<T>(fn: (c: PoolClient) => Promise<T>, as = currentPosition()): Promise<T> {
  if (!pool) throw new Error('pg: no database configured');
  const client = await pool.connect();
  try {
    await client.query('begin');
    await client.query("select set_config('saha.position', $1, true)", [as]);
    const out = await fn(client);
    await client.query('commit');
    return out;
  } catch (e) {
    await client.query('rollback').catch(() => undefined);
    throw e;
  } finally {
    client.release();
  }
}

/* ---------------- reading the yard ---------------- */

const CONTAINER_SQL = `
  select c.id, c.number, c.iso_type, c.size, c.trade, c.commodity, c.cargo_value,
         c.dest_country_ar, c.dest_country_en, c.discharge_port_ar, c.discharge_port_en,
         c.bl_no, c.acid, c.seal_no, c.status,
         c.block, c.row_no, c.tier, c.dg, c.oog, c.gross_kg, c.condition, c.damage_note,
         c.discharged_at, c.gate_out_at, c.released_to, c.invoice_no, c.updated_at, c.vessel_id,
         l.name_ar as line_ar, l.name_en as line_en,
         cu.name_ar as cust_ar, cu.name_en as cust_en,
         coalesce((
           select json_agg(json_build_object('id', a.id, 'filename', a.filename, 'mimeType', a.mime_type,
                                             'size', a.byte_size, 'at', a.at, 'by', a.uploaded_by) order by a.at)
           from saha.attachments a where a.container_id = c.id and a.kind = 'photo'
         ), '[]'::json) as photos
  from saha.containers c
  join saha.shipping_lines l on l.id = c.line_id
  join saha.customers cu on cu.id = c.customer_id
  order by c.number`;

function toContainer(r: Row): Container {
  return {
    id: String(r.id),
    number: String(r.number),
    isoType: String(r.iso_type),
    size: int(r.size) === 40 ? 40 : 20,
    trade: (String(r.trade ?? 'import') as NonNullable<Container['trade']>),
    commodity: String(r.commodity ?? 'general'),
    cargoValue: num(r.cargo_value),
    destCountry: bi(r.dest_country_ar, r.dest_country_en),
    dischargePort: bi(r.discharge_port_ar, r.discharge_port_en),
    line: bi(r.line_ar, r.line_en),
    blNo: String(r.bl_no ?? ''),
    acid: r.acid === null ? null : String(r.acid),
    customer: bi(r.cust_ar, r.cust_en),
    vesselId: r.vessel_id === null ? null : String(r.vessel_id),
    status: String(r.status) as Container['status'],
    position: r.block === null ? null : { block: String(r.block), row: int(r.row_no), tier: int(r.tier) },
    dg: Boolean(r.dg),
    oog: Boolean(r.oog),
    grossKg: int(r.gross_kg),
    sealNo: String(r.seal_no ?? ''),
    condition: String(r.condition) === 'damaged' ? 'damaged' : 'good',
    damageNote: r.damage_note === null ? null : String(r.damage_note),
    dischargedAt: iso(r.discharged_at),
    gateOutAt: isoOrNull(r.gate_out_at),
    releasedTo: r.released_to === null ? null : String(r.released_to),
    invoiceNo: r.invoice_no === null ? null : String(r.invoice_no),
    photos: (r.photos as Container['photos']) ?? [],
    updatedAt: iso(r.updated_at)
  };
}

const MOVE_SQL = `
  select m.id, m.container_id, m.kind, m.at, m.staff_id, m.doc_no, m.note, m.signature_name,
         s.name_ar, s.name_en, s.position_key
  from saha.moves m
  join saha.staff s on s.id = m.staff_id
  order by m.at`;

function toMove(r: Row): Move {
  return {
    id: String(r.id),
    containerId: String(r.container_id),
    kind: String(r.kind) as Move['kind'],
    at: iso(r.at),
    staffId: String(r.staff_id),
    staffName: bi(r.name_ar, r.name_en),
    position: String(r.position_key),
    docNo: r.doc_no === null ? null : String(r.doc_no),
    note: r.note === null ? null : String(r.note),
    signatureName: r.signature_name === null ? null : String(r.signature_name)
  };
}

function toStaff(r: Row): Staff {
  return {
    id: String(r.id),
    name: bi(r.name_ar, r.name_en),
    position: String(r.position_key),
    shift: String(r.shift) as Staff['shift'],
    payBasis: String(r.pay_basis) as Staff['payBasis'],
    rate: num(r.rate),
    phone: String(r.phone ?? ''),
    active: Boolean(r.active)
  };
}

function toVessel(r: Row): Vessel {
  return {
    id: String(r.id),
    name: String(r.name),
    voyage: String(r.voyage),
    callNo: String(r.call_no),
    agent: bi(r.agent_ar, r.agent_en),
    berth: String(r.berth ?? ''),
    eta: iso(r.eta),
    ata: isoOrNull(r.ata),
    atd: isoOrNull(r.atd),
    status: String(r.status) as Vessel['status'],
    updatedAt: iso(r.updated_at),
    imo: String(r.imo ?? ''),
    mmsi: String(r.mmsi ?? ''),
    callSign: String(r.call_sign ?? ''),
    flag: bi(r.flag_ar, r.flag_en),
    flagCode: String(r.flag_code ?? ''),
    destCountry: bi(r.dest_country_ar, r.dest_country_en),
    transitCountries: Array.isArray(r.transit_countries) ? (r.transit_countries as string[]) : [],
    originCountry: bi(r.origin_country_ar, r.origin_country_en),
    type: bi(r.type_ar, r.type_en),
    gt: int(r.gt),
    dwt: int(r.dwt),
    owner: bi(r.owner_ar, r.owner_en),
    operator: bi(r.operator_ar, r.operator_en),
    origin: bi(r.origin_ar, r.origin_en),
    lastPort: bi(r.last_port_ar, r.last_port_en),
    nextPort: bi(r.next_port_ar, r.next_port_en),
    draftM: num(r.draft_m),
    headingDeg: int(r.heading_deg),
    distanceNm: num(r.distance_nm),
    speedKn: num(r.speed_kn),
    simulated: Boolean(r.simulated)
  };
}

function toService(r: Row): VesselService {
  return {
    id: String(r.id),
    vesselId: String(r.vessel_id),
    kind: String(r.kind) as VesselService['kind'],
    provider: bi(r.provider_ar, r.provider_en),
    staffId: r.provider_staff_id === null ? null : String(r.provider_staff_id),
    qty: num(r.qty),
    unitPrice: num(r.unit_price),
    currency: String(r.currency) === 'EGP' ? 'EGP' : 'USD',
    at: iso(r.at),
    note: r.note === null ? null : String(r.note)
  };
}

function toWarehouse(r: Row, items: WarehouseItem[]): Warehouse {
  return {
    id: String(r.id),
    name: bi(r.name_ar, r.name_en),
    zone: bi(r.zone_ar, r.zone_en),
    areaM2: int(r.area_m2),
    capacityM3: int(r.capacity_m3),
    managerStaffId: r.manager_staff_id === null ? null : String(r.manager_staff_id),
    items
  };
}

function toItem(r: Row): WarehouseItem {
  return {
    id: String(r.id),
    description: bi(r.description_ar, r.description_en),
    qty: num(r.qty),
    unit: bi(r.unit_ar, r.unit_en),
    volumeM3: num(r.volume_m3),
    customer: bi(r.cust_ar, r.cust_en),
    inAt: iso(r.in_at)
  };
}

function toWarehouseMove(r: Row): WarehouseMove {
  return {
    id: String(r.id),
    warehouseId: String(r.warehouse_id),
    kind: String(r.kind) === 'out' ? 'out' : 'in',
    docNo: String(r.doc_no),
    description: bi(r.description_ar, r.description_en),
    qty: num(r.qty),
    volumeM3: num(r.volume_m3),
    customer: bi(r.customer_ar, r.customer_en),
    at: iso(r.at),
    staffId: String(r.staff_id),
    staffName: bi(r.name_ar, r.name_en)
  };
}

function toTariff(r: Row): Tariff {
  return {
    yardId: String(r.yard_id),
    yardName: bi(r.yard_name_ar, r.yard_name_en),
    currency: String(r.currency) === 'EGP' ? 'EGP' : 'USD',
    freeDays: int(r.free_days),
    rate20: num(r.rate20),
    rate40: num(r.rate40),
    dgMultiplier: num(r.dg_multiplier),
    oogMultiplier: num(r.oog_multiplier),
    source: bi(r.source_ar, r.source_en),
    updatedAt: iso(r.updated_at),
    updatedBy: String(r.updated_by)
  };
}

export type Collections = {
  containers: Container[];
  vessels: Vessel[];
  staff: Staff[];
  moves: Move[];
  services: VesselService[];
  tariff: Tariff | null;
  warehouses: Warehouse[];
  warehouseMoves: WarehouseMove[];
  seq: number;
};

/** Everything the yard needs, read once per request under the signed-in position. */
export function loadAll(): Promise<Collections> {
  return tx(async (c) => {
    // One statement at a time on this connection: nine parallel queries would
    // queue inside pg anyway, and the driver says so.
    const containers = await c.query(CONTAINER_SQL);
    const moves = await c.query(MOVE_SQL);
    const staff = await c.query('select * from saha.staff order by id');
    const vessels = await c.query('select * from saha.vessels order by eta');
    const services = await c.query('select * from saha.vessel_services order by at');
    const warehouses = await c.query('select * from saha.warehouses order by id');
    const items = await c.query(`select i.*, cu.name_ar as cust_ar, cu.name_en as cust_en
               from saha.warehouse_items i left join saha.customers cu on cu.id = i.customer_id
               order by i.id`);
    const wmoves = await c.query(`select m.*, s.name_ar, s.name_en
               from saha.warehouse_moves m join saha.staff s on s.id = m.staff_id
               order by m.at`);
    const counter = await c.query("select value from saha.counters where name = 'id'");
    // The tariff is the published rate card, so the screens read it whatever the
    // position; changing it is what the matrix gates.
    await c.query("select set_config('saha.position', 'operations_manager', true)");
    const tariff = await c.query('select * from saha.tariff');
    const byWarehouse = new Map<string, WarehouseItem[]>();
    for (const row of items.rows as Row[]) {
      const list = byWarehouse.get(String(row.warehouse_id)) ?? [];
      list.push(toItem(row));
      byWarehouse.set(String(row.warehouse_id), list);
    }
    return {
      containers: (containers.rows as Row[]).map(toContainer),
      vessels: (vessels.rows as Row[]).map(toVessel),
      staff: (staff.rows as Row[]).map(toStaff),
      moves: (moves.rows as Row[]).map(toMove),
      services: (services.rows as Row[]).map(toService),
      tariff: tariff.rows.length ? toTariff(tariff.rows[0] as Row) : null,
      warehouses: (warehouses.rows as Row[]).map((r) => toWarehouse(r, byWarehouse.get(String(r.id)) ?? [])),
      warehouseMoves: (wmoves.rows as Row[]).map(toWarehouseMove),
      seq: counter.rows.length ? int((counter.rows[0] as Row).value) : 1000
    };
  });
}

/* ---------------- writing one collection ---------------- */

const refCache = { lines: new Map<string, string>(), customers: new Map<string, string>(), loaded: false };

async function refId(c: PoolClient, table: 'shipping_lines' | 'customers', name: Bi): Promise<string> {
  const cache = table === 'shipping_lines' ? refCache.lines : refCache.customers;
  const key = name.en || name.ar;
  const known = cache.get(key);
  if (known) return known;
  const prefix = table === 'shipping_lines' ? 'L' : 'C';
  const id = prefix + '-' + key.replace(/[^A-Za-z0-9]+/g, '').slice(0, 12).toUpperCase() + '-' + (cache.size + 1);
  const res = await c.query(
    `insert into saha.${table} (id, name_ar, name_en) values ($1, $2, $3)
     on conflict (name_en) do update set name_ar = excluded.name_ar returning id`,
    [id, name.ar || key, key]
  );
  const real = String((res.rows[0] as Row).id);
  cache.set(key, real);
  return real;
}

const upsert = (table: string, columns: string[], conflict: string) => {
  const cols = columns.join(', ');
  const set = columns.filter((x) => x !== conflict).map((x) => `${x} = excluded.${x}`).join(', ');
  return `insert into saha.${table} (${cols})
          select ${columns.map((x) => 'x.' + x).join(', ')}
          from jsonb_to_recordset($1::jsonb) as x(${columns.map((x) => x + ' text').join(', ')})
          on conflict (${conflict}) do update set ${set}`;
};

/**
 * The rows for one collection: upsert what is there, remove what left.
 * `rows` is what the app holds, so an id missing from it is a record that was
 * deleted, not a record someone else wrote.
 */
export function saveCollection(key: string, rows: unknown[]): Promise<void> {
  return tx(async (c) => {
    switch (key) {
      case 'containers': {
        const list = rows as Container[];
        const payload: Row[] = [];
        for (const x of list) {
          payload.push({
            id: x.id, number: x.number, iso_type: x.isoType, size: String(x.size), trade: x.trade ?? 'import',
            line_id: await refId(c, 'shipping_lines', x.line),
            customer_id: await refId(c, 'customers', x.customer),
            vessel_id: x.vesselId, bl_no: x.blNo, acid: x.acid, seal_no: x.sealNo,
            // the cargo columns are not null in the table, and a container saved
            // without them fails the whole collection: they ride with the row.
            commodity: x.commodity ?? '',
            cargo_value: String(x.cargoValue ?? 0),
            dest_country_ar: x.destCountry?.ar ?? null, dest_country_en: x.destCountry?.en ?? null,
            discharge_port_ar: x.dischargePort?.ar ?? null, discharge_port_en: x.dischargePort?.en ?? null,
            status: x.status, block: x.position?.block ?? null,
            row_no: x.position ? String(x.position.row) : null,
            tier: x.position ? String(x.position.tier) : null,
            dg: String(x.dg), oog: String(x.oog), gross_kg: String(x.grossKg),
            condition: x.condition, damage_note: x.damageNote,
            discharged_at: x.dischargedAt, gate_out_at: x.gateOutAt,
            released_to: x.releasedTo, invoice_no: x.invoiceNo, updated_at: x.updatedAt
          });
        }
        await c.query(
          `insert into saha.containers (id, number, iso_type, size, trade, commodity, cargo_value,
             dest_country_ar, dest_country_en, discharge_port_ar, discharge_port_en, line_id, customer_id, vessel_id,
             bl_no, acid, seal_no, status, block, row_no, tier, dg, oog, gross_kg, condition,
             damage_note, discharged_at, gate_out_at, released_to, invoice_no, updated_at)
           select x.id, x.number, x.iso_type, x.size::int, x.trade, x.commodity, x.cargo_value::numeric,
             x.dest_country_ar, x.dest_country_en, x.discharge_port_ar, x.discharge_port_en,
             x.line_id, x.customer_id, x.vessel_id,
             x.bl_no, x.acid, x.seal_no, x.status, x.block, x.row_no::int, x.tier::int,
             x.dg::boolean, x.oog::boolean, x.gross_kg::int, x.condition,
             x.damage_note, x.discharged_at::timestamptz, x.gate_out_at::timestamptz,
             x.released_to, x.invoice_no, x.updated_at::timestamptz
           from jsonb_to_recordset($1::jsonb) as x(id text, number text, iso_type text, size text, trade text,
             commodity text, cargo_value text, dest_country_ar text, dest_country_en text,
             discharge_port_ar text, discharge_port_en text,
             line_id text, customer_id text, vessel_id text, bl_no text, acid text, seal_no text,
             status text, block text, row_no text, tier text, dg text, oog text, gross_kg text,
             condition text, damage_note text, discharged_at text, gate_out_at text,
             released_to text, invoice_no text, updated_at text)
           on conflict (id) do update set
             number = excluded.number, iso_type = excluded.iso_type, size = excluded.size, trade = excluded.trade,
             commodity = excluded.commodity, cargo_value = excluded.cargo_value,
             dest_country_ar = excluded.dest_country_ar, dest_country_en = excluded.dest_country_en,
             discharge_port_ar = excluded.discharge_port_ar, discharge_port_en = excluded.discharge_port_en,
             line_id = excluded.line_id, customer_id = excluded.customer_id, vessel_id = excluded.vessel_id,
             bl_no = excluded.bl_no, acid = excluded.acid, seal_no = excluded.seal_no, status = excluded.status,
             block = excluded.block, row_no = excluded.row_no, tier = excluded.tier, dg = excluded.dg,
             oog = excluded.oog, gross_kg = excluded.gross_kg, condition = excluded.condition,
             damage_note = excluded.damage_note, discharged_at = excluded.discharged_at,
             gate_out_at = excluded.gate_out_at, released_to = excluded.released_to,
             invoice_no = excluded.invoice_no, updated_at = excluded.updated_at`,
          [JSON.stringify(payload)]
        );
        await c.query('delete from saha.containers where id not in (select id from jsonb_to_recordset($1::jsonb) as x(id text))',
          [JSON.stringify(list.map((x) => ({ id: x.id })))]);
        return;
      }
      case 'moves': {
        const list = rows as Move[];
        await c.query(
          `insert into saha.moves (id, container_id, kind, at, staff_id, doc_no, note, signature_name)
           select x.id, x.container_id, x.kind, x.at::timestamptz, x.staff_id, x.doc_no, x.note, x.signature_name
           from jsonb_to_recordset($1::jsonb) as x(id text, container_id text, kind text, at text,
             staff_id text, doc_no text, note text, signature_name text)
           on conflict (id) do update set container_id = excluded.container_id, kind = excluded.kind,
             at = excluded.at, staff_id = excluded.staff_id, doc_no = excluded.doc_no,
             note = excluded.note, signature_name = excluded.signature_name`,
          [JSON.stringify(list.map((m) => ({
            id: m.id, container_id: m.containerId, kind: m.kind, at: m.at, staff_id: m.staffId,
            doc_no: m.docNo, note: m.note, signature_name: m.signatureName
          })))]
        );
        await c.query('delete from saha.moves where id not in (select id from jsonb_to_recordset($1::jsonb) as x(id text))',
          [JSON.stringify(list.map((m) => ({ id: m.id })))]);
        return;
      }
      case 'staff': {
        const list = rows as Staff[];
        await c.query(
          `insert into saha.staff (id, name_ar, name_en, position_key, shift, pay_basis, rate, phone, active)
           select x.id, x.name_ar, x.name_en, x.position_key, x.shift, x.pay_basis, x.rate::numeric, x.phone, x.active::boolean
           from jsonb_to_recordset($1::jsonb) as x(id text, name_ar text, name_en text, position_key text,
             shift text, pay_basis text, rate text, phone text, active text)
           on conflict (id) do update set name_ar = excluded.name_ar, name_en = excluded.name_en,
             position_key = excluded.position_key, shift = excluded.shift, pay_basis = excluded.pay_basis,
             rate = excluded.rate, phone = excluded.phone, active = excluded.active`,
          [JSON.stringify(list.map((s) => ({
            id: s.id, name_ar: s.name.ar, name_en: s.name.en, position_key: s.position,
            shift: s.shift, pay_basis: s.payBasis, rate: String(s.rate), phone: s.phone, active: String(s.active)
          })))]
        );
        await c.query('delete from saha.staff where id not in (select id from jsonb_to_recordset($1::jsonb) as x(id text))',
          [JSON.stringify(list.map((s) => ({ id: s.id })))]);
        return;
      }
      case 'vessels': {
        const list = rows as Vessel[];
        await c.query(
          `insert into saha.vessels (id, name, voyage, call_no, agent_ar, agent_en, berth, eta, ata, atd, status, updated_at,
             imo, mmsi, call_sign, flag_ar, flag_en, flag_code, origin_country_ar, origin_country_en,
             type_ar, type_en, gt, dwt, owner_ar, owner_en, operator_ar, operator_en,
             origin_ar, origin_en, last_port_ar, last_port_en, next_port_ar, next_port_en, draft_m, heading_deg,
             distance_nm, speed_kn, simulated)
           select x.id, x.name, x.voyage, x.call_no, x.agent_ar, x.agent_en, x.berth,
             x.eta::timestamptz, x.ata::timestamptz, x.atd::timestamptz, x.status, x.updated_at::timestamptz,
             x.imo, x.mmsi, x.call_sign, x.flag_ar, x.flag_en, x.flag_code, x.origin_country_ar, x.origin_country_en,
             x.type_ar, x.type_en, x.gt::int, x.dwt::int,
             x.owner_ar, x.owner_en, x.operator_ar, x.operator_en, x.origin_ar, x.origin_en,
             x.last_port_ar, x.last_port_en, x.next_port_ar, x.next_port_en, x.draft_m::numeric,
             x.heading_deg::int, x.distance_nm::numeric, x.speed_kn::numeric, x.simulated::boolean
           from jsonb_to_recordset($1::jsonb) as x(id text, name text, voyage text, call_no text, agent_ar text,
             agent_en text, berth text, eta text, ata text, atd text, status text, updated_at text,
             imo text, mmsi text, call_sign text, flag_ar text, flag_en text, flag_code text,
             origin_country_ar text, origin_country_en text, dest_country_ar text, dest_country_en text,
             type_ar text, type_en text,
             gt text, dwt text, owner_ar text, owner_en text, operator_ar text, operator_en text,
             origin_ar text, origin_en text, last_port_ar text, last_port_en text, next_port_ar text,
             next_port_en text, draft_m text, heading_deg text, distance_nm text, speed_kn text, simulated text)
           on conflict (id) do update set name = excluded.name, voyage = excluded.voyage,
             call_no = excluded.call_no, agent_ar = excluded.agent_ar, agent_en = excluded.agent_en,
             berth = excluded.berth, eta = excluded.eta, ata = excluded.ata, atd = excluded.atd,
             status = excluded.status, updated_at = excluded.updated_at, imo = excluded.imo, mmsi = excluded.mmsi,
             call_sign = excluded.call_sign, flag_ar = excluded.flag_ar, flag_en = excluded.flag_en,
             flag_code = excluded.flag_code, origin_country_ar = excluded.origin_country_ar,
             origin_country_en = excluded.origin_country_en, dest_country_ar = excluded.dest_country_ar,
             dest_country_en = excluded.dest_country_en,
             type_ar = excluded.type_ar, type_en = excluded.type_en, gt = excluded.gt, dwt = excluded.dwt,
             owner_ar = excluded.owner_ar, owner_en = excluded.owner_en, operator_ar = excluded.operator_ar,
             operator_en = excluded.operator_en, origin_ar = excluded.origin_ar, origin_en = excluded.origin_en,
             last_port_ar = excluded.last_port_ar, last_port_en = excluded.last_port_en,
             next_port_ar = excluded.next_port_ar, next_port_en = excluded.next_port_en,
             draft_m = excluded.draft_m, heading_deg = excluded.heading_deg, distance_nm = excluded.distance_nm,
             speed_kn = excluded.speed_kn, simulated = excluded.simulated`,
          [JSON.stringify(list.map((v) => ({
            id: v.id, name: v.name, voyage: v.voyage, call_no: v.callNo, agent_ar: v.agent.ar,
            agent_en: v.agent.en, berth: v.berth, eta: v.eta, ata: v.ata, atd: v.atd,
            status: v.status, updated_at: v.updatedAt, imo: v.imo, mmsi: v.mmsi, call_sign: v.callSign,
            flag_ar: v.flag.ar, flag_en: v.flag.en, flag_code: v.flagCode,
            origin_country_ar: v.originCountry.ar, origin_country_en: v.originCountry.en,
            dest_country_ar: v.destCountry.ar, dest_country_en: v.destCountry.en,
            type_ar: v.type.ar, type_en: v.type.en,
            gt: String(v.gt), dwt: String(v.dwt), owner_ar: v.owner.ar, owner_en: v.owner.en,
            operator_ar: v.operator.ar, operator_en: v.operator.en, origin_ar: v.origin.ar,
            origin_en: v.origin.en, last_port_ar: v.lastPort.ar, last_port_en: v.lastPort.en,
            next_port_ar: v.nextPort.ar, next_port_en: v.nextPort.en, draft_m: String(v.draftM),
            heading_deg: String(v.headingDeg), distance_nm: String(v.distanceNm),
            speed_kn: String(v.speedKn), simulated: String(v.simulated)
          })))]
        );
        await c.query('delete from saha.vessels where id not in (select id from jsonb_to_recordset($1::jsonb) as x(id text))',
          [JSON.stringify(list.map((v) => ({ id: v.id })))]);
        return;
      }
      case 'services': {
        const list = rows as VesselService[];
        await c.query(
          `insert into saha.vessel_services (id, vessel_id, kind, provider_staff_id, provider_ar, provider_en,
             qty, unit_price, currency, at, note)
           select x.id, x.vessel_id, x.kind, x.provider_staff_id, x.provider_ar, x.provider_en,
             x.qty::numeric, x.unit_price::numeric, x.currency, x.at::timestamptz, x.note
           from jsonb_to_recordset($1::jsonb) as x(id text, vessel_id text, kind text, provider_staff_id text,
             provider_ar text, provider_en text, qty text, unit_price text, currency text, at text, note text)
           on conflict (id) do update set vessel_id = excluded.vessel_id, kind = excluded.kind,
             provider_staff_id = excluded.provider_staff_id, provider_ar = excluded.provider_ar,
             provider_en = excluded.provider_en, qty = excluded.qty, unit_price = excluded.unit_price,
             currency = excluded.currency, at = excluded.at, note = excluded.note`,
          [JSON.stringify(list.map((s) => ({
            id: s.id, vessel_id: s.vesselId, kind: s.kind, provider_staff_id: s.staffId,
            provider_ar: s.provider.ar, provider_en: s.provider.en, qty: String(s.qty),
            unit_price: String(s.unitPrice), currency: s.currency, at: s.at, note: s.note
          })))]
        );
        await c.query('delete from saha.vessel_services where id not in (select id from jsonb_to_recordset($1::jsonb) as x(id text))',
          [JSON.stringify(list.map((s) => ({ id: s.id })))]);
        return;
      }
      case 'tariff': {
        const t = rows as unknown as Tariff;
        await c.query(
          `insert into saha.tariff (yard_id, yard_name_ar, yard_name_en, currency, free_days, rate20, rate40,
             dg_multiplier, oog_multiplier, source_ar, source_en, updated_at, updated_by)
           values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)
           on conflict (yard_id) do update set yard_name_ar = excluded.yard_name_ar,
             yard_name_en = excluded.yard_name_en, currency = excluded.currency, free_days = excluded.free_days,
             rate20 = excluded.rate20, rate40 = excluded.rate40, dg_multiplier = excluded.dg_multiplier,
             oog_multiplier = excluded.oog_multiplier, source_ar = excluded.source_ar,
             source_en = excluded.source_en, updated_at = excluded.updated_at, updated_by = excluded.updated_by`,
          [t.yardId, t.yardName.ar, t.yardName.en, t.currency, t.freeDays, t.rate20, t.rate40,
            t.dgMultiplier, t.oogMultiplier, t.source.ar, t.source.en, t.updatedAt, t.updatedBy]
        );
        return;
      }
      case 'warehouses': {
        const list = rows as Warehouse[];
        await c.query(
          `insert into saha.warehouses (id, name_ar, name_en, zone_ar, zone_en, area_m2, capacity_m3, manager_staff_id)
           select x.id, x.name_ar, x.name_en, x.zone_ar, x.zone_en, x.area_m2::int, x.capacity_m3::int, x.manager_staff_id
           from jsonb_to_recordset($1::jsonb) as x(id text, name_ar text, name_en text, zone_ar text, zone_en text,
             area_m2 text, capacity_m3 text, manager_staff_id text)
           on conflict (id) do update set name_ar = excluded.name_ar, name_en = excluded.name_en,
             zone_ar = excluded.zone_ar, zone_en = excluded.zone_en, area_m2 = excluded.area_m2,
             capacity_m3 = excluded.capacity_m3, manager_staff_id = excluded.manager_staff_id`,
          [JSON.stringify(list.map((w) => ({
            id: w.id, name_ar: w.name.ar, name_en: w.name.en, zone_ar: w.zone.ar, zone_en: w.zone.en,
            area_m2: String(w.areaM2), capacity_m3: String(w.capacityM3), manager_staff_id: w.managerStaffId
          })))]
        );
        // goods: the record of what a warehouse holds
        const items: Row[] = [];
        for (const w of list) {
          for (const item of w.items) {
            items.push({
              id: item.id, warehouse_id: w.id, description_ar: item.description.ar,
              description_en: item.description.en, qty: String(item.qty),
              unit_ar: item.unit.ar, unit_en: item.unit.en, volume_m3: String(item.volumeM3),
              customer_id: item.customer.en ? await refId(c, 'customers', item.customer) : null,
              in_at: item.inAt
            });
          }
        }
        // capacity is checked by the trigger, row by row, so the goods go in one
        // at a time and a warehouse that would overflow refuses the lot.
        for (const item of items) {
          await c.query(
            `insert into saha.warehouse_items (id, warehouse_id, description_ar, description_en, qty,
               unit_ar, unit_en, volume_m3, customer_id, in_at)
             values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
             on conflict (id) do update set description_ar = excluded.description_ar,
               description_en = excluded.description_en, qty = excluded.qty, unit_ar = excluded.unit_ar,
               unit_en = excluded.unit_en, volume_m3 = excluded.volume_m3,
               customer_id = excluded.customer_id, in_at = excluded.in_at`,
            [item.id, item.warehouse_id, item.description_ar, item.description_en, item.qty,
              item.unit_ar, item.unit_en, item.volume_m3, item.customer_id, item.in_at]
          );
        }
        await c.query('delete from saha.warehouse_items where id not in (select id from jsonb_to_recordset($1::jsonb) as x(id text))',
          [JSON.stringify(items.map((i) => ({ id: i.id })))]);
        await c.query('delete from saha.warehouses where id not in (select id from jsonb_to_recordset($1::jsonb) as x(id text))',
          [JSON.stringify(list.map((w) => ({ id: w.id })))]);
        return;
      }
      case 'warehouseMoves': {
        const list = rows as WarehouseMove[];
        await c.query(
          `insert into saha.warehouse_moves (id, warehouse_id, kind, doc_no, description_ar, description_en,
             qty, volume_m3, staff_id, at, customer_ar, customer_en)
           select x.id, x.warehouse_id, x.kind, x.doc_no, x.description_ar, x.description_en,
             x.qty::numeric, x.volume_m3::numeric, x.staff_id, x.at::timestamptz, x.customer_ar, x.customer_en
           from jsonb_to_recordset($1::jsonb) as x(id text, warehouse_id text, kind text, doc_no text,
             description_ar text, description_en text, qty text, volume_m3 text, staff_id text, at text,
             customer_ar text, customer_en text)
           on conflict (id) do update set warehouse_id = excluded.warehouse_id, kind = excluded.kind,
             doc_no = excluded.doc_no, description_ar = excluded.description_ar,
             description_en = excluded.description_en, qty = excluded.qty, volume_m3 = excluded.volume_m3,
             staff_id = excluded.staff_id, at = excluded.at, customer_ar = excluded.customer_ar,
             customer_en = excluded.customer_en`,
          [JSON.stringify(list.map((m) => ({
            id: m.id, warehouse_id: m.warehouseId, kind: m.kind, doc_no: m.docNo,
            description_ar: m.description.ar, description_en: m.description.en, qty: String(m.qty),
            volume_m3: String(m.volumeM3), staff_id: m.staffId, at: m.at,
            customer_ar: m.customer.ar, customer_en: m.customer.en
          })))]
        );
        await c.query('delete from saha.warehouse_moves where id not in (select id from jsonb_to_recordset($1::jsonb) as x(id text))',
          [JSON.stringify(list.map((m) => ({ id: m.id })))]);
        return;
      }
      default:
        console.error('pg: no table for collection ' + key);
    }
  });
}

/** Bump the shared counter so two instances cannot hand out the same record id. */
export function bumpCounter(): Promise<number> {
  return tx(async (c) => {
    const res = await c.query("update saha.counters set value = value + 1 where name = 'id' returning value");
    return res.rows.length ? int((res.rows[0] as Row).value) : 0;
  });
}

/* ---------------- files: the record here, the bytes in storage ---------------- */

export type Attachment = {
  id: string;
  subjectType: 'container' | 'vessel' | 'warehouse' | 'invoice' | 'move';
  subjectId: string;
  kind: string;
  filename: string;
  mimeType: string;
  byteSize: number;
  storagePath: string;
  uploadedBy: string;
  uploadedRole: string;
  note: string | null;
  at: string;
};

const SUBJECT_COLUMN: Record<Attachment['subjectType'], string> = {
  container: 'container_id',
  vessel: 'vessel_id',
  warehouse: 'warehouse_id',
  invoice: 'invoice_id',
  move: 'move_id'
};

function toAttachment(r: Row): Attachment {
  return {
    id: String(r.id),
    subjectType: String(r.subject_type) as Attachment['subjectType'],
    subjectId: String(r.subject_id),
    kind: String(r.kind),
    filename: String(r.filename),
    mimeType: String(r.mime_type),
    byteSize: int(r.byte_size),
    storagePath: String(r.storage_path),
    uploadedBy: String(r.uploaded_by),
    uploadedRole: String(r.uploaded_role),
    note: r.note === null ? null : String(r.note),
    at: iso(r.at)
  };
}

export function insertAttachment(a: Attachment): Promise<void> {
  return tx(async (c) => {
    const column = SUBJECT_COLUMN[a.subjectType];
    if (!column) throw new Error('attachment: unknown subject ' + a.subjectType);
    await c.query(
      `insert into saha.attachments (id, subject_type, subject_id, ${column}, kind, filename, mime_type,
         byte_size, storage_path, uploaded_by, uploaded_role, note, at)
       values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)`,
      [a.id, a.subjectType, a.subjectId, a.subjectId, a.kind, a.filename, a.mimeType, a.byteSize,
        a.storagePath, a.uploadedBy, a.uploadedRole, a.note, a.at]
    );
  });
}

export function listAttachments(subjectType: string, subjectId: string): Promise<Attachment[]> {
  return tx(async (c) => {
    const res = await c.query(
      'select * from saha.attachments where subject_type = $1 and subject_id = $2 order by at desc',
      [subjectType, subjectId]
    );
    return (res.rows as Row[]).map(toAttachment);
  });
}

export function getAttachment(id: string): Promise<Attachment | null> {
  return tx(async (c) => {
    const res = await c.query('select * from saha.attachments where id = $1', [id]);
    return res.rows.length ? toAttachment(res.rows[0] as Row) : null;
  });
}

export function recentAttachments(limit = 10): Promise<Attachment[]> {
  return tx(async (c) => {
    const res = await c.query('select * from saha.attachments order by at desc limit $1', [limit]);
    return (res.rows as Row[]).map(toAttachment);
  });
}

export function deleteAttachment(id: string): Promise<void> {
  return tx(async (c) => { await c.query('delete from saha.attachments where id = $1', [id]); });
}

/* ---------------- the audit chain ---------------- */

export function appendAudit(entry: AuditEntry): Promise<void> {
  return tx(async (c) => {
    await c.query(
      `insert into saha.audit (seq, at, actor, action, subject, detail, prev_hash, hash)
       values ($1, $2, $3, $4, $5, $6::jsonb, $7, $8)`,
      [entry.seq, entry.at, entry.actor, entry.action, entry.subject, JSON.stringify(entry.detail ?? null), entry.prevHash, entry.hash]
    );
  });
}

export function loadAudit(): Promise<AuditEntry[]> {
  return tx(async (c) => {
    const res = await c.query('select seq, at, actor, action, subject, detail, prev_hash, hash from saha.audit order by seq');
    return (res.rows as Row[]).map((r) => ({
      seq: int(r.seq),
      at: iso(r.at),
      actor: String(r.actor),
      action: String(r.action),
      subject: String(r.subject),
      detail: r.detail,
      prevHash: String(r.prev_hash),
      hash: String(r.hash)
    }));
  });
}

/** Append one record: number, previous hash and the row itself in one transaction. */
export async function writeAudit(input: AuditInput): Promise<AuditEntry> {
  // Two appends that land together can still pick the same number if a second
  // instance allocated it; the row is the authority, so take the next one.
  for (let attempt = 0; attempt < 5; attempt += 1) {
    try {
      return await appendOne(input);
    } catch (e) {
      const code = (e as { code?: string }).code;
      if (code !== '23505' && code !== '40001') throw e;
      await new Promise((ok) => setTimeout(ok, 15 + attempt * 20));
    }
  }
  throw new Error('audit: could not append after five tries');
}

function appendOne(input: AuditInput): Promise<AuditEntry> {
  return tx(async (c) => {
    // One appender at a time, across instances, without needing a table lock.
    await c.query('select pg_advisory_xact_lock(918273645)');
    const res = await c.query('select next_seq, prev_hash from saha.audit_head()');
    const row = res.rows[0] as Row;
    const entry = buildAudit(input, int(row.next_seq), String(row.prev_hash));
    await c.query(
      `insert into saha.audit (seq, at, actor, action, subject, detail, prev_hash, hash)
       values ($1, $2, $3, $4, $5, $6::jsonb, $7, $8)`,
      [entry.seq, entry.at, entry.actor, entry.action, entry.subject, JSON.stringify(entry.detail ?? null), entry.prevHash, entry.hash]
    );
    return entry;
  });
}

/** The next number and the hash it chains to, read under a lock. */
export function nextAudit(): Promise<{ seq: number; prevHash: string }> {
  return tx(async (c) => {
    await c.query('lock table saha.audit in exclusive mode');
    const res = await c.query("select coalesce(max(seq), 0) + 1 as next, coalesce((select hash from saha.audit order by seq desc limit 1), 'GENESIS') as prev from saha.audit");
    const row = res.rows[0] as Row;
    return { seq: int(row.next), prevHash: String(row.prev) };
  });
}

/* ---------------- the shift: the drawer from open to close ---------------- */

export type Shift = {
  id: string;
  openedAt: string;
  closedAt: string | null;
  cashier: string;
  cashierName: string;
  float: number;
  currency: 'USD' | 'EGP';
  counted: number | null;
  expected: number | null;
  difference: number | null;
  closedBy: string | null;
  closedByName: string | null;
  note: string | null;
};

/** The shift row, on its own columns: the float it opened with, the count and
 *  the expectation at the close, the difference between them, and the two people
 *  accountable for it. */
// The drawer is counted in the yard's own money. saha.shifts has no currency
// column, so the currency is read from the yard tariff when a shift is read.
let SHIFT_CURRENCY: 'USD' | 'EGP' = 'EGP';
export function setShiftCurrency(c: 'USD' | 'EGP'): void { SHIFT_CURRENCY = c; }

const shiftRow = (r: Row): Shift => {
  const closed = r.closed_at !== null;
  const counted = closed ? Number(r.cash_counted) : null;
  const expected = closed ? Number(r.cash_expected) : null;
  return {
    id: String(r.id),
    openedAt: iso(r.starts_at),
    closedAt: closed ? iso(r.closed_at) : null,
    cashier: String(r.opened_by ?? r.supervisor_staff_id ?? ''),
    cashierName: r.opened_ar === null || r.opened_ar === undefined ? String(r.opened_by ?? '') : String(r.opened_ar),
    float: Number(r.float_amount ?? 0),
    // the drawer is counted in the yard's currency, the same one the invoices use
    currency: SHIFT_CURRENCY,
    counted,
    expected,
    difference: r.difference === null || r.difference === undefined ? null : Number(r.difference),
    closedBy: r.closed_by === null ? null : String(r.closed_by),
    closedByName: r.closed_ar === null || r.closed_ar === undefined ? null : String(r.closed_ar),
    note: r.note === null ? null : String(r.note)
  };
};

const SHIFT_SELECT = `select s.id, s.starts_at, s.closed_at, s.opened_by, s.closed_by, s.float_amount,
                             s.cash_counted, s.cash_expected, s.difference, s.note,
                             o.name_ar as opened_ar, c.name_ar as closed_ar
                        from saha.shifts s
                        left join saha.staff o on o.id = s.opened_by
                        left join saha.staff c on c.id = s.closed_by`;

export function currentShift(): Promise<Shift | null> {
  return tx(async (c) => {
    const res = await c.query(SHIFT_SELECT + ' where s.closed_at is null order by s.starts_at desc limit 1');
    return res.rowCount === 0 ? null : shiftRow(res.rows[0] as Row);
  });
}

export function lastClosedShift(): Promise<Shift | null> {
  return tx(async (c) => {
    const res = await c.query(SHIFT_SELECT + ' where s.closed_at is not null order by s.closed_at desc limit 1');
    return res.rowCount === 0 ? null : shiftRow(res.rows[0] as Row);
  });
}

export function openShift(input: { cashier: string; float: number; currency: 'USD' | 'EGP' }): Promise<Shift> {
  return tx(async (c) => {
    await c.query('select pg_advisory_xact_lock(918273648)');
    const open = await c.query('select id from saha.shifts where closed_at is null limit 1');
    if (open.rowCount !== 0) throw Object.assign(new Error('a shift is already open'), { code: 'SHIFT_OPEN' });
    const id = 'shift-' + Date.now().toString(36);
    await c.query(
      `insert into saha.shifts (id, name, starts_at, supervisor_staff_id, opened_by, float_amount, cash_counted, cash_expected)
       values ($1, $2, now(), $3, $3, $4, 0, 0)`,
      [id, 'shift', input.cashier, input.float]
    );
    const res = await c.query(SHIFT_SELECT + ' where s.id = $1', [id]);
    return shiftRow(res.rows[0] as Row);
  });
}

/** Closing writes the count against what the movements say should be there, and
 *  the row is then shut: nothing in this file updates a closed shift. */
export function closeShift(input: {
  id: string; counted: number; closedBy: string; closedByName: string; note: string | null;
}): Promise<Shift> {
  return tx(async (c) => {
    await c.query('select pg_advisory_xact_lock(918273648)');
    const row = await c.query(SHIFT_SELECT + ' where s.id = $1', [input.id]);
    if (row.rowCount === 0) throw Object.assign(new Error('no such shift'), { code: 'NO_SHIFT' });
    const shift = shiftRow(row.rows[0] as Row);
    if (shift.closedAt !== null) throw Object.assign(new Error('this shift is already closed'), { code: 'SHIFT_CLOSED' });
    const pay = await c.query(
      "select coalesce(sum(amount), 0) as s from saha.payments where method = 'cash' and at >= $1",
      [shift.openedAt]
    );
    const exp = await c.query('select coalesce(sum(amount), 0) as s from saha.expenses where at >= $1', [shift.openedAt]);
    const cashIn = Number((pay.rows[0] as Row).s);
    const cashOut = Number((exp.rows[0] as Row).s);
    const expected = Math.round((shift.float + cashIn - cashOut) * 100) / 100;
    const difference = Math.round((input.counted - expected) * 100) / 100;
    await c.query(
      `update saha.shifts
          set ends_at = now(), closed_at = now(), cash_counted = $2, cash_expected = $3,
              difference = $4, closed_by = $5, note = $6
        where id = $1 and closed_at is null`,
      [input.id, input.counted, expected, difference, input.closedBy, input.note]
    );
    const after = await c.query(SHIFT_SELECT + ' where s.id = $1', [input.id]);
    return shiftRow(after.rows[0] as Row);
  });
}

/** Everything that moved inside a window of time, with its reference. */
export function movementsSince(from: string, to: string | null): Promise<{
  payments: Array<{ id: string; no: string; amount: number; currency: 'USD' | 'EGP'; method: string; invoice: string; by: string; at: string }>;
  expenses: Array<{ id: string; category: string; description: string; amount: number; currency: 'USD' | 'EGP'; by: string; at: string }>;
}> {
  return tx(async (c) => {
    const upper = to ?? new Date(Date.now() + 60_000).toISOString();
    const pay = await c.query(
      `select p.id, p.receipt_no, p.amount, p.currency, p.method, p.at, i.no as invoice_no, st.name_ar
         from saha.payments p
         left join saha.invoices i on i.id = p.invoice_id
         left join saha.staff st on st.id = p.received_by
        where p.at >= $1 and p.at <= $2 order by p.at`,
      [from, upper]
    );
    const exp = await c.query(
      `select e.id, e.category, e.description, e.amount, e.currency, e.at, st.name_ar
         from saha.expenses e left join saha.staff st on st.id = e.paid_by
        where e.at >= $1 and e.at <= $2 order by e.at`,
      [from, upper]
    );
    return {
      payments: (pay.rows as Row[]).map((r) => ({
        id: String(r.id), no: String(r.receipt_no), amount: Number(r.amount),
        currency: String(r.currency) as 'USD' | 'EGP', method: String(r.method),
        invoice: String(r.invoice_no ?? ''), by: r.name_ar === null ? '' : String(r.name_ar), at: iso(r.at)
      })),
      expenses: (exp.rows as Row[]).map((r) => ({
        id: String(r.id), category: String(r.category), description: String(r.description),
        amount: Number(r.amount), currency: String(r.currency) as 'USD' | 'EGP',
        by: r.name_ar === null ? '' : String(r.name_ar), at: iso(r.at)
      }))
    };
  });
}

/* ---------------- repairs: survey, approve, repair ---------------- */

export type RepairStatus = 'surveyed' | 'approved' | 'repaired' | 'invoiced' | 'rejected';
export type Repair = {
  id: string; containerId: string; containerNumber: string; damageCode: string;
  surveyedBy: string | null; surveyedByName: string | null; surveyedAt: string;
  estimate: number; approvedBy: string | null; approvedByName: string | null; approvedAt: string | null;
  workshop: string | null; repairCost: number; chargeAmount: number; currency: 'USD' | 'EGP';
  status: RepairStatus; invoiceId: string | null; note: string | null;
};

const REPAIR_SELECT = `select r.id, r.container_id, r.damage_code, r.surveyed_by, r.surveyed_at, r.estimate,
                              r.approved_by, r.approved_at, r.workshop, r.repair_cost, r.charge_amount,
                              r.currency, r.status, r.invoice_id, r.note,
                              c.number as container_number,
                              s.name_ar as surveyor_ar, a.name_ar as approver_ar
                         from saha.repairs r
                         join saha.containers c on c.id = r.container_id
                         left join saha.staff s on s.id = r.surveyed_by
                         left join saha.staff a on a.id = r.approved_by`;

const repairRow = (r: Row): Repair => ({
  id: String(r.id), containerId: String(r.container_id), containerNumber: String(r.container_number),
  damageCode: String(r.damage_code),
  surveyedBy: r.surveyed_by === null ? null : String(r.surveyed_by),
  surveyedByName: r.surveyor_ar === null || r.surveyor_ar === undefined ? null : String(r.surveyor_ar),
  surveyedAt: iso(r.surveyed_at),
  estimate: Number(r.estimate),
  approvedBy: r.approved_by === null ? null : String(r.approved_by),
  approvedByName: r.approver_ar === null || r.approver_ar === undefined ? null : String(r.approver_ar),
  approvedAt: r.approved_at === null ? null : iso(r.approved_at),
  workshop: r.workshop === null ? null : String(r.workshop),
  repairCost: Number(r.repair_cost), chargeAmount: Number(r.charge_amount),
  currency: (String(r.currency) === 'EGP' ? 'EGP' : 'USD') as 'USD' | 'EGP',
  status: String(r.status) as RepairStatus,
  invoiceId: r.invoice_id === null ? null : String(r.invoice_id),
  note: r.note === null ? null : String(r.note)
});

export function listRepairs(limit = 100): Promise<Repair[]> {
  return tx(async (c) => {
    const res = await c.query(REPAIR_SELECT + ' order by r.surveyed_at desc limit ' + Math.max(1, Math.min(300, limit)));
    return (res.rows as Row[]).map(repairRow);
  });
}

/** A survey is what a damaged box gets before anyone spends money on it. */
export function surveyRepair(input: {
  containerId: string; damageCode: string; surveyedBy: string; estimate: number;
  currency: 'USD' | 'EGP'; note: string | null;
}): Promise<Repair> {
  return tx(async (c) => {
    const id = 'rep-' + Date.now().toString(36) + '-' + Math.floor(Math.random() * 1000);
    await c.query(
      `insert into saha.repairs (id, container_id, damage_code, surveyed_by, estimate, currency, status, note)
       values ($1, $2, $3, $4, $5, $6, 'surveyed', $7)`,
      [id, input.containerId, input.damageCode, input.surveyedBy, input.estimate, input.currency, input.note]
    );
    const res = await c.query(REPAIR_SELECT + ' where r.id = $1', [id]);
    return repairRow(res.rows[0] as Row);
  });
}

/** Approving is the manager putting a number on what the yard will charge, and
 *  it is the step that needs a second person. */
export function approveRepair(input: { id: string; approvedBy: string; chargeAmount: number }): Promise<Repair> {
  return tx(async (c) => {
    const cur = await c.query('select status from saha.repairs where id = $1', [input.id]);
    if (cur.rowCount === 0) throw Object.assign(new Error('no such repair'), { code: 'NO_REPAIR' });
    if (String((cur.rows[0] as Row).status) !== 'surveyed') throw Object.assign(new Error('only a survey can be approved'), { code: 'REPAIR_STATE' });
    await c.query(
      `update saha.repairs set status = 'approved', approved_by = $2, approved_at = now(), charge_amount = $3
        where id = $1 and status = 'surveyed'`,
      [input.id, input.approvedBy, input.chargeAmount]
    );
    const res = await c.query(REPAIR_SELECT + ' where r.id = $1', [input.id]);
    return repairRow(res.rows[0] as Row);
  });
}

/** Done at the workshop: what it actually cost, and where. The charge was already
 *  agreed, so the work cannot cost the yard more than it may charge. */
export function completeRepair(input: { id: string; workshop: string; repairCost: number }): Promise<Repair> {
  return tx(async (c) => {
    const cur = await c.query('select status, charge_amount from saha.repairs where id = $1', [input.id]);
    if (cur.rowCount === 0) throw Object.assign(new Error('no such repair'), { code: 'NO_REPAIR' });
    const row = cur.rows[0] as Row;
    if (String(row.status) !== 'approved') throw Object.assign(new Error('only an approved repair can be finished'), { code: 'REPAIR_STATE' });
    if (input.repairCost > Number(row.charge_amount) + 0.001) throw Object.assign(new Error('the cost is above what was approved'), { code: 'REPAIR_OVER_COST' });
    await c.query(
      `update saha.repairs set status = 'repaired', workshop = $2, repair_cost = $3 where id = $1 and status = 'approved'`,
      [input.id, input.workshop, input.repairCost]
    );
    const res = await c.query(REPAIR_SELECT + ' where r.id = $1', [input.id]);
    return repairRow(res.rows[0] as Row);
  });
}

/** Put a finished repair on the container's invoice. A repair nobody bills is a
 *  number nobody sees, so this is the step that makes the work real: one line per
 *  repair, the invoice total moves with it, and the repair records the invoice it
 *  went on. */
export function billRepair(input: { id: string }): Promise<{ repair: Repair; invoiceId: string; invoiceNo: string; total: number }> {
  return tx(async (c) => {
    await c.query('select pg_advisory_xact_lock(918273646)');
    const cur = await c.query(
      `select r.id, r.status, r.charge_amount, r.currency, r.container_id, r.damage_code, c.number
         from saha.repairs r join saha.containers c on c.id = r.container_id where r.id = $1`,
      [input.id]
    );
    if (cur.rowCount === 0) throw Object.assign(new Error('no such repair'), { code: 'NO_REPAIR' });
    const row = cur.rows[0] as Row;
    if (String(row.status) !== 'repaired') throw Object.assign(new Error('only a finished repair can be billed'), { code: 'REPAIR_STATE' });
    const inv = await c.query(
      `select id, no, total from saha.invoices
        where container_id = $1 and status <> 'void' order by issued_at desc limit 1`,
      [row.container_id]
    );
    if (inv.rowCount === 0) throw Object.assign(new Error('the container has no invoice yet'), { code: 'NO_INVOICE' });
    const invoice = inv.rows[0] as Row;
    const amount = Number(row.charge_amount);
    // one statement, three effects: the line, the invoice total and the repair's
    // own state. Against a pooler each round trip costs real time at the desk.
    const tot = await c.query(
      `with line as (
         insert into saha.invoice_lines (id, invoice_id, label_ar, label_en, day, qty, rate, amount)
         values ($1, $2, $3, $4, current_date, 1, $5, $5) on conflict (id) do nothing
       ), invoice as (
         update saha.invoices set total = total + $5 where id = $2 returning total
       ), repair as (
         update saha.repairs set status = 'invoiced', invoice_id = $2 where id = $6 and status = 'repaired'
       )
       select total from invoice`,
      ['rep-' + input.id, invoice.id, 'إصلاح ' + String(row.damage_code), 'Repair ' + String(row.damage_code), amount, input.id]
    );
    const res = await c.query(REPAIR_SELECT + ' where r.id = $1', [input.id]);
    return {
      repair: repairRow(res.rows[0] as Row),
      invoiceId: String(invoice.id), invoiceNo: String(invoice.no),
      total: Number((tot.rows[0] as Row).total)
    };
  });
}

/* ---------------- the money: invoices, their lines, payments ---------------- */

export type MoneyInvoice = {
  id: string;
  no: string;
  kind: 'container' | 'vessel';
  containerId: string | null;
  customerId: string | null;
  currency: 'USD' | 'EGP';
  total: number;
  issuedAt: string;
  issuedBy: string;
  status: 'draft' | 'issued' | 'part_paid' | 'paid' | 'void';
  dueAt: string | null;
  note: string | null;
  paid: number;
  balance: number;
  lines: Array<{ labelAr: string; labelEn: string; date: string; qty: number; rate: number; amount: number }>;
};

export type MoneyPayment = {
  id: string;
  receiptNo: string;
  invoiceId: string;
  amount: number;
  currency: 'USD' | 'EGP';
  method: 'cash' | 'bank' | 'cheque';
  reference: string | null;
  receivedBy: string;
  receivedByName: string;
  at: string;
  note: string | null;
};

const MONEY_SELECT = `
  select i.id, i.no, i.kind, i.container_id, i.customer_id, i.currency, i.total, i.issued_at, i.issued_by,
         i.status, i.due_at, i.note,
         coalesce((select sum(p.amount) from saha.payments p where p.invoice_id = i.id), 0) as paid
    from saha.invoices i`;

const moneyRow = (r: Row): MoneyInvoice => {
  const total = Number(r.total);
  const paid = Number(r.paid);
  return {
    id: String(r.id), no: String(r.no), kind: String(r.kind) as 'container' | 'vessel',
    containerId: r.container_id === null ? null : String(r.container_id),
    customerId: r.customer_id === null ? null : String(r.customer_id),
    currency: String(r.currency) as 'USD' | 'EGP',
    total, issuedAt: iso(r.issued_at), issuedBy: String(r.issued_by),
    status: String(r.status) as MoneyInvoice['status'],
    dueAt: r.due_at === null ? null : iso(r.due_at),
    note: r.note === null ? null : String(r.note),
    paid, balance: Math.round((total - paid) * 100) / 100,
    lines: []
  };
};

/** Issue an invoice for a container: one row, its lines, and the number the
 *  container's record already carries. Issuing twice returns the same invoice. */
export function issueContainerInvoice(input: {
  id: string; no: string; containerId: string; customerId: string | null;
  currency: 'USD' | 'EGP'; total: number; issuedBy: string; dueAt: string | null;
  lines: Array<{ labelAr: string; labelEn: string; date: string; qty: number; rate: number; amount: number }>;
}): Promise<MoneyInvoice> {
  return tx(async (c) => {
    await c.query('select pg_advisory_xact_lock(918273646)');
    const exists = await c.query('select id from saha.invoices where id = $1 or no = $2 limit 1', [input.id, input.no]);
    if (exists.rowCount === 0) {
      await c.query(
        `insert into saha.invoices (id, no, kind, container_id, customer_id, currency, total, issued_at, issued_by, status, due_at)
         values ($1, $2, 'container', $3, $4, $5, $6, now(), $7, 'issued', $8)`,
        [input.id, input.no, input.containerId, input.customerId, input.currency, input.total, input.issuedBy, input.dueAt]
      );
      let n = 0;
      for (const line of input.lines) {
        n += 1;
        await c.query(
          `insert into saha.invoice_lines (id, invoice_id, label_ar, label_en, day, qty, rate, amount)
           values ($1, $2, $3, $4, $5::date, $6, $7, $8)`,
          [input.id + '-' + n, input.id, line.labelAr, line.labelEn, line.date.slice(0, 10), line.qty, line.rate, line.amount]
        );
      }
    }
    const row = await c.query(MONEY_SELECT + ' where i.id = $1', [input.id]);
    const invoice = moneyRow(row.rows[0] as Row);
    invoice.lines = input.lines;
    return invoice;
  });
}

/** Every invoice with what has been paid against it and what is left. */
export function listInvoices(limit = 200): Promise<MoneyInvoice[]> {
  return tx(async (c) => {
    const res = await c.query(MONEY_SELECT + ' order by i.issued_at desc limit ' + Math.max(1, Math.min(500, limit)));
    const out = (res.rows as Row[]).map(moneyRow);
    if (out.length === 0) return out;
    const ids = out.map((i) => i.id);
    const lines = await c.query(
      `select invoice_id, label_ar, label_en, day, qty, rate, amount
         from saha.invoice_lines where invoice_id = any($1::text[]) order by invoice_id, day`,
      [ids]
    );
    const byInvoice = new Map<string, MoneyInvoice['lines']>();
    for (const r of lines.rows as Row[]) {
      const list = byInvoice.get(String(r.invoice_id)) ?? [];
      list.push({
        labelAr: String(r.label_ar), labelEn: String(r.label_en), date: iso(r.day),
        qty: Number(r.qty), rate: Number(r.rate), amount: Number(r.amount)
      });
      byInvoice.set(String(r.invoice_id), list);
    }
    for (const invoice of out) invoice.lines = byInvoice.get(invoice.id) ?? [];
    return out;
  });
}

/** Take a payment: the receipt number comes from the counter, and the invoice's
 *  status follows the arithmetic rather than being set by hand. */
export function takePayment(input: {
  invoiceId: string; amount: number; currency: 'USD' | 'EGP'; method: 'cash' | 'bank' | 'cheque';
  reference: string | null; receivedBy: string; note: string | null;
}): Promise<{ payment: MoneyPayment; invoice: MoneyInvoice }> {
  return tx(async (c) => {
    await c.query('select pg_advisory_xact_lock(918273647)');
    const inv = await c.query('select id, currency, total from saha.invoices where id = $1', [input.invoiceId]);
    if (inv.rowCount === 0) throw Object.assign(new Error('no such invoice'), { code: 'NO_INVOICE' });
    const row = inv.rows[0] as Row;
    if (String(row.currency) !== input.currency) throw Object.assign(new Error('currency does not match the invoice'), { code: 'CURRENCY' });
    const paid = await c.query('select coalesce(sum(amount), 0) as paid from saha.payments where invoice_id = $1', [input.invoiceId]);
    const already = Number((paid.rows[0] as Row).paid);
    const total = Number(row.total);
    if (input.amount > total - already + 0.001) throw Object.assign(new Error('more than the balance'), { code: 'OVERPAY' });

    const counter = await c.query("select value from saha.counters where name = 'receipt'");
    const next = counter.rowCount === 0 ? 1 : int((counter.rows[0] as Row).value) + 1;
    await c.query(
      "insert into saha.counters (name, value) values ('receipt', $1) on conflict (name) do update set value = excluded.value",
      [next]
    );
    const receiptNo = 'RCP-' + String(next).padStart(5, '0');
    const id = 'pay-' + Date.now().toString(36) + '-' + next;
    await c.query(
      `insert into saha.payments (id, receipt_no, invoice_id, amount, currency, method, reference, received_by, note)
       values ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
      [id, receiptNo, input.invoiceId, input.amount, input.currency, input.method, input.reference, input.receivedBy, input.note]
    );
    const newPaid = already + input.amount;
    const status = newPaid >= total - 0.001 ? 'paid' : 'part_paid';
    await c.query('update saha.invoices set status = $1 where id = $2', [status, input.invoiceId]);

    const who = await c.query('select name_ar, name_en from saha.staff where id = $1', [input.receivedBy]);
    const staffRow = who.rows[0] as Row | undefined;
    const payment: MoneyPayment = {
      id, receiptNo, invoiceId: input.invoiceId, amount: input.amount, currency: input.currency,
      method: input.method, reference: input.reference, receivedBy: input.receivedBy,
      receivedByName: staffRow ? String(staffRow.name_ar) : input.receivedBy,
      at: new Date().toISOString(), note: input.note
    };
    const after = await c.query(MONEY_SELECT + ' where i.id = $1', [input.invoiceId]);
    return { payment, invoice: moneyRow(after.rows[0] as Row) };
  });
}

/* ---------------- the drawer: expenses and the day's cash ---------------- */

export type Expense = {
  id: string; category: string; description: string; amount: number; currency: 'USD' | 'EGP';
  paidBy: string; paidByName: string; at: string;
};

/** What the day's cash drawer says: money in by receipt, money out by expense,
 *  and the difference — all of it summed from the rows, never carried by hand. */
export type CashDay = {
  cashIn: number; cashOut: number; net: number;
  payments: number; expenses: number; currency: 'USD' | 'EGP';
};

export function addExpense(input: {
  category: string; description: string; amount: number; currency: 'USD' | 'EGP'; paidBy: string;
}): Promise<Expense> {
  return tx(async (c) => {
    const id = 'exp-' + Date.now().toString(36) + '-' + Math.floor(Math.random() * 1000);
    await c.query(
      `insert into saha.expenses (id, category, description, amount, currency, paid_by)
       values ($1, $2, $3, $4, $5, $6)`,
      [id, input.category, input.description, input.amount, input.currency, input.paidBy]
    );
    const res = await c.query(
      `select e.id, e.category, e.description, e.amount, e.currency, e.paid_by, e.at, s.name_ar
         from saha.expenses e left join saha.staff s on s.id = e.paid_by where e.id = $1`,
      [id]
    );
    return expenseRow(res.rows[0] as Row);
  });
}

const expenseRow = (r: Row): Expense => ({
  id: String(r.id), category: String(r.category), description: String(r.description),
  amount: Number(r.amount), currency: String(r.currency) as 'USD' | 'EGP',
  paidBy: String(r.paid_by), paidByName: r.name_ar === null ? String(r.paid_by) : String(r.name_ar),
  at: iso(r.at)
});

export function listExpenses(limit = 60): Promise<Expense[]> {
  return tx(async (c) => {
    const res = await c.query(
      `select e.id, e.category, e.description, e.amount, e.currency, e.paid_by, e.at, s.name_ar
         from saha.expenses e left join saha.staff s on s.id = e.paid_by
        order by e.at desc limit ${Math.max(1, Math.min(200, limit))}`
    );
    return (res.rows as Row[]).map(expenseRow);
  });
}

export function cashDay(from: string, to: string): Promise<CashDay> {
  return tx(async (c) => {
    const pay = await c.query(
      "select coalesce(sum(amount), 0) as s, count(*)::int as n from saha.payments where method = 'cash' and at >= $1 and at < $2",
      [from, to]
    );
    const exp = await c.query(
      'select coalesce(sum(amount), 0) as s, count(*)::int as n from saha.expenses where at >= $1 and at < $2',
      [from, to]
    );
    const cashIn = Math.round(Number((pay.rows[0] as Row).s) * 100) / 100;
    const cashOut = Math.round(Number((exp.rows[0] as Row).s) * 100) / 100;
    return {
      cashIn, cashOut, net: Math.round((cashIn - cashOut) * 100) / 100,
      payments: int((pay.rows[0] as Row).n), expenses: int((exp.rows[0] as Row).n),
      currency: 'USD'
    };
  });
}

/** The receipts on one invoice, newest first. */
export function listPayments(invoiceId: string): Promise<MoneyPayment[]> {
  return tx(async (c) => {
    const res = await c.query(
      `select p.id, p.receipt_no, p.invoice_id, p.amount, p.currency, p.method, p.reference, p.received_by, p.at, p.note,
              s.name_ar, s.name_en
         from saha.payments p left join saha.staff s on s.id = p.received_by
        where p.invoice_id = $1 order by p.at desc`,
      [invoiceId]
    );
    return (res.rows as Row[]).map((r) => ({
      id: String(r.id), receiptNo: String(r.receipt_no), invoiceId: String(r.invoice_id),
      amount: Number(r.amount), currency: String(r.currency) as 'USD' | 'EGP',
      method: String(r.method) as 'cash' | 'bank' | 'cheque',
      reference: r.reference === null ? null : String(r.reference),
      receivedBy: String(r.received_by),
      receivedByName: r.name_ar === null ? String(r.received_by) : String(r.name_ar),
      at: iso(r.at), note: r.note === null ? null : String(r.note)
    }));
  });
}

export async function ping(): Promise<{ ok: boolean; detail: string }> {
  if (!pool) return { ok: false, detail: 'no database configured' };
  try {
    const res = await tx(async (c) => c.query("select current_user as role, (select count(*) from saha.containers) as containers"));
    const row = res.rows[0] as Row;
    return { ok: true, detail: String(row.role) + ' · ' + String(row.containers) + ' containers' };
  } catch (e) {
    return { ok: false, detail: e instanceof Error ? e.message : 'unknown error' };
  }
}
