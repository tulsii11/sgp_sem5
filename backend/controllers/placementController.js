// Controller for CampusHire Backend API endpoints (connected to Python ML & Career Engine)

const ML_SERVICE_URL = (process.env.ML_SERVICE_URL || 'http://127.0.0.1:8000').replace(/\/$/, '');

const FALLBACK_CAREERS = {
  'Software Developer': {
    required: ['python', 'java', 'c++', 'javascript', 'git', 'sql', 'data structures'],
    preferred: ['react', 'node.js', 'docker', 'cloud', 'agile'],
    roadmap: [
      { phase: 1, duration: '2 Months', title: 'Fundamentals', skills: ['Programming (Python/Java/C++)', 'Data Structures', 'Algorithms'] },
      { phase: 2, duration: '2 Months', title: 'Version Control & DB', skills: ['Git', 'GitHub', 'SQL', 'Relational Databases'] },
      { phase: 3, duration: '3 Months', title: 'Web/Backend Dev', skills: ['JavaScript', 'React', 'Node.js', 'APIs'] },
      { phase: 4, duration: '2 Months', title: 'Deployment & Agile', skills: ['Docker', 'Cloud Basics', 'Agile Methodologies'] }
    ]
  },
  'Data Scientist': {
    required: ['python', 'sql', 'machine learning', 'statistics', 'pandas', 'numpy', 'scikit-learn'],
    preferred: ['deep learning', 'nlp', 'tensorflow', 'pytorch', 'cloud'],
    roadmap: [
      { phase: 1, duration: '2 Months', title: 'Programming & Math', skills: ['Python', 'Statistics', 'Linear Algebra'] },
      { phase: 2, duration: '2 Months', title: 'Data Manipulation', skills: ['SQL', 'Pandas', 'NumPy'] },
      { phase: 3, duration: '3 Months', title: 'Machine Learning', skills: ['Scikit-learn', 'Machine Learning', 'Model Evaluation'] },
      { phase: 4, duration: '2-3 Months', title: 'Advanced & Deployment', skills: ['Deep Learning', 'Cloud Basics', 'Projects'] }
    ]
  },
  'Machine Learning Engineer': {
    required: ['python', 'machine learning', 'deep learning', 'software engineering', 'docker', 'sql'],
    preferred: ['kubernetes', 'aws', 'azure', 'mlops', 'tensorflow', 'pytorch'],
    roadmap: [
      { phase: 1, duration: '2 Months', title: 'Software Eng & Math', skills: ['Python', 'Algorithms', 'Statistics'] },
      { phase: 2, duration: '2 Months', title: 'ML Foundation', skills: ['Machine Learning', 'Scikit-learn', 'Data Preprocessing'] },
      { phase: 3, duration: '3 Months', title: 'Deep Learning & Frameworks', skills: ['Deep Learning', 'TensorFlow', 'PyTorch'] },
      { phase: 4, duration: '3 Months', title: 'Deployment & MLOps', skills: ['Docker', 'Kubernetes', 'Cloud (AWS/Azure)', 'CI/CD'] }
    ]
  },
  'Data Analyst': {
    required: ['python', 'sql', 'excel', 'data visualization', 'pandas', 'statistics'],
    preferred: ['tableau', 'power bi', 'r', 'machine learning'],
    roadmap: [
      { phase: 1, duration: '1-2 Months', title: 'Foundation', skills: ['Python', 'Excel', 'Basic Statistics'] },
      { phase: 2, duration: '2-3 Months', title: 'Data Wrangling & DB', skills: ['SQL', 'Pandas'] },
      { phase: 3, duration: '1-2 Months', title: 'Visualization', skills: ['Data Visualization', 'Tableau', 'Power BI'] },
      { phase: 4, duration: '1-2 Months', title: 'Advanced', skills: ['Machine Learning Basics', 'Projects'] }
    ]
  },
  'AI Engineer': {
    required: ['python', 'deep learning', 'nlp', 'computer vision', 'tensorflow', 'pytorch'],
    preferred: ['c++', 'cloud', 'generative ai', 'llms'],
    roadmap: [
      { phase: 1, duration: '2 Months', title: 'Programming Foundation', skills: ['Python', 'C++', 'Data Structures'] },
      { phase: 2, duration: '3 Months', title: 'ML & Deep Learning', skills: ['Deep Learning', 'PyTorch', 'TensorFlow'] },
      { phase: 3, duration: '3 Months', title: 'Specialization', skills: ['NLP', 'Computer Vision', 'LLMs'] },
      { phase: 4, duration: '2 Months', title: 'Production', skills: ['Cloud Deployments', 'Generative AI', 'Optimization'] }
    ]
  }
};

const KNOWN_SKILLS = [
  'python', 'java', 'c++', 'javascript', 'sql', 'react', 'node.js',
  'machine learning', 'deep learning', 'nlp', 'computer vision',
  'tensorflow', 'pytorch', 'pandas', 'numpy', 'scikit-learn',
  'docker', 'aws', 'azure', 'git', 'github', 'mongodb', 'mysql', 'postgresql'
];

