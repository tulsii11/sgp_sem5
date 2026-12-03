import { supabase } from './supabaseClient';

const API_BASE_URL = import.meta.env.VITE_BACKEND_URL || import.meta.env.VITE_API_URL || 'http://localhost:5000';

/**
 * Reusable helper that sends an authenticated HTTP request to the Express backend.
 * Automatically injects the active Supabase JWT Bearer token into the Authorization header.
 *
 * @param {string} endpoint - API path (e.g. '/api/student/profile')
 * @param {RequestInit} [options={}] - Fetch options
 * @returns {Promise<any>} Parsed JSON response
 */
export async function apiFetch(endpoint, options = {}) {
  const url = `${API_BASE_URL}${endpoint}`;
  const headers = new Headers(options.headers || {});

  // Default JSON header if body exists and content-type is unset
  if (options.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  // Retrieve current active Supabase session
  if (supabase) {
    try {
      const { data: { session } } = await supabase.auth.getSession();
      if (session?.access_token) {
        headers.set('Authorization', `Bearer ${session.access_token}`);
      }
    } catch (err) {
      console.warn('Could not read session token for API request:', err.message);
    }
  }

  const response = await fetch(url, {
    ...options,
    headers
  });

  // Parse response body safely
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
    error.data = data;
    throw error;
  }

  return data;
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

/**
 * Create a new student academic profile (POST).
 *
 * @param {{ collegeName: string, degree: string, branch: string, graduationYear: number, cgpa: number, cgpaScale?: number }} profileData
 */
export async function createStudentProfile(profileData) {
  return apiFetch('/api/student/profile', {
    method: 'POST',
    body: JSON.stringify(profileData)
  });
}

/**
 * Update an existing student academic profile (PUT).
 *
 * @param {{ collegeName?: string, degree?: string, branch?: string, graduationYear?: number, cgpa?: number, cgpaScale?: number }} profileData
 */
export async function updateStudentProfile(profileData) {
  return apiFetch('/api/student/profile', {
    method: 'PUT',
    body: JSON.stringify(profileData)
  });
}

/**
 * Trigger backend placement prediction and database persistence.
 *
 * @param {{ cgpa?: number, techSkills?: string[], projectsCount?: number, internshipsCount?: number }} payload
 */
export async function predictPlacement(payload = {}) {
  return apiFetch('/api/predict-placement', {
    method: 'POST',
    body: JSON.stringify(payload)
  });
}

/**
 * Public backend health check.
 */
export async function getHealthCheck() {
  return apiFetch('/api/health', { method: 'GET' });
}

export default {
  apiFetch,
  getStudentProfile,
  createStudentProfile,
  updateStudentProfile,
  predictPlacement,
  getHealthCheck
};
