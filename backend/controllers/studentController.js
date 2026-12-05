import { getSupabaseAdmin, isSupabaseConfigured } from '../lib/supabaseAdmin.js';
import { logAuditEvent } from '../lib/auditLogger.js';
import { formatDbWriteError } from '../lib/dbErrorHelper.js';

const RESUME_BUCKET = 'resumes';
const MAX_RESUME_BYTES = 2 * 1024 * 1024; // Matches live Supabase Storage bucket limit (2 MB)

const ALLOWED_RESUME_MIME_TYPES = new Set([
  'application/pdf',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
]);

const ALLOWED_PROFICIENCY_LEVELS = new Set(['beginner', 'intermediate', 'advanced']);
const ALLOWED_SKILL_CATEGORIES = new Set([
  'programming_language',
  'database',
  'framework',
  'tool',
  'technical',
  'soft_skill'
]);
const ALLOWED_EXPERIENCE_TYPES = new Set(['project', 'internship', 'work', 'research', 'certification']);
const ALLOWED_BACKLOG_STATUSES = new Set(['active', 'cleared']);
const ALLOWED_PREFERENCE_TYPES = new Set(['job_role', 'location']);
const OPEN_JOB_STATUSES = ['open', 'published', 'active'];

const KNOWN_RESUME_SKILLS = [
  'React', 'React.js', 'Node.js', 'Express', 'Python', 'Java', 'C++', 'JavaScript', 'TypeScript',
  'SQL', 'PostgreSQL', 'MongoDB', 'MySQL', 'HTML', 'CSS', 'Tailwind', 'Docker', 'Kubernetes',
  'AWS', 'Azure', 'Git', 'GitHub', 'REST API', 'GraphQL', 'Machine Learning', 'Deep Learning',
  'TensorFlow', 'PyTorch', 'Scikit-learn', 'Pandas', 'NumPy', 'NLP', 'Data Structures', 'Algorithms'
];

const sanitizeFilename = (name) => {
  const base = String(name || 'resume.pdf').split(/[/\\]/).pop();
  const cleaned = base.replace(/[^A-Za-z0-9._-]/g, '_');
  return cleaned || 'resume.pdf';
};

const resolveResumeMimeType = (fileName, declaredType) => {
  const lowerType = String(declaredType || '').trim().toLowerCase();
  if (ALLOWED_RESUME_MIME_TYPES.has(lowerType)) return lowerType;
  const lowerName = String(fileName || '').trim().toLowerCase();
  if (lowerName.endsWith('.pdf')) return 'application/pdf';
  if (lowerName.endsWith('.docx')) return 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
  return null;
};

