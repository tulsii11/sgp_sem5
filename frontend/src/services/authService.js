import { supabase, isSupabaseConfigured } from '../lib/supabaseClient.js';
import {
  registerAccount,
  verifyLoginSession,
  fetchCurrentAuthProfile,
  resendVerificationEmail,
  notifyBackendLogout,
  requestPasswordReset,
  completePasswordReset,
  changeAccountPassword
} from '../lib/api.js';

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export const validateEmail = (email) => {
  const trimmed = (email || '').trim();
  if (!trimmed) {
    return { isValid: false, message: 'Please enter your email address.' };
  }
  if (!trimmed.includes('@')) {
    return { isValid: false, message: "Please include an '@' in the email address." };
  }
  const parts = trimmed.split('@');
  if (!parts[1] || !parts[1].includes('.')) {
    return { isValid: false, message: 'Please enter a valid email address with a domain (e.g. name@example.com).' };
  }
  if (!EMAIL_REGEX.test(trimmed)) {
    return { isValid: false, message: 'Please enter a valid email address (e.g. name@example.com).' };
  }
  return { isValid: true, message: '' };
};

export const validatePassword = (password) => {
  if (!password) {
    return { isValid: false, message: 'Please enter your password.' };
  }
  const missing = [];
  if (password.length < 8) missing.push('at least 8 characters');
  if (!/[A-Z]/.test(password)) missing.push('at least one uppercase letter');
  if (!/[a-z]/.test(password)) missing.push('at least one lowercase letter');
  if (!/[0-9]/.test(password)) missing.push('at least one number');
  if (!/[!@#$%^&*()_+\-=[\]{}|;:,.<>?/~`'\\]/.test(password)) missing.push('at least one special character');

  if (missing.length === 1) {
    if (password.length < 8) return { isValid: false, message: 'Password must contain at least 8 characters.' };
    if (!/[A-Z]/.test(password)) return { isValid: false, message: 'Password must contain at least one uppercase letter.' };
    if (!/[a-z]/.test(password)) return { isValid: false, message: 'Password must contain at least one lowercase letter.' };
    if (!/[0-9]/.test(password)) return { isValid: false, message: 'Password must contain at least one number.' };
    return { isValid: false, message: 'Password must contain at least one special character.' };
  }
  if (missing.length > 1) {
    return { isValid: false, message: `Password must contain ${missing.join(', ')}.` };
  }
  return { isValid: true, message: '' };
};

const defaultAuthDeps = () => ({
  getSupabase: () => supabase,
  isConfigured: () => isSupabaseConfigured,
  registerApi: registerAccount,
  verifyLoginApi: verifyLoginSession,
  getMeApi: fetchCurrentAuthProfile,
  resendApi: resendVerificationEmail,
  logoutApi: notifyBackendLogout,
  forgotPasswordApi: requestPasswordReset,
  resetPasswordApi: completePasswordReset,
  changePasswordApi: changeAccountPassword,
  getStorage: () => (typeof window !== 'undefined' ? window.localStorage : null)
});

/**
 * Factory creating testable frontend authentication service methods.
 * All DB provisioning and profile/company queries execute via Express backend APIs.
 * Browser Supabase client manages session lifecycle only.
 */
export const createAuthService = (deps = {}) => {
  const {
    getSupabase,
    isConfigured,
    registerApi,
    verifyLoginApi,
    getMeApi,
    resendApi,
    logoutApi,
    forgotPasswordApi,
    resetPasswordApi,
    changePasswordApi,
    getStorage
  } = { ...defaultAuthDeps(), ...deps };

  const registerWithCredentials = async ({ name, email, department, password, role }) => {
    if (role !== 'student' && role !== 'company') {
      return {
        success: false,
        error: 'Invalid account type selected. Only Student and Company registrations are permitted.'
      };
    }

    const trimmedName = (name || '').trim();
    if (!trimmedName) {
      return {
        success: false,
        error: role === 'company' ? 'Please enter your company/recruiter name.' : 'Please enter your full name.'
      };
    }

    const emailVal = validateEmail(email);
    if (!emailVal.isValid) {
      return { success: false, error: emailVal.message };
    }

    const trimmedDept = (department || '').trim();
    if (!trimmedDept) {
      return {
        success: false,
        error: role === 'company' ? 'Please enter your industry/sector.' : 'Please enter your department/branch.'
      };
    }

    const passVal = validatePassword(password);
    if (!passVal.isValid) {
      return { success: false, error: passVal.message };
    }

    const client = getSupabase();
    if (!isConfigured() || !client) {
      return {
        success: false,
        error: 'Database authentication service is not configured. Please verify frontend/.env settings.'
      };
    }

    try {
      const res = await registerApi({
        name: trimmedName,
        email: email.trim(),
        department: trimmedDept,
        password,
        role
      });

      // Pending companies must never receive a usable browser session
      if (role === 'company') {
        try {
          await client.auth.signOut();
        } catch {
          // ignore cleanup failure
        }
        return {
          success: true,
          emailConfirmationRequired: Boolean(res.emailConfirmationRequired),
          companyPendingApproval: true,
          profile: res.profile || null,
          message: res.message || 'Company account registered! Pending approval by the College Placement Cell.'
        };
      }

      if (res.session?.access_token && res.session?.refresh_token) {
        await client.auth.setSession({
          access_token: res.session.access_token,
          refresh_token: res.session.refresh_token
        });
      }

      return {
        success: true,
        emailConfirmationRequired: Boolean(res.emailConfirmationRequired),
        companyPendingApproval: false,
        user: res.user || null,
        profile: res.profile || null,
        message: res.message
      };
    } catch (err) {
      const msg = (err?.message || '').toLowerCase();
      if (msg.includes('failed to fetch') || msg.includes('network')) {
        return {
          success: false,
          error: 'Unable to reach registration server. Please verify the backend is running and try again.'
        };
      }
      return {
        success: false,
        code: err?.code || err?.data?.code,
        error: err?.message || 'Unable to create your account right now. Please try again.'
      };
    }
  };

  const loginWithCredentials = async (email, password, selectedRole) => {
    const client = getSupabase();
    if (!isConfigured() || !client) {
      return {
        success: false,
        error: 'Database authentication service is not configured. Please verify your Supabase environment settings.'
      };
    }

    const emailVal = validateEmail(email);
    if (!emailVal.isValid) {
      return { success: false, error: emailVal.message };
    }

    if (!password) {
      return { success: false, error: 'Please enter your password.' };
    }

    if (selectedRole !== 'student' && selectedRole !== 'company' && selectedRole !== 'admin') {
      return { success: false, error: 'Please select a valid portal role before signing in.' };
    }

    try {
      const { data, error: authError } = await client.auth.signInWithPassword({
        email: email.trim(),
        password
      });

      if (authError) {
        const lowerMsg = authError.message?.toLowerCase() || '';
        if (authError.code === 'email_not_confirmed' || lowerMsg.includes('email not confirmed')) {
          return {
            success: false,
            code: 'EMAIL_NOT_CONFIRMED',
            emailNotConfirmed: true,
            error: 'Your email address has not been verified yet. Please check your inbox and verify your email before signing in.'
          };
        }
        if (lowerMsg.includes('failed to fetch') || lowerMsg.includes('network') || authError.status === 0) {
          return {
            success: false,
            error: 'Unable to connect to the server. Please check your internet connection and try again.'
          };
        }
        return {
          success: false,
          error: 'The email or password is incorrect. Please check your credentials and try again.'
        };
      }

      const authUser = data?.user;
      const accessToken = data?.session?.access_token;
      if (!authUser || !accessToken) {
        return {
          success: false,
          error: 'The email or password is incorrect. Please check your credentials and try again.'
        };
      }

      try {
        const verifyRes = await verifyLoginApi(selectedRole, accessToken);
        return {
          success: true,
          user: authUser,
          profile: verifyRes.profile,
          mustChangePassword: Boolean(verifyRes.mustChangePassword)
        };
      } catch (verifyErr) {
        // Ensure denied logins (pending company, rejected company, role mismatch, missing profile) never retain a browser session
        try {
          await client.auth.signOut();
        } catch {
          // ignore cleanup failure
        }

        const errMsg = (verifyErr?.message || '').toLowerCase();
        if (errMsg.includes('failed to fetch') || errMsg.includes('network')) {
          return {
            success: false,
            error: 'Unable to reach verification server. Please verify the backend API is running.'
          };
        }

        return {
          success: false,
          code: verifyErr?.code || verifyErr?.data?.code,
          error: verifyErr?.message || 'Authorization verification failed. Access denied.'
        };
      }
    } catch (err) {
      console.error('Unexpected error during login:', err);
      try {
        await client.auth.signOut();
      } catch {
        // ignore cleanup error
      }
      return {
        success: false,
        error: 'Unable to connect to the server. Please check your internet connection and try again.'
      };
    }
  };

  const resendVerification = async (email) => {
    const emailVal = validateEmail(email);
    if (!emailVal.isValid) {
      return { success: false, error: emailVal.message };
    }
    try {
      const res = await resendApi(email.trim());
      return { success: true, message: res.message };
    } catch (err) {
      return { success: false, error: err?.message || 'Unable to resend confirmation email right now.' };
    }
  };

  const logoutUser = async () => {
    const client = getSupabase();
    try {
      if (client) {
        const { data: { session } = {} } = await client.auth.getSession();
        if (session?.access_token) {
          try {
            await logoutApi(session.access_token);
          } catch {
            // Best-effort audit logging must never block client sign-out
          }
        }
        await client.auth.signOut();
      }
    } catch (err) {
      console.error('Error signing out:', err);
    } finally {
      const storage = getStorage();
      if (storage) {
        storage.removeItem('user');
      }
    }
  };

  const getCurrentSessionAndProfile = async () => {
    const client = getSupabase();
    if (!isConfigured() || !client) {
      return { session: null, profile: null };
    }
    try {
      const { data: { session } } = await client.auth.getSession();
      if (!session?.user || !session?.access_token) {
        return { session: null, profile: null };
      }
      const res = await getMeApi(session.access_token);
      return { session, profile: res.profile || null };
    } catch (err) {
      if (err?.status === 401 || err?.status === 403) {
        try {
          await client.auth.signOut();
        } catch {
          // ignore
        }
      }
      return { session: null, profile: null, error: err?.message };
    }
  };

  const requestPasswordResetEmail = async (email) => {
    const emailVal = validateEmail(email);
    if (!emailVal.isValid) {
      return { success: false, error: emailVal.message };
    }
    try {
      const res = await forgotPasswordApi(email.trim());
      return {
        success: true,
        message: res.message || 'If an account with that email exists, a password reset link has been sent to your inbox.'
      };
    } catch (err) {
      return {
        success: false,
        code: err?.code || err?.data?.code,
        error: err?.message || 'Unable to process password reset request right now.'
      };
    }
  };

  const completePasswordResetWithSession = async (newPassword, explicitAccessToken = null) => {
    const passVal = validatePassword(newPassword);
    if (!passVal.isValid) {
      return { success: false, error: passVal.message };
    }

    const client = getSupabase();
    if (!isConfigured() || !client) {
      return {
        success: false,
        error: 'Database authentication service is not configured.'
      };
    }

    try {
      let token = explicitAccessToken;
      if (!token) {
        const { data: { session } = {} } = await client.auth.getSession();
        token = session?.access_token || null;
      }
      if (!token) {
        return {
          success: false,
          code: 'RECOVERY_SESSION_MISSING',
          error: 'Your password recovery session has expired. Please request a new reset link.'
        };
      }

      const res = await resetPasswordApi(newPassword, token);
      try {
        await client.auth.signOut();
      } catch {
        // ignore signOut failure after successful password reset
      }
      return {
        success: true,
        message: res.message || 'Your password has been reset successfully. Please sign in with your new password.'
      };
    } catch (err) {
      return {
        success: false,
        code: err?.code || err?.data?.code,
        error: err?.message || 'Unable to reset password right now.'
      };
    }
  };

  const changeUserPassword = async ({ currentPassword, newPassword }) => {
    if (!currentPassword) {
      return { success: false, error: 'Please enter your current password.' };
    }
    const passVal = validatePassword(newPassword);
    if (!passVal.isValid) {
      return { success: false, error: passVal.message };
    }
    if (currentPassword === newPassword) {
      return { success: false, error: 'New password must be different from your current password.' };
    }

    const client = getSupabase();
    if (!isConfigured() || !client) {
      return {
        success: false,
        error: 'Database authentication service is not configured.'
      };
    }

    try {
      const { data: { session } = {} } = await client.auth.getSession();
      if (!session?.access_token) {
        return {
          success: false,
          code: 'AUTHENTICATION_REQUIRED',
          error: 'Your session has expired. Please sign in again.'
        };
      }

      const res = await changePasswordApi({ currentPassword, newPassword }, session.access_token);
      return {
        success: true,
        mustChangePassword: Boolean(res.mustChangePassword),
        message: res.message || 'Password updated successfully.'
      };
    } catch (err) {
      return {
        success: false,
        code: err?.code || err?.data?.code,
        error: err?.message || 'Unable to change password right now.'
      };
    }
  };

  return {
    registerWithCredentials,
    loginWithCredentials,
    resendVerification,
    requestPasswordResetEmail,
    completePasswordResetWithSession,
    changeUserPassword,
    logoutUser,
    getCurrentSessionAndProfile
  };
};

const defaultService = createAuthService();

export const registerWithCredentials = defaultService.registerWithCredentials;
export const loginWithCredentials = defaultService.loginWithCredentials;
export const resendVerification = defaultService.resendVerification;
export const requestPasswordResetEmail = defaultService.requestPasswordResetEmail;
export const completePasswordResetWithSession = defaultService.completePasswordResetWithSession;
export const changeUserPassword = defaultService.changeUserPassword;
export const logoutUser = defaultService.logoutUser;
export const getCurrentSessionAndProfile = defaultService.getCurrentSessionAndProfile;
