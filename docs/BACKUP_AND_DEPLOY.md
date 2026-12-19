# Supabase Backup, Restore & 3-Server Production Deployment Checklist

## 1. Database Backup & Restore Strategy (Supabase PostgreSQL)

### Automated Supabase Backups
- **Daily Backups / PITR**: On Supabase Pro/Team plans, enable **Point-in-Time Recovery (PITR)** and daily automated snapshots in **Project Settings → Database → Backups**.
- **Scheduled `pg_dump` Export (All Plans)**: Schedule an encrypted off-site `pg_dump` job from a secure runner:
  ```bash
  pg_dump "$DATABASE_URL" --format=custom --no-owner --no-acl -f "pos_backup_$(date +%F).dump"
  ```

### Restore Verification Procedure
Test restores into a staging database before touching production:
```bash
pg_restore --dbname="$STAGING_DATABASE_URL" --clean --if-exists --no-owner --no-acl pos_backup_YYYY-MM-DD.dump
```
Confirm RLS policies remain active (`SELECT tablename, rowsecurity FROM pg_tables WHERE schemaname = 'public';`).

---

## 2. Three-Server Production Deployment Checklist

### Server 1: Backend API (`backend/`)
- [ ] Deploy `backend/` as an independent Node.js service (Render, Railway, Fly.io, AWS EC2, or VPS behind Nginx/Caddy).
- [ ] Set `NODE_ENV=production` and `PORT=4000` (or platform assigned port).
- [ ] Set `PUBLIC_API_URL=https://api.yourdomain.com`.
- [ ] Set `CORS_ORIGIN=https://pos.yourdomain.com,https://admin.yourdomain.com` (exact origins, no trailing slash).
- [ ] Set `COOKIE_SECURE=true` (HTTPS required). Set `COOKIE_SAME_SITE=none` if frontends and backend are on different root domains (e.g., `.vercel.app` + `.onrender.com`), or `lax` if under the same root domain (e.g., `pos.yourdomain.com` + `api.yourdomain.com`).
- [ ] Set a strong 64+ char `JWT_ACCESS_SECRET` in server env vars (never in `backend/config.json`).
- [ ] Configure `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, and `SUPABASE_STORAGE_BUCKET` for persistent logo & item image storage across container restarts.
- [ ] Run `npm run migrate` and `npm run seed:super-admin`, then immediately rotate the Super Admin password via `/change-password`.

### Server 2: Fooder App (`fooder/`)
- [ ] Deploy `fooder/` independently to Vercel / Netlify / Cloudflare Pages / S3+CloudFront / Nginx.
- [ ] Set build-time env `VITE_API_BASE_URL=https://api.yourdomain.com`.
- [ ] Configure SPA fallback to `/index.html` (`fooder/vercel.json` is included; for Nginx use `try_files $uri /index.html;`).
- [ ] Verify `fooder/dist` contains zero backend secrets (`SUPABASE_SERVICE_ROLE_KEY`, `JWT_ACCESS_SECRET`, `DATABASE_URL`).

### Server 3: Super Admin Console (`superadmin/`)
- [ ] Deploy `superadmin/` independently on its own restricted domain/server (e.g., `https://admin.yourdomain.com`), optionally protected with IP allowlist or VPN/Zero-Trust access.
- [ ] Set build-time env `VITE_API_BASE_URL=https://api.yourdomain.com`.
- [ ] Configure SPA fallback to `/index.html` (`superadmin/vercel.json` is included).