function buildLocalCareerFallback(skills = [], targetCareer = null) {
  const normalized = skills.map((s) => String(s).toLowerCase().trim()).filter(Boolean);
  const skillSet = new Set(normalized);

  const matches = Object.entries(FALLBACK_CAREERS)
    .map(([career, cfg]) => {
      const matchedReq = cfg.required.filter((s) => skillSet.has(s));
      const matchedPref = cfg.preferred.filter((s) => skillSet.has(s));
      const reqScore = (matchedReq.length / cfg.required.length) * 100;
      const prefScore = (matchedPref.length / cfg.preferred.length) * 100;
      return {
        career,
        match_score: Number((0.7 * reqScore + 0.3 * prefScore).toFixed(2)),
        matched_required: matchedReq,
        matched_preferred: matchedPref
      };
    })
    .sort((a, b) => b.match_score - a.match_score);

  const chosen = targetCareer && FALLBACK_CAREERS[targetCareer] ? targetCareer : matches[0].career;
  const cfg = FALLBACK_CAREERS[chosen];
  const matchedRequired = cfg.required.filter((s) => skillSet.has(s));
  const missingRequired = cfg.required.filter((s) => !skillSet.has(s));
  const matchedPreferred = cfg.preferred.filter((s) => skillSet.has(s));
  const missingPreferred = cfg.preferred.filter((s) => !skillSet.has(s));

  const recommendedCourses = {};
  for (const s of [...missingRequired, ...missingPreferred]) {
    recommendedCourses[s] = [{ title: `Learn ${s.toUpperCase()}`, level: 'Intermediate', platform: 'Coursera / Udemy' }];
  }

  return {
    source: 'backend-fallback',
    student_skills: normalized,
    available_careers: Object.keys(FALLBACK_CAREERS),
    career_matches: matches,
    top_career: chosen,
    skill_gap: {
      career: chosen,
      skill_match_percentage: Number(((matchedRequired.length / cfg.required.length) * 100).toFixed(2)),
      matched_required_skills: matchedRequired,
      missing_required_skills: missingRequired,
      matched_preferred_skills: matchedPreferred,
      missing_preferred_skills: missingPreferred
    },
    recommended_courses: recommendedCourses,
    roadmap: cfg.roadmap
  };
}

export const getHealthCheck = async (req, res) => {
  let mlStatus = null;
  try {
    const mlRes = await fetch(`${ML_SERVICE_URL}/api/status`, { signal: AbortSignal.timeout(2000) });
    if (mlRes.ok) {
      mlStatus = await mlRes.json();
    }
  } catch {
    mlStatus = null;
  }

  res.json({
    status: 'success',
    service: 'CampusHire Express API',
    mlServiceConnected: Boolean(mlStatus?.modelLoaded),
    mlService: mlStatus || { status: 'offline', url: ML_SERVICE_URL },
    uptime: process.uptime(),
    timestamp: new Date().toISOString()
  });
};

export const predictPlacement = async (req, res) => {
  const {
    cgpa = 8.0,
    branch = 'CSE',
    attendance = 85,
    dsaProblemsSolved,
    dsa_problems_solved,
    projectsCount,
    projects_count,
    internshipsCount,
    internships_count,
    certificationsCount,
    certifications_count,
    techSkills = []
  } = req.body || {};

  const mlPayload = {
    cgpa: Number(cgpa) || 8.0,
    branch: branch || 'CSE',
    attendance: Number(attendance) || 85.0,
    dsa_problems_solved: Number(dsa_problems_solved ?? dsaProblemsSolved ?? 120),
    projects_count: Number(projects_count ?? projectsCount ?? 3),
    internships_count: Number(internships_count ?? internshipsCount ?? 1),
    certifications_count: Number(certifications_count ?? certificationsCount ?? 2),
    techSkills: Array.isArray(techSkills) ? techSkills : []
  };

  try {
    const mlRes = await fetch(`${ML_SERVICE_URL}/api/predict`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(mlPayload),
      signal: AbortSignal.timeout(5000)
    });

    if (mlRes.ok) {
      const mlData = await mlRes.json();
      return res.json({
        success: true,
        source: mlData.source || 'ml_service',
        student: {
          cgpa: mlPayload.cgpa,
          branch: mlPayload.branch,
          techSkills: mlPayload.techSkills,
          projectsCount: mlPayload.projects_count,
          internshipsCount: mlPayload.internships_count
        },
        prediction: {
          placementProbability: mlData.placementProbability,
          probabilityPercent: mlData.probabilityPercent,
          predictedPlaced: mlData.predictedPlaced,
          readinessLevel: mlData.readinessLevel,
          targetPackage: mlData.targetPackage,
          targetCompanyTiers: mlData.targetCompanyTiers,
          estimatedConfidence: mlData.estimatedConfidence,
          modelName: mlData.modelName
        },
        skillGapAnalysis: {
          topStrengths: mlData.strengths || ['Full-Stack Web Dev', 'Problem Solving'],
          recommendedGaps: mlData.recommendedGaps || ['System Design', 'Mock Interviews']
        },
        careerSummary: mlData.careerSummary || []
      });
    }
  } catch (err) {
    console.warn('ML service unavailable, using backend fallback prediction:', err.message);
  }

  // Graceful fallback when Python ML service is not running
  const baseScore = mlPayload.cgpa * 7.5;
  const projectBonus = mlPayload.projects_count * 3.5;
  const internshipBonus = mlPayload.internships_count * 5;
  const dsaBonus = Math.min(mlPayload.dsa_problems_solved / 25, 10);
  const probability = Math.min(Math.round(baseScore + projectBonus + internshipBonus + dsaBonus), 98);

  res.json({
    success: true,
    source: 'backend-fallback',
    student: {
      cgpa: mlPayload.cgpa,
      branch: mlPayload.branch,
      techSkills: mlPayload.techSkills,
      projectsCount: mlPayload.projects_count,
      internshipsCount: mlPayload.internships_count
    },
    prediction: {
      placementProbability: `${probability}%`,
      probabilityPercent: probability,
      predictedPlaced: probability >= 60,
      readinessLevel: probability >= 80 ? 'High Placement Potential' : 'Moderate Readiness',
      targetPackage: probability >= 80 ? '8 - 14 LPA' : '5 - 8 LPA',
      targetCompanyTiers: probability >= 80 ? ['Tier-1 Product', 'Systems Consulting'] : ['IT Services', 'Startups'],
      estimatedConfidence: '85.0%',
      modelName: 'statistical-fallback'
    },
    skillGapAnalysis: {
      topStrengths: ['Academic Consistency', 'Project Portfolio'],
      recommendedGaps: ['System Design', 'DSA Optimization']
    }
  });
};

