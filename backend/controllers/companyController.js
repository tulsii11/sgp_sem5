import { getSupabaseAdmin, isSupabaseConfigured } from '../lib/supabaseAdmin.js';
import { logAuditEvent } from '../lib/auditLogger.js';
import { formatDbWriteError, getAuthEmailsMap } from '../lib/dbErrorHelper.js';
import { dispatchNotifications } from '../lib/notificationService.js';
import {
  buildJobWritePayload,
  formatSalaryDisplay,
  syncJobEligibilityCriteria,
  syncJobSkills
} from '../lib/jobHelpers.js';

const RESUME_BUCKET = 'resumes';
const ALLOWED_APPLICATION_STATUSES = new Set([
  'Submitted',
  'Under Review',
  'Shortlisted',
  'Interview Scheduled',
  'Offered',
  'Selected',
  'Rejected'
]);
const ALLOWED_INTERVIEW_MODES = new Set(['online', 'in_person', 'onsite', 'phone', 'virtual', 'hybrid']);
const ALLOWED_INTERVIEW_STATUSES = new Set(['scheduled', 'completed', 'cancelled', 'rescheduled']);

const requireCompanyContext = (req, res) => {
  if (!req.user?.company?.id) {
    res.status(403).json({
      success: false,
      code: 'COMPANY_PROFILE_MISSING',
      error: 'Company profile record not found for this account.'
    });
    return null;
  }
  return req.user.company;
};

const loadOwnedJobRelations = async (db, jobIds = []) => {
  if (!jobIds.length) {
    return { skillsByJob: {}, criteriaByJob: {}, appCountsByJob: {} };
  }

  const [jobSkillsRes, criteriaRes, appsRes] = await Promise.all([
    db.from('job_skills').select('job_id, skill_id, requirement_type, skills(id, skill_name, category)').in('job_id', jobIds),
    db.from('job_eligibility_criteria').select('*').in('job_id', jobIds),
    db.from('applications').select('job_id').in('job_id', jobIds)
  ]);

  const skillsByJob = {};
  for (const row of jobSkillsRes.data || []) {
    if (!skillsByJob[row.job_id]) skillsByJob[row.job_id] = [];
    if (row.skills) {
      skillsByJob[row.job_id].push({
        id: row.skills.id,
        name: row.skills.skill_name,
        skill_name: row.skills.skill_name,
        category: row.skills.category,
        requirement_type: row.requirement_type
      });
    }
  }

  const criteriaByJob = {};
  for (const crit of criteriaRes.data || []) {
    if (!criteriaByJob[crit.job_id]) criteriaByJob[crit.job_id] = [];
    criteriaByJob[crit.job_id].push(crit);
  }

  const appCountsByJob = {};
  for (const app of appsRes.data || []) {
    appCountsByJob[app.job_id] = (appCountsByJob[app.job_id] || 0) + 1;
  }

  return { skillsByJob, criteriaByJob, appCountsByJob };
};

const formatJobForResponse = (job, { skillsByJob, criteriaByJob, appCountsByJob }) => ({
  ...job,
  job_type: job.employment_type || 'full_time',
  salary: formatSalaryDisplay(job.salary_min, job.salary_max),
  required_skills: skillsByJob[job.id] || [],
  eligibility_criteria: criteriaByJob[job.id] || [],
  applications_count: appCountsByJob[job.id] || 0
});

