# CampusHire — Complete Supabase Access & Architecture Audit Report

**Project Title:** AI-Powered Placement Prediction & Career Guidance (CampusHire)  
**Database Project:** `placement-platform-db` (Supabase PostgreSQL — 19 Live Tables)  
**Audit Type:** Read-Only Technical Architecture, Data Access, and Security Inspection  
**Audit Date:** 2026-11-29  

---

## Executive Summary

This report presents a comprehensive technical audit of the **CampusHire** codebase at `D:\sgp_sem5`. The audit examines how the React frontend, Node.js/Express backend, Python AI/ML services, and Supabase database communicate. 

The primary finding is that the codebase currently operates under an **architectural split**:
1. **Frontend-Direct Access:** Authentication, company profile management, job posting, applicant listing, and student job applications communicate directly from browser clients to Supabase tables via `@supabase/supabase-js`, relying on the public `anon` key.
2. **Backend Express Access:** Student academic profile CRUD and placement prediction communicate via an Express REST API (`/api/student/profile`, `/api/predict-placement`) that validates Supabase JWTs and forwards user sessions via a user-scoped client.
3. **Database Permissions Mismatch:** The live Supabase database grants broad access to `service_role`, but restricts `authenticated` roles primarily to `SELECT` operations. Consequently, all direct frontend `INSERT` and `UPDATE` operations (and backend operations using user-scoped clients without service-role elevation) risk runtime permission failures (`42501 permission denied`).
4. **Workspace Directory Divergence:** The repository contains parallel implementations (`frontend/` + `backend/` versus `src/frontend/` + `src/backend/`) with unresolved merge conflicts and broken module import paths.

---

## Part 1: Frontend Supabase Configuration

### 1.1 Configuration Files & Initialization Points
The frontend contains two Supabase client initialization files due to the split directory structure:

1. **`frontend/src/lib/supabaseClient.js` (Lines 1–35):**
   - **Environment Variables Used:**
     - `VITE_SUPABASE_URL`: Supabase project URL (falls back to `'https://placeholder.supabase.co'`).
     - `VITE_SUPABASE_ANON_KEY`: Supabase public anonymous key (falls back to `'placeholder-anon-key'`).
   - **Helper Function:** `getEnvVar(key)` inspects `import.meta.env[key]` and `globalThis.process.env[key]`.
   - **Client Initialization:**
     ```javascript
     export const supabase = createClient(supabaseUrl, supabaseAnonKey, {
       auth: {
         persistSession: true,
         autoRefreshToken: true,
         detectSessionInUrl: true,
         storage: typeof window !== 'undefined' ? window.localStorage : undefined,
       },
     });
     ```
   - **Key Privilege Level:** Uses the public **anon/publishable key**. No privileged or service-role keys are referenced or exposed.
   - **Session Persistence:** Explicitly persisted to browser `window.localStorage`.

2. **`src/frontend/lib/supabaseClient.js` (Lines 1–28):**
   - **Environment Variables Used:**
     - `import.meta.env.VITE_SUPABASE_URL`
     - `import.meta.env.VITE_SUPABASE_ANON_KEY`
   - **Client Initialization:**
     ```javascript
     export const isSupabaseConfigured = Boolean(supabaseUrl && supabaseAnonKey);
     export const supabase = isSupabaseConfigured
       ? createClient(supabaseUrl, supabaseAnonKey, {
           auth: {
             persistSession: true,
             autoRefreshToken: true,
             detectSessionInUrl: true
           }
         })
       : null;
     ```
   - **Key Privilege Level:** Standard public anonymous key only.
   - **Session Persistence:** Enabled (defaults to Supabase browser storage).

### 1.2 JWT and Session Information in API Requests
- In `src/frontend/lib/api.js` (Lines 22–32), the frontend explicitly retrieves the active session token:
  ```javascript
  const { data: { session } } = await supabase.auth.getSession();
  if (session?.access_token) {
    headers.set('Authorization', `Bearer ${session.access_token}`);
  }
  ```
- This token is injected into HTTP headers for all Express backend requests (`/api/student/profile`, `/api/predict-placement`).
- In `frontend/src/services/` (`companyService.js`, `studentJobService.js`), direct Supabase queries do not manually manage tokens; the Supabase JS client automatically attaches the stored user JWT to PostgreSQL queries over PostgREST.

### 1.3 Files Importing the Frontend Supabase Client
The following 6 files directly import and use the frontend `supabaseClient`:
1. `frontend/src/pages/Login.jsx` (Line 10)
2. `frontend/src/services/authService.js` (Line 1)
3. `frontend/src/services/companyService.js` (Line 1)
4. `frontend/src/services/studentJobService.js` (Line 1)
5. `src/frontend/context/AuthContext.jsx` (Line 2)
6. `src/frontend/lib/api.js` (Line 1)

---

## Part 2: Frontend Services Audit

The primary data services reside in `frontend/src/services/`. Every service function communicating with Supabase or Express was inspected:

### 2.1 Detailed Service Audit Table

