import { isSupabaseConfigured, getSupabaseAdmin } from '../lib/supabaseAdmin.js';
import { createUserClient } from '../lib/supabaseClient.js';

/**
 * Extracts the Bearer token from the HTTP Authorization header.
 */
const extractBearerToken = (req) => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return null;
  }
  const token = authHeader.substring(7).trim();
  return token || null;
};

/**
 * Verifies a Supabase JWT and resolves the trusted user profile and company status from PostgreSQL.
 * Never trusts client-supplied metadata or defaults missing profiles.
 */
const resolveVerifiedUser = async (token) => {
  const admin = getSupabaseAdmin();
  const { data: { user }, error: authError } = await admin.auth.getUser(token);

  if (authError || !user) {
    return { status: 401, error: 'Invalid or expired authentication session' };
  }

  // Require successful database profile lookup; never rely on user_metadata/app_metadata as authoritative role
  const { data: profile, error: profileError } = await admin
    .from('profiles')
    .select('id, role, full_name, account_status')
    .eq('id', user.id)
    .maybeSingle();

  if (profileError) {
    return { status: 500, error: 'Failed to verify user profile in database' };
  }

  if (!profile || !profile.role) {
    return { status: 403, error: 'User profile not found. Access denied.' };
  }

  // Strictly enforce active account status
  if (profile.account_status !== 'active') {
    return {
      status: 403,
      error: `Account is ${profile.account_status || 'inactive'}. Access denied. Please contact the administrator.`
    };
  }

  let companyInfo = null;
  if (profile.role === 'company') {
    const { data: comp, error: compError } = await admin
      .from('companies')
      .select('id, company_name, approval_status')
      .eq('profile_id', profile.id)
      .maybeSingle();

    if (compError) {
      return { status: 500, error: 'Failed to verify company record in database' };
    }
    companyInfo = comp || null;
  }

  let userSupabase;
  try {
    userSupabase = createUserClient(token);
  } catch (clientErr) {
    return { status: 503, error: clientErr.message };
  }

  return {
    status: 200,
    user: {
      id: user.id,
      email: user.email,
      role: profile.role,
      fullName: profile.full_name || null,
      accountStatus: profile.account_status,
      company: companyInfo
    },
    supabase: userSupabase
  };
};

/**
 * Optional Authentication Middleware.
 * Allows genuinely anonymous requests (no Authorization header),
 * but rejects invalid/expired/unauthorized tokens instead of silently downgrading them.
 */
export const optionalAuth = async (req, res, next) => {
  if (req.headers.authorization === undefined) {
    return next();
  }

  if (!isSupabaseConfigured()) {
    return res.status(503).json({
      success: false,
      error: 'Database authentication service is currently not configured.'
    });
  }

  const token = extractBearerToken(req);
  if (!token) {
    return res.status(401).json({
      success: false,
      error: 'Authorization header invalid. Format: Bearer <token>'
    });
  }

  try {
    const resolved = await resolveVerifiedUser(token);
    if (resolved.status !== 200) {
      return res.status(resolved.status).json({
        success: false,
        error: resolved.error
      });
    }

    req.user = resolved.user;
    req.supabase = resolved.supabase;
    return next();
  } catch (err) {
    return res.status(500).json({
      success: false,
      error: 'Authentication verification failure: ' + (err.message || 'Internal error')
    });
  }
};

/**
 * Strict Authentication Middleware.
 * Requires a valid Supabase JWT and attaches verified user data and user-scoped client.
 */
export const requireAuth = async (req, res, next) => {
  if (!isSupabaseConfigured()) {
    return res.status(503).json({
      success: false,
      error: 'Database authentication service is currently not configured.'
    });
  }

  const token = extractBearerToken(req);
  if (!token) {
    return res.status(401).json({
      success: false,
      error: 'Authorization header missing or invalid. Format: Bearer <token>'
    });
  }

  try {
    const resolved = await resolveVerifiedUser(token);
    if (resolved.status !== 200) {
      return res.status(resolved.status).json({
        success: false,
        error: resolved.error
      });
    }

    req.user = resolved.user;
    req.supabase = resolved.supabase;
    return next();
  } catch (err) {
    return res.status(500).json({
      success: false,
      error: 'Authentication verification failure: ' + (err.message || 'Internal error')
    });
  }
};

/**
 * Role-Based Access Control (RBAC) Guard.
 * Ensures the verified user has one of the allowed roles and meets status/approval requirements.
 *
 * @param {string[]} allowedRoles - List of allowed roles (e.g. ['admin', 'tpo', 'student', 'company'])
 * @param {object} [options={}] - Additional authorization options
 * @param {boolean} [options.requireCompanyApproval=true] - If true, company must have approval_status === 'approved'
 */
export const requireRole = (allowedRoles = [], options = { requireCompanyApproval: true }) => {
  return (req, res, next) => {
    if (!req.user) {
      return res.status(401).json({
        success: false,
        error: 'Authentication required'
      });
    }

    if (req.user.accountStatus !== 'active') {
      return res.status(403).json({
        success: false,
        error: 'Account is not active. Access denied.'
      });
    }

    if (!allowedRoles.includes(req.user.role)) {
      return res.status(403).json({
        success: false,
        error: `Forbidden: Access restricted to [${allowedRoles.join(', ')}] role(s)`
      });
    }

    // If company role is accessed, enforce company record presence and approval status
    if (req.user.role === 'company' && options?.requireCompanyApproval !== false) {
      if (!req.user.company) {
        return res.status(403).json({
          success: false,
          error: 'Forbidden: No company profile found for this account. Contact TPO admin.'
        });
      }
      if (req.user.company.approval_status !== 'approved') {
        return res.status(403).json({
          success: false,
          error: `Forbidden: Company account approval status is '${req.user.company.approval_status}'. Only approved companies may perform this action.`
        });
      }
    }

    return next();
  };
};
