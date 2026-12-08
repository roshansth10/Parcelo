# Parcelo — Multi-Tenant Courier & Logistics Management SaaS

**Parcelo** is an enterprise-oriented, reusable, multi-tenant Courier Management System engineered by **DX Creative Studio**. Each courier business operates in an isolated workspace with configurable branding, branches, role-based staff accounts, domestic & international booking workflows, dispatch manifests, last-mile proof of delivery (POD), and a dynamically branded public tracking & pickup portal.

---

## Scope & Implemented Modules (Stages 1–3)

### Implemented in Stages 1–3 (Current Build)
- **Multi-Tenant Isolation**: Shared-schema PostgreSQL isolation enforced via a Prisma `$extends` tenant client (`getTenantDb(companyId)`), server-side foreign-key validation, and automated cross-tenant Vitest tests.
- **Authentication & RBAC**: Custom database-backed `httpOnly` sessions (`parcelo_session`, SHA-256 hashed at rest, 7-day TTL), `bcryptjs` (cost 12) password hashing, session revocation on password reset / user deactivation / tenant suspension, 8 system roles (`SUPER_ADMIN`, `COMPANY_ADMIN`, `BRANCH_MANAGER`, `BOOKING_STAFF`, `DISPATCH_STAFF`, `DELIVERY_AGENT`, `ACCOUNTANT`, `CUSTOMER`), branch-scoped data visibility, and per-employee permission overrides.
- **Public Company Sign-up (`/signup`)**: Responsive registration creates a company workspace, its first `COMPANY_ADMIN`, default HQ branch, settings, services, and rates in one database transaction. Passwords are hashed, duplicate emails are rejected, and successful registration redirects to sign-in.
- **Operational Dashboard (`/dashboard`)**: Live database-derived KPIs, timezone-aware daily/weekly/monthly shipment & revenue trends, domestic vs. international breakdown, status distribution, branch performance, recent shipments, and operational activity feed.
- **Shipment Booking & Management (`/shipments`, `/international`)**: 5-section booking & edit form with customer autocomplete, server-side integer minor-unit rate calculation, atomic sequence-based tracking number generation, customs declarations & HS-code line items, document/photo uploads, CSV & Excel (`exceljs`) exports, printable receipts with QR codes, and printable 4×6 Code128 shipping labels.
- **Tracking & Public Portal (`/tracking`, `/c/[slug]`)**: Internal single & batch status updates governed by configurable per-company transition workflows; dynamically branded public customer portal (`/c/[slug]`, `/c/[slug]/track`, `/c/[slug]/pickup`) with strict zero-PII public tracking DTOs and honeypot + rate-limited pickup booking requests.
- **Pickup Bookings (`/bookings`)**: Manage public pickup requests, assign staff, and convert pickups directly into prefilled shipment bookings.
- **Customer Self-View (`/my`)**: Authenticated customer portal displaying only the customer's own shipments, public-safe timelines, documents, and printable receipts.
- **Network & People (`/customers`, `/branches`, `/employees`, `/partners`)**: Customer profiles with configurable duplicate detection, branch & hub management with transfer histories, employee lifecycle & permission overrides, and courier partner management with AES-256-GCM encrypted API credentials and explicit manual-tracking fallback notices.
- **Dispatch & Delivery Operations (`/dispatch`, `/delivery`, `/agent`)**: Inter-branch transfer and partner handover manifests with hub receipt verification; delivery assignment board with agent workload tracking; dedicated mobile-first delivery agent app (`/agent`) with touch-friendly controls, camera photo upload, HTML5 canvas recipient signature capture, and cash-on-delivery (COD) payment recording.
- **Workspace Settings & Super Admin Platform (`/settings`, `/platform`)**: Live theme & branding customization, tracking format builder, service type CRUD, interactive status workflow editor with reachability validation, session management, and Super Admin multi-tenant provisioning.

### Planned Next Stages (Stages 4–5 Roadmap)
The database schema already includes normalized models (`Invoice`, `InvoiceLine`, `Expense`, `Notification`, `ShippingRate`) for Stage 4/5 expansion:
- Dedicated Shipping Rate Management UI (weight bands, zone matrices, contract customer rates)
- Automated Invoicing, Credit Account Billing, Expense Ledger & Financial Reports
- Email / SMS / WhatsApp Notification Providers (e.g., Resend/Postmark, Twilio)
- External Carrier Live Tracking Webhook/API Adapters

---

## Technology Stack

- **Framework**: Next.js 15 (App Router), React 19, TypeScript 5
- **Styling & UI**: Tailwind CSS v4, Radix UI / `shadcn/ui`, Lucide Icons, Recharts, `next-themes`
- **Database & ORM**: PostgreSQL 18, Prisma ORM v6
- **Validation & Forms**: Zod v3, React Hook Form
- **Utilities**: `exceljs` (XLSX export), `qrcode`, `jsbarcode`, `date-fns` / `date-fns-tz`
- **Testing**: Vitest (unit & real-PostgreSQL integration suites)

---

