# Port Gate — truck check-in and booking reconciliation

**Live demo:** https://port-gate-five.vercel.app

A working demo of a container-terminal gate: the guard checks a truck in against its booking, the
system compares the plate, the container and the weight, and anything that does not match becomes an
exception the supervisor decides. Everything is bilingual Arabic/English with the layout direction
flipping, and the whole flow runs on invented demo data with no external services.
Do not enter real phone numbers, driver IDs or shipment details. A signed waiting statement shows
only the trip and billing details the haulier needs.
![Dashboard](docs/screenshots/375/dashboard-light.png)

## What it does

| Screen | Who | What it answers |
| --- | --- | --- |
| حجوزات اليوم / Today's bookings | guard, supervisor, manager | which trucks are expected, what state each one is in |
| تسجيل وصول / Arrival check-in | guard | does this truck match its booking, and if not, why |
| الاستثناءات / Exceptions | supervisor | what is blocked, what the difference is, approve or reject |
| الملفات الجمركية / Customs files | supervisor, manager | where a shipment is standing and what is missing |
| لوحة التشغيل / Dashboard | manager | the shift in numbers, from the same bookings |
| التقارير / Reports | supervisor, manager | entries by hour, exceptions by reason |
| الحساب / Account | every role | own details, language, notification preferences, password |
| احجز ميعاد / Book a gate slot | carrier | the shipping office books its own slot from the gate's real capacity |
| الإيراد والاستخدام / Revenue and utilisation | supervisor, manager | what the shift earned and how full each lane ran |
| لوحة البوابة / Gate board | guard, supervisor, manager | each lane live, plus the trucks that missed their slot |

The waiting clock is the differentiator: a truck that waits past the grace period turns into money at
the company's hourly rate, and the trip page produces a statement you can send.

## Screens

Every capture is 375 px wide, taken from the seeded demo workspace with no real data, in both themes.

| Screen | What it shows |
| --- | --- |
| ![Dashboard](docs/screenshots/375/dashboard-light.png) | **لوحة التشغيل / Dashboard** — the shift in numbers: expected against entered, exceptions by reason, the busiest hours. |
| ![Revenue](docs/screenshots/375/analytics-light.png) | **الإيراد والاستخدام / Revenue and utilisation** — what the shift earned from waiting charges and gate fees, and each lane against its day capacity. |
| ![Bookings](docs/screenshots/375/bookings-light.png) | **حجوزات اليوم / Today's bookings** — every truck expected today, its state, and whether its cargo is released. |
| ![Check-in](docs/screenshots/375/checkin-light.png) | **تسجيل وصول / Arrival check-in** — the guard's list; a truck whose customs file is held shows it before the guard opens the trip. |
| ![Exceptions](docs/screenshots/375/exceptions-light.png) | **الاستثناءات / Exceptions** — the supervisor's queue with the evidence photo and one tap to approve or refuse. |
| ![Gate board](docs/screenshots/375/gate-board-light.png) | **لوحة البوابة / Gate board** — each lane live, and the trucks that missed their slot. |
| ![Customs](docs/screenshots/375/customs-light.png) | **الملفات الجمركية / Customs files** — one file per shipment: where it stands and what is still missing. |
| ![Book a slot](docs/screenshots/375/book-slot-light.png) | **احجز ميعاد / Book a gate slot** — the shipping office books its own slot from the gate's real capacity, per lane and per service. |
| ![Sign in](docs/screenshots/375/login-light.png) | **تسجيل الدخول / Sign in** — the demo accounts are one tap away. |

Dark theme, same screens:

| | | |
| --- | --- | --- |
| ![Dashboard, dark](docs/screenshots/375/dashboard-dark.png) | ![Exceptions, dark](docs/screenshots/375/exceptions-dark.png) | ![Book a slot, dark](docs/screenshots/375/book-slot-dark.png) |

## Run it

```bash
npm ci
npm run build        # client bundle, server renderer and compiled API
npm start            # http://localhost:3000
```

Demo accounts (password `gate2026` for all four):

