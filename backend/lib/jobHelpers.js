/**
 * Shared helpers for creating, updating, and enriching `jobs`, `job_skills`,
 * and `job_eligibility_criteria` across Company & Admin controllers.
 */

export const ALLOWED_WORK_MODES = new Set(['onsite', 'remote', 'hybrid']);
export const ALLOWED_EMPLOYMENT_TYPES = new Set(['full_time', 'internship', 'part_time', 'contract']);
export const ALLOWED_JOB_STATUSES = new Set(['draft', 'published', 'closed', 'archived']);
export const ALLOWED_SKILL_REQUIREMENT_TYPES = new Set(['required', 'preferred']);

const VALID_SKILL_CATEGORIES = new Set([
  'programming_language',
  'database',
  'framework',
  'tool',
  'technical',
  'soft_skill'
]);

const toNumericOrNull = (value) => {
  if (value === undefined || value === null || value === '') return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
};

const toPositiveIntOrNull = (value) => {
  if (value === undefined || value === null || value === '') return null;
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : null;
};

export const normalizeEmploymentType = (rawValue) => {
  const val = String(rawValue || 'full_time').trim().toLowerCase();
  if (ALLOWED_EMPLOYMENT_TYPES.has(val)) return val;
  if (val.includes('intern')) return 'internship';
  if (val.includes('part')) return 'part_time';
  if (val.includes('contract')) return 'contract';
  return 'full_time';
};

export const normalizeWorkMode = (rawValue) => {
  const val = String(rawValue || 'onsite').trim().toLowerCase();
  if (ALLOWED_WORK_MODES.has(val)) return val;
  if (val.includes('remote')) return 'remote';
  if (val.includes('hybrid')) return 'hybrid';
  return 'onsite';
};

export const parseSalaryRangeFallback = (salaryText) => {
  if (!salaryText) return { min: null, max: null };
  const matches = String(salaryText).match(/\d+(?:\.\d+)?/g);
  if (!matches || matches.length === 0) return { min: null, max: null };
  const first = Number(matches[0]);
  const second = matches.length > 1 ? Number(matches[1]) : first;
  return {
    min: Number.isFinite(first) ? first : null,
    max: Number.isFinite(second) ? second : null
  };
};

export const buildJobWritePayload = (body = {}, { isUpdate = false } = {}) => {
  const errors = [];
  const payload = {};

  const hasTitle = body.title !== undefined;
  const title = (body.title || '').toString().trim();
  if (!isUpdate || hasTitle) {
    if (!title || title.length > 160) {
      errors.push('Job title is required (1-160 characters).');
    } else {
      payload.title = title;
    }
  }

  const hasDescription = body.description !== undefined;
  if (!isUpdate || hasDescription) {
    const desc = (body.description ?? '').toString().trim();
    payload.description = desc || 'Campus placement hiring drive.';
  }

  if (!isUpdate || body.location !== undefined) {
    const loc = (body.location ?? '').toString().trim();
    payload.location = loc || null;
  }

  if (!isUpdate || body.work_mode !== undefined || body.workMode !== undefined) {
    payload.work_mode = normalizeWorkMode(body.work_mode ?? body.workMode);
  }

  if (!isUpdate || body.employment_type !== undefined || body.employmentType !== undefined || body.job_type !== undefined) {
    payload.employment_type = normalizeEmploymentType(
      body.employment_type ?? body.employmentType ?? body.job_type
    );
  }

  if (
    !isUpdate ||
    body.salary_min !== undefined ||
    body.salaryMin !== undefined ||
    body.salary_max !== undefined ||
    body.salaryMax !== undefined ||
    body.salary !== undefined
  ) {
    const fallbackRange = parseSalaryRangeFallback(body.salary);
    const salaryMin = toNumericOrNull(body.salary_min ?? body.salaryMin ?? fallbackRange.min);
    const salaryMax = toNumericOrNull(body.salary_max ?? body.salaryMax ?? fallbackRange.max);
    if (salaryMin !== null && salaryMin < 0) errors.push('Minimum salary cannot be negative.');
    if (salaryMax !== null && salaryMax < 0) errors.push('Maximum salary cannot be negative.');
    if (salaryMin !== null && salaryMax !== null && salaryMin > salaryMax) {
      errors.push('Minimum salary cannot exceed maximum salary.');
    }
    payload.salary_min = salaryMin;
    payload.salary_max = salaryMax;
  }

  if (!isUpdate || body.application_deadline !== undefined || body.applicationDeadline !== undefined) {
    const rawDeadline = body.application_deadline ?? body.applicationDeadline;
    if (!rawDeadline) {
      payload.application_deadline = null;
    } else {
      const dt = new Date(rawDeadline);
      if (Number.isNaN(dt.getTime())) {
        errors.push('Invalid application deadline date.');
      } else {
        payload.application_deadline = dt.toISOString();
      }
    }
  }

  if (!isUpdate || body.openings !== undefined) {
    const openings = toPositiveIntOrNull(body.openings ?? 1);
    if (openings === null) {
      errors.push('Openings must be a positive integer.');
    } else {
      payload.openings = openings;
    }
  }

  if (!isUpdate || body.external_application_url !== undefined || body.externalApplicationUrl !== undefined) {
    const url = (body.external_application_url ?? body.externalApplicationUrl ?? '').toString().trim();
    payload.external_application_url = url || null;
  }

  if (!isUpdate || body.status !== undefined) {
    const rawInput = String(body.status || 'published').trim().toLowerCase();
    const rawStatus = rawInput === 'open' || rawInput === 'active' ? 'published' : rawInput;
    if (!ALLOWED_JOB_STATUSES.has(rawStatus)) {
      errors.push('Invalid job status. Allowed: draft, published, closed, archived.');
    } else {
      payload.status = rawStatus;
      if (rawStatus === 'published') {
        payload.published_at = new Date().toISOString();
      }
    }
  }

  return { isValid: errors.length === 0, errors, payload };
};

