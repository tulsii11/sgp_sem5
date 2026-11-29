import express from 'express';
import {
  getHealthCheck,
  predictPlacement,
  analyzeCareerManual,
  analyzeResume,
  getStudentProfile
} from '../controllers/placementController.js';

const router = express.Router();

// GET /api/health
router.get('/health', getHealthCheck);

// GET /api/student/profile
router.get('/student/profile', getStudentProfile);

// POST /api/predict-placement
router.post('/predict-placement', predictPlacement);

// POST /api/career/manual
router.post('/career/manual', analyzeCareerManual);

// POST /api/career/resume
router.post('/career/resume', analyzeResume);

export default router;
