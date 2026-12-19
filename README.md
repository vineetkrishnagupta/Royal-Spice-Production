# VyaparBite Restaurant POS SaaS (3 Separate Deployable Projects)

An India-focused, multi-tenant **Restaurant POS SaaS Platform** structured as **three completely independent projects** so you can deploy **Backend API**, **Super Admin Console**, and **Fooder POS App** on three separate servers/domains:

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
- **Super Admin App (`superadmin/`)**: React 19, TypeScript, Vite, Tailwind CSS (Platform KPIs, Tenant management, SaaS Plans, Platform Policies, Audit Trail).
- **Database**: Supabase PostgreSQL (or PostgreSQL 15+) with fail-closed Row Level Security (`FORCE ROW LEVEL SECURITY`).

---

## Local Development Setup (All 3 Projects)

### 1. Install Dependencies
```bash
# Install all 3 standalone projects (plus root concurrently helper)
npm install && npm run install:all
```

### 2. Configure `backend/.env`, `fooder/.env`, `superadmin/.env`
```bash
cp backend/.env.example backend/.env
cp fooder/.env.example fooder/.env
cp superadmin/.env.example superadmin/.env
```
Edit `backend/.env` with your **Supabase PostgreSQL** (or local PostgreSQL) `DATABASE_URL` and a strong `JWT_ACCESS_SECRET`.

### 3. Run Database Migrations & Seeds
```bash
npm run migrate
npm run seed:super-admin
npm run seed:demo   # Optional: creates "spice-garden" demo restaurant
```

### 4. Start All 3 Servers Locally
```bash
npm run dev
```
- **Backend API**: `http://localhost:4000/api/v1/health`
- **Fooder POS App**: `http://localhost:5173`
- **Super Admin Console**: `http://localhost:5174`

*(Or run each project individually inside its own folder via `cd backend && npm run dev`, `cd fooder && npm run dev`, `cd superadmin && npm run dev`.)*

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

## Documentation
- [REST API Reference](docs/API.md)
- [Thermal Printer Setup Guide](docs/THERMAL_PRINTING.md)
- [Backup, Restore & 3-Server Deployment Checklist](docs/BACKUP_AND_DEPLOY.md)
