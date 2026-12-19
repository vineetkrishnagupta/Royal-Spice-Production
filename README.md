# Super Admin Console (`superadmin/`)

Standalone React + Vite + Tailwind CSS application for SaaS Platform Operators (Super Admin). Deployable independently on its own server/domain (e.g. `https://admin.yourdomain.com`).

## Setup & Commands
```bash
npm install
cp .env.example .env
# Set VITE_API_BASE_URL=https://api.yourdomain.com

npm run dev         # Dev server on port 5174
npm run build       # Production static bundle in dist/
```

Includes `vercel.json` for SPA client-side route rewrites.
