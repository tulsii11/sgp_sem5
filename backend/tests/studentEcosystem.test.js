import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { createStudentController } from '../controllers/studentController.js';

function createMockRes() {
  return {
    statusCode: 200,
    body: null,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(payload) {
      this.body = payload;
      return this;
    }
  };
}

function createStudentMockDb({
  studentProfile = {
    id: 'sp-1',
    student_id: 'auth-stud-1',
    college_name: 'CHARUSAT',
    degree: 'B.Tech',
    branch: 'CE',
    graduation_year: 2026,
    cgpa: 8.5,
    cgpa_scale: 10.0
  },
  existingSkill = null,
  jobs = [],
  jobSkills = [],
  jobCriteria = [],
  backlogs = [],
  existingApp = null,
  activeResume = { id: 'res-1', file_name: 'resume.pdf', storage_path: 'sp-1/resume.pdf' },
  singleJob = null
} = {}) {
  const ops = [];
  const auditEvents = [];

  const adminClient = {
    storage: {
      from(bucket) {
        return {
          upload: async (path, buffer, opts) => {
            ops.push({ op: 'storage.upload', bucket, path, size: buffer.length, opts });
            return { data: { path }, error: null };
          },
          createSignedUrl: async (path, ttl) => {
            ops.push({ op: 'storage.createSignedUrl', bucket, path, ttl });
            return { data: { signedUrl: `https://example.supabase.co/storage/v1/object/sign/${bucket}/${path}?token=abc` }, error: null };
          },
          remove: async (paths) => {
            ops.push({ op: 'storage.remove', bucket, paths });
            return { data: paths, error: null };
          }
        };
      }
    },
    from(table) {
      const filters = {};
      const makeChain = () => ({
        select() {
          return makeChain();
        },
        eq(col, val) {
          filters[col] = val;
          return makeChain();
        },
        in(col, vals) {
          filters[col] = vals;
          return makeChain();
        },
        order() {
          return makeChain();
        },
        limit() {
          return makeChain();
        },
        maybeSingle: async () => {
          ops.push({ op: 'maybeSingle', table, filters: { ...filters } });
          if (table === 'student_profiles') return { data: studentProfile, error: null };
          if (table === 'skills') return { data: existingSkill, error: null };
          if (table === 'resumes') return { data: activeResume, error: null };
          if (table === 'jobs') return { data: singleJob, error: null };
          if (table === 'applications') return { data: existingApp, error: null };
          return { data: null, error: null };
        },
        then(resolve, reject) {
          const run = async () => {
            ops.push({ op: 'select.list', table, filters: { ...filters } });
            if (table === 'jobs') return { data: jobs, error: null };
            if (table === 'job_skills') return { data: jobSkills, error: null };
            if (table === 'job_eligibility_criteria') return { data: jobCriteria, error: null };
            if (table === 'student_backlogs') return { data: backlogs, error: null };
            if (table === 'resumes') return { data: activeResume ? [activeResume] : [], error: null };
            return { data: [], error: null };
          };
          return run().then(resolve, reject);
        },
        insert(payload) {
          const row = Array.isArray(payload) ? payload[0] : payload;
          const finish = async () => {
            ops.push({ op: 'insert', table, payload: row });
            return { data: { id: `${table}-new-1`, ...row }, error: null };
          };
          return {
            select: () => ({ single: finish }),
            then: (resolve, reject) => finish().then(resolve, reject)
          };
        },
        upsert(payload) {
          ops.push({ op: 'upsert', table, payload });
          return Promise.resolve({ data: payload, error: null });
        },
        update(payload) {
          const updFilters = {};
          const finish = async () => {
            ops.push({ op: 'update', table, payload, filters: { ...updFilters } });
            return { data: { id: updFilters.id || 'row-1', ...payload }, error: null };
          };
          const chain = {
            eq(col, val) {
              updFilters[col] = val;
              return chain;
            },
            select: () => ({ single: finish }),
            then: (resolve, reject) => finish().then(resolve, reject)
          };
          return chain;
        },
        delete() {
          const delFilters = {};
          const finish = async () => {
            ops.push({ op: 'delete', table, filters: { ...delFilters } });
            return { data: null, error: null };
          };
          const chain = {
            eq(col, val) {
              delFilters[col] = val;
              return chain;
            },
            then: (resolve, reject) => finish().then(resolve, reject)
          };
          return chain;
        }
      });
      return makeChain();
    }
  };

  const controller = createStudentController({
    getAdmin: () => adminClient,
    isConfigured: () => true,
    auditLog: async (ev) => {
      auditEvents.push(ev);
      return { ok: true };
    }
  });

  return { controller, ops, auditEvents };
}

