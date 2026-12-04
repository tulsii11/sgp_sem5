import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { createAuditLogger, sanitizeAuditValue } from '../lib/auditLogger.js';
import { createRateLimiter } from '../middleware/rateLimitMiddleware.js';
import { createAuthMiddleware } from '../middleware/authMiddleware.js';

function createMockRes() {
  const headers = {};
  return {
    statusCode: 200,
    body: null,
    headers,
    setHeader(name, value) {
      headers[name] = value;
    },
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

function createMockAdmin({
  authUser = null,
  authError = null,
  profile = null,
  profileError = null,
  company = null,
  companyError = null
} = {}) {
  return {
    auth: {
      getUser: async () => ({
        data: { user: authUser },
        error: authError
      })
    },
    from(table) {
      return {
        select() {
          return {
            eq() {
              return {
                maybeSingle: async () => {
                  if (table === 'profiles') {
                    return { data: profile, error: profileError };
                  }
                  if (table === 'companies') {
                    return { data: company, error: companyError };
                  }
                  return { data: null, error: null };
                }
              };
            }
          };
        }
      };
    }
  };
}

describe('Phase 1A.1 - auditLogger', () => {
  it('sanitizes sensitive keys and Bearer tokens recursively', () => {
    const cleaned = sanitizeAuditValue({
      password: 'Password123!',
      nested: {
        currentPassword: 'old',
        newPassword: 'new',
        access_token: 'abc',
        authHeader: 'Bearer secret-jwt',
        safeField: 'student'
      },
      items: [{ token: 'xyz', label: 'ok' }]
    });

    assert.equal(cleaned.password, '[REDACTED]');
    assert.equal(cleaned.nested.currentPassword, '[REDACTED]');
    assert.equal(cleaned.nested.newPassword, '[REDACTED]');
    assert.equal(cleaned.nested.access_token, '[REDACTED]');
    assert.equal(cleaned.nested.authHeader, 'Bearer [REDACTED]');
    assert.equal(cleaned.nested.safeField, 'student');
    assert.equal(cleaned.items[0].token, '[REDACTED]');
    assert.equal(cleaned.items[0].label, 'ok');
  });

  it('inserts exact live audit_logs columns and sets nullable actor_profile_id to null for non-UUID/missing profile', async () => {
    const insertedRows = [];
    const { logAuditEvent } = createAuditLogger({
      isConfigured: () => true,
      getAdmin: () => ({
        from(table) {
          assert.equal(table, 'audit_logs');
          return {
            insert: async (row) => {
              insertedRows.push(row);
              return { error: null };
            }
          };
        }
      })
    });

    const result = await logAuditEvent({
      actorProfileId: 'not-a-uuid',
      actionType: 'AUTH_LOGIN_DENIED',
      entityType: 'profiles',
      entityId: '11111111-1111-4111-8111-111111111111',
      metadata: { reason: 'PROFILE_MISSING', password: 'should-be-redacted' }
    });

    assert.equal(result.ok, true);
    assert.equal(insertedRows.length, 1);
    assert.equal(insertedRows[0].actor_profile_id, null);
    assert.equal(insertedRows[0].action_type, 'AUTH_LOGIN_DENIED');
    assert.equal(insertedRows[0].entity_type, 'profiles');
    assert.equal(insertedRows[0].entity_id, '11111111-1111-4111-8111-111111111111');
    assert.equal(insertedRows[0].metadata.password, '[REDACTED]');
  });

  it('handles database insert failure gracefully without throwing', async () => {
    const { logAuditEvent } = createAuditLogger({
      isConfigured: () => true,
      getAdmin: () => ({
        from() {
          return {
            insert: async () => ({ error: { message: 'permission denied' } })
          };
        }
      })
    });

    const result = await logAuditEvent({
      actionType: 'AUTH_LOGOUT',
      entityType: 'profiles'
    });

    assert.equal(result.ok, false);
    assert.match(result.error, /permission denied/);
  });
});

describe('Phase 1A.1 - rateLimitMiddleware', () => {
  it('enforces sliding window limits and resets cleanly after window expires', () => {
    let fakeNow = 1000;
    const limiter = createRateLimiter({
      windowMs: 10000,
      maxRequests: 2,
      keyPrefix: 'test_rl',
      nowFn: () => fakeNow
    });

    const req = { ip: '127.0.0.1' };

    let nextCalled = 0;
    limiter(req, createMockRes(), () => { nextCalled += 1; });
    limiter(req, createMockRes(), () => { nextCalled += 1; });
    assert.equal(nextCalled, 2);

    const resBlocked = createMockRes();
    limiter(req, resBlocked, () => { nextCalled += 1; });
    assert.equal(nextCalled, 2);
    assert.equal(resBlocked.statusCode, 429);
    assert.equal(resBlocked.body.code, 'RATE_LIMIT_EXCEEDED');
    assert.ok(Number(resBlocked.headers['Retry-After']) >= 1);

    // Advance past windowMs
    fakeNow += 11000;
    const resAllowed = createMockRes();
    limiter(req, resAllowed, () => { nextCalled += 1; });
    assert.equal(nextCalled, 3);
    assert.equal(resAllowed.headers['RateLimit-Remaining'], '1');
  });

  it('bounds internal bucket map size using maxEntries', () => {
    const limiter = createRateLimiter({
      windowMs: 60000,
      maxRequests: 5,
      maxEntries: 3,
      nowFn: () => 1000
    });

    for (const ip of ['1.1.1.1', '2.2.2.2', '3.3.3.3', '4.4.4.4']) {
      limiter({ ip }, createMockRes(), () => {});
    }

    assert.equal(limiter.size(), 3);
  });
});

describe('Phase 1A.1 - authMiddleware separation and compatibility', () => {
  const studentAuthUser = {
    id: '22222222-2222-4222-8222-222222222222',
    email: 'student@college.edu',
    user_metadata: { role: 'admin' } // Deliberately spoofed metadata to verify DB authority
  };

  it('authenticateJwt verifies JWT only and attaches req.authUser without querying profiles', async () => {
    const admin = createMockAdmin({ authUser: studentAuthUser, profile: null });
    const { authenticateJwt } = createAuthMiddleware({
      isConfigured: () => true,
      getAdmin: () => admin,
      createUserSupabase: () => ({ client: 'mock' })
    });

    const req = { headers: { authorization: 'Bearer valid-jwt' } };
    const res = createMockRes();
    let passed = false;

    await authenticateJwt(req, res, () => { passed = true; });

    assert.equal(passed, true);
    assert.equal(req.authUser.id, studentAuthUser.id);
    assert.equal(req.accessToken, 'valid-jwt');
    assert.equal(req.user, undefined);
  });

  it('authenticateJwt rejects missing and expired tokens with 401', async () => {
    const { authenticateJwt } = createAuthMiddleware({
      isConfigured: () => true,
      getAdmin: () => createMockAdmin({ authError: { message: 'JWT expired' } }),
      createUserSupabase: () => ({})
    });

    const resMissing = createMockRes();
    await authenticateJwt({ headers: {} }, resMissing, () => {});
    assert.equal(resMissing.statusCode, 401);
    assert.equal(resMissing.body.code, 'AUTH_HEADER_INVALID');

    const resExpired = createMockRes();
    await authenticateJwt({ headers: { authorization: 'Bearer expired' } }, resExpired, () => {});
    assert.equal(resExpired.statusCode, 401);
    assert.equal(resExpired.body.code, 'TOKEN_INVALID_OR_EXPIRED');
  });

  it('optionalJwt continues cleanly on missing or invalid tokens and populates req.authUser on valid tokens', async () => {
    const mwInvalid = createAuthMiddleware({
      isConfigured: () => true,
      getAdmin: () => createMockAdmin({ authError: { message: 'expired' } }),
      createUserSupabase: () => ({})
    });

    const reqInvalid = { headers: { authorization: 'Bearer bad' } };
    let next1 = false;
    await mwInvalid.optionalJwt(reqInvalid, createMockRes(), () => { next1 = true; });
    assert.equal(next1, true);
    assert.equal(reqInvalid.authUser, undefined);

    const mwValid = createAuthMiddleware({
      isConfigured: () => true,
      getAdmin: () => createMockAdmin({ authUser: studentAuthUser }),
      createUserSupabase: () => ({})
    });

    const reqValid = { headers: { authorization: 'Bearer ok' } };
    let next2 = false;
    await mwValid.optionalJwt(reqValid, createMockRes(), () => { next2 = true; });
    assert.equal(next2, true);
    assert.equal(reqValid.authUser.id, studentAuthUser.id);
  });

  it('requireAuth rejects missing profile (never trusting user_metadata) and audits with actor_profile_id: null', async () => {
    const auditCalls = [];
    const { requireAuth } = createAuthMiddleware({
      isConfigured: () => true,
      getAdmin: () => createMockAdmin({ authUser: studentAuthUser, profile: null }),
      createUserSupabase: () => ({}),
      auditLog: async (payload) => { auditCalls.push(payload); return { ok: true }; }
    });

    const res = createMockRes();
    let passed = false;
    await requireAuth({ headers: { authorization: 'Bearer valid' } }, res, () => { passed = true; });

    assert.equal(passed, false);
    assert.equal(res.statusCode, 403);
    assert.equal(res.body.code, 'PROFILE_MISSING');
    assert.equal(auditCalls.length, 1);
    assert.equal(auditCalls[0].actorProfileId, null);
    assert.equal(auditCalls[0].metadata.reason, 'PROFILE_MISSING');
  });

  it('enforces must_change_password on requireAuth and requireRole while allowing opt-in password change routes', async () => {
    const mustChangeProfile = {
      id: studentAuthUser.id,
      role: 'student',
      full_name: 'Student One',
      account_status: 'active',
      must_change_password: true
    };
    const { authenticateJwt, authorizeAccount, requireAuth, requireRole } = createAuthMiddleware({
      isConfigured: () => true,
      getAdmin: () => createMockAdmin({ authUser: studentAuthUser, profile: mustChangeProfile }),
      createUserSupabase: () => ({ client: 'user-scoped' }),
      auditLog: async () => ({ ok: true })
    });

    // Standard requireAuth blocks must_change_password === true
    const resBlocked = createMockRes();
    await requireAuth({ headers: { authorization: 'Bearer valid' } }, resBlocked, () => {});
    assert.equal(resBlocked.statusCode, 403);
    assert.equal(resBlocked.body.code, 'PASSWORD_CHANGE_REQUIRED');

    // Opt-in route (e.g., /me or /change-password) succeeds
    const reqAllowed = { headers: { authorization: 'Bearer valid' } };
    const resAllowed = createMockRes();
    let authDone = false;
    await authenticateJwt(reqAllowed, resAllowed, () => { authDone = true; });
    assert.equal(authDone, true);

    let accDone = false;
    await authorizeAccount({ allowPasswordChangePending: true })(reqAllowed, resAllowed, () => { accDone = true; });
    assert.equal(accDone, true);
    assert.equal(reqAllowed.user.mustChangePassword, true);

    // requireRole without opt-in still blocks
    const resRoleBlocked = createMockRes();
    requireRole(['student'])(reqAllowed, resRoleBlocked, () => {});
    assert.equal(resRoleBlocked.statusCode, 403);
    assert.equal(resRoleBlocked.body.code, 'PASSWORD_CHANGE_REQUIRED');

    // requireRole with opt-in allows password change route while still checking company approval defaults
    const resRoleAllowed = createMockRes();
    let roleDone = false;
    requireRole(['student'], { allowPasswordChangePending: true })(reqAllowed, resRoleAllowed, () => { roleDone = true; });
    assert.equal(roleDone, true);
  });

  it('preserves req.user and req.supabase compatibility and checks company approval default safely', async () => {
    const companyUser = { id: '33333333-3333-4333-8333-333333333333', email: 'hr@corp.com' };
    const companyProfile = {
      id: companyUser.id,
      role: 'company',
      full_name: 'HR Lead',
      account_status: 'active',
      must_change_password: false
    };
    const pendingCompany = {
      id: '44444444-4444-4444-8444-444444444444',
      company_name: 'Corp Inc',
      approval_status: 'pending'
    };

    const { requireAuth, requireRole } = createAuthMiddleware({
      isConfigured: () => true,
      getAdmin: () => createMockAdmin({ authUser: companyUser, profile: companyProfile, company: pendingCompany }),
      createUserSupabase: (tok) => ({ token: tok }),
      auditLog: async () => ({ ok: true })
    });

    const req = { headers: { authorization: 'Bearer comp-jwt' } };
    const res = createMockRes();
    let authed = false;
    await requireAuth(req, res, () => { authed = true; });

    assert.equal(authed, true);
    assert.deepEqual(req.user, {
      id: companyUser.id,
      email: companyUser.email,
      role: 'company',
      fullName: 'HR Lead',
      accountStatus: 'active',
      mustChangePassword: false,
      company: pendingCompany
    });
    assert.deepEqual(req.supabase, { token: 'comp-jwt' });

    // Passing allowPasswordChangePending must NOT disable requireCompanyApproval default (true)
    const resRole = createMockRes();
    requireRole(['company'], { allowPasswordChangePending: true })(req, resRole, () => {});
    assert.equal(resRole.statusCode, 403);
    assert.equal(resRole.body.code, 'COMPANY_NOT_APPROVED');
  });

  it('optionalAuth passes anonymous requests with no Authorization header', async () => {
    const { optionalAuth } = createAuthMiddleware({
      isConfigured: () => true,
      getAdmin: () => createMockAdmin(),
      createUserSupabase: () => ({})
    });

    let passed = false;
    await optionalAuth({ headers: {} }, createMockRes(), () => { passed = true; });
    assert.equal(passed, true);
  });
});