const extractPrintableSkills = (buffer, fallbackText = '') => {
  const rawString = `${fallbackText}\n${buffer ? buffer.toString('latin1') : ''}`;
  const lower = rawString.toLowerCase();
  const matched = [];
  const seen = new Set();

  for (const skill of KNOWN_RESUME_SKILLS) {
    const key = skill.toLowerCase();
    if (lower.includes(key) && !seen.has(key)) {
      seen.add(key);
      matched.push(skill);
    }
  }

  const printableChunks = rawString.match(/[A-Za-z0-9][A-Za-z0-9\s.,:/+\-()#]{3,80}/g) || [];
  const extractedText = printableChunks.slice(0, 60).join(' ').slice(0, 4000) || null;
  const atsScore = Math.min(96, 55 + matched.length * 6);
  return {
    extractedSkills: matched,
    extractedText,
    atsScore
  };
};

const evaluateJobEligibility = (criteriaRows = [], studentProfile, backlogs = []) => {
  if (!studentProfile) {
    return { isEligible: false, reasons: ['Complete your academic profile before applying.'] };
  }
  if (!Array.isArray(criteriaRows) || criteriaRows.length === 0) {
    return { isEligible: true, reasons: [] };
  }

  const activeBacklogs = backlogs.filter((b) => b.status === 'active').length;
  const totalBacklogs = backlogs.length;
  const studentCgpa = Number(studentProfile.cgpa);
  const studentScale = Number(studentProfile.cgpa_scale) || 10.0;
  const normalizedStudent10 = Number.isFinite(studentCgpa) ? (studentCgpa / studentScale) * 10.0 : 0;
  const studentDegree = String(studentProfile.degree || '').trim().toLowerCase();
  const studentBranch = String(studentProfile.branch || '').trim().toLowerCase();
  const studentYear = Number(studentProfile.graduation_year);

  const branchFailureReasons = [];
  for (const row of criteriaRows) {
    const rowReasons = [];
    const reqDegree = String(row.degree || '').trim().toLowerCase();
    const reqBranch = String(row.branch || '').trim().toLowerCase();
    const reqYear = row.graduation_year ? Number(row.graduation_year) : null;

    if (reqDegree && reqDegree !== 'all' && studentDegree && !studentDegree.includes(reqDegree) && !reqDegree.includes(studentDegree)) {
      rowReasons.push(`Requires degree ${row.degree}`);
    }
    if (reqBranch && reqBranch !== 'all' && studentBranch && studentBranch !== reqBranch) {
      rowReasons.push(`Requires branch ${row.branch}`);
    }
    if (reqYear && studentYear && studentYear !== reqYear) {
      rowReasons.push(`For ${reqYear} graduation batch`);
    }
    if (row.min_cgpa !== null && row.min_cgpa !== undefined) {
      const reqScale = Number(row.cgpa_scale) || 10.0;
      const reqCgpa10 = (Number(row.min_cgpa) / reqScale) * 10.0;
      if (normalizedStudent10 < reqCgpa10) {
        rowReasons.push(`Minimum CGPA ${row.min_cgpa}/${reqScale} required`);
      }
    }
    if (row.max_active_backlogs !== null && row.max_active_backlogs !== undefined && activeBacklogs > Number(row.max_active_backlogs)) {
      rowReasons.push(`Max ${row.max_active_backlogs} active backlog(s) allowed`);
    }
    if (row.max_historical_backlogs !== null && row.max_historical_backlogs !== undefined && totalBacklogs > Number(row.max_historical_backlogs)) {
      rowReasons.push(`Max ${row.max_historical_backlogs} total backlog(s) allowed`);
    }

    if (rowReasons.length === 0) {
      return { isEligible: true, reasons: [] };
    }
    branchFailureReasons.push(rowReasons.join('; '));
  }

  return {
    isEligible: false,
    reasons: branchFailureReasons.slice(0, 2)
  };
};

const formatSalaryRange = (salaryMin, salaryMax) => {
  if (salaryMin != null && salaryMax != null) return `${salaryMin} - ${salaryMax} LPA`;
  if (salaryMin != null) return `${salaryMin}+ LPA`;
  if (salaryMax != null) return `Up to ${salaryMax} LPA`;
  return 'Competitive CTC';
};

/**
 * Factory creating database-backed student ecosystem, resume storage, and job application handlers.
 */
export const createStudentController = ({
  getAdmin = getSupabaseAdmin,
  isConfigured = isSupabaseConfigured,
  auditLog = logAuditEvent,
  mlServiceUrl = (process.env.ML_SERVICE_URL || 'http://127.0.0.1:8000').replace(/\/$/, '')
} = {}) => {
  const requireStudentProfile = async (db, authUserId) => {
    const { data: studentProf, error } = await db
      .from('student_profiles')
      .select('id, student_id, college_name, degree, branch, graduation_year, cgpa, cgpa_scale')
      .eq('student_id', authUserId)
      .maybeSingle();

    if (error && error.code !== 'PGRST116') {
      return { status: 500, error: `Failed to query student profile: ${error.message}` };
    }
    if (!studentProf) {
      return {
        status: 400,
        code: 'ACADEMIC_PROFILE_REQUIRED',
        error: 'Please save your academic profile first before adding skills, experiences, resumes, or applying to jobs.'
      };
    }
    return { status: 200, studentProfile: studentProf };
  };

  // =========================================================================
  // 1. SKILLS (skills + student_skills)
  // =========================================================================
  const addStudentSkill = async (req, res) => {
    if (!isConfigured()) return res.status(503).json({ success: false, error: 'Database not configured.' });
    const db = getAdmin();

    const rawName = (req.body?.skillName || req.body?.name || '').toString().trim();
    const rawCategory = (req.body?.category || 'technical').toString().trim().toLowerCase();
    const category = rawCategory === 'soft' ? 'soft_skill' : rawCategory;
    const proficiency = (req.body?.proficiencyLevel || req.body?.proficiency_level || 'intermediate').toString().trim().toLowerCase();

    if (!rawName || rawName.length > 80) {
      return res.status(400).json({ success: false, error: 'Please provide a valid skill name (1-80 characters).' });
    }
    if (!ALLOWED_SKILL_CATEGORIES.has(category)) {
      return res.status(400).json({ success: false, error: 'Invalid skill category.' });
    }
    if (!ALLOWED_PROFICIENCY_LEVELS.has(proficiency)) {
      return res.status(400).json({ success: false, error: 'Invalid proficiency level.' });
    }

    const profRes = await requireStudentProfile(db, req.user.id);
    if (profRes.status !== 200) return res.status(profRes.status).json({ success: false, code: profRes.code, error: profRes.error });
    const sp = profRes.studentProfile;

    try {
      const normalized = rawName.toLowerCase();
      let { data: skill, error: findErr } = await db
        .from('skills')
        .select('id, skill_name, normalized_name, category')
        .eq('normalized_name', normalized)
        .maybeSingle();

      if (findErr && findErr.code !== 'PGRST116') {
        return res.status(500).json({ success: false, error: findErr.message });
      }

      if (!skill) {
        const { data: createdSkill, error: createErr } = await db
          .from('skills')
          .insert({
            skill_name: rawName,
            category
          })
          .select('id, skill_name, normalized_name, category')
          .single();

        if (createErr) {
          return formatDbWriteError('studentController', res, 'Failed to register skill', createErr);
        }
        skill = createdSkill;
      }

      const { error: linkErr } = await db
        .from('student_skills')
        .upsert(
          {
            student_id: sp.id,
            skill_id: skill.id,
            proficiency_level: proficiency
          },
          { onConflict: 'student_id,skill_id' }
        );

      if (linkErr) {
        return formatDbWriteError('studentController', res, 'Failed to save student skill', linkErr);
      }

      await auditLog({
        actorProfileId: req.user.id,
        actionType: 'STUDENT_SKILL_UPSERTED',
        entityType: 'student_skills',
        entityId: skill.id,
        newValues: { skill_name: skill.skill_name, proficiency_level: proficiency }
      });

      return res.status(201).json({
        success: true,
        skill: {
          id: skill.id,
          name: skill.skill_name,
          category: skill.category,
          proficiencyLevel: proficiency
        }
      });
    } catch (err) {
      return res.status(500).json({ success: false, error: err.message });
    }
  };

  const deleteStudentSkill = async (req, res) => {
    if (!isConfigured()) return res.status(503).json({ success: false, error: 'Database not configured.' });
    const db = getAdmin();
    const { skillId } = req.params || {};
    if (!skillId) return res.status(400).json({ success: false, error: 'Skill ID is required.' });

    const profRes = await requireStudentProfile(db, req.user.id);
    if (profRes.status !== 200) return res.status(profRes.status).json({ success: false, code: profRes.code, error: profRes.error });

    const { error } = await db
      .from('student_skills')
      .delete()
      .eq('student_id', profRes.studentProfile.id)
      .eq('skill_id', skillId);

    if (error) return res.status(500).json({ success: false, error: error.message });

    await auditLog({
      actorProfileId: req.user.id,
      actionType: 'STUDENT_SKILL_REMOVED',
      entityType: 'student_skills',
      entityId: skillId
    });

    return res.json({ success: true });
  };

  // =========================================================================
  // 2. EXPERIENCES (student_experiences)
  // =========================================================================
  const addStudentExperience = async (req, res) => {
    if (!isConfigured()) return res.status(503).json({ success: false, error: 'Database not configured.' });
    const db = getAdmin();
    const body = req.body || {};

    const experienceType = (body.experienceType || body.experience_type || '').toString().trim().toLowerCase();
    const title = (body.title || '').toString().trim();
    const organizationName = body.organizationName ?? body.organization_name ?? null;
    const description = body.description ? String(body.description).trim() : null;
    const startDate = body.startDate || body.start_date || null;
    const endDate = body.endDate || body.end_date || null;
    const isCurrent = Boolean(body.isCurrent ?? body.is_current);
    const technologies = Array.isArray(body.technologies)
      ? body.technologies.map((t) => String(t).trim()).filter(Boolean)
      : (typeof body.technologies === 'string'
        ? body.technologies.split(',').map((t) => t.trim()).filter(Boolean)
        : []);

    if (!ALLOWED_EXPERIENCE_TYPES.has(experienceType)) {
      return res.status(400).json({ success: false, error: 'Invalid experience type.' });
    }
    if (!title || title.length > 160) {
      return res.status(400).json({ success: false, error: 'Title is required (1-160 characters).' });
    }

    const profRes = await requireStudentProfile(db, req.user.id);
    if (profRes.status !== 200) return res.status(profRes.status).json({ success: false, code: profRes.code, error: profRes.error });

    const { data, error } = await db
      .from('student_experiences')
      .insert({
        student_id: profRes.studentProfile.id,
        experience_type: experienceType,
        title,
        organization_name: organizationName ? String(organizationName).trim() : null,
        description,
        technologies,
        start_date: startDate || null,
        end_date: isCurrent ? null : (endDate || null),
        is_current: isCurrent
      })
      .select()
      .single();

    if (error) return res.status(500).json({ success: false, error: error.message });

    await auditLog({
      actorProfileId: req.user.id,
      actionType: 'STUDENT_EXPERIENCE_ADDED',
      entityType: 'student_experiences',
      entityId: data.id,
      newValues: { experience_type: experienceType, title }
    });

    return res.status(201).json({ success: true, experience: data });
  };

  const deleteStudentExperience = async (req, res) => {
    if (!isConfigured()) return res.status(503).json({ success: false, error: 'Database not configured.' });
    const db = getAdmin();
    const { id } = req.params || {};
    if (!id) return res.status(400).json({ success: false, error: 'Experience ID is required.' });

    const profRes = await requireStudentProfile(db, req.user.id);
    if (profRes.status !== 200) return res.status(profRes.status).json({ success: false, code: profRes.code, error: profRes.error });

    const { error } = await db
      .from('student_experiences')
      .delete()
      .eq('id', id)
      .eq('student_id', profRes.studentProfile.id);

    if (error) return res.status(500).json({ success: false, error: error.message });
    return res.json({ success: true });
  };

  // =========================================================================
  // 3. BACKLOGS (student_backlogs)
  // =========================================================================
  const addStudentBacklog = async (req, res) => {
    if (!isConfigured()) return res.status(503).json({ success: false, error: 'Database not configured.' });
    const db = getAdmin();
    const body = req.body || {};

    const subjectName = (body.subjectName || body.subject_name || '').toString().trim();
    const semester = Number(body.semester);
    const status = (body.status || 'active').toString().trim().toLowerCase();

    if (!subjectName || subjectName.length > 150) {
      return res.status(400).json({ success: false, error: 'Subject name is required.' });
    }
    if (!Number.isInteger(semester) || semester < 1 || semester > 12) {
      return res.status(400).json({ success: false, error: 'Semester must be an integer between 1 and 12.' });
    }
    if (!ALLOWED_BACKLOG_STATUSES.has(status)) {
      return res.status(400).json({ success: false, error: 'Backlog status must be active or cleared.' });
    }

    const profRes = await requireStudentProfile(db, req.user.id);
    if (profRes.status !== 200) return res.status(profRes.status).json({ success: false, code: profRes.code, error: profRes.error });

    const { data, error } = await db
      .from('student_backlogs')
      .insert({
        student_id: profRes.studentProfile.id,
        subject_name: subjectName,
        semester,
        status
      })
      .select()
      .single();

    if (error) return res.status(500).json({ success: false, error: error.message });
    return res.status(201).json({ success: true, backlog: data });
  };

  const updateStudentBacklog = async (req, res) => {
    if (!isConfigured()) return res.status(503).json({ success: false, error: 'Database not configured.' });
    const db = getAdmin();
    const { id } = req.params || {};
    const status = (req.body?.status || '').toString().trim().toLowerCase();
    if (!id || !ALLOWED_BACKLOG_STATUSES.has(status)) {
      return res.status(400).json({ success: false, error: 'Valid backlog ID and status (active/cleared) are required.' });
    }

    const profRes = await requireStudentProfile(db, req.user.id);
    if (profRes.status !== 200) return res.status(profRes.status).json({ success: false, code: profRes.code, error: profRes.error });

    const { data, error } = await db
      .from('student_backlogs')
      .update({ status, updated_at: new Date().toISOString() })
      .eq('id', id)
      .eq('student_id', profRes.studentProfile.id)
      .select()
      .single();

    if (error) return res.status(500).json({ success: false, error: error.message });
    return res.json({ success: true, backlog: data });
  };

  const deleteStudentBacklog = async (req, res) => {
    if (!isConfigured()) return res.status(503).json({ success: false, error: 'Database not configured.' });
    const db = getAdmin();
    const { id } = req.params || {};
    if (!id) return res.status(400).json({ success: false, error: 'Backlog ID is required.' });

    const profRes = await requireStudentProfile(db, req.user.id);
    if (profRes.status !== 200) return res.status(profRes.status).json({ success: false, code: profRes.code, error: profRes.error });

    const { error } = await db
      .from('student_backlogs')
      .delete()
      .eq('id', id)
      .eq('student_id', profRes.studentProfile.id);

    if (error) return res.status(500).json({ success: false, error: error.message });
    return res.json({ success: true });
  };

  // =========================================================================
  // 4. JOB PREFERENCES (student_job_preferences)
  // =========================================================================
  const addStudentPreference = async (req, res) => {
    if (!isConfigured()) return res.status(503).json({ success: false, error: 'Database not configured.' });
    const db = getAdmin();
    const rawPreferenceType = (req.body?.preferenceType || req.body?.preference_type || '').toString().trim().toLowerCase();
    const preferenceType = rawPreferenceType === 'role' ? 'job_role' : rawPreferenceType;
    const preferenceValue = (req.body?.preferenceValue || req.body?.preference_value || '').toString().trim();

    if (!ALLOWED_PREFERENCE_TYPES.has(preferenceType)) {
      return res.status(400).json({ success: false, error: 'Invalid preference type. Allowed values: job_role, location.' });
    }
    if (!preferenceValue || preferenceValue.length > 120) {
      return res.status(400).json({ success: false, error: 'Preference value is required (1-120 characters).' });
    }

    const profRes = await requireStudentProfile(db, req.user.id);
    if (profRes.status !== 200) return res.status(profRes.status).json({ success: false, code: profRes.code, error: profRes.error });

    const { data, error } = await db
      .from('student_job_preferences')
      .insert({
        student_id: profRes.studentProfile.id,
        preference_type: preferenceType,
        preference_value: preferenceValue
      })
      .select()
      .single();

    if (error) return formatDbWriteError('studentController', res, 'Failed to save job preference', error);
    return res.status(201).json({ success: true, preference: data });
  };

  const deleteStudentPreference = async (req, res) => {
    if (!isConfigured()) return res.status(503).json({ success: false, error: 'Database not configured.' });
    const db = getAdmin();
    const { id } = req.params || {};
    if (!id) return res.status(400).json({ success: false, error: 'Preference ID is required.' });

    const profRes = await requireStudentProfile(db, req.user.id);
    if (profRes.status !== 200) return res.status(profRes.status).json({ success: false, code: profRes.code, error: profRes.error });

    const { error } = await db
      .from('student_job_preferences')
      .delete()
      .eq('id', id)
      .eq('student_id', profRes.studentProfile.id);

    if (error) return res.status(500).json({ success: false, error: error.message });
    return res.json({ success: true });
  };

  // =========================================================================
  // 5. RESUMES (Supabase Storage private bucket 'resumes' + public.resumes)
  // =========================================================================
  const uploadStudentResume = async (req, res) => {
    if (!isConfigured()) return res.status(503).json({ success: false, error: 'Database not configured.' });
    const db = getAdmin();
    const { fileName, mimeType, fileBase64 } = req.body || {};

    if (!fileBase64 || typeof fileBase64 !== 'string') {
      return res.status(400).json({ success: false, code: 'FILE_REQUIRED', error: 'Resume file payload is required.' });
    }

    const safeName = sanitizeFilename(fileName);
    const resolvedMime = resolveResumeMimeType(safeName, mimeType);
    if (!resolvedMime) {
      return res.status(400).json({
        success: false,
        code: 'INVALID_FILE_TYPE',
        error: 'Only PDF (.pdf) and Word (.docx) resumes are supported.'
      });
    }
    const resolvedFileType = resolvedMime === 'application/pdf' ? 'pdf' : 'docx';
    const normalizedFileName = safeName.toLowerCase().endsWith(`.${resolvedFileType}`)
      ? safeName
      : `${safeName}.${resolvedFileType}`;

    const cleanedBase64 = fileBase64.includes(',') ? fileBase64.split(',').pop() : fileBase64;
    const buffer = Buffer.from(cleanedBase64, 'base64');
    if (!buffer.length) {
      return res.status(400).json({ success: false, code: 'EMPTY_FILE', error: 'Uploaded resume file is empty.' });
    }
    if (buffer.length > MAX_RESUME_BYTES) {
      return res.status(400).json({
        success: false,
        code: 'FILE_TOO_LARGE',
        error: 'Resume file exceeds the 2 MB storage limit. Please upload a smaller PDF or DOCX.'
      });
    }

    const profRes = await requireStudentProfile(db, req.user.id);
    if (profRes.status !== 200) return res.status(profRes.status).json({ success: false, code: profRes.code, error: profRes.error });
    const sp = profRes.studentProfile;

    const storagePath = `${req.user.id}/${Date.now()}_${normalizedFileName}`;

    try {
      const { error: uploadErr } = await db.storage
        .from(RESUME_BUCKET)
        .upload(storagePath, buffer, {
          contentType: resolvedMime,
          upsert: false
        });

      if (uploadErr) {
        return res.status(500).json({
          success: false,
          code: 'STORAGE_UPLOAD_FAILED',
          error: `Failed to store resume file: ${uploadErr.message}`
        });
      }

      // Optional ML service ATS extraction, falling back to local skill scanner
      let extractedSkills = [];
      let extractedText = null;
      let atsScore = null;
      let mlExtracted = false;

      try {
        const form = new FormData();
        form.append('file', new Blob([buffer], { type: resolvedMime }), normalizedFileName);
        const mlRes = await fetch(`${mlServiceUrl}/api/career/resume`, {
          method: 'POST',
          body: form,
          signal: AbortSignal.timeout(4000)
        });
        if (mlRes.ok) {
          const mlData = await mlRes.json();
          if (Array.isArray(mlData.skills_found)) extractedSkills = mlData.skills_found;
          if (mlData.ats_score != null) atsScore = Number(mlData.ats_score);
          mlExtracted = true;
        }
      } catch {
        // Fallback cleanly when Python ML service is offline
      }

      const fallbackParsed = extractPrintableSkills(buffer);
      if (!mlExtracted) {
        extractedSkills = fallbackParsed.extractedSkills;
        atsScore = fallbackParsed.atsScore;
      }
      extractedText = fallbackParsed.extractedText;

      // Deactivate older active resumes for this student before inserting new active resume
      await db
        .from('resumes')
        .update({ is_active: false, updated_at: new Date().toISOString() })
        .eq('student_id', sp.id)
        .eq('is_active', true);

      const nowIso = new Date().toISOString();
      const { data: resumeRow, error: insertErr } = await db
        .from('resumes')
        .insert({
          student_id: sp.id,
          file_name: normalizedFileName,
          storage_path: storagePath,
          file_type: resolvedFileType,
          file_size_bytes: buffer.length,
          is_active: true,
          extracted_text: extractedText,
          extracted_skills: extractedSkills,
          ats_score: atsScore,
          uploaded_at: nowIso,
          updated_at: nowIso
        })
        .select('id, student_id, file_name, storage_path, file_type, file_size_bytes, is_active, extracted_skills, ats_score, uploaded_at')
        .single();

      if (insertErr) {
        console.error('Resume DB insert failed:', {
          code: insertErr.code,
          message: insertErr.message,
          details: insertErr.details,
          hint: insertErr.hint,
          storagePath
        });
        await db.storage.from(RESUME_BUCKET).remove([storagePath]);
        return res.status(500).json({
          success: false,
          code: 'RESUME_RECORD_FAILED',
          error: `Failed to save resume metadata: ${insertErr.message}`
        });
      }

      await auditLog({
        actorProfileId: req.user.id,
        actionType: 'STUDENT_RESUME_UPLOADED',
        entityType: 'resumes',
        entityId: resumeRow.id,
        newValues: { file_name: normalizedFileName, file_type: resolvedFileType, file_size_bytes: buffer.length, ats_score: atsScore }
      });

      return res.status(201).json({
        success: true,
        resume: resumeRow,
        message: 'Resume uploaded and analyzed successfully.'
      });
    } catch (err) {
      return res.status(500).json({ success: false, error: err.message });
    }
  };

  const getStudentResumes = async (req, res) => {
    if (!isConfigured()) return res.status(503).json({ success: false, error: 'Database not configured.' });
    const db = getAdmin();

    const profRes = await requireStudentProfile(db, req.user.id);
    if (profRes.status !== 200) {
      if (profRes.code === 'ACADEMIC_PROFILE_REQUIRED') return res.json({ success: true, resumes: [] });
      return res.status(profRes.status).json({ success: false, error: profRes.error });
    }

    const { data, error } = await db
      .from('resumes')
      .select('id, file_name, file_type, file_size_bytes, is_active, extracted_skills, ats_score, uploaded_at, updated_at')
      .eq('student_id', profRes.studentProfile.id)
      .order('uploaded_at', { ascending: false });

    if (error) return res.status(500).json({ success: false, error: error.message });
    return res.json({ success: true, resumes: data || [] });
  };

  const getResumeDownloadUrl = async (req, res) => {
    if (!isConfigured()) return res.status(503).json({ success: false, error: 'Database not configured.' });
    const db = getAdmin();
    const { id } = req.params || {};
    if (!id) return res.status(400).json({ success: false, error: 'Resume ID is required.' });

    const profRes = await requireStudentProfile(db, req.user.id);
    if (profRes.status !== 200) return res.status(profRes.status).json({ success: false, error: profRes.error });

    const { data: resume, error } = await db
      .from('resumes')
      .select('id, student_id, file_name, storage_path')
      .eq('id', id)
      .eq('student_id', profRes.studentProfile.id)
      .maybeSingle();

    if (error) return res.status(500).json({ success: false, error: error.message });
    if (!resume) return res.status(404).json({ success: false, error: 'Resume not found.' });

    const { data: signedData, error: signErr } = await db.storage
      .from(RESUME_BUCKET)
      .createSignedUrl(resume.storage_path, 60);

    if (signErr || !signedData?.signedUrl) {
      return res.status(500).json({ success: false, error: signErr?.message || 'Unable to generate download link.' });
    }

    return res.json({ success: true, url: signedData.signedUrl, fileName: resume.file_name });
  };

  const deleteStudentResume = async (req, res) => {
    if (!isConfigured()) return res.status(503).json({ success: false, error: 'Database not configured.' });
    const db = getAdmin();
    const { id } = req.params || {};
    if (!id) return res.status(400).json({ success: false, error: 'Resume ID is required.' });

    const profRes = await requireStudentProfile(db, req.user.id);
    if (profRes.status !== 200) return res.status(profRes.status).json({ success: false, error: profRes.error });

    const { data: resume, error: findErr } = await db
      .from('resumes')
      .select('id, storage_path')
      .eq('id', id)
      .eq('student_id', profRes.studentProfile.id)
      .maybeSingle();

    if (findErr) return res.status(500).json({ success: false, error: findErr.message });
    if (!resume) return res.status(404).json({ success: false, error: 'Resume not found.' });

    await db.storage.from(RESUME_BUCKET).remove([resume.storage_path]);
    const { error: delErr } = await db
      .from('resumes')
      .delete()
      .eq('id', id)
      .eq('student_id', profRes.studentProfile.id);

    if (delErr) return res.status(500).json({ success: false, error: delErr.message });

    await auditLog({
      actorProfileId: req.user.id,
      actionType: 'STUDENT_RESUME_DELETED',
      entityType: 'resumes',
      entityId: id
    });

    return res.json({ success: true });
  };

  // =========================================================================
  // 6. JOBS & APPLICATIONS (jobs, companies, job_skills, job_eligibility_criteria, applications)
  // =========================================================================
  const getStudentJobs = async (req, res) => {
    if (!isConfigured()) return res.status(503).json({ success: false, error: 'Database not configured.' });
    const db = getAdmin();

    try {
      const { data: sp } = await db
        .from('student_profiles')
        .select('id, degree, branch, graduation_year, cgpa, cgpa_scale')
        .eq('student_id', req.user.id)
        .maybeSingle();

      const { data: backlogs } = sp?.id
        ? await db.from('student_backlogs').select('id, status').eq('student_id', sp.id)
        : { data: [] };

      const { data: jobs, error: jobsErr } = await db
        .from('jobs')
        .select('*, companies!inner(id, company_name, industry, website_url, approval_status)')
        .in('status', OPEN_JOB_STATUSES)
        .eq('companies.approval_status', 'approved')
        .order('created_at', { ascending: false });

      if (jobsErr) {
        return res.status(500).json({ success: false, error: `Failed to load jobs: ${jobsErr.message}` });
      }

      if (!jobs || jobs.length === 0) {
        return res.json({ success: true, jobs: [] });
      }

      const jobIds = jobs.map((j) => j.id);
      const [jobSkillsRes, criteriaRes] = await Promise.all([
        db.from('job_skills').select('job_id, skill_id, requirement_type, skills(id, skill_name, category)').in('job_id', jobIds),
        db.from('job_eligibility_criteria').select('*').in('job_id', jobIds)
      ]);

      const skillsByJob = {};
      for (const row of jobSkillsRes.data || []) {
        if (!skillsByJob[row.job_id]) skillsByJob[row.job_id] = [];
        if (row.skills) {
          skillsByJob[row.job_id].push({
            id: row.skills.id,
            name: row.skills.skill_name,
            category: row.skills.category,
            requirementType: row.requirement_type
          });
        }
      }

      const criteriaByJob = {};
      for (const crit of criteriaRes.data || []) {
        if (!criteriaByJob[crit.job_id]) criteriaByJob[crit.job_id] = [];
        criteriaByJob[crit.job_id].push(crit);
      }

      const enriched = jobs.map((job) => {
        const criteria = criteriaByJob[job.id] || [];
        const eligibility = evaluateJobEligibility(criteria, sp, backlogs || []);
        return {
          ...job,
          company_name: job.companies?.company_name || 'Partner Recruiter',
          company_industry: job.companies?.industry || null,
          company_website: job.companies?.website_url || null,
          job_type: job.employment_type || job.work_mode || 'Full-Time Campus Drive',
          salary: formatSalaryRange(job.salary_min, job.salary_max),
          required_skills: skillsByJob[job.id] || [],
          eligibility_criteria: criteria,
          isEligible: eligibility.isEligible,
          eligibilityReasons: eligibility.reasons
        };
      });

      return res.json({ success: true, jobs: enriched });
    } catch (err) {
      return res.status(500).json({ success: false, error: err.message });
    }
  };

  const getStudentApplications = async (req, res) => {
    if (!isConfigured()) return res.status(503).json({ success: false, error: 'Database not configured.' });
    const db = getAdmin();

    const profRes = await requireStudentProfile(db, req.user.id);
    if (profRes.status !== 200) {
      if (profRes.code === 'ACADEMIC_PROFILE_REQUIRED') return res.json({ success: true, applications: [] });
      return res.status(profRes.status).json({ success: false, error: profRes.error });
    }

    const { data, error } = await db
      .from('applications')
      .select('id, student_id, job_id, resume_id, status, applied_at, updated_at, jobs(id, title, location, employment_type, salary_min, salary_max, companies(id, company_name, industry)), resumes(id, file_name)')
      .eq('student_id', profRes.studentProfile.id)
      .order('applied_at', { ascending: false });

    if (error) return res.status(500).json({ success: false, error: error.message });

    const formatted = (data || []).map((app) => ({
      ...app,
      company_name: app.jobs?.companies?.company_name || 'Partner Recruiter'
    }));

    return res.json({ success: true, applications: formatted });
  };

  const applyToJob = async (req, res) => {
    if (!isConfigured()) return res.status(503).json({ success: false, error: 'Database not configured.' });
    const db = getAdmin();
    const { jobId, resumeId } = req.body || {};

    if (!jobId) {
      return res.status(400).json({ success: false, code: 'JOB_ID_REQUIRED', error: 'Job ID is required.' });
    }

    const profRes = await requireStudentProfile(db, req.user.id);
    if (profRes.status !== 200) return res.status(profRes.status).json({ success: false, code: profRes.code, error: profRes.error });
    const sp = profRes.studentProfile;

    try {
      const { data: job, error: jobErr } = await db
        .from('jobs')
        .select('id, title, status, application_deadline, companies!inner(id, company_name, approval_status)')
        .eq('id', jobId)
        .maybeSingle();

      if (jobErr) return res.status(500).json({ success: false, error: jobErr.message });
      if (!job || !OPEN_JOB_STATUSES.includes(String(job.status || '').toLowerCase()) || job.companies?.approval_status !== 'approved') {
        return res.status(404).json({ success: false, code: 'JOB_NOT_AVAILABLE', error: 'This job drive is not open for applications.' });
      }

      if (job.application_deadline && new Date(job.application_deadline).getTime() < Date.now()) {
        return res.status(400).json({ success: false, code: 'DEADLINE_PASSED', error: 'The application deadline for this drive has passed.' });
      }

      const [criteriaRes, backlogsRes, existingAppRes] = await Promise.all([
        db.from('job_eligibility_criteria').select('*').eq('job_id', jobId),
        db.from('student_backlogs').select('id, status').eq('student_id', sp.id),
        db.from('applications').select('id').eq('student_id', sp.id).eq('job_id', jobId).maybeSingle()
      ]);

      if (existingAppRes.data) {
        return res.status(409).json({
          success: false,
          code: 'DUPLICATE_APPLICATION',
          error: 'You have already applied for this opening.'
        });
      }

      const eligibility = evaluateJobEligibility(criteriaRes.data || [], sp, backlogsRes.data || []);
      if (!eligibility.isEligible) {
        return res.status(403).json({
          success: false,
          code: 'INELIGIBLE_FOR_DRIVE',
          error: `You do not meet the eligibility criteria: ${eligibility.reasons.join(' | ')}`
        });
      }

      let resolvedResumeId = null;
      if (resumeId) {
        const { data: ownedResume } = await db
          .from('resumes')
          .select('id')
          .eq('id', resumeId)
          .eq('student_id', sp.id)
          .maybeSingle();
        if (!ownedResume) {
          return res.status(403).json({ success: false, code: 'RESUME_ACCESS_DENIED', error: 'Selected resume does not belong to your account.' });
        }
        resolvedResumeId = ownedResume.id;
      } else {
        const { data: latestResume } = await db
          .from('resumes')
          .select('id')
          .eq('student_id', sp.id)
          .eq('is_active', true)
          .order('uploaded_at', { ascending: false })
          .limit(1)
          .maybeSingle();
        resolvedResumeId = latestResume?.id || null;
      }

      const nowIso = new Date().toISOString();
      const { data: createdApp, error: appErr } = await db
        .from('applications')
        .insert({
          student_id: sp.id,
          job_id: jobId,
          resume_id: resolvedResumeId,
          status: 'Submitted',
          applied_at: nowIso,
          updated_at: nowIso
        })
        .select()
        .single();

      if (appErr) {
        if (appErr.code === '23505') {
          return res.status(409).json({
            success: false,
            code: 'DUPLICATE_APPLICATION',
            error: 'You have already applied for this opening.'
          });
        }
        return res.status(500).json({ success: false, error: appErr.message });
      }

      await db.from('application_status_history').insert({
        application_id: createdApp.id,
        previous_status: null,
        new_status: 'Submitted',
        changed_by_profile_id: req.user.id,
        change_note: 'Initial application submitted by student',
        changed_at: nowIso
      });

      await auditLog({
        actorProfileId: req.user.id,
        actionType: 'APPLICATION_SUBMITTED',
        entityType: 'applications',
        entityId: createdApp.id,
        newValues: { job_id: jobId, resume_id: resolvedResumeId, status: 'Submitted' }
      });

      return res.status(201).json({ success: true, application: createdApp });
    } catch (err) {
      return res.status(500).json({ success: false, error: err.message });
    }
  };

  return {
    addStudentSkill,
    deleteStudentSkill,
    addStudentExperience,
    deleteStudentExperience,
    addStudentBacklog,
    updateStudentBacklog,
    deleteStudentBacklog,
    addStudentPreference,
    deleteStudentPreference,
    uploadStudentResume,
    getStudentResumes,
    getResumeDownloadUrl,
    deleteStudentResume,
    getStudentJobs,
    getStudentApplications,
    applyToJob
  };
};

const defaultStudentController = createStudentController();

export const addStudentSkill = defaultStudentController.addStudentSkill;
export const deleteStudentSkill = defaultStudentController.deleteStudentSkill;
export const addStudentExperience = defaultStudentController.addStudentExperience;
export const deleteStudentExperience = defaultStudentController.deleteStudentExperience;
export const addStudentBacklog = defaultStudentController.addStudentBacklog;
export const updateStudentBacklog = defaultStudentController.updateStudentBacklog;
export const deleteStudentBacklog = defaultStudentController.deleteStudentBacklog;
export const addStudentPreference = defaultStudentController.addStudentPreference;
export const deleteStudentPreference = defaultStudentController.deleteStudentPreference;
export const uploadStudentResume = defaultStudentController.uploadStudentResume;
export const getStudentResumes = defaultStudentController.getStudentResumes;
export const getResumeDownloadUrl = defaultStudentController.getResumeDownloadUrl;
export const deleteStudentResume = defaultStudentController.deleteStudentResume;
export const getStudentJobs = defaultStudentController.getStudentJobs;
export const getStudentApplications = defaultStudentController.getStudentApplications;
export const applyToJob = defaultStudentController.applyToJob;
