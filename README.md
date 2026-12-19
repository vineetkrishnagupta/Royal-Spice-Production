# Restaurant POS Backend API (`backend/`)

Standalone Node.js + Express REST API project for deployment on its own server (e.g. `https://api.yourdomain.com`).

## Setup & Commands
```bash
npm install
cp .env.example .env
# Edit .env (DATABASE_URL, JWT_ACCESS_SECRET, CORS_ORIGIN, PUBLIC_API_URL, COOKIE_SECURE, COOKIE_SAME_SITE)

npm run migrate
npm run seed:super-admin
npm run seed:demo   # Optional

npm run dev         # Development server on PORT (default 4000)
npm run build       # Compile TypeScript to dist/
npm start           # Production server (node dist/index.js)
npm test            # Run Vitest unit & integration tests
```
