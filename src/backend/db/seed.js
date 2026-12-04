import path from 'path';
import { fileURLToPath } from 'url';
import bcrypt from 'bcryptjs';
import { pool } from './pool.js';
import { initDatabase } from './init.js';

const __filename = fileURLToPath(import.meta.url);

export const seedDatabase = async () => {
  await initDatabase();

  const defaultPasswordHash = await bcrypt.hash('Password@123', 10);

  // 1. Seed TPO Admin & Student Users (idempotent via email)
  const seedUsers = [
    {
      name: 'Dr. Rajesh Kumar (TPO Head)',
      email: 'tpo@xyzcollege.edu.in',
      role: 'admin',
      roll_no: 'ADM-2026-TPO',
      department: 'Training & Placement Cell',
      branch: 'TPO',
      phone: '+91 98765 00001',
      cgpa: 0.0,
      skills: [],
      projects_count: 0,
      internships_count: 0,
      certifications_count: 0,
      verified: true,
      placement_status: 'Eligible',
      placed_company: 'In Process',
      placed_ctc: '—',
    },
    {
      name: 'John Doe',
      email: 'john.doe@xyzcollege.edu.in',
      role: 'student',
      roll_no: '21CS084',
      department: 'Computer Science & Engineering',
      branch: 'CSE',
      phone: '+91 98765 43210',
      cgpa: 8.6,
      skills: ['react', 'node.js', 'python', 'postgresql', 'data structures', 'rest api', 'git'],
      projects_count: 4,
      internships_count: 2,
      certifications_count: 3,
      verified: true,
      placement_status: 'Placed',
      placed_company: 'TechCorp Solutions',
      placed_ctc: '12 LPA',
    },
    {
      name: 'Ananya Sharma',
      email: 'ananya.s@xyzcollege.edu.in',
      role: 'student',
      roll_no: '21IT042',
      department: 'Information Technology',
      branch: 'IT',
      phone: '+91 98765 12345',
      cgpa: 9.2,
      skills: ['java', 'spring boot', 'sql', 'docker', 'aws', 'data structures'],
      projects_count: 5,
      internships_count: 2,
      certifications_count: 3,
      verified: true,
      placement_status: 'Placed',
      placed_company: 'CloudMatrix Inc',
      placed_ctc: '18 LPA',
    },
    {
      name: 'Rohan Verma',
      email: 'rohan.v@xyzcollege.edu.in',
      role: 'student',
      roll_no: '21EC019',
      department: 'Electronics & Communication Engineering',
      branch: 'ECE',
      phone: '+91 98111 22334',
      cgpa: 7.9,
      skills: ['python', 'sql', 'pandas', 'excel', 'statistics'],
      projects_count: 3,
      internships_count: 1,
      certifications_count: 2,
      verified: true,
      placement_status: 'Shortlisted',
      placed_company: 'DataPulse Analytics',
      placed_ctc: '8.5 LPA',
    },
    {
      name: 'Priya Patel',
      email: 'priya.p@xyzcollege.edu.in',
      role: 'student',
      roll_no: '21CS112',
      department: 'Computer Science & Engineering',
      branch: 'CSE',
      phone: '+91 98222 33445',
      cgpa: 8.8,
      skills: ['c++', 'python', 'react', 'system design', 'data structures', 'algorithms'],
      projects_count: 5,
      internships_count: 2,
      certifications_count: 4,
      verified: true,
      placement_status: 'Placed',
      placed_company: 'Microsoft',
      placed_ctc: '42 LPA',
    },
    {
      name: 'Aarav Mehta',
      email: 'aarav.m@xyzcollege.edu.in',
      role: 'student',
      roll_no: '21AI008',
      department: 'Artificial Intelligence & Data Science',
      branch: 'AI & DS',
      phone: '+91 98333 44556',
      cgpa: 8.4,
      skills: ['python', 'machine learning', 'deep learning', 'tensorflow', 'sql'],
      projects_count: 3,
      internships_count: 1,
      certifications_count: 2,
      verified: false,
      placement_status: 'Eligible',
      placed_company: 'In Process',
      placed_ctc: '—',
    },
    {
      name: 'Sneha Gupta',
      email: 'sneha.g@xyzcollege.edu.in',
      role: 'student',
      roll_no: '21IT091',
      department: 'Information Technology',
      branch: 'IT',
      phone: '+91 98444 55667',
      cgpa: 8.1,
      skills: ['javascript', 'react', 'tailwind css', 'html', 'css', 'git'],
      projects_count: 3,
      internships_count: 1,
      certifications_count: 2,
      verified: true,
      placement_status: 'Eligible',
      placed_company: 'In Process',
      placed_ctc: '—',
    },
    {
      name: 'Vikram Singh',
      email: 'vikram.s@xyzcollege.edu.in',
      role: 'student',
      roll_no: '21ME033',
      department: 'Mechanical Engineering',
      branch: 'Mechanical',
      phone: '+91 98555 66778',
      cgpa: 7.4,
      skills: ['python', 'excel', 'sql', 'data visualization'],
      projects_count: 2,
      internships_count: 0,
      certifications_count: 1,
      verified: false,
      placement_status: 'Eligible',
      placed_company: 'In Process',
      placed_ctc: '—',
    },
  ];

  for (const u of seedUsers) {
    await pool.query(
      `INSERT INTO users (
        name, email, password_hash, role, roll_no, department, branch, phone,
        cgpa, skills, projects_count, internships_count, certifications_count,
        verified, placement_status, placed_company, placed_ctc
      ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17)
      ON CONFLICT (email) DO NOTHING`,
      [
        u.name,
        u.email,
        defaultPasswordHash,
        u.role,
        u.roll_no,
        u.department,
        u.branch,
        u.phone,
        u.cgpa,
        u.skills,
        u.projects_count,
        u.internships_count,
        u.certifications_count,
        u.verified,
        u.placement_status,
        u.placed_company,
        u.placed_ctc,
      ]
    );
  }

  const adminRes = await pool.query(`SELECT id FROM users WHERE email = 'tpo@xyzcollege.edu.in'`);
  const adminId = adminRes.rows[0]?.id ?? null;

  const johnRes = await pool.query(`SELECT id FROM users WHERE email = 'john.doe@xyzcollege.edu.in'`);
  const johnId = johnRes.rows[0]?.id ?? null;

  // 2. Seed Cell Settings
  await pool.query(
    `INSERT INTO cell_settings (id, college_name, director_name, min_placement_cgpa, max_offers_allowed)
     VALUES (1, 'SGP Placement & Career Development Cell', 'Dr. Rajesh Kumar', 6.50, '2 Offers')
     ON CONFLICT (id) DO NOTHING`
  );

  // 3. Seed Campus Drives (only if empty)
  const driveCount = await pool.query('SELECT COUNT(*)::int AS cnt FROM drives');
  if (driveCount.rows[0].cnt === 0) {
    const drives = [
      {
        company: 'Microsoft',
        role: 'Software Development Engineer',
        ctc: '42 LPA',
        drive_type: 'Product Company',
        drive_date: 'Sept 28, 2026',
        min_cgpa: 8.5,
        eligible_branches: ['CSE', 'IT', 'AI & DS'],
        description: 'Full-time campus placement for 2026 graduating batch in core engineering teams.',
        bg_class: 'bg-[#0B2A52]',
      },
      {
        company: 'TechCorp Solutions',
        role: 'Associate Software Engineer',
        ctc: '12 LPA',
        drive_type: 'On-Campus Drive',
        drive_date: 'Sept 30, 2026',
        min_cgpa: 7.5,
        eligible_branches: ['CSE', 'IT', 'ECE', 'AI & DS'],
        description: 'Campus drive for Backend, Frontend, and Cloud DevOps engineer roles.',
        bg_class: 'bg-[#18B7C9]',
      },
      {
        company: 'CloudMatrix Inc',
        role: 'Full-Stack Developer Intern',
        ctc: '10 LPA',
        drive_type: 'Product Company',
        drive_date: 'Oct 04, 2026',
        min_cgpa: 7.0,
        eligible_branches: ['CSE', 'IT', 'ECE'],
        description: '6-month Internship cum PPO offer for CSE, IT & ECE students.',
        bg_class: 'bg-[#3B82D0]',
      },
      {
        company: 'DataPulse Analytics',
        role: 'Junior Data Analyst',
        ctc: '8.5 LPA',
        drive_type: 'Off-Campus Drive',
        drive_date: 'Oct 08, 2026',
        min_cgpa: 6.5,
        eligible_branches: ['CSE', 'IT', 'ECE', 'AI & DS', 'Mechanical'],
        description: 'Data engineering & predictive modeling consultant position.',
        bg_class: 'bg-[#071D3A]',
      },
    ];

    for (const d of drives) {
      await pool.query(
        `INSERT INTO drives (company, role, ctc, drive_type, drive_date, min_cgpa, eligible_branches, description, bg_class, created_by)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
        [
          d.company,
          d.role,
          d.ctc,
          d.drive_type,
          d.drive_date,
          d.min_cgpa,
          d.eligible_branches,
          d.description,
          d.bg_class,
          adminId,
        ]
      );
    }
  }

  // 4. Seed Broadcast Notices (only if empty)
  const noticeCount = await pool.query('SELECT COUNT(*)::int AS cnt FROM notices');
  if (noticeCount.rows[0].cnt === 0) {
    const notices = [
      {
        title: 'Microsoft Online Assessment Guidelines',
        category: 'Urgent Alert',
        target_audience: 'CSE, IT & AI-DS',
        content: 'All shortlisted candidates for Microsoft must log in 15 mins prior to test start with official ID card ready.',
      },
      {
        title: 'Resume Verification Deadline Extended',
        category: 'General Announcement',
        target_audience: 'All Students',
        content: 'The TPO portal resume verification deadline is extended till Oct 05, 2026. Verify your CGPA marks.',
      },
      {
        title: 'TechCorp Solutions Interview Schedule Released',
        category: 'Drive Alert',
        target_audience: 'Batch 2026',
        content: 'Technical round 1 starts tomorrow at TPO Seminar Hall A from 9:00 AM onwards.',
      },
    ];

    for (const n of notices) {
      await pool.query(
        `INSERT INTO notices (title, category, target_audience, content, created_by)
         VALUES ($1,$2,$3,$4,$5)`,
        [n.title, n.category, n.target_audience, n.content, adminId]
      );
    }
  }

  // 5. Seed initial Resume Analysis & Placement Prediction for John Doe
  if (johnId) {
    const analysisCount = await pool.query(
      'SELECT COUNT(*)::int AS cnt FROM resume_analyses WHERE student_id = $1',
      [johnId]
    );
    if (analysisCount.rows[0].cnt === 0) {
      await pool.query(
        `INSERT INTO resume_analyses (
          student_id, filename, ats_score, ats_strengths, ats_improvements,
          skills_found, top_career, career_matches, skill_gap, recommended_courses, roadmap
        ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)`,
        [
          johnId,
          'John_Doe_Resume_2026.pdf',
          85,
          JSON.stringify(['Strong technical keyword density', 'Includes developer/professional links']),
          JSON.stringify(['Quantify project outcomes with measurable metrics']),
          ['react', 'node.js', 'python', 'postgresql', 'data structures', 'rest api', 'git'],
          'Backend Developer',
          JSON.stringify([
            { career: 'Backend Developer', match_score: 71.67 },
            { career: 'Software Developer', match_score: 52.0 },
          ]),
          JSON.stringify({
            career: 'Backend Developer',
            skill_match_percentage: 83.33,
            matched_required_skills: ['node.js', 'python', 'rest api', 'git', 'data structures'],
            missing_required_skills: ['sql'],
            matched_preferred_skills: ['postgresql'],
            missing_preferred_skills: ['express', 'fastapi', 'mongodb', 'docker', 'system design'],
          }),
          JSON.stringify({}),
          JSON.stringify([]),
        ]
      );
    }

    const predCount = await pool.query(
      'SELECT COUNT(*)::int AS cnt FROM placement_predictions WHERE student_id = $1',
      [johnId]
    );
    if (predCount.rows[0].cnt === 0) {
      await pool.query(
        `INSERT INTO placement_predictions (
          student_id, placement_probability, readiness_level, target_package,
          target_company_tiers, model_type, top_strengths, recommended_gaps
        ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
        [
          johnId,
          88,
          'High Placement Readiness',
          '10 - 18 LPA',
          ['Tier-1 Product', 'High-Growth Startups'],
          'RandomForestClassifier (scikit-learn)',
          JSON.stringify(['Strong Academic CGPA (8.6)', 'Broad Tech Stack (7 skills)', 'Solid Project Portfolio (4 projects)']),
          JSON.stringify(['System Design & Mock Interviews']),
        ]
      );
    }
  }

  console.log('✅ PostgreSQL seed data verified/inserted.');
};

const isDirectRun =
  process.argv[1] && path.resolve(process.argv[1]) === __filename;

if (isDirectRun) {
  seedDatabase()
    .then(() => pool.end())
    .catch((err) => {
      console.error('❌ Database seed failed:', err.message);
      process.exit(1);
    });
}
