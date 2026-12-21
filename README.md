# EduCore — Multi-Tenant School ERP & AI-Native LMS

**EduCore** is a multi-tenant School Management System (ERP + LMS) built for Indian CBSE/ICSE schools with four role-isolated portals: **Admin**, **Teacher**, **Parent**, and **Student**.

## Monorepo Architecture

```text
├── backend/                  # FastAPI + Pydantic v2 + Supabase SDK + JWT Auth
│   ├── app/
│   │   ├── core/             # Config (pydantic-settings) & JWT/RBAC security
│   │   ├── db/               # Supabase client, scoped queries & seed fallback
│   │   ├── routers/          # auth, schools, academics, payroll, fees, ai
│   │   └── schemas/          # Pydantic v2 response/request models
│   ├── .env.example
│   └── requirements.txt
├── frontend/                 # Vite + React + TypeScript + Tailwind + shadcn/ui + Recharts
│   ├── src/
│   │   ├── components/       # UI primitives, AppShell sidebar, DEV Quick-Switch bar
│   │   ├── context/          # Supabase Auth + DEV role switching context
│   │   ├── pages/            # Login + Admin, Teacher, Parent, Student dashboards
│   │   └── types/            # TypeScript contracts
│   ├── .env.example
│   └── package.json
└── supabase/
    └── migrations/
        ├── 001_initial_schema.sql   # Multi-tenant tables, pgvector(768), immutable ledger triggers
        ├── 002_rls_policies.sql     # Strict tenant & role Row-Level Security policies
        └── 003_seed_data.sql        # Realistic Indian school seed data (VBPS Bengaluru)
```

---

## Phase 1 Core Architectural Guarantees

1. **Multi-Tenancy & RBAC (`school_id`):** Every domain table includes `school_id`, enforced both by FastAPI dependencies (`require_role`, server-side `profiles` lookup) and PostgreSQL RLS policies.
2. **Immutable Financial Ledgers:** `fee_transactions` and `payroll_records` are append-only (enforced by PostgreSQL `BEFORE UPDATE OR DELETE` triggers and insert-only RLS policies).
3. **Scoped RAG Schema:** `study_notes` and `note_embeddings` (`vector(768)` with HNSW index) require `(school_id, class_id, subject_id)` scoping.

---

## 1. Run Supabase Migrations

### Option A: Supabase CLI (Local or Linked Cloud Project)
```bash
# Start local Supabase stack (optional if using cloud)
supabase start

# Apply migrations in order via psql / Supabase SQL Editor
psql "$SUPABASE_DB_URL" -f supabase/migrations/001_initial_schema.sql
psql "$SUPABASE_DB_URL" -f supabase/migrations/002_rls_policies.sql
psql "$SUPABASE_DB_URL" -f supabase/migrations/003_seed_data.sql
```

### Option B: Supabase Dashboard SQL Editor
Copy and run the contents of the three files in order:
1. `supabase/migrations/001_initial_schema.sql`
2. `supabase/migrations/002_rls_policies.sql`
3. `supabase/migrations/003_seed_data.sql`

### Seeded Demo Accounts (Password: `EduCore@123`)
| Role | Name | Email | Scope |
| :--- | :--- | :--- | :--- |
| **Admin** | Rajeshwar Iyer | `admin@vbps.edu.in` | Full school overview (`VBPS-BLR-01`) |
| **Teacher** | Ananya Deshmukh | `ananya.deshmukh@vbps.edu.in` | Grade 10-A (Math, English), Grade 9-B (Math) |
| **Parent** | Meera Nair | `meera.nair@gmail.com` | Linked children: Aarav Nair (10-A), Diya Nair (9-B) |
| **Student** | Aarav Nair | `aarav.nair@vbps.edu.in` | Grade 10-A (Roll #101) |

---

## 2. Start the FastAPI Backend

```bash
cd backend

# Copy environment template
cp .env.example .env

# Create & activate virtual environment (Python 3.11+)
python -m venv .venv
# Windows PowerShell: .\.venv\Scripts\Activate.ps1
# macOS/Linux: source .venv/bin/activate

pip install -r requirements.txt

# Launch FastAPI server
uvicorn app.main:app --reload --host 127.0.0.1 --port 8000
```

- API Docs (Swagger): `http://127.0.0.1:8000/docs`
- Health Check: `http://127.0.0.1:8000/health`

> **Note:** In `ENVIRONMENT=development`, if `SUPABASE_URL` is left blank in `backend/.env`, the API serves the exact seeded dataset from `003_seed_data.sql` via `seed_fallback` so you can verify all 4 portals immediately. Fill in your Supabase credentials to connect directly to PostgreSQL + Supabase Auth.

---

## 3. Launch the React Frontend

```bash
cd frontend

# Copy environment template
cp .env.example .env

npm install
npm run dev
```

- Frontend URL: `http://localhost:5173`
- In `DEV` mode, the **DEV Quick-Switch** bar at the top lets you switch across **Admin**, **Teacher**, **Parent**, and **Student** views with one click. It is automatically hidden in production builds (`import.meta.env.DEV === false`).
