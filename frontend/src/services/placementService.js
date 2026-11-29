const BACKEND_URL = (import.meta.env.VITE_BACKEND_URL || 'http://localhost:5000').replace(/\/$/, '');
const ML_SERVICE_URL = (import.meta.env.VITE_ML_SERVICE_URL || 'http://localhost:8000').replace(/\/$/, '');

const readFileAsBase64 = (file) =>
  new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result || '');
      const base64 = result.includes(',') ? result.split(',')[1] : result;
      resolve(base64);
    };
    reader.onerror = () => reject(new Error('Failed to read file'));
    reader.readAsDataURL(file);
  });

export const placementService = {
  /**
   * Check connectivity to Express Backend (port 5000) and Python ML Service (port 8000).
   */
  async checkServicesHealth() {
    try {
      const res = await fetch(`${BACKEND_URL}/api/health`, { signal: AbortSignal.timeout(2500) });
      if (res.ok) {
        const data = await res.json();
        return {
          backendConnected: true,
          mlConnected: Boolean(data.mlServiceConnected),
          details: data
        };
      }
    } catch {
      // Backend offline — check ML service directly
    }

    try {
      const mlRes = await fetch(`${ML_SERVICE_URL}/api/status`, { signal: AbortSignal.timeout(2500) });
      if (mlRes.ok) {
        const mlData = await mlRes.json();
        return {
          backendConnected: false,
          mlConnected: Boolean(mlData.modelLoaded),
          details: mlData
        };
      }
    } catch {
      // Both offline
    }

    return { backendConnected: false, mlConnected: false, details: null };
  },

  /**
   * Run ML placement prediction via Express Backend -> Python ML Service (placement_model.joblib).
   */
  async predictPlacement(metrics) {
    const payload = {
      cgpa: Number(metrics.cgpa) || 8.0,
      branch: metrics.branch || 'CSE',
      attendance: Number(metrics.attendance) || 85,
      dsa_problems_solved: Number(metrics.dsa_problems_solved) || 120,
      projects_count: Number(metrics.projects_count) || 3,
      internships_count: Number(metrics.internships_count) || 1,
      certifications_count: Number(metrics.certifications_count) || 2,
      techSkills: Array.isArray(metrics.techSkills) ? metrics.techSkills : []
    };

    try {
      const res = await fetch(`${BACKEND_URL}/api/predict-placement`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(5000)
      });
      if (res.ok) {
        return await res.json();
      }
    } catch {
      // Fallback directly to ML service if backend is not started
    }

    try {
      const mlRes = await fetch(`${ML_SERVICE_URL}/api/predict`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(5000)
      });
      if (mlRes.ok) {
        const mlData = await mlRes.json();
        return {
          success: true,
          source: mlData.source || 'ml_service',
          prediction: mlData,
          skillGapAnalysis: {
            topStrengths: mlData.strengths || [],
            recommendedGaps: mlData.recommendedGaps || []
          }
        };
      }
    } catch {
      // Offline client estimation
    }

    const est = Math.min(
      96,
      Math.round(payload.cgpa * 7.5 + payload.projects_count * 3.5 + payload.internships_count * 5 + Math.min(payload.dsa_problems_solved / 25, 10))
    );
    return {
      success: true,
      source: 'offline-estimate',
      prediction: {
        placementProbability: `${est}%`,
        probabilityPercent: est,
        predictedPlaced: est >= 60,
        readinessLevel: est >= 80 ? 'High Placement Potential' : 'Moderate Readiness',
        targetPackage: est >= 80 ? '8 - 14 LPA' : '5 - 8 LPA',
        targetCompanyTiers: ['Tier-1 Product', 'Systems Consulting'],
        estimatedConfidence: '82.0%'
      },
      skillGapAnalysis: {
        topStrengths: ['Academic Profile', 'Technical Skills'],
        recommendedGaps: ['System Design', 'DSA Speed']
      }
    };
  },

  /**
   * Run Career Engine (Recommendations, Skill Gaps, Courses, Roadmap) via Backend -> ML Service.
   */
  async getCareerGuidance(skills, targetCareer = null) {
    const cleanSkills = (skills || []).map((s) => s.trim()).filter(Boolean);
    if (cleanSkills.length === 0) return null;

    try {
      const res = await fetch(`${BACKEND_URL}/api/career/manual`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ skills: cleanSkills, target_career: targetCareer }),
        signal: AbortSignal.timeout(5000)
      });
      if (res.ok) return await res.json();
    } catch {
      // Try ML service directly
    }

    try {
      const mlRes = await fetch(`${ML_SERVICE_URL}/api/career/manual`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ skills: cleanSkills, target_career: targetCareer }),
        signal: AbortSignal.timeout(5000)
      });
      if (mlRes.ok) return await mlRes.json();
    } catch {
      // Ignore if offline
    }
    return null;
  },

  /**
   * Parse and analyze a resume file (PDF/TXT/DOCX) via Backend -> ML Service Career Engine.
   */
  async analyzeResumeFile(file, targetCareer = null) {
    const fileBase64 = await readFileAsBase64(file);

    try {
      const res = await fetch(`${BACKEND_URL}/api/career/resume`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          filename: file.name,
          fileBase64,
          target_career: targetCareer
        }),
        signal: AbortSignal.timeout(8000)
      });
      if (res.ok) return await res.json();
    } catch {
      // Try ML service directly via FormData
    }

    try {
      const form = new FormData();
      form.append('file', file);
      const url = targetCareer
        ? `${ML_SERVICE_URL}/api/career/resume?target_career=${encodeURIComponent(targetCareer)}`
        : `${ML_SERVICE_URL}/api/career/resume`;
      const mlRes = await fetch(url, { method: 'POST', body: form, signal: AbortSignal.timeout(8000) });
      if (mlRes.ok) return await mlRes.json();
    } catch {
      // Ignore if both offline
    }

    return null;
  }
};

export default placementService;