describe('Phase 1B - Student Ecosystem, Resumes & Jobs Controller', () => {
  it('adds a skill by inserting into skills catalog if missing and upserting student_skills', async () => {
    const { controller, ops, auditEvents } = createStudentMockDb({ existingSkill: null });
    const req = {
      user: { id: 'auth-stud-1' },
      body: { skillName: 'React.js', category: 'technical', proficiencyLevel: 'advanced' }
    };
    const res = createMockRes();

    await controller.addStudentSkill(req, res);

    assert.equal(res.statusCode, 201);
    assert.equal(res.body.success, true);
    assert.equal(res.body.skill.name, 'React.js');
    assert.ok(
      ops.some(
        (o) =>
          o.op === 'insert' &&
          o.table === 'skills' &&
          o.payload.skill_name === 'React.js' &&
          o.payload.category === 'technical' &&
          !('normalized_name' in o.payload)
      )
    );
    assert.ok(ops.some((o) => o.op === 'upsert' && o.table === 'student_skills' && o.payload.student_id === 'sp-1'));
    assert.ok(auditEvents.some((e) => e.actionType === 'STUDENT_SKILL_UPSERTED'));

    // Rejects proficiency values not allowed by student_skills_proficiency_level_check
    const badProfRes = createMockRes();
    await controller.addStudentSkill(
      { user: { id: 'auth-stud-1' }, body: { skillName: 'SQL', category: 'database', proficiencyLevel: 'expert' } },
      badProfRes
    );
    assert.equal(badProfRes.statusCode, 400);
  });

  it('creates and deletes experiences, backlogs, and preferences scoped by student_profiles.id', async () => {
    const { controller, ops } = createStudentMockDb();

    const expRes = createMockRes();
    await controller.addStudentExperience(
      { user: { id: 'auth-stud-1' }, body: { experienceType: 'project', title: 'CampusHire', technologies: 'React, Node' } },
      expRes
    );
    assert.equal(expRes.statusCode, 201);
    assert.ok(ops.some((o) => o.op === 'insert' && o.table === 'student_experiences' && o.payload.student_id === 'sp-1'));

    const backlogRes = createMockRes();
    await controller.addStudentBacklog(
      { user: { id: 'auth-stud-1' }, body: { subjectName: 'OS', semester: 4, status: 'active' } },
      backlogRes
    );
    assert.equal(backlogRes.statusCode, 201);
    assert.ok(ops.some((o) => o.op === 'insert' && o.table === 'student_backlogs' && o.payload.student_id === 'sp-1'));

    const prefRes = createMockRes();
    await controller.addStudentPreference(
      { user: { id: 'auth-stud-1' }, body: { preferenceType: 'job_role', preferenceValue: 'Software Engineer' } },
      prefRes
    );
    assert.equal(prefRes.statusCode, 201);
    assert.ok(
      ops.some(
        (o) =>
          o.op === 'insert' &&
          o.table === 'student_job_preferences' &&
          o.payload.student_id === 'sp-1' &&
          o.payload.preference_type === 'job_role'
      )
    );

    const invalidPrefRes = createMockRes();
    await controller.addStudentPreference(
      { user: { id: 'auth-stud-1' }, body: { preferenceType: 'work_mode', preferenceValue: 'part-time' } },
      invalidPrefRes
    );
    assert.equal(invalidPrefRes.statusCode, 400);
  });

  it('rejects oversized (>2MB) and invalid-MIME resumes cleanly', async () => {
    const { controller } = createStudentMockDb();

    const oversizedBuffer = Buffer.alloc(2 * 1024 * 1024 + 10, 'a');
    const largeRes = createMockRes();
    await controller.uploadStudentResume(
      {
        user: { id: 'auth-stud-1' },
        body: {
          fileName: 'big.pdf',
          mimeType: 'application/pdf',
          fileBase64: oversizedBuffer.toString('base64')
        }
      },
      largeRes
    );
    assert.equal(largeRes.statusCode, 400);
    assert.equal(largeRes.body.code, 'FILE_TOO_LARGE');

    const badMimeRes = createMockRes();
    await controller.uploadStudentResume(
      {
        user: { id: 'auth-stud-1' },
        body: {
          fileName: 'script.exe',
          mimeType: 'application/octet-stream',
          fileBase64: Buffer.from('hello').toString('base64')
        }
      },
      badMimeRes
    );
    assert.equal(badMimeRes.statusCode, 400);
    assert.equal(badMimeRes.body.code, 'INVALID_FILE_TYPE');
  });

  it('uploads PDF resume to private bucket, saves resumes row with extracted skills, supports signed download & delete', async () => {
    const { controller, ops, auditEvents } = createStudentMockDb();
    const samplePdfContent = Buffer.from('%PDF-1.4\nSkills: React.js Python SQL Node.js Git\n%%EOF');

    const uploadRes = createMockRes();
    await controller.uploadStudentResume(
      {
        user: { id: 'auth-stud-1' },
        body: {
          fileName: 'my_resume.pdf',
          mimeType: 'application/pdf',
          fileBase64: samplePdfContent.toString('base64')
        }
      },
      uploadRes
    );

    assert.equal(uploadRes.statusCode, 201);
    assert.equal(uploadRes.body.success, true);
    assert.equal(uploadRes.body.resume.file_type, 'pdf');
    assert.match(uploadRes.body.resume.storage_path, /^auth-stud-1\/\d+_my_resume\.pdf$/);
    assert.ok(uploadRes.body.resume.extracted_skills.includes('Python'));
    assert.ok(ops.some((o) => o.op === 'storage.upload' && o.bucket === 'resumes'));
    assert.ok(ops.some((o) => o.op === 'insert' && o.table === 'resumes' && o.payload.student_id === 'sp-1' && o.payload.file_type === 'pdf'));
    assert.ok(auditEvents.some((e) => e.actionType === 'STUDENT_RESUME_UPLOADED'));

    const dlRes = createMockRes();
    await controller.getResumeDownloadUrl({ user: { id: 'auth-stud-1' }, params: { id: 'res-1' } }, dlRes);
    assert.equal(dlRes.statusCode, 200);
    assert.match(dlRes.body.url, /^https:\/\/example\.supabase\.co/);

    const delRes = createMockRes();
    await controller.deleteStudentResume({ user: { id: 'auth-stud-1' }, params: { id: 'res-1' } }, delRes);
    assert.equal(delRes.statusCode, 200);
    assert.ok(ops.some((o) => o.op === 'storage.remove' && o.bucket === 'resumes'));
  });

  it('computes live job eligibility and enforces duplicate/ineligibility protections on applyToJob', async () => {
    const { controller: jobsCtrl } = createStudentMockDb({
      jobs: [
        {
          id: 'job-open',
          title: 'SDE 1',
          employment_type: 'Full-Time',
          salary_min: 10,
          salary_max: 14,
          status: 'open',
          companies: { id: 'comp-1', company_name: 'Acme Tech', industry: 'Software', website_url: 'https://acme.test', approval_status: 'approved' }
        },
        {
          id: 'job-high-cgpa',
          title: 'Quant Dev',
          employment_type: 'Full-Time',
          salary_min: 20,
          salary_max: 25,
          status: 'open',
          companies: { id: 'comp-1', company_name: 'Acme Tech', industry: 'FinTech', approval_status: 'approved' }
        }
      ],
      jobSkills: [
        { job_id: 'job-open', skill_id: 'sk-1', requirement_type: 'required', skills: { id: 'sk-1', skill_name: 'React.js', category: 'technical' } }
      ],
      jobCriteria: [
        { job_id: 'job-open', degree: 'B.Tech', branch: 'CE', graduation_year: 2026, min_cgpa: 7.5, cgpa_scale: 10, max_active_backlogs: 0 },
        { job_id: 'job-high-cgpa', degree: 'B.Tech', branch: 'CE', graduation_year: 2026, min_cgpa: 9.5, cgpa_scale: 10, max_active_backlogs: 0 }
      ]
    });

    const jobsRes = createMockRes();
    await jobsCtrl.getStudentJobs({ user: { id: 'auth-stud-1' } }, jobsRes);
    assert.equal(jobsRes.statusCode, 200);
    assert.equal(jobsRes.body.jobs.length, 2);
    assert.equal(jobsRes.body.jobs[0].isEligible, true);
    assert.equal(jobsRes.body.jobs[0].company_name, 'Acme Tech');
    assert.equal(jobsRes.body.jobs[1].isEligible, false);

    // Duplicate application check
    const { controller: dupCtrl } = createStudentMockDb({
      singleJob: { id: 'job-open', title: 'SDE 1', status: 'open', companies: { approval_status: 'approved' } },
      existingApp: { id: 'app-existing-1' }
    });
    const dupRes = createMockRes();
    await dupCtrl.applyToJob({ user: { id: 'auth-stud-1' }, body: { jobId: 'job-open' } }, dupRes);
    assert.equal(dupRes.statusCode, 409);
    assert.equal(dupRes.body.code, 'DUPLICATE_APPLICATION');

    // Valid application submission + application_status_history + audit_logs
    const { controller: okCtrl, ops, auditEvents } = createStudentMockDb({
      singleJob: { id: 'job-open', title: 'SDE 1', status: 'open', companies: { approval_status: 'approved' } },
      jobCriteria: [{ job_id: 'job-open', degree: 'B.Tech', branch: 'CE', graduation_year: 2026, min_cgpa: 7.5, cgpa_scale: 10 }]
    });
    const okRes = createMockRes();
    await okCtrl.applyToJob({ user: { id: 'auth-stud-1' }, body: { jobId: 'job-open' } }, okRes);
    assert.equal(okRes.statusCode, 201);
    assert.equal(okRes.body.application.status, 'Submitted');
    assert.equal(okRes.body.application.resume_id, 'res-1');
    assert.ok(ops.some((o) => o.op === 'insert' && o.table === 'application_status_history'));
    assert.ok(auditEvents.some((e) => e.actionType === 'APPLICATION_SUBMITTED'));
  });
});
