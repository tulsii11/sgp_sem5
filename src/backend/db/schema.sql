-- CampusHire PostgreSQL Schema

CREATE TABLE IF NOT EXISTS users (
  id SERIAL PRIMARY KEY,
  name VARCHAR(150) NOT NULL,
  email VARCHAR(255) UNIQUE NOT NULL,
  password_hash VARCHAR(255) NOT NULL,
  role VARCHAR(20) NOT NULL DEFAULT 'student' CHECK (role IN ('student', 'admin')),
  roll_no VARCHAR(50),
  department VARCHAR(150),
  branch VARCHAR(50),
  batch VARCHAR(50) DEFAULT '2026 Batch',
  phone VARCHAR(40),
  cgpa NUMERIC(3, 2) DEFAULT 0.00,
  skills TEXT[] DEFAULT '{}',
  projects_count INTEGER DEFAULT 0,
  internships_count INTEGER DEFAULT 0,
  certifications_count INTEGER DEFAULT 0,
  verified BOOLEAN DEFAULT FALSE,
  placement_status VARCHAR(30) DEFAULT 'Eligible' CHECK (placement_status IN ('Eligible', 'Shortlisted', 'Placed')),
  placed_company VARCHAR(150) DEFAULT 'In Process',
  placed_ctc VARCHAR(50) DEFAULT '—',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS resume_analyses (
  id SERIAL PRIMARY KEY,
  student_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  filename VARCHAR(255) NOT NULL,
  ats_score INTEGER DEFAULT 0,
  ats_strengths JSONB DEFAULT '[]'::jsonb,
  ats_improvements JSONB DEFAULT '[]'::jsonb,
  skills_found TEXT[] DEFAULT '{}',
  top_career VARCHAR(150),
  career_matches JSONB DEFAULT '[]'::jsonb,
  skill_gap JSONB DEFAULT '{}'::jsonb,
  recommended_courses JSONB DEFAULT '{}'::jsonb,
  roadmap JSONB DEFAULT '[]'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS placement_predictions (
  id SERIAL PRIMARY KEY,
  student_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  placement_probability INTEGER NOT NULL,
  readiness_level VARCHAR(120) NOT NULL,
  target_package VARCHAR(80),
  target_company_tiers TEXT[] DEFAULT '{}',
  model_type VARCHAR(120),
  top_strengths JSONB DEFAULT '[]'::jsonb,
  recommended_gaps JSONB DEFAULT '[]'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS drives (
  id SERIAL PRIMARY KEY,
  company VARCHAR(150) NOT NULL,
  role VARCHAR(200) NOT NULL,
  ctc VARCHAR(60) NOT NULL,
  drive_type VARCHAR(80) NOT NULL DEFAULT 'On-Campus Drive',
  drive_date VARCHAR(60) NOT NULL,
  min_cgpa NUMERIC(3, 2) DEFAULT 6.00,
  eligible_branches TEXT[] DEFAULT ARRAY['CSE', 'IT', 'AI & DS', 'ECE', 'Mechanical'],
  description TEXT,
  bg_class VARCHAR(80) DEFAULT 'bg-[#0B2A52]',
  created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS drive_applications (
  id SERIAL PRIMARY KEY,
  drive_id INTEGER NOT NULL REFERENCES drives(id) ON DELETE CASCADE,
  student_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  status VARCHAR(30) NOT NULL DEFAULT 'Applied' CHECK (status IN ('Applied', 'Shortlisted', 'Selected', 'Rejected')),
  applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (drive_id, student_id)
);

CREATE TABLE IF NOT EXISTS notices (
  id SERIAL PRIMARY KEY,
  title VARCHAR(255) NOT NULL,
  category VARCHAR(80) NOT NULL DEFAULT 'General Announcement',
  target_audience VARCHAR(120) NOT NULL DEFAULT 'All Students',
  content TEXT NOT NULL,
  created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS cell_settings (
  id INTEGER PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  college_name VARCHAR(255) NOT NULL DEFAULT 'SGP Placement & Career Development Cell',
  director_name VARCHAR(150) NOT NULL DEFAULT 'Dr. Rajesh Kumar',
  min_placement_cgpa NUMERIC(3, 2) NOT NULL DEFAULT 6.50,
  max_offers_allowed VARCHAR(50) NOT NULL DEFAULT '2 Offers',
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_users_role ON users(role);
CREATE INDEX IF NOT EXISTS idx_resume_analyses_student ON resume_analyses(student_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_predictions_student ON placement_predictions(student_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_drive_applications_student ON drive_applications(student_id);
CREATE INDEX IF NOT EXISTS idx_drive_applications_drive ON drive_applications(drive_id);
