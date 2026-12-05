import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { createAuthController } from '../controllers/authController.js';
import { createAuthMiddleware } from '../middleware/authMiddleware.js';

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

describe('Backend Forgot / Reset / Change Password Flows', () => {
  it('forgotPassword dispatches resetPasswordForEmail with /reset-password redirect and returns non-enumerating 200', async () => {
    let calledArgs = null;
    const controller = createAuthController({
      getAdmin: () => ({}),
      createAnonClient: () => ({
        auth: {
          resetPasswordForEmail: async (email, options) => {
            calledArgs = { email, options };
            return { data: {}, error: null };
          }
        }
      }),
      isConfigured: () => true,
      auditLog: async () => ({ ok: true })
    });

    const req = {
      body: { email: 'User@College.edu' },
      headers: { origin: 'http://localhost:5173' }
    };
    const res = createMockRes();

    await controller.forgotPassword(req, res);

    assert.equal(res.statusCode, 200);
    assert.equal(res.body.success, true);
    assert.match(res.body.message, /if an account with that email exists/i);
    assert.equal(calledArgs.email, 'user@college.edu');
    assert.equal(calledArgs.options.redirectTo, 'http://localhost:5173/reset-password');
  });

  it('forgotPassword rejects invalid email with 400 and propagates rate limit as 429 without leaking existence', async () => {
    const controllerBad = createAuthController({
      getAdmin: () => ({}),
      createAnonClient: () => ({ auth: {} }),
      isConfigured: () => true
    });

    const badRes = createMockRes();
    await controllerBad.forgotPassword({ body: { email: 'not-an-email' }, headers: {} }, badRes);
    assert.equal(badRes.statusCode, 400);
    assert.equal(badRes.body.code, 'INVALID_EMAIL');

    const controllerRate = createAuthController({
      getAdmin: () => ({}),
      createAnonClient: () => ({
        auth: {
          resetPasswordForEmail: async () => ({
            data: null,
            error: { status: 429, code: 'over_email_send_rate_limit', message: 'Email rate limit exceeded' }
          })
        }
      }),
      isConfigured: () => true
    });

    const rateRes = createMockRes();
    await controllerRate.forgotPassword({ body: { email: 'user@college.edu' }, headers: {} }, rateRes);
    assert.equal(rateRes.statusCode, 429);
    assert.equal(rateRes.body.code, 'EMAIL_RATE_LIMIT');
  });

  it('resetPassword verifies active profile, updates password via Admin API, clears must_change_password, and audits', async () => {
    let adminUpdateCall = null;
    let profileUpdatePayload = null;
    const auditEvents = [];

    const controller = createAuthController({
      getAdmin: () => ({
        auth: {
          admin: {
            updateUserById: async (id, payload) => {
              adminUpdateCall = { id, payload };
              return { data: { user: { id } }, error: null };
            }
          }
        },
        from(table) {
          assert.equal(table, 'profiles');
          return {
            select() {
              return {
                eq() {
                  return {
                    maybeSingle: async () => ({
                      data: { id: 'user-1', role: 'student', account_status: 'active' },
                      error: null
                    })
                  };
                }
              };
            },
            update(payload) {
              profileUpdatePayload = payload;
              return {
                eq: async () => ({ data: null, error: null })
              };
            }
          };
        }
      }),
      createAnonClient: () => ({ auth: {} }),
      isConfigured: () => true,
      auditLog: async (ev) => {
        auditEvents.push(ev);
        return { ok: true };
      }
    });

    const req = {
      authUser: { id: 'user-1', email: 'user@college.edu' },
      body: { newPassword: 'NewStrongPassword1!' }
    };
    const res = createMockRes();

    await controller.resetPassword(req, res);

    assert.equal(res.statusCode, 200);
    assert.equal(res.body.success, true);
    assert.equal(adminUpdateCall.id, 'user-1');
    assert.equal(adminUpdateCall.payload.password, 'NewStrongPassword1!');
    assert.equal(profileUpdatePayload.must_change_password, false);
    assert.ok(auditEvents.some((e) => e.actionType === 'AUTH_PASSWORD_RESET_COMPLETED'));
  });

  it('resetPassword rejects weak password and inactive profile', async () => {
    const controller = createAuthController({
      getAdmin: () => ({
        from() {
          return {
            select() {
              return {
                eq() {
                  return {
                    maybeSingle: async () => ({
                      data: { id: 'user-1', role: 'student', account_status: 'suspended' },
                      error: null
                    })
                  };
                }
              };
            }
          };
        }
      }),
      createAnonClient: () => ({ auth: {} }),
      isConfigured: () => true
    });

    const weakRes = createMockRes();
    await controller.resetPassword({ authUser: { id: 'user-1' }, body: { newPassword: 'weak' } }, weakRes);
    assert.equal(weakRes.statusCode, 400);
    assert.equal(weakRes.body.code, 'WEAK_PASSWORD');

    const inactiveRes = createMockRes();
    await controller.resetPassword(
      { authUser: { id: 'user-1' }, body: { newPassword: 'NewStrongPassword1!' } },
      inactiveRes
    );
    assert.equal(inactiveRes.statusCode, 403);
    assert.equal(inactiveRes.body.code, 'ACCOUNT_INACTIVE');
  });

  it('changePassword verifies current password via anon client, matches user ID, updates via Admin API, clears flag, and never logs passwords', async () => {
    let signedInEmail = null;
    let signedInPassword = null;
    let adminUpdated = null;
    let clearedFlag = null;
    const auditEvents = [];

    const controller = createAuthController({
      getAdmin: () => ({
        auth: {
          admin: {
            updateUserById: async (id, payload) => {
              adminUpdated = { id, payload };
              return { data: { user: { id } }, error: null };
            }
          }
        },
        from(table) {
          assert.equal(table, 'profiles');
          return {
            update(payload) {
              clearedFlag = payload;
              return {
                eq: async () => ({ data: null, error: null })
              };
            }
          };
        }
      }),
      createAnonClient: () => ({
        auth: {
          signInWithPassword: async ({ email, password }) => {
            signedInEmail = email;
            signedInPassword = password;
            return { data: { user: { id: 'user-1', email } }, error: null };
          }
        }
      }),
      isConfigured: () => true,
      auditLog: async (ev) => {
        auditEvents.push(ev);
        return { ok: true };
      }
    });

    const req = {
      user: { id: 'user-1', email: 'user@college.edu', mustChangePassword: true },
      body: { currentPassword: 'OldPassword1!', newPassword: 'NewStrongPassword1!' }
    };
    const res = createMockRes();

    await controller.changePassword(req, res);

    assert.equal(res.statusCode, 200);
    assert.equal(res.body.success, true);
    assert.equal(res.body.mustChangePassword, false);
    assert.equal(signedInEmail, 'user@college.edu');
    assert.equal(signedInPassword, 'OldPassword1!');
    assert.equal(adminUpdated.id, 'user-1');
    assert.equal(adminUpdated.payload.password, 'NewStrongPassword1!');
    assert.equal(clearedFlag.must_change_password, false);

    const serializedAudit = JSON.stringify(auditEvents);
    assert.equal(serializedAudit.includes('OldPassword1!'), false);
    assert.equal(serializedAudit.includes('NewStrongPassword1!'), false);
    assert.ok(auditEvents.some((e) => e.actionType === 'AUTH_PASSWORD_CHANGED'));
  });

  it('changePassword rejects wrong current password (401), identity mismatch (403), and unchanged password (400)', async () => {
    const auditEvents = [];

    const wrongController = createAuthController({
      getAdmin: () => ({}),
      createAnonClient: () => ({
        auth: {
          signInWithPassword: async () => ({ data: { user: null }, error: { message: 'Invalid login credentials' } })
        }
      }),
      isConfigured: () => true,
      auditLog: async (ev) => {
        auditEvents.push(ev);
        return { ok: true };
      }
    });

    const wrongRes = createMockRes();
    await wrongController.changePassword(
      { user: { id: 'user-1', email: 'u@c.edu' }, body: { currentPassword: 'Wrong1!', newPassword: 'NewStrongPassword1!' } },
      wrongRes
    );
    assert.equal(wrongRes.statusCode, 401);
    assert.equal(wrongRes.body.code, 'INVALID_CURRENT_PASSWORD');
    assert.equal(JSON.stringify(auditEvents).includes('Wrong1!'), false);

    const mismatchController = createAuthController({
      getAdmin: () => ({}),
      createAnonClient: () => ({
        auth: {
          signInWithPassword: async () => ({ data: { user: { id: 'other-user-id' } }, error: null })
        }
      }),
      isConfigured: () => true,
      auditLog: async () => ({ ok: true })
    });

    const mismatchRes = createMockRes();
    await mismatchController.changePassword(
      { user: { id: 'user-1', email: 'u@c.edu' }, body: { currentPassword: 'Old1!', newPassword: 'NewStrongPassword1!' } },
      mismatchRes
    );
    assert.equal(mismatchRes.statusCode, 403);
    assert.equal(mismatchRes.body.code, 'IDENTITY_MISMATCH');

    const sameRes = createMockRes();
    await wrongController.changePassword(
      { user: { id: 'user-1', email: 'u@c.edu' }, body: { currentPassword: 'SamePassword1!', newPassword: 'SamePassword1!' } },
      sameRes
    );
    assert.equal(sameRes.statusCode, 400);
    assert.equal(sameRes.body.code, 'PASSWORD_UNCHANGED');
  });

  it('authorizeAccount({ allowPasswordChangePending: true }) allows must_change_password user on /change-password', async () => {
    const mw = createAuthMiddleware({
      getAdmin: () => ({
        from() {
          return {
            select() {
              return {
                eq() {
                  return {
                    maybeSingle: async () => ({
                      data: {
                        id: 'user-1',
                        role: 'student',
                        full_name: 'Temp User',
                        account_status: 'active',
                        must_change_password: true
                      },
                      error: null
                    })
                  };
                }
              };
            }
          };
        }
      }),
      createUserSupabase: () => ({}),
      isConfigured: () => true,
      auditLog: async () => ({ ok: true })
    });

    const req = {
      authUser: { id: 'user-1', email: 'temp@college.edu' },
      accessToken: 'jwt-temp'
    };
    const res = createMockRes();
    let passed = false;

    await mw.authorizeAccount({ allowPasswordChangePending: true })(req, res, () => {
      passed = true;
    });

    assert.equal(passed, true);
    assert.equal(req.user.mustChangePassword, true);
  });
});
