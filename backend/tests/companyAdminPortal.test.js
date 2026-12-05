import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { createCompanyController } from '../controllers/companyController.js';
import { createAdminController } from '../controllers/adminController.js';
import { dispatchNotifications } from '../lib/notificationService.js';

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

function createPortalMockDb({
  company = { id: 'comp-1', profile_id: 'auth-comp-1', company_name: 'Acme Tech', approval_status: 'approved' },
  jobs = [],
  applications = [],
  existingAppsForDelete = [],
  studentProfiles = [],
  profiles = [],
  placementReports = [],
  resumes = [],
  notifications = [],
  interviews = [],
  auditSettingRow = null
} = {}) {
  const ops = [];
  const auditEvents = [];

  const adminClient = {
    auth: {
      admin: {
        getUserById: async (uid) => ({ data: { user: { id: uid, email: `${uid}@example.com` } }, error: null })
      }
    },
    storage: {
      from(bucket) {
        return {
          createSignedUrl: async (path, ttl) => {
            ops.push({ op: 'storage.createSignedUrl', bucket, path, ttl });
            return { data: { signedUrl: `https://example.supabase.co/sign/${path}` }, error: null };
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
          if (table === 'companies') return { data: company, error: null };
          if (table === 'profiles') {
            const p = profiles.find((pr) => pr.id === filters.id) || { id: filters.id, role: 'student', full_name: 'Candidate', account_status: 'active' };
            return { data: p, error: null };
          }
          if (table === 'jobs') {
            const found = jobs.find((j) => (!filters.id || j.id === filters.id) && (!filters.company_id || j.company_id === filters.company_id));
            return { data: found || null, error: null };
          }
          if (table === 'applications') {
            const found = applications.find((a) => !filters.id || a.id === filters.id) || null;
            return { data: found, error: null };
          }
          if (table === 'student_profiles') {
            const found = studentProfiles.find((s) => !filters.id || s.id === filters.id) || null;
            return { data: found, error: null };
          }
          if (table === 'resumes') {
            const found = resumes.find((r) => !filters.id || r.id === filters.id) || null;
            return { data: found, error: null };
          }
          if (table === 'audit_logs') {
            return { data: auditSettingRow, error: null };
          }
          return { data: null, error: null };
        },
        then(resolve, reject) {
          const run = async () => {
            ops.push({ op: 'select.list', table, filters: { ...filters } });
            if (table === 'companies') return { data: company ? [company] : [], error: null };
            if (table === 'jobs') return { data: jobs, error: null };
            if (table === 'applications') {
              if (filters.job_id && !Array.isArray(filters.job_id)) {
                return { data: existingAppsForDelete, error: null };
              }
              return { data: applications, error: null };
            }
            if (table === 'student_profiles') return { data: studentProfiles, error: null };
            if (table === 'profiles') return { data: profiles, error: null };
            if (table === 'placement_reports') return { data: placementReports, error: null };
            if (table === 'notifications') return { data: notifications, error: null };
            if (table === 'interviews') return { data: interviews, error: null };
            return { data: [], error: null };
          };
          return run().then(resolve, reject);
        },
        insert(payload) {
          const rows = Array.isArray(payload) ? payload : [payload];
          const first = rows[0];
          const finish = async () => {
            ops.push({ op: 'insert', table, payload: Array.isArray(payload) ? rows : first });
            return { data: { id: `${table}-new-1`, ...first }, error: null };
          };
          return {
            select: () => ({ single: finish }),
            then: (resolve, reject) => finish().then(resolve, reject)
          };
        },
        update(payload) {
          const updFilters = {};
          const finish = async () => {
            ops.push({ op: 'update', table, payload, filters: { ...updFilters } });
            return { data: { id: updFilters.id || 'row-1', ...payload, student_profiles: { student_id: 'auth-stud-1' } }, error: null };
          };
          const chain = {
            eq(col, val) {
              updFilters[col] = val;
              return chain;
            },
            select: () => ({
              single: finish,
              maybeSingle: finish
            }),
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

  const companyCtrl = createCompanyController({
    getAdmin: () => adminClient,
    isConfigured: () => true,
    auditLog: async (ev) => {
      auditEvents.push(ev);
      return { ok: true };
    }
  });

  const adminCtrl = createAdminController({
    getAdmin: () => adminClient,
    isConfigured: () => true,
    auditLog: async (ev) => {
      auditEvents.push(ev);
      return { ok: true };
    }
  });

  return { companyCtrl, adminCtrl, ops, auditEvents };
}

describe('Phase 1D - Company Portal Controller', () => {
  it('updates company profile and recruiter name scoped to authenticated company', async () => {
    const { companyCtrl, ops, auditEvents } = createPortalMockDb();
    const res = createMockRes();
    await companyCtrl.updateCompanyProfile(
      {
        user: { id: 'auth-comp-1', email: 'hr@acme.test', company: { id: 'comp-1' } },
        body: {
          company_name: 'Acme Engineering',
          industry: 'Cloud Software',
          website_url: 'https://acme.example.com',
          description: 'Building cloud infra',
          full_name: 'Sarah Lead'
        }
      },
      res
    );

    assert.equal(res.statusCode, 200);
    assert.equal(res.body.success, true);
    assert.ok(ops.some((o) => o.op === 'update' && o.table === 'companies' && o.filters.id === 'comp-1'));
    assert.ok(ops.some((o) => o.op === 'update' && o.table === 'profiles' && o.filters.id === 'auth-comp-1'));
    assert.ok(auditEvents.some((e) => e.actionType === 'COMPANY_PROFILE_UPDATED'));
  });

  it('creates a job with skills and eligibility criteria, and blocks deleting a job with applications', async () => {
    const { companyCtrl, ops, auditEvents } = createPortalMockDb({
      jobs: [{ id: 'job-1', company_id: 'comp-1', title: 'SDE 1' }],
      existingAppsForDelete: [{ id: 'app-1' }]
    });

    const createRes = createMockRes();
    await companyCtrl.createCompanyJob(
      {
        user: { id: 'auth-comp-1', company: { id: 'comp-1' } },
        body: {
          title: 'Backend Engineer',
          employment_type: 'full_time',
          work_mode: 'hybrid',
          location: 'Bengaluru',
          salary_min: 10,
          salary_max: 15,
          openings: 3,
          status: 'open',
          description: 'Node.js & Postgres role',
          skillIds: ['sk-1'],
          eligibilityCriteria: [{ degree: 'B.Tech', branch: 'CE', graduation_year: 2026, min_cgpa: 7.5 }]
        }
      },
      createRes
    );

    assert.equal(createRes.statusCode, 201);
    assert.ok(
      ops.some(
        (o) =>
          o.op === 'insert' &&
          o.table === 'jobs' &&
          o.payload.company_id === 'comp-1' &&
          o.payload.status === 'published'
      )
    );
    assert.ok(ops.some((o) => o.op === 'insert' && o.table === 'job_skills'));
    assert.ok(ops.some((o) => o.op === 'insert' && o.table === 'job_eligibility_criteria'));
    assert.ok(auditEvents.some((e) => e.actionType === 'COMPANY_JOB_CREATED'));

    const delRes = createMockRes();
    await companyCtrl.deleteCompanyJob(
      { user: { id: 'auth-comp-1', company: { id: 'comp-1' } }, params: { id: 'job-1' } },
      delRes
    );
    assert.equal(delRes.statusCode, 409);
    assert.equal(delRes.body.code, 'JOB_HAS_APPLICATIONS');
  });

  it('updates application status, schedules interviews, notifies students, and secures resume downloads', async () => {
    const { companyCtrl, ops, auditEvents } = createPortalMockDb({
      applications: [{ id: 'app-1', student_id: 'sp-1', job_id: 'job-1', status: 'Submitted', jobs: { id: 'job-1', title: 'SDE 1', company_id: 'comp-1' } }],
      studentProfiles: [{ id: 'sp-1', student_id: 'auth-stud-1' }],
      resumes: [{ id: 'res-1', student_id: 'sp-1', file_name: 'cv.pdf', storage_path: 'auth-stud-1/cv.pdf' }]
    });

    const statusRes = createMockRes();
    await companyCtrl.updateApplicationStatus(
      {
        user: { id: 'auth-comp-1', company: { id: 'comp-1', company_name: 'Acme Tech' } },
        params: { id: 'app-1' },
        body: { status: 'Shortlisted', note: 'Strong resume' }
      },
      statusRes
    );
    assert.equal(statusRes.statusCode, 200);
    assert.ok(ops.some((o) => o.op === 'insert' && o.table === 'application_status_history' && o.payload.new_status === 'Shortlisted'));
    assert.ok(ops.some((o) => o.op === 'insert' && o.table === 'notifications' && o.payload.recipient_profile_id === 'auth-stud-1'));
    assert.ok(auditEvents.some((e) => e.actionType === 'APPLICATION_STATUS_UPDATED'));

    const ivRes = createMockRes();
    await companyCtrl.scheduleApplicationInterview(
      {
        user: { id: 'auth-comp-1', company: { id: 'comp-1', company_name: 'Acme Tech' } },
        params: { id: 'app-1' },
        body: { roundName: 'Technical Round 1', interviewMode: 'online', scheduledAt: '2026-12-10T10:00:00Z', meetingLink: 'https://meet.test/1' }
      },
      ivRes
    );
    assert.equal(ivRes.statusCode, 201);
    assert.ok(ops.some((o) => o.op === 'insert' && o.table === 'interviews' && o.payload.round_name === 'Technical Round 1'));
    assert.ok(auditEvents.some((e) => e.actionType === 'INTERVIEW_SCHEDULED'));

    const dlRes = createMockRes();
    await companyCtrl.getApplicantResumeDownloadUrl(
      { user: { id: 'auth-comp-1', company: { id: 'comp-1' } }, params: { id: 'res-1' } },
      dlRes
    );
    assert.equal(dlRes.statusCode, 200);
    assert.match(dlRes.body.url, /^https:\/\/example\.supabase\.co\/sign\//);
  });
});

describe('Phase 1D - TPO / Admin Portal Controller', () => {
  it('computes overview metrics, updates company approvals, and verifies placement reports', async () => {
    const { adminCtrl, ops, auditEvents } = createPortalMockDb({
      company: { id: 'comp-1', profile_id: 'auth-comp-1', company_name: 'Acme Tech', approval_status: 'pending' },
      profiles: [{ id: 'auth-stud-1', role: 'student', full_name: 'Jane Student', account_status: 'active' }],
      studentProfiles: [{ id: 'sp-1', student_id: 'auth-stud-1', branch: 'CE', cgpa: 8.5, cgpa_scale: 10 }],
      jobs: [{ id: 'job-1', company_id: 'comp-1', title: 'SDE 1', status: 'open' }],
      placementReports: [{ id: 'rep-1', student_id: 'sp-1', company_id: 'comp-1', job_title: 'SDE 1', salary_amount: 12, status: 'approved' }]
    });

    const ovRes = createMockRes();
    await adminCtrl.getAdminOverview({ user: { id: 'auth-admin-1' } }, ovRes);
    assert.equal(ovRes.statusCode, 200);
    assert.equal(ovRes.body.metrics.totalStudents, 1);
    assert.equal(ovRes.body.metrics.placementRate, 100);
    assert.equal(ovRes.body.metrics.averagePackage, 12);

    const appRes = createMockRes();
    await adminCtrl.updateCompanyApproval(
      { user: { id: 'auth-admin-1' }, params: { id: 'comp-1' }, body: { approvalStatus: 'approved', note: 'Verified PAN' } },
      appRes
    );
    assert.equal(appRes.statusCode, 200);
    assert.ok(ops.some((o) => o.op === 'update' && o.table === 'companies' && o.payload.approval_status === 'approved'));
    assert.ok(auditEvents.some((e) => e.actionType === 'COMPANY_APPROVAL_UPDATED'));

    const repRes = createMockRes();
    await adminCtrl.createPlacementReport(
      {
        user: { id: 'auth-admin-1' },
        body: { studentProfileId: 'sp-1', companyId: 'comp-1', jobTitle: 'SDE 1', placementType: 'full_time', salaryAmount: 14 }
      },
      repRes
    );
    assert.equal(repRes.statusCode, 201);
    assert.ok(ops.some((o) => o.op === 'insert' && o.table === 'placement_reports' && o.payload.salary_amount === 14));
    assert.ok(auditEvents.some((e) => e.actionType === 'PLACEMENT_REPORT_CREATED'));
  });

  it('publishes broadcast notices to student notifications and persists TPO settings in audit_logs', async () => {
    const { adminCtrl, ops, auditEvents } = createPortalMockDb({
      profiles: [{ id: 'auth-stud-1', role: 'student', full_name: 'Jane', account_status: 'active' }]
    });

    const noticeRes = createMockRes();
    await adminCtrl.createAdminNotice(
      {
        user: { id: 'auth-admin-1' },
        body: { title: 'Drive Alert', message: 'Report at 9 AM', target: 'All Students', category: 'Drive Alert' }
      },
      noticeRes
    );
    assert.equal(noticeRes.statusCode, 201);
    assert.ok(ops.some((o) => o.op === 'insert' && o.table === 'notifications'));
    assert.ok(auditEvents.some((e) => e.actionType === 'ADMIN_NOTICE_PUBLISHED'));

    const setRes = createMockRes();
    await adminCtrl.updateAdminSettings(
      {
        user: { id: 'auth-admin-1' },
        body: { cellName: 'CHARUSAT T&P', directorName: 'Dr. Patel', minPlacementCgpa: '7.0', maxOffersAllowed: '2' }
      },
      setRes
    );
    assert.equal(setRes.statusCode, 200);
    assert.ok(auditEvents.some((e) => e.actionType === 'TPO_SETTINGS_UPDATED'));
  });

  it('enriches student notifications with interview details and marks all notifications read', async () => {
    const { adminCtrl, ops } = createPortalMockDb({
      notifications: [
        {
          id: 'notif-1',
          recipient_profile_id: 'auth-stud-1',
          notification_type: 'interview_scheduled',
          title: 'Interview Scheduled: SDE 1 (Technical Round 1)',
          message: 'Acme Tech scheduled your interview.',
          related_entity_type: 'interviews',
          related_entity_id: 'iv-1',
          is_read: false,
          created_at: '2026-12-05T01:00:00Z'
        }
      ],
      interviews: [
        {
          id: 'iv-1',
          round_name: 'Technical Round 1',
          interview_mode: 'online',
          scheduled_at: '2026-12-10T10:00:00Z',
          meeting_link: 'https://meet.example.com/room-1',
          venue: null,
          instructions: 'Keep webcam on',
          status: 'scheduled',
          applications: { id: 'app-1', jobs: { id: 'job-1', title: 'SDE 1', companies: { company_name: 'Acme Tech' } } }
        }
      ]
    });

    const getRes = createMockRes();
    await adminCtrl.getMyNotifications({ user: { id: 'auth-stud-1' } }, getRes);
    assert.equal(getRes.statusCode, 200);
    assert.equal(getRes.body.unreadCount, 1);
    assert.equal(getRes.body.notifications[0].details.kind, 'interview');
    assert.equal(getRes.body.notifications[0].details.meeting_link, 'https://meet.example.com/room-1');
    assert.equal(getRes.body.notifications[0].details.instructions, 'Keep webcam on');

    const readAllRes = createMockRes();
    await adminCtrl.markAllNotificationsRead({ user: { id: 'auth-stud-1' } }, readAllRes);
    assert.equal(readAllRes.statusCode, 200);
    assert.ok(ops.some((o) => o.op === 'update' && o.table === 'notifications' && o.filters.recipient_profile_id === 'auth-stud-1'));

    const delNotifRes = createMockRes();
    await adminCtrl.deleteMyNotification({ user: { id: 'auth-stud-1' }, params: { id: 'notif-1' } }, delNotifRes);
    assert.equal(delNotifRes.statusCode, 200);
    assert.ok(ops.some((o) => o.op === 'delete' && o.table === 'notifications' && o.filters.id === 'notif-1'));
  });

  it('dispatches notification emails via transport and records email_status / email_sent_at / email_error', async () => {
    const { ops } = createPortalMockDb();
    const sentEmails = [];

    const mockDb = {
      auth: {
        admin: {
          getUserById: async (uid) => ({ data: { user: { id: uid, email: `${uid}@example.com` } }, error: null })
        }
      },
      from(table) {
        return {
          insert: async (payload) => {
            ops.push({ op: 'insert', table, payload });
            return { data: payload, error: null };
          },
          update(payload) {
            const filters = {};
            const chain = {
              eq(col, val) {
                filters[col] = val;
                return chain;
              },
              then(resolve) {
                ops.push({ op: 'update', table, payload, filters });
                return Promise.resolve({ data: null, error: null }).then(resolve);
              }
            };
            return chain;
          }
        };
      }
    };

    const okResult = await dispatchNotifications(mockDb, {
      recipientProfileIds: ['u-1'],
      notificationType: 'announcement',
      title: 'Placement Drive',
      message: 'Check portal for drive details',
      relatedEntityType: 'broadcast',
      relatedEntityId: 'b-1',
      emailTransport: async (mail) => {
        sentEmails.push(mail);
      }
    });
    assert.equal(okResult.ok, true);
    assert.equal(okResult.emailSummary.sent, 1);
    assert.equal(sentEmails[0].to, 'u-1@example.com');
    assert.ok(ops.some((o) => o.op === 'update' && o.table === 'notifications' && o.payload.email_status === 'sent'));

    const failResult = await dispatchNotifications(mockDb, {
      recipientProfileIds: ['u-2'],
      notificationType: 'urgent_alert',
      title: 'Urgent Update',
      message: 'Check schedule',
      emailTransport: async () => {
        throw new Error('SMTP 550 rejected');
      }
    });
    assert.equal(failResult.ok, true);
    assert.equal(failResult.emailSummary.failed, 1);
    assert.ok(
      ops.some(
        (o) =>
          o.op === 'update' &&
          o.table === 'notifications' &&
          o.payload.email_status === 'failed' &&
          o.payload.email_error.includes('SMTP 550 rejected')
      )
    );
  });
});