Sign in with the email address; every demo account uses the password `gate2026`.

| Email | Role |
| --- | --- |
| `guard@portgate.demo` | gate guard |
| `supervisor@portgate.demo` | shift supervisor |
| `manager@portgate.demo` | operations manager |
| `carrier@portgate.demo` | carrier booking desk (Demo Carrier 06) |

Environment:

| Variable | Default | Meaning |
| --- | --- | --- |
| `PORT` | `3000` | HTTP port |
| `PG_GUARD_PASSWORD` | `gate2026` | seed password for the guard |
| `PG_SUPERVISOR_PASSWORD` | `gate2026` | seed password for the supervisor |
| `PG_MANAGER_PASSWORD` | `gate2026` | seed password for the manager |
| `PG_CARRIER_PASSWORD` | `gate2026` | seed password for the carrier desk |
| `PG_API_KEY` | `pg_demo_key_2026` | bearer key for the read-only `/api/v1` endpoints |
| `PG_TOKEN_SECRET` | random per boot | signing secret for sessions and trip links; **required on Vercel**, otherwise every cold start signs people out |
| `PG_PUBLIC_URL` | request host | absolute base URL for canonical links and `og:image` |
| `PG_HTTPS` | on when `NODE_ENV=production` | forces the HSTS header when TLS ends in front of the app |
| `PG_KV_URL` | unset (in-memory store) | base URL of an Upstash Redis database, e.g. `https://eu1-xxxx.upstash.io` |
| `PG_KV_TOKEN` | unset (in-memory store) | token for that database; set both and every instance shares one demo |

Docker:

```bash
docker build -t port-gate .
docker run -p 3000:3000 port-gate
```

The build produces two artefacts: the browser bundle in `dist/` and the server renderer in
`dist-ssr/`. The server renders the dashboard for its first paint and hydrates it in the browser.

## Deploy on Vercel

The Express app runs as one serverless function, so the API, the server render and the per-route
meta all work in production, not just locally:

- `api/index.ts` points to the compiled Express app in `dist-server/`; the app only calls `app.listen` when it is not on
  Vercel.
- `vercel.json` builds the client and the server bundle, serves `dist/` as static assets and rewrites
  the API plus every app route to the function. `includeFiles` ships `dist/` and `dist-ssr/` with the
  function so the renderer and the HTML shell are there at run time.
- Sessions are **stateless**: the cookie is an HMAC-signed payload, verified on every request, so a
  cold start or a second instance does not log anyone out. Set `PG_TOKEN_SECRET` in the project's
  environment variables; without it the secret is generated per instance and sign-ins do not survive.

**Where the demo's state lives.** With `PG_KV_URL` and `PG_KV_TOKEN` set, the store is shared through
Upstash Redis's REST API: one key per record, a version stamp the other instances poll, and booking and
audit numbers from the store's own counters. A carrier's booking is then still there when the guard asks
for it, even though Vercel answered the two requests from different instances. Without those two
variables the store is this process's memory, seeded on boot: fine for a clone, wrong behind serverless.

Three rules keep the shared demo honest:

- **A write the app reports is already stored.** A request that changed something waits for its record
  before it answers, and the version stamp goes up only after the record lands, so an instance that
  reloads cannot find it missing.
- **Numbers come from the store.** Two carriers booking on two instances at the same moment used to get
  the same reference and one truck's booking overwrote the other's; the reference counter is shared now.
- **A reset clears the demo it was showing.** The manager's reset puts the seed back, drops every
  attachment and its file, and stamps a new epoch: a record from the cleared demo cannot come back, even
  from a request that was already in flight.

## Stack

- **React 18 + TypeScript + Vite** for the client, lazy routes, no UI framework.
- **Node 22 + Express** for the API, sessions, uploads and the server render.
- **In-memory store** with secondary indexes (`byId`, `byRef`, `byPlate`, `byStatus`, `byGate`), seeded
  with 45 bookings, real Egyptian plates, ISO 6346 containers and Egyptian companies and drivers, and
  shared through Upstash when the two `PG_KV_*` variables are set.
