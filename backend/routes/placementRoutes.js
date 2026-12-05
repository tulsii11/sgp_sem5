import express from 'express';
import {
  getHealthCheck,
  getStudentProfile,
  createStudentProfile,
  updateStudentProfile,
  predictPlacement,
  analyzeCareerManual,
  analyzeResume
} from '../controllers/placementController.js';
import {
  addStudentSkill,
  deleteStudentSkill,
  addStudentExperience,
  deleteStudentExperience,
  addStudentBacklog,
  updateStudentBacklog,
  deleteStudentBacklog,
  addStudentPreference,
  deleteStudentPreference,
  uploadStudentResume,
  getStudentResumes,
  getResumeDownloadUrl,
  deleteStudentResume,
  getStudentJobs,
  getStudentApplications,
  applyToJob
} from '../controllers/studentController.js';
import {
  getAvailableSkills,
  createSkillCatalogEntry,
  getCompanyProfile,
  updateCompanyProfile,
  getCompanyJobs,
  getCompanyJobById,
  createCompanyJob,
  updateCompanyJob,
  deleteCompanyJob,
  getCompanyApplicants,
  updateApplicationStatus,
  scheduleApplicationInterview,
  updateInterviewStatus,
  getApplicantResumeDownloadUrl
} from '../controllers/companyController.js';
import {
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
  deleteMyNotification
} from '../controllers/adminController.js';
import { requireAuth, requireRole } from '../middleware/authMiddleware.js';

const router = express.Router();

// Public Health Check Endpoint (remains accessible without authentication)
router.get('/health', getHealthCheck);

// Protected Student Profile & Ecosystem Endpoints (Strictly require verified Supabase Bearer token and 'student' role)
router.get('/student/profile', requireAuth, requireRole(['student']), getStudentProfile);
router.post('/student/profile', requireAuth, requireRole(['student']), createStudentProfile);
router.put('/student/profile', requireAuth, requireRole(['student']), updateStudentProfile);

router.post('/student/skills', requireAuth, requireRole(['student']), addStudentSkill);
router.delete('/student/skills/:skillId', requireAuth, requireRole(['student']), deleteStudentSkill);

router.post('/student/experiences', requireAuth, requireRole(['student']), addStudentExperience);
router.delete('/student/experiences/:id', requireAuth, requireRole(['student']), deleteStudentExperience);

router.post('/student/backlogs', requireAuth, requireRole(['student']), addStudentBacklog);
router.put('/student/backlogs/:id', requireAuth, requireRole(['student']), updateStudentBacklog);
router.delete('/student/backlogs/:id', requireAuth, requireRole(['student']), deleteStudentBacklog);

router.post('/student/preferences', requireAuth, requireRole(['student']), addStudentPreference);
router.delete('/student/preferences/:id', requireAuth, requireRole(['student']), deleteStudentPreference);

router.get('/student/resumes', requireAuth, requireRole(['student']), getStudentResumes);
router.post('/student/resumes', requireAuth, requireRole(['student']), uploadStudentResume);
router.get('/student/resumes/:id/download', requireAuth, requireRole(['student']), getResumeDownloadUrl);
router.delete('/student/resumes/:id', requireAuth, requireRole(['student']), deleteStudentResume);

router.get('/student/jobs', requireAuth, requireRole(['student']), getStudentJobs);
router.get('/student/applications', requireAuth, requireRole(['student']), getStudentApplications);
router.post('/student/applications', requireAuth, requireRole(['student']), applyToJob);

// Protected Placement Prediction Endpoint
router.post('/predict-placement', requireAuth, requireRole(['student']), predictPlacement);

// Protected Company Portal Endpoints (Strictly verified Supabase JWT + approved 'company' role)
router.get('/company/skills', requireAuth, requireRole(['company', 'admin', 'tpo']), getAvailableSkills);
router.post('/company/skills', requireAuth, requireRole(['company', 'admin', 'tpo']), createSkillCatalogEntry);
router.get('/company/profile', requireAuth, requireRole(['company']), getCompanyProfile);
router.put('/company/profile', requireAuth, requireRole(['company']), updateCompanyProfile);
router.get('/company/jobs', requireAuth, requireRole(['company']), getCompanyJobs);
router.get('/company/jobs/:id', requireAuth, requireRole(['company']), getCompanyJobById);
router.post('/company/jobs', requireAuth, requireRole(['company']), createCompanyJob);
router.put('/company/jobs/:id', requireAuth, requireRole(['company']), updateCompanyJob);
router.delete('/company/jobs/:id', requireAuth, requireRole(['company']), deleteCompanyJob);
router.get('/company/applicants', requireAuth, requireRole(['company']), getCompanyApplicants);
router.patch('/company/applications/:id/status', requireAuth, requireRole(['company']), updateApplicationStatus);
router.post('/company/applications/:id/interviews', requireAuth, requireRole(['company']), scheduleApplicationInterview);
router.patch('/company/interviews/:id', requireAuth, requireRole(['company']), updateInterviewStatus);
router.get('/company/resumes/:id/download', requireAuth, requireRole(['company']), getApplicantResumeDownloadUrl);

// Protected TPO / Admin Portal Endpoints (Strictly verified Supabase JWT + 'admin' or 'tpo' role)
router.get('/admin/overview', requireAuth, requireRole(['admin', 'tpo']), getAdminOverview);
router.get('/admin/companies', requireAuth, requireRole(['admin', 'tpo']), getAdminCompanies);
router.patch('/admin/companies/:id/approval', requireAuth, requireRole(['admin', 'tpo']), updateCompanyApproval);
router.get('/admin/students', requireAuth, requireRole(['admin', 'tpo']), getAdminStudents);
router.patch('/admin/students/:profileId/status', requireAuth, requireRole(['admin', 'tpo']), updateStudentAccountStatus);
router.get('/admin/drives', requireAuth, requireRole(['admin', 'tpo']), getAdminDrives);
router.post('/admin/drives', requireAuth, requireRole(['admin', 'tpo']), createAdminDrive);
router.patch('/admin/drives/:id/status', requireAuth, requireRole(['admin', 'tpo']), updateAdminDriveStatus);
router.get('/admin/placement-reports', requireAuth, requireRole(['admin', 'tpo']), getPlacementReports);
router.post('/admin/placement-reports', requireAuth, requireRole(['admin', 'tpo']), createPlacementReport);
router.patch('/admin/placement-reports/:id/review', requireAuth, requireRole(['admin', 'tpo']), reviewPlacementReport);
router.get('/admin/notices', requireAuth, requireRole(['admin', 'tpo']), getAdminNotices);
router.post('/admin/notices', requireAuth, requireRole(['admin', 'tpo']), createAdminNotice);
router.delete('/admin/notices/:id', requireAuth, requireRole(['admin', 'tpo']), deleteAdminNotice);
router.get('/admin/settings', requireAuth, requireRole(['admin', 'tpo']), getAdminSettings);
router.put('/admin/settings', requireAuth, requireRole(['admin', 'tpo']), updateAdminSettings);

// Shared User Notifications Endpoints
router.get('/notifications', requireAuth, getMyNotifications);
router.patch('/notifications/read-all', requireAuth, markAllNotificationsRead);
router.patch('/notifications/:id/read', requireAuth, markNotificationRead);
router.delete('/notifications/:id', requireAuth, deleteMyNotification);

// POST /api/career/manual
router.post('/career/manual', analyzeCareerManual);

// POST /api/career/resume
router.post('/career/resume', analyzeResume);

export default router;
