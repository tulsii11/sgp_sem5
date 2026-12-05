import crypto from 'crypto';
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

const ALLOWED_COMPANY_APPROVALS = new Set(['pending', 'approved', 'rejected']);
const ALLOWED_ACCOUNT_STATUSES = new Set(['active', 'inactive', 'suspended']);
const ALLOWED_PLACEMENT_TYPES = new Set(['full_time', 'internship', 'ppo']);
const ALLOWED_REPORT_STATUSES = new Set(['pending', 'approved', 'rejected']);

const DEFAULT_TPO_SETTINGS = {
  cellName: 'CampusHire Training & Placement Cell',
  directorName: 'Placement Director',
  minPlacementCgpa: '6.5',
  maxOffersAllowed: '2'
};

export const createAdminController = ({
  getAdmin = getSupabaseAdmin,
  isConfigured = isSupabaseConfigured,
  auditLog = logAuditEvent
} = {}) => {
  const getAdminOverview = async (_req, res) => {
    if (!isConfigured()) return res.status(503).json({ success: false, error: 'Database not configured.' });
    const db = getAdmin();

    try {
      const [profilesRes, spRes, companiesRes, jobsRes, appsRes, reportsRes] = await Promise.all([
        db.from('profiles').select('id, role, full_name, account_status, created_at'),
        db.from('student_profiles').select('id, student_id, college_name, degree, branch, graduation_year, cgpa, cgpa_scale, created_at'),
        db.from('companies').select('id, profile_id, company_name, industry, website_url, approval_status, created_at').order('created_at', { ascending: false }),
        db.from('jobs').select('id, company_id, title, employment_type, work_mode, salary_min, salary_max, status, created_at'),
        db.from('applications').select('id, student_id, job_id, status'),
        db.from('placement_reports').select('id, student_id, company_id, job_title, placement_type, salary_amount, status, reviewed_at, created_at')
      ]);

      const firstErr = [profilesRes, spRes, companiesRes, jobsRes, appsRes, reportsRes].find((r) => r.error)?.error;
      if (firstErr) {
        return formatDbWriteError('adminController', res, 'Failed to load admin overview', firstErr);
      }

      const profiles = profilesRes.data || [];
      const studentProfiles = spRes.data || [];
      const companies = companiesRes.data || [];
      const jobs = jobsRes.data || [];
      const applications = appsRes.data || [];
      const reports = reportsRes.data || [];

      const studentAccounts = profiles.filter((p) => p.role === 'student');
      const approvedPlacements = reports.filter((r) => r.status === 'approved');
      const placedStudentIds = new Set(approvedPlacements.map((r) => r.student_id));

      const totalStudents = Math.max(studentAccounts.length, studentProfiles.length);
      const placementRate = totalStudents > 0 ? Number(((placedStudentIds.size / totalStudents) * 100).toFixed(1)) : 0;

      const salaries = approvedPlacements
        .map((r) => Number(r.salary_amount))
        .filter((val) => Number.isFinite(val) && val > 0);

      const averagePackage = salaries.length > 0
        ? Number((salaries.reduce((a, b) => a + b, 0) / salaries.length).toFixed(2))
        : 0;

      const companyNameMap = {};
      for (const c of companies) companyNameMap[c.id] = c.company_name;

      let highestPackage = 0;
      let highestPackageCompany = null;
      for (const r of approvedPlacements) {
        const sal = Number(r.salary_amount);
        if (Number.isFinite(sal) && sal > highestPackage) {
          highestPackage = sal;
          highestPackageCompany = companyNameMap[r.company_id] || null;
        }
      }

      // Branch-wise placement breakdown
      const branchStatsMap = {};
      for (const sp of studentProfiles) {
        const branch = sp.branch || 'Unspecified';
        if (!branchStatsMap[branch]) {
          branchStatsMap[branch] = { branch, total: 0, placed: 0 };
        }
        branchStatsMap[branch].total += 1;
        if (placedStudentIds.has(sp.id)) {
          branchStatsMap[branch].placed += 1;
        }
      }
      const branchAnalytics = Object.values(branchStatsMap).map((b) => ({
        branch: b.branch,
        total: b.total,
        placed: b.placed,
        rate: b.total > 0 ? Math.round((b.placed / b.total) * 100) : 0
      }));

      // Salary tier breakdown
      const totalSal = salaries.length;
      const superDreamCount = salaries.filter((s) => s > 20).length;
      const dreamCount = salaries.filter((s) => s >= 10 && s <= 20).length;
      const coreCount = salaries.filter((s) => s < 10).length;

      const salaryTiers = [
        {
          label: 'Super Dream (> 20 LPA)',
          count: superDreamCount,
          percentage: totalSal > 0 ? Math.round((superDreamCount / totalSal) * 100) : 0
        },
        {
          label: 'Dream Package (10 - 20 LPA)',
          count: dreamCount,
          percentage: totalSal > 0 ? Math.round((dreamCount / totalSal) * 100) : 0
        },
        {
          label: 'Core Package (< 10 LPA)',
          count: coreCount,
          percentage: totalSal > 0 ? Math.round((coreCount / totalSal) * 100) : 0
        }
      ];

      const openDrives = jobs.filter((j) => ['open', 'published', 'active'].includes(String(j.status || '').toLowerCase()));
      const pendingCompanies = companies.filter((c) => c.approval_status === 'pending');

      return res.json({
        success: true,
        metrics: {
          totalStudents,
          activeStudents: studentAccounts.filter((s) => s.account_status === 'active').length,
          academicProfilesCompleted: studentProfiles.length,
          totalCompanies: companies.length,
          pendingCompaniesCount: pendingCompanies.length,
          approvedCompaniesCount: companies.filter((c) => c.approval_status === 'approved').length,
          totalDrives: jobs.length,
          openDrivesCount: openDrives.length,
          totalApplications: applications.length,
          approvedPlacementsCount: approvedPlacements.length,
          pendingReportsCount: reports.filter((r) => r.status === 'pending').length,
          placementRate,
          averagePackage,
          highestPackage,
          highestPackageCompany
        },
        branchAnalytics,
        salaryTiers,
        pendingCompanies: pendingCompanies.slice(0, 6)
      });
    } catch (err) {
      return res.status(500).json({ success: false, error: err.message });
    }
  };

  const getAdminCompanies = async (req, res) => {
    if (!isConfigured()) return res.status(503).json({ success: false, error: 'Database not configured.' });
    const db = getAdmin();
    const statusFilter = (req.query?.status || 'all').toString().trim().toLowerCase();

    let query = db
      .from('companies')
      .select('id, profile_id, company_name, description, website_url, industry, approval_status, created_at, updated_at')
      .order('created_at', { ascending: false });

    if (statusFilter !== 'all' && ALLOWED_COMPANY_APPROVALS.has(statusFilter)) {
      query = query.eq('approval_status', statusFilter);
    }

    const { data: companies, error } = await query;
    if (error) return formatDbWriteError('adminController', res, 'Failed to fetch companies', error);

    const profileIds = [...new Set((companies || []).map((c) => c.profile_id).filter(Boolean))];
    const companyIds = (companies || []).map((c) => c.id);

    const [profilesRes, jobsRes, emailsMap] = await Promise.all([
      profileIds.length > 0
        ? db.from('profiles').select('id, full_name, account_status, created_at').in('id', profileIds)
        : Promise.resolve({ data: [] }),
      companyIds.length > 0
        ? db.from('jobs').select('id, company_id, status').in('company_id', companyIds)
        : Promise.resolve({ data: [] }),
      getAuthEmailsMap(db, profileIds)
    ]);

    const profileMap = {};
    for (const p of profilesRes.data || []) profileMap[p.id] = p;

    const jobCounts = {};
    for (const j of jobsRes.data || []) {
      jobCounts[j.company_id] = (jobCounts[j.company_id] || 0) + 1;
    }

    const formatted = (companies || []).map((c) => {
      const p = profileMap[c.profile_id] || {};
      return {
        ...c,
        contact_name: p.full_name || null,
        contact_email: emailsMap[c.profile_id] || null,
        account_status: p.account_status || 'active',
        jobs_count: jobCounts[c.id] || 0
      };
    });

    return res.json({ success: true, companies: formatted });
  };

  const updateCompanyApproval = async (req, res) => {
    if (!isConfigured()) return res.status(503).json({ success: false, error: 'Database not configured.' });
    const { id } = req.params || {};
    const approvalStatus = (req.body?.approvalStatus || req.body?.approval_status || '').toString().trim().toLowerCase();
    const note = (req.body?.note || '').toString().trim() || null;

    if (!id) return res.status(400).json({ success: false, error: 'Company ID is required.' });
    if (!ALLOWED_COMPANY_APPROVALS.has(approvalStatus)) {
      return res.status(400).json({ success: false, error: 'Invalid approval status. Allowed: pending, approved, rejected.' });
    }

    const db = getAdmin();
    const { data: existing, error: findErr } = await db
      .from('companies')
      .select('id, profile_id, company_name, approval_status')
      .eq('id', id)
      .maybeSingle();

    if (findErr) return formatDbWriteError('adminController', res, 'Failed to locate company', findErr);
    if (!existing) return res.status(404).json({ success: false, error: 'Company not found.' });

    const { data: updated, error: updErr } = await db
      .from('companies')
      .update({ approval_status: approvalStatus })
      .eq('id', id)
      .select()
      .single();

    if (updErr) return formatDbWriteError('adminController', res, 'Failed to update company approval', updErr);

    if (existing.profile_id) {
      await dispatchNotifications(db, {
        recipientProfileIds: [existing.profile_id],
        notificationType: 'company_approval',
        title: `Company Registration ${approvalStatus.toUpperCase()}`,
        message: `Your recruiter account for ${existing.company_name} has been marked as '${approvalStatus}' by the Placement Cell.${note ? ` Note: ${note}` : ''}`,
        relatedEntityType: 'companies',
        relatedEntityId: id
      });
    }

    await auditLog({
      actorProfileId: req.user.id,
      actionType: 'COMPANY_APPROVAL_UPDATED',
      entityType: 'companies',
      entityId: id,
      oldValues: { approval_status: existing.approval_status },
      newValues: { approval_status: approvalStatus },
      metadata: note ? { note } : undefined
    });

    return res.json({ success: true, company: updated });
  };

  const getAdminStudents = async (_req, res) => {
    if (!isConfigured()) return res.status(503).json({ success: false, error: 'Database not configured.' });
    const db = getAdmin();

    try {
      const { data: studentProfilesAuth, error: profErr } = await db
        .from('profiles')
        .select('id, role, full_name, account_status, created_at')
        .eq('role', 'student')
        .order('created_at', { ascending: false });

      if (profErr) return formatDbWriteError('adminController', res, 'Failed to load student profiles', profErr);

      const userIds = (studentProfilesAuth || []).map((p) => p.id);
      if (userIds.length === 0) {
        return res.json({ success: true, students: [] });
      }

      const [spRes, emailsMap] = await Promise.all([
        db.from('student_profiles').select('*').in('student_id', userIds),
        getAuthEmailsMap(db, userIds)
      ]);

      const spList = spRes.data || [];
      const spIds = spList.map((sp) => sp.id);

      const [backlogsRes, resumesRes, appsRes, reportsRes, predsRes] = spIds.length > 0
        ? await Promise.all([
            db.from('student_backlogs').select('student_id, status').in('student_id', spIds),
            db.from('resumes').select('student_id, is_active, ats_score').in('student_id', spIds),
            db.from('applications').select('student_id, status').in('student_id', spIds),
            db.from('placement_reports').select('id, student_id, company_id, job_title, salary_amount, status, companies(company_name)').in('student_id', spIds),
            db.from('placement_predictions').select('student_id, placement_probability, prediction_label').in('student_id', spIds)
          ])
        : [{ data: [] }, { data: [] }, { data: [] }, { data: [] }, { data: [] }];

      const spByAuthId = {};
      for (const sp of spList) spByAuthId[sp.student_id] = sp;

      const backlogsBySp = {};
      for (const b of backlogsRes.data || []) {
        if (b.status === 'active') backlogsBySp[b.student_id] = (backlogsBySp[b.student_id] || 0) + 1;
      }

      const resumesBySp = {};
      for (const r of resumesRes.data || []) {
        if (r.is_active) resumesBySp[r.student_id] = (resumesBySp[r.student_id] || 0) + 1;
      }

      const appsBySp = {};
      for (const a of appsRes.data || []) {
        if (!appsBySp[a.student_id]) appsBySp[a.student_id] = [];
        appsBySp[a.student_id].push(a.status);
      }

      const reportBySp = {};
      for (const rep of reportsRes.data || []) {
        if (!reportBySp[rep.student_id] || rep.status === 'approved') {
          reportBySp[rep.student_id] = rep;
        }
      }

      const predBySp = {};
      for (const pr of predsRes.data || []) {
        predBySp[pr.student_id] = pr;
      }

      const students = (studentProfilesAuth || []).map((p) => {
        const sp = spByAuthId[p.id] || null;
        const spId = sp?.id || null;
        const report = spId ? reportBySp[spId] : null;
        const appStatuses = spId ? appsBySp[spId] || [] : [];
        const pred = spId ? predBySp[spId] : null;

        let placementStatus = 'Profile Pending';
        if (report?.status === 'approved') {
          placementStatus = 'Placed';
        } else if (appStatuses.some((st) => ['Shortlisted', 'Interview Scheduled', 'Offered', 'Selected'].includes(st))) {
          placementStatus = 'Shortlisted';
        } else if (sp) {
          placementStatus = 'Eligible';
        }

        return {
          profileId: p.id,
          studentProfileId: spId,
          name: p.full_name || 'Student',
          email: emailsMap[p.id] || null,
          accountStatus: p.account_status,
          verified: p.account_status === 'active' && Boolean(sp),
          collegeName: sp?.college_name || null,
          degree: sp?.degree || null,
          branch: sp?.branch || 'Unspecified',
          graduationYear: sp?.graduation_year || null,
          cgpa: sp?.cgpa ?? null,
          cgpaScale: sp?.cgpa_scale ?? 10.0,
          activeBacklogs: spId ? backlogsBySp[spId] || 0 : 0,
          resumesCount: spId ? resumesBySp[spId] || 0 : 0,
          applicationsCount: appStatuses.length,
          placementStatus,
          placedCompany: report?.companies?.company_name || (report ? 'Offer Recorded' : 'In Process'),
          salaryAmount: report?.salary_amount ?? null,
          latestPrediction: pred || null,
          createdAt: p.created_at
        };
      });

      return res.json({ success: true, students });
    } catch (err) {
      return res.status(500).json({ success: false, error: err.message });
    }
  };

  const updateStudentAccountStatus = async (req, res) => {
    if (!isConfigured()) return res.status(503).json({ success: false, error: 'Database not configured.' });
    const { profileId } = req.params || {};
    const accountStatus = (req.body?.accountStatus || req.body?.account_status || '').toString().trim().toLowerCase();

    if (!profileId) return res.status(400).json({ success: false, error: 'Student profile ID is required.' });
    if (!ALLOWED_ACCOUNT_STATUSES.has(accountStatus)) {
      return res.status(400).json({ success: false, error: 'Invalid account status. Allowed: active, inactive, suspended.' });
    }

    const db = getAdmin();
    const { data: existing, error: findErr } = await db
      .from('profiles')
      .select('id, role, account_status')
      .eq('id', profileId)
      .eq('role', 'student')
      .maybeSingle();

    if (findErr) return formatDbWriteError('adminController', res, 'Failed to locate student', findErr);
    if (!existing) return res.status(404).json({ success: false, error: 'Student account not found.' });

    const { data: updated, error: updErr } = await db
      .from('profiles')
      .update({ account_status: accountStatus })
      .eq('id', profileId)
      .select('id, role, full_name, account_status')
      .single();

    if (updErr) return formatDbWriteError('adminController', res, 'Failed to update student account status', updErr);

    await auditLog({
      actorProfileId: req.user.id,
      actionType: 'STUDENT_ACCOUNT_STATUS_UPDATED',
      entityType: 'profiles',
      entityId: profileId,
      oldValues: { account_status: existing.account_status },
      newValues: { account_status: accountStatus }
    });

    return res.json({ success: true, profile: updated });
  };

  const getAdminDrives = async (_req, res) => {
    if (!isConfigured()) return res.status(503).json({ success: false, error: 'Database not configured.' });
    const db = getAdmin();

    const { data: jobs, error } = await db
      .from('jobs')
      .select('*, companies(id, company_name, industry, approval_status)')
      .order('created_at', { ascending: false });

    if (error) return formatDbWriteError('adminController', res, 'Failed to load campus drives', error);
    if (!jobs || jobs.length === 0) return res.json({ success: true, drives: [] });

    const jobIds = jobs.map((j) => j.id);
    const [criteriaRes, skillsRes, appsRes] = await Promise.all([
      db.from('job_eligibility_criteria').select('*').in('job_id', jobIds),
      db.from('job_skills').select('job_id, skills(id, skill_name, category)').in('job_id', jobIds),
      db.from('applications').select('job_id').in('job_id', jobIds)
    ]);

    const criteriaByJob = {};
    for (const c of criteriaRes.data || []) {
      if (!criteriaByJob[c.job_id]) criteriaByJob[c.job_id] = [];
      criteriaByJob[c.job_id].push(c);
    }

    const skillsByJob = {};
    for (const s of skillsRes.data || []) {
      if (!skillsByJob[s.job_id]) skillsByJob[s.job_id] = [];
      if (s.skills) skillsByJob[s.job_id].push({ id: s.skills.id, name: s.skills.skill_name, category: s.skills.category });
    }

    const appCounts = {};
    for (const a of appsRes.data || []) appCounts[a.job_id] = (appCounts[a.job_id] || 0) + 1;

    const drives = jobs.map((j) => ({
      ...j,
      company_name: j.companies?.company_name || 'Partner Company',
      company_approval_status: j.companies?.approval_status || 'pending',
      salary: formatSalaryDisplay(j.salary_min, j.salary_max),
      eligibility_criteria: criteriaByJob[j.id] || [],
      required_skills: skillsByJob[j.id] || [],
      applications_count: appCounts[j.id] || 0
    }));

    return res.json({ success: true, drives });
  };

  const createAdminDrive = async (req, res) => {
    if (!isConfigured()) return res.status(503).json({ success: false, error: 'Database not configured.' });
    const body = req.body || {};
    const companyId = body.companyId || body.company_id;
    if (!companyId) {
      return res.status(400).json({ success: false, error: 'Please select a registered company for this drive.' });
    }

    const { isValid, errors, payload } = buildJobWritePayload(body, { isUpdate: false });
    if (!isValid) return res.status(400).json({ success: false, error: errors[0], errors });

    const db = getAdmin();
    const { data: company, error: compErr } = await db
      .from('companies')
      .select('id, company_name')
      .eq('id', companyId)
      .maybeSingle();

    if (compErr) return formatDbWriteError('adminController', res, 'Failed to look up company', compErr);
    if (!company) return res.status(404).json({ success: false, error: 'Selected company not found.' });

    const { data: createdJob, error: jobErr } = await db
      .from('jobs')
      .insert({ company_id: companyId, ...payload })
      .select()
      .single();

    if (jobErr) return formatDbWriteError('adminController', res, 'Failed to create campus drive', jobErr);

    const skillSync = await syncJobSkills(db, createdJob.id, {
      skillIds: body.skillIds,
      skills: body.skills,
      replace: false
    });
    if (!skillSync.ok) {
      return formatDbWriteError('adminController', res, 'Drive created, but failed to attach skills', skillSync.error);
    }

    const criteriaPayload = body.eligibilityCriteria ?? body.criteria;
    if (criteriaPayload) {
      const critSync = await syncJobEligibilityCriteria(db, createdJob.id, criteriaPayload, { replace: false });
      if (!critSync.ok) {
        return formatDbWriteError('adminController', res, 'Drive created, but failed to attach eligibility criteria', critSync.error);
      }
    }

    await auditLog({
      actorProfileId: req.user.id,
      actionType: 'ADMIN_DRIVE_CREATED',
      entityType: 'jobs',
      entityId: createdJob.id,
      newValues: { companyId, title: createdJob.title, status: createdJob.status }
    });

    return res.status(201).json({
      success: true,
      drive: {
        ...createdJob,
        company_name: company.company_name,
        salary: formatSalaryDisplay(createdJob.salary_min, createdJob.salary_max)
      }
    });
  };

  const updateAdminDriveStatus = async (req, res) => {
    if (!isConfigured()) return res.status(503).json({ success: false, error: 'Database not configured.' });
    const { id } = req.params || {};
    const { isValid, errors, payload } = buildJobWritePayload({ status: req.body?.status }, { isUpdate: true });
    if (!id) return res.status(400).json({ success: false, error: 'Drive ID is required.' });
    if (!isValid) return res.status(400).json({ success: false, error: errors[0] });

    const db = getAdmin();
    const { data: updated, error } = await db
      .from('jobs')
      .update(payload)
      .eq('id', id)
      .select()
      .maybeSingle();

    if (error) return formatDbWriteError('adminController', res, 'Failed to update drive status', error);
    if (!updated) return res.status(404).json({ success: false, error: 'Drive not found.' });

    await auditLog({
      actorProfileId: req.user.id,
      actionType: 'ADMIN_DRIVE_STATUS_UPDATED',
      entityType: 'jobs',
      entityId: id,
      newValues: payload
    });

    return res.json({ success: true, drive: updated });
  };

  const getPlacementReports = async (_req, res) => {
    if (!isConfigured()) return res.status(503).json({ success: false, error: 'Database not configured.' });
    const db = getAdmin();

    const { data: reports, error } = await db
      .from('placement_reports')
      .select('*, student_profiles(id, student_id, branch, graduation_year, cgpa), companies(id, company_name)')
      .order('created_at', { ascending: false });

    if (error) return formatDbWriteError('adminController', res, 'Failed to load placement reports', error);

    const profileIds = [
      ...new Set([
        ...(reports || []).map((r) => r.student_profiles?.student_id).filter(Boolean),
        ...(reports || []).map((r) => r.reviewed_by).filter(Boolean)
      ])
    ];

    const { data: profiles } = profileIds.length > 0
      ? await db.from('profiles').select('id, full_name').in('id', profileIds)
      : { data: [] };

    const profileMap = {};
    for (const p of profiles || []) profileMap[p.id] = p.full_name;

    const enriched = (reports || []).map((r) => ({
      ...r,
      student_name: profileMap[r.student_profiles?.student_id] || 'Student',
      student_branch: r.student_profiles?.branch || null,
      company_name: r.companies?.company_name || 'External / Self-Reported',
      reviewed_by_name: r.reviewed_by ? profileMap[r.reviewed_by] || null : null
    }));

    return res.json({ success: true, reports: enriched });
  };

  const createPlacementReport = async (req, res) => {
    if (!isConfigured()) return res.status(503).json({ success: false, error: 'Database not configured.' });
    const body = req.body || {};
    const studentProfileId = body.studentProfileId || body.student_id;
    const companyId = body.companyId || body.company_id || null;
    const jobTitle = (body.jobTitle || body.job_title || '').toString().trim();
    const placementType = (body.placementType || body.placement_type || 'full_time').toString().trim().toLowerCase();
    const status = (body.status || 'approved').toString().trim().toLowerCase();
    const salaryAmount = body.salaryAmount !== undefined || body.salary_amount !== undefined
      ? Number(body.salaryAmount ?? body.salary_amount)
      : null;
    const placementDate = body.placementDate || body.placement_date || new Date().toISOString().split('T')[0];
    const reviewNotes = (body.reviewNotes || body.review_notes || '').toString().trim() || null;

    if (!studentProfileId) return res.status(400).json({ success: false, error: 'Student profile ID is required.' });
    if (!jobTitle) return res.status(400).json({ success: false, error: 'Job title is required.' });
    if (!ALLOWED_PLACEMENT_TYPES.has(placementType)) {
      return res.status(400).json({ success: false, error: 'Invalid placement type. Allowed: full_time, internship, ppo.' });
    }
    if (!ALLOWED_REPORT_STATUSES.has(status)) {
      return res.status(400).json({ success: false, error: 'Invalid report status. Allowed: pending, approved, rejected.' });
    }
    if (salaryAmount !== null && (Number.isNaN(salaryAmount) || salaryAmount < 0)) {
      return res.status(400).json({ success: false, error: 'Salary amount must be a non-negative number (LPA).' });
    }

    const db = getAdmin();
    const { data: sp } = await db
      .from('student_profiles')
      .select('id, student_id')
      .eq('id', studentProfileId)
      .maybeSingle();

    if (!sp) return res.status(404).json({ success: false, error: 'Student academic profile not found.' });

    const { data: report, error } = await db
      .from('placement_reports')
      .insert({
        student_id: studentProfileId,
        company_id: companyId,
        job_title: jobTitle,
        placement_type: placementType,
        placement_date: placementDate,
        salary_amount: salaryAmount,
        status,
        reviewed_by: status !== 'pending' ? req.user.id : null,
        reviewed_at: status !== 'pending' ? new Date().toISOString() : null,
        review_notes: reviewNotes
      })
      .select()
      .single();

    if (error) return formatDbWriteError('adminController', res, 'Failed to record placement report', error);

    if (sp.student_id) {
      await dispatchNotifications(db, {
        recipientProfileIds: [sp.student_id],
        notificationType: 'placement_report',
        title: `Placement Offer Recorded: ${jobTitle}`,
        message: `TPO recorded your ${placementType} placement offer (${jobTitle}) with status '${status}'.`,
        relatedEntityType: 'placement_reports',
        relatedEntityId: report.id
      });
    }

    await auditLog({
      actorProfileId: req.user.id,
      actionType: 'PLACEMENT_REPORT_CREATED',
      entityType: 'placement_reports',
      entityId: report.id,
      newValues: { studentProfileId, companyId, jobTitle, salaryAmount, status }
    });

    return res.status(201).json({ success: true, report });
  };

  const reviewPlacementReport = async (req, res) => {
    if (!isConfigured()) return res.status(503).json({ success: false, error: 'Database not configured.' });
    const { id } = req.params || {};
    const status = (req.body?.status || '').toString().trim().toLowerCase();
    const reviewNotes = (req.body?.reviewNotes || req.body?.review_notes || '').toString().trim() || null;

    if (!id) return res.status(400).json({ success: false, error: 'Placement report ID is required.' });
    if (!ALLOWED_REPORT_STATUSES.has(status)) {
      return res.status(400).json({ success: false, error: 'Invalid status. Allowed: pending, approved, rejected.' });
    }

    const db = getAdmin();
    const { data: updated, error } = await db
      .from('placement_reports')
      .update({
        status,
        review_notes: reviewNotes,
        reviewed_by: req.user.id,
        reviewed_at: new Date().toISOString()
      })
      .eq('id', id)
      .select('*, student_profiles(student_id)')
      .maybeSingle();

    if (error) return formatDbWriteError('adminController', res, 'Failed to review placement report', error);
    if (!updated) return res.status(404).json({ success: false, error: 'Placement report not found.' });

    if (updated.student_profiles?.student_id) {
      await dispatchNotifications(db, {
        recipientProfileIds: [updated.student_profiles.student_id],
        notificationType: 'placement_report',
        title: `Placement Verification ${status.toUpperCase()}`,
        message: `Your placement report for ${updated.job_title} has been marked '${status}' by TPO.${reviewNotes ? ` Note: ${reviewNotes}` : ''}`,
        relatedEntityType: 'placement_reports',
        relatedEntityId: id
      });
    }

    await auditLog({
      actorProfileId: req.user.id,
      actionType: 'PLACEMENT_REPORT_REVIEWED',
      entityType: 'placement_reports',
      entityId: id,
      newValues: { status, reviewNotes }
    });

    return res.json({ success: true, report: updated });
  };

  const getAdminNotices = async (_req, res) => {
    if (!isConfigured()) return res.status(503).json({ success: false, error: 'Database not configured.' });
    const db = getAdmin();

    const [auditRes, notifRes] = await Promise.all([
      db
        .from('audit_logs')
        .select('id, entity_id, new_values, created_at')
        .eq('action_type', 'ADMIN_NOTICE_PUBLISHED')
        .order('created_at', { ascending: false })
        .limit(50),
      db
        .from('notifications')
        .select('id, notification_type, title, message, related_entity_id, created_at')
        .eq('related_entity_type', 'broadcast')
        .order('created_at', { ascending: false })
        .limit(200)
    ]);

    if (auditRes.error) return formatDbWriteError('adminController', res, 'Failed to load broadcast notices', auditRes.error);

    const activeBroadcastIds = new Set((notifRes.data || []).map((n) => n.related_entity_id).filter(Boolean));
    const notices = (auditRes.data || [])
      .filter((row) => !row.new_values?.deleted)
      .filter((row) => activeBroadcastIds.size === 0 || activeBroadcastIds.has(row.entity_id) || row.new_values?.recipientCount === 0)
      .map((row) => ({
        id: row.entity_id || row.id,
        title: row.new_values?.title || 'Campus Notice',
        category: row.new_values?.category || 'General Announcement',
        target: row.new_values?.target || 'All Students',
        text: row.new_values?.message || '',
        recipientCount: row.new_values?.recipientCount ?? 0,
        date: row.created_at
      }));

    return res.json({ success: true, notices });
  };

  const createAdminNotice = async (req, res) => {
    if (!isConfigured()) return res.status(503).json({ success: false, error: 'Database not configured.' });
    const body = req.body || {};
    const title = (body.title || '').toString().trim();
    const message = (body.message || body.text || '').toString().trim();
    const target = (body.target || 'All Students').toString().trim();
    const category = (body.category || 'General Announcement').toString().trim();

    if (!title || !message) {
      return res.status(400).json({ success: false, error: 'Notice title and content are required.' });
    }

    const db = getAdmin();
    let recipientIds = [];
    if (target === 'Approved Companies') {
      const { data: approvedCos } = await db
        .from('companies')
        .select('profile_id')
        .eq('approval_status', 'approved');
      recipientIds = (approvedCos || []).map((c) => c.profile_id).filter(Boolean);
    } else if (target === 'All Users (Students & Companies)') {
      const [{ data: activeStudents }, { data: approvedCos }] = await Promise.all([
        db.from('profiles').select('id').eq('role', 'student').eq('account_status', 'active'),
        db.from('companies').select('profile_id').eq('approval_status', 'approved')
      ]);
      recipientIds = [
        ...(activeStudents || []).map((s) => s.id),
        ...(approvedCos || []).map((c) => c.profile_id)
      ].filter(Boolean);
    } else {
      const { data: activeStudents } = await db
        .from('profiles')
        .select('id')
        .eq('role', 'student')
        .eq('account_status', 'active');

      recipientIds = (activeStudents || []).map((s) => s.id);
      if (recipientIds.length > 0 && target !== 'All Students') {
        const { data: sps } = await db
          .from('student_profiles')
          .select('student_id, branch, graduation_year')
          .in('student_id', recipientIds);

        const lowerTarget = target.toLowerCase();
        const matchedIds = (sps || [])
          .filter((sp) => {
            const branch = String(sp.branch || '').toLowerCase();
            const grad = String(sp.graduation_year || '');
            if (lowerTarget.includes('2026') && grad === '2026') return true;
            if (lowerTarget.includes('cse') && (branch.includes('cs') || branch.includes('ce'))) return true;
            if (lowerTarget.includes('it') && branch.includes('it')) return true;
            if (lowerTarget.includes('ece') && branch.includes('ec')) return true;
            return branch && lowerTarget.includes(branch);
          })
          .map((sp) => sp.student_id);

        if (matchedIds.length > 0) {
          recipientIds = matchedIds;
        }
      }
    }

    const broadcastId = crypto.randomUUID();
    const notificationType = category.toLowerCase().includes('urgent')
      ? 'urgent_alert'
      : category.toLowerCase().includes('drive')
        ? 'drive_alert'
        : 'announcement';

    let emailSummary = { attempted: 0, sent: 0, failed: 0 };
    if (recipientIds.length > 0) {
      const dispatchRes = await dispatchNotifications(db, {
        recipientProfileIds: recipientIds,
        notificationType,
        title,
        message,
        relatedEntityType: 'broadcast',
        relatedEntityId: broadcastId
      });
      if (!dispatchRes.ok && dispatchRes.error) {
        return formatDbWriteError('adminController', res, 'Failed to dispatch notifications', dispatchRes.error);
      }
      emailSummary = dispatchRes.emailSummary;
    }

    await auditLog({
      actorProfileId: req.user.id,
      actionType: 'ADMIN_NOTICE_PUBLISHED',
      entityType: 'notifications',
      entityId: broadcastId,
      newValues: {
        title,
        message,
        category,
        target,
        recipientCount: recipientIds.length,
        emailSummary
      }
    });

    return res.status(201).json({
      success: true,
      notice: {
        id: broadcastId,
        title,
        category,
        target,
        text: message,
        recipientCount: recipientIds.length,
        emailSummary,
        date: new Date().toISOString()
      }
    });
  };

  const deleteAdminNotice = async (req, res) => {
    if (!isConfigured()) return res.status(503).json({ success: false, error: 'Database not configured.' });
    const { id } = req.params || {};
    if (!id) return res.status(400).json({ success: false, error: 'Notice ID is required.' });

    const db = getAdmin();
    await db
      .from('notifications')
      .delete()
      .eq('related_entity_type', 'broadcast')
      .eq('related_entity_id', id);

    await auditLog({
      actorProfileId: req.user.id,
      actionType: 'ADMIN_NOTICE_PUBLISHED',
      entityType: 'notifications',
      entityId: id,
      newValues: { deleted: true }
    });

    return res.json({ success: true });
  };

  const getAdminSettings = async (req, res) => {
    if (!isConfigured()) return res.status(503).json({ success: false, error: 'Database not configured.' });
    const db = getAdmin();

    const { data, error } = await db
      .from('audit_logs')
      .select('new_values, created_at')
      .eq('action_type', 'TPO_SETTINGS_UPDATED')
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle();

    if (error) return formatDbWriteError('adminController', res, 'Failed to load TPO settings', error);

    const saved = data?.new_values || {};
    return res.json({
      success: true,
      settings: {
        cellName: saved.cellName || DEFAULT_TPO_SETTINGS.cellName,
        directorName: saved.directorName || req.user.fullName || DEFAULT_TPO_SETTINGS.directorName,
        minPlacementCgpa: saved.minPlacementCgpa ?? DEFAULT_TPO_SETTINGS.minPlacementCgpa,
        maxOffersAllowed: saved.maxOffersAllowed ?? DEFAULT_TPO_SETTINGS.maxOffersAllowed,
        updatedAt: data?.created_at || null
      }
    });
  };

  const updateAdminSettings = async (req, res) => {
    if (!isConfigured()) return res.status(503).json({ success: false, error: 'Database not configured.' });
    const body = req.body || {};
    const cellName = (body.cellName || '').toString().trim();
    const directorName = (body.directorName || '').toString().trim();
    const minPlacementCgpa = (body.minPlacementCgpa ?? '6.5').toString().trim();
    const maxOffersAllowed = (body.maxOffersAllowed ?? '2').toString().trim();

    if (!cellName || !directorName) {
      return res.status(400).json({ success: false, error: 'Placement cell name and director name are required.' });
    }

    const parsedCgpa = Number(minPlacementCgpa);
    if (Number.isNaN(parsedCgpa) || parsedCgpa < 0 || parsedCgpa > 10) {
      return res.status(400).json({ success: false, error: 'Minimum CGPA cutoff must be between 0 and 10.' });
    }

    const settingsPayload = {
      cellName,
      directorName,
      minPlacementCgpa,
      maxOffersAllowed
    };

    await auditLog({
      actorProfileId: req.user.id,
      actionType: 'TPO_SETTINGS_UPDATED',
      entityType: 'system_settings',
      newValues: settingsPayload
    });

    return res.json({
      success: true,
      settings: {
        ...settingsPayload,
        updatedAt: new Date().toISOString()
      }
    });
  };

  const getMyNotifications = async (req, res) => {
    if (!isConfigured()) return res.status(503).json({ success: false, error: 'Database not configured.' });
    const db = getAdmin();

    const { data, error } = await db
      .from('notifications')
      .select('*')
      .eq('recipient_profile_id', req.user.id)
      .order('created_at', { ascending: false })
      .limit(30);

    if (error) return formatDbWriteError('adminController', res, 'Failed to load notifications', error);

    const rows = data || [];
    const interviewIds = [...new Set(rows.filter((n) => n.related_entity_type === 'interviews' && n.related_entity_id).map((n) => n.related_entity_id))];
    const applicationIds = [...new Set(rows.filter((n) => n.related_entity_type === 'applications' && n.related_entity_id).map((n) => n.related_entity_id))];
    const reportIds = [...new Set(rows.filter((n) => n.related_entity_type === 'placement_reports' && n.related_entity_id).map((n) => n.related_entity_id))];

    const [ivRes, appRes, repRes] = await Promise.all([
      interviewIds.length > 0
        ? db
            .from('interviews')
            .select('id, round_name, interview_mode, scheduled_at, meeting_link, venue, instructions, status, applications(id, jobs(id, title, location, companies(company_name)))')
            .in('id', interviewIds)
        : Promise.resolve({ data: [] }),
      applicationIds.length > 0
        ? db
            .from('applications')
            .select('id, status, applied_at, jobs(id, title, location, companies(company_name))')
            .in('id', applicationIds)
        : Promise.resolve({ data: [] }),
      reportIds.length > 0
        ? db
            .from('placement_reports')
            .select('id, job_title, placement_type, placement_date, salary_amount, status, review_notes, companies(company_name)')
            .in('id', reportIds)
        : Promise.resolve({ data: [] })
    ]);

    const interviewMap = {};
    for (const iv of ivRes?.data || []) interviewMap[iv.id] = iv;

    const appMap = {};
    for (const a of appRes?.data || []) appMap[a.id] = a;

    const reportMap = {};
    for (const r of repRes?.data || []) reportMap[r.id] = r;

    const enriched = rows.map((n) => {
      let details = null;
      if (n.related_entity_type === 'interviews' && interviewMap[n.related_entity_id]) {
        const iv = interviewMap[n.related_entity_id];
        details = {
          kind: 'interview',
          round_name: iv.round_name,
          interview_mode: iv.interview_mode,
          scheduled_at: iv.scheduled_at,
          meeting_link: iv.meeting_link || null,
          venue: iv.venue || null,
          instructions: iv.instructions || null,
          status: iv.status,
          job_title: iv.applications?.jobs?.title || null,
          company_name: iv.applications?.jobs?.companies?.company_name || null
        };
      } else if (n.related_entity_type === 'applications' && appMap[n.related_entity_id]) {
        const a = appMap[n.related_entity_id];
        details = {
          kind: 'application',
          status: a.status,
          applied_at: a.applied_at,
          job_title: a.jobs?.title || null,
          location: a.jobs?.location || null,
          company_name: a.jobs?.companies?.company_name || null
        };
      } else if (n.related_entity_type === 'placement_reports' && reportMap[n.related_entity_id]) {
        const r = reportMap[n.related_entity_id];
        details = {
          kind: 'placement_report',
          job_title: r.job_title,
          placement_type: r.placement_type,
          placement_date: r.placement_date,
          salary_amount: r.salary_amount,
          status: r.status,
          review_notes: r.review_notes || null,
          company_name: r.companies?.company_name || null
        };
      }

      return { ...n, details };
    });

    const unreadCount = enriched.filter((n) => !n.is_read).length;
    return res.json({ success: true, notifications: enriched, unreadCount });
  };

  const markAllNotificationsRead = async (req, res) => {
    if (!isConfigured()) return res.status(503).json({ success: false, error: 'Database not configured.' });
    const db = getAdmin();
    const { error } = await db
      .from('notifications')
      .update({ is_read: true, read_at: new Date().toISOString() })
      .eq('recipient_profile_id', req.user.id)
      .eq('is_read', false);

    if (error) return formatDbWriteError('adminController', res, 'Failed to mark notifications read', error);
    return res.json({ success: true });
  };

  const markNotificationRead = async (req, res) => {
    if (!isConfigured()) return res.status(503).json({ success: false, error: 'Database not configured.' });
    const { id } = req.params || {};
    if (!id) return res.status(400).json({ success: false, error: 'Notification ID is required.' });

    const db = getAdmin();
    const { data, error } = await db
      .from('notifications')
      .update({ is_read: true, read_at: new Date().toISOString() })
      .eq('id', id)
      .eq('recipient_profile_id', req.user.id)
      .select()
      .maybeSingle();

    if (error) return formatDbWriteError('adminController', res, 'Failed to update notification', error);
    if (!data) return res.status(404).json({ success: false, error: 'Notification not found.' });
    return res.json({ success: true, notification: data });
  };

  const deleteMyNotification = async (req, res) => {
    if (!isConfigured()) return res.status(503).json({ success: false, error: 'Database not configured.' });
    const { id } = req.params || {};
    if (!id) return res.status(400).json({ success: false, error: 'Notification ID is required.' });

    const db = getAdmin();
    const { error } = await db
      .from('notifications')
      .delete()
      .eq('id', id)
      .eq('recipient_profile_id', req.user.id);

    if (error) return formatDbWriteError('adminController', res, 'Failed to delete notification', error);
    return res.json({ success: true });
  };

  return {
    getAdminOverview,
    getAdminCompanies,
    updateCompanyApproval,
    getAdminStudents,
    updateStudentAccountStatus,
    getAdminDrives,
    createAdminDrive,
    updateAdminDriveStatus,
    getPlacementReports,
    createPlacementReport,
    reviewPlacementReport,
    getAdminNotices,
    createAdminNotice,
    deleteAdminNotice,
    getAdminSettings,
    updateAdminSettings,
    getMyNotifications,
    markAllNotificationsRead,
    markNotificationRead,
    deleteMyNotification
  };
};