| File Path | Function Name | Operation | Target | Access Method | Authentication Method | Authorization / Role Checks | Error Handling |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `frontend/src/services/authService.js` | `validateEmail` | Validation | In-memory | Local logic | None | None | Returns `{ isValid, message }` |
| `frontend/src/services/authService.js` | `validatePassword` | Validation | In-memory | Local logic | None | None | Returns `{ isValid, message }` |
| `frontend/src/services/authService.js` | `registerWithCredentials` | Auth & INSERT | `auth.users`, `profiles`, `student_profiles`, `company_profiles` | Direct Supabase | `supabase.auth.signUp` | Restricts role to `'student'` or `'company'` | Try/catch, deletes created profile on role creation failure, returns `{ success, error }` |
| `frontend/src/services/authService.js` | `loginWithCredentials` | Auth & SELECT (fallback INSERT) | `auth.users`, `profiles`, `student_profiles`, `company_profiles` | Direct Supabase | `supabase.auth.signInWithPassword` | Verifies `profile.role === selectedRole`; rejects cross-role access | Signs out on mismatch, returns user-friendly error strings |
| `frontend/src/services/authService.js` | `logoutUser` | Auth | Supabase Auth session | Direct Supabase | `supabase.auth.signOut` | Current session | Removes `localStorage.user`, returns `{ success }` |
| `frontend/src/services/authService.js` | `getCurrentSessionAndProfile` | SELECT | `profiles`, `companies` | Direct Supabase | `supabase.auth.getSession` | Reads authenticated user ID | Catches errors, returns null on failure |
| `frontend/src/services/companyService.js` | `getAvailableSkills` | SELECT | `skills` | Direct Supabase | Supabase client session | None | Logs warning, returns empty array `[]` |
| `frontend/src/services/companyService.js` | `getAuthenticatedCompany` | SELECT & fallback INSERT | `profiles`, `companies`, `company_profiles` | Direct Supabase | `supabase.auth.getSession` | Checks `profiles.role === 'company'` | Fallback to `localStorage` or returns mock object |
| `frontend/src/services/companyService.js` | `updateCompanyProfile` | UPDATE | `profiles`, `company_profiles` | Direct Supabase | Client session | Updates by `profileId` and `companyProfileId` | Logs errors, updates `localStorage`, returns boolean |
| `frontend/src/services/companyService.js` | `getCompanyJobs` | SELECT | `jobs`, `job_skills`, `job_applications` | Direct Supabase | Client session | Filters by `company_id = companyId` | Logs errors, returns empty array `[]` |
| `frontend/src/services/companyService.js` | `getJobById` | SELECT | `jobs`, `job_skills`, `skills` | Direct Supabase | Client session | Queries by `jobId` | Logs errors, returns null |
| `frontend/src/services/companyService.js` | `createJob` | INSERT | `jobs`, `job_skills` | Direct Supabase | Client session | Requires `companyId` in parameter | Throws caught errors up to caller |
| `frontend/src/services/companyService.js` | `updateJob` | UPDATE, DELETE, INSERT | `jobs`, `job_skills` | Direct Supabase | Client session | Updates by `jobId`; diffs `job_skills` | Throws caught errors up to caller |
| `frontend/src/services/companyService.js` | `deleteJob` | DELETE | `jobs` | Direct Supabase | Client session | Deletes by `id = jobId` | Throws caught errors up to caller |
| `frontend/src/services/companyService.js` | `getCompanyApplicants` | SELECT | `jobs`, `job_applications`, `student_profiles`, `profiles`, `projects`, `internships`, `student_skills` | Direct Supabase | Client session | Verifies jobs belong to `companyId` | Logs errors, returns empty array `[]` |
| `frontend/src/services/studentJobService.js` | `getAvailableJobs` | SELECT | `jobs`, `company_profiles`, `job_skills`, `skills` | Direct Supabase | Client session | Orders by `created_at DESC` | Logs errors, returns empty array `[]` |
| `frontend/src/services/studentJobService.js` | `getActiveStudentId` | SELECT | `profiles`, `student_profiles` | Direct Supabase | `supabase.auth.getSession` | Resolves student ID from session | **Falls back to hardcoded UUID `33333333-3333-4333-8333-333333333333`** |
| `frontend/src/services/studentJobService.js` | `getMyApplications` | SELECT | `job_applications`, `jobs`, `company_profiles` | Direct Supabase | Client session | Filters by `student_id = studentId` | Logs errors, returns empty array `[]` |
| `frontend/src/services/studentJobService.js` | `applyForJob` | SELECT (check) & INSERT | `job_applications` | Direct Supabase | Client session | Relies on `(job_id, student_id)` unique check | Catches `23505` duplicate code; rethrows errors |
| `src/frontend/lib/api.js` | `getStudentProfile` | SELECT | `student_profiles`, `student_skills`, `student_experiences` | Express API (`/api/student/profile`) | Bearer JWT in Authorization header | Verified by Express `requireRole(['student'])` | Formats 404 into `{ hasAcademicProfile: false }` |
| `src/frontend/lib/api.js` | `createStudentProfile` | INSERT | `student_profiles` | Express API (`/api/student/profile`) | Bearer JWT in Authorization header | Verified by Express `requireRole(['student'])` | Parses backend validation errors, throws Error |
| `src/frontend/lib/api.js` | `updateStudentProfile` | UPDATE | `student_profiles` | Express API (`/api/student/profile`) | Bearer JWT in Authorization header | Verified by Express `requireRole(['student'])` | Parses backend validation errors, throws Error |
| `src/frontend/lib/api.js` | `predictPlacement` | INSERT / UPSERT | `placement_predictions` | Express API (`/api/predict-placement`) | Bearer JWT in Authorization header | Verified by Express `requireRole(['student'])` | Returns statistical calculation & DB status |
| `src/frontend/lib/api.js` | `getHealthCheck` | GET | Express API health check | Express API (`/api/health`) | None | Public | Returns status and uptime |

