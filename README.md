# VyaparBite Restaurant POS Platform (3 Separate Deployable Projects)

An India-focused, multi-tenant **Restaurant POS Platform** structured as **three completely independent projects** so you can deploy **Backend API**, **Super Admin Console**, and **Fooder POS App** on three separate servers/domains:

```text
pos2/
├── backend/       # Project 1: Standalone Node.js + Express REST API + PostgreSQL migrations & seeds (Port 4000)
├── fooder/        # Project 2: Standalone React + Vite POS & Admin App for Restaurant Owners/Staff (Port 5173)
├── superadmin/    # Project 3: Standalone React + Vite Console for Platform Super Admin (Port 5174)
└── docs/          # API Reference, Thermal Printing Guide, Backup & 3-Server Deployment Checklist
```

Each folder (`backend/`, `fooder/`, `superadmin/`) has its own `package.json`, `.env.example`, and build output—with **no shared code or workspace hoisting required** when deploying to separate servers.

---

## Technology Stack

- **Backend (`backend/`)**: Node.js, Express, TypeScript, Zod, `decimal.js`, `pg`, `bcryptjs`, `jsonwebtoken`, `multer` (with optional Supabase Storage). **Supabase Auth is NOT used.**
- **Fooder App (`fooder/`)**: React 19, TypeScript, Vite, Tailwind CSS (`58mm`/`80mm`/`A4` thermal print templates, POS, KDS, Menu, Tables, Staff, Reports, Settings).
- **Super Admin App (`superadmin/`)**: React 19, TypeScript, Vite, Tailwind CSS (Platform KPIs, Tenant management, Subscription Plans, Platform Policies, Audit Trail).
- **Database**: Supabase PostgreSQL (or PostgreSQL 15+) with fail-closed Row Level Security (`FORCE ROW LEVEL SECURITY`).

---

## Local Development Setup (All 3 Projects)

### 1. Install Dependencies
```bash
npm run install:all
```

### 2. Configure `backend/.env`, `fooder/.env`, `superadmin/.env`
```bash
cp backend/.env.example backend/.env
cp fooder/.env.example fooder/.env
cp superadmin/.env.example superadmin/.env
```
Edit `backend/.env` with your **Supabase PostgreSQL** (or local PostgreSQL) `DATABASE_URL` and a strong 32+ char `JWT_ACCESS_SECRET`.

### 3. Run Database Migrations & Seeds
```bash
npm run migrate
npm run seed:super-admin
npm run seed:demo   # Optional: creates "spice-garden" demo restaurant
```

### 4. Start Servers Locally (3 Independent Terminals or Docker)
```bash
# Terminal 1: Backend API
npm --prefix backend run dev

# Terminal 2: Fooder POS App
npm --prefix fooder run dev

# Terminal 3: Super Admin Console
npm --prefix superadmin run dev
```
- **Backend API**: `http://localhost:4000/api/v1/health` (Readiness: `/api/v1/health/ready`)
- **Fooder POS App**: `http://localhost:5173`
- **Super Admin Console**: `http://localhost:5174`

---

## Portable Container Setup (Docker / Docker Compose)
```bash
cp backend/.env.example backend/.env
# Fill DATABASE_URL + JWT_ACCESS_SECRET inside backend/.env, then run:
docker compose up --build -d
```
Each service also includes its own standalone `Dockerfile` (`backend/Dockerfile`, `fooder/Dockerfile`, `superadmin/Dockerfile`) + Nginx SPA config for portable cloud or VPS hosting.

---

## Deploying on 3 Separate Servers

| Project | Suggested Server / Host | Example Domain | Required Environment Variables |
| --- | --- | --- | --- |
| `backend/` | Render / Railway / EC2 / VPS / Fly.io | `https://api.yourdomain.com` | `DATABASE_URL`, `DATABASE_SSL=true`, `JWT_ACCESS_SECRET`, `PUBLIC_API_URL=https://api.yourdomain.com`, `CORS_ORIGIN=https://pos.yourdomain.com,https://admin.yourdomain.com`, `COOKIE_SECURE=true`, `COOKIE_SAME_SITE=lax` (or `none` if cross-domain) |
| `fooder/` | Vercel / Netlify / Cloudflare Pages / Nginx | `https://pos.yourdomain.com` | `VITE_API_BASE_URL=https://api.yourdomain.com` |
| `superadmin/` | Vercel / Netlify / Cloudflare Pages / Nginx | `https://admin.yourdomain.com` | `VITE_API_BASE_URL=https://api.yourdomain.com` |

> **Important Cross-Origin Cookie Note:**
> If `fooder` / `superadmin` are on subdomains of the same root domain as `backend` (e.g. `pos.yourdomain.com` + `admin.yourdomain.com` + `api.yourdomain.com`), `COOKIE_SAME_SITE=lax` with `COOKIE_SECURE=true` works cleanly. If they are hosted on **different root domains** (e.g. `vercel.app` + `onrender.com`), set `COOKIE_SECURE=true` and `COOKIE_SAME_SITE=none` in `backend/.env` so refresh cookies work over HTTPS.

---

## Demo Credentials (when `seed:demo` is run)
- **Fooder App** (`http://localhost:5173/login`):
  - Restaurant Code: `spice-garden`
  - Owner: `owner` / `Demo@12345`
  - Manager: `manager` / `Staff@12345` | Cashier: `cashier` / `Staff@12345` | Captain: `captain` / `Staff@12345` | Kitchen: `kitchen` / `Staff@12345`
- **Super Admin Console** (`http://localhost:5174/login`):
  - `superadmin` / `ChangeMe@12345` (from `backend/.env` — change immediately in production!)

---

## Testing & Verification
```bash
npm run typecheck
npm run build
npm test
```

## Architecture & Quality Standards
- **Functionality**: Complete Dine-In / Takeaway / Delivery POS, incremental KOTs, GST (CGST+SGST / IGST), Split/Partial/Hold Pay bills, Customers CRM, Reports & Exports, and multi-tenant Super Admin platform controls.
- **Usability**: Touch-first POS UI, skeleton loaders + 0ms warm cache hydration, accessible live toasts (`aria-live`), offline network banner, and crash-safe Error Boundaries.
- **Reliability**: PostgreSQL transactions + `query_timeout`, idempotency keys, request timeouts (`20s`) + transient GET retries, correlation IDs (`X-Request-Id`), deep readiness health probes (`/api/v1/health/ready`), and graceful `SIGTERM`/`SIGINT` shutdown.
- **Efficiency**: In-memory SWR caching + request deduplication + hover route prefetching, React route code-splitting (`React.lazy`), Vite vendor manual chunks, and immutable asset caching in Nginx.
- **Security**: Helmet + strict CSP/Permissions-Policy, `Cache-Control: no-store` on private/auth APIs, production weak-secret env validation, in-memory JWTs + HttpOnly cookies (no `localStorage`/`sessionStorage`), Argon2/bcrypt hashing, rate limits, and `FORCE ROW LEVEL SECURITY`.
- **Portability**: Three independent packages (`backend`, `fooder`, `superadmin`) with `Dockerfile`s, `nginx.conf`, `docker-compose.yml`, and Vercel configs.
- **Maintainability**: Strict TypeScript (`tsc --noEmit`), Zod validation, modular services/routes, numbered SQL migrations, and unit + integration + security + quality Vitest suites.

## Documentation
- [REST API Reference](docs/API.md)
- [Thermal Printer Setup Guide](docs/THERMAL_PRINTING.md)
- [Backup, Restore & 3-Server Deployment Checklist](docs/BACKUP_AND_DEPLOY.md)
