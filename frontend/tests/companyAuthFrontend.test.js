import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { createAuthService } from '../src/services/authService.js';

function createMemoryStorage() {
  const store = new Map();
  return {
    getItem(k) {
      return store.has(k) ? store.get(k) : null;
    },
    setItem(k, v) {
      store.set(k, String(v));
    },
    removeItem(k) {
      store.delete(k);
    }
  };
}

function createFakeSupabase({
  signInResult,
  signOutSpy,
  setSessionSpy,
  session = null
} = {}) {
  return {
    auth: {
      signInWithPassword: async () => signInResult || { data: { user: null, session: null }, error: null },
      signOut: async () => {
        if (signOutSpy) signOutSpy();
        return { error: null };
      },
      setSession: async (tokens) => {
        if (setSessionSpy) setSessionSpy(tokens);
        return { data: { session: tokens }, error: null };
      },
      getSession: async () => ({ data: { session }, error: null })
    }
  };
}

describe('Frontend Company Auth Service', () => {
  it('registers company account without retaining a session and returns pending approval state', async () => {
    let signedOut = 0;
    let setSessionCalled = 0;

    const service = createAuthService({
      getSupabase: () => createFakeSupabase({
        signOutSpy: () => { signedOut += 1; },
        setSessionSpy: () => { setSessionCalled += 1; }
      }),
      isConfigured: () => true,
      registerApi: async (payload) => {
        assert.equal(payload.role, 'company');
        return {
          user: { id: 'comp-1', email: 'hr@acme.com' },
          profile: {
            id: 'comp-1',
            role: 'company',
            company: { id: 'c-1', company_name: 'Acme', approval_status: 'pending' }
          },
          emailConfirmationRequired: true,
          companyPendingApproval: true
        };
      }
    });

    const result = await service.registerWithCredentials({
      role: 'company',
      name: 'Acme',
      email: 'hr@acme.com',
      department: 'Tech',
      password: 'Password123!'
    });

    assert.equal(result.success, true);
    assert.equal(result.companyPendingApproval, true);
    assert.equal(result.emailConfirmationRequired, true);
    assert.equal(setSessionCalled, 0);
    assert.equal(signedOut, 1);
  });

  it('preserves student registration regression with session hydration when session returned', async () => {
    let hydratedTokens = null;

    const service = createAuthService({
      getSupabase: () => createFakeSupabase({
        setSessionSpy: (tokens) => { hydratedTokens = tokens; }
      }),
      isConfigured: () => true,
      registerApi: async () => ({
        user: { id: 'stud-1', email: 's@college.edu' },
        profile: { id: 'stud-1', role: 'student' },
        session: { access_token: 'at-1', refresh_token: 'rt-1' },
        emailConfirmationRequired: false,
        companyPendingApproval: false
      })
    });

    const result = await service.registerWithCredentials({
      role: 'student',
      name: 'Student One',
      email: 's@college.edu',
      department: 'CS',
      password: 'Password123!'
    });

    assert.equal(result.success, true);
    assert.equal(result.companyPendingApproval, false);
    assert.deepEqual(hydratedTokens, { access_token: 'at-1', refresh_token: 'rt-1' });
  });

  it('returns emailNotConfirmed flag and code on unverified company login', async () => {
    const service = createAuthService({
      getSupabase: () => createFakeSupabase({
        signInResult: {
          data: { user: null, session: null },
          error: { message: 'Email not confirmed', code: 'email_not_confirmed' }
        }
      }),
      isConfigured: () => true
    });

    const res = await service.loginWithCredentials('hr@acme.com', 'Password123!', 'company');
    assert.equal(res.success, false);
    assert.equal(res.code, 'EMAIL_NOT_CONFIRMED');
    assert.equal(res.emailNotConfirmed, true);
  });

  it('signs out and blocks company login on pending approval, rejected, missing company record, wrong role, and inactive account', async () => {
    const cases = [
      { code: 'COMPANY_PENDING_APPROVAL', message: 'Your company registration is pending TPO approval.' },
      { code: 'COMPANY_REJECTED', message: 'Your company registration has been rejected.' },
      { code: 'COMPANY_PROFILE_MISSING', message: 'Company record is missing.' },
      { code: 'ROLE_MISMATCH', message: 'Account role mismatch.' },
      { code: 'ACCOUNT_INACTIVE', message: 'Account is inactive.' }
    ];

    for (const testCase of cases) {
      let signedOut = 0;
      const service = createAuthService({
        getSupabase: () => createFakeSupabase({
          signInResult: {
            data: {
              user: { id: 'u-1', email: 'hr@acme.com' },
              session: { access_token: 'jwt-1', refresh_token: 'rt-1' }
            },
            error: null
          },
          signOutSpy: () => { signedOut += 1; }
        }),
        isConfigured: () => true,
        verifyLoginApi: async () => {
          const err = new Error(testCase.message);
          err.code = testCase.code;
          throw err;
        }
      });

      const res = await service.loginWithCredentials('hr@acme.com', 'Password123!', 'company');
      assert.equal(res.success, false);
      assert.equal(res.code, testCase.code);
      assert.equal(res.error, testCase.message);
      assert.equal(signedOut, 1, `Expected signOut on ${testCase.code}`);
    }
  });

  it('completes approved company login via verifyLoginApi', async () => {
    let signedOut = 0;

    const service = createAuthService({
      getSupabase: () => createFakeSupabase({
        signInResult: {
          data: {
            user: { id: 'comp-approved', email: 'hr@acme.com' },
            session: { access_token: 'jwt-approved', refresh_token: 'rt-approved' }
          },
          error: null
        },
        signOutSpy: () => { signedOut += 1; }
      }),
      isConfigured: () => true,
      verifyLoginApi: async (selectedRole, accessToken) => {
        assert.equal(selectedRole, 'company');
        assert.equal(accessToken, 'jwt-approved');
        return {
          user: { id: 'comp-approved', email: 'hr@acme.com' },
          profile: {
            id: 'comp-approved',
            role: 'company',
            full_name: 'Acme Corp',
            account_status: 'active',
            company: { id: 'c-1', company_name: 'Acme Corp', approval_status: 'approved' }
          }
        };
      }
    });

    const result = await service.loginWithCredentials('hr@acme.com', 'Password123!', 'company');

    assert.equal(result.success, true);
    assert.equal(signedOut, 0);
    assert.equal(result.profile.role, 'company');
    assert.equal(result.profile.company.approval_status, 'approved');
  });

  it('preserves student login regression and clears session on logoutUser', async () => {
    let signedOut = 0;
    let logoutCalled = 0;
    const storage = createMemoryStorage();
    storage.setItem('user', '{"id":"stud-1"}');

    const service = createAuthService({
      getSupabase: () => createFakeSupabase({
        signInResult: {
          data: {
            user: { id: 'stud-1', email: 's@college.edu' },
            session: { access_token: 'jwt-stud', refresh_token: 'rt-stud' }
          },
          error: null
        },
        session: { access_token: 'jwt-stud' },
        signOutSpy: () => { signedOut += 1; }
      }),
      isConfigured: () => true,
      verifyLoginApi: async (selectedRole) => {
        assert.equal(selectedRole, 'student');
        return {
          user: { id: 'stud-1', email: 's@college.edu' },
          profile: { id: 'stud-1', role: 'student', account_status: 'active' }
        };
      },
      logoutApi: async (token) => {
        assert.equal(token, 'jwt-stud');
        logoutCalled += 1;
      },
      getStorage: () => storage
    });

    const loginResult = await service.loginWithCredentials('s@college.edu', 'Password123!', 'student');
    assert.equal(loginResult.success, true);
    assert.equal(loginResult.profile.role, 'student');

    await service.logoutUser();
    assert.equal(logoutCalled, 1);
    assert.equal(signedOut, 1);
    assert.equal(storage.getItem('user'), null);
  });

  it('dispatches forgot-password requests and handles password reset/change flows via Express APIs', async () => {
    let forgotCalledWith = null;
    let resetCalledWith = null;
    let changeCalledWith = null;
    let signedOut = 0;

    const service = createAuthService({
      getSupabase: () => createFakeSupabase({
        session: { access_token: 'jwt-active-1' },
        signOutSpy: () => { signedOut += 1; }
      }),
      isConfigured: () => true,
      forgotPasswordApi: async (email) => {
        forgotCalledWith = email;
        return { success: true, message: 'If an account with that email exists, a password reset link has been sent to your inbox.' };
      },
      resetPasswordApi: async (newPassword, token) => {
        resetCalledWith = { newPassword, token };
        return { success: true, message: 'Your password has been reset successfully.' };
      },
      changePasswordApi: async (payload, token) => {
        changeCalledWith = { payload, token };
        return { success: true, mustChangePassword: false, message: 'Password updated successfully.' };
      }
    });

    const forgotRes = await service.requestPasswordResetEmail('user@college.edu');
    assert.equal(forgotRes.success, true);
    assert.equal(forgotCalledWith, 'user@college.edu');

    const badForgot = await service.requestPasswordResetEmail('bad-email');
    assert.equal(badForgot.success, false);

    const resetRes = await service.completePasswordResetWithSession('NewStrongPass1!', 'jwt-recovery-1');
    assert.equal(resetRes.success, true);
    assert.deepEqual(resetCalledWith, { newPassword: 'NewStrongPass1!', token: 'jwt-recovery-1' });
    assert.equal(signedOut, 1);

    const changeRes = await service.changeUserPassword({
      currentPassword: 'OldPassword1!',
      newPassword: 'NewStrongPass1!'
    });
    assert.equal(changeRes.success, true);
    assert.equal(changeRes.mustChangePassword, false);
    assert.deepEqual(changeCalledWith, {
      payload: { currentPassword: 'OldPassword1!', newPassword: 'NewStrongPass1!' },
      token: 'jwt-active-1'
    });
  });
});
