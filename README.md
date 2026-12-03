# CampusHire — AI-Powered Placement Prediction & Career Guidance Platform (SGP Sem 5)

CampusHire is an AI-assisted and data-driven campus recruitment and placement preparation platform. It connects students, training & placement officers (TPOs), and partner companies through authenticated workflows, academic profile management, placement probability prediction, ATS resume analysis, career roadmaps, and Supabase PostgreSQL persistence with Row-Level Security (RLS).

---

## Architecture Overview

- **Frontend:** React 19 + Vite (Tailwind CSS v4, Framer Motion, Lucide Icons, Recharts) in `frontend/`
- **Backend API:** Node.js + Express REST API in `backend/`
- **Python ML & Career Engine:** FastAPI Career Engine (`backend/career_engine/`) & ML Microservice (`ml_service/`)
- **Database & Auth:** Supabase PostgreSQL (19 public tables with RLS) & Supabase Auth (JWT)

---

## Project Structure

```
d:/sgp_sem5/
├── frontend/             # React + Vite application (Port 5173)
├── backend/              # Express REST API & Career Engine (Port 5000)
├── ml_service/           # Python FastAPI ML & NLP Service (Port 8000)
├── supabase/             # PostgreSQL migrations, RLS policies, seeds
├── package.json          # Root concurrently orchestration
└── README.md
```

---

## Prerequisites

- [Node.js](https://nodejs.org/) (v18.0.0 or higher recommended)
- [npm](https://www.npmjs.com/) (v9.0.0 or higher)
- [Python](https://www.python.org/) (3.10+ for ML / Career Engine services)
- Supabase project account & API keys

---

## Setup & Run Instructions

### 1. Install Dependencies

```bash
# 1. Install root orchestration dependencies
npm install

# 2. Install frontend dependencies
npm install --prefix frontend

# 3. Install backend dependencies
npm install --prefix backend
```

### 2. Configure Environment Variables

#### A. Backend Environment (`backend/.env`)
Create `backend/.env` from `backend/.env.example`:
```bash
cp backend/.env.example backend/.env
```
*(PowerShell: `Copy-Item backend/.env.example backend/.env`)*

Configure your Supabase credentials in `backend/.env`:
```env
PORT=5000
SUPABASE_URL=your_supabase_project_url
SUPABASE_SERVICE_ROLE_KEY=your_supabase_service_role_secret_key
SUPABASE_ANON_KEY=your_supabase_anon_public_key
```
> **Security Note:** Never expose `SUPABASE_SERVICE_ROLE_KEY` to the frontend or commit `.env` files to version control.

#### B. Frontend Environment (`frontend/.env`)
Create `frontend/.env` from `frontend/.env.example`:
```bash
cp frontend/.env.example frontend/.env
```
*(PowerShell: `Copy-Item frontend/.env.example frontend/.env`)*

Configure the public anon key in `frontend/.env`:
```env
VITE_SUPABASE_URL=your_supabase_project_url
VITE_SUPABASE_ANON_KEY=your_supabase_anon_public_key
VITE_BACKEND_URL=http://localhost:5000
```

### 3. Verify Database Connectivity

```bash
npm run test:db
```
*(Expected output: `✅ Supabase connection verified successfully!`)*

### 4. Run the Project (Development Mode)

#### Option A: Run Frontend and Backend Concurrently
```bash
npm run dev
```
This starts:
- **Frontend:** [http://localhost:5173](http://localhost:5173)
- **Backend API:** [http://localhost:5000](http://localhost:5000)

#### Option B: Run Services in Separate Terminals

**Terminal 1 — Python FastAPI ML Service (Port 8000):**
```bash
cd ml_service
python -m venv venv
# Windows: .\venv\Scripts\activate
# Unix: source venv/bin/activate
pip install -r requirements.txt
python main.py
```

**Terminal 2 — Express Backend API (Port 5000):**
```bash
npm run dev:backend
```

**Terminal 3 — React + Vite Frontend (Port 5173):**
```bash
npm run dev:frontend
```

---

## Helper Commands

| Command | Description |
| :--- | :--- |
| `npm run dev` | Runs both frontend and backend concurrently |
| `npm run dev:frontend` | Starts only the Vite frontend dev server on port 5173 |
| `npm run dev:backend` | Starts only the Express backend on port 5000 with auto-reload |
| `npm run test:db` | Runs the Supabase database connectivity test |
| `npm run build` | Compiles the production frontend build into `frontend/dist/` |
| `npm run preview` | Previews the local production build |
| `npm run lint` | Runs ESLint checks across `frontend/` |

---

## Application Routes

- `/` — Landing page with interactive scroll story and features
- `/login` — Role-verified authentication (Student, Company, Admin)
- `/signup` — Student & Company registration (companies require TPO approval)
- `/dashboard` — Protected Student Dashboard (Academic Profile CRUD, Placement Predictor, Resume ATS, Career Stages, Campus Jobs)
- `/company`, `/company/profile`, `/company/jobs`, `/company/jobs/new`, `/company/applicants` — Protected Company Recruiter Portal
- `/admin` — Protected TPO Placement Cell Dashboard

---

## Architectural Security Rules & Database Documentation

- **No Fake AI Data:** Numerical ML placement prediction is generated strictly by predictive models / statistical engines.
- **Row Level Security:** Database permissions are controlled at the PostgreSQL layer using Supabase RLS and verified backend JWT middleware.
- **Secret Hygiene:** All service-role keys are isolated on backend servers (`backend/.env`). Never expose secret keys to the browser context.
- **Schema Reference:** See [`backend/database/SCHEMA_REFERENCE.md`](backend/database/SCHEMA_REFERENCE.md) for the live 19-table Supabase PostgreSQL specification.
