# Fooder POS Frontend (`fooder/`)

Standalone React + Vite + Tailwind CSS application for Restaurant Owners, Managers, Cashiers, Captains, and Kitchen Staff. Deployable independently on Vercel, Netlify, Cloudflare Pages, or Nginx (e.g. `https://pos.yourdomain.com`).

## Setup & Commands
```bash
npm install
cp .env.example .env
# Set VITE_API_BASE_URL=https://api.yourdomain.com

npm run dev         # Dev server on port 5173
npm run build       # Production static bundle in dist/
```

Includes `vercel.json` for SPA client-side route rewrites.
