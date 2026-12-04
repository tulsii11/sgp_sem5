import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { createAuthController } from '../controllers/authController.js';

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

function createRegistrationMocks({
  signUpResult,
  getUserByIdResult,
  existingProfile = null,
  existingCompany = null,
  existingStudent = null,
  profileUpdateResult = null,
  profileInsertResult = null,
  companyInsertResult = null,
  studentInsertResult = null
} = {}) {
  const dbOps = [];
  const auditEvents = [];

  const adminClient = {
    auth: {
      admin: {
        getUserById: async (userId) => {
          dbOps.push({ op: 'auth.admin.getUserById', userId });
          if (getUserByIdResult) {
            return getUserByIdResult;
          }
          const user = signUpResult?.data?.user || { id: userId, email: 'hr@acme.com' };
          return { data: { user }, error: null };
        },
        deleteUser: async (userId) => {
          dbOps.push({ op: 'auth.admin.deleteUser', userId });
          return { data: { user: null }, error: null };
        }
      }
    },
    from(table) {
      return {
        select() {
          return {
            eq(col, val) {
              return {
                maybeSingle: async () => {
                  dbOps.push({ op: 'select.maybeSingle', table, col, val });
                  if (table === 'profiles') return { data: existingProfile, error: null };
                  if (table === 'companies') return { data: existingCompany, error: null };
                  if (table === 'student_profiles') return { data: existingStudent, error: null };
                  return { data: null, error: null };
                }
              };
            }
          };
        },
        insert(payload) {
          const record = Array.isArray(payload) ? payload[0] : payload;
          const finishInsert = async () => {
            dbOps.push({ op: 'insert', table, payload: record });
            if (table === 'profiles') {
              return profileInsertResult || { data: { ...record }, error: null };
            }
            if (table === 'companies') {
              return companyInsertResult || {
                data: { id: 'comp-1', ...record },
                error: null
              };
            }
            if (table === 'student_profiles') {
              return studentInsertResult || {
                data: { id: 'stud-1', ...record },
                error: null
              };
            }
            return { data: record, error: null };
          };
          return {
            select() {
              return {
                single: finishInsert
              };
            },
            then(resolve, reject) {
              return finishInsert().then(resolve, reject);
            }
          };
        },
        update(payload) {
          return {
            eq(col, val) {
              const finishUpdate = async () => {
                dbOps.push({ op: 'update', table, col, val, payload });
                if (table === 'profiles') {
                  return profileUpdateResult || {
                    data: { id: val, ...payload },
                    error: null
                  };
                }
                return { data: { id: val, ...payload }, error: null };
              };
              return {
                select() {
                  return {
                    single: finishUpdate
                  };
                },
                then(resolve, reject) {
                  return finishUpdate().then(resolve, reject);
                }
              };
            }
          };
        },
        delete() {
          return {
            eq: async (col, val) => {
              dbOps.push({ op: 'delete', table, col, val });
              return { data: null, error: null };
            }
          };
        }
      };
    }
  };

  const anonClient = {
    auth: {
      signUp: async (args) => {
        dbOps.push({ op: 'auth.signUp', email: args.email, options: args.options });
        return signUpResult;
      },
      resend: async (args) => {
        dbOps.push({ op: 'auth.resend', args });
        return { data: {}, error: null };
      }
    }
  };

  const controller = createAuthController({
    getAdmin: () => adminClient,
    createAnonClient: () => anonClient,
    isConfigured: () => true,
    auditLog: async (event) => {
      auditEvents.push(event);
    }
  });

  return { controller, dbOps, auditEvents };
}

function createLoginMocks({
  profile = null,
  profileError = null,
  company = null,
  companyError = null
} = {}) {
  const auditEvents = [];

  const adminClient = {
    from(table) {
      return {
        select() {
          return {
            eq() {
              return {
                maybeSingle: async () => {
                  if (table === 'profiles') return { data: profile, error: profileError };
                  if (table === 'companies') return { data: company, error: companyError };
                  return { data: null, error: null };
                }
              };
            }
          };
        }
      };
    }
  };

  const controller = createAuthController({
    getAdmin: () => adminClient,
    createAnonClient: () => ({ auth: {} }),
    isConfigured: () => true,
    auditLog: async (event) => {
      auditEvents.push(event);
    }
  });

  return { controller, auditEvents };
}

