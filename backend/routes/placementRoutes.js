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
import { requireAuth, requireRole } from '../middleware/authMiddleware.js';

const router = express.Router();

// Public Health Check Endpoint (remains accessible without authentication)
router.get('/health', getHealthCheck);

// Protected Student Profile Endpoints (Strictly require verified Supabase Bearer token and 'student' role)
router.get('/student/profile', requireAuth, requireRole(['student']), getStudentProfile);
router.post('/student/profile', requireAuth, requireRole(['student']), createStudentProfile);
router.put('/student/profile', requireAuth, requireRole(['student']), updateStudentProfile);

// Protected Placement Prediction Endpoint
router.post('/predict-placement', requireAuth, requireRole(['student']), predictPlacement);

// POST /api/career/manual
router.post('/career/manual', analyzeCareerManual);

// POST /api/career/resume
router.post('/career/resume', analyzeResume);

export default router;