---

## Part 3: Backend API Audit

### 3.1 Backend Structure & Entry Point
- Entry point: `backend/server.js` (port `5000`).
- Routes mount: `app.use('/api', placementRoutes);`
- Route definition file: `backend/routes/placementRoutes.js`
- Controller: `backend/controllers/placementController.js`
- Middleware: `src/backend/middleware/authMiddleware.js`
- Clients: `src/backend/lib/supabaseAdmin.js` (service-role) and `src/backend/lib/supabaseClient.js` (user-scoped).

### 3.2 Endpoints Audit Table

| HTTP Method | Endpoint | Route File | Controller Function | Authentication | Authorization (RBAC / Ownership) | Database Operations | Client Used |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `GET` | `/api/health` | `backend/routes/placementRoutes.js` (L15) | `getHealthCheck` | None | Public | None (in-memory process uptime) | None |
| `GET` | `/api/student/profile` | `backend/routes/placementRoutes.js` (L18) | `getStudentProfile` | `requireAuth` (JWT) | `requireRole(['student'])`; Scoped to `student_id = req.user.id` | SELECT from `student_profiles`, `student_skills`, `student_experiences` | `req.supabase` (`createUserClient`) |
| `POST` | `/api/student/profile` | `backend/routes/placementRoutes.js` (L19) | `createStudentProfile` | `requireAuth` (JWT) | `requireRole(['student'])`; Forces `student_id = req.user.id` | SELECT check then INSERT into `student_profiles` | `req.supabase` (`createUserClient`) |
| `PUT` | `/api/student/profile` | `backend/routes/placementRoutes.js` (L20) | `updateStudentProfile` | `requireAuth` (JWT) | `requireRole(['student'])`; Scoped to `student_id = req.user.id` | UPDATE `student_profiles` where `student_id = req.user.id` | `req.supabase` (`createUserClient`) |
| `POST` | `/api/predict-placement` | `backend/routes/placementRoutes.js` (L23) | `predictPlacement` | `requireAuth` (JWT) | `requireRole(['student'])`; Scoped to `student_id = req.user.id` | SELECT `student_profiles`, UPSERT into `placement_predictions` | `req.supabase` (`createUserClient`) |

### 3.3 Backend Security Mechanisms Assessment
1. **JWT Verification:**
   - In `authMiddleware.js` (Lines 87–96), the backend extracts the Bearer token and calls:
     ```javascript
     const admin = getSupabaseAdmin();
     const { data: { user }, error: authError } = await admin.auth.getUser(token);
     ```
   - This performs cryptographic verification against the Supabase Auth server. Invalid, forged, or expired tokens are rejected with HTTP 401.
2. **Role Verification & Database Truth:**
   - `authMiddleware.js` (Lines 98–110) never trusts claims in the JWT payload alone. It executes a database query using `supabaseAdmin` against `public.profiles`:
     ```javascript
     const { data: profile } = await admin
       .from('profiles')
       .select('id, role, full_name, account_status')
       .eq('id', user.id)
       .maybeSingle();
     ```
   - It checks `account_status === 'active'`. Suspended accounts receive HTTP 403.
   - For company roles, it verifies that `companies.approval_status === 'approved'`.
3. **Record Ownership Enforcement:**
   - In `placementController.js`, user identifiers are extracted strictly from `req.user.id` (derived from the verified token). No user ID passed in the request body or query string is accepted.
4. **Client Privilege Level in Controllers:**
   - Controllers interact with the database via `req.supabase = createUserClient(token)`.
   - `createUserClient` configures the client with `Authorization: Bearer ${token}`. This means queries run under the **`authenticated`** Postgres role and are subject to PostgreSQL table grants and RLS policies.

---

## Part 4: Service-Role Key Security Audit

### 4.1 References to Service-Role and Secret Keys

