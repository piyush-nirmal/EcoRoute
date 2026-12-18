# EcoRoute Mumbai

Multi-business shared delivery optimisation and sustainable logistics platform built as an MCA final-year prototype for neighbourhood commerce in **Thane West, Maharashtra**.

## Core Capabilities

- **Multi-Role RBAC**: Business Owner, Delivery Manager, Delivery Rider, and Administrator roles with strict per-business customer PII isolation.
- **Thane West Demo Scenario**: Preloaded with three fictional businesses (**Green Basket Grocery**, **FreshBake Bakery**, **DailyNeeds Store**) and 12 sample orders across Naupada, Panch Pakhadi, Teen Hath Naka, and Vartak Nagar.
- **Shared Delivery Matching**: Automatically detects compatible order groups across shops based on proximity, time windows, payload capacity, and package compatibility.
- **Route Optimisation Heuristic**: TypeScript Nearest-Neighbour construction + 2-Opt local search enforcing pickup-before-delivery precedence, vehicle payload/volume caps, delivery time windows, and max route duration — clearly distinguished from exact MIP solvers.
- **Interactive Maps**: Leaflet + OpenStreetMap rendering pickup/drop sequences with OpenStreetMap Nominatim geocoding and a local Thane West coordinate fallback.
- **Marginal Cost Allocation**: Transparent cost sharing based on marginal additional route distance with a configurable dispatch floor and exact paisa reconciliation.
- **Explainable Sustainability Analytics & Exports**: Separates completed trip records from pending estimates, documents fuel/grid emission factors, and exports CSV and PDF reports.

## Installation & Setup

1. Install dependencies:
   ```bash
   npm install
   ```

2. Configure environment variables (optional — the local SQLite database runs out of the box without external keys):
   ```bash
   cp .env.example .env
   ```
   Optional variables:
   - `ADMIN_PASSCODE`: Server-side passcode for Administrator sign-in (if omitted, the first user can claim the Admin password inline via the Admin tab on `/login`).
   - `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`: Optional credentials if deploying against Supabase PostgreSQL.

3. Start the full-stack development server (port 3000):
   ```bash
   npm run dev
   ```

4. Build for production:
   ```bash
   npm run build
   npm start
   ```

## Database & Supabase Migrations

- Local runtime persistence uses `ecoroute.db` (SQLite with `PRAGMA foreign_keys = ON`) automatically initialized and seeded on startup via `server/db.ts`.
- Full PostgreSQL / Supabase schema with all 16 tables, indexes, and Row Level Security policies is provided in `supabase/migrations/001_initial_schema.sql`.

## Mentor Demo Accounts

All fictional Thane West demo accounts use the password `Demo@2026!`:

- **Green Basket Grocery (Business Owner)**: `greenbasket@demo.ecoroute.in`
- **FreshBake Bakery (Business Owner)**: `freshbake@demo.ecoroute.in`
- **DailyNeeds Store (Business Owner)**: `dailyneeds@demo.ecoroute.in`
- **Siddharth Nair (Delivery Manager)**: `manager@demo.ecoroute.in`
- **Rohan Kulkarni (Delivery Rider)**: `rohan.rider@demo.ecoroute.in`

## Testing the End-to-End Workflow

1. Sign in as **Delivery Manager** (`manager@demo.ecoroute.in`) and open **Shared delivery pool** to inspect detected multi-business groups and generate a pooling proposal.
2. Switch to each participating **Business Owner** under **Pooling approvals** to review their marginal cost allocation vs solo baseline and click **Approve**.
3. As **Delivery Manager**, open **Route optimisation**, run the heuristic solver, inspect the Leaflet map, test vehicle constraints (e.g., selecting the 35 kg two-wheeler to see honest infeasibility diagnostics), and assign **Rohan Kulkarni**.
4. Sign in as **Delivery Rider** (`rohan.rider@demo.ecoroute.in`), open **Riders & fleet**, confirm pickups and deliveries, and observe **Sustainability** and **Reports** update with actual completed metrics.
