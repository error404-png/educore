# EduCore — Multi-Tenant School ERP & AI-Native LMS

> **Built by [Kendra Labs](https://error404-png.github.io/educore/)** — Co-Founded by **Manish Ramlani** & **Dev Tekwani**

**EduCore** is a production-grade, multi-tenant School ERP & AI-Native Learning Management System (LMS) designed for Indian CBSE/ICSE schools. It serves four role-isolated portals (**Admin**, **Teacher**, **Parent**, and **Student**) alongside an Apple-inspired interactive landing site, mobile-first iOS/Android PWA support, Light/Dark themes, interactive Recharts dashboards, immutable financial/audit ledgers, Google OR-Tools timetable generation, and syllabus-scoped Google Gemini + `pgvector` RAG tutoring.

- **Live Frontend & Showcase (GitHub Pages):** https://error404-png.github.io/educore/
- **Live Backend API (Railway):** https://educore-backend-production-10437837.up.railway.app (`GET /health`, Swagger at `/docs`)

---

## 1. System Architecture

```mermaid
flowchart LR
    User["School Users (iOS / Android / Desktop Browser)"] -->|"HTTPS / PWA"| FE["React 18 + Vite + TypeScript\nTailwind CSS + Recharts\n(GitHub Pages)"]

    FE -->|"REST JSON + Bearer JWT / X-Dev-Role\n(/api/v1/*)"| BE["FastAPI Backend (Python 3.11+)\nPydantic v2 + RBAC Dependencies\n(Railway)"]
    FE -.->|"Optional Direct Auth Session"| SupaAuth["Supabase Auth (GoTrue JWT)"]

    subgraph BE_Core ["Backend Modules & Engines"]
        Routers["Routers: auth · schools · academics\npayroll · fees · ai"]
        ORTools["Google OR-Tools CP-SAT\n(0-Conflict Timetables)"]
        PDF["ReportLab PDF Engine\n(Receipts · Payslips · Report Cards · Papers)"]
        RAG["Scoped RAG & Personal Copilot\n(768-dim Cosine Similarity)"]
        Audit["Audit & Alerts Service\n(Immutable Logs & Notifications)"]
    end

    BE --- Routers
    Routers --> ORTools
    Routers --> PDF
    Routers --> RAG
    Routers --> Audit

    RAG -->|"Text, Vision OCR, Quizzes,\nGrading, Trajectory"| Gemini["Google Gemini API\n(gemini-2.5-flash + text-embedding-004)"]
    BE -->|"Service Role / SQL RPC"| SupaDB["Supabase PostgreSQL + pgvector\n23 Tables · RLS · Ledger Triggers\n(Fallback: In-Memory Seed Store)"]
    BE -->|"Study Notes Upload"| Storage["Supabase Storage\n(study-notes bucket)"]
```

### Core Architectural Principles
1. **Strict Multi-Tenancy (`school_id`) & Dual-Layer RBAC:** Every domain table carries `school_id`. Access is verified at both the FastAPI dependency layer (`get_current_user`, `require_role`, server-side assignment/parent-child checks) and PostgreSQL Row-Level Security (RLS) policies in Supabase.
2. **Immutable Financial & Governance Ledgers:** `fee_transactions`, `payroll_records`, and `audit_logs` are strictly append-only. Updates/deletes are blocked by PostgreSQL `BEFORE UPDATE OR DELETE` triggers (`prevent_ledger_mutation()`) and by `IMMUTABLE_LEDGER_TABLES` in `backend/app/db/supabase_client.py`.
3. **Syllabus-Isolated RAG (`school_id + class_id + subject_id`):** Teacher-uploaded PDFs, text notes, and classroom board photos (OCR) are chunked and embedded into 768-dim vectors. Students and the AI tutor retrieve chunks strictly via `match_note_embeddings(...)` scoped to their active enrollment.
4. **Resilient Development & Production Parity:** When `SUPABASE_URL` / keys are unset, the backend transparently runs against a deterministic in-memory mirror of `003_seed_data.sql` (`data_source: "seed_fallback"`) while enforcing all RBAC, immutability, OR-Tools, and PDF behaviors.

---

## 2. Monorepo Structure

```text
├── .github/workflows/
│   └── deploy-frontend.yml           # Builds Vite bundle & deploys to GitHub Pages
├── backend/
│   ├── app/
│   │   ├── core/
│   │   │   ├── config.py             # Pydantic BaseSettings & env validation
│   │   │   └── security.py           # Supabase JWT verification, DEV role switch, RBAC
│   │   ├── db/
│   │   │   ├── supabase_client.py    # Unified Supabase/Seed store & immutability guard
│   │   │   └── queries.py            # Scoped aggregations (attendance, marks, fee balance)
│   │   ├── routers/                  # auth, schools, academics, payroll, fees, ai
│   │   ├── schemas/                  # Pydantic v2 request/response contracts
│   │   ├── services/
│   │   │   ├── ai_service.py         # Gemini text, Vision OCR, quizzes, papers, grading
│   │   │   ├── rag_service.py        # Chunking, 768-dim embeddings, scoped cosine search
│   │   │   ├── personal_rag_service.py # Role-aware floating AI Copilot indexer/chat
│   │   │   ├── timetable_service.py  # Google OR-Tools CP-SAT constraint solver
│   │   │   ├── pdf_service.py        # ReportLab PDFs (receipts, payslips, report cards)
│   │   │   └── audit_service.py      # Append-only audit logs & real-time notifications
│   │   └── main.py                   # FastAPI entrypoint (/api/v1 & /health)
│   ├── tests/                        # verify_phase2.py .. verify_phase5.py
│   ├── railway.toml                  # Railway deployment config
│   └── requirements.txt
├── frontend/
│   ├── public/
│   │   ├── demos/                    # Cursor-interactive recorded GIFs for landing page
│   │   ├── manifest.webmanifest      # PWA manifest (iOS/Android Home Screen install)
│   │   ├── sw.js                     # Offline cache-fallback service worker
│   │   └── icon.svg / *.png          # App icons + apple-touch-icon.png
│   ├── src/
│   │   ├── components/
│   │   │   ├── charts/chartTheme.ts  # Shared Light/Dark Recharts palette
│   │   │   ├── layout/AppShell.tsx   # Sidebar, mobile drawer, iOS bottom nav, alert bell
│   │   │   ├── PersonalRagChatbot.tsx # Floating bottom-left role-scoped AI Copilot
│   │   │   ├── PwaInstallBanner.tsx  # iOS Safari & Chrome PWA install prompt
│   │   │   ├── TimetableGrid.tsx     # Mobile day-picker cards + desktop weekly matrix
│   │   │   └── DevQuickSwitchBar.tsx # Demo role switcher
│   │   ├── context/                  # AuthContext & ThemeContext (Light/Dark)
│   │   └── pages/                    # LandingPage, LoginPage, Admin/Teacher/Parent/Student
│   └── package.json
└── supabase/migrations/
    ├── 001_initial_schema.sql        # Core tables, pgvector(768), HNSW, ledger triggers
    ├── 002_rls_policies.sql          # Helper functions + RLS policies across all tables
    ├── 003_seed_data.sql             # VBPS Bengaluru demo dataset
    ├── 004_phase2_updates.sql        # Payroll idempotency & attendance composite index
    ├── 005_phase3_rag_rpc.sql        # Scoped match_note_embeddings pgvector RPC
    ├── 006_phase4_timetable_and_comms.sql # Timetable, assignments, PTM chat, notifications
    └── 007_pwa_ai_quiz_audit_trust.sql    # audit_logs, quiz_attempts, trust_campuses
```

---

## 3. Database Schema & Entity Mapping (23 PostgreSQL Tables)

Every domain table references `schools(id)` via `school_id` (`ON DELETE CASCADE`) for strict tenant isolation.

```mermaid
erDiagram
    SCHOOLS ||--o{ PROFILES : "employs / enrolls"
    SCHOOLS ||--o{ TRUST_CAMPUSES : "compares sister branches"
    SCHOOLS ||--o{ CLASSES : "organizes"
    SCHOOLS ||--o{ AUDIT_LOGS : "records immutable actions"

    PROFILES ||--o{ STUDENT_ENROLLMENTS : "student_id"
    CLASSES ||--o{ STUDENT_ENROLLMENTS : "class_id"
    CLASSES ||--o{ SUBJECTS : "has curriculum"

    PROFILES ||--o{ PARENT_STUDENT_LINKS : "parent_id -> student_id"
    PROFILES ||--o{ TEACHER_ASSIGNMENTS : "teacher_id"
    CLASSES ||--o{ TEACHER_ASSIGNMENTS : "class_id"
    SUBJECTS ||--o{ TEACHER_ASSIGNMENTS : "subject_id"

    CLASSES ||--o{ TIMETABLE_SLOTS : "OR-Tools class slot"
    SUBJECTS ||--o{ TIMETABLE_SLOTS : "subject"
    PROFILES ||--o{ TIMETABLE_SLOTS : "teacher_id"

    CLASSES ||--o{ ATTENDANCE_RECORDS : "daily roll call"
    PROFILES ||--o{ ATTENDANCE_RECORDS : "student_id"
    CLASSES ||--o{ EXAMS : "schedules"
    EXAMS ||--o{ EXAM_MARKS : "exam_id"
    SUBJECTS ||--o{ EXAM_MARKS : "subject_id"
    PROFILES ||--o{ EXAM_MARKS : "student_id"

    CLASSES ||--o{ STUDY_NOTES : "class scope"
    SUBJECTS ||--o{ STUDY_NOTES : "subject scope"
    STUDY_NOTES ||--o{ NOTE_EMBEDDINGS : "768-dim chunks"
    PROFILES ||--o{ QUIZ_ATTEMPTS : "student topic mastery"
    SUBJECTS ||--o{ QUIZ_ATTEMPTS : "subject_id"

    CLASSES ||--o{ ASSIGNMENTS : "homework"
    ASSIGNMENTS ||--o{ ASSIGNMENT_SUBMISSIONS : "student work + AI grade"
    PROFILES ||--o{ PARENT_TEACHER_MESSAGES : "sender <-> recipient"
    PROFILES ||--o{ NOTIFICATIONS : "user_id alerts"

    CLASSES ||--o{ FEE_STRUCTURES : "fee schedules"
    FEE_STRUCTURES ||--o{ FEE_TRANSACTIONS : "optional ref"
    PROFILES ||--o{ FEE_TRANSACTIONS : "student_id (immutable)"

    PROFILES ||--o{ TEACHER_SALARY_STRUCTURES : "teacher_id"
    TEACHER_SALARY_STRUCTURES ||--o{ PAYROLL_RECORDS : "monthly run (immutable)"
    PROFILES ||--o{ LEAVE_REQUESTS : "teacher_id + LOP calc"
```

### Complete Table Inventory & Mapping

| Domain | Table | Primary Keys & Relationships | Mutability / Special Guarantees |
| :--- | :--- | :--- | :--- |
| **Tenancy & Users** | `schools` | `id`, unique `code` (`VBPS-BLR-01`), `board`, `academic_year` | Mutable; root tenant parent of all tables |
| | `profiles` | `id` -> `auth.users(id)`, `school_id`, `role` (`admin\|teacher\|parent\|student`), unique `(school_id, email)` | Mutable; stores `employee_code` or `admission_number` |
| | `trust_campuses` | `id`, `school_id`, `branch_name`, `branch_code`, KPI snapshots | Admin-only read; sister-branch trust comparison (`007`) |
| **Academic Mapping** | `classes` | `id`, `school_id`, `grade_level`, `section`, `class_teacher_id` -> `profiles(id)` | Unique `(school_id, academic_year, grade_level, section)` |
| | `subjects` | `id`, `school_id`, `class_id` -> `classes(id)`, `code`, `max_marks` | Unique `(school_id, class_id, code)` |
| | `student_enrollments` | `student_id` -> `profiles(id)`, `class_id` -> `classes(id)`, `roll_number` | Unique `(school_id, student_id, academic_year)` & class roll |
| | `parent_student_links` | `parent_id` -> `profiles(id)`, `student_id` -> `profiles(id)`, `relationship` | Drives Parent RLS & messaging authorization |
| | `teacher_assignments` | `teacher_id` -> `profiles(id)`, `class_id`, `subject_id`, `is_class_teacher` | Drives Teacher RBAC for marks, notes, quizzes, assignments |
| **Attendance & Exams** | `attendance_records` | `school_id`, `class_id`, `student_id`, `attendance_date`, `status` | Unique `(school_id, student_id, attendance_date)` (`present\|absent\|late\|excused`) |
| | `exams` | `school_id`, `class_id`, `name`, `term`, `is_published` | Unique `(school_id, class_id, academic_year, name)` |
| | `exam_marks` | `exam_id` -> `exams(id)`, `subject_id`, `student_id`, `marks_obtained`, `grade` | Check `marks_obtained <= max_marks`; auto CBSE grade |
| **AI & Scoped RAG** | `study_notes` | `school_id`, `class_id`, `subject_id`, `uploaded_by`, `file_path`, `is_indexed` | Metadata for PDFs, text, and OCR board photos |
| | `note_embeddings` | `note_id` -> `study_notes(id)`, `school_id`, `class_id`, `subject_id`, `embedding VECTOR(768)` | HNSW cosine index; queried via `match_note_embeddings` RPC (`005`) |
| | `quiz_attempts` | `school_id`, `student_id`, `class_id`, `subject_id`, `topic`, `score`, `percentage` | Tracks student & parent AI practice quiz mastery (`007`) |
| **Operations & Comms** | `timetable_slots` | `school_id`, `class_id`, `subject_id`, `teacher_id`, `day_of_week`, `period_number` | Unique class slot & teacher slot constraints prevent clashes (`006`) |
| | `assignments` | `school_id`, `class_id`, `subject_id`, `teacher_id`, `due_date`, `max_marks` | Class-scoped homework tasks (`006`) |
| | `assignment_submissions` | `assignment_id` -> `assignments(id)`, `student_id`, `marks_awarded`, `teacher_feedback` | Unique `(assignment_id, student_id)`; supports AI grading (`006`/`007`) |
| | `parent_teacher_messages` | `school_id`, `student_id`, `sender_id`, `recipient_id`, `subject`, `body` | Restricted to linked parent-teacher pairs (`006`) |
| | `notifications` | `school_id`, `user_id`, `category`, `title`, `message`, `is_read` | Categories: `fee_reminder`, `attendance_alert`, `payroll`, `marks_alert`, `assignment`, `general` |
| **Finance & Compliance** | `fee_structures` | `school_id`, `class_id`, `fee_head`, `amount_inr`, `frequency` | Base quarterly/annual fee schedules |
| | `fee_transactions` | `school_id`, `student_id`, `fee_structure_id`, `transaction_type`, `amount_inr`, `receipt_number` | **Immutable** (trigger + code guard); balance = charges − payments |
| | `teacher_salary_structures` | `school_id`, `teacher_id`, `basic_pay_inr`, `hra_inr`, `da_inr`, `pf_employee_pct`, `tds_monthly_inr` | Active pay configuration per teacher |
| | `payroll_records` | `school_id`, `teacher_id`, `salary_structure_id`, `pay_month`, `pay_year`, `net_pay_inr`, `payslip_number` | **Immutable** (trigger + unique active period index in `004`) |
| | `leave_requests` | `school_id`, `teacher_id`, `leave_type`, `start_date`, `end_date`, `total_days`, `status` | Approved `unpaid` days compute LOP deductions on payroll run |
| | `audit_logs` | `school_id`, `actor_user_id`, `actor_name`, `actor_role`, `action`, `entity_type`, `details` | **Immutable** compliance trail for finance, payroll, & academics (`007`) |

---

## 4. API Keys & Environment Variables

Never commit real `.env` files or secret keys to Git. Configure keys via `backend/.env` (or Railway service variables) and `frontend/.env` (or GitHub Actions repository variables).

### Backend Variables (`backend/.env` / Railway)

| Variable | Required? | Purpose |
| :--- | :--- | :--- |
| `GEMINI_API_KEY` | Optional (Recommended) | Google AI Studio API key powering **Gemini 2.5 Flash** (`answer_scoped_doubt`, `extract_text_from_image_ocr`, `generate_scoped_quiz`, `suggest_assignment_grade`, `generate_question_paper`, `analyze_student_trajectory`, Personal RAG Copilot) and `text-embedding-004`. Without it, deterministic local fallbacks keep all endpoints functional. |
| `GEMINI_MODEL` | No (Default: `gemini-2.5-flash`) | Model identifier passed to `google-genai`. |
| `SUPABASE_URL` | Production Required | Your Supabase project URL (`https://<ref>.supabase.co`). Leave blank locally to run `seed_fallback` mode. |
| `SUPABASE_ANON_KEY` | Optional | Public Supabase anon key (used as fallback if service role key is omitted). |
| `SUPABASE_SERVICE_ROLE_KEY` | Production Required | Privileged backend Supabase key for server-side PostgreSQL queries, RPC calls, and Storage uploads (`study-notes` bucket) after FastAPI RBAC verification. |
| `SUPABASE_JWT_SECRET` | Production Required | Supabase JWT signing secret used by `backend/app/core/security.py` to verify Bearer tokens (`HS256`). |
| `ENVIRONMENT` | Yes (`development` \| `production`) | Controls dev quick-switch behavior and API metadata. |
| `DEBUG` | No (`true` \| `false`) | FastAPI debug flag. |
| `CORS_ORIGINS` | Yes | Comma-separated allowed origins (e.g. `https://error404-png.github.io,http://localhost:5173`). |
| `ALLOW_DEV_QUICK_SWITCH` | Dev Only (`true` \| `false`) | Enables `X-Dev-Role` header switching when `ENVIRONMENT=development`. |
| `ALLOW_PUBLIC_DEMO_SWITCH` | Preview Only (`false` for prod) | Allows `X-Dev-Role` demo preview in `production` **only** while `SUPABASE_URL` is unconfigured (`not is_supabase_configured`). Set to `false` on real school cutover. |

### Frontend & CI Variables (`frontend/.env` / GitHub Actions)

| Variable | Required? | Purpose |
| :--- | :--- | :--- |
| `VITE_API_BASE_URL` | Prod Required (Default: `/api/v1`) | Full backend `/api/v1` URL in production (e.g. `https://educore-backend-production-10437837.up.railway.app/api/v1`). Locally Vite proxies `/api` -> `http://127.0.0.1:8000`. |
| `VITE_BASE_PATH` | CI Only (Default: `/`) | Subpath for GitHub Pages deployment (`/educore/` in `.github/workflows/deploy-frontend.yml`). |
| `VITE_SUPABASE_URL` | Production Required | Supabase project URL for client-side `@supabase/supabase-js` login. |
| `VITE_SUPABASE_ANON_KEY` | Production Required | Public Supabase anon key for client-side auth sessions. |
| `VITE_ENABLE_DEMO_SWITCH` | Optional (`true` \| `false`) | Enables Demo Quick-Switch cards on the landing page, login page, and top bar. Set to `false` when deploying with live school credentials. |

---

## 5. Backend REST API Surface (`/api/v1`)

| Router | Key Endpoints |
| :--- | :--- |
| **Auth** (`/auth`) | `GET /me`, `GET /demo-accounts` |
| **Schools & Trust** (`/schools`) | `GET /current`, `GET /admin-dashboard`, `GET /directory`, `POST /classes`, `POST /timetable/generate`, `GET /timetable`, `GET /notifications`, `PATCH /notifications/{id}/read`, `PATCH /notifications/read-all`, `GET /audit-logs`, `GET /trust-overview`, `GET /system-readiness` |
| **Academics & LMS** (`/academics`) | `GET /teacher-dashboard`, `GET /parent-dashboard`, `GET /student-dashboard`, `GET /classes/{id}/students`, `POST /attendance/bulk`, `GET /exams`, `GET /marks`, `POST /marks/bulk`, `GET /students/{id}/report-card/pdf`, `GET /notes`, `POST /notes/ocr-preview`, `POST /notes/upload`, `GET /assignments`, `POST /assignments`, `POST /assignments/{id}/submit`, `GET /assignments/{id}/submissions`, `POST /assignments/{id}/submissions/{sub_id}/ai-suggest`, `PATCH /assignments/{id}/submissions/{sub_id}/grade`, `GET /messaging/contacts`, `GET /messages`, `POST /messages` |
| **Fees** (`/fees`) | `GET /ledger`, `GET /summary`, `GET /students`, `POST /transactions`, `GET /receipts/{tx_id}/pdf`, `POST /reminders/send` |
| **Payroll & Leaves** (`/payroll`) | `GET /records`, `GET /leaves`, `POST /leaves`, `PATCH /leaves/{id}`, `POST /run`, `GET /payslips/{id}/pdf` |
| **AI Engine** (`/ai`) | `GET /tutor/status`, `POST /tutor/ask`, `POST /tutor/quiz`, `POST /tutor/quiz/submit`, `GET /tutor/mastery`, `GET /parent/mastery`, `POST /parent/analyze`, `POST /teacher/question-paper`, `POST /teacher/question-paper/pdf`, `GET /assistant/suggestions`, `POST /assistant/chat` |

---

## 6. Local Development & Verification

### A. Supabase Setup (Optional in Local Dev)
Apply migrations in strict order (`001` -> `007`) inside Supabase SQL Editor or via `psql`:
```bash
psql "$SUPABASE_DB_URL" -f supabase/migrations/001_initial_schema.sql
psql "$SUPABASE_DB_URL" -f supabase/migrations/002_rls_policies.sql
psql "$SUPABASE_DB_URL" -f supabase/migrations/003_seed_data.sql
psql "$SUPABASE_DB_URL" -f supabase/migrations/004_phase2_updates.sql
psql "$SUPABASE_DB_URL" -f supabase/migrations/005_phase3_rag_rpc.sql
psql "$SUPABASE_DB_URL" -f supabase/migrations/006_phase4_timetable_and_comms.sql
psql "$SUPABASE_DB_URL" -f supabase/migrations/007_pwa_ai_quiz_audit_trust.sql
```

### B. Start FastAPI Backend & Run Tests
```bash
cd backend
cp .env.example .env
python -m venv .venv
# Windows PowerShell: .\.venv\Scripts\Activate.ps1
# macOS/Linux: source .venv/bin/activate
pip install -r requirements.txt

# Run automated verification suites (Phases 2-5)
python -m tests.verify_phase2
python -m tests.verify_phase3
python -m tests.verify_phase4
python -m tests.verify_phase5

# Launch API server
uvicorn app.main:app --reload --host 127.0.0.1 --port 8000
```

### C. Start React Frontend
```bash
cd frontend
cp .env.example .env
npm install
npm run dev
```

### Seeded Demo Accounts (Supabase Password: `EduCore@123`)
| Role | Name | Email | Scope |
| :--- | :--- | :--- | :--- |
| **Admin** | Rajeshwar Iyer | `admin@vbps.edu.in` | Full school overview, fees, payroll, timetable, trust & audit (`VBPS-BLR-01`) |
| **Teacher** | Ananya Deshmukh | `ananya.deshmukh@vbps.edu.in` | Grade 10-A (Math, English), Grade 9-B (Math), OCR notes, AI paper, grading |
| **Parent** | Meera Nair | `meera.nair@gmail.com` | Linked children: Aarav Nair (10-A), Diya Nair (9-B) |
| **Student** | Aarav Nair | `aarav.nair@vbps.edu.in` | Grade 10-A (Roll #101), Scoped AI Tutor, Practice Quizzes, Homework |