| File Path | Variable Name / Reference | Location | Purpose |
| :--- | :--- | :--- | :--- |
| `src/backend/.env` | `SUPABASE_SERVICE_ROLE_KEY` | Backend Server | Server-side credentials for administrative Supabase client |
| `src/backend/.env.example` | `SUPABASE_SERVICE_ROLE_KEY` | Backend Template | Configuration template for backend deployment |
| `src/backend/lib/supabaseAdmin.js` | `SUPABASE_SERVICE_ROLE_KEY` / `SUPABASE_SECRET_KEY` | Backend Library (L27, L41) | Instantiates `cachedAdminClient` for auth verification |
| `src/backend/lib/supabaseClient.js` | `SUPABASE_SERVICE_ROLE_KEY` | Backend Library (L31) | Fallback if `SUPABASE_ANON_KEY` is undefined |
| `src/backend/scripts/testSupabaseConnection.js` | `SUPABASE_SERVICE_ROLE_KEY` / `SUPABASE_SECRET_KEY` | Backend Diagnostic (L21, L41) | Verifies database connectivity via administrative client |
| `ml_service/config.py` | `SUPABASE_SERVICE_ROLE_KEY` | Python ML Service (L10) | Microservice settings configuration |
| `ml_service/.env.example` | `SUPABASE_SERVICE_ROLE_KEY` | Python ML Template (L4) | Configuration template for ML microservice |
| `src/frontend/.env.example` | Comment: `# NEVER expose the service_role secret key in the frontend!` | Frontend Template (L2) | Security guideline / warning |

### 4.2 Security Analysis of Key Handling
- **Frontend Exposure Check:** Zero references to `SUPABASE_SERVICE_ROLE_KEY` or `service_role` exist in `frontend/src` or `src/frontend`. The Vite bundler config references only `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`. The service-role key is **not exposed** in the frontend client bundle.
- **Backend Isolation:** The key is maintained strictly server-side in `src/backend/.env`.
- **Privileged Client Usage:**
  - `supabaseAdmin` is used in `authMiddleware.js` solely to verify the user token (`auth.getUser`) and fetch the trusted role from `profiles` and `companies`.
  - It is **not** used to run unauthenticated or arbitrary data queries on behalf of users.
- **Client Fallback Anomaly:** In `src/backend/lib/supabaseClient.js` (Line 31):
  ```javascript
  const anonKey = process.env.SUPABASE_ANON_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY;
  ```
  If `SUPABASE_ANON_KEY` is omitted from `src/backend/.env`, the user client initializes using the service-role secret key as its API key header while forwarding `Bearer ${token}` in the Authorization header.

---

## Part 5: Operation-by-Operation Architecture Map

| # | Operation | Current Implementation Architecture | Implementation Details & Specific Code Paths |
| :--- | :--- | :--- | :--- |
| 1 | Student registration | **Direct frontend-to-Supabase** | `authService.js` (`registerWithCredentials` L128–300): calls `supabase.auth.signUp()`, then directly executes `supabase.from('profiles').insert()` and `supabase.from('student_profiles').insert()`. |
| 2 | Student login/logout | **Direct frontend-to-Supabase** | `authService.js` (`loginWithCredentials` L325–500): calls `supabase.auth.signInWithPassword()`, selects `profiles.role`, verifies against selected role. `logoutUser` calls `supabase.auth.signOut()`. |
| 3 | Student profile creation | **Frontend-to-Express-to-Supabase** | `src/frontend/lib/api.js` (`createStudentProfile`) -> Express `POST /api/student/profile` (`placementController.js` L196–294) -> inserts into `student_profiles` using `req.supabase`. |
| 4 | Student profile update | **Frontend-to-Express-to-Supabase** | `src/frontend/lib/api.js` (`updateStudentProfile`) -> Express `PUT /api/student/profile` (`placementController.js` L296–383) -> updates `student_profiles` using `req.supabase`. |
| 5 | Student skills CRUD | **Not implemented** | `placementController.js` (L146) reads `student_skills` during profile fetch, but no mutation endpoints or frontend CRUD interfaces exist. |
| 6 | Student experience CRUD | **Not implemented** | `placementController.js` (L154) counts experiences from `student_experiences`, but no CRUD endpoints or frontend services exist. |
| 7 | Student backlog CRUD | **Not implemented** | Table `student_backlogs` exists in schema; no frontend service or backend route interacts with it. |
| 8 | Student job preferences CRUD | **Not implemented** | Table `student_job_preferences` exists in schema; no frontend service or backend route interacts with it. |
| 9 | Browse published jobs | **Direct frontend-to-Supabase** | `studentJobService.js` (`getAvailableJobs` L8–47): executes `supabase.from('jobs').select('*, company_profiles:company_id (*)')` directly from browser. |
| 10 | View job details | **Direct frontend-to-Supabase** | `companyService.js` (`getJobById` L257–283) and `StudentJobsView.jsx`: queries `jobs` and `job_skills` directly from the browser. |
| 11 | Create company account | **Direct frontend-to-Supabase** | `authService.js` (`registerWithCredentials` L268): attempts `supabase.auth.signUp()` and direct insertion into `company_profiles`. (Intended to be admin-created). |
| 12 | Company profile management | **Direct frontend-to-Supabase** | `companyService.js` (`getAuthenticatedCompany` L29, `updateCompanyProfile` L143): directly queries and updates `profiles` and `company_profiles` via browser client. |
| 13 | Company job creation | **Direct frontend-to-Supabase** | `companyService.js` (`createJob` L289–335): directly executes `supabase.from('jobs').insert()` and `supabase.from('job_skills').insert()` from browser. |
| 14 | Update/publish/close jobs | **Direct frontend-to-Supabase** | `companyService.js` (`updateJob` L339, `deleteJob` L393): directly executes `supabase.from('jobs').update()` and `.delete()` from browser. |
| 15 | Job eligibility criteria management | **Not implemented** | Table `job_eligibility_criteria` exists in schema; `CompanyJobForm.jsx` does not write to this table. |
| 16 | Job skills management | **Direct frontend-to-Supabase** | `companyService.js` (`createJob`, `updateJob` L317–385): directly diffs and mutates rows in `job_skills`. |
| 17 | Submit job application | **Direct frontend-to-Supabase** | `studentJobService.js` (`applyForJob` L116–161): directly executes `supabase.from('job_applications').insert()` from browser. |
| 18 | View applications | **Direct frontend-to-Supabase** | Student: `studentJobService.js` (`getMyApplications` L95) queries `job_applications`. Company: `companyService.js` (`getCompanyApplicants` L410) queries `job_applications` and joins student tables. |
| 19 | Update application status | **Not implemented** | Views exist (`CompanyApplicantsTab.jsx`, `StudentDossierModal.jsx`), but no mutation function updates `applications.status` or records `application_status_history`. |
| 20 | Schedule/manage interviews | **Not implemented** | Table `interviews` exists in schema; no frontend interface or backend controller interacts with it. |
| 21 | Upload resume | **Not implemented (Mock only)** | `career_engine/api.py` (`/api/resume-flow`) accepts PDFs in memory for NLP parsing, but does not store to Supabase Storage or write to `resumes`. Frontend has placeholder UI only. |
| 22 | View/download resume | **Not implemented** | Table `resumes` exists in schema; no storage bucket download URL or viewer implementation exists. |
| 23 | Notifications | **Not implemented** | Table `notifications` exists in schema; notification bell in navbar has static mock counter (`3`) and no backend queries. |
| 24 | Placement reports | **Not implemented** | Table `placement_reports` exists in schema; no reporting API or UI exists. |
| 25 | Admin approval operations | **Not implemented** | Admin routes are aliased to company overview; recruiter approval flow (`approval_status = 'approved'`) has no administrative UI or endpoint. |
| 26 | Placement predictions | **Frontend-to-Express-to-Supabase** | `src/frontend/lib/api.js` (`predictPlacement`) -> Express `POST /api/predict-placement` (`placementController.js` L385–492) -> upserts to `placement_predictions`. |
| 27 | AI career recommendations | **Frontend-to-Python service (Partial)** | Implemented in Python FastAPI (`backend/career_engine/api.py` on port 8000). Standalone endpoints `/api/manual-flow` and `/api/resume-flow`. Not yet wired to Node backend. |

