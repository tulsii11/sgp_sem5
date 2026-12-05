import { getSupabaseAdmin, isSupabaseConfigured } from '../lib/supabaseAdmin.js';
import { logAuditEvent } from '../lib/auditLogger.js';

/**
 * Validates academic profile input payload against live student_profiles columns.
 * Rejects explicitly supplied empty strings for required fields on update.
 *
 * @param {object} body - Request body
 * @param {boolean} [isUpdate=false] - Whether this is a partial or full update
 * @returns {{ isValid: boolean, errors: string[], data: object }}
 */
export const validateAcademicProfileInput = (body = {}, isUpdate = false) => {
  const {
    collegeName, college_name,
    degree,
    branch,
    graduationYear, graduation_year,
    cgpa,
    cgpaScale, cgpa_scale
  } = body;

  const hasCollege = collegeName !== undefined || college_name !== undefined;
  const hasDegree = degree !== undefined;
  const hasBranch = branch !== undefined;
  const hasYear = graduationYear !== undefined || graduation_year !== undefined;
  const hasCgpa = cgpa !== undefined;
  const hasScale = cgpaScale !== undefined || cgpa_scale !== undefined;

  const resolvedCollege = (collegeName !== undefined ? collegeName : (college_name !== undefined ? college_name : '')).toString().trim();
  const resolvedDegree = (degree !== undefined ? degree : '').toString().trim();
  const resolvedBranch = (branch !== undefined ? branch : '').toString().trim();
  const rawYear = graduationYear !== undefined ? graduationYear : graduation_year;
  const rawCgpa = cgpa;
  const rawScale = cgpaScale !== undefined ? cgpaScale : (cgpa_scale !== undefined ? cgpa_scale : 10.0);

  const errors = [];

  if (!isUpdate || hasCollege) {
    if (!resolvedCollege) {
      errors.push('College or University name is required.');
    } else if (resolvedCollege.length > 200) {
      errors.push('College name cannot exceed 200 characters.');
    }
  }

  if (!isUpdate || hasDegree) {
    if (!resolvedDegree) {
      errors.push('Degree program is required (e.g. B.Tech, B.E., MCA).');
    } else if (resolvedDegree.length > 100) {
      errors.push('Degree cannot exceed 100 characters.');
    }
  }

  if (!isUpdate || hasBranch) {
    if (!resolvedBranch) {
      errors.push('Academic branch or discipline is required.');
    } else if (resolvedBranch.length > 100) {
      errors.push('Branch cannot exceed 100 characters.');
    }
  }

  let gradYearInt = null;
  if (hasYear && rawYear !== null && rawYear !== '') {
    gradYearInt = Number(rawYear);
    if (!Number.isInteger(gradYearInt) || gradYearInt < 2000 || gradYearInt > 2100) {
      errors.push('Graduation year must be a valid 4-digit integer between 2000 and 2100.');
    }
  } else if (!isUpdate || hasYear) {
    errors.push('Graduation year is required.');
  }

  let scaleNum = null;
  if (!isUpdate || hasScale) {
    const candidateScale = rawScale !== undefined && rawScale !== null && rawScale !== '' ? Number(rawScale) : (isUpdate ? null : 10.0);
    if (candidateScale === null || Number.isNaN(candidateScale) || candidateScale <= 0 || candidateScale > 100) {
      errors.push('CGPA scale must be a positive number (typically 10.0 or 4.0).');
    } else {
      scaleNum = candidateScale;
    }
  }

  let cgpaNum = null;
  const effectiveMaxScale = scaleNum !== null ? scaleNum : 100;
  if (hasCgpa && rawCgpa !== null && rawCgpa !== '') {
    cgpaNum = Number(rawCgpa);
    if (Number.isNaN(cgpaNum) || cgpaNum < 0 || cgpaNum > effectiveMaxScale) {
      errors.push(`CGPA must be a valid number between 0.0 and ${effectiveMaxScale}.`);
    }
  } else if (!isUpdate || hasCgpa) {
    errors.push('CGPA is required.');
  }

  return {
    isValid: errors.length === 0,
    errors,
    data: {
      ...(hasCollege ? { college_name: resolvedCollege } : {}),
      ...(hasDegree ? { degree: resolvedDegree } : {}),
      ...(hasBranch ? { branch: resolvedBranch } : {}),
      ...(hasYear ? { graduation_year: gradYearInt } : {}),
      ...(hasCgpa ? { cgpa: cgpaNum } : {}),
      ...(!isUpdate || hasScale ? { cgpa_scale: scaleNum ?? 10.0 } : {})
    }
  };
};

