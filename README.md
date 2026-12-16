# ACADION — Early-Warning Student Retention Platform

ACADION is an end-to-end early-warning platform that predicts which first-year university students are at risk of dropping out, enabling academic advisors to prioritize timely tutoring, counseling, and financial aid outreach.

> **Responsible Use:** Predictions support academic advisor judgment and must **never** trigger automatic academic probation, enrollment holds, scholarship revocation, or financial penalties.

---

## Architecture

```mermaid
flowchart LR
    Browser["Browser (Advisor / Admin / Dean)"] --> Web["Next.js 15 App Router\n(Mantine v7 + TypeScript)"]
    Web -->|"HTTPS / REST + JWT + httpOnly Refresh Cookie"| API["FastAPI Backend\n(Auth, RBAC, Cohorts, Cases, Audit)"]
    API --> DB["PostgreSQL 16\n(SQLAlchemy 2.0 + Alembic)"]
    API --> ML["Verified ML Inference Module\n(36 -> 62 Features · 4 Models:\nLightGBM, Ensemble, MLP, Tabular ResNet)"]
```

- **Monorepo Layout:**
  - `apps/web`: Next.js 15 (App Router, strict TypeScript, Mantine v7, `@mantine/charts`, `mantine-datatable`, TanStack Query, React Hook Form + Zod, ESLint raw-HTML guard).
  - `apps/api`: FastAPI + Pydantic v2 + SQLAlchemy 2.0 + Alembic + Argon2id/JWT auth + verified 4-model ML inference (`app/ml`, untouched notebook parity `< 1e-5`).
  - `docker-compose.yml`: PostgreSQL 16 (named volume) + FastAPI API + Next.js Web with healthchecks.

---

## Prerequisites

- **Docker setup:** Docker Desktop (or Docker Engine + Compose v2)
- **Local dev setup:** Python 3.12+ (or 3.13), Node.js 22+, npm 10+

---

## One-Command Docker Setup

```bash
docker compose up --build
```

- **Web Dashboard:** http://localhost:3000
- **API Docs (OpenAPI / Swagger):** http://localhost:8000/docs
- **Health Check:** http://localhost:8000/api/v1/health

Seed the 300-student demo cohort inside Docker (optional):

```bash
docker compose exec api python -m app.scripts.seed_demo
```

---

## Local Development Setup

### 1. Backend (`apps/api`)
```bash
cd apps/api
cp .env.example .env
pip install -r requirements.txt
alembic upgrade head
python -m app.scripts.seed
# Optional: seed 300 realistic demo students (flagged is_demo=true)
python -m app.scripts.seed_demo
uvicorn app.main:app --reload --port 8000
```

**Seeded Local Accounts:**
| Role | Email | Password |
| :--- | :--- | :--- |
| Admin | `admin@acadion.edu` | `AdminPassword123!` |
| Advisor | `advisor1@acadion.edu` | `AdvisorPassword123!` |
| Advisor | `advisor2@acadion.edu` | `AdvisorPassword123!` |
| Viewer (Dean) | `dean@acadion.edu` | `ViewerPassword123!` |

### 2. Frontend (`apps/web`)
```bash
cd apps/web
cp .env.example .env.local
npm install
npm run dev
```

---

## Environment Variables

### Backend (`apps/api/.env`)
| Variable | Default | Description |
| :--- | :--- | :--- |
| `DATABASE_URL` | `sqlite:///./acadion.db` | PostgreSQL connection URL in Docker/production (including Supabase Session Pooler) |
| `JWT_SECRET_KEY` | *(required in prod)* | 32+ character random secret for signing JWT access tokens |
| `CORS_ORIGINS` | `http://localhost:3000` | Comma-separated list of allowed frontend origins |
| `COOKIE_SECURE` | `false` | Set `true` in production over HTTPS |
| `COOKIE_SAMESITE` | `lax` | `lax` behind same-origin reverse proxy; `none` for cross-subdomain HTTPS |
| `COOKIE_DOMAIN` | *(empty)* | Optional shared root domain (e.g. `.university.edu`) |
| `MODEL_ARTIFACTS_DIR` | `app/ml/artifacts` | Override path to verified model artifacts |

### Frontend (`apps/web/.env.local`)
| Variable | Default | Description |
| :--- | :--- | :--- |
| `NEXT_PUBLIC_API_URL` | `http://localhost:8000` | FastAPI backend base URL |

---

## Running Tests & Quality Checks

### Backend (`apps/api`)
```bash
cd apps/api
pytest -v           # 10-sample parity suite (< 1e-5) + auth, RBAC, CSV, batch, what-if, cases
ruff check app tests
mypy app --ignore-missing-imports
```

### Frontend (`apps/web`)
```bash
cd apps/web
npm run lint        # ESLint + no-restricted-syntax raw-HTML guard
npm run typecheck   # Strict TypeScript (zero any)
npm run build       # Production Next.js build
```

---

## Deploying & Pre-Production Checklist

Before deploying ACADION to a real university environment:

1. **Secrets & Credentials:**
   - Generate a strong random `JWT_SECRET_KEY` (at least 64 hex bytes) via `openssl rand -hex 32`.
   - Change or remove all seeded default user passwords immediately after first admin login.
   - Store `DATABASE_URL` and secrets in your platform's secret manager (never commit `.env`).
2. **HTTPS, Reverse Proxy & Cookies:**
   - Serve both Next.js (`/`) and FastAPI (`/api/*`) behind HTTPS (Nginx, Caddy, or cloud load balancer).
   - Set `COOKIE_SECURE=true`, `ENVIRONMENT=production`, and restrict `CORS_ORIGINS` strictly to your institutional domain.
3. **Database & Backups:**
   - Use managed PostgreSQL (e.g., Supabase PostgreSQL with `sslmode=require` or RDS/Cloud SQL) with automated daily encrypted backups and point-in-time recovery.
   - Run `alembic upgrade head` as a release step before starting API replicas.
4. **Scaling Batch Screening:**
   - Replace `background_tasks.add_task(run_batch_screening_job, job.id)` in `apps/api/app/api/v1/cohorts.py` with Celery or RQ (`batch_service.py` is already designed to be worker-process safe).
5. **Privacy & Data Retention:**
   - Establish an institutional retention schedule and use **Cohorts → Delete → Permanent purge (Admin)** to cascade-erase expired cohorts (including `input_snapshot`, predictions, cases, notes, and status events).
