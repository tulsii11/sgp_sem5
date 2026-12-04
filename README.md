# CampusHire — Placement Platform & AI Career Engine

CampusHire is a full-stack campus placement management and AI career readiness platform with:
- **Frontend (`src/frontend/`)**: React 19, Vite, Tailwind CSS v4, Framer Motion, Recharts
- **Backend API (`src/backend/`)**: Node.js + Express server
- **Career & ML Engine (`src/backend/career_engine/`)**: Python FastAPI service with resume parsing (PDF/DOCX), ATS scoring, skill-gap analysis, roadmaps, and scikit-learn placement prediction

---

## Project Structure

```text
placement-platform/
├── package.json                  # Workspace scripts (dev, build, lint)
├── src/
│   ├── frontend/                 # React + Vite frontend
│   └── backend/
│       ├── server.js             # Express API server (port 5000)
│       └── career_engine/        # Python FastAPI & ML engine (port 8000)
```

---

## Setup & Running Locally

### 1. Install JavaScript dependencies
```bash
npm install
npm install --prefix src/frontend
npm install --prefix src/backend
```

### 2. Install Python dependencies
```bash
pip install -r src/backend/career_engine/requirements.txt
```

### 3. Configure environment variables
Copy `.env.example` to `src/backend/.env` and fill in your values.

### 4. Start all services
```bash
npm run dev
```
This launches:
- **Frontend**: `http://localhost:5173`
- **Express Backend**: `http://localhost:5000`
- **Career Engine (FastAPI)**: `http://127.0.0.1:8000` (Swagger docs at `/docs`)