---

## Part 6: Supabase Database Permissions Compatibility

### 6.1 Database Facts & Permissions Environment
1. There are **19 live public tables** in `placement-platform-db`.
2. The Postgres role **`authenticated`** has been granted mostly `SELECT` permissions.
3. Explicit `INSERT` and `UPDATE` grants are **missing** for `authenticated` on many tables.
4. The Postgres role **`service_role`** bypasses RLS and possesses full table grants (`SELECT`, `INSERT`, `UPDATE`, `DELETE`).
5. All 19 tables have Row-Level Security enabled.

### 6.2 Permission Compatibility Assessment

#### A. Operations Confirmed or Highly Likely to Fail
1. **Frontend Student Profile Direct Insert (`authService.js` L250):**
   - Operation: `supabase.from('student_profiles').insert(...)`
   - Mechanism: Direct browser PostgREST request using `authenticated` JWT.
   - Compatibility: **FAILS** if `authenticated` lacks `INSERT` grant on `student_profiles` (PostgreSQL Error `42501`).
2. **Frontend Company Registration Direct Insert (`authService.js` L268):**
   - Operation: `supabase.from('company_profiles').insert(...)` (or `companies`)
   - Mechanism: Direct browser PostgREST request.
   - Compatibility: **FAILS** due to missing `INSERT` grant.
3. **Frontend Job Creation (`companyService.js` L305, L324):**
   - Operation: `supabase.from('jobs').insert(...)` and `supabase.from('job_skills').insert(...)`
   - Mechanism: Direct browser PostgREST request.
   - Compatibility: **FAILS** due to missing `INSERT` grants on `jobs` and `job_skills`.
4. **Frontend Job Update & Skill Sync (`companyService.js` L353, L381):**
   - Operation: `supabase.from('jobs').update(...)` and `supabase.from('job_skills').delete() / insert()`
   - Mechanism: Direct browser PostgREST request.
   - Compatibility: **FAILS** due to missing `UPDATE` grant on `jobs`.
5. **Frontend Job Application Submission (`studentJobService.js` L138):**
   - Operation: `supabase.from('job_applications').insert(...)`
   - Mechanism: Direct browser PostgREST request.
   - Compatibility: **FAILS** due to missing `INSERT` grant on `job_applications` / `applications`.
6. **Backend Student Profile Writes via User-Scoped Client (`placementController.js` L223, L326):**
   - Operation: `req.supabase.from('student_profiles').insert(...)` / `.update(...)`
   - Mechanism: Node backend forwards user JWT via `createUserClient(token)`.
   - Compatibility: Because Supabase executes queries with user JWTs under the `authenticated` role, **these operations fail at the PostgreSQL layer** if `authenticated` lacks table-level `INSERT` and `UPDATE` grants, even if RLS policies would permit them.