## Prerequisites & Local Setup

1. **Node.js** `>= 22` (tested on Node 24.x) and **npm**
2. **PostgreSQL** running locally on port `5432`

### 1. Database & User Setup (pgAdmin or `psql`)

Create the database and application role:

```sql
CREATE USER courier_app WITH PASSWORD 'YOUR_STRONG_PASSWORD';
CREATE DATABASE courier_cms OWNER courier_app;
\c courier_cms
GRANT ALL ON SCHEMA public TO courier_app;
```

### 2. Environment Variables

Copy `.env.example` to `.env` inside `parcelo/`:

```env
DATABASE_URL="postgresql://courier_app:YOUR_URL_ENCODED_PASSWORD@localhost:5432/courier_cms?schema=public"
DIRECT_URL="postgresql://courier_app:YOUR_URL_ENCODED_PASSWORD@localhost:5432/courier_cms?schema=public"
APP_URL="http://localhost:3000"
APP_ENCRYPTION_KEY="<32-byte-random-base64-key>"
STORAGE_PROVIDER="local"
STORAGE_DIR="./storage/uploads"
BLOB_READ_WRITE_TOKEN=""
BLOB_ACCESS="private"
```

Generate a fresh 32-byte base64 key for `APP_ENCRYPTION_KEY`:

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"
```

*(URL-encode special characters in `DATABASE_URL` passwords, e.g. `@` → `%40`, `#` → `%23`.)*

### 3. Install Dependencies

```bash
cd parcelo
npm install
```

### 4. Database Migrations (No-Shadow-DB Workflow)

Because `courier_app` follows least-privilege principles without `CREATEDB` rights, migrations are generated with `prisma migrate diff` and applied via `prisma migrate deploy`:

```bash
# Apply existing migrations & generate Prisma Client
npx prisma migrate deploy
npx prisma generate
```

To author a new schema migration later without a shadow database:

```bash
npx prisma migrate diff \
  --from-schema-datasource prisma/schema.prisma \
  --to-schema-datamodel prisma/schema.prisma \
  --script -o prisma/migrations/<YYYYMMDDHHMMSS>_<name>/migration.sql

npx prisma migrate deploy
npx prisma generate
```

### 5. Seed Demo Data

```bash
npm run db:seed
```

*(Note: `prisma/seed.ts` refuses to run if `NODE_ENV=production`.)*

### 6. Start Development Server

```bash
npm run dev
```

Open `http://localhost:3000`.

---

## Demo Accounts (Development Seed)

All seeded demo accounts share the password: **`Demo@12345`**

| Role | Email | Workspace / Scope | Landing Route |
| :--- | :--- | :--- | :--- |
| **Super Admin** | `admin@parcelo.app` | Platform-wide | `/platform` |
| **Company Admin** | `admin@swiftroute.demo` | SwiftRoute Couriers (`NPR`) | `/dashboard` |
| **Branch Manager** | `manager@swiftroute.demo` | SwiftRoute — Kathmandu HQ | `/dashboard` |
| **Booking Staff** | `booking@swiftroute.demo` | SwiftRoute — Kathmandu HQ | `/dashboard` |
| **Dispatch Staff** | `dispatch@swiftroute.demo` | SwiftRoute — Kathmandu HQ | `/dashboard` |
| **Delivery Agent** | `agent1@swiftroute.demo` | SwiftRoute — Mobile Rider | `/agent` |
| **Accountant** | `accounts@swiftroute.demo` | SwiftRoute — Finance | `/dashboard` |
| **Customer** | `customer@swiftroute.demo` | Himalaya Retail Pvt Ltd | `/my` |
| **Company Admin (2nd Tenant)** | `admin@northline.demo` | Northline Express (`AUD`) | `/dashboard` |

Public portals:
- SwiftRoute Couriers: `http://localhost:3000/c/swiftroute`
- Northline Express: `http://localhost:3000/c/northline`

---

## Scripts

- `npm run dev` — Run Next.js development server
- `npm run build` — Generate Prisma Client and build production bundle (`prisma generate && next build`)
- `npm run vercel-build` — Vercel deployment build (`prisma generate && prisma migrate deploy && next build`)
- `npm run start` — Start production server
- `npm run typecheck` — Run TypeScript compiler check (`tsc --noEmit`)
- `npm run lint` — Run ESLint
- `npm test` — Run Vitest unit & database integration suites
- `npm run db:seed` — Reset and seed demo data (non-production only)

---

## Deployment (Vercel + Neon)

Parcelo is configured (`vercel.json` pinned to `sin1` Singapore) so every deployment automatically applies pending Prisma migrations before building the Next.js bundle:

1. **Database Environment Variables**:
   - `DATABASE_URL` — **Neon pooled connection string** (hostname contains `-pooler`, e.g. `...ep-xxxx-pooler.ap-southeast-1.aws.neon.tech/neondb?sslmode=require`). Used exclusively by the Prisma Client (`src/server/db.ts`) at application runtime.
   - `DIRECT_URL` — **Neon direct connection string** (no `-pooler` in hostname, e.g. `...ep-xxxx.ap-southeast-1.aws.neon.tech/neondb?sslmode=require`). Used **only** by the Prisma CLI (`directUrl` in `prisma/schema.prisma`) when running migrations.
   - Do **not** include `&channel_binding=require` in either `DATABASE_URL` or `DIRECT_URL`.
