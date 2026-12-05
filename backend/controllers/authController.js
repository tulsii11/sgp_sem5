import { getSupabaseAdmin, isSupabaseConfigured } from '../lib/supabaseAdmin.js';
import { createUserClient } from '../lib/supabaseClient.js';
import { logAuditEvent } from '../lib/auditLogger.js';

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const ALLOWED_REGISTER_ROLES = new Set(['student', 'company']);
const ALLOWED_LOGIN_ROLES = new Set(['student', 'company', 'admin']);

export const validateEmailFormat = (email) => {
  const trimmed = (email || '').trim().toLowerCase();
  if (!trimmed) {
    return { isValid: false, email: '', message: 'Please enter your email address.' };
  }
  if (!trimmed.includes('@')) {
    return { isValid: false, email: trimmed, message: "Please include an '@' in the email address." };
  }
  const parts = trimmed.split('@');
  if (!parts[1] || !parts[1].includes('.') || !EMAIL_REGEX.test(trimmed)) {
    return { isValid: false, email: trimmed, message: 'Please enter a valid email address (e.g. name@example.com).' };
  }
  return { isValid: true, email: trimmed, message: '' };
};

export const validatePasswordStrength = (password) => {
  if (!password || typeof password !== 'string') {
    return { isValid: false, message: 'Please enter your password.' };
  }
  const missing = [];
  if (password.length < 8) missing.push('at least 8 characters');
  if (!/[A-Z]/.test(password)) missing.push('at least one uppercase letter');
  if (!/[a-z]/.test(password)) missing.push('at least one lowercase letter');
  if (!/[0-9]/.test(password)) missing.push('at least one number');
  if (!/[!@#$%^&*()_+\-=[\]{}|;:,.<>?/~`'\\]/.test(password)) missing.push('at least one special character');

  if (missing.length > 0) {
    return { isValid: false, message: `Password must contain ${missing.join(', ')}.` };
  }
  return { isValid: true, message: '' };
};

const createAnonAuthClient = () => {
  // createUserClient with no token uses SUPABASE_ANON_KEY/PUBLISHABLE_KEY and persistSession: false
  return createUserClient('');
};

/**
 * Resolves a safe frontend redirect URL for email verification and password recovery links.
 */
const resolveFrontendRedirectUrl = (req, pathSuffix = '/verify-email') => {
  const configured = process.env.FRONTEND_URL;
  const origin = req?.headers?.origin;
  const baseUrl = configured || (origin && /^https?:\/\/localhost:\d+$/.test(origin) ? origin : 'http://localhost:5173');
  return `${baseUrl.replace(/\/+$/, '')}${pathSuffix}`;
};

const resolveEmailRedirectUrl = (req) => resolveFrontendRedirectUrl(req, '/verify-email');

/**
 * Creates centralized authentication handlers backed by supabaseAdmin and live schema:
 * - profiles (id, role, full_name, account_status, must_change_password)
 * - companies (id, profile_id, company_name, industry, approval_status)
 * - student_profiles (id, student_id, branch)
 * - audit_logs (actor_profile_id, action_type, entity_type, entity_id, metadata)
 */
export const createAuthController = ({
  getAdmin = getSupabaseAdmin,
  createAnonClient = createAnonAuthClient,
  isConfigured = isSupabaseConfigured,
  auditLog = logAuditEvent
} = {}) => {
  const inFlightRegistrations = new Set();

  /**
   * Dependency-aware compensating cleanup (child -> parent profile -> newly created Auth user).
   * Never deletes Auth user if DB cleanup failed or ownership is not conclusively verified.
   */
  const runCompensatingCleanup = async ({
    admin,
    userId,
    canDeleteAuthUser,
    createdChildTable,
    createdProfile
  }) => {
    if (!userId) return { ok: true };

    // Step 1: Child role record cleanup
    if (createdChildTable === 'companies') {
      const { error: compDelErr } = await admin.from('companies').delete().eq('profile_id', userId);
      if (compDelErr) {
        await auditLog({
          actorProfileId: null,
          actionType: 'AUTH_REGISTER_CLEANUP_FAILED',
          entityType: 'companies',
          entityId: userId,
          metadata: { stage: 'delete_company', error: compDelErr.message }
        });
        return { ok: false, stage: 'companies', error: compDelErr.message };
      }
    } else if (createdChildTable === 'student_profiles') {
      const { error: spDelErr } = await admin.from('student_profiles').delete().eq('student_id', userId);
      if (spDelErr) {
        await auditLog({
          actorProfileId: null,
          actionType: 'AUTH_REGISTER_CLEANUP_FAILED',
          entityType: 'student_profiles',
          entityId: userId,
          metadata: { stage: 'delete_student_profile', error: spDelErr.message }
        });
        return { ok: false, stage: 'student_profiles', error: spDelErr.message };
      }
    }

    // Step 2: Parent profiles cleanup (only if child cleanup succeeded or wasn't created)
    if (createdProfile) {
      const { error: profDelErr } = await admin.from('profiles').delete().eq('id', userId);
      if (profDelErr) {
        await auditLog({
          actorProfileId: null,
          actionType: 'AUTH_REGISTER_CLEANUP_FAILED',
          entityType: 'profiles',
          entityId: userId,
          metadata: { stage: 'delete_profile', error: profDelErr.message }
        });
        return { ok: false, stage: 'profiles', error: profDelErr.message };
      }
    }

    // Step 3: Auth user deletion strictly gated on conclusive ownership + clean DB cleanup
    if (canDeleteAuthUser) {
      try {
        const { error: authDelErr } = await admin.auth.admin.deleteUser(userId);
        if (authDelErr) {
          await auditLog({
            actorProfileId: null,
            actionType: 'AUTH_REGISTER_CLEANUP_FAILED',
            entityType: 'auth_users',
            entityId: userId,
            metadata: { stage: 'delete_auth_user', error: authDelErr.message }
          });
          return { ok: false, stage: 'auth_user', error: authDelErr.message };
        }
      } catch (err) {
        await auditLog({
          actorProfileId: null,
          actionType: 'AUTH_REGISTER_CLEANUP_FAILED',
          entityType: 'auth_users',
          entityId: userId,
          metadata: { stage: 'delete_auth_user', error: err.message }
        });
        return { ok: false, stage: 'auth_user', error: err.message };
      }
    }

    return { ok: true };
  };

  /**
   * POST /api/auth/register
   * Validates student/company registration, triggers Supabase Auth signup (for email verification),
   * and atomically provisions public.profiles + student_profiles OR companies via supabaseAdmin.
   */
  const register = async (req, res) => {
    if (!isConfigured()) {
      return res.status(503).json({
        success: false,
        code: 'AUTH_SERVICE_UNCONFIGURED',
        error: 'Database authentication service is currently not configured.'
      });
    }

    const { role, name, email, department, password } = req.body || {};

    // 1. Strict server role allowlist (never allow 'admin' or 'tpo' self-registration)
    const normalizedRole = typeof role === 'string' ? role.trim().toLowerCase() : '';
    if (!ALLOWED_REGISTER_ROLES.has(normalizedRole)) {
      await auditLog({
        actorProfileId: null,
        actionType: 'AUTH_PRIVILEGED_SIGNUP_BLOCKED',
        entityType: 'profiles',
        metadata: { attemptedRole: normalizedRole || 'missing' }
      });
      return res.status(403).json({
        success: false,
        code: 'ROLE_REGISTRATION_FORBIDDEN',
        error: 'Invalid account type selected. Only Student and Company registrations are permitted.'
      });
    }

    const trimmedName = (name || '').toString().trim();
    if (!trimmedName || trimmedName.length > 200) {
      return res.status(400).json({
        success: false,
        code: 'INVALID_NAME',
        error: normalizedRole === 'company' ? 'Please enter your company/recruiter name.' : 'Please enter your full name.'
      });
    }

    const emailCheck = validateEmailFormat(email);
    if (!emailCheck.isValid) {
      return res.status(400).json({
        success: false,
        code: 'INVALID_EMAIL',
        error: emailCheck.message
      });
    }

    const trimmedDept = (department || '').toString().trim();
    if (!trimmedDept || trimmedDept.length > 200) {
      return res.status(400).json({
        success: false,
        code: 'INVALID_DEPARTMENT',
        error: normalizedRole === 'company' ? 'Please enter your industry/sector.' : 'Please enter your department/branch.'
      });
    }

    const passCheck = validatePasswordStrength(password);
    if (!passCheck.isValid) {
      return res.status(400).json({
        success: false,
        code: 'WEAK_PASSWORD',
        error: passCheck.message
      });
    }

    const normalizedEmail = emailCheck.email;
    if (inFlightRegistrations.has(normalizedEmail)) {
      return res.status(409).json({
        success: false,
        code: 'REGISTRATION_IN_PROGRESS',
        error: 'Registration is already in progress for this email. Please wait a moment.'
      });
    }

    inFlightRegistrations.add(normalizedEmail);

    let admin;
    let anonClient;
    try {
      admin = getAdmin();
      anonClient = createAnonClient();
    } catch (cfgErr) {
      inFlightRegistrations.delete(normalizedEmail);
      return res.status(503).json({
        success: false,
        code: 'AUTH_SERVICE_UNCONFIGURED',
        error: cfgErr.message
      });
    }

    let createdAuthUserId = null;
    let canDeleteAuthUser = false;
    let createdProfile = false;
    let createdChildTable = null;

    try {
      const emailRedirectTo = resolveEmailRedirectUrl(req);

      // Call Supabase Auth signUp via anon client so built-in verification email dispatches when enabled
      const { data: signUpData, error: authError } = await anonClient.auth.signUp({
        email: normalizedEmail,
        password,
        options: {
          data: {
            role: normalizedRole,
            full_name: trimmedName,
            department: trimmedDept
          },
          emailRedirectTo
        }
      });

      if (authError) {
        const msg = (authError.message || '').toLowerCase();
        if (authError.status === 429 || authError.code === 'over_email_send_rate_limit' || msg.includes('rate limit')) {
          return res.status(429).json({
            success: false,
            code: 'EMAIL_RATE_LIMIT',
            error: 'Email rate limit exceeded. Please wait a few minutes before trying again.'
          });
        }
        if (
          authError.code === 'user_already_exists' ||
          msg.includes('already registered') ||
          msg.includes('already exists')
        ) {
          return res.status(409).json({
            success: false,
            code: 'DUPLICATE_EMAIL',
            error: 'An account with this email is already registered. Please sign in or check your inbox for verification.'
          });
        }
        if (authError.code === 'email_address_invalid' || (msg.includes('email address') && msg.includes('invalid'))) {
          return res.status(400).json({
            success: false,
            code: 'INVALID_EMAIL',
            error: 'Please enter a valid email address.'
          });
        }
        return res.status(400).json({
          success: false,
          code: 'AUTH_SIGNUP_FAILED',
          error: authError.message || 'Unable to create your account right now. Please try again.'
        });
      }

      const signedUpUser = signUpData?.user;
      if (!signedUpUser?.id) {
        return res.status(500).json({
          success: false,
          code: 'AUTH_SIGNUP_INVALID_RESPONSE',
          error: 'Unable to create your account right now. Please try again.'
        });
      }

      // Verify against Admin Auth API so GoTrue's obfuscated faux-UUID duplicates (which 404 in admin.getUserById)
      // are immediately detected without trusting heuristics like identities[] or client metadata.
      const { data: adminLookup, error: lookupErr } = await admin.auth.admin.getUserById(signedUpUser.id);
      const realAuthUser = adminLookup?.user || null;

      if (lookupErr || !realAuthUser) {
        return res.status(409).json({
          success: false,
          code: 'DUPLICATE_EMAIL',
          error: 'An account with this email is already registered. Please sign in or check your inbox for verification.'
        });
      }

      // Check existing DB state in profiles, companies, and student_profiles to protect any pre-existing account
      const [existingProfileRes, existingCompanyRes, existingStudentRes] = await Promise.all([
        admin.from('profiles').select('id, role, full_name, account_status, created_at, updated_at').eq('id', realAuthUser.id).maybeSingle(),
        admin.from('companies').select('id').eq('profile_id', realAuthUser.id).maybeSingle(),
        admin.from('student_profiles').select('id').eq('student_id', realAuthUser.id).maybeSingle()
      ]);

      if (existingProfileRes.error || existingCompanyRes.error || existingStudentRes.error) {
        const dbErr = existingProfileRes.error || existingCompanyRes.error || existingStudentRes.error;
        return res.status(500).json({
          success: false,
          code: 'PROFILE_LOOKUP_FAILED',
          error: `Database error verifying account registration: ${dbErr.message}`
        });
      }

      const existingProfile = existingProfileRes.data;
      const hasExistingChild = Boolean(existingCompanyRes.data || existingStudentRes.data);

      const authCreatedMs = realAuthUser.created_at ? new Date(realAuthUser.created_at).getTime() : NaN;
      const emailConfirmedMs = realAuthUser.email_confirmed_at ? new Date(realAuthUser.email_confirmed_at).getTime() : NaN;
      const lastSignInMs = realAuthUser.last_sign_in_at ? new Date(realAuthUser.last_sign_in_at).getTime() : NaN;

      // When Supabase email confirmation is disabled (mailer_autoconfirm = true), a brand-new signUp()
      // returns a real session and confirms/signs in the user within milliseconds of auth.users.created_at.
      // Existing duplicate users NEVER receive a session from anonClient.auth.signUp().
      const isFreshAutoConfirmedSignup = Boolean(
        realAuthUser.email_confirmed_at &&
        signUpData?.session?.access_token &&
        !hasExistingChild &&
        Number.isFinite(authCreatedMs) &&
        Number.isFinite(emailConfirmedMs) &&
        Math.abs(emailConfirmedMs - authCreatedMs) <= 10000 &&
        (!realAuthUser.last_sign_in_at || (Number.isFinite(lastSignInMs) && Math.abs(lastSignInMs - authCreatedMs) <= 10000))
      );

      const isPreConfirmedDuplicate = Boolean(realAuthUser.email_confirmed_at && !isFreshAutoConfirmedSignup);

      // Detect whether `existingProfile` is a fresh stub auto-created by an auth.users insert trigger
      // during THIS exact signUp transaction (live DB trigger defaults role='student').
      const isFreshTriggerProfileStub = (() => {
        if (!existingProfile || hasExistingChild || isPreConfirmedDuplicate) {
          return false;
        }
        if (!isFreshAutoConfirmedSignup && realAuthUser.last_sign_in_at) {
          return false;
        }
        if (existingProfile.role === 'admin' || existingProfile.role === 'tpo') {
          return false;
        }
        if (!existingProfile.created_at || !realAuthUser.created_at) {
          return existingProfile.role === normalizedRole;
        }
        const profileCreatedMs = new Date(existingProfile.created_at).getTime();
        const profileUpdatedMs = existingProfile.updated_at ? new Date(existingProfile.updated_at).getTime() : profileCreatedMs;
        const confirmationSentMs = realAuthUser.confirmation_sent_at
          ? new Date(realAuthUser.confirmation_sent_at).getTime()
          : authCreatedMs;

        if (!Number.isFinite(profileCreatedMs) || !Number.isFinite(authCreatedMs)) {
          return false;
        }

        const profileCreatedWithAuth = Math.abs(profileCreatedMs - authCreatedMs) <= 10000;
        const profileUntouched = Math.abs(profileUpdatedMs - profileCreatedMs) <= 2000;
        const initialSignupDispatch = isFreshAutoConfirmedSignup || Math.abs(confirmationSentMs - authCreatedMs) <= 10000;
        return profileCreatedWithAuth && profileUntouched && initialSignupDispatch;
      })();

      // If pre-confirmed duplicate, child record already exists, or existing profile is not a fresh trigger stub, abort safely
      if (isPreConfirmedDuplicate || hasExistingChild || (existingProfile && !isFreshTriggerProfileStub)) {
        return res.status(409).json({
          success: false,
          code: 'DUPLICATE_EMAIL',
          error: 'An account with this email is already registered. Please sign in or contact support.'
        });
      }

      // Determine whether this request holds clear unconfirmed/fresh creation state
      createdAuthUserId = realAuthUser.id;
      canDeleteAuthUser = !existingProfile && !hasExistingChild && Boolean(signUpData?.session?.access_token) && isFreshAutoConfirmedSignup;

      // 2. Provision public.profiles via supabaseAdmin
      let provisionedProfile = existingProfile;
      if (!existingProfile) {
        const { data: insertedProfile, error: profErr } = await admin
          .from('profiles')
          .insert({
            id: realAuthUser.id,
            role: normalizedRole,
            full_name: trimmedName,
            account_status: 'active',
            must_change_password: false
          })
          .select('id, role, full_name, account_status, must_change_password')
          .single();

        if (profErr) {
          if (profErr.code === '23505') {
            return res.status(409).json({
              success: false,
              code: 'DUPLICATE_EMAIL',
              error: 'An account with this email is already registered. Please sign in or check your inbox for verification.'
            });
          }
          await runCompensatingCleanup({ admin, userId: createdAuthUserId, canDeleteAuthUser, createdProfile: false, createdChildTable: null });
          return res.status(500).json({
            success: false,
            code: 'PROFILE_PROVISIONING_FAILED',
            error: 'Account creation could not be completed. Please try again.'
          });
        }

        createdProfile = true;
        provisionedProfile = insertedProfile;
      } else {
        // Sync role, full_name, and defaults cleanly if an auth.users trigger created a profiles stub moments before
        const { data: updatedProf, error: updErr } = await admin
          .from('profiles')
          .update({
            role: normalizedRole,
            full_name: trimmedName,
            account_status: 'active',
            must_change_password: false,
            updated_at: new Date().toISOString()
          })
          .eq('id', realAuthUser.id)
          .select('id, role, full_name, account_status, must_change_password')
          .single();

        if (updErr || updatedProf?.role !== normalizedRole) {
          return res.status(500).json({
            success: false,
            code: 'PROFILE_PROVISIONING_FAILED',
            error: 'Failed to initialize account role record. Please try again.'
          });
        }
        provisionedProfile = updatedProf;
      }

      // 3. Provision strictly the matching role table (NO student_profiles for company accounts)
      let companyRecord = null;
      if (normalizedRole === 'company') {
        const { data: insertedCompany, error: compErr } = await admin
          .from('companies')
          .insert({
            profile_id: provisionedProfile.id,
            company_name: trimmedName,
            industry: trimmedDept,
            approval_status: 'pending'
          })
          .select('id, profile_id, company_name, industry, approval_status')
          .single();

        if (compErr) {
          if (compErr.code === '23505') {
            return res.status(409).json({
              success: false,
              code: 'DUPLICATE_COMPANY',
              error: 'A company profile is already registered for this email.'
            });
          }
          const cleanup = await runCompensatingCleanup({
            admin,
            userId: createdAuthUserId,
            canDeleteAuthUser,
            createdProfile,
            createdChildTable: null
          });
          return res.status(500).json({
            success: false,
            code: cleanup.ok ? 'COMPANY_PROVISIONING_FAILED' : 'REGISTRATION_CLEANUP_INCOMPLETE',
            error: 'Failed to complete company registration details. Please try again.'
          });
        }

        createdChildTable = 'companies';
        companyRecord = insertedCompany;
      } else {
        const { error: spErr } = await admin
          .from('student_profiles')
          .insert({
            student_id: provisionedProfile.id,
            branch: trimmedDept
          });

        if (spErr) {
          if (spErr.code === '23505') {
            return res.status(409).json({
              success: false,
              code: 'DUPLICATE_STUDENT',
              error: 'A student profile is already registered for this email.'
            });
          }
          const cleanup = await runCompensatingCleanup({
            admin,
            userId: createdAuthUserId,
            canDeleteAuthUser,
            createdProfile,
            createdChildTable: null
          });
          return res.status(500).json({
            success: false,
            code: cleanup.ok ? 'STUDENT_PROVISIONING_FAILED' : 'REGISTRATION_CLEANUP_INCOMPLETE',
            error: 'Failed to complete student profile setup. Please try again.'
          });
        }

        createdChildTable = 'student_profiles';
      }

      // 4. Record audit event
      await auditLog({
        actorProfileId: provisionedProfile.id,
        actionType: normalizedRole === 'company' ? 'COMPANY_REGISTERED_PENDING' : 'STUDENT_REGISTERED',
        entityType: normalizedRole === 'company' ? 'companies' : 'student_profiles',
        entityId: companyRecord?.id || provisionedProfile.id,
        newValues: {
          role: provisionedProfile.role,
          ...(companyRecord ? { company_name: companyRecord.company_name, approval_status: companyRecord.approval_status } : { branch: trimmedDept })
        }
      });

      const emailConfirmationRequired = !signUpData?.session;

      // Never return session tokens to unapproved pending companies
      if (normalizedRole === 'company') {
        return res.status(201).json({
          success: true,
          emailConfirmationRequired,
          companyPendingApproval: true,
          profile: {
            ...provisionedProfile,
            company: companyRecord
          },
          message: emailConfirmationRequired
            ? 'Company registered! Please verify your email and wait for TPO approval before signing in.'
            : 'Company account registered! Your account is pending approval by the College Placement Cell before you can sign in.'
        });
      }

      return res.status(201).json({
        success: true,
        emailConfirmationRequired,
        companyPendingApproval: false,
        user: realAuthUser,
        profile: provisionedProfile,
        ...(signUpData?.session ? { session: signUpData.session } : {}),
        message: emailConfirmationRequired
          ? 'Account created successfully. Please verify your email before signing in.'
          : 'Account created successfully.'
      });
    } catch (err) {
      if (createdAuthUserId && (createdProfile || createdChildTable)) {
        await runCompensatingCleanup({
          admin,
          userId: createdAuthUserId,
          canDeleteAuthUser,
          createdProfile,
          createdChildTable
        });
      }
      return res.status(500).json({
        success: false,
        code: 'REGISTRATION_ERROR',
        error: err?.message || 'Unable to create your account right now. Please try again.'
      });
    } finally {
      inFlightRegistrations.delete(normalizedEmail);
    }
  };

  /**
   * POST /api/auth/verify-login
   * Runs behind `authenticateJwt` ONLY so denial codes and audit events are produced cleanly.
   * Requires mandatory `selectedRole` ('student' | 'company' | 'admin').
   */
  const verifyLogin = async (req, res) => {
    if (!req.authUser?.id) {
      return res.status(401).json({
        success: false,
        code: 'AUTHENTICATION_REQUIRED',
        error: 'Valid authentication token is required.'
      });
    }

    const rawSelectedRole = req.body?.selectedRole;
    const selectedRole = typeof rawSelectedRole === 'string' ? rawSelectedRole.trim().toLowerCase() : '';

    if (!ALLOWED_LOGIN_ROLES.has(selectedRole)) {
      await auditLog({
        actorProfileId: null,
        actionType: 'AUTH_LOGIN_DENIED',
        entityType: 'profiles',
        entityId: req.authUser.id,
        metadata: { reason: 'INVALID_OR_MISSING_SELECTED_ROLE', selectedRole: selectedRole || 'missing' }
      });
      return res.status(400).json({
        success: false,
        code: 'INVALID_OR_MISSING_SELECTED_ROLE',
        error: 'A valid portal role selection (student, company, or admin) is required.'
      });
    }

    const admin = getAdmin();

    try {
      const { data: profile, error: profileError } = await admin
        .from('profiles')
        .select('id, role, full_name, account_status, must_change_password')
        .eq('id', req.authUser.id)
        .maybeSingle();

      if (profileError) {
        return res.status(500).json({
          success: false,
          code: 'PROFILE_LOOKUP_FAILED',
          error: `Failed to verify user profile: ${profileError.message}`
        });
      }

      if (!profile || !profile.role) {
        await auditLog({
          actorProfileId: null,
          actionType: 'AUTH_LOGIN_DENIED',
          entityType: 'profiles',
          entityId: req.authUser.id,
          metadata: { reason: 'PROFILE_MISSING', selectedRole }
        });
        return res.status(403).json({
          success: false,
          code: 'PROFILE_MISSING',
          error: 'No user profile found for this account. Please contact the administrator.'
        });
      }

      if (profile.account_status !== 'active') {
        await auditLog({
          actorProfileId: profile.id,
          actionType: 'AUTH_LOGIN_DENIED',
          entityType: 'profiles',
          entityId: profile.id,
          metadata: { reason: 'ACCOUNT_INACTIVE', accountStatus: profile.account_status, selectedRole }
        });
        return res.status(403).json({
          success: false,
          code: 'ACCOUNT_INACTIVE',
          error: `Your account is currently ${profile.account_status || 'inactive'}. Please contact the placement cell.`
        });
      }

      const actualRole = profile.role;
      const isAdminMatch = selectedRole === 'admin' && (actualRole === 'admin' || actualRole === 'tpo');

      if (!isAdminMatch && actualRole !== selectedRole) {
        await auditLog({
          actorProfileId: profile.id,
          actionType: 'AUTH_LOGIN_DENIED',
          entityType: 'profiles',
          entityId: profile.id,
          metadata: { reason: 'ROLE_MISMATCH', actualRole, selectedRole }
        });

        let msg = `Access denied. This account is registered as '${actualRole.toUpperCase()}', not a Student.`;
        if (selectedRole === 'company') {
          msg = `Access denied. This account is registered as '${actualRole.toUpperCase()}', not a Company account.`;
        } else if (selectedRole === 'admin') {
          msg = `Access denied. This account is registered as '${actualRole.toUpperCase()}', not an Administrator.`;
        }

        return res.status(403).json({
          success: false,
          code: 'ROLE_MISMATCH',
          error: msg
        });
      }

      let companyRecord = null;
      if (actualRole === 'company') {
        const { data: comp, error: compErr } = await admin
          .from('companies')
          .select('id, profile_id, company_name, industry, approval_status')
          .eq('profile_id', profile.id)
          .maybeSingle();

        if (compErr) {
          return res.status(500).json({
            success: false,
            code: 'COMPANY_LOOKUP_FAILED',
            error: `Failed to verify company records: ${compErr.message}`
          });
        }

        if (!comp) {
          await auditLog({
            actorProfileId: profile.id,
            actionType: 'AUTH_LOGIN_DENIED',
            entityType: 'companies',
            entityId: profile.id,
            metadata: { reason: 'COMPANY_PROFILE_MISSING' }
          });
          return res.status(403).json({
            success: false,
            code: 'COMPANY_PROFILE_MISSING',
            error: 'Company registration details not found. Please contact TPO admin.'
          });
        }

        if (comp.approval_status === 'pending') {
          await auditLog({
            actorProfileId: profile.id,
            actionType: 'AUTH_LOGIN_DENIED',
            entityType: 'companies',
            entityId: comp.id,
            metadata: { reason: 'COMPANY_PENDING_APPROVAL' }
          });
          return res.status(403).json({
            success: false,
            code: 'COMPANY_PENDING_APPROVAL',
            error: 'Your company account is pending approval by the College Placement Cell.'
          });
        }

        if (comp.approval_status !== 'approved') {
          await auditLog({
            actorProfileId: profile.id,
            actionType: 'AUTH_LOGIN_DENIED',
            entityType: 'companies',
            entityId: comp.id,
            metadata: { reason: 'COMPANY_REJECTED', approvalStatus: comp.approval_status }
          });
          return res.status(403).json({
            success: false,
            code: 'COMPANY_REJECTED',
            error: `Your company account status is '${comp.approval_status}'. Access restricted.`
          });
        }

        companyRecord = comp;
      }

      await auditLog({
        actorProfileId: profile.id,
        actionType: 'AUTH_LOGIN_VERIFIED',
        entityType: 'profiles',
        entityId: profile.id,
        metadata: { role: actualRole, mustChangePassword: Boolean(profile.must_change_password) }
      });

      return res.json({
        success: true,
        user: {
          id: req.authUser.id,
          email: req.authUser.email
        },
        profile: {
          ...profile,
          ...(companyRecord ? { company: companyRecord } : {})
        },
        mustChangePassword: Boolean(profile.must_change_password)
      });
    } catch (err) {
      return res.status(500).json({
        success: false,
        code: 'LOGIN_VERIFICATION_ERROR',
        error: `Login verification failure: ${err.message || 'Internal error'}`
      });
    }
  };

  /**
   * GET /api/auth/me
   * Used during session restore & AuthContext refreshes.
   * Runs behind `authenticateJwt` ONLY to enforce DB profile, active status, and company approval consistently.
   */
  const getMe = async (req, res) => {
    if (!req.authUser?.id) {
      return res.status(401).json({
        success: false,
        code: 'AUTHENTICATION_REQUIRED',
        error: 'Valid authentication session is required.'
      });
    }

    const admin = getAdmin();

    try {
      const { data: profile, error: profileError } = await admin
        .from('profiles')
        .select('id, role, full_name, account_status, must_change_password')
        .eq('id', req.authUser.id)
        .maybeSingle();

      if (profileError) {
        return res.status(500).json({
          success: false,
          code: 'PROFILE_LOOKUP_FAILED',
          error: profileError.message || 'Failed to verify user profile.'
        });
      }

      if (!profile || !profile.role) {
        return res.status(403).json({
          success: false,
          code: 'PROFILE_MISSING',
          error: 'User profile not found in database.'
        });
      }

      if (profile.account_status !== 'active') {
        return res.status(403).json({
          success: false,
          code: 'ACCOUNT_INACTIVE',
          error: `Account is ${profile.account_status || 'inactive'}. Access denied.`
        });
      }

      let companyRecord = null;
      if (profile.role === 'company') {
        const { data: comp, error: compErr } = await admin
          .from('companies')
          .select('id, profile_id, company_name, industry, approval_status')
          .eq('profile_id', profile.id)
          .maybeSingle();

        if (compErr) {
          return res.status(500).json({
            success: false,
            code: 'COMPANY_LOOKUP_FAILED',
            error: compErr.message || 'Failed to verify company profile.'
          });
        }

        if (!comp) {
          return res.status(403).json({
            success: false,
            code: 'COMPANY_PROFILE_MISSING',
            error: 'Company profile not found. Please contact the TPO administrator.'
          });
        }

        if (comp.approval_status === 'pending') {
          return res.status(403).json({
            success: false,
            code: 'COMPANY_PENDING_APPROVAL',
            error: 'Your company account is pending approval by the College Placement Cell.'
          });
        }

        if (comp.approval_status !== 'approved') {
          return res.status(403).json({
            success: false,
            code: 'COMPANY_REJECTED',
            error: `Company account status is '${comp.approval_status}'. Access restricted.`
          });
        }

        companyRecord = comp;
      }

      return res.json({
        success: true,
        user: {
          id: req.authUser.id,
          email: req.authUser.email
        },
        profile: {
          ...profile,
          ...(companyRecord ? { company: companyRecord } : {})
        },
        mustChangePassword: Boolean(profile.must_change_password)
      });
    } catch (err) {
      return res.status(500).json({
        success: false,
        code: 'AUTH_ME_ERROR',
        error: err.message || 'Could not fetch user profile.'
      });
    }
  };

  /**
   * POST /api/auth/resend-verification
   * Resends signup confirmation link via anonClient.auth.resend cleanly without enumerating existence.
   */
  const resendVerification = async (req, res) => {
    if (!isConfigured()) {
      return res.status(503).json({
        success: false,
        code: 'AUTH_SERVICE_UNCONFIGURED',
        error: 'Database authentication service is currently not configured.'
      });
    }

    const emailCheck = validateEmailFormat(req.body?.email);
    if (!emailCheck.isValid) {
      return res.status(400).json({
        success: false,
        code: 'INVALID_EMAIL',
        error: emailCheck.message
      });
    }

    try {
      const anonClient = createAnonClient();
      const emailRedirectTo = resolveEmailRedirectUrl(req);
      const { error } = await anonClient.auth.resend({
        type: 'signup',
        email: emailCheck.email,
        options: { emailRedirectTo }
      });

      if (error) {
        const msg = (error.message || '').toLowerCase();
        if (error.status === 429 || msg.includes('rate limit')) {
          return res.status(429).json({
            success: false,
            code: 'EMAIL_RATE_LIMIT',
            error: 'Verification email rate limit reached. Please wait a few minutes before retrying.'
          });
        }
        return res.status(400).json({
          success: false,
          code: 'RESEND_VERIFICATION_FAILED',
          error: error.message || 'Unable to resend verification email right now.'
        });
      }

      return res.json({
        success: true,
        message: 'If this email is registered and unverified, a confirmation link has been dispatched.'
      });
    } catch (err) {
      return res.status(500).json({
        success: false,
        code: 'RESEND_VERIFICATION_ERROR',
        error: err.message || 'Unable to resend verification email right now.'
      });
    }
  };

  /**
   * POST /api/auth/forgot-password
   * Sends a password recovery link without enumerating whether the email exists.
   */
  const forgotPassword = async (req, res) => {
    if (!isConfigured()) {
      return res.status(503).json({
        success: false,
        code: 'AUTH_SERVICE_UNCONFIGURED',
        error: 'Database authentication service is currently not configured.'
      });
    }

    const emailCheck = validateEmailFormat(req.body?.email);
    if (!emailCheck.isValid) {
      return res.status(400).json({
        success: false,
        code: 'INVALID_EMAIL',
        error: emailCheck.message
      });
    }

    try {
      const anonClient = createAnonClient();
      const redirectTo = resolveFrontendRedirectUrl(req, '/reset-password');
      const { error } = await anonClient.auth.resetPasswordForEmail(emailCheck.email, {
        redirectTo
      });

      if (error) {
        const msg = (error.message || '').toLowerCase();
        if (error.status === 429 || error.code === 'over_email_send_rate_limit' || msg.includes('rate limit')) {
          return res.status(429).json({
            success: false,
            code: 'EMAIL_RATE_LIMIT',
            error: 'Password reset email rate limit exceeded. Please wait a few minutes before trying again.'
          });
        }
        // Preserve non-enumeration for unknown emails or non-rate-limit upstream errors
        console.warn('Password reset dispatch warning:', error.message);
      }

      return res.json({
        success: true,
        message: 'If an account with that email exists, a password reset link has been sent to your inbox.'
      });
    } catch (err) {
      return res.status(500).json({
        success: false,
        code: 'FORGOT_PASSWORD_ERROR',
        error: err?.message || 'Unable to process password reset request right now.'
      });
    }
  };

  /**
   * POST /api/auth/reset-password
   * Completes a password recovery flow for a user holding a verified recovery JWT (`req.authUser`).
   */
  const resetPassword = async (req, res) => {
    if (!isConfigured()) {
      return res.status(503).json({
        success: false,
        code: 'AUTH_SERVICE_UNCONFIGURED',
        error: 'Database authentication service is currently not configured.'
      });
    }

    if (!req.authUser?.id) {
      return res.status(401).json({
        success: false,
        code: 'AUTHENTICATION_REQUIRED',
        error: 'Valid password recovery session is required.'
      });
    }

    const { newPassword } = req.body || {};
    const passCheck = validatePasswordStrength(newPassword);
    if (!passCheck.isValid) {
      return res.status(400).json({
        success: false,
        code: 'WEAK_PASSWORD',
        error: passCheck.message
      });
    }

    const admin = getAdmin();

    try {
      const { data: profile, error: profErr } = await admin
        .from('profiles')
        .select('id, role, account_status')
        .eq('id', req.authUser.id)
        .maybeSingle();

      if (profErr) {
        return res.status(500).json({
          success: false,
          code: 'PROFILE_LOOKUP_FAILED',
          error: `Failed to verify user profile: ${profErr.message}`
        });
      }

      if (!profile || !profile.role) {
        return res.status(403).json({
          success: false,
          code: 'PROFILE_MISSING',
          error: 'No user profile found for this account.'
        });
      }

      if (profile.account_status !== 'active') {
        return res.status(403).json({
          success: false,
          code: 'ACCOUNT_INACTIVE',
          error: `Account is currently ${profile.account_status || 'inactive'}. Password reset restricted.`
        });
      }

      const { error: updateAuthErr } = await admin.auth.admin.updateUserById(req.authUser.id, {
        password: newPassword
      });

      if (updateAuthErr) {
        return res.status(400).json({
          success: false,
          code: 'PASSWORD_RESET_FAILED',
          error: updateAuthErr.message || 'Failed to update password.'
        });
      }

      const { error: clearFlagErr } = await admin
        .from('profiles')
        .update({
          must_change_password: false,
          updated_at: new Date().toISOString()
        })
        .eq('id', profile.id);

      if (clearFlagErr) {
        return res.status(500).json({
          success: false,
          code: 'PROFILE_UPDATE_FAILED',
          error: 'Password updated, but failed to clear password-change requirement flag.'
        });
      }

      await auditLog({
        actorProfileId: profile.id,
        actionType: 'AUTH_PASSWORD_RESET_COMPLETED',
        entityType: 'profiles',
        entityId: profile.id
      });

      return res.json({
        success: true,
        message: 'Your password has been reset successfully. Please sign in with your new password.'
      });
    } catch (err) {
      return res.status(500).json({
        success: false,
        code: 'RESET_PASSWORD_ERROR',
        error: err?.message || 'Unable to reset password right now.'
      });
    }
  };

  /**
   * POST /api/auth/change-password
   * Verifies current password using non-persistent Supabase client, confirms matching user ID,
   * updates password via Admin Auth API, and clears must_change_password. Never logs passwords.
   */
  const changePassword = async (req, res) => {
    if (!isConfigured()) {
      return res.status(503).json({
        success: false,
        code: 'AUTH_SERVICE_UNCONFIGURED',
        error: 'Database authentication service is currently not configured.'
      });
    }

    const userId = req.user?.id || req.authUser?.id;
    const userEmail = req.user?.email || req.authUser?.email;
    if (!userId || !userEmail) {
      return res.status(401).json({
        success: false,
        code: 'AUTHENTICATION_REQUIRED',
        error: 'Valid authenticated session is required.'
      });
    }

    const { currentPassword, newPassword } = req.body || {};
    if (!currentPassword || typeof currentPassword !== 'string') {
      return res.status(400).json({
        success: false,
        code: 'CURRENT_PASSWORD_REQUIRED',
        error: 'Please enter your current password.'
      });
    }

    const passCheck = validatePasswordStrength(newPassword);
    if (!passCheck.isValid) {
      return res.status(400).json({
        success: false,
        code: 'WEAK_PASSWORD',
        error: passCheck.message
      });
    }

    if (currentPassword === newPassword) {
      return res.status(400).json({
        success: false,
        code: 'PASSWORD_UNCHANGED',
        error: 'New password must be different from your current password.'
      });
    }

    try {
      const anonClient = createAnonClient();
      const { data: verifyData, error: verifyErr } = await anonClient.auth.signInWithPassword({
        email: userEmail,
        password: currentPassword
      });

      if (verifyErr || !verifyData?.user?.id) {
        await auditLog({
          actorProfileId: userId,
          actionType: 'AUTH_PASSWORD_CHANGE_DENIED',
          entityType: 'profiles',
          entityId: userId,
          metadata: { reason: 'INVALID_CURRENT_PASSWORD' }
        });
        return res.status(401).json({
          success: false,
          code: 'INVALID_CURRENT_PASSWORD',
          error: 'Current password is incorrect.'
        });
      }

      if (verifyData.user.id !== userId) {
        await auditLog({
          actorProfileId: userId,
          actionType: 'AUTH_PASSWORD_CHANGE_DENIED',
          entityType: 'profiles',
          entityId: userId,
          metadata: { reason: 'IDENTITY_MISMATCH' }
        });
        return res.status(403).json({
          success: false,
          code: 'IDENTITY_MISMATCH',
          error: 'Session identity verification failed.'
        });
      }

      const admin = getAdmin();
      const { error: updateAuthErr } = await admin.auth.admin.updateUserById(userId, {
        password: newPassword
      });

      if (updateAuthErr) {
        return res.status(400).json({
          success: false,
          code: 'PASSWORD_UPDATE_FAILED',
          error: updateAuthErr.message || 'Unable to update password.'
        });
      }

      const { error: clearFlagErr } = await admin
        .from('profiles')
        .update({
          must_change_password: false,
          updated_at: new Date().toISOString()
        })
        .eq('id', userId);

      if (clearFlagErr) {
        return res.status(500).json({
          success: false,
          code: 'PROFILE_UPDATE_FAILED',
          error: 'Password updated, but failed to update account security status.'
        });
      }

      await auditLog({
        actorProfileId: userId,
        actionType: 'AUTH_PASSWORD_CHANGED',
        entityType: 'profiles',
        entityId: userId,
        metadata: { hadPendingMustChange: Boolean(req.user?.mustChangePassword) }
      });

      return res.json({
        success: true,
        mustChangePassword: false,
        message: 'Password updated successfully.'
      });
    } catch (err) {
      return res.status(500).json({
        success: false,
        code: 'CHANGE_PASSWORD_ERROR',
        error: err?.message || 'Unable to change password right now.'
      });
    }
  };

  /**
   * POST /api/auth/logout
   * Best-effort audit logging behind `optionalJwt`. Never blocks client sign-out.
   */
  const logout = async (req, res) => {
    let audited = false;
    if (req.authUser?.id && isConfigured()) {
      try {
        const admin = getAdmin();
        const { data: prof } = await admin
          .from('profiles')
          .select('id')
          .eq('id', req.authUser.id)
          .maybeSingle();

        if (prof?.id) {
          const auditRes = await auditLog({
            actorProfileId: prof.id,
            actionType: 'AUTH_LOGOUT',
            entityType: 'profiles',
            entityId: prof.id
          });
          audited = Boolean(auditRes?.ok);
        }
      } catch {
        audited = false;
      }
    }

    return res.json({
      success: true,
      audited
    });
  };

  return {
    register,
    verifyLogin,
    getMe,
    resendVerification,
    forgotPassword,
    resetPassword,
    changePassword,
    logout
  };
};

const defaultAuthController = createAuthController();

export const register = defaultAuthController.register;
export const verifyLogin = defaultAuthController.verifyLogin;
export const getMe = defaultAuthController.getMe;
export const resendVerification = defaultAuthController.resendVerification;
export const forgotPassword = defaultAuthController.forgotPassword;
export const resetPassword = defaultAuthController.resetPassword;
export const changePassword = defaultAuthController.changePassword;
export const logout = defaultAuthController.logout;