export const formatSalaryDisplay = (min, max) => {
  const hasMin = min !== null && min !== undefined && !Number.isNaN(Number(min));
  const hasMax = max !== null && max !== undefined && !Number.isNaN(Number(max));
  if (hasMin && hasMax) {
    return Number(min) === Number(max) ? `${min} LPA` : `${min} - ${max} LPA`;
  }
  if (hasMin) return `${min}+ LPA`;
  if (hasMax) return `Up to ${max} LPA`;
  return 'Competitive CTC';
};

/**
 * Resolves skill IDs and optional inline skill definitions against public.skills,
 * then replaces job_skills rows for a given job_id.
 */
export const syncJobSkills = async (db, jobId, { skillIds = [], skills = [], replace = false } = {}) => {
  const entries = [];

  if (Array.isArray(skillIds)) {
    for (const sid of skillIds) {
      if (typeof sid === 'string' && sid.trim()) {
        entries.push({ skillId: sid.trim(), requirementType: 'required' });
      } else if (sid && typeof sid === 'object') {
        entries.push(sid);
      }
    }
  }

  if (Array.isArray(skills)) {
    for (const item of skills) {
      if (typeof item === 'string' && item.trim()) {
        entries.push({ skillName: item.trim(), requirementType: 'required' });
      } else if (item && typeof item === 'object') {
        entries.push(item);
      }
    }
  }

  if (replace) {
    await db.from('job_skills').delete().eq('job_id', jobId);
  }

  if (entries.length === 0) return { ok: true, error: null };

  const resolvedRows = [];
  const seenSkillIds = new Set();

  for (const entry of entries) {
    let resolvedId = entry.skillId || entry.skill_id || null;

    if (!resolvedId && (entry.skillName || entry.name || entry.skill_name)) {
      const rawName = String(entry.skillName || entry.name || entry.skill_name).trim();
      if (rawName) {
        const normalized = rawName.toLowerCase();
        const { data: existing } = await db
          .from('skills')
          .select('id')
          .eq('normalized_name', normalized)
          .maybeSingle();

        if (existing?.id) {
          resolvedId = existing.id;
        } else {
          const rawCat = String(entry.category || 'technical').trim().toLowerCase();
          const category = VALID_SKILL_CATEGORIES.has(rawCat) ? rawCat : 'technical';
          const { data: created, error: createErr } = await db
            .from('skills')
            .insert({ skill_name: rawName, category })
            .select('id')
            .single();
          if (createErr) return { ok: false, error: createErr };
          resolvedId = created?.id || null;
        }
      }
    }

    if (resolvedId && !seenSkillIds.has(resolvedId)) {
      seenSkillIds.add(resolvedId);
      const reqType = String(entry.requirementType || entry.requirement_type || 'required').trim().toLowerCase();
      resolvedRows.push({
        job_id: jobId,
        skill_id: resolvedId,
        requirement_type: ALLOWED_SKILL_REQUIREMENT_TYPES.has(reqType) ? reqType : 'required'
      });
    }
  }

  if (resolvedRows.length > 0) {
    const { error } = await db.from('job_skills').insert(resolvedRows);
    if (error) return { ok: false, error };
  }

  return { ok: true, error: null };
};

/**
 * Replaces or inserts job_eligibility_criteria rows for a given job_id.
 */
export const syncJobEligibilityCriteria = async (db, jobId, criteriaInput, { replace = false } = {}) => {
  if (replace) {
    await db.from('job_eligibility_criteria').delete().eq('job_id', jobId);
  }

  const list = Array.isArray(criteriaInput)
    ? criteriaInput
    : criteriaInput && typeof criteriaInput === 'object'
      ? [criteriaInput]
      : [];

  const validRows = [];
  for (const item of list) {
    const degree = (item.degree || '').toString().trim();
    const branch = (item.branch || '').toString().trim();
    const gradYear = Number(item.graduationYear ?? item.graduation_year);
    if (!degree || !branch || !Number.isInteger(gradYear)) {
      continue;
    }

    validRows.push({
      job_id: jobId,
      degree,
      branch,
      graduation_year: gradYear,
      min_cgpa: toNumericOrNull(item.minCgpa ?? item.min_cgpa),
      cgpa_scale: toNumericOrNull(item.cgpaScale ?? item.cgpa_scale) ?? 10.0,
      max_active_backlogs:
        item.maxActiveBacklogs !== undefined || item.max_active_backlogs !== undefined
          ? toNumericOrNull(item.maxActiveBacklogs ?? item.max_active_backlogs)
          : null,
      max_historical_backlogs:
        item.maxHistoricalBacklogs !== undefined || item.max_historical_backlogs !== undefined
          ? toNumericOrNull(item.maxHistoricalBacklogs ?? item.max_historical_backlogs)
          : null
    });
  }

  if (validRows.length > 0) {
    const { error } = await db.from('job_eligibility_criteria').insert(validRows);
    if (error) return { ok: false, error };
  }

  return { ok: true, error: null };
};
