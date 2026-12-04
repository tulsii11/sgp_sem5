// Controller for CampusHire Backend API endpoints
import { query, checkDatabaseConnection } from '../db/pool.js';

export const getHealthCheck = async (req, res) => {
  const database = await checkDatabaseConnection();
  res.json({
    status: database.connected ? 'success' : 'degraded',
    service: 'CampusHire Express API',
    database,
    uptime: process.uptime(),
    timestamp: new Date().toISOString(),
  });
};

export const predictPlacement = (req, res) => {
  const { cgpa, techSkills, projectsCount, internshipsCount } = req.body;

  const baseScore = cgpa ? cgpa * 8 : 65;
  const projectBonus = (projectsCount || 0) * 4;
  const internshipBonus = (internshipsCount || 0) * 5;
  const probability = Math.min(Math.round(baseScore + projectBonus + internshipBonus), 98);

  res.json({
    success: true,
    student: {
      cgpa: cgpa || 8.5,
      techSkills: techSkills || ['React', 'Node', 'Python'],
      projectsCount: projectsCount || 4,
      internshipsCount: internshipsCount || 2,
    },
    prediction: {
      placementProbability: `${probability}%`,
      readinessLevel: probability >= 80 ? 'High Placement Potential' : 'Moderate Readiness',
      targetPackage: '8 - 14 LPA',
      targetCompanyTiers: ['Tier-1 Product', 'Systems Consulting'],
      estimatedConfidence: '94.2%',
    },
    skillGapAnalysis: {
      topStrengths: ['Full-Stack Web Dev', 'Problem Solving'],
      recommendedGaps: ['System Design', 'Leadership Pitch'],
    },
  });
};

export const getStudentProfile = async (req, res) => {
  try {
    const email = req.query.email || 'john.doe@xyzcollege.edu.in';
    const result = await query(
      `SELECT id, name, email, role, roll_no, department, branch, batch, phone,
              cgpa, skills, projects_count, internships_count, certifications_count,
              verified, placement_status, placed_company, placed_ctc
       FROM users
       WHERE email = $1 AND role = 'student'
       LIMIT 1`,
      [email]
    );

    if (result.rowCount === 0) {
      return res.status(404).json({ success: false, message: 'Student profile not found.' });
    }

    const row = result.rows[0];
    return res.json({
      success: true,
      student: {
        id: row.id,
        name: row.name,
        email: row.email,
        rollNo: row.roll_no,
        department: row.department,
        branch: row.branch,
        batch: row.batch,
        phone: row.phone,
        cgpa: Number(row.cgpa),
        skills: row.skills || [],
        projectsCount: row.projects_count,
        internshipsCount: row.internships_count,
        certificationsCount: row.certifications_count,
        verified: row.verified,
        placementStatus: row.placement_status,
        placedCompany: row.placed_company,
        placedCtc: row.placed_ctc,
      },
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: 'Failed to load student profile from PostgreSQL.',
      error: error.message,
    });
  }
};