export const createCompanyController = ({
  getAdmin = getSupabaseAdmin,
  isConfigured = isSupabaseConfigured,
  auditLog = logAuditEvent
} = {}) => {
  const getAvailableSkills = async (_req, res) => {
    if (!isConfigured()) return res.status(503).json({ success: false, error: 'Database not configured.' });
    const db = getAdmin();

    const { data, error } = await db
      .from('skills')
      .select('id, skill_name, normalized_name, category')
      .order('skill_name', { ascending: true });

    if (error) {
      return formatDbWriteError('companyController', res, 'Failed to load skills catalog', error);
    }

    const skills = (data || []).map((row) => ({
      id: row.id,
      name: row.skill_name,
      skill_name: row.skill_name,
      normalized_name: row.normalized_name,
      category: row.category
    }));

    return res.json({ success: true, skills });
  };

  const createSkillCatalogEntry = async (req, res) => {
    if (!isConfigured()) return res.status(503).json({ success: false, error: 'Database not configured.' });
    const db = getAdmin();

    const rawName = (req.body?.skillName || req.body?.skill_name || req.body?.name || '').toString().trim();
    const rawCat = (req.body?.category || 'technical').toString().trim().toLowerCase();
    const category = rawCat === 'soft' ? 'soft_skill' : rawCat;

    if (!rawName || rawName.length > 80) {
      return res.status(400).json({ success: false, error: 'Skill name must be 1-80 characters.' });
    }

    const normalized = rawName.toLowerCase();
    const { data: existing } = await db
      .from('skills')
      .select('id, skill_name, normalized_name, category')
      .eq('normalized_name', normalized)
      .maybeSingle();

    if (existing) {
      return res.json({
        success: true,
        skill: {
          ...existing,
          name: existing.skill_name
        }
      });
    }

    const { data: created, error } = await db
      .from('skills')
      .insert({ skill_name: rawName, category })
      .select('id, skill_name, normalized_name, category')
      .single();

    if (error) {
      return formatDbWriteError('companyController', res, 'Failed to register skill', error);
    }

    return res.status(201).json({
      success: true,
      skill: {
        ...created,
        name: created.skill_name
      }
    });
  };

  const getCompanyProfile = async (req, res) => {
    if (!isConfigured()) return res.status(503).json({ success: false, error: 'Database not configured.' });
    const companyCtx = requireCompanyContext(req, res);
    if (!companyCtx) return undefined;

    const db = getAdmin();
    const [companyRes, profileRes] = await Promise.all([
      db.from('companies').select('*').eq('id', companyCtx.id).maybeSingle(),
      db.from('profiles').select('id, role, full_name, account_status, created_at, updated_at').eq('id', req.user.id).maybeSingle()
    ]);

    if (companyRes.error) {
      return formatDbWriteError('companyController', res, 'Failed to load company profile', companyRes.error);
    }
    if (!companyRes.data) {
      return res.status(404).json({ success: false, code: 'COMPANY_PROFILE_MISSING', error: 'Company record not found.' });
    }

    return res.json({
      success: true,
      profile: {
        ...(profileRes.data || { id: req.user.id, role: req.user.role, full_name: req.user.fullName }),
        email: req.user.email || null
      },
      company: companyRes.data
    });
  };

  const updateCompanyProfile = async (req, res) => {
    if (!isConfigured()) return res.status(503).json({ success: false, error: 'Database not configured.' });
    const companyCtx = requireCompanyContext(req, res);
    if (!companyCtx) return undefined;

    const db = getAdmin();
    const body = req.body || {};

    const companyName = (body.company_name ?? body.companyName ?? '').toString().trim();
    if (!companyName || companyName.length > 200) {
      return res.status(400).json({ success: false, error: 'Company name is required (1-200 characters).' });
    }

    const description = body.description !== undefined ? (body.description || '').toString().trim() || null : undefined;
    const websiteUrl =
      body.website_url !== undefined || body.website !== undefined
        ? (body.website_url ?? body.website ?? '').toString().trim() || null
        : undefined;
    const industry = body.industry !== undefined ? (body.industry || '').toString().trim() || null : undefined;
    const fullName =
      body.full_name !== undefined || body.fullName !== undefined
        ? (body.full_name ?? body.fullName ?? '').toString().trim()
        : undefined;

    if (websiteUrl) {
      try {
        const parsed = new URL(websiteUrl);
        if (!['http:', 'https:'].includes(parsed.protocol)) {
          return res.status(400).json({ success: false, error: 'Website URL must use http or https.' });
        }
      } catch {
        return res.status(400).json({ success: false, error: 'Please enter a valid website URL (including https://).' });
      }
    }

    const companyPatch = {
      company_name: companyName,
      ...(description !== undefined ? { description } : {}),
      ...(websiteUrl !== undefined ? { website_url: websiteUrl } : {}),
      ...(industry !== undefined ? { industry } : {})
    };

    const { data: updatedCompany, error: compErr } = await db
      .from('companies')
      .update(companyPatch)
      .eq('id', companyCtx.id)
      .select()
      .single();

    if (compErr) {
      return formatDbWriteError('companyController', res, 'Failed to update company profile', compErr);
    }

    let updatedProfile = null;
    if (fullName !== undefined && fullName.length > 0) {
      const { data: profData, error: profErr } = await db
        .from('profiles')
        .update({ full_name: fullName })
        .eq('id', req.user.id)
        .select('id, role, full_name, account_status')
        .single();

      if (profErr) {
        return formatDbWriteError('companyController', res, 'Failed to update recruiter contact name', profErr);
      }
      updatedProfile = profData;
    }

    await auditLog({
      actorProfileId: req.user.id,
      actionType: 'COMPANY_PROFILE_UPDATED',
      entityType: 'companies',
      entityId: companyCtx.id,
      newValues: { companyPatch, fullName }
    });

    return res.json({
      success: true,
      company: updatedCompany,
      profile: updatedProfile ? { ...updatedProfile, email: req.user.email || null } : undefined
    });
  };

  const getCompanyJobs = async (req, res) => {
    if (!isConfigured()) return res.status(503).json({ success: false, error: 'Database not configured.' });
    const companyCtx = requireCompanyContext(req, res);
    if (!companyCtx) return undefined;

    const db = getAdmin();
    const { data: jobs, error } = await db
      .from('jobs')
      .select('*')
      .eq('company_id', companyCtx.id)
      .order('created_at', { ascending: false });

    if (error) {
      return formatDbWriteError('companyController', res, 'Failed to fetch company jobs', error);
    }

    if (!jobs || jobs.length === 0) {
      return res.json({ success: true, jobs: [] });
    }

    const relations = await loadOwnedJobRelations(db, jobs.map((j) => j.id));
    return res.json({
      success: true,
      jobs: jobs.map((j) => formatJobForResponse(j, relations))
    });
  };

  const getCompanyJobById = async (req, res) => {
    if (!isConfigured()) return res.status(503).json({ success: false, error: 'Database not configured.' });
    const companyCtx = requireCompanyContext(req, res);
    if (!companyCtx) return undefined;

    const { id } = req.params || {};
    if (!id) return res.status(400).json({ success: false, error: 'Job ID is required.' });

    const db = getAdmin();
    const { data: job, error } = await db
      .from('jobs')
      .select('*')
      .eq('id', id)
      .eq('company_id', companyCtx.id)
      .maybeSingle();

    if (error) return formatDbWriteError('companyController', res, 'Failed to fetch job details', error);
    if (!job) return res.status(404).json({ success: false, error: 'Job posting not found.' });

    const relations = await loadOwnedJobRelations(db, [job.id]);
    return res.json({
      success: true,
      job: formatJobForResponse(job, relations)
    });
  };

  const createCompanyJob = async (req, res) => {
    if (!isConfigured()) return res.status(503).json({ success: false, error: 'Database not configured.' });
    const companyCtx = requireCompanyContext(req, res);
    if (!companyCtx) return undefined;

    const { isValid, errors, payload } = buildJobWritePayload(req.body || {}, { isUpdate: false });
    if (!isValid) {
      return res.status(400).json({ success: false, error: errors[0], errors });
    }

    const db = getAdmin();
    const { data: createdJob, error: jobErr } = await db
      .from('jobs')
      .insert({
        company_id: companyCtx.id,
        ...payload
      })
      .select()
      .single();

    if (jobErr) {
      return formatDbWriteError('companyController', res, 'Failed to create job posting', jobErr);
    }

    const { skillIds, skills, eligibilityCriteria, criteria } = req.body || {};
    const skillSync = await syncJobSkills(db, createdJob.id, { skillIds, skills, replace: false });
    if (!skillSync.ok) {
      return formatDbWriteError('companyController', res, 'Job created, but failed to attach required skills', skillSync.error);
    }

    const criteriaPayload = eligibilityCriteria ?? criteria;
    if (criteriaPayload) {
      const critSync = await syncJobEligibilityCriteria(db, createdJob.id, criteriaPayload, { replace: false });
      if (!critSync.ok) {
        return formatDbWriteError('companyController', res, 'Job created, but failed to save eligibility criteria', critSync.error);
      }
    }

    await auditLog({
      actorProfileId: req.user.id,
      actionType: 'COMPANY_JOB_CREATED',
      entityType: 'jobs',
      entityId: createdJob.id,
      newValues: { title: createdJob.title, status: createdJob.status }
    });

    const relations = await loadOwnedJobRelations(db, [createdJob.id]);
    return res.status(201).json({
      success: true,
      job: formatJobForResponse(createdJob, relations)
    });
  };

  const updateCompanyJob = async (req, res) => {
    if (!isConfigured()) return res.status(503).json({ success: false, error: 'Database not configured.' });
    const companyCtx = requireCompanyContext(req, res);
    if (!companyCtx) return undefined;

    const { id } = req.params || {};
    if (!id) return res.status(400).json({ success: false, error: 'Job ID is required.' });

    const db = getAdmin();
    const { data: existingJob, error: findErr } = await db
      .from('jobs')
      .select('id, company_id, status')
      .eq('id', id)
      .eq('company_id', companyCtx.id)
      .maybeSingle();

    if (findErr) return formatDbWriteError('companyController', res, 'Failed to verify job ownership', findErr);
    if (!existingJob) return res.status(404).json({ success: false, error: 'Job posting not found.' });

    const { isValid, errors, payload } = buildJobWritePayload(req.body || {}, { isUpdate: true });
    if (!isValid) {
      return res.status(400).json({ success: false, error: errors[0], errors });
    }

    let updatedJob = existingJob;
    if (Object.keys(payload).length > 0) {
      const { data, error: updErr } = await db
        .from('jobs')
        .update(payload)
        .eq('id', id)
        .eq('company_id', companyCtx.id)
        .select()
        .single();

      if (updErr) {
        return formatDbWriteError('companyController', res, 'Failed to update job posting', updErr);
      }
      updatedJob = data;
    }

    const { skillIds, skills, eligibilityCriteria, criteria } = req.body || {};
    if (skillIds !== undefined || skills !== undefined) {
      const skillSync = await syncJobSkills(db, id, { skillIds, skills, replace: true });
      if (!skillSync.ok) {
        return formatDbWriteError('companyController', res, 'Failed to update job skills', skillSync.error);
      }
    }

    const criteriaPayload = eligibilityCriteria !== undefined ? eligibilityCriteria : criteria;
    if (criteriaPayload !== undefined) {
      const critSync = await syncJobEligibilityCriteria(db, id, criteriaPayload, { replace: true });
      if (!critSync.ok) {
        return formatDbWriteError('companyController', res, 'Failed to update job eligibility criteria', critSync.error);
      }
    }

    await auditLog({
      actorProfileId: req.user.id,
      actionType: 'COMPANY_JOB_UPDATED',
      entityType: 'jobs',
      entityId: id,
      newValues: payload
    });

    const relations = await loadOwnedJobRelations(db, [id]);
    return res.json({
      success: true,
      job: formatJobForResponse(updatedJob, relations)
    });
  };

  const deleteCompanyJob = async (req, res) => {
    if (!isConfigured()) return res.status(503).json({ success: false, error: 'Database not configured.' });
    const companyCtx = requireCompanyContext(req, res);
    if (!companyCtx) return undefined;

    const { id } = req.params || {};
    if (!id) return res.status(400).json({ success: false, error: 'Job ID is required.' });

    const db = getAdmin();
    const { data: existingJob, error: findErr } = await db
      .from('jobs')
      .select('id, title')
      .eq('id', id)
      .eq('company_id', companyCtx.id)
      .maybeSingle();

    if (findErr) return formatDbWriteError('companyController', res, 'Failed to locate job', findErr);
    if (!existingJob) return res.status(404).json({ success: false, error: 'Job posting not found.' });

    const { data: existingApps } = await db
      .from('applications')
      .select('id')
      .eq('job_id', id)
      .limit(1);

    if (existingApps && existingApps.length > 0) {
      return res.status(409).json({
        success: false,
        code: 'JOB_HAS_APPLICATIONS',
        error: 'This drive already has student applications. Mark its status as closed instead of deleting it.'
      });
    }

    await Promise.all([
      db.from('job_skills').delete().eq('job_id', id),
      db.from('job_eligibility_criteria').delete().eq('job_id', id)
    ]);

    const { error: delErr } = await db
      .from('jobs')
      .delete()
      .eq('id', id)
      .eq('company_id', companyCtx.id);

    if (delErr) {
      return formatDbWriteError('companyController', res, 'Failed to delete job posting', delErr);
    }

    await auditLog({
      actorProfileId: req.user.id,
      actionType: 'COMPANY_JOB_DELETED',
      entityType: 'jobs',
      entityId: id,
      oldValues: { title: existingJob.title }
    });

    return res.json({ success: true });
  };

  const getCompanyApplicants = async (req, res) => {
    if (!isConfigured()) return res.status(503).json({ success: false, error: 'Database not configured.' });
    const companyCtx = requireCompanyContext(req, res);
    if (!companyCtx) return undefined;

    const db = getAdmin();
    const jobIdFilter = req.query?.jobId;
    const statusFilter = req.query?.status;

    let jobsQuery = db
      .from('jobs')
      .select('id, title, location, work_mode, employment_type, salary_min, salary_max, status')
      .eq('company_id', companyCtx.id);

    if (jobIdFilter && jobIdFilter !== 'all') {
      jobsQuery = jobsQuery.eq('id', jobIdFilter);
    }

    const { data: companyJobs, error: jobsErr } = await jobsQuery;
    if (jobsErr) return formatDbWriteError('companyController', res, 'Failed to load company jobs', jobsErr);
    if (!companyJobs || companyJobs.length === 0) {
      return res.json({ success: true, applicants: [] });
    }

    const jobMap = {};
    for (const j of companyJobs) {
      jobMap[j.id] = {
        ...j,
        job_type: j.employment_type || 'full_time',
        salary: formatSalaryDisplay(j.salary_min, j.salary_max)
      };
    }

    const jobIds = companyJobs.map((j) => j.id);
    let appsQuery = db
      .from('applications')
      .select('id, student_id, job_id, resume_id, status, applied_at, updated_at, resumes(id, file_name, file_type, ats_score, extracted_skills)')
      .in('job_id', jobIds)
      .order('applied_at', { ascending: false });

    if (statusFilter && statusFilter !== 'all') {
      appsQuery = appsQuery.eq('status', statusFilter);
    }

    const { data: applications, error: appsErr } = await appsQuery;
    if (appsErr) return formatDbWriteError('companyController', res, 'Failed to fetch applications', appsErr);
    if (!applications || applications.length === 0) {
      return res.json({ success: true, applicants: [] });
    }

    const studentProfileIds = [...new Set(applications.map((a) => a.student_id).filter(Boolean))];
    const applicationIds = applications.map((a) => a.id);

    const [
      spRes,
      skillsRes,
      expRes,
      backlogsRes,
      prefsRes,
      interviewsRes,
      historyRes
    ] = await Promise.all([
      db.from('student_profiles').select('id, student_id, college_name, degree, branch, graduation_year, cgpa, cgpa_scale').in('id', studentProfileIds),
      db.from('student_skills').select('student_id, proficiency_level, skills(id, skill_name, category)').in('student_id', studentProfileIds),
      db.from('student_experiences').select('id, student_id, experience_type, title, organization_name, description, technologies, start_date, end_date, is_current').in('student_id', studentProfileIds),
      db.from('student_backlogs').select('id, student_id, subject_name, semester, status').in('student_id', studentProfileIds),
      db.from('student_job_preferences').select('id, student_id, preference_type, preference_value').in('student_id', studentProfileIds),
      db.from('interviews').select('*').in('application_id', applicationIds).order('scheduled_at', { ascending: true }),
      db.from('application_status_history').select('*').in('application_id', applicationIds).order('changed_at', { ascending: false })
    ]);

    const authUserIds = [...new Set((spRes.data || []).map((sp) => sp.student_id).filter(Boolean))];
    const [profilesRes, emailsMap] = await Promise.all([
      authUserIds.length > 0
        ? db.from('profiles').select('id, full_name, account_status').in('id', authUserIds)
        : Promise.resolve({ data: [] }),
      getAuthEmailsMap(db, authUserIds)
    ]);

    const profileMap = {};
    for (const p of profilesRes.data || []) {
      profileMap[p.id] = p;
    }

    const studentMap = {};
    for (const sp of spRes.data || []) {
      const p = profileMap[sp.student_id] || {};
      studentMap[sp.id] = {
        ...sp,
        university: sp.college_name,
        user: {
          id: sp.student_id,
          full_name: p.full_name || 'Student Candidate',
          email: emailsMap[sp.student_id] || null,
          account_status: p.account_status || 'active'
        }
      };
    }

    const interviewsByApp = {};
    for (const iv of interviewsRes.data || []) {
      if (!interviewsByApp[iv.application_id]) interviewsByApp[iv.application_id] = [];
      interviewsByApp[iv.application_id].push(iv);
    }

    const historyByApp = {};
    for (const h of historyRes.data || []) {
      if (!historyByApp[h.application_id]) historyByApp[h.application_id] = [];
      historyByApp[h.application_id].push(h);
    }

    const applicants = applications.map((app) => {
      const sId = app.student_id;
      const baseStudent = studentMap[sId] || { id: sId, user: { full_name: 'Student Candidate' } };
      const allSkills = (skillsRes.data || [])
        .filter((sk) => sk.student_id === sId)
        .map((sk) => ({
          proficiency_level: sk.proficiency_level,
          skills: sk.skills ? { ...sk.skills, name: sk.skills.skill_name } : null
        }));
      const allExps = (expRes.data || []).filter((ex) => ex.student_id === sId);
      const allBacklogs = (backlogsRes.data || []).filter((b) => b.student_id === sId);
      const activeBacklogs = allBacklogs.filter((b) => b.status === 'active');
      const allPrefs = (prefsRes.data || []).filter((pr) => pr.student_id === sId);

      const projects = allExps
        .filter((e) => e.experience_type === 'project' || e.experience_type === 'research')
        .map((e) => ({
          ...e,
          technologies: Array.isArray(e.technologies) ? e.technologies.join(', ') : e.technologies
        }));
      const internships = allExps
        .filter((e) => e.experience_type === 'internship' || e.experience_type === 'work')
        .map((e) => ({
          ...e,
          role: e.title,
          company_name: e.organization_name || 'Partner Organization'
        }));
      const certifications = allExps
        .filter((e) => e.experience_type === 'certification')
        .map((e) => ({
          ...e,
          name: e.title,
          issuer: e.organization_name || 'Verified Issuer'
        }));

      const preferredRoles = allPrefs
        .filter((p) => p.preference_type === 'job_role')
        .map((p) => p.preference_value);
      const preferredLocations = allPrefs
        .filter((p) => p.preference_type === 'location')
        .map((p) => p.preference_value);

      return {
        application_id: app.id,
        id: app.id,
        job_id: app.job_id,
        student_id: app.student_id,
        resume_id: app.resume_id,
        resume: app.resumes || null,
        status: app.status || 'Submitted',
        applied_at: app.applied_at,
        updated_at: app.updated_at,
        job: jobMap[app.job_id] || null,
        interviews: interviewsByApp[app.id] || [],
        status_history: historyByApp[app.id] || [],
        student: {
          ...baseStudent,
          backlogs: activeBacklogs.length,
          backlog_records: allBacklogs,
          skills: allSkills,
          experiences: allExps,
          projects,
          internships,
          certifications,
          achievements: [],
          preferred_roles: preferredRoles,
          preferred_locations: preferredLocations
        }
      };
    });

    return res.json({ success: true, applicants });
  };

  const verifyOwnedApplication = async (db, applicationId, companyId) => {
    const { data: app, error } = await db
      .from('applications')
      .select('id, student_id, job_id, status, jobs!inner(id, title, company_id)')
      .eq('id', applicationId)
      .maybeSingle();

    if (error) return { status: 500, error: error.message };
    if (!app || app.jobs?.company_id !== companyId) {
      return { status: 404, error: 'Application not found for your company.' };
    }
    return { status: 200, application: app };
  };

  const updateApplicationStatus = async (req, res) => {
    if (!isConfigured()) return res.status(503).json({ success: false, error: 'Database not configured.' });
    const companyCtx = requireCompanyContext(req, res);
    if (!companyCtx) return undefined;

    const { id } = req.params || {};
    const newStatus = (req.body?.status || '').toString().trim();
    const changeNote = (req.body?.note || req.body?.changeNote || '').toString().trim() || null;

    if (!id) return res.status(400).json({ success: false, error: 'Application ID is required.' });
    if (!ALLOWED_APPLICATION_STATUSES.has(newStatus)) {
      return res.status(400).json({
        success: false,
        error: `Invalid status. Allowed: ${[...ALLOWED_APPLICATION_STATUSES].join(', ')}.`
      });
    }

    const db = getAdmin();
    const check = await verifyOwnedApplication(db, id, companyCtx.id);
    if (check.status !== 200) {
      return res.status(check.status).json({ success: false, error: check.error });
    }

    const app = check.application;
    const previousStatus = app.status;

    const { data: updated, error: updErr } = await db
      .from('applications')
      .update({ status: newStatus })
      .eq('id', id)
      .select()
      .single();

    if (updErr) {
      return formatDbWriteError('companyController', res, 'Failed to update application status', updErr);
    }

    await db.from('application_status_history').insert({
      application_id: id,
      previous_status: previousStatus,
      new_status: newStatus,
      changed_by_profile_id: req.user.id,
      change_note: changeNote || `Updated by ${companyCtx.company_name}`
    });

    // Notify student best-effort
    const { data: sp } = await db
      .from('student_profiles')
      .select('student_id')
      .eq('id', app.student_id)
      .maybeSingle();

    if (sp?.student_id) {
      await dispatchNotifications(db, {
        recipientProfileIds: [sp.student_id],
        notificationType: 'application_status',
        title: `Application ${newStatus}: ${app.jobs?.title || 'Campus Role'}`,
        message: `${companyCtx.company_name} updated your application status from ${previousStatus} to ${newStatus}.${changeNote ? ` Note: ${changeNote}` : ''}`,
        relatedEntityType: 'applications',
        relatedEntityId: id
      });
    }

    await auditLog({
      actorProfileId: req.user.id,
      actionType: 'APPLICATION_STATUS_UPDATED',
      entityType: 'applications',
      entityId: id,
      oldValues: { status: previousStatus },
      newValues: { status: newStatus, changeNote }
    });

    return res.json({ success: true, application: updated });
  };

  const scheduleApplicationInterview = async (req, res) => {
    if (!isConfigured()) return res.status(503).json({ success: false, error: 'Database not configured.' });
    const companyCtx = requireCompanyContext(req, res);
    if (!companyCtx) return undefined;

    const { id } = req.params || {};
    const body = req.body || {};
    const roundName = (body.roundName || body.round_name || '').toString().trim();
    const rawMode = (body.interviewMode || body.interview_mode || 'online').toString().trim().toLowerCase();
    const scheduledAtRaw = body.scheduledAt || body.scheduled_at;
    const meetingLink = (body.meetingLink || body.meeting_link || '').toString().trim() || null;
    const venue = (body.venue || '').toString().trim() || null;
    const instructions = (body.instructions || '').toString().trim() || null;

    if (!id) return res.status(400).json({ success: false, error: 'Application ID is required.' });
    if (!roundName || roundName.length > 120) {
      return res.status(400).json({ success: false, error: 'Interview round name is required.' });
    }
    if (!ALLOWED_INTERVIEW_MODES.has(rawMode)) {
      return res.status(400).json({ success: false, error: 'Invalid interview mode.' });
    }
    const scheduledDate = scheduledAtRaw ? new Date(scheduledAtRaw) : null;
    if (!scheduledDate || Number.isNaN(scheduledDate.getTime())) {
      return res.status(400).json({ success: false, error: 'Valid scheduled date & time is required.' });
    }

    const db = getAdmin();
    const check = await verifyOwnedApplication(db, id, companyCtx.id);
    if (check.status !== 200) {
      return res.status(check.status).json({ success: false, error: check.error });
    }
    const app = check.application;

    const { data: interview, error: ivErr } = await db
      .from('interviews')
      .insert({
        application_id: id,
        round_name: roundName,
        interview_mode: rawMode,
        scheduled_at: scheduledDate.toISOString(),
        meeting_link: meetingLink,
        venue,
        instructions,
        status: 'scheduled'
      })
      .select()
      .single();

    if (ivErr) {
      return formatDbWriteError('companyController', res, 'Failed to schedule interview', ivErr);
    }

    if (app.status !== 'Interview Scheduled') {
      await db.from('applications').update({ status: 'Interview Scheduled' }).eq('id', id);
      await db.from('application_status_history').insert({
        application_id: id,
        previous_status: app.status,
        new_status: 'Interview Scheduled',
        changed_by_profile_id: req.user.id,
        change_note: `${roundName} scheduled for ${scheduledDate.toISOString()}`
      });
    }

    const { data: sp } = await db
      .from('student_profiles')
      .select('student_id')
      .eq('id', app.student_id)
      .maybeSingle();

    if (sp?.student_id) {
      const detailParts = [
        `${companyCtx.company_name} scheduled your ${roundName} (${rawMode}) on ${scheduledDate.toLocaleString()}.`
      ];
      if (meetingLink) detailParts.push(`Meeting Link: ${meetingLink}`);
      if (venue) detailParts.push(`Venue: ${venue}`);
      if (instructions) detailParts.push(`Instructions: ${instructions}`);

      await dispatchNotifications(db, {
        recipientProfileIds: [sp.student_id],
        notificationType: 'interview_scheduled',
        title: `Interview Scheduled: ${app.jobs?.title || 'Campus Drive'} (${roundName})`,
        message: detailParts.join(' | '),
        relatedEntityType: 'interviews',
        relatedEntityId: interview.id
      });
    }

    await auditLog({
      actorProfileId: req.user.id,
      actionType: 'INTERVIEW_SCHEDULED',
      entityType: 'interviews',
      entityId: interview.id,
      newValues: { applicationId: id, roundName, interviewMode: rawMode, scheduledAt: interview.scheduled_at }
    });

    return res.status(201).json({ success: true, interview });
  };

  const updateInterviewStatus = async (req, res) => {
    if (!isConfigured()) return res.status(503).json({ success: false, error: 'Database not configured.' });
    const companyCtx = requireCompanyContext(req, res);
    if (!companyCtx) return undefined;

    const { id } = req.params || {};
    const status = (req.body?.status || '').toString().trim().toLowerCase();
    if (!id) return res.status(400).json({ success: false, error: 'Interview ID is required.' });
    if (!ALLOWED_INTERVIEW_STATUSES.has(status)) {
      return res.status(400).json({ success: false, error: 'Invalid interview status.' });
    }

    const db = getAdmin();
    const { data: interview, error: findErr } = await db
      .from('interviews')
      .select('id, application_id, applications!inner(id, jobs!inner(company_id))')
      .eq('id', id)
      .maybeSingle();

    if (findErr) return formatDbWriteError('companyController', res, 'Failed to locate interview', findErr);
    if (!interview || interview.applications?.jobs?.company_id !== companyCtx.id) {
      return res.status(404).json({ success: false, error: 'Interview not found for your company.' });
    }

    const { data: updated, error: updErr } = await db
      .from('interviews')
      .update({ status })
      .eq('id', id)
      .select()
      .single();

    if (updErr) {
      return formatDbWriteError('companyController', res, 'Failed to update interview status', updErr);
    }

    return res.json({ success: true, interview: updated });
  };

  const getApplicantResumeDownloadUrl = async (req, res) => {
    if (!isConfigured()) return res.status(503).json({ success: false, error: 'Database not configured.' });
    const companyCtx = requireCompanyContext(req, res);
    if (!companyCtx) return undefined;

    const { id: resumeId } = req.params || {};
    if (!resumeId) return res.status(400).json({ success: false, error: 'Resume ID is required.' });

    const db = getAdmin();
    const { data: resume, error: resErr } = await db
      .from('resumes')
      .select('id, student_id, file_name, storage_path')
      .eq('id', resumeId)
      .maybeSingle();

    if (resErr) return formatDbWriteError('companyController', res, 'Failed to find resume', resErr);
    if (!resume) return res.status(404).json({ success: false, error: 'Resume not found.' });

    // Confirm this student applied to at least one job belonging to this company
    const { data: matchingApp } = await db
      .from('applications')
      .select('id, jobs!inner(company_id)')
      .eq('student_id', resume.student_id)
      .eq('jobs.company_id', companyCtx.id)
      .limit(1)
      .maybeSingle();

    if (!matchingApp) {
      return res.status(403).json({ success: false, error: 'Forbidden: Resume does not belong to an applicant of your company.' });
    }

    const { data: signed, error: signErr } = await db.storage
      .from(RESUME_BUCKET)
      .createSignedUrl(resume.storage_path, 60);

    if (signErr || !signed?.signedUrl) {
      return res.status(500).json({ success: false, error: signErr?.message || 'Unable to generate download URL.' });
    }

    return res.json({ success: true, url: signed.signedUrl, fileName: resume.file_name });
  };

  return {
    getAvailableSkills,
    createSkillCatalogEntry,
    getCompanyProfile,
    updateCompanyProfile,
    getCompanyJobs,
    getCompanyJobById,
    createCompanyJob,
    updateCompanyJob,
    deleteCompanyJob,
    getCompanyApplicants,
    updateApplicationStatus,
    scheduleApplicationInterview,
    updateInterviewStatus,
    getApplicantResumeDownloadUrl
  };
};

const defaultController = createCompanyController();

export const getAvailableSkills = defaultController.getAvailableSkills;
export const createSkillCatalogEntry = defaultController.createSkillCatalogEntry;
export const getCompanyProfile = defaultController.getCompanyProfile;
export const updateCompanyProfile = defaultController.updateCompanyProfile;
export const getCompanyJobs = defaultController.getCompanyJobs;
export const getCompanyJobById = defaultController.getCompanyJobById;
export const createCompanyJob = defaultController.createCompanyJob;
export const updateCompanyJob = defaultController.updateCompanyJob;
export const deleteCompanyJob = defaultController.deleteCompanyJob;
export const getCompanyApplicants = defaultController.getCompanyApplicants;
export const updateApplicationStatus = defaultController.updateApplicationStatus;
export const scheduleApplicationInterview = defaultController.scheduleApplicationInterview;
export const updateInterviewStatus = defaultController.updateInterviewStatus;
export const getApplicantResumeDownloadUrl = defaultController.getApplicantResumeDownloadUrl;
