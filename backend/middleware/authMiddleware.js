import { isSupabaseConfigured, getSupabaseAdmin } from '../lib/supabaseAdmin.js';
import { createUserClient } from '../lib/supabaseClient.js';
import { logAuditEvent } from '../lib/auditLogger.js';

/**
 * Extracts the Bearer token from the HTTP Authorization header.
 *
 * @param {import('express').Request} req
 * @returns {string | null}
 */
export const extractBearerToken = (req) => {
  const authHeader = req?.headers?.authorization;
  if (!authHeader || typeof authHeader !== 'string' || !authHeader.startsWith('Bearer ')) {
    return null;
  }
  const token = authHeader.substring(7).trim();
  return token || null;
};

/**
 * Creates authentication and account authorization middlewares with injectable dependencies
 * for deterministic testing and clean separation between JWT verification and DB authorization.
 *
 * @param {object} [deps={}]
 */
export const createAuthMiddleware = ({
  getAdmin = getSupabaseAdmin,
  createUserSupabase = createUserClient,
  isConfigured = isSupabaseConfigured,
  auditLog = logAuditEvent
} = {}) => {
  /**
   * Loads trusted profile and (when applicable) company status strictly from PostgreSQL.
   * Never trusts JWT user_metadata/app_metadata for role or status decisions.
   *
   * @param {string} userId
   */
  const loadAccountState = async (userId) => {
    const admin = getAdmin();
    const { data: profile, error: profileError } = await admin
      .from('profiles')
      .select('id, role, full_name, account_status, must_change_password')
      .eq('id', userId)
      .maybeSingle();

    if (profileError) {
      return { status: 500, code: 'PROFILE_LOOKUP_FAILED', error: 'Failed to verify user profile in database' };
    }

    if (!profile || !profile.role) {
      return { status: 403, code: 'PROFILE_MISSING', error: 'User profile not found. Access denied.' };
    }

    let companyInfo = null;
    if (profile.role === 'company') {
      const { data: comp, error: compError } = await admin
        .from('companies')
        .select('id, company_name, approval_status')
        .eq('profile_id', profile.id)
        .maybeSingle();

      if (compError) {
        return { status: 500, code: 'COMPANY_LOOKUP_FAILED', error: 'Failed to verify company record in database' };
      }
      companyInfo = comp || null;
    }

    return {
      status: 200,
      profile,
      company: companyInfo
    };
  };

  /**
   * Layer 1 Middleware: Cryptographically verifies Supabase Bearer JWT only.
   * Attaches `req.authUser` and `req.accessToken` without evaluating DB profile/approval rules.
   */
  const authenticateJwt = async (req, res, next) => {
    if (!isConfigured()) {
      return res.status(503).json({
        success: false,
        code: 'AUTH_SERVICE_UNCONFIGURED',
        error: 'Database authentication service is currently not configured.'
      });
    }

    const token = extractBearerToken(req);
    if (!token) {
      return res.status(401).json({
        success: false,
        code: 'AUTH_HEADER_INVALID',
        error: 'Authorization header missing or invalid. Format: Bearer <token>'
      });
    }

    try {
      const admin = getAdmin();
      const { data: { user } = {}, error: authError } = await admin.auth.getUser(token);

      if (authError || !user) {
        return res.status(401).json({
          success: false,
          code: 'TOKEN_INVALID_OR_EXPIRED',
          error: 'Invalid or expired authentication session'
        });
      }

      req.authUser = user;
      req.accessToken = token;
      return next();
    } catch (err) {
      return res.status(500).json({
        success: false,
        code: 'AUTH_VERIFICATION_ERROR',
        error: 'Authentication verification failure: ' + (err.message || 'Internal error')
      });
    }
  };

  /**
   * Best-effort JWT parser for routes like logout that must not fail when tokens are missing/expired.
   * Populates `req.authUser` and `req.accessToken` when valid; leaves unset otherwise.
   */
  const optionalJwt = async (req, _res, next) => {
    const token = extractBearerToken(req);
    if (!token || !isConfigured()) {
      return next();
    }

    try {
      const admin = getAdmin();
      const { data: { user } = {}, error: authError } = await admin.auth.getUser(token);
      if (!authError && user) {
        req.authUser = user;
        req.accessToken = token;
      }
    } catch {
      // Best-effort parsing intentionally ignores lookup failures
    }
    return next();
  };

  /**
   * Layer 2 Middleware: Enforces database-backed account state and constructs `req.user` + `req.supabase`.
   * Must run after `authenticateJwt`.
   *
   * @param {object} [options={}]
   * @param {boolean} [options.allowPasswordChangePending=false]
   */
  const authorizeAccount = (options = {}) => {
    const { allowPasswordChangePending = false } = options;

    return async (req, res, next) => {
      if (!req.authUser || !req.accessToken) {
        return res.status(401).json({
          success: false,
          code: 'AUTHENTICATION_REQUIRED',
          error: 'Authentication required'
        });
      }

      try {
        const accountState = await loadAccountState(req.authUser.id);
        if (accountState.status !== 200) {
          if (accountState.status === 403 && accountState.code === 'PROFILE_MISSING') {
            await auditLog({
              actorProfileId: null,
              actionType: 'AUTH_ACCESS_DENIED',
              entityType: 'profiles',
              entityId: req.authUser.id,
              metadata: { reason: 'PROFILE_MISSING', authUserId: req.authUser.id }
            });
          }
          return res.status(accountState.status).json({
            success: false,
            code: accountState.code,
            error: accountState.error
          });
        }

        const { profile, company } = accountState;

        if (profile.account_status !== 'active') {
          await auditLog({
            actorProfileId: profile.id,
            actionType: 'AUTH_ACCESS_DENIED',
            entityType: 'profiles',
            entityId: profile.id,
            metadata: { reason: 'ACCOUNT_INACTIVE', accountStatus: profile.account_status }
          });
          return res.status(403).json({
            success: false,
            code: 'ACCOUNT_INACTIVE',
            error: `Account is ${profile.account_status || 'inactive'}. Access denied. Please contact the administrator.`
          });
        }

        const mustChangePassword = Boolean(profile.must_change_password);
        if (mustChangePassword && allowPasswordChangePending !== true) {
          await auditLog({
            actorProfileId: profile.id,
            actionType: 'AUTH_ACCESS_DENIED',
            entityType: 'profiles',
            entityId: profile.id,
            metadata: { reason: 'PASSWORD_CHANGE_REQUIRED' }
          });
          return res.status(403).json({
            success: false,
            code: 'PASSWORD_CHANGE_REQUIRED',
            error: 'Password change required before accessing this resource.'
          });
        }

        let userSupabase;
        try {
          userSupabase = createUserSupabase(req.accessToken);
        } catch (clientErr) {
          return res.status(503).json({
            success: false,
            code: 'SUPABASE_CLIENT_UNAVAILABLE',
            error: clientErr.message
          });
        }

        // Preserve exact req.user shape used by placementController.js while exposing mustChangePassword
        req.user = {
          id: req.authUser.id,
          email: req.authUser.email,
          role: profile.role,
          fullName: profile.full_name || null,
          accountStatus: profile.account_status,
          mustChangePassword,
          company
        };
        req.supabase = userSupabase;

        return next();
      } catch (err) {
        return res.status(500).json({
          success: false,
          code: 'AUTHORIZATION_ERROR',
          error: 'Account authorization failure: ' + (err.message || 'Internal error')
        });
      }
    };
  };

  const standardAuthorize = authorizeAccount({ allowPasswordChangePending: false });

  /**
   * Strict Composite Authentication & Account Authorization Middleware.
   * Preserves full compatibility with existing placementRoutes.js and placementController.js.
   */
  const requireAuth = async (req, res, next) => {
    let jwtPassed = false;
    await authenticateJwt(req, res, () => {
      jwtPassed = true;
    });
    if (!jwtPassed) return undefined;
    return standardAuthorize(req, res, next);
  };

  /**
   * Optional Authentication Middleware.
   * Allows genuinely anonymous requests (no Authorization header),
   * but enforces full verification when an Authorization header is provided.
   */
  const optionalAuth = async (req, res, next) => {
    if (req.headers.authorization === undefined) {
      return next();
    }
    return requireAuth(req, res, next);
  };

  /**
   * Role-Based Access Control (RBAC) Guard.
   * Ensures the verified user has one of the allowed roles and meets status/approval/password requirements.
   *
   * @param {string[]} allowedRoles
   * @param {object} [options={}]
   * @param {boolean} [options.requireCompanyApproval=true]
   * @param {boolean} [options.allowPasswordChangePending=false]
   */
  const requireRole = (allowedRoles = [], options = {}) => {
    const {
      requireCompanyApproval = true,
      allowPasswordChangePending = false
    } = options || {};

    return (req, res, next) => {
      if (!req.user) {
        return res.status(401).json({
          success: false,
          code: 'AUTHENTICATION_REQUIRED',
          error: 'Authentication required'
        });
      }

      if (req.user.accountStatus !== 'active') {
        return res.status(403).json({
          success: false,
          code: 'ACCOUNT_INACTIVE',
          error: 'Account is not active. Access denied.'
        });
      }

      if (req.user.mustChangePassword && allowPasswordChangePending !== true) {
        return res.status(403).json({
          success: false,
          code: 'PASSWORD_CHANGE_REQUIRED',
          error: 'Password change required before accessing this resource.'
        });
      }

      if (!allowedRoles.includes(req.user.role)) {
        return res.status(403).json({
          success: false,
          code: 'ROLE_FORBIDDEN',
          error: `Forbidden: Access restricted to [${allowedRoles.join(', ')}] role(s)`
        });
      }

      if (req.user.role === 'company' && requireCompanyApproval !== false) {
        if (!req.user.company) {
          return res.status(403).json({
            success: false,
            code: 'COMPANY_PROFILE_MISSING',
            error: 'Forbidden: No company profile found for this account. Contact TPO admin.'
          });
        }
        if (req.user.company.approval_status !== 'approved') {
          return res.status(403).json({
            success: false,
            code: 'COMPANY_NOT_APPROVED',
            error: `Forbidden: Company account approval status is '${req.user.company.approval_status}'. Only approved companies may perform this action.`
          });
        }
      }

      return next();
    };
  };

  return {
    extractBearerToken,
    loadAccountState,
    authenticateJwt,
    optionalJwt,
    authorizeAccount,
    requireAuth,
    optionalAuth,
    requireRole
  };
};

const defaultAuthMiddleware = createAuthMiddleware();

export const loadAccountState = defaultAuthMiddleware.loadAccountState;
export const authenticateJwt = defaultAuthMiddleware.authenticateJwt;
export const optionalJwt = defaultAuthMiddleware.optionalJwt;
export const authorizeAccount = defaultAuthMiddleware.authorizeAccount;
export const requireAuth = defaultAuthMiddleware.requireAuth;
export const optionalAuth = defaultAuthMiddleware.optionalAuth;
export const requireRole = defaultAuthMiddleware.requireRole;