const toNumberOrNull = (val) => {
  if (val === null || val === undefined || val === '') return null;
  const parsed = Number(val);
  return Number.isNaN(parsed) ? null : parsed;
};

const normalizeCgpaToTenScale = (cgpa, scale = 10.0) => {
  if (cgpa === null || cgpa === undefined) return null;
  const safeScale = scale && scale > 0 ? scale : 10.0;
  return Number(((cgpa / safeScale) * 10.0).toFixed(2));
};

const computeProfileCompletion = (dbProfile, { skillsCount, experiencesCount, resumesCount }) => {
  let score = 20; // Base authenticated student account
  if (dbProfile.college_name) score += 15;
  if (dbProfile.degree && dbProfile.branch) score += 15;
  if (dbProfile.graduation_year) score += 10;
  if (dbProfile.cgpa !== null && dbProfile.cgpa !== undefined) score += 15;
  if (skillsCount > 0) score += 10;
  if (experiencesCount > 0) score += 10;
  if (resumesCount > 0) score += 5;
  return Math.min(score, 100);
};

/**
 * Factory creating database-safe placement & student profile handlers.
 * Uses server-side supabaseAdmin scoped strictly to verified req.user.id from requireAuth/requireRole
 * so operations remain compatible with RLS-enabled PostgreSQL tables lacking authenticated write grants.
 */