- **No database in the demo** on purpose: anyone can clone and run it. See the production path for the
  Postgres model.

## Security

- Passwords hashed with **scrypt** (`N=16384, r=8, p=1`, per-password salt), constant-time comparison.
- Sessions in an HttpOnly cookie with an 8-hour server-side TTL, role checks on every route (not in the client).
- Per-trip public links are **HMAC-SHA256 signed tokens** that expire after 14 days; a tampered signature or an expired link fails.
- **Rate limits**: login 5 per 5 minutes, general API 600/min, public endpoints 120/min, `/api/v1` 60/min.
- Uploads accepted by **magic bytes**, not by extension or the client's content type: 8 MB per attachment, 5 at a time, 2 MB for an avatar.
- **CSP with a per-request nonce** for the server-rendered boot payload, plus HSTS, `nosniff`,
  `frame-ancestors 'none'`, no `unsafe-inline` scripts.
- **Tamper-evident audit trail**: SHA-256 hash chain over every action; `GET /api/audit` returns the entries and the result of re-walking the chain.
- Validation returns stable error codes (`invalid_phone`, `wrong_password`, …) instead of free text.

## Measured, not claimed

Lighthouse, production build, local Chrome, desktop form factor with simulated throttling
(1.6 Mbps, 150 ms RTT, 4× CPU) — the same profile used before the optimisation pass:

| Page | Performance | Accessibility | Best practices | SEO | LCP | TBT | CLS |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `/dashboard` | 82 | 96 | 96 | 66 | 2.13 s | 63 ms | 0.001 |
| `/checkin` | 80 | 94 | 100 | 66 | 2.27 s | 38 ms | 0.02 |
| `/docs` | 81 | 94 | 96 | 100 | 2.41 s | 58 ms | 0.02 |

What got it there: the stylesheet inlined into the HTML, a painted per-route shell, fonts cut from
264 KB to 131 KB, the dashboard server-rendered and hydrated, route chunks preloaded, and a fix for a
translation function that was rebuilt every render and made screens refetch on each parent render.

## Internationalisation and accessibility

- 400+ keys, both languages authored rather than machine-translated, one term per concept.
- `dir` and `lang` switch on the document; layout, icons and keyboard arrows follow the direction.
- Skip link, landmarks, focus-visible outlines, dialogs with a focus trap and Escape, tabs with roving
  focus and arrow keys, live regions for notifications, `aria-current` on navigation.
- Tables become labelled stacked cards below 760 px, so no column hides behind a horizontal scroll.

## Tests

```bash
npm test        # node --test, 30 tests
```

They cover the shared store against a stand-in for Upstash (the seed written once, two instances
allocating different numbers, a flushed write already stored, a reset dropping its attachments, and a
record from before a reset being dropped), the plate comparison (Arabic-Indic digits, spacing, letter variants), the weight tolerance
at exactly the 5 % edge, the driver-mismatch reason, the outside-window case, waiting money after the
grace period, scrypt hashing and salting, signed tokens rejecting a flipped signature, a wrong secret
and an expiry, upload sniffing by magic bytes, filename sanitising, the audit chain catching an edited
record, and the customs file refusing release while a document is missing.

CI (`.github/workflows/ci.yml`) runs typecheck, tests and both builds on every push.

## API

Session cookie auth unless noted. Errors are `{ error, message }` with a stable code.