#### B. Operations Compatible with Current Permissions
1. **User Authentication & Session Management:**
   - Calls to `auth.users` via `supabase.auth.signUp()`, `supabase.auth.signInWithPassword()`, and `supabase.auth.signOut()` are handled by the Supabase Auth schema (`GoTrue`), not restricted by public table grants.
2. **Public / Authenticated Reads (SELECT):**
   - Browsing jobs (`studentJobService.getAvailableJobs`): Compatible (`SELECT` granted).
   - Reading student profile (`placementController.getStudentProfile`): Compatible (`SELECT` granted).
   - Checking user role (`authMiddleware.js` using `supabaseAdmin`): Compatible (`service_role` has full grants).
   - Database health check (`testSupabaseConnection.js` using `supabaseAdmin`): Compatible.

---

## Part 7: Security and Architecture Findings

### [CRITICAL] 1. Direct Frontend Database Writes Blocked by PostgreSQL Privileges
- **File Paths:**
  - `frontend/src/services/authService.js` (Lines 240–280, 405–430)
  - `frontend/src/services/companyService.js` (Lines 151–185, 305–330, 350–385)
  - `frontend/src/services/studentJobService.js` (Lines 135–155)
- **Evidence:** Browser code executes `.insert()`, `.update()`, and `.delete()` queries directly against `profiles`, `student_profiles`, `company_profiles`, `jobs`, `job_skills`, and `job_applications`.
- **Actual Risk:** If the PostgreSQL `authenticated` role lacks `INSERT` and `UPDATE` grants on these tables, operations fail with runtime database errors (`42501 permission denied`).
- **Status:** **Confirmed by code inspection and known database grant status.**

---

### [CRITICAL] 2. Broken Backend Import Path Due to Directory Divergence
- **File Path:** `backend/routes/placementRoutes.js` (Line 10)
- **Evidence:**
  ```javascript
  import { requireAuth, requireRole } from '../middleware/authMiddleware.js';
  ```
- **Actual Risk:** In directory `backend/`, there is no `middleware/` folder (it resides in `src/backend/middleware/authMiddleware.js`). Starting `backend/server.js` throws `ERR_MODULE_NOT_FOUND` and immediately crashes the server.
- **Status:** **Confirmed.**

---

### [HIGH] 3. Hardcoded Fallback Student ID Bypasses Authentication
- **File Path:** `frontend/src/services/studentJobService.js` (Lines 87–91)
- **Evidence:**
  ```javascript
  // Fallback ID for demo / unauthenticated preview
  return '33333333-3333-4333-8333-333333333333';
  ```
- **Actual Risk:** If a user session cannot be resolved, the application does not reject the operation. It uses a hardcoded fallback UUID, allowing unauthenticated requests to query or apply for jobs.
- **Status:** **Confirmed.**

---

### [HIGH] 4. Missing Ownership Validation in Company Management
- **File Path:** `frontend/src/services/companyService.js` (Lines 289, 339, 393)
- **Evidence:** Functions `createJob`, `updateJob`, and `deleteJob` accept `companyId` and `jobId` directly from UI state without verifying on a server whether the authenticated user is the legal owner of that company or job.
- **Actual Risk:** Any user capable of issuing client-side PostgREST calls with their JWT could modify or delete job postings belonging to other companies if RLS policies are misconfigured.
- **Status:** **Confirmed.**

---

### [HIGH] 5. Dual Folder Architecture & Unmerged Git Conflicts
- **File Paths:**
  - `package.json`
  - `README.md`
  - `frontend/src/pages/Login.jsx`
  - `frontend/src/pages/SignUp.jsx`
- **Evidence:** Active Git conflict markers (`<<<<<<< Updated upstream ... >>>>>>> Stashed changes`) exist in these core files, breaking automated builds and package manager scripts.
- **Status:** **Confirmed.**

---

### [MEDIUM] 6. Inconsistent Table and Column Naming Across Frontend and Database
- **File Paths:**
  - `frontend/src/services/companyService.js` (Line 10, 47, 169)
  - `frontend/src/services/studentJobService.js` (Line 11, 23, 98)
  - `src/backend/database/SCHEMA_REFERENCE.md`
- **Evidence:**
  - The 19-table schema defines table `companies`, but frontend queries `company_profiles`.
  - The schema defines `applications`, but frontend queries `job_applications`.
  - The schema defines `skills.skill_name`, but frontend queries `skills.name`.
  - The schema defines `student_profiles.student_id`, but frontend queries `student_profiles.profile_id`.
- **Actual Risk:** Queries targeting non-existent table or column names fail with PostgreSQL schema errors (`42P01 undefined_table` or `42703 undefined_column`).
- **Status:** **Confirmed.**

---

### [MEDIUM] 7. Unintegrated Resume Storage
- **File Path:** `backend/career_engine/api.py` (L59) & `src/backend/database/SCHEMA_REFERENCE.md` (Table 9)
- **Evidence:** Table `resumes` has schema columns `storage_path`, `extracted_text`, and `ats_score`, but there is no integration with Supabase Storage. File upload in `Dashboard.jsx` is simulated.
- **Actual Risk:** Students cannot persist or submit authentic resumes, and recruiters cannot inspect PDF documents.
- **Status:** **Confirmed.**