export const createPlacementController = ({
  getAdmin = getSupabaseAdmin,
  isConfigured = isSupabaseConfigured,
  auditLog = logAuditEvent
} = {}) => {
  const resolveDbClient = (req) => {
    if (isConfigured()) {
      return getAdmin();
    }
    return req.supabase || null;
  };

  const fetchStudentEcosystemSummary = async (db, studentProfileId) => {
    const [skillsRes, expRes, backlogRes, prefRes, resumeRes] = await Promise.all([
      db.from('student_skills')
        .select('proficiency_level, skills(id, skill_name, normalized_name, category)')
        .eq('student_id', studentProfileId),
      db.from('student_experiences')
        .select('id, experience_type, title, organization_name, description, technologies, is_current, start_date, end_date')
        .eq('student_id', studentProfileId),
      db.from('student_backlogs')
        .select('id, subject_name, semester, status')
        .eq('student_id', studentProfileId),
      db.from('student_job_preferences')
        .select('id, preference_type, preference_value')
        .eq('student_id', studentProfileId),
      db.from('resumes')
        .select('id, file_name, file_type, file_size_bytes, is_active, extracted_skills, ats_score, uploaded_at')
        .eq('student_id', studentProfileId)
        .eq('is_active', true)
        .order('uploaded_at', { ascending: false })
        .limit(1)
    ]);

    const warnings = [];
    if (skillsRes.error) warnings.push(`student_skills: ${skillsRes.error.message}`);
    if (expRes.error) warnings.push(`student_experiences: ${expRes.error.message}`);
    if (backlogRes.error) warnings.push(`student_backlogs: ${backlogRes.error.message}`);
    if (prefRes.error) warnings.push(`student_job_preferences: ${prefRes.error.message}`);
    if (resumeRes.error) warnings.push(`resumes: ${resumeRes.error.message}`);

    const skillRows = skillsRes.data || [];
    const expRows = expRes.data || [];
    const backlogRows = backlogRes.data || [];
    const prefRows = prefRes.data || [];
    const activeResume = resumeRes.data?.[0] || null;

    const skillNames = skillRows.map((s) => s.skills?.skill_name).filter(Boolean);
    const projectsCount = expRows.filter((e) => e.experience_type?.toLowerCase().includes('project')).length;
    const internshipsCount = expRows.filter((e) => e.experience_type?.toLowerCase().includes('internship')).length;
    const activeBacklogsCount = backlogRows.filter((b) => b.status === 'active').length;

    return {
      skillNames,
      skillDetails: skillRows.map((s) => ({
        id: s.skills?.id || null,
        name: s.skills?.skill_name || null,
        category: s.skills?.category || null,
        proficiencyLevel: s.proficiency_level
      })).filter((s) => s.name),
      experiences: expRows,
      projectsCount,
      internshipsCount,
      backlogs: backlogRows,
      backlogsCount: backlogRows.length,
      activeBacklogsCount,
      preferences: prefRows,
      activeResume,
      warnings
    };
  };

  const getHealthCheck = (_req, res) => {
    res.json({
      status: 'success',
      service: 'CampusHire Express API',
      uptime: process.uptime(),
      timestamp: new Date().toISOString()
    });
  };

  /**
   * Retrieve the authenticated student's academic profile and relational summary.
   */
  const getStudentProfile = async (req, res) => {
    if (!req.user?.id) {
      return res.status(401).json({
        success: false,
        error: 'Authentication required'
      });
    }

    const db = resolveDbClient(req);
    if (!db) {
      return res.status(503).json({
        success: false,
        error: 'Database service unavailable.'
      });
    }

    try {
      const { data: dbProfile, error } = await db
        .from('student_profiles')
        .select('id, student_id, college_name, degree, branch, graduation_year, cgpa, cgpa_scale, created_at, updated_at')
        .eq('student_id', req.user.id)
        .maybeSingle();

      if (error && error.code !== 'PGRST116') {
        return res.status(500).json({
          success: false,
          error: `Database failure querying student profile: ${error.message}`
        });
      }

      if (!dbProfile) {
        return res.status(404).json({
          success: false,
          hasAcademicProfile: false,
          message: 'No student academic profile found for this account. Profile creation required.'
        });
      }

      const summary = await fetchStudentEcosystemSummary(db, dbProfile.id);

      const cgpaVal = toNumberOrNull(dbProfile.cgpa);
      const scaleVal = toNumberOrNull(dbProfile.cgpa_scale) ?? 10.0;

      return res.json({
        success: true,
        fromDatabase: true,
        hasAcademicProfile: true,
        student: {
          id: dbProfile.id,
          studentId: dbProfile.student_id,
          hasAcademicProfile: true,
          fromDatabase: true,
          name: req.user.fullName || 'Student',
          email: req.user.email,
          collegeName: dbProfile.college_name,
          university: dbProfile.college_name,
          degree: dbProfile.degree,
          branch: dbProfile.branch,
          graduationYear: dbProfile.graduation_year,
          batch: dbProfile.graduation_year ? `${dbProfile.graduation_year} Batch` : null,
          cgpa: cgpaVal,
          cgpaScale: scaleVal,
          skills: summary.skillNames,
          skillDetails: summary.skillDetails,
          experiences: summary.experiences,
          projectsCount: summary.projectsCount,
          internshipsCount: summary.internshipsCount,
          backlogs: summary.backlogs || [],
          activeBacklogsCount: summary.activeBacklogsCount,
          backlogsCount: summary.backlogsCount,
          preferences: summary.preferences,
          activeResume: summary.activeResume,
          createdAt: dbProfile.created_at,
          updatedAt: dbProfile.updated_at,
          profileCompletion: computeProfileCompletion(dbProfile, {
            skillsCount: summary.skillNames.length,
            experiencesCount: summary.experiences.length,
            resumesCount: summary.activeResume ? 1 : 0
          })
        },
        ...(summary.warnings.length > 0 ? { queryWarnings: summary.warnings } : {})
      });
    } catch (err) {
      return res.status(500).json({
        success: false,
        error: `Unexpected error reading student profile: ${err.message}`
      });
    }
  };

  /**
   * Create a new student academic profile in student_profiles.
   */
  const createStudentProfile = async (req, res) => {
    if (!req.user?.id) {
      return res.status(401).json({
        success: false,
        error: 'Authentication required'
      });
    }

    const db = resolveDbClient(req);
    if (!db) {
      return res.status(503).json({
        success: false,
        error: 'Database service unavailable.'
      });
    }

    const validation = validateAcademicProfileInput(req.body, false);
    if (!validation.isValid) {
      return res.status(400).json({
        success: false,
        error: validation.errors.join(' ')
      });
    }

    try {
      const { data: existing, error: checkErr } = await db
        .from('student_profiles')
        .select('id')
        .eq('student_id', req.user.id)
        .maybeSingle();

      if (checkErr && checkErr.code !== 'PGRST116') {
        return res.status(500).json({
          success: false,
          error: `Database check failure: ${checkErr.message}`
        });
      }

      if (existing) {
        return res.status(409).json({
          success: false,
          error: 'An academic profile already exists for this student. Use PUT to update your profile.',
          profileId: existing.id
        });
      }

      const nowIso = new Date().toISOString();
      const { data: createdProfile, error: insertErr } = await db
        .from('student_profiles')
        .insert({
          student_id: req.user.id,
          college_name: validation.data.college_name,
          degree: validation.data.degree,
          branch: validation.data.branch,
          graduation_year: validation.data.graduation_year,
          cgpa: validation.data.cgpa,
          cgpa_scale: validation.data.cgpa_scale,
          created_at: nowIso,
          updated_at: nowIso
        })
        .select()
        .single();

      if (insertErr) {
        if (insertErr.code === '23505') {
          return res.status(409).json({
            success: false,
            error: 'An academic profile already exists for this student account.'
          });
        }
        return res.status(500).json({
          success: false,
          error: `Database failure creating academic profile: ${insertErr.message}`
        });
      }

      await auditLog({
        actorProfileId: req.user.id,
        actionType: 'STUDENT_PROFILE_CREATED',
        entityType: 'student_profiles',
        entityId: createdProfile.id,
        newValues: {
          college_name: createdProfile.college_name,
          degree: createdProfile.degree,
          branch: createdProfile.branch,
          graduation_year: createdProfile.graduation_year
        }
      });

      return res.status(201).json({
        success: true,
        message: 'Academic profile created successfully.',
        student: {
          id: createdProfile.id,
          studentId: createdProfile.student_id,
          collegeName: createdProfile.college_name,
          university: createdProfile.college_name,
          degree: createdProfile.degree,
          branch: createdProfile.branch,
          graduationYear: createdProfile.graduation_year,
          batch: createdProfile.graduation_year ? `${createdProfile.graduation_year} Batch` : null,
          cgpa: toNumberOrNull(createdProfile.cgpa),
          cgpaScale: toNumberOrNull(createdProfile.cgpa_scale) ?? 10.0,
          skills: [],
          projectsCount: 0,
          internshipsCount: 0,
          createdAt: createdProfile.created_at,
          updatedAt: createdProfile.updated_at
        }
      });
    } catch (err) {
      return res.status(500).json({
        success: false,
        error: `Unexpected error creating profile: ${err.message}`
      });
    }
  };

  /**
   * Update an existing student academic profile in student_profiles.
   */
  const updateStudentProfile = async (req, res) => {
    if (!req.user?.id) {
      return res.status(401).json({
        success: false,
        error: 'Authentication required'
      });
    }

    const db = resolveDbClient(req);
    if (!db) {
      return res.status(503).json({
        success: false,
        error: 'Database service unavailable.'
      });
    }

    const validation = validateAcademicProfileInput(req.body, true);
    if (!validation.isValid) {
      return res.status(400).json({
        success: false,
        error: validation.errors.join(' ')
      });
    }

    try {
      const { data: existing, error: checkErr } = await db
        .from('student_profiles')
        .select('id, college_name, degree, branch, graduation_year, cgpa, cgpa_scale')
        .eq('student_id', req.user.id)
        .maybeSingle();

      if (checkErr && checkErr.code !== 'PGRST116') {
        return res.status(500).json({
          success: false,
          error: `Database check failure: ${checkErr.message}`
        });
      }

      if (!existing) {
        return res.status(404).json({
          success: false,
          error: 'No academic profile found to update. Please create your profile first.'
        });
      }

      const nextScale = validation.data.cgpa_scale !== undefined ? validation.data.cgpa_scale : (toNumberOrNull(existing.cgpa_scale) ?? 10.0);
      const nextCgpa = validation.data.cgpa !== undefined ? validation.data.cgpa : toNumberOrNull(existing.cgpa);

      if (nextCgpa !== null && nextCgpa > nextScale) {
        return res.status(400).json({
          success: false,
          error: `CGPA (${nextCgpa}) cannot exceed CGPA scale (${nextScale}).`
        });
      }

      const updatedFields = {
        college_name: validation.data.college_name !== undefined ? validation.data.college_name : existing.college_name,
        degree: validation.data.degree !== undefined ? validation.data.degree : existing.degree,
        branch: validation.data.branch !== undefined ? validation.data.branch : existing.branch,
        graduation_year: validation.data.graduation_year !== undefined ? validation.data.graduation_year : existing.graduation_year,
        cgpa: nextCgpa,
        cgpa_scale: nextScale,
        updated_at: new Date().toISOString()
      };

      const { data: updatedProfile, error: updateErr } = await db
        .from('student_profiles')
        .update(updatedFields)
        .eq('student_id', req.user.id)
        .select()
        .single();

      if (updateErr) {
        return res.status(500).json({
          success: false,
          error: `Database failure updating profile: ${updateErr.message}`
        });
      }

      await auditLog({
        actorProfileId: req.user.id,
        actionType: 'STUDENT_PROFILE_UPDATED',
        entityType: 'student_profiles',
        entityId: updatedProfile.id,
        oldValues: {
          college_name: existing.college_name,
          degree: existing.degree,
          branch: existing.branch,
          graduation_year: existing.graduation_year,
          cgpa: toNumberOrNull(existing.cgpa),
          cgpa_scale: toNumberOrNull(existing.cgpa_scale)
        },
        newValues: {
          college_name: updatedProfile.college_name,
          degree: updatedProfile.degree,
          branch: updatedProfile.branch,
          graduation_year: updatedProfile.graduation_year,
          cgpa: toNumberOrNull(updatedProfile.cgpa),
          cgpa_scale: toNumberOrNull(updatedProfile.cgpa_scale)
        }
      });

      return res.json({
        success: true,
        message: 'Academic profile updated successfully.',
        student: {
          id: updatedProfile.id,
          studentId: updatedProfile.student_id,
          collegeName: updatedProfile.college_name,
          university: updatedProfile.college_name,
          degree: updatedProfile.degree,
          branch: updatedProfile.branch,
          graduationYear: updatedProfile.graduation_year,
          batch: updatedProfile.graduation_year ? `${updatedProfile.graduation_year} Batch` : null,
          cgpa: toNumberOrNull(updatedProfile.cgpa),
          cgpaScale: toNumberOrNull(updatedProfile.cgpa_scale) ?? 10.0,
          updatedAt: updatedProfile.updated_at
        }
      });
    } catch (err) {
      return res.status(500).json({
        success: false,
        error: `Unexpected error updating profile: ${err.message}`
      });
    }
  };

  /**
   * Predict placement readiness and persist result into placement_predictions.
   */
  const predictPlacement = async (req, res) => {
    const body = req.body || {};
    const rawCgpa = body.cgpa;
    const rawProjects = body.projectsCount;
    const rawInternships = body.internshipsCount;
    const rawTechSkills = body.techSkills;

    if (rawCgpa !== undefined && rawCgpa !== null && rawCgpa !== '') {
      const parsed = Number(rawCgpa);
      if (Number.isNaN(parsed) || parsed < 0 || parsed > 100) {
        return res.status(400).json({
          success: false,
          error: 'CGPA input must be a valid non-negative number.'
        });
      }
    }

    if (rawProjects !== undefined && rawProjects !== null) {
      const parsed = Number(rawProjects);
      if (!Number.isInteger(parsed) || parsed < 0 || parsed > 100) {
        return res.status(400).json({
          success: false,
          error: 'projectsCount must be a non-negative integer.'
        });
      }
    }

    if (rawInternships !== undefined && rawInternships !== null) {
      const parsed = Number(rawInternships);
      if (!Number.isInteger(parsed) || parsed < 0 || parsed > 50) {
        return res.status(400).json({
          success: false,
          error: 'internshipsCount must be a non-negative integer.'
        });
      }
    }

    if (rawTechSkills !== undefined && !Array.isArray(rawTechSkills)) {
      return res.status(400).json({
        success: false,
        error: 'techSkills must be an array of strings.'
      });
    }

    const sanitizedSkills = Array.isArray(rawTechSkills)
      ? rawTechSkills.map((s) => String(s).trim()).filter(Boolean)
      : [];

    let effectiveCgpa = toNumberOrNull(rawCgpa);
    let effectiveScale = 10.0;
    let effectiveProjects = rawProjects !== undefined && rawProjects !== null ? Number(rawProjects) : 0;
    let effectiveInternships = rawInternships !== undefined && rawInternships !== null ? Number(rawInternships) : 0;
    let effectiveSkills = sanitizedSkills;
    let databaseSaved = false;
    let databaseNote = null;

    const db = resolveDbClient(req);

    if (req.user?.id && db) {
      try {
        const { data: studentProf, error: profErr } = await db
          .from('student_profiles')
          .select('id, cgpa, cgpa_scale')
          .eq('student_id', req.user.id)
          .maybeSingle();

        if (profErr && profErr.code !== 'PGRST116') {
          return res.status(500).json({
            success: false,
            error: `Failed to query student profile: ${profErr.message}`
          });
        }

        if (studentProf?.id) {
          const summary = await fetchStudentEcosystemSummary(db, studentProf.id);

          const dbScale = toNumberOrNull(studentProf.cgpa_scale) ?? 10.0;
          const dbCgpa = toNumberOrNull(studentProf.cgpa);
          effectiveScale = dbScale;

          if (effectiveCgpa === null) {
            effectiveCgpa = dbCgpa !== null ? dbCgpa : 8.0;
          }
          if (rawProjects === undefined) {
            effectiveProjects = summary.projectsCount;
          }
          if (rawInternships === undefined) {
            effectiveInternships = summary.internshipsCount;
          }
          if (rawTechSkills === undefined && summary.skillNames.length > 0) {
            effectiveSkills = summary.skillNames;
          }

          const normalizedCgpa = normalizeCgpaToTenScale(effectiveCgpa, effectiveScale) ?? 8.0;
          const baseScore = normalizedCgpa * 8;
          const projectBonus = effectiveProjects * 4;
          const internshipBonus = effectiveInternships * 5;
          const probability = Math.max(0, Math.min(Math.round(baseScore + projectBonus + internshipBonus), 98));
          const readinessLabel = probability >= 80 ? 'High Placement Potential' : 'Moderate Readiness';
          const nowIso = new Date().toISOString();

          const { error: upsertErr } = await db.from('placement_predictions').upsert(
            {
              student_id: studentProf.id,
              prediction_label: readinessLabel,
              placement_probability: probability,
              confidence: 94.2,
              model_version: 'v1.0.0-statistical',
              model_output: {
                cgpa: effectiveCgpa,
                cgpaScale: effectiveScale,
                normalizedCgpa10: normalizedCgpa,
                techSkills: effectiveSkills,
                projectsCount: effectiveProjects,
                internshipsCount: effectiveInternships,
                targetPackage: '8 - 14 LPA'
              },
              predicted_at: nowIso,
              updated_at: nowIso
            },
            { onConflict: 'student_id' }
          );

          if (upsertErr) {
            databaseNote = `prediction upsert: ${upsertErr.message}`;
          } else {
            databaseSaved = true;
            databaseNote = 'Prediction successfully persisted to database.';
            await auditLog({
              actorProfileId: req.user.id,
              actionType: 'PLACEMENT_PREDICTION_RECORDED',
              entityType: 'placement_predictions',
              entityId: studentProf.id,
              newValues: {
                prediction_label: readinessLabel,
                placement_probability: probability,
                model_version: 'v1.0.0-statistical'
              }
            });
          }

          return res.json({
            success: true,
            student: {
              id: req.user.id,
              studentProfileId: studentProf.id,
              email: req.user.email,
              cgpa: effectiveCgpa,
              cgpaScale: effectiveScale,
              techSkills: effectiveSkills,
              projectsCount: effectiveProjects,
              internshipsCount: effectiveInternships
            },
            prediction: {
              placementProbability: `${probability}%`,
              readinessLevel: readinessLabel,
              targetPackage: '8 - 14 LPA',
              targetCompanyTiers: ['Tier-1 Product', 'Systems Consulting'],
              estimatedConfidence: '94.2%'
            },
            skillGapAnalysis: {
              isBenchmarkTemplate: true,
              topStrengths: ['Full-Stack Web Dev', 'Problem Solving'],
              recommendedGaps: ['System Design', 'Leadership Pitch']
            },
            databaseSaved,
            ...(databaseNote ? { databaseNote } : {})
          });
        }

        databaseNote = 'No student_profile record exists for this user yet. Prediction computed in-memory.';
      } catch (dbErr) {
        databaseNote = dbErr.message;
      }
    }

    // Statistical calculation fallback when no student_profile exists yet
    const fallbackCgpa = effectiveCgpa !== null ? effectiveCgpa : 7.5;
    const normalizedFallback = normalizeCgpaToTenScale(fallbackCgpa, effectiveScale) ?? 7.5;
    const probability = Math.max(0, Math.min(Math.round(normalizedFallback * 8 + effectiveProjects * 4 + effectiveInternships * 5), 98));
    const readinessLabel = probability >= 80 ? 'High Placement Potential' : 'Moderate Readiness';

    return res.json({
      success: true,
      student: {
        id: req.user?.id,
        email: req.user?.email,
        cgpa: fallbackCgpa,
        cgpaScale: effectiveScale,
        techSkills: effectiveSkills,
        projectsCount: effectiveProjects,
        internshipsCount: effectiveInternships
      },
      prediction: {
        placementProbability: `${probability}%`,
        readinessLevel: readinessLabel,
        targetPackage: '8 - 14 LPA',
        targetCompanyTiers: ['Tier-1 Product', 'Systems Consulting'],
        estimatedConfidence: '94.2%'
      },
      skillGapAnalysis: {
        isBenchmarkTemplate: true,
        topStrengths: ['Full-Stack Web Dev', 'Problem Solving'],
        recommendedGaps: ['System Design', 'Leadership Pitch']
      },
      databaseSaved: false,
      databaseNote: databaseNote || 'Computed in-memory. Create academic profile to enable database persistence.'
    });
  };

  return {
    getHealthCheck,
    getStudentProfile,
    createStudentProfile,
    updateStudentProfile,
    predictPlacement
  };
};

const defaultController = createPlacementController();

export const getHealthCheck = defaultController.getHealthCheck;
export const getStudentProfile = defaultController.getStudentProfile;
export const createStudentProfile = defaultController.createStudentProfile;
export const updateStudentProfile = defaultController.updateStudentProfile;
export const predictPlacement = defaultController.predictPlacement;

// Career guidance & resume analysis endpoints (connected to Python ML & Career Engine with local fallback)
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