```
POST /api/auth/login              {email,password} → {user}
POST /api/auth/logout
GET  /api/auth/me                 → {user|null}

GET  /api/bookings?q=&status=&gate=&page=&pageSize=
GET  /api/bookings/:id            → {booking}
GET  /api/bookings/:id/timeline
POST /api/bookings/:id/preview    {plate,container,driverId,weightKg} → checks + verdict
POST /api/bookings/:id/checkin    creates the check-in and the comparison
POST /api/checkins/:id/permit     issues the permit
POST /api/checkins/:id/escalate   {reason} raises an exception
POST /api/exceptions/:bookingId/decision  {decision,note}
GET  /api/customs  /api/customs/:ref
POST /api/customs/:ref/doc        {key} receive a document
POST /api/customs/:ref/release    refuses while a document is missing
GET  /api/dashboard  /api/reports  /api/queue  /api/appointments  /api/audit
GET  /api/notifications  POST /api/notifications/:id/read  POST /api/notifications/read-all
GET  /api/profile  PUT /api/profile  POST /api/profile/password  POST /api/profile/avatar
GET  /api/public/trip/:token      signed, expiring, no session
GET  /api/public/trip/:token/qr.svg
GET  /api/trips/:ref/statement    printable waiting statement
GET  /api/exceptions  /api/queue  /api/appointments
POST /api/appointments/:id/window  {from,to}
POST /api/bookings/:id/attachments  multipart, 8 MB, 5 files
GET  /api/files/:id               DELETE /api/attachments/:id
POST /api/customs/:ref/amend      {note}
GET  /api/docs/config             what the docs screen shows
GET  /api/v1/trips                Authorization: Bearer <PG_API_KEY>, read-only

GET  /api/carrier/slots?date=     the gate's slot grid: lanes, half-hour slots, capacity per service
GET  /api/carrier/bookings        the carrier's own trips
POST /api/carrier/book            {date,gate,from,plate,container,service,driverName,driverId,driverPhone,weightKg}
GET  /api/analytics?date=         revenue from waiting and gate fees, per-lane utilisation
GET  /api/escalations             trucks past their slot, two levels
POST /api/escalations/:ref/ack    the supervisor clears one
POST /api/demo/reset              manager only: put the seeded shift back
```

Example:

```bash
curl -s -c jar -X POST localhost:3000/api/auth/login \
  -H 'content-type: application/json' -d '{"email":"guard@portgate.demo","password":"gate2026"}'
curl -s -b jar -X POST localhost:3000/api/bookings/BK-1133/preview \
  -H 'content-type: application/json' \
  -d '{"plate":"ر س ص 9928","container":"HLXU2478304","driverId":"29100000009503","weightKg":22350}'
```

## Technical decisions

- **Server render without a framework.** The dashboard is the first screen a manager opens, so it is
  rendered on the server and hydrated with the same payload (`window.__BOOT__`), guarded by a CSP
  nonce. Screens are lazy in the browser build and static in the server build through two registries
  and a Vite alias, so `React.lazy` never suspends inside `renderToString`.
- **In-memory store with indexes.** Search, filter and pagination run on the server, so the client never
  holds the whole table. The store is a module boundary, which is what makes the Prisma swap small.
- **Money from the clock.** Waiting is computed from the check-in time against the appointment window,
  with the grace period configurable per manager, and billed at the company rate.
- **Notifications derived from state.** Entries are keyed by event, so a re-sync cannot duplicate them
  and the badge cannot disagree with the data.
- **Nothing faked that matters.** No OCR, plate reading, weighbridge, RFID or customs-authority
  integration is pretended; the release status is a modelled field, and the customs file is a modelled
  workflow with real documents, steps and decisions.

## Production path (Next.js App Router)

The demo is deliberately a Vite SPA with an Express API so it runs with one command and no database.
The production shape is Next.js App Router with Postgres, and the move is mechanical:

1. `app/(gate)/dashboard/page.tsx` becomes a server component that queries Prisma directly; the client
   parts stay as client components. The hand-written SSR pass here disappears, replaced by streaming.
2. Route handlers under `app/api/**` replace the Express routes; the validation and error codes move
   as they are.
3. `middleware.ts` handles the session cookie and role gates before rendering, instead of after.
4. Server actions replace the POST/PUT calls for check-in, decisions and customs release.
5. Images and documents go to object storage; uploads keep the magic-byte check server-side.
6. What it buys: no client-side data waterfall, per-route streaming, and Lighthouse performance in the
   90s without hand-tuning the boot payload.

Prisma model (target shape, eight tables):