export const analyzeCareerManual = async (req, res) => {
  const { skills = [], target_career = null } = req.body || {};
  if (!Array.isArray(skills) || skills.length === 0) {
    return res.status(400).json({ success: false, error: 'Please provide a non-empty skills array.' });
  }

  try {
    const mlRes = await fetch(`${ML_SERVICE_URL}/api/career/manual`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ skills, target_career }),
      signal: AbortSignal.timeout(5000)
    });

    if (mlRes.ok) {
      const data = await mlRes.json();
      return res.json({ success: true, ...data });
    }
  } catch (err) {
    console.warn('ML service unavailable for career/manual, using fallback:', err.message);
  }

  return res.json({ success: true, ...buildLocalCareerFallback(skills, target_career) });
};

export const analyzeResume = async (req, res) => {
  const { filename = 'resume.pdf', fileBase64 = '', text = '', target_career = null } = req.body || {};

  try {
    if (fileBase64) {
      const buffer = Buffer.from(fileBase64, 'base64');
      const form = new FormData();
      form.append('file', new Blob([buffer], { type: 'application/pdf' }), filename);
      const url = target_career
        ? `${ML_SERVICE_URL}/api/career/resume?target_career=${encodeURIComponent(target_career)}`
        : `${ML_SERVICE_URL}/api/career/resume`;

      const mlRes = await fetch(url, {
        method: 'POST',
        body: form,
        signal: AbortSignal.timeout(8000)
      });

      if (mlRes.ok) {
        const data = await mlRes.json();
        return res.json({ success: true, ...data });
      }
    } else if (text) {
      const mlRes = await fetch(`${ML_SERVICE_URL}/api/career/analyze-text`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text, filename, target_career }),
        signal: AbortSignal.timeout(5000)
      });

      if (mlRes.ok) {
        const data = await mlRes.json();
        return res.json({ success: true, ...data });
      }
    }
  } catch (err) {
    console.warn('ML service unavailable for career/resume, using fallback:', err.message);
  }

  // Fallback skill extraction
  const rawText = text || (fileBase64 ? Buffer.from(fileBase64, 'base64').toString('utf8') : '');
  const lower = rawText.toLowerCase();
  const extracted = KNOWN_SKILLS.filter((skill) => lower.includes(skill));
  const skillsFound = extracted.length > 0 ? extracted : ['python', 'sql', 'git'];
  const report = buildLocalCareerFallback(skillsFound, target_career);

  return res.json({
    success: true,
    ...report,
    filename,
    skills_found: skillsFound,
    skill_count: skillsFound.length,
    ats_score: Math.min(98, 55 + skillsFound.length * 5)
  });
};

export const getStudentProfile = (req, res) => {
  res.json({
    success: true,
    student: {
      id: 'STU-2026-089',
      name: 'John Doe',
      email: 'john.doe@xyzcollege.edu.in',
      university: 'Campus University',
      batch: '2026',
      cgpa: 8.6,
      skills: ['React.js', 'Node.js', 'Python', 'PostgreSQL', 'Data Structures'],
      projectsCount: 4,
      internshipsCount: 2,
      profileCompletion: 75
    }
  });
};