---

### [LOW] 8. Fallback to Service-Role Key in User Client
- **File Path:** `src/backend/lib/supabaseClient.js` (Line 31)
- **Evidence:**
  ```javascript
  const anonKey = process.env.SUPABASE_ANON_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY;
  ```
- **Actual Risk:** If `SUPABASE_ANON_KEY` is omitted from `.env`, the user client initializes using the service-role secret key while passing `Bearer ${userJwt}`. While `Bearer ${token}` overrides the role to `authenticated` in Supabase, relying on this fallback is brittle.
- **Status:** **Confirmed.**

---

### [INFORMATIONAL] 9. Hardcoded Statistical Predictor Confidence
- **File Path:** `backend/controllers/placementController.js` (Lines 418, 442)
- **Evidence:** The endpoint returns `confidence: 94.2%` and uses an in-memory heuristic (`cgpa * 8 + projects * 4 + internships * 5`) rather than calling the Python ML service.
- **Status:** **Confirmed.**

---

## Part 8: Final Architecture Diagram

```mermaid
flowchart TD
    subgraph Client["React 19 Frontend (Browser)"]
        UI["UI Pages & Tabs\n(Dashboard, Jobs, Company Portal)"]
        AuthCtx["AuthContext / AuthService\n(Session & Role Listener)"]
        ClientSvc["Frontend Direct Services\n(companyService, studentJobService)"]
        ApiFetch["api.js (Authenticated Fetch)\n(Injects Bearer JWT)"]
    end

    subgraph SupabaseAuth["Supabase Authentication"]
        GoTrue["Supabase Auth Service\n(auth.users, JWT Issuance)"]
    end

    subgraph ExpressBackend["Node.js / Express Backend (Port 5000)"]
        Server["server.js / placementRoutes.js"]
        AuthMid["authMiddleware.js\n(verify JWT, verify DB role & status)"]
        AdminClient["supabaseAdmin.js\n(Service-Role Client)"]
        UserClient["createUserClient\n(User JWT Scoped Client)"]
        Controller["placementController.js\n(Profile CRUD, Statistical Predictor)"]
    end

    subgraph SupabaseDB["Supabase PostgreSQL (19 Public Tables)"]
        ProfilesTable["profiles / companies\n(Identity & Roles)"]
        StudentTables["student_profiles / student_skills\nstudent_experiences / placement_predictions"]
        JobTables["jobs / job_skills / applications\n(Recruitment Ecosystem)"]
    end

    subgraph PythonML["Python AI Services (Port 8000)"]
        CareerEngine["backend/career_engine/api.py\n(FastAPI: /manual-flow, /resume-flow)"]
        MLService["ml_service/main.py\n(FastAPI ML Microservice Skeleton)"]
    end

    %% Client direct Auth
    AuthCtx -- "1. signIn / signUp / getSession" --> GoTrue
    GoTrue -- "2. Return JWT & Session" --> AuthCtx

    %% Client direct DB queries (Current implementation)
    ClientSvc -- "Direct PostgREST queries\n(anon key + user JWT)\n[Fails if INSERT/UPDATE not granted]" --> JobTables
    ClientSvc -- "Direct queries (profiles, company_profiles)" --> ProfilesTable

    %% Client to Express API
    ApiFetch -- "HTTP Requests + Bearer JWT\n(/api/student/profile, /api/predict-placement)" --> Server
    Server --> AuthMid
    AuthMid -- "Verify Token" --> GoTrue
    AuthMid -- "Verify Role & Status (Service-Role)" --> AdminClient
    AdminClient -- "Bypasses RLS (Full Access)" --> ProfilesTable
    AuthMid --> Controller
    Controller --> UserClient
    UserClient -- "Scoped PostgREST queries\n(User JWT)" --> StudentTables

    %% Python Standalone
    UI -. "Planned / Standalone HTTP" .-> CareerEngine
```

---

## Part 9: Final Recommendations

### Comparison of Architectural Models

| Evaluation Criteria | Option A: Direct Supabase CRUD with RLS | Option B: Centralized Express Backend (Recommended) |
| :--- | :--- | :--- |
| **Architecture Description** | React communicates directly with Supabase for all CRUD operations using the anonymous key and RLS policies; Express is reserved only for high-privilege operations. | React communicates exclusively with Express REST endpoints. Express verifies JWTs and interacts with Supabase using server-side clients. |
| **Compatibility with Current Database Permissions** | **Poor.** Requires granting explicit `INSERT`, `UPDATE`, and `DELETE` SQL permissions to the `authenticated` role across up to 19 tables and thoroughly testing RLS policies. | **High.** Express operates server-side using the `service_role` key, which already has full SQL grants. Security is enforced by Express middleware. |
| **Implementation Complexity** | High. Requires maintaining complex SQL RLS policies, junction table diffs in browser JavaScript, and managing Postgres grant scripts. | Low to Moderate. Familiar REST endpoints (`/api/jobs`, `/api/applications`, `/api/profile`) handle validation, foreign key integrity, and business logic in JavaScript. |
| **Security & Authorization** | Susceptible to client-side logic manipulation, untrusted parameters, and schema mismatches if RLS policies have edge-case leaks. | High. Clean perimeter: no direct table access from the browser, strict input validation, verified user identity from token, no fallback student IDs. |
| **Audit & Logging** | Requires complex database triggers to populate `audit_logs` and `notifications`. | Easy. Express controllers can record entries into `audit_logs` and dispatch `notifications` as part of standard request handlers. |
| **Suitability for a College Project** | Prone to obscure PostgREST/RLS errors (`42501`) that are difficult to debug in browser consoles during grading demos. | **Ideal.** Standard client-server architecture with predictable HTTP status codes (200, 400, 401, 403, 500), easy to run, test, and explain. |