const defaultController = createAdminController();

export const getAdminOverview = defaultController.getAdminOverview;
export const getAdminCompanies = defaultController.getAdminCompanies;
export const updateCompanyApproval = defaultController.updateCompanyApproval;
export const getAdminStudents = defaultController.getAdminStudents;
export const updateStudentAccountStatus = defaultController.updateStudentAccountStatus;
export const getAdminDrives = defaultController.getAdminDrives;
export const createAdminDrive = defaultController.createAdminDrive;
export const updateAdminDriveStatus = defaultController.updateAdminDriveStatus;
export const getPlacementReports = defaultController.getPlacementReports;
export const createPlacementReport = defaultController.createPlacementReport;
export const reviewPlacementReport = defaultController.reviewPlacementReport;
export const getAdminNotices = defaultController.getAdminNotices;
export const createAdminNotice = defaultController.createAdminNotice;
export const deleteAdminNotice = defaultController.deleteAdminNotice;
export const getAdminSettings = defaultController.getAdminSettings;
export const updateAdminSettings = defaultController.updateAdminSettings;
export const getMyNotifications = defaultController.getMyNotifications;
export const markAllNotificationsRead = defaultController.markAllNotificationsRead;
export const markNotificationRead = defaultController.markNotificationRead;
export const deleteMyNotification = defaultController.deleteMyNotification;
