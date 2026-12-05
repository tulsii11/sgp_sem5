import express from 'express';
import {
  register,
  verifyLogin,
  getMe,
  resendVerification,
  forgotPassword,
  resetPassword,
  changePassword,
  logout
} from '../controllers/authController.js';
import { authenticateJwt, authorizeAccount, optionalJwt } from '../middleware/authMiddleware.js';
import {
  registerRateLimiter,
  loginVerifyRateLimiter,
  passwordChangeRateLimiter,
  resendVerificationRateLimiter,
  forgotPasswordRateLimiter
} from '../middleware/rateLimitMiddleware.js';

const router = express.Router();

// POST /api/auth/register - Centralized Student / Company registration
router.post('/register', registerRateLimiter, register);

// POST /api/auth/resend-verification - Resend signup confirmation email
router.post('/resend-verification', resendVerificationRateLimiter, resendVerification);

// POST /api/auth/forgot-password - Non-enumerating password reset dispatch
router.post('/forgot-password', forgotPasswordRateLimiter, forgotPassword);

// POST /api/auth/reset-password - Complete password recovery using active recovery JWT
router.post('/reset-password', passwordChangeRateLimiter, authenticateJwt, resetPassword);

// POST /api/auth/change-password - Authenticated password change (allows pending must_change_password)
router.post(
  '/change-password',
  passwordChangeRateLimiter,
  authenticateJwt,
  authorizeAccount({ allowPasswordChangePending: true }),
  changePassword
);

// POST /api/auth/verify-login - JWT verification + DB profile/role/approval enforcement
router.post('/verify-login', loginVerifyRateLimiter, authenticateJwt, verifyLogin);

// GET /api/auth/me - Session restoration DB profile & company status lookup
router.get('/me', authenticateJwt, getMe);

// POST /api/auth/logout - Best-effort session logout audit
router.post('/logout', optionalJwt, logout);

export default router;
