# VyapaarOne · All-in-One Business Management (`apps/web`)

React 19 + Vite + TanStack Query workspace for inventory, orders, billing, payments, and team operations.

## Setup & Commands

```powershell
cd apps/web
npm install
npm run dev      # Start Vite dev server on http://localhost:5173
npm run build    # Production build into dist/
npm test         # Run pure utility tests (IST, INR, T09 aging, sorting, routing)
```

## Configuration

Set `VITE_API_BASE_URL` in `.env.local` if the API is not running at the default URL:

```env
VITE_API_BASE_URL=http://localhost:3000
```

## Local Actors (In production mode)

- `fixture-owner` — owner access to `VYAPAAR-01`
- `fixture-accountant` — accountant access to `VYAPAAR-01`
- `fixture-other-owner` — owner access to `MERIDIAN-02`
- `fixture-disabled` — disabled membership (verifies `403` denial)
- `fixture-unauth` — unauthenticated token (verifies `401` denial)

All TanStack Query keys are strictly scoped by `[actor, company, ...filters]` so switching companies or actors never flashes another company's numbers. Logout clears the query cache completely.
