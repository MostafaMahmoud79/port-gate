# ساحة — Container yard operations

**Live demo:** https://port-gate-five.vercel.app

A working container-yard system: vessel calls and their manifests, one file per container, the storage
clock that turns days in the yard into money, gate release with a delivery note, vessel services billed
separately, Arabic invoices, the people who do the work, and an audit trail that chains every move.
Arabic and English with the layout direction flipping, on a phone first, with invented demo data.

Demo accounts (password `yard2026`):

| Account | Role | Can |
| --- | --- | --- |
| `manager@yard.demo` | Operations manager | everything, including the tariff and the people directory |
| `supervisor@yard.demo` | Shift supervisor | release boxes, move boxes, read reports |
| `clerk@yard.demo` | Gate clerk | record moves, release at the gate, import manifests |
| `accountant@yard.demo` | Yard accountant | read the money, change nothing |

## What it does

| Screen | What it answers |
| --- | --- |
| اللوحة / Dashboard | boxes in the yard, boxes past their free days, this month's revenue, today's moves, with the 14-day trend drawn |
| الحاويات / Containers | every box: size, line, customer, slot, days in the yard, what it owes |
| ملف الحاوية / Container file | the box's details, its storage clock, its day-by-day invoice, its moves with the person who made each one, photos, and a QR that opens its state |
| الساحة / Yard | block by block, row by row, tier by tier: what is standing where, and how full each block is |
| البوابة / Gate | pick the box, name who releases it and who takes it, record its condition, issue the delivery note |
| المراكب / Vessels | each call: agent, berth, arrival, manifest, and the services billed to the vessel (pilotage, towage, mooring, lashing) |
| الخريطة / Map | the yard drawn in 3D (three.js) with the ships at their berths, the trucks on the lanes and the blocks as stacks; the SVG map is the fallback when WebGL is unavailable |
| المخازن / Warehouses | every warehouse with its area, capacity, responsible person, what it holds now, and every load in and out against a document and a person |
| الأفراد / People | all twenty positions on a yard with what each may record, plus what every person did today and how they are paid |
| التقارير / Reports | idle boxes, overdue boxes, occupancy, output per person, exported to Excel |
| استيراد البيان / Import manifest | upload a vessel manifest from Excel, review every row, then save |
| سجل الحركة / Audit | every move on a box, a call or the tariff, each record chained to the hash before it |
| الإعدادات / Settings | the tariff (free days, 20ft and 40ft daily rate, DG and out-of-gauge multipliers), your account, the demo reset |

## The storage clock

The product's arithmetic lives in one place (`server/yard.ts`): from the day the box hit the quay to
the day it leaves the gate, the first *free days* cost nothing and every day after is charged at the
box's own rate. A 20ft box pays less than a 40ft box, dangerous goods carry a multiplier, and
out-of-gauge carries another. The seeded tariff is the published Alexandria and El Dekheila one
(5 free days, then USD 10 a day for 20ft and USD 20 for 40ft), and every rate is editable per yard
because the tariff changes and each yard has its own contract terms.

## Stack

TypeScript everywhere, no `any`. React with a server render for the first paint, an Express API,
signed stateless sessions, server-side permission checks, rate limits, scrypt password hashing,
a tamper-evident audit chain, and a PWA with an offline notice. Data is held in memory and, when
`PG_KV_URL` and `PG_KV_TOKEN` are set, persisted to a free Upstash Redis so it survives a cold start.
Deployed on Vercel's free tier.

```bash
npm ci
npm run dev      # http://localhost:3000
npm test         # the storage clock, invoices, the seed
npm run build
```

## Notes

Everything here is invented demo data: vessel names, container numbers and customers are not real.