2. **Automatic Build-Time Migrations**:
   - Vercel automatically runs `npm run vercel-build` (`prisma generate && prisma migrate deploy && next build`) on every deployment.
   - `prisma migrate dev` and `prisma db push` are never used in the deployment pipeline.
3. **Safe Failure & Rollback Behavior**:
   - Because `prisma migrate deploy` runs before `next build`, a failed migration immediately fails the Vercel build and leaves the previous working deployment live rather than serving new code against an outdated schema.
4. **Reviewing Destructive Migrations**:
   - Destructive schema changes (such as `DROP COLUMN`, `DROP TABLE`, renaming columns/tables, or incompatible type changes) **must be reviewed carefully before pushing to `main`**. Because migrations apply against the live database during the build while the previous deployment is still serving traffic, use a two-step expand-and-contract approach (stop reading/writing the old column in one deploy, drop it in a follow-up deploy).

---

## Security & Operational Notes (Pre-Production Checklist)

Before deploying Parcelo to a public production environment, verify and configure the following:
1. **Email Provider for Password Resets**: No transactional email provider is configured out of the box. In development, `/forgot-password` logs the single-use reset URL to the server console and displays a generic confirmation message without claiming an email was delivered. Integrate an SMTP/API provider before production use.
2. **Object Storage (`STORAGE_PROVIDER`)**: File uploads default to `LocalStorageProvider` (`./storage/uploads`, outside `public/`) in development and `VercelBlobStorageProvider` (`@vercel/blob`) in production, or can be explicitly selected via `STORAGE_PROVIDER="local" | "vercel-blob"`. On Vercel, connect a Vercel Blob store (`BLOB_READ_WRITE_TOKEN`, `BLOB_ACCESS="private"` or `"public"` matching your store). All uploaded files are validated by magic bytes (JPEG, PNG, WEBP, PDF; SVG disallowed) and served through `/api/files/[id]` after tenant/ownership authorization.
3. **Distributed Rate Limiting**: The built-in sliding-window rate limiter is in-memory per Node process. Use Redis-backed rate limiting when running multiple application instances.
4. **PostgreSQL Row-Level Security (RLS) & Backups**: Application-level tenant scoping is enforced via `getTenantDb(companyId)`. Adding PostgreSQL RLS policies and automated `pg_dump` / point-in-time recovery backups is recommended for defense in depth.

---

## Khalti ePayment (KPG-2 Web Checkout) Operations & Test Checklist

1. **Environment Variables**:
   - `APP_URL`: Public HTTPS origin in production (used for Khalti `website_url` and `/payments/khalti/return` callback URL).
   - `APP_ENCRYPTION_KEY`: 32-byte base64 key used to encrypt each tenant's Khalti `live_secret_key` with AES-256-GCM.
   - `CRON_SECRET`: Shared bearer token required by `GET /api/cron/payments/reconcile` for background reconciliation of stale `PENDING`/`INITIATED` Khalti payments (Vercel Hobby runs daily via `vercel.json`; Pro plans or external cron callers can hit `?minAgeMinutes=5` every few minutes with `Authorization: Bearer $CRON_SECRET`).
   - Note: Per Khalti docs, **production Khalti payment links expire in 60 minutes by default**.

2. **Manual Sandbox Verification Checklist**:
   - Go to **Settings → Payments**, choose **Sandbox (`dev.khalti.com`)**, paste your sandbox `live_secret_key` from `test-admin.khalti.com`, and click **Test Connection** (expects **Connected**). Save settings with **Khalti** and **Require online payment before booking is confirmed** enabled.
   - Book a domestic `NPR` shipment >= `NPR 10.00` (1,000 paisa) and click **Confirm & Book Shipment**. Verify the post-booking payment screen appears (`Awaiting payment`) and the shipment is excluded from `/dashboard` revenue and `/c/<slug>/track` until paid.
   - Click **Pay with Khalti** and sign in on Khalti Sandbox with documented test wallet IDs (`9800000000`–`9800000005`), MPIN `1111`, and OTP `987654`:
     - **Success path**: Complete payment -> returns to `/payments/khalti/return` -> verifies via `POST /epayment/lookup/` -> marks shipment **Confirmed** & **Paid**, adds `"Payment received"` tracking event, and shows printable receipt.
     - **Cancel path**: Cancel on Khalti -> returns with `CANCELLED`, shipment stays `Awaiting payment`, click **Pay again** to start a new `purchase_order_id` attempt on the same shipment.
     - **Tamper & Admin Review check**: Re-check pending/expired/review payments under **Payments** (`/payments`) with status/method/date filters, `tracking #` / `pidx` search, detail modal, and **Re-check status**.
