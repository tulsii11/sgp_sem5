# Supabase PostgreSQL Database Schema Reference

**Project Name:** `placement-platform-db`
**Supabase Project URL:** `https://dlmripbvdszdmsrecyto.supabase.co`
**Total Tables:** 19
**Row-Level Security (RLS):** Enabled on **all 19 tables**

---

## 1. Architecture Overview & Entity Relationships

The schema is centered around identity and role-based placement operations:
1. **Core Identity:**
   - [`profiles`](#1-profiles) maps directly to Supabase Auth `auth.users.id`.
   - Stores system roles (`student`, `company`, `admin`, `tpo`).
2. **Actor Extensions:**
   - [`student_profiles`](#3-student_profiles): Extended academic profile for students (`student_id` -> `profiles.id`).
   - [`companies`](#2-companies): Employer company profile (`profile_id` -> `profiles.id`).
3. **Student Profile Ecosystem (Scoped to `student_profiles.id`):**
   - [`student_skills`](#7-student_skills) (composite PK with [`skills.id`](#6-skills))
   - [`student_experiences`](#5-student_experiences)
   - [`student_backlogs`](#4-student_backlogs)
   - [`student_job_preferences`](#8-student_job_preferences)
   - [`resumes`](#9-resumes)
4. **Recruitment & Jobs Ecosystem:**
   - [`jobs`](#10-jobs) (posted by `companies.id`)
   - [`job_eligibility_criteria`](#11-job_eligibility_criteria) (per job academic filters)
   - [`job_skills`](#12-job_skills) (composite PK with `jobs.id` and `skills.id`)
5. **Application Lifecycle:**
   - [`applications`](#13-applications) (`student_profiles.id` -> `jobs.id` -> `resumes.id`)
   - [`application_status_history`](#17-application_status_history)
   - [`interviews`](#14-interviews)
6. **Analytics & Machine Learning:**
   - [`placement_predictions`](#16-placement_predictions) (`student_profiles.id`)
   - [`placement_reports`](#15-placement_reports)
7. **System Operations:**
   - [`notifications`](#18-notifications)
   - [`audit_logs`](#19-audit_logs)

---

## 2. Table Specifications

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
| `must_change_password` | `boolean` | NO | None | | |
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
Internships, work experience, research, and extracurricular projects.

- **RLS Enabled:** Yes

| Column Name | Data Type | Nullable | Default | Constraints | References |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `id` | `uuid` | NO | `gen_random_uuid()` | PRIMARY KEY | |
| `student_id` | `uuid` | NO | None | FK | `student_profiles(id)` |
| `experience_type` | `text` | NO | None | | |
| `title` | `text` | NO | None | | |
| `organization_name`| `text` | YES | None | | |
| `description` | `text` | YES | None | | |
| `technologies` | `text[]` | YES | None | | |
| `start_date` | `date` | YES | None | | |
| `end_date` | `date` | YES | None | | |
| `is_current` | `boolean` | NO | None | | |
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
| `normalized_name`| `text` | YES | None | | |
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
| `proficiency_level`| `text` | NO | `'beginner'` | | |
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
| `preference_value`| `text` | NO | None | | |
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
| `extracted_skills`| `jsonb` | YES | None | | |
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
| `requirement_type`| `text` | NO | None | | |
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
Machine Learning predictions and probability scores for students.

- **RLS Enabled:** Yes

| Column Name | Data Type | Nullable | Default | Constraints | References |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `id` | `uuid` | NO | `gen_random_uuid()` | PRIMARY KEY | |
| `student_id` | `uuid` | NO | None | UNIQUE, FK | `student_profiles(id)` |
| `prediction_label` | `text` | NO | None | | |
| `placement_probability`| `numeric`| YES | None | | |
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
| `previous_status`| `text` | YES | None | | |
| `new_status` | `text` | NO | None | | |
| `changed_by_profile_id`| `uuid` | YES | None | FK | `profiles(id)` |
| `change_note` | `text` | YES | None | | |
| `changed_at` | `timestamptz` | NO | `now()` | | |

---

### 18. `notifications`
In-app and email notification events dispatched to users.

- **RLS Enabled:** Yes

| Column Name | Data Type | Nullable | Default | Constraints | References |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `id` | `uuid` | NO | `gen_random_uuid()` | PRIMARY KEY | |
| `recipient_profile_id`| `uuid` | NO | None | FK | `profiles(id)` |
| `notification_type` | `text` | NO | None | | |
| `title` | `text` | NO | None | | |
| `message` | `text` | NO | None | | |
| `related_entity_type`| `text` | YES | None | | |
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
| `actor_profile_id`| `uuid` | YES | None | FK | `profiles(id)` |
| `action_type` | `text` | NO | None | | |
| `entity_type` | `text` | NO | None | | |
| `entity_id` | `uuid` | YES | None | | |
| `old_values` | `jsonb` | YES | None | | |
| `new_values` | `jsonb` | YES | None | | |
| `metadata` | `jsonb` | YES | None | | |
| `created_at` | `timestamptz` | NO | `now()` | | |

---

## 3. Important Implementation Rules for Developers

1. **Foreign Key Scope:**
   - Notice that student-scoped tables (`resumes`, `student_skills`, `student_backlogs`, `student_experiences`, `student_job_preferences`, `applications`, `placement_predictions`, `placement_reports`) reference **`student_profiles(id)`**, NOT `profiles(id)`.
   - Therefore, queries linking authenticated users (`auth.uid() = profiles.id`) must join through `student_profiles` via `student_profiles.student_id = profiles.id`.
2. **Column Naming Discrepancies Resolved:**
   - Skills master table: column is named **`skill_name`**, NOT `name`.
   - Category in `skills`: default is `'technical'`.
3. **Row-Level Security (RLS) Protocol:**
   - **All 19 tables have RLS enabled.**
   - All backend client interactions on behalf of students must use the user-scoped client (`createUserClient(userJwt)`) to ensure RLS policies are honored and data isolation is guaranteed.