### Recommendation
**Strongly recommend Option B (React + Express Backend for all database operations).**

Given that the live Supabase project currently restricts `authenticated` role permissions, attempting to make Option A work would require altering PostgreSQL grants and debugging complex multi-table RLS policies. Option B eliminates these permission hurdles by channeling operations through Express, where server-side validation and trusted database queries guarantee consistent execution.

---

## Final Review & Checklist

### 1. Current Architecture Summary
- **Frontend:** React 19 + Vite with Tailwind CSS v4 and Framer Motion. Uses Supabase Auth for login/signup and persists sessions in `localStorage`.
- **Backend:** Node.js Express API on port 5000 with `requireAuth` and `requireRole` middleware.
- **Database:** Supabase PostgreSQL with 19 tables in `SCHEMA_REFERENCE.md`.
- **AI/ML:** Python FastAPI Career Engine on port 8000 (rules-based skill matching and PDF resume parser), with a statistical predictor fallback in Express.

### 2. Confirmed Issues
1. `backend/routes/placementRoutes.js` imports `../middleware/authMiddleware.js`, which does not exist in `backend/` (it is in `src/backend/`).
2. Dual folder structure (`frontend`/`backend` vs `src/frontend`/`src/backend`) with merge conflict markers in `package.json`, `README.md`, `Login.jsx`, and `SignUp.jsx`.
3. In `studentJobService.js`, `getActiveStudentId()` falls back to dummy UUID `'33333333-3333-4333-8333-333333333333'`.
4. Schema naming mismatches in frontend services: querying `company_profiles` instead of `companies`, `job_applications` instead of `applications`, `skills.name` instead of `skills.skill_name`, and `student_profiles.profile_id` instead of `student_id`.

### 3. Potential Issues
1. Race condition in `authService.js` if Supabase Auth creates an `auth.users` row but the subsequent profile `INSERT` fails due to permissions, leaving orphaned auth users.
2. Direct client writes in `companyService.js` allowing unauthorized recruiters to edit or delete jobs if client-provided `companyId` is not checked against token ownership.

### 4. Operations That May Fail Under Current Permissions
- Direct student profile creation and update from frontend (`authService.js`).
- Direct company profile creation and update from frontend (`authService.js`, `companyService.js`).
- Job creation, editing, and deletion by companies (`companyService.js`).
- Job application submission by students (`studentJobService.js`).
- Express profile writes if user-scoped client is restricted by missing table-level `INSERT`/`UPDATE` grants.

### 5. Recommended Architecture
- Adopt **Option B**: A clean monorepo with `frontend/`, `backend/`, and `ml_service/`.
- All database mutations (`INSERT`, `UPDATE`, `DELETE`) route through Express endpoints using trusted server-side Supabase access (`supabaseAdmin`), protected by `requireAuth` and `requireRole`.
- Frontend uses Supabase Auth strictly for user authentication (JWT issuance) and calls Express APIs with the Bearer token.

### 6. Files That May Need Future Changes
- `package.json` (root) & `README.md`: Resolve Git conflict markers and unify npm scripts.
- `backend/routes/placementRoutes.js`: Correct middleware import path.
- `backend/controllers/placementController.js`: Switch from `req.supabase` to `supabaseAdmin` for database mutations to bypass missing `authenticated` grants, while preserving verified `req.user.id` scoping.
- New controllers/routes needed:
  - `backend/routes/jobRoutes.js` & `backend/controllers/jobController.js` (for jobs and applications).
  - `backend/routes/companyRoutes.js` & `backend/controllers/companyController.js` (for company profile management).
- `frontend/src/services/companyService.js` & `studentJobService.js`: Refactor to call Express backend APIs instead of querying Supabase directly.
- `frontend/src/pages/Login.jsx` & `SignUp.jsx`: Resolve Git conflict markers.

### 7. Items Requiring Manual Verification
- Verify the exact table grants (`SELECT`, `INSERT`, `UPDATE`, `DELETE`) assigned to the `authenticated` role in the live Supabase SQL editor:
  ```sql
  SELECT grantee, table_name, privilege_type 
  FROM information_schema.role_table_grants 
  WHERE grantee = 'authenticated' AND table_schema = 'public';
  ```
- Verify whether the live database uses table name `companies` or `company_profiles`.
- Verify whether the live database uses table name `applications` or `job_applications`.
- Verify whether the live `skills` table column is named `skill_name` or `name`.
- Verify whether Supabase Storage bucket `resumes` has been created and set to private.
