# Supabase PostgreSQL Database Schema & Architecture Reference

**Project Name:** `placement-platform-db`
**Supabase Project URL:** `https://dlmripbvdszdmsrecyto.supabase.co`
**Source of Truth:** Live Supabase PostgreSQL metadata (19 `public` tables, 1 private Storage bucket, 0 PostgREST RPC functions)
**Row-Level Security (RLS):** Enabled on **all 19 tables**

---

## 1. Architecture Overview & Entity Relationships

The schema models identity, academic profiling, private resume storage, company recruitment, applications/interviews, placement verification, ML prediction persistence, notifications, and security auditing:

1. **Core Identity:**
   - [`profiles`](#1-profiles) (`id` = `auth.users.id`) stores system role (`student`, `company`, `admin`, `tpo`), `account_status`, and `must_change_password`.
2. **Actor Extensions:**
   - [`student_profiles`](#3-student_profiles) (`student_id` -> `profiles.id`, UNIQUE)
   - [`companies`](#2-companies) (`profile_id` -> `profiles.id`, UNIQUE, `approval_status` defaulting to `'pending'`)
3. **Student Profile Ecosystem (Scoped to `student_profiles.id`):**
   - [`student_skills`](#7-student_skills) (composite PK `(student_id, skill_id)` -> [`skills`](#6-skills))
   - [`student_experiences`](#5-student_experiences) (`experience_type`, `title`, `organization_name`, `technologies`, dates, `is_current`)
   - [`student_backlogs`](#4-student_backlogs) (`subject_name`, `semester`, `status`)
   - [`student_job_preferences`](#8-student_job_preferences) (`preference_type`, `preference_value`)
   - [`resumes`](#9-resumes) (metadata + private bucket `storage_path` + `extracted_text` / `extracted_skills` / `ats_score`)
4. **Recruitment & Jobs Ecosystem:**
   - [`jobs`](#10-jobs) (`company_id` -> `companies.id`)
   - [`job_eligibility_criteria`](#11-job_eligibility_criteria) (`job_id` -> `jobs.id`)
   - [`job_skills`](#12-job_skills) (composite PK `(job_id, skill_id)` -> `jobs.id`, `skills.id`)
5. **Application Lifecycle:**
   - [`applications`](#13-applications) (`student_id` -> `student_profiles.id`, `job_id` -> `jobs.id`, `resume_id` -> `resumes.id`)
   - [`application_status_history`](#17-application_status_history) (`application_id` -> `applications.id`, `changed_by_profile_id` -> `profiles.id`)
   - [`interviews`](#14-interviews) (`application_id` -> `applications.id`)
6. **Analytics, Outcomes & Machine Learning:**
   - [`placement_predictions`](#16-placement_predictions) (`student_id` -> `student_profiles.id`, UNIQUE)
   - [`placement_reports`](#15-placement_reports) (`student_id` -> `student_profiles.id`, `company_id` -> `companies.id`, `reviewed_by` -> `profiles.id`)
7. **System Operations:**
   - [`notifications`](#18-notifications) (`recipient_profile_id` -> `profiles.id`)
   - [`audit_logs`](#19-audit_logs) (`actor_profile_id` -> `profiles.id`, nullable)

---

## 2. Entity-Relationship Diagram (Verified Live 19 Tables)

```mermaid
erDiagram
    profiles ||--o| companies : "profile_id"
    profiles ||--o| student_profiles : "student_id"
    profiles ||--o{ notifications : "recipient_profile_id"
    profiles ||--o{ audit_logs : "actor_profile_id"
    profiles ||--o{ placement_reports : "reviewed_by"
    profiles ||--o{ application_status_history : "changed_by_profile_id"

    student_profiles ||--o{ student_backlogs : "student_id"
    student_profiles ||--o{ student_experiences : "student_id"
    student_profiles ||--o{ student_skills : "student_id"
    student_profiles ||--o{ student_job_preferences : "student_id"
    student_profiles ||--o{ resumes : "student_id"
    student_profiles ||--o{ applications : "student_id"
    student_profiles ||--o| placement_predictions : "student_id"
    student_profiles ||--o{ placement_reports : "student_id"

    skills ||--o{ student_skills : "skill_id"
    skills ||--o{ job_skills : "skill_id"

    companies ||--o{ jobs : "company_id"
    companies ||--o{ placement_reports : "company_id"

    jobs ||--o{ job_eligibility_criteria : "job_id"
    jobs ||--o{ job_skills : "job_id"
    jobs ||--o{ applications : "job_id"

    resumes ||--o{ applications : "resume_id"

    applications ||--o{ application_status_history : "application_id"
    applications ||--o{ interviews : "application_id"
```

---

## 3. Table Specifications (Live Schema Verified)

---

### 1. `profiles`
User identity and core role metadata linked to Supabase Auth (`auth.users`).

- **RLS Enabled:** Yes

| Column Name | Data Type | Nullable | Default | Constraints | References |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `id` | `uuid` | NO | None | PRIMARY KEY | `auth.users(id)` |
| `role` | `text` | NO | `'student'` | | |
| `full_name` | `text` | YES | None | | |
| `account_status` | `text` | NO | `'active'` | | |
| `must_change_password` | `boolean` | NO | `false` | | |
| `created_at` | `timestamptz` | NO | `now()` | | |
| `updated_at` | `timestamptz` | NO | `now()` | | |

---

### 2. `companies`
Registered employer companies and recruiters.

- **RLS Enabled:** Yes

| Column Name | Data Type | Nullable | Default | Constraints | References |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `id` | `uuid` | NO | `gen_random_uuid()` | PRIMARY KEY | |
| `profile_id` | `uuid` | NO | None | UNIQUE, FK | `profiles(id)` |
| `company_name` | `text` | NO | None | | |
| `description` | `text` | YES | None | | |
| `website_url` | `text` | YES | None | | |
| `industry` | `text` | YES | None | | |
| `approval_status` | `text` | NO | `'pending'` | | |
| `created_at` | `timestamptz` | NO | `now()` | | |
| `updated_at` | `timestamptz` | NO | `now()` | | |

---

### 3. `student_profiles`
Academic records and educational background of enrolled students.

- **RLS Enabled:** Yes

| Column Name | Data Type | Nullable | Default | Constraints | References |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `id` | `uuid` | NO | `gen_random_uuid()` | PRIMARY KEY | |
| `student_id` | `uuid` | NO | None | UNIQUE, FK | `profiles(id)` |
| `college_name` | `text` | YES | None | | |
| `degree` | `text` | YES | None | | |
| `branch` | `text` | YES | None | | |
| `graduation_year` | `integer` | YES | None | | |
| `cgpa` | `numeric` | YES | None | | |
| `cgpa_scale` | `numeric` | YES | None | | |
| `created_at` | `timestamptz` | NO | `now()` | | |
| `updated_at` | `timestamptz` | NO | `now()` | | |

---

### 4. `student_backlogs`
Backlog tracking (active and historical) for student eligibility checks.

- **RLS Enabled:** Yes

| Column Name | Data Type | Nullable | Default | Constraints | References |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `id` | `uuid` | NO | `gen_random_uuid()` | PRIMARY KEY | |
| `student_id` | `uuid` | NO | None | FK | `student_profiles(id)` |
| `subject_name` | `text` | NO | None | | |
| `semester` | `integer` | NO | None | | |
| `status` | `text` | NO | `'active'` | | |
| `created_at` | `timestamptz` | NO | `now()` | | |
| `updated_at` | `timestamptz` | NO | `now()` | | |

---

### 5. `student_experiences`
Internships, work experience, projects, and research entries.

- **RLS Enabled:** Yes

| Column Name | Data Type | Nullable | Default | Constraints | References |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `id` | `uuid` | NO | `gen_random_uuid()` | PRIMARY KEY | |
| `student_id` | `uuid` | NO | None | FK | `student_profiles(id)` |
| `experience_type` | `text` | NO | None | | |
| `title` | `text` | NO | None | | |
| `organization_name` | `text` | YES | None | | |
| `description` | `text` | YES | None | | |
| `technologies` | `text[]` | YES | None | | |
| `start_date` | `date` | YES | None | | |
| `end_date` | `date` | YES | None | | |
| `is_current` | `boolean` | NO | `false` | | |
| `created_at` | `timestamptz` | NO | `now()` | | |
| `updated_at` | `timestamptz` | NO | `now()` | | |

---

### 6. `skills`
Master catalog of standardized technical and soft skills.

- **RLS Enabled:** Yes

| Column Name | Data Type | Nullable | Default | Constraints | References |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `id` | `uuid` | NO | `gen_random_uuid()` | PRIMARY KEY | |
| `skill_name` | `text` | NO | None | | |
| `normalized_name` | `text` | YES | None | | |
| `category` | `text` | NO | `'technical'` | | |
| `created_at` | `timestamptz` | NO | `now()` | | |

---

### 7. `student_skills`
Skills tagged by students with self-assessed proficiency.

- **RLS Enabled:** Yes

| Column Name | Data Type | Nullable | Default | Constraints | References |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `student_id` | `uuid` | NO | None | COMPOSITE PK, FK | `student_profiles(id)` |
| `skill_id` | `uuid` | NO | None | COMPOSITE PK, FK | `skills(id)` |
| `proficiency_level` | `text` | NO | `'beginner'` | | |
| `created_at` | `timestamptz` | NO | `now()` | | |

---

### 8. `student_job_preferences`
Job role, location, and work mode preferences specified by students.

- **RLS Enabled:** Yes

| Column Name | Data Type | Nullable | Default | Constraints | References |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `id` | `uuid` | NO | `gen_random_uuid()` | PRIMARY KEY | |
| `student_id` | `uuid` | NO | None | FK | `student_profiles(id)` |
| `preference_type` | `text` | NO | None | | |
| `preference_value` | `text` | NO | None | | |
| `created_at` | `timestamptz` | NO | `now()` | | |

---

### 9. `resumes`
Uploaded resume documents, ATS scores, and extracted skills.

- **RLS Enabled:** Yes

| Column Name | Data Type | Nullable | Default | Constraints | References |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `id` | `uuid` | NO | `gen_random_uuid()` | PRIMARY KEY | |
| `student_id` | `uuid` | NO | None | FK | `student_profiles(id)` |
| `file_name` | `text` | NO | None | | |
| `storage_path` | `text` | NO | None | | |
| `file_type` | `text` | NO | None | | |
| `file_size_bytes` | `int64` | NO | None | | |
| `is_active` | `boolean` | NO | `true` | | |
| `extracted_text` | `text` | YES | None | | |
| `extracted_skills` | `jsonb` | YES | None | | |
| `ats_score` | `numeric` | YES | None | | |
| `uploaded_at` | `timestamptz` | NO | `now()` | | |
| `updated_at` | `timestamptz` | NO | `now()` | | |

---

### 10. `jobs`
Job openings and campus hiring drives posted by companies.

- **RLS Enabled:** Yes

| Column Name | Data Type | Nullable | Default | Constraints | References |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `id` | `uuid` | NO | `gen_random_uuid()` | PRIMARY KEY | |
| `company_id` | `uuid` | NO | None | FK | `companies(id)` |
| `title` | `text` | NO | None | | |
| `description` | `text` | NO | None | | |
| `location` | `text` | YES | None | | |
| `work_mode` | `text` | NO | `'onsite'` | | |
| `employment_type` | `text` | NO | None | | |
| `salary_min` | `numeric` | YES | None | | |
| `salary_max` | `numeric` | YES | None | | |
| `application_deadline` | `timestamptz` | YES | None | | |
| `openings` | `integer` | NO | `1` | | |
| `external_application_url` | `text` | YES | None | | |
| `status` | `text` | NO | `'draft'` | | |
| `published_at` | `timestamptz` | YES | None | | |
| `created_at` | `timestamptz` | NO | `now()` | | |
| `updated_at` | `timestamptz` | NO | `now()` | | |

---

### 11. `job_eligibility_criteria`
Academic threshold criteria required to apply for specific jobs.

- **RLS Enabled:** Yes

| Column Name | Data Type | Nullable | Default | Constraints | References |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `id` | `uuid` | NO | `gen_random_uuid()` | PRIMARY KEY | |
| `job_id` | `uuid` | NO | None | UNIQUE COMPOSITE, FK | `jobs(id)` |
| `degree` | `text` | NO | None | UNIQUE COMPOSITE | |
| `branch` | `text` | NO | None | UNIQUE COMPOSITE | |
| `graduation_year` | `smallint` | NO | None | UNIQUE COMPOSITE | |
| `min_cgpa` | `numeric` | YES | None | | |
| `cgpa_scale` | `numeric` | YES | None | | |
| `max_active_backlogs` | `smallint` | YES | None | | |
| `max_historical_backlogs` | `smallint` | YES | None | | |
| `created_at` | `timestamptz` | NO | `now()` | | |
| `updated_at` | `timestamptz` | NO | `now()` | | |

---

### 12. `job_skills`
Required and preferred skills associated with job listings.

- **RLS Enabled:** Yes

| Column Name | Data Type | Nullable | Default | Constraints | References |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `job_id` | `uuid` | NO | None | COMPOSITE PK, FK | `jobs(id)` |
| `skill_id` | `uuid` | NO | None | COMPOSITE PK, FK | `skills(id)` |
| `requirement_type` | `text` | NO | None | | |
| `created_at` | `timestamptz` | NO | `now()` | | |

---

### 13. `applications`
Student job applications and hiring workflow statuses.

- **RLS Enabled:** Yes

| Column Name | Data Type | Nullable | Default | Constraints | References |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `id` | `uuid` | NO | `gen_random_uuid()` | PRIMARY KEY | |
| `student_id` | `uuid` | NO | None | UNIQUE COMPOSITE, FK | `student_profiles(id)` |
| `job_id` | `uuid` | NO | None | UNIQUE COMPOSITE, FK | `jobs(id)` |
| `resume_id` | `uuid` | NO | None | FK | `resumes(id)` |
| `status` | `text` | NO | `'Submitted'` | | |
| `applied_at` | `timestamptz` | NO | `now()` | | |
| `updated_at` | `timestamptz` | NO | `now()` | | |

---

### 14. `interviews`
Interview rounds scheduled for applicants.

- **RLS Enabled:** Yes

| Column Name | Data Type | Nullable | Default | Constraints | References |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `id` | `uuid` | NO | `gen_random_uuid()` | PRIMARY KEY | |
| `application_id` | `uuid` | NO | None | FK | `applications(id)` |
| `round_name` | `text` | NO | None | | |
| `interview_mode` | `text` | NO | None | | |
| `scheduled_at` | `timestamptz` | NO | None | | |
| `meeting_link` | `text` | YES | None | | |
| `venue` | `text` | YES | None | | |
| `instructions` | `text` | YES | None | | |
| `status` | `text` | NO | `'scheduled'` | | |
| `created_at` | `timestamptz` | NO | `now()` | | |
| `updated_at` | `timestamptz` | NO | `now()` | | |

---

### 15. `placement_reports`
Final placement verification, salary verification, and TPO approval.

- **RLS Enabled:** Yes

| Column Name | Data Type | Nullable | Default | Constraints | References |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `id` | `uuid` | NO | `gen_random_uuid()` | PRIMARY KEY | |
| `student_id` | `uuid` | NO | None | FK | `student_profiles(id)` |
| `company_id` | `uuid` | YES | None | FK | `companies(id)` |
| `job_title` | `text` | NO | None | | |
| `placement_type` | `text` | NO | `'full_time'` | | |
| `placement_date` | `date` | YES | None | | |
| `salary_amount` | `numeric` | YES | None | | |
| `status` | `text` | NO | `'pending'` | | |
| `reviewed_by` | `uuid` | YES | None | FK | `profiles(id)` |
| `reviewed_at` | `timestamptz` | YES | None | | |
| `review_notes` | `text` | YES | None | | |
| `created_at` | `timestamptz` | NO | `now()` | | |
| `updated_at` | `timestamptz` | NO | `now()` | | |

---

### 16. `placement_predictions`
Latest ML/statistical placement prediction and probability score per student (single-row-per-student due to `UNIQUE(student_id)`).

- **RLS Enabled:** Yes

| Column Name | Data Type | Nullable | Default | Constraints | References |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `id` | `uuid` | NO | `gen_random_uuid()` | PRIMARY KEY | |
| `student_id` | `uuid` | NO | None | UNIQUE, FK | `student_profiles(id)` |
| `prediction_label` | `text` | NO | None | | |
| `placement_probability` | `numeric` | YES | None | | |
| `confidence` | `numeric` | YES | None | | |
| `model_version` | `text` | NO | None | | |
| `model_output` | `jsonb` | YES | None | | |
| `predicted_at` | `timestamptz` | NO | `now()` | | |
| `updated_at` | `timestamptz` | NO | `now()` | | |

---

### 17. `application_status_history`
Audit timeline tracking state transitions of job applications.

- **RLS Enabled:** Yes

| Column Name | Data Type | Nullable | Default | Constraints | References |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `id` | `uuid` | NO | `gen_random_uuid()` | PRIMARY KEY | |
| `application_id` | `uuid` | NO | None | FK | `applications(id)` |
| `previous_status` | `text` | YES | None | | |
| `new_status` | `text` | NO | None | | |
| `changed_by_profile_id` | `uuid` | YES | None | FK | `profiles(id)` |
| `change_note` | `text` | YES | None | | |
| `changed_at` | `timestamptz` | NO | `now()` | | |

---

### 18. `notifications`
In-app and email notification events dispatched to users.

- **RLS Enabled:** Yes

| Column Name | Data Type | Nullable | Default | Constraints | References |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `id` | `uuid` | NO | `gen_random_uuid()` | PRIMARY KEY | |
| `recipient_profile_id` | `uuid` | NO | None | FK | `profiles(id)` |
| `notification_type` | `text` | NO | None | | |
| `title` | `text` | NO | None | | |
| `message` | `text` | NO | None | | |
| `related_entity_type` | `text` | YES | None | | |
| `related_entity_id` | `uuid` | YES | None | | |
| `is_read` | `boolean` | NO | `false` | | |
| `read_at` | `timestamptz` | YES | None | | |
| `email_status` | `text` | YES | None | | |
| `email_sent_at` | `timestamptz` | YES | None | | |
| `email_error` | `text` | YES | None | | |
| `created_at` | `timestamptz` | NO | `now()` | | |

---

### 19. `audit_logs`
Security and administrative audit trail.

- **RLS Enabled:** Yes

| Column Name | Data Type | Nullable | Default | Constraints | References |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `id` | `uuid` | NO | `gen_random_uuid()` | PRIMARY KEY | |
| `actor_profile_id` | `uuid` | YES | None | FK | `profiles(id)` |
| `action_type` | `text` | NO | None | | |
| `entity_type` | `text` | NO | None | | |
| `entity_id` | `uuid` | YES | None | | |
| `old_values` | `jsonb` | YES | None | | |
| `new_values` | `jsonb` | YES | None | | |
| `metadata` | `jsonb` | YES | None | | |
| `created_at` | `timestamptz` | NO | `now()` | | |

---

## 4. Storage Configuration (Live Bucket Verified)

Verified via Supabase Storage API (`supabaseAdmin.storage.listBuckets()`):
- **Bucket Name / ID:** `resumes`
- **Public Access:** `false` (Private bucket — requires signed URLs or authorized Storage policies)
- **File Size Limit:** `2097152` bytes (**2 MB**)
- **Allowed MIME Types:**
  - `application/pdf`
  - `application/vnd.openxmlformats-officedocument.wordprocessingml.document` (`.docx`)
- **Versioning:** Disabled

---

## 5. RLS, Grants, Functions & Triggers Status

1. **RLS & Table Grants Matrix (Verified Read-Only):**
   - **All 19 public tables have RLS enabled.**
   - **`anon` role (no user JWT):** Returns `200 OK` on `skills` only; returns `401 Unauthorized` on the remaining 18 tables.
   - **`authenticated` role (user JWT):** Restricted primarily to `SELECT` grants on existing tables; browser/user-scoped `INSERT`/`UPDATE`/`DELETE` operations fail (`42501 permission denied`) unless server-mediated or explicitly granted.
   - **`service_role` (`supabaseAdmin`):** Full table grants and RLS bypass. Backend Express controllers (`authMiddleware.js`, `placementController.js`) authenticate JWTs, enforce role/account/company approval checks, scope queries strictly by `req.user.id` / `req.user.company.id`, and log mutations to `audit_logs`.
2. **Functions & Triggers:**
   - **PostgREST RPCs:** Live OpenAPI `/rest/v1/` exposes **0** RPC functions (`/rpc/*`).
   - **Legacy Migrations Note:** Files under `supabase/migrations/20260913_*` and `supabase/seed_skills.sql` belong to an older 11-table draft referencing deleted table/column names (`company_profiles`, `projects`, `internships`, `skills.name`). Do **not** execute those legacy migration scripts against the live 19-table database.

---

## 6. Backend-to-Database Integration Mapping

| Backend Component | Live Tables Accessed | Client / Auth Enforcement |
| :--- | :--- | :--- |
| `backend/middleware/authMiddleware.js` | `profiles`, `companies`, `audit_logs` | `supabaseAdmin` JWT `getUser` + DB role/status/password/company checks; sets `req.user` & `req.supabase`. |
| `backend/lib/auditLogger.js` | `audit_logs` | `supabaseAdmin` insert with nullable `actor_profile_id` and secret redaction. |
| `backend/controllers/placementController.js` (`getStudentProfile`) | `student_profiles`, `student_skills`, `skills`, `student_experiences`, `student_backlogs`, `student_job_preferences`, `resumes` | `requireAuth` + `requireRole(['student'])`; `supabaseAdmin` scoped by `student_id = req.user.id`. |
| `backend/controllers/placementController.js` (`createStudentProfile`, `updateStudentProfile`) | `student_profiles`, `audit_logs` | `requireAuth` + `requireRole(['student'])`; `supabaseAdmin` scoped by `student_id = req.user.id` with validation & audit trail. |
| `backend/controllers/placementController.js` (`predictPlacement`) | `student_profiles`, `student_skills`, `student_experiences`, `placement_predictions`, `audit_logs` | `requireAuth` + `requireRole(['student'])`; normalizes CGPA using `cgpa_scale`, upserts `placement_predictions` on `student_id`, records `audit_logs`. |
| `backend/scripts/testSupabaseConnection.js` | `skills` | `supabaseAdmin` read-only connectivity health check (`npm run test:db`). |

---

## 7. Feature-to-Table Coverage Summary

| Project Feature | Live Schema Support | Notes / Unimplemented Tables Needed |
| :--- | :--- | :--- |
| **Student Profile** | `student_profiles`, `student_skills`, `skills`, `student_experiences`, `student_backlogs`, `student_job_preferences` | `skills` currently has 0 seeded rows; certifications use `student_experiences` unless a separate table is approved. |
| **Placement Prediction** | `placement_predictions` | Enforces `UNIQUE(student_id)` (latest prediction only; history requires proposed table/constraint change). |
| **Career Recommendations** | Partial (`placement_predictions.model_output` jsonb) | `career_engine/career_profiles.py` uses hardcoded dicts; no normalized `career_roles` / recommendations table exists yet. |
| **Skill Gap Analysis** | Partial (`student_skills`, `job_skills`, `skills`) | Job matching uses `job_skills`; career-role skill gap persistence uses hardcoded rules (`skill_gap.py`). |
| **Course Recommendations** | Missing in DB | `career_engine/course_recommender.py` uses hardcoded dict `COURSE_MAPPING`; no `courses` / `course_skills` tables exist yet. |
| **Resume Analysis** | `resumes` table + private `resumes` bucket (2 MB) | Schema & Storage ready; backend upload/parsing persistence endpoints pending. |
| **Personalized Roadmap** | Missing in DB | `career_engine/roadmap_generator.py` uses hardcoded dict `ROADMAPS`; no roadmap/stage/task tables exist yet. |
| **Dashboard / Portals** | `profiles`, `companies`, `jobs`, `job_eligibility_criteria`, `job_skills`, `applications`, `application_status_history`, `interviews`, `placement_reports`, `notifications`, `audit_logs` | Live tables exist; company/TPO backend endpoints remain for subsequent phases. |
