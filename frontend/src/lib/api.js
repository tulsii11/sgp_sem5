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
 * Non-enumerating forgot-password dispatch (POST /api/auth/forgot-password).
 */
export async function requestPasswordReset(email) {
  return apiFetch('/api/auth/forgot-password', {
    method: 'POST',
    skipAuthHeader: true,
    body: JSON.stringify({ email })
  });
}

/**
 * Completes password recovery using active Supabase recovery JWT (POST /api/auth/reset-password).
 */
export async function completePasswordReset(newPassword, accessToken = null) {
  return apiFetch('/api/auth/reset-password', {
    method: 'POST',
    ...(accessToken ? { headers: { Authorization: `Bearer ${accessToken}` } } : {}),
    body: JSON.stringify({ newPassword })
  });
}

/**
 * Authenticated password change (POST /api/auth/change-password).
 */
export async function changeAccountPassword({ currentPassword, newPassword }, accessToken = null) {
  return apiFetch('/api/auth/change-password', {
    method: 'POST',
    ...(accessToken ? { headers: { Authorization: `Bearer ${accessToken}` } } : {}),
    body: JSON.stringify({ currentPassword, newPassword })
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

export async function addStudentSkill(payload) {
  return apiFetch('/api/student/skills', { method: 'POST', body: JSON.stringify(payload) });
}

export async function removeStudentSkill(skillId) {
  return apiFetch(`/api/student/skills/${encodeURIComponent(skillId)}`, { method: 'DELETE' });
}

export async function addStudentExperience(payload) {
  return apiFetch('/api/student/experiences', { method: 'POST', body: JSON.stringify(payload) });
}

export async function removeStudentExperience(id) {
  return apiFetch(`/api/student/experiences/${encodeURIComponent(id)}`, { method: 'DELETE' });
}

export async function addStudentBacklog(payload) {
  return apiFetch('/api/student/backlogs', { method: 'POST', body: JSON.stringify(payload) });
}

export async function updateStudentBacklog(id, status) {
  return apiFetch(`/api/student/backlogs/${encodeURIComponent(id)}`, { method: 'PUT', body: JSON.stringify({ status }) });
}

export async function removeStudentBacklog(id) {
  return apiFetch(`/api/student/backlogs/${encodeURIComponent(id)}`, { method: 'DELETE' });
}

export async function addStudentPreference(payload) {
  return apiFetch('/api/student/preferences', { method: 'POST', body: JSON.stringify(payload) });
}

export async function removeStudentPreference(id) {
  return apiFetch(`/api/student/preferences/${encodeURIComponent(id)}`, { method: 'DELETE' });
}

export async function getStudentResumes() {
  return apiFetch('/api/student/resumes', { method: 'GET' });
}

export async function uploadStudentResume(payload) {
  return apiFetch('/api/student/resumes', { method: 'POST', body: JSON.stringify(payload) });
}

export async function getResumeDownloadUrl(id) {
  return apiFetch(`/api/student/resumes/${encodeURIComponent(id)}/download`, { method: 'GET' });
}

export async function deleteStudentResume(id) {
  return apiFetch(`/api/student/resumes/${encodeURIComponent(id)}`, { method: 'DELETE' });
}

export async function fetchStudentJobs() {
  return apiFetch('/api/student/jobs', { method: 'GET' });
}

export async function fetchStudentApplications() {
  return apiFetch('/api/student/applications', { method: 'GET' });
}

export async function submitJobApplication(payload) {
  return apiFetch('/api/student/applications', { method: 'POST', body: JSON.stringify(payload) });
}

// ============================================================================
// Company Portal APIs
// ============================================================================
export async function getCompanyProfile() {
  return apiFetch('/api/company/profile', { method: 'GET' });
}

export async function updateCompanyProfile(payload) {
  return apiFetch('/api/company/profile', { method: 'PUT', body: JSON.stringify(payload) });
}

export async function getCompanySkills() {
  return apiFetch('/api/company/skills', { method: 'GET' });
}

export async function createCompanySkill(payload) {
  return apiFetch('/api/company/skills', { method: 'POST', body: JSON.stringify(payload) });
}

export async function getCompanyJobsApi() {
  return apiFetch('/api/company/jobs', { method: 'GET' });
}

export async function createCompanyJobApi(payload) {
  return apiFetch('/api/company/jobs', { method: 'POST', body: JSON.stringify(payload) });
}

export async function updateCompanyJobApi(jobId, payload) {
  return apiFetch(`/api/company/jobs/${encodeURIComponent(jobId)}`, {
    method: 'PUT',
    body: JSON.stringify(payload)
  });
}

export async function deleteCompanyJobApi(jobId) {
  return apiFetch(`/api/company/jobs/${encodeURIComponent(jobId)}`, { method: 'DELETE' });
}

export async function getCompanyApplicantsApi({ jobId = 'all', status = 'all' } = {}) {
  const params = new URLSearchParams();
  if (jobId && jobId !== 'all') params.set('jobId', jobId);
  if (status && status !== 'all') params.set('status', status);
  const qs = params.toString();
  return apiFetch(`/api/company/applicants${qs ? `?${qs}` : ''}`, { method: 'GET' });
}

export async function updateApplicationStatusApi(applicationId, payload) {
  return apiFetch(`/api/company/applications/${encodeURIComponent(applicationId)}/status`, {
    method: 'PATCH',
    body: JSON.stringify(payload)
  });
}

export async function scheduleApplicationInterviewApi(applicationId, payload) {
  return apiFetch(`/api/company/applications/${encodeURIComponent(applicationId)}/interviews`, {
    method: 'POST',
    body: JSON.stringify(payload)
  });
}

export async function updateInterviewStatusApi(interviewId, status) {
  return apiFetch(`/api/company/interviews/${encodeURIComponent(interviewId)}`, {
    method: 'PATCH',
    body: JSON.stringify({ status })
  });
}

export async function getApplicantResumeDownloadUrlApi(resumeId) {
  return apiFetch(`/api/company/resumes/${encodeURIComponent(resumeId)}/download`, { method: 'GET' });
}

// ============================================================================
// TPO / Admin Portal APIs
// ============================================================================
export async function getAdminOverview() {
  return apiFetch('/api/admin/overview', { method: 'GET' });
}

export async function getAdminCompanies(status = 'all') {
  const qs = status && status !== 'all' ? `?status=${encodeURIComponent(status)}` : '';
  return apiFetch(`/api/admin/companies${qs}`, { method: 'GET' });
}

export async function updateCompanyApproval(companyId, payload) {
  return apiFetch(`/api/admin/companies/${encodeURIComponent(companyId)}/approval`, {
    method: 'PATCH',
    body: JSON.stringify(payload)
  });
}

export async function getAdminStudents() {
  return apiFetch('/api/admin/students', { method: 'GET' });
}

export async function updateStudentAccountStatus(profileId, accountStatus) {
  return apiFetch(`/api/admin/students/${encodeURIComponent(profileId)}/status`, {
    method: 'PATCH',
    body: JSON.stringify({ accountStatus })
  });
}

export async function getAdminDrives() {
  return apiFetch('/api/admin/drives', { method: 'GET' });
}

export async function createAdminDrive(payload) {
  return apiFetch('/api/admin/drives', { method: 'POST', body: JSON.stringify(payload) });
}

export async function updateAdminDriveStatus(driveId, status) {
  return apiFetch(`/api/admin/drives/${encodeURIComponent(driveId)}/status`, {
    method: 'PATCH',
    body: JSON.stringify({ status })
  });
}

export async function getPlacementReports() {
  return apiFetch('/api/admin/placement-reports', { method: 'GET' });
}

export async function createPlacementReport(payload) {
  return apiFetch('/api/admin/placement-reports', { method: 'POST', body: JSON.stringify(payload) });
}

export async function reviewPlacementReport(reportId, payload) {
  return apiFetch(`/api/admin/placement-reports/${encodeURIComponent(reportId)}/review`, {
    method: 'PATCH',
    body: JSON.stringify(payload)
  });
}

export async function getAdminNotices() {
  return apiFetch('/api/admin/notices', { method: 'GET' });
}

export async function createAdminNotice(payload) {
  return apiFetch('/api/admin/notices', { method: 'POST', body: JSON.stringify(payload) });
}

export async function deleteAdminNotice(noticeId) {
  return apiFetch(`/api/admin/notices/${encodeURIComponent(noticeId)}`, { method: 'DELETE' });
}

export async function getAdminSettings() {
  return apiFetch('/api/admin/settings', { method: 'GET' });
}

export async function updateAdminSettings(payload) {
  return apiFetch('/api/admin/settings', { method: 'PUT', body: JSON.stringify(payload) });
}

export async function getMyNotifications() {
  return apiFetch('/api/notifications', { method: 'GET' });
}

export async function markAllNotificationsRead() {
  return apiFetch('/api/notifications/read-all', { method: 'PATCH' });
}

export async function markNotificationRead(id) {
  return apiFetch(`/api/notifications/${encodeURIComponent(id)}/read`, { method: 'PATCH' });
}

export async function deleteMyNotification(id) {
  return apiFetch(`/api/notifications/${encodeURIComponent(id)}`, { method: 'DELETE' });
}

export default {
  apiFetch,
  registerAccount,
  verifyLoginSession,
  fetchCurrentAuthProfile,
  resendVerificationEmail,
  notifyBackendLogout,
  requestPasswordReset,
  completePasswordReset,
  changeAccountPassword,
  getStudentProfile,
  createStudentProfile,
  updateStudentProfile,
  addStudentSkill,
  removeStudentSkill,
  addStudentExperience,
  removeStudentExperience,
  addStudentBacklog,
  updateStudentBacklog,
  removeStudentBacklog,
  addStudentPreference,
  removeStudentPreference,
  getStudentResumes,
  uploadStudentResume,
  getResumeDownloadUrl,
  deleteStudentResume,
  fetchStudentJobs,
  fetchStudentApplications,
  submitJobApplication,
  getCompanyProfile,
  updateCompanyProfile,
  getCompanySkills,
  createCompanySkill,
  getCompanyJobsApi,
  createCompanyJobApi,
  updateCompanyJobApi,
  deleteCompanyJobApi,
  getCompanyApplicantsApi,
  updateApplicationStatusApi,
  scheduleApplicationInterviewApi,
  updateInterviewStatusApi,
  getApplicantResumeDownloadUrlApi,
  getAdminOverview,
  getAdminCompanies,
  updateCompanyApproval,
  getAdminStudents,
  updateStudentAccountStatus,
  getAdminDrives,
  createAdminDrive,
  updateAdminDriveStatus,
  getPlacementReports,
  createPlacementReport,
  reviewPlacementReport,
  getAdminNotices,
  createAdminNotice,
  deleteAdminNotice,
  getAdminSettings,
  updateAdminSettings,
  getMyNotifications,
  markAllNotificationsRead,
  markNotificationRead,
  deleteMyNotification,
  predictPlacement,
  getHealthCheck
};
