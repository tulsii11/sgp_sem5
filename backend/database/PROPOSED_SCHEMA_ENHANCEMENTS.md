# Proposed Supabase Schema Enhancements (NOT EXECUTED)

> **IMPORTANT STATUS:** None of the SQL statements in this document have been executed against `placement-platform-db`.
> Existing live tables (`19` public tables) and private bucket (`resumes`) were left completely untouched.
> **Explicit user approval is required before executing any SQL or seed statement below.**

---

## Summary of Identified Gaps (From Feature-to-Schema Audit)

1. **Empty `skills` Catalog & Legacy Seed Mismatch:**
   - Live `public.skills` currently has `0` rows (`testSupabaseConnection.js`), and legacy [seed_skills.sql](file:///d:/sgp_sem5/supabase/seed_skills.sql) targets `skills(name)` instead of the live column `skills(skill_name)`.
2. **Hardcoded Career Engine Data (`backend/career_engine/*.py`):**
   - Career roles (`career_profiles.py`), course mappings (`course_recommender.py`), skill gap priority weights (`skill_gap.py`), and multi-stage roadmaps (`roadmap_generator.py`) are currently static Python dictionaries with no backing database tables.
3. **Single-Row Prediction Limit (`placement_predictions`):**
   - `placement_predictions.student_id` has a `UNIQUE` constraint, overwriting prior runs. Supporting historical trend tracking requires a history table (or removing the `UNIQUE` constraint).
4. **Certifications & Academic Extras:**
   - No standalone `student_certifications` table exists (can alternatively be stored as `student_experiences.experience_type = 'certification'` if preferred).
5. **Storage & Legacy Trigger Scripts:**
   - Existing `resumes` bucket enforces `2097152` bytes (2 MB) while UI text mentions 10 MB. Legacy `20260913_004_updated_at_trigger.sql` targets old 11-table names and should not be run.

---

## Proposal 1: Master `skills` Catalog Seed (Live Column Names)

Aligns reference skills with live columns (`skill_name`, `normalized_name`, `category`) and avoids duplicates via normalized matching:

```sql
-- Requires UNIQUE index on lower(normalized_name) or ON CONFLICT (normalized_name) if unique constraint exists:
INSERT INTO public.skills (skill_name, normalized_name, category)
VALUES
  ('Python', 'python', 'Programming Language'),
  ('JavaScript', 'javascript', 'Programming Language'),
  ('TypeScript', 'typescript', 'Programming Language'),
  ('Java', 'java', 'Programming Language'),
  ('C++', 'c++', 'Programming Language'),
  ('SQL', 'sql', 'Database'),
  ('PostgreSQL', 'postgresql', 'Database'),
  ('React', 'react', 'Frontend'),
  ('Node.js', 'node.js', 'Backend'),
  ('Express.js', 'express.js', 'Backend'),
  ('FastAPI', 'fastapi', 'Backend'),
  ('Docker', 'docker', 'DevOps'),
  ('Git', 'git', 'DevOps'),
  ('AWS', 'aws', 'Cloud'),
  ('Azure', 'azure', 'Cloud'),
  ('Machine Learning', 'machine learning', 'AI/ML'),
  ('Deep Learning', 'deep learning', 'AI/ML'),
  ('Natural Language Processing', 'nlp', 'AI/ML'),
  ('Computer Vision', 'computer vision', 'AI/ML'),
  ('Scikit-learn', 'scikit-learn', 'AI/ML'),
  ('TensorFlow', 'tensorflow', 'AI/ML'),
  ('PyTorch', 'pytorch', 'AI/ML'),
  ('Pandas', 'pandas', 'Data'),
  ('NumPy', 'numpy', 'Data'),
  ('Data Visualization', 'data visualization', 'Data'),
  ('Tableau', 'tableau', 'Data'),
  ('Power BI', 'power bi', 'Data'),
  ('Statistics', 'statistics', 'Data'),
  ('Excel', 'excel', 'Data'),
  ('Data Structures', 'data structures', 'Core CS')
ON CONFLICT DO NOTHING;
```

---

## Proposal 2: Placement Prediction History (`placement_prediction_history`)

Preserves existing single-row `placement_predictions` compatibility while allowing longitudinal score tracking:

```sql
CREATE TABLE IF NOT EXISTS public.placement_prediction_history (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  student_id uuid NOT NULL REFERENCES public.student_profiles(id) ON DELETE CASCADE,
  prediction_label text NOT NULL,
  placement_probability numeric,
  confidence numeric,
  model_version text NOT NULL,
  model_output jsonb,
  predicted_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_prediction_history_student_date
  ON public.placement_prediction_history (student_id, predicted_at DESC);

ALTER TABLE public.placement_prediction_history ENABLE ROW LEVEL SECURITY;
```

---

## Proposal 3: Career Recommendations, Skill Gaps, Courses & Roadmaps

Replaces hardcoded Python dictionaries in `backend/career_engine/` cleanly without altering existing tables:

```sql
-- 1. Career Roles Catalog
CREATE TABLE IF NOT EXISTS public.career_roles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  role_name text NOT NULL UNIQUE,
  description text,
  recommended_projects jsonb DEFAULT '[]'::jsonb,
  recommended_certifications jsonb DEFAULT '[]'::jsonb,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- 2. Career Role <-> Skill Mapping (with priority / requirement_type)
CREATE TABLE IF NOT EXISTS public.career_role_skills (
  career_role_id uuid NOT NULL REFERENCES public.career_roles(id) ON DELETE CASCADE,
  skill_id uuid NOT NULL REFERENCES public.skills(id) ON DELETE CASCADE,
  requirement_type text NOT NULL CHECK (requirement_type IN ('required', 'preferred')),
  priority_rank smallint NOT NULL DEFAULT 1,
  weight numeric NOT NULL DEFAULT 1.0,
  PRIMARY KEY (career_role_id, skill_id)
);

-- 3. Student Career Recommendation & Skill Gap Persistence
CREATE TABLE IF NOT EXISTS public.student_career_recommendations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  student_id uuid NOT NULL REFERENCES public.student_profiles(id) ON DELETE CASCADE,
  career_role_id uuid NOT NULL REFERENCES public.career_roles(id) ON DELETE CASCADE,
  match_score numeric NOT NULL,
  skill_match_percentage numeric NOT NULL DEFAULT 0,
  matched_skills jsonb NOT NULL DEFAULT '[]'::jsonb,
  missing_required_skills jsonb NOT NULL DEFAULT '[]'::jsonb,
  missing_preferred_skills jsonb NOT NULL DEFAULT '[]'::jsonb,
  priority_summary jsonb,
  generated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (student_id, career_role_id)
);

-- 4. Course Catalog & Course-to-Skill Mapping
CREATE TABLE IF NOT EXISTS public.courses (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  title text NOT NULL,
  platform text NOT NULL,
  difficulty_level text NOT NULL DEFAULT 'Beginner',
  course_url text,
  duration_hours numeric,
  is_free boolean DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.course_skills (
  course_id uuid NOT NULL REFERENCES public.courses(id) ON DELETE CASCADE,
  skill_id uuid NOT NULL REFERENCES public.skills(id) ON DELETE CASCADE,
  PRIMARY KEY (course_id, skill_id)
);

-- 5. Learning Roadmaps, Stages, Tasks & Student Progress
CREATE TABLE IF NOT EXISTS public.career_roadmaps (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  career_role_id uuid NOT NULL UNIQUE REFERENCES public.career_roles(id) ON DELETE CASCADE,
  title text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.roadmap_stages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  roadmap_id uuid NOT NULL REFERENCES public.career_roadmaps(id) ON DELETE CASCADE,
  stage_order smallint NOT NULL,
  title text NOT NULL,
  estimated_duration text,
  skills_focus jsonb NOT NULL DEFAULT '[]'::jsonb,
  UNIQUE (roadmap_id, stage_order)
);

CREATE TABLE IF NOT EXISTS public.roadmap_tasks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  stage_id uuid NOT NULL REFERENCES public.roadmap_stages(id) ON DELETE CASCADE,
  title text NOT NULL,
  priority text NOT NULL DEFAULT 'medium',
  resource_url text,
  task_order smallint NOT NULL DEFAULT 1
);

CREATE TABLE IF NOT EXISTS public.student_roadmap_progress (
  student_id uuid NOT NULL REFERENCES public.student_profiles(id) ON DELETE CASCADE,
  task_id uuid NOT NULL REFERENCES public.roadmap_tasks(id) ON DELETE CASCADE,
  status text NOT NULL DEFAULT 'pending',
  completed_at timestamptz,
  PRIMARY KEY (student_id, task_id)
);

ALTER TABLE public.career_roles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.career_role_skills ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.student_career_recommendations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.courses ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.course_skills ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.career_roadmaps ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.roadmap_stages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.roadmap_tasks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.student_roadmap_progress ENABLE ROW LEVEL SECURITY;
```

---

## Proposal 4: Performance Indexes & `updated_at` Triggers for Live Tables

Suggested indexes on foreign keys and common filter/sort columns across existing 19 tables (safe `IF NOT EXISTS`):

```sql
CREATE INDEX IF NOT EXISTS idx_companies_approval_status ON public.companies (approval_status);
CREATE INDEX IF NOT EXISTS idx_jobs_company_status ON public.jobs (company_id, status);
CREATE INDEX IF NOT EXISTS idx_jobs_published_at ON public.jobs (published_at DESC);
CREATE INDEX IF NOT EXISTS idx_applications_student_status ON public.applications (student_id, status);
CREATE INDEX IF NOT EXISTS idx_applications_job_status ON public.applications (job_id, status);
CREATE INDEX IF NOT EXISTS idx_interviews_application_time ON public.interviews (application_id, scheduled_at);
CREATE INDEX IF NOT EXISTS idx_resumes_student_active ON public.resumes (student_id, is_active);
CREATE INDEX IF NOT EXISTS idx_notifications_recipient_read ON public.notifications (recipient_profile_id, is_read, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_audit_logs_actor_created ON public.audit_logs (actor_profile_id, created_at DESC);
```