```prisma
model User {
  id           String   @id @default(cuid())
  username     String   @unique
  role         Role
  nameAr       String
  nameEn       String
  phone        String?
  lang         String   @default("ar")
  avatarUrl    String?
  passwordHash String
  shift        String?
  gate         String?
  graceMinutes Int?
  hourlyRate   Decimal? @db.Decimal(10, 2)
  notify       Json     @default("{}")
  createdAt    DateTime @default(now())
}

model Booking {
  id              String    @id @default(cuid())
  ref             String    @unique
  plate           String
  container       String
  driverId        String
  companyAr       String
  companyEn       String
  expectedWeight  Int
  hourlyRate      Decimal   @db.Decimal(10, 2)
  gate            String
  status          BookingStatus @default(expected)
  windowFrom      DateTime
  windowTo        DateTime
  createdAt       DateTime  @default(now())
  checkin         Checkin?
  attachments     Attachment[]
  customsFile     CustomsFile?
  @@index([status, windowFrom])
}

model Checkin {
  id         String   @id @default(cuid())
  bookingId  String   @unique
  booking    Booking  @relation(fields: [bookingId], references: [id])
  plate      String
  container  String
  weightKg   Int
  verdict    String
  checks     Json
  reason     String?
  decision   String?
  decidedBy  String?
  permitNo   String?
  at         DateTime @default(now())
  permitAt   DateTime?
}

model Attachment {
  id        String  @id @default(cuid())
  bookingId String
  booking   Booking @relation(fields: [bookingId], references: [id])
  stage     String
  filename  String
  mimeType  String
  bytes     Int
  blobUrl   String
  at        DateTime @default(now())
}

model CustomsFile {
  id            String   @id @default(cuid())
  bookingId     String   @unique
  booking       Booking  @relation(fields: [bookingId], references: [id])
  declarationNo String
  ucr           String
  importerAr    String
  importerEn    String
  brokerAr      String
  brokerEn      String
  hsCode        String
  releasedAt    DateTime?
  documents     Json
  steps         Json
}

model Notification {
  id        String   @id @default(cuid())
  kind      String
  ref       String
  bookingId String?
  roles     String[]
  at        DateTime @default(now())
  reads     NotificationRead[]
  @@index([at])
}

model NotificationRead {
  notificationId String
  username       String
  at             DateTime @default(now())
  @@id([notificationId, username])
}

model AuditEntry {
  id      String   @id @default(cuid())
  seq     Int      @unique
  at      DateTime @default(now())
  actor   String
  action  String
  subject String
  detail  Json?
  hash    String
  prevHash String?
}

enum Role { guard supervisor manager }
enum BookingStatus { expected checked_in permitted exception rejected }
```

Migration path: `npx prisma migrate dev --name init` from this schema, then `npx prisma db seed` with the
same seed module (`server/seed.ts`) rewritten to insert through Prisma. Environment:

```
DATABASE_URL=postgresql://user:pass@host:5432/portgate?schema=public
DIRECT_URL=postgresql://user:pass@host:5432/portgate?schema=public
SESSION_SECRET=<32+ random bytes>
PUBLIC_BASE_URL=https://<your-domain>
STORAGE_BUCKET=<object storage bucket>
STORAGE_KEY=<access key>
STORAGE_SECRET=<secret>
```

## Icons and social card

The mark and the social card live in `web/public`: `icon.svg`, `favicon.ico`, `favicon.svg`,
`apple-touch-icon.png`, `icon-192.png`, `icon-512.png`, `icon-maskable-512.png`, `manifest.webmanifest`
and `og.png` (1200x630). Every page carries the icon links, the manifest, `og:title`, `og:description`,
`og:image` with width, height and alt, and `twitter:card summary_large_image`.

![Social card](web/public/og.png)

## Not built

- No real OCR, weighbridge, RFID or customs-authority integration, by design.
- No hosted URL yet; deployment needs the owner's Vercel account.
- The dashboard's per-company waiting-cost and aging widgets are not in this cut.

## Licence

MIT, see [LICENSE](LICENSE).