describe('Backend Company Authentication & Registration Controller', () => {
  it('registers a valid company, creates profiles(role=company) and pending companies row, skips student_profiles, and withholds session', async () => {
    const userId = 'user-comp-1';
    const { controller, dbOps, auditEvents } = createRegistrationMocks({
      signUpResult: {
        data: {
          user: { id: userId, email: 'hr@acme.com', email_confirmed_at: null },
          session: null
        },
        error: null
      }
    });

    const req = {
      body: {
        role: 'company',
        name: 'Acme Corp',
        email: 'hr@acme.com',
        department: 'FinTech',
        password: 'Password123!'
      },
      headers: { origin: 'http://localhost:5173', 'user-agent': 'node-test' },
      ip: '127.0.0.1'
    };
    const res = createMockRes();

    await controller.register(req, res);

    assert.equal(res.statusCode, 201);
    assert.equal(res.body.success, true);
    assert.equal(res.body.companyPendingApproval, true);
    assert.equal(res.body.emailConfirmationRequired, true);
    assert.equal(res.body.session, undefined);
    assert.equal(res.body.profile.role, 'company');
    assert.equal(res.body.profile.company.company_name, 'Acme Corp');
    assert.equal(res.body.profile.company.industry, 'FinTech');
    assert.equal(res.body.profile.company.approval_status, 'pending');

    const companyInsert = dbOps.find((o) => o.op === 'insert' && o.table === 'companies');
    assert.ok(companyInsert, 'Expected companies row insert');
    assert.equal(companyInsert.payload.profile_id, userId);
    assert.equal(companyInsert.payload.approval_status, 'pending');

    const studentInsert = dbOps.find((o) => o.op === 'insert' && o.table === 'student_profiles');
    assert.equal(studentInsert, undefined);

    const signUpCall = dbOps.find((o) => o.op === 'auth.signUp');
    assert.equal(signUpCall.options.emailRedirectTo, 'http://localhost:5173/verify-email');
    assert.ok(auditEvents.some((e) => e.actionType === 'COMPANY_REGISTERED_PENDING'));
  });

  it('updates trigger-created profiles(role=student) stub to role=company and creates pending companies row', async () => {
    const userId = 'user-comp-trigger-1';
    const createdIso = '2026-12-03T17:22:23.430Z';
    const { controller, dbOps } = createRegistrationMocks({
      signUpResult: {
        data: {
          user: {
            id: userId,
            email: 'hr@triggerco.com',
            email_confirmed_at: null,
            last_sign_in_at: null,
            created_at: '2026-12-03T17:22:23.433Z',
            confirmation_sent_at: '2026-12-03T17:22:23.468Z'
          },
          session: null
        },
        error: null
      },
      existingProfile: {
        id: userId,
        role: 'student',
        full_name: 'HIT STUDENT',
        account_status: 'active',
        created_at: createdIso,
        updated_at: createdIso
      }
    });

    const req = {
      body: {
        role: 'company',
        name: 'Trigger Co',
        email: 'hr@triggerco.com',
        department: 'AI',
        password: 'Password123!'
      },
      headers: { origin: 'http://localhost:5173' }
    };
    const res = createMockRes();

    await controller.register(req, res);

    assert.equal(res.statusCode, 201);
    assert.equal(res.body.companyPendingApproval, true);
    assert.equal(res.body.profile.role, 'company');
    assert.equal(res.body.profile.full_name, 'Trigger Co');
    assert.equal(res.body.profile.company.company_name, 'Trigger Co');
    assert.equal(res.body.profile.company.approval_status, 'pending');

    const profUpdate = dbOps.find((o) => o.op === 'update' && o.table === 'profiles');
    assert.ok(profUpdate, 'Expected profiles update to overwrite trigger default student role');
    assert.equal(profUpdate.payload.role, 'company');
    assert.equal(profUpdate.payload.full_name, 'Trigger Co');

    const companyInsert = dbOps.find((o) => o.op === 'insert' && o.table === 'companies');
    assert.ok(companyInsert, 'Expected companies row insert');
    assert.equal(dbOps.some((o) => o.op === 'insert' && o.table === 'student_profiles'), false);
  });

  it('registers company when Supabase mailer_autoconfirm is enabled (fresh session + trigger stub), updating role=company and withholding session', async () => {
    const userId = 'user-comp-autoconfirm-1';
    const { controller, dbOps } = createRegistrationMocks({
      signUpResult: {
        data: {
          user: {
            id: userId,
            email: 'hr@autoconfirm.com',
            created_at: '2026-12-03T18:34:44.099Z',
            email_confirmed_at: '2026-12-03T18:34:44.117Z',
            last_sign_in_at: '2026-12-03T18:34:44.122Z'
          },
          session: { access_token: 'fresh-jwt', refresh_token: 'fresh-rt' }
        },
        error: null
      },
      existingProfile: {
        id: userId,
        role: 'student',
        full_name: 'HIT NEW COMPANY',
        account_status: 'active',
        created_at: '2026-12-03T18:34:44.099Z',
        updated_at: '2026-12-03T18:34:44.099Z'
      }
    });

    const req = {
      body: {
        role: 'company',
        name: 'HIT NEW COMPANY',
        email: 'hr@autoconfirm.com',
        department: 'AI',
        password: 'Password123!'
      },
      headers: { origin: 'http://localhost:5173' }
    };
    const res = createMockRes();

    await controller.register(req, res);

    assert.equal(res.statusCode, 201);
    assert.equal(res.body.companyPendingApproval, true);
    assert.equal(res.body.emailConfirmationRequired, false);
    assert.equal(res.body.session, undefined);
    assert.equal(res.body.profile.role, 'company');
    assert.equal(res.body.profile.company.approval_status, 'pending');
    assert.equal(dbOps.some((o) => o.op === 'insert' && o.table === 'companies'), true);
  });

  it('rejects previously confirmed duplicate account even if email_confirmed_at is set when no fresh session exists', async () => {
    const userId = 'user-confirmed-dup-1';
    const { controller, dbOps } = createRegistrationMocks({
      signUpResult: {
        data: {
          user: {
            id: userId,
            email: 'existing@acme.com',
            created_at: '2026-12-03T18:00:00.000Z',
            email_confirmed_at: '2026-12-03T18:01:00.000Z'
          },
          session: null
        },
        error: null
      },
      existingProfile: {
        id: userId,
        role: 'student',
        full_name: 'Existing User',
        account_status: 'active',
        created_at: '2026-12-03T18:00:00.000Z',
        updated_at: '2026-12-03T18:00:00.000Z'
      }
    });

    const req = {
      body: {
        role: 'company',
        name: 'Hijack Co',
        email: 'existing@acme.com',
        department: 'AI',
        password: 'Password123!'
      },
      headers: {}
    };
    const res = createMockRes();

    await controller.register(req, res);

    assert.equal(res.statusCode, 409);
    assert.equal(res.body.code, 'DUPLICATE_EMAIL');
    assert.equal(dbOps.some((o) => o.op === 'insert' && o.table === 'companies'), false);
  });

  it('rejects re-registration on pre-existing unconfirmed profile when confirmation_sent_at diverges from created_at', async () => {
    const userId = 'user-stale-1';
    const { controller, dbOps } = createRegistrationMocks({
      signUpResult: {
        data: {
          user: {
            id: userId,
            email: 'stale@example.com',
            email_confirmed_at: null,
            last_sign_in_at: null,
            created_at: '2026-12-03T17:00:00.000Z',
            confirmation_sent_at: '2026-12-03T17:20:00.000Z'
          },
          session: null
        },
        error: null
      },
      existingProfile: {
        id: userId,
        role: 'student',
        full_name: 'Existing Student',
        account_status: 'active',
        created_at: '2026-12-03T17:00:00.000Z',
        updated_at: '2026-12-03T17:00:00.000Z'
      }
    });

    const req = {
      body: {
        role: 'company',
        name: 'Hijack Co',
        email: 'stale@example.com',
        department: 'AI',
        password: 'Password123!'
      },
      headers: {}
    };
    const res = createMockRes();

    await controller.register(req, res);

    assert.equal(res.statusCode, 409);
    assert.equal(res.body.code, 'DUPLICATE_EMAIL');
    assert.equal(dbOps.some((o) => o.op === 'update' && o.table === 'profiles'), false);
    assert.equal(dbOps.some((o) => o.op === 'insert' && o.table === 'companies'), false);
  });

  it('preserves student registration regression without inserting companies', async () => {
    const userId = 'user-stud-1';
    const { controller, dbOps } = createRegistrationMocks({
      signUpResult: {
        data: {
          user: { id: userId, email: 'student@college.edu', email_confirmed_at: null },
          session: null
        },
        error: null
      }
    });

    const req = {
      body: {
        role: 'student',
        name: 'Aarav Patel',
        email: 'student@college.edu',
        department: 'Computer Engineering',
        password: 'Password123!'
      },
      headers: { origin: 'http://localhost:5173' }
    };
    const res = createMockRes();

    await controller.register(req, res);

    assert.equal(res.statusCode, 201);
    assert.equal(res.body.success, true);
    assert.equal(res.body.companyPendingApproval, false);
    assert.equal(res.body.emailConfirmationRequired, true);
    assert.equal(res.body.profile.role, 'student');

    const studentInsert = dbOps.find((o) => o.op === 'insert' && o.table === 'student_profiles');
    assert.ok(studentInsert, 'Expected student_profiles insert');
    assert.equal(studentInsert.payload.student_id, userId);

    const companyInsert = dbOps.find((o) => o.op === 'insert' && o.table === 'companies');
    assert.equal(companyInsert, undefined);
  });

  it('rejects duplicate company email when Auth returns already registered error', async () => {
    const { controller, dbOps } = createRegistrationMocks({
      signUpResult: {
        data: { user: null, session: null },
        error: { message: 'User already registered' }
      }
    });

    const req = {
      body: {
        role: 'company',
        name: 'Acme Corp',
        email: 'hr@acme.com',
        department: 'FinTech',
        password: 'Password123!'
      },
      headers: {}
    };
    const res = createMockRes();

    await controller.register(req, res);

    assert.equal(res.statusCode, 409);
    assert.equal(res.body.code, 'DUPLICATE_EMAIL');
    assert.equal(dbOps.some((o) => o.op === 'insert' && o.table === 'companies'), false);
  });

  it('rejects GoTrue obfuscated duplicate signUp when getUserById fails (and deletes nothing)', async () => {
    const { controller, dbOps } = createRegistrationMocks({
      signUpResult: {
        data: { user: { id: 'fake-obfuscated-id', email: 'hr@acme.com' }, session: null },
        error: null
      },
      getUserByIdResult: {
        data: { user: null },
        error: { status: 404, message: 'User not found' }
      }
    });

    const req = {
      body: {
        role: 'company',
        name: 'Acme Corp',
        email: 'hr@acme.com',
        department: 'FinTech',
        password: 'Password123!'
      },
      headers: {}
    };
    const res = createMockRes();

    await controller.register(req, res);

    assert.equal(res.statusCode, 409);
    assert.equal(res.body.code, 'DUPLICATE_EMAIL');
    assert.equal(dbOps.some((o) => o.op === 'insert'), false);
    assert.equal(dbOps.some((o) => o.op === 'auth.admin.deleteUser'), false);
  });

  it('rolls back inserted profile without deleting unverified Auth user when session is absent and companies insert fails', async () => {
    const { controller, dbOps } = createRegistrationMocks({
      signUpResult: {
        data: { user: { id: 'user-comp-fail', email: 'fail@acme.com' }, session: null },
        error: null
      },
      companyInsertResult: {
        data: null,
        error: { message: 'constraint error' }
      }
    });

    const req = {
      body: {
        role: 'company',
        name: 'Fail Corp',
        email: 'fail@acme.com',
        department: 'Cloud',
        password: 'Password123!'
      },
      headers: {}
    };
    const res = createMockRes();

    await controller.register(req, res);

    assert.equal(res.statusCode, 500);
    assert.equal(dbOps.some((o) => o.op === 'delete' && o.table === 'profiles'), true);
    assert.equal(dbOps.some((o) => o.op === 'auth.admin.deleteUser'), false);
  });

  it('rejects non-registerable roles such as admin with 403 ROLE_REGISTRATION_FORBIDDEN', async () => {
    const { controller } = createRegistrationMocks();
    const req = {
      body: {
        role: 'admin',
        name: 'Rogue Admin',
        email: 'rogue@acme.com',
        password: 'Password123!'
      },
      headers: {}
    };
    const res = createMockRes();

    await controller.register(req, res);
    assert.equal(res.statusCode, 403);
    assert.equal(res.body.code, 'ROLE_REGISTRATION_FORBIDDEN');
  });

  it('allows approved company login on verifyLogin', async () => {
    const { controller, auditEvents } = createLoginMocks({
      profile: {
        id: 'comp-user-1',
        role: 'company',
        full_name: 'Acme Corp',
        account_status: 'active',
        must_change_password: false
      },
      company: {
        id: 'company-row-1',
        company_name: 'Acme Corp',
        industry: 'Software',
        approval_status: 'approved'
      }
    });

    const req = {
      authUser: { id: 'comp-user-1', email: 'hr@acme.com', email_confirmed_at: '2026-01-01T00:00:00Z' },
      body: { selectedRole: 'company' },
      headers: {}
    };
    const res = createMockRes();

    await controller.verifyLogin(req, res);

    assert.equal(res.statusCode, 200);
    assert.equal(res.body.success, true);
    assert.equal(res.body.profile.role, 'company');
    assert.equal(res.body.profile.company.approval_status, 'approved');
    assert.ok(auditEvents.some((e) => e.actionType === 'AUTH_LOGIN_VERIFIED' && e.metadata?.role === 'company'));
  });

  it('blocks pending approval company with 403 COMPANY_PENDING_APPROVAL', async () => {
    const { controller, auditEvents } = createLoginMocks({
      profile: {
        id: 'comp-pending-1',
        role: 'company',
        full_name: 'Pending Co',
        account_status: 'active'
      },
      company: {
        id: 'company-row-2',
        company_name: 'Pending Co',
        approval_status: 'pending'
      }
    });

    const req = {
      authUser: { id: 'comp-pending-1', email: 'pending@co.com' },
      body: { selectedRole: 'company' },
      headers: {}
    };
    const res = createMockRes();

    await controller.verifyLogin(req, res);

    assert.equal(res.statusCode, 403);
    assert.equal(res.body.code, 'COMPANY_PENDING_APPROVAL');
    assert.match(res.body.error, /pending/i);
    assert.ok(auditEvents.some((e) => e.actionType === 'AUTH_LOGIN_DENIED' && e.metadata?.reason === 'COMPANY_PENDING_APPROVAL'));
  });

  it('blocks rejected company with 403 COMPANY_REJECTED', async () => {
    const { controller } = createLoginMocks({
      profile: {
        id: 'comp-rej-1',
        role: 'company',
        full_name: 'Rejected Co',
        account_status: 'active'
      },
      company: {
        id: 'company-row-3',
        company_name: 'Rejected Co',
        approval_status: 'rejected'
      }
    });

    const req = {
      authUser: { id: 'comp-rej-1', email: 'rej@co.com' },
      body: { selectedRole: 'company' },
      headers: {}
    };
    const res = createMockRes();

    await controller.verifyLogin(req, res);

    assert.equal(res.statusCode, 403);
    assert.equal(res.body.code, 'COMPANY_REJECTED');
  });

  it('blocks company login when companies row is missing (403 COMPANY_PROFILE_MISSING)', async () => {
    const { controller } = createLoginMocks({
      profile: {
        id: 'comp-missing-1',
        role: 'company',
        full_name: 'Orphan Co',
        account_status: 'active'
      },
      company: null
    });

    const req = {
      authUser: { id: 'comp-missing-1', email: 'orphan@co.com' },
      body: { selectedRole: 'company' },
      headers: {}
    };
    const res = createMockRes();

    await controller.verifyLogin(req, res);

    assert.equal(res.statusCode, 403);
    assert.equal(res.body.code, 'COMPANY_PROFILE_MISSING');
  });

  it('blocks inactive company account with 403 ACCOUNT_INACTIVE', async () => {
    const { controller } = createLoginMocks({
      profile: {
        id: 'comp-inactive-1',
        role: 'company',
        full_name: 'Suspended Co',
        account_status: 'suspended'
      },
      company: {
        id: 'company-row-4',
        company_name: 'Suspended Co',
        approval_status: 'approved'
      }
    });

    const req = {
      authUser: { id: 'comp-inactive-1', email: 'suspended@co.com' },
      body: { selectedRole: 'company' },
      headers: {}
    };
    const res = createMockRes();

    await controller.verifyLogin(req, res);

    assert.equal(res.statusCode, 403);
    assert.equal(res.body.code, 'ACCOUNT_INACTIVE');
  });

  it('blocks wrong selected role on login with 403 ROLE_MISMATCH', async () => {
    const { controller } = createLoginMocks({
      profile: {
        id: 'comp-user-1',
        role: 'company',
        full_name: 'Acme Corp',
        account_status: 'active'
      },
      company: {
        id: 'company-row-1',
        company_name: 'Acme Corp',
        approval_status: 'approved'
      }
    });

    const req = {
      authUser: { id: 'comp-user-1', email: 'hr@acme.com' },
      body: { selectedRole: 'student' },
      headers: {}
    };
    const res = createMockRes();

    await controller.verifyLogin(req, res);

    assert.equal(res.statusCode, 403);
    assert.equal(res.body.code, 'ROLE_MISMATCH');
  });

  it('requires valid selectedRole on verifyLogin (400)', async () => {
    const { controller } = createLoginMocks();
    const req = {
      authUser: { id: 'comp-user-1', email: 'hr@acme.com' },
      body: {},
      headers: {}
    };
    const res = createMockRes();

    await controller.verifyLogin(req, res);

    assert.equal(res.statusCode, 400);
    assert.equal(res.body.code, 'INVALID_OR_MISSING_SELECTED_ROLE');
  });

  it('enforces company approval in getMe and preserves student login regression', async () => {
    const pendingMocks = createLoginMocks({
      profile: {
        id: 'comp-pending-1',
        role: 'company',
        full_name: 'Pending Co',
        account_status: 'active'
      },
      company: {
        id: 'company-row-2',
        company_name: 'Pending Co',
        approval_status: 'pending'
      }
    });
    const pendingRes = createMockRes();
    await pendingMocks.controller.getMe({ authUser: { id: 'comp-pending-1', email: 'pending@co.com' } }, pendingRes);
    assert.equal(pendingRes.statusCode, 403);
    assert.equal(pendingRes.body.code, 'COMPANY_PENDING_APPROVAL');

    const studentMocks = createLoginMocks({
      profile: {
        id: 'stud-user-1',
        role: 'student',
        full_name: 'Aarav Patel',
        account_status: 'active',
        must_change_password: false
      }
    });
    const studentRes = createMockRes();
    await studentMocks.controller.verifyLogin(
      { authUser: { id: 'stud-user-1', email: 'student@college.edu' }, body: { selectedRole: 'student' }, headers: {} },
      studentRes
    );
    assert.equal(studentRes.statusCode, 200);
    assert.equal(studentRes.body.profile.role, 'student');
  });
});
