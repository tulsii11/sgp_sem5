import { supabase } from './supabaseClient.js';

const API_BASE_URL =
  import.meta?.env?.VITE_BACKEND_URL ||
  import.meta?.env?.VITE_API_URL ||
  (typeof window !== 'undefined' && window.location?.origin ? '' : 'http://localhost:5000');

/**
 * Reusable helper that sends an HTTP request to the Express backend.
 * Automatically injects the active Supabase JWT Bearer token when Authorization header is unset.
 *
 * @param {string} endpoint - API path (e.g. '/api/student/profile')
 * @param {RequestInit & { skipAuthHeader?: boolean, retryOnNetworkError?: boolean }} [options={}] - Fetch options
 * @returns {Promise<any>} Parsed JSON response
 */
export async function apiFetch(endpoint, options = {}) {
  const { skipAuthHeader = false, retryOnNetworkError = false, ...fetchOptions } = options;
  const url = `${API_BASE_URL}${endpoint}`;
  const headers = new Headers(fetchOptions.headers || {});

  if (fetchOptions.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  if (supabase && !skipAuthHeader && !headers.has('Authorization')) {
    try {
      const { data: { session } } = await supabase.auth.getSession();
      if (session?.access_token) {
        headers.set('Authorization', `Bearer ${session.access_token}`);
      }
    } catch (err) {
      console.warn('Could not read session token for API request:', err.message);
    }
  }

  let response;
  try {
    response = await fetch(url, {
      ...fetchOptions,
      headers
    });
  } catch (networkErr) {
    if (retryOnNetworkError) {
      await new Promise((resolve) => setTimeout(resolve, 400));
      response = await fetch(url, {
        ...fetchOptions,
        headers
      });
    } else {
      throw networkErr;
    }
  }

  let data;
  const contentType = response.headers.get('content-type');
  if (contentType && contentType.includes('application/json')) {
    try {
      data = await response.json();
    } catch {
      data = null;
    }
  } else {
    data = await response.text();
  }

  if (!response.ok) {
    const errorMessage = (typeof data === 'object' && data?.error)
      ? data.error
      : (typeof data === 'string' && data.length < 200 ? data : `Request failed with status ${response.status}`);

    const error = new Error(errorMessage);
    error.status = response.status;
    error.code = typeof data === 'object' ? data?.code : undefined;
    error.data = data;
    throw error;
  }

  return data;
}

/**
 * Centralized backend registration endpoint (POST /api/auth/register).
 */
export async function registerAccount(payload) {
  return apiFetch('/api/auth/register', {
    method: 'POST',
    skipAuthHeader: true,
    body: JSON.stringify(payload)
  });
}

/**
 * Centralized backend login verification endpoint (POST /api/auth/verify-login).
 */
export async function verifyLoginSession(selectedRole, accessToken = null) {
  return apiFetch('/api/auth/verify-login', {
    method: 'POST',
    retryOnNetworkError: true,
    ...(accessToken ? { headers: { Authorization: `Bearer ${accessToken}` } } : {}),
    body: JSON.stringify({ selectedRole })
  });
}

/**
 * Centralized backend session profile verification (GET /api/auth/me).
 */
export async function fetchCurrentAuthProfile(accessToken = null) {
  return apiFetch('/api/auth/me', {
    method: 'GET',
    retryOnNetworkError: true,
    ...(accessToken ? { headers: { Authorization: `Bearer ${accessToken}` } } : {})
  });
}

/**
 * Resend signup verification email cleanly via backend.
 */
export async function resendVerificationEmail(email) {
  return apiFetch('/api/auth/resend-verification', {
    method: 'POST',
    skipAuthHeader: true,
    body: JSON.stringify({ email })
  });
}

/**
 * Best-effort backend logout audit log.
 */
export async function notifyBackendLogout(accessToken = null) {
  return apiFetch('/api/auth/logout', {
    method: 'POST',
    retryOnNetworkError: true,
    ...(accessToken ? { headers: { Authorization: `Bearer ${accessToken}` } } : {})
  });
}

/**
 * Fetch authenticated student profile from backend.
 * Returns { hasAcademicProfile: false, student: null } if 404 (not yet created).
 */
export async function getStudentProfile() {
  try {
    return await apiFetch('/api/student/profile', { method: 'GET' });
  } catch (err) {
    if (err.status === 404) {
      return {
        success: false,
        hasAcademicProfile: false,
        student: null,
        message: 'No student academic profile found for this account.'
      };
    }
    throw err;
  }
}

export async function createStudentProfile(profileData) {
  return apiFetch('/api/student/profile', {
    method: 'POST',
    body: JSON.stringify(profileData)
  });
}

export async function updateStudentProfile(profileData) {
  return apiFetch('/api/student/profile', {
    method: 'PUT',
    body: JSON.stringify(profileData)
  });
}

export async function predictPlacement(payload = {}) {
  return apiFetch('/api/predict-placement', {
    method: 'POST',
    body: JSON.stringify(payload)
  });
}

export async function getHealthCheck() {
  return apiFetch('/api/health', { method: 'GET' });
}

export default {
  apiFetch,
  registerAccount,
  verifyLoginSession,
  fetchCurrentAuthProfile,
  resendVerificationEmail,
  notifyBackendLogout,
  getStudentProfile,
  createStudentProfile,
  updateStudentProfile,
  predictPlacement,
  getHealthCheck
};
