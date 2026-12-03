import { supabase, isSupabaseConfigured } from '../lib/supabaseClient.js';

/**
 * Authentication and Validation Service
 * Source of truth for Supabase Auth, credential verification, and role matching.
 */

// Email regex pattern for RFC-compliant basic email validation
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

/**
 * Validate email format client-side before submission
 * @param {string} email 
 * @returns {{ isValid: boolean, message: string }}
 */
export const validateEmail = (email) => {
  const trimmed = (email || '').trim();
  if (!trimmed) {
    return {
      isValid: false,
      message: 'Please enter your email address.'
    };
  }

  if (!trimmed.includes('@')) {
    return {
      isValid: false,
      message: "Please include an '@' in the email address."
    };
  }

  const parts = trimmed.split('@');
  if (!parts[1] || !parts[1].includes('.')) {
    return {
      isValid: false,
      message: 'Please enter a valid email address with a domain (e.g. name@example.com).'
    };
  }

  if (!EMAIL_REGEX.test(trimmed)) {
    return {
      isValid: false,
      message: 'Please enter a valid email address (e.g. name@example.com).'
    };
  }

  return { isValid: true, message: '' };
};

/**
 * Validate password strength rules client-side
 * Rules:
 * - Minimum 8 characters
 * - At least 1 uppercase letter
 * - At least 1 lowercase letter
 * - At least 1 number
 * - At least 1 special character (!@#$%^&*()_+-=[]{}|;:,.<>?/~`')
 * 
 * @param {string} password 
 * @returns {{ isValid: boolean, message: string }}
 */
export const validatePassword = (password) => {
  if (!password) {
    return {
      isValid: false,
      message: 'Please enter your password.'
    };
  }

  const missing = [];
  if (password.length < 8) {
    missing.push('at least 8 characters');
  }
  if (!/[A-Z]/.test(password)) {
    missing.push('at least one uppercase letter');
  }
  if (!/[a-z]/.test(password)) {
    missing.push('at least one lowercase letter');
  }
  if (!/[0-9]/.test(password)) {
    missing.push('at least one number');
  }
  if (!/[!@#$%^&*()_+\-=[\]{}|;:,.<>?/~`'\\]/.test(password)) {
    missing.push('at least one special character');
  }

  if (missing.length === 1) {
    // Single requirement missing
    if (password.length < 8) {
      return { isValid: false, message: 'Password must contain at least 8 characters.' };
    }
    if (!/[A-Z]/.test(password)) {
      return { isValid: false, message: 'Password must contain at least one uppercase letter.' };
    }
    if (!/[a-z]/.test(password)) {
      return { isValid: false, message: 'Password must contain at least one lowercase letter.' };
    }
    if (!/[0-9]/.test(password)) {
      return { isValid: false, message: 'Password must contain at least one number.' };
    }
    if (!/[!@#$%^&*()_+\-=[\]{}|;:,.<>?/~`'\\]/.test(password)) {
      return { isValid: false, message: 'Password must contain at least one special character.' };
    }
  }

  if (missing.length > 1) {
    // Multiple requirements missing: present them together
    return {
      isValid: false,
      message: `Password must contain ${missing.join(', ')}.`
    };
  }

  return { isValid: true, message: '' };
};

/**
 * Register a new user with Supabase Auth and initialize public.profiles & role profile.
 * 
 * @param {object} params
 * @param {string} params.name
 * @param {string} params.email
 * @param {string} params.department
 * @param {string} params.password
 * @param {string} params.role 'student' | 'company'
 * @returns {Promise<{ success: boolean, emailConfirmationRequired?: boolean, user?: object, profile?: object, error?: string, message?: string }>}
 */
export const registerWithCredentials = async ({ name, email, department, password, role }) => {
  // 1. Validate role
  if (role !== 'student' && role !== 'company') {
    return {
      success: false,
      error: 'Invalid account type selected. Only Student and Company registrations are permitted.'
    };
  }

  // 2. Validate required inputs
  const trimmedName = (name || '').trim();
  if (!trimmedName) {
    return {
      success: false,
      error: role === 'company' ? 'Please enter your company/recruiter name.' : 'Please enter your full name.'
    };
  }

  const emailVal = validateEmail(email);
  if (!emailVal.isValid) {
    return { success: false, error: emailVal.message };
  }

  const trimmedDept = (department || '').trim();
  if (!trimmedDept) {
    return {
      success: false,
      error: role === 'company' ? 'Please enter your industry/sector.' : 'Please enter your department/branch.'
    };
  }

  const passVal = validatePassword(password);
  if (!passVal.isValid) {
    return { success: false, error: passVal.message };
  }

  if (!isSupabaseConfigured || !supabase) {
    return {
      success: false,
      error: 'Database authentication service is not configured. Please verify frontend/.env settings.'
    };
  }

  try {
    // 3. Supabase Auth sign up
    const { data, error: authError } = await supabase.auth.signUp({
      email: email.trim(),
      password,
      options: {
        data: {
          role,
          full_name: trimmedName,
          department: trimmedDept
        }
      }
    });

    if (authError) {
      const errMsg = authError.message?.toLowerCase() || '';

      // Existing user / duplicate email
      if (
        authError.status === 400 && (
          errMsg.includes('already registered') ||
          errMsg.includes('already exists') ||
          authError.code === 'user_already_exists'
        )
      ) {
        return {
          success: false,
          error: 'This email is already registered. Please sign in instead.'
        };
      }

      // Email rate limit
      if (authError.status === 429 || authError.code === 'over_email_send_rate_limit' || errMsg.includes('rate limit')) {
        return {
          success: false,
          error: 'Email rate limit exceeded. Please wait a few minutes before trying again.'
        };
      }

      // Invalid email address
      if (authError.code === 'email_address_invalid' || (errMsg.includes('email address') && errMsg.includes('invalid'))) {
        return {
          success: false,
          error: 'Please enter a valid email address.'
        };
      }

      // Network / connection errors
      if (errMsg.includes('failed to fetch') || errMsg.includes('network') || authError.status === 0) {
        return {
          success: false,
          error: 'Unable to create your account right now. Please check your connection and try again.'
        };
      }

      return {
        success: false,
        error: authError.message || 'Unable to create your account right now. Please check your connection and try again.'
      };
    }

    const authUser = data?.user;
    if (!authUser) {
      return {
        success: false,
        error: 'Unable to create your account right now. Please try again.'
      };
    }

    // 4. Check if session was returned (Email Confirmation Disabled)
    if (data.session) {
      // Active session present: create or retrieve profile row using live schema (profiles.id = auth.users.id)
      let newProfile = null;
      const { data: insertedProfile, error: profileError } = await supabase
        .from('profiles')
        .insert({
          id: authUser.id,
          role: role,
          full_name: trimmedName
        })
        .select('id, role, full_name, account_status')
        .single();

      if (profileError?.code === '23505') {
        // Profile already created by database trigger on auth.users
        const { data: existingProfile, error: fetchErr } = await supabase
          .from('profiles')
          .select('id, role, full_name, account_status')
          .eq('id', authUser.id)
          .single();
        if (fetchErr || !existingProfile) {
          await supabase.auth.signOut();
          return {
            success: false,
            partialRegistration: true,
            error: 'Your authentication account was created, but we could not verify your profile setup. Please contact the administrator.'
          };
        }
        newProfile = existingProfile;
      } else if (profileError || !insertedProfile) {
        console.error('Error creating profile after signUp:', profileError);
        await supabase.auth.signOut();
        return {
          success: false,
          partialRegistration: true,
          error: 'Your authentication account was created, but we could not complete your profile setup. Please try again or contact the administrator.'
        };
      } else {
        newProfile = insertedProfile;
      }

      // Create role-specific profile using canonical schema foreign keys
      let roleError = null;
      if (role === 'student') {
        const { error: spErr } = await supabase
          .from('student_profiles')
          .insert({
            student_id: newProfile.id,
            branch: trimmedDept
          });
        if (spErr?.code !== '23505') {
          roleError = spErr;
        }
      } else if (role === 'company') {
        const { error: cpErr } = await supabase
          .from('companies')
          .insert({
            profile_id: newProfile.id,
            company_name: trimmedName,
            industry: trimmedDept
          });
        if (cpErr?.code !== '23505') {
          roleError = cpErr;
        }
      }

      if (roleError) {
        console.error('Error creating role-specific profile after signUp:', roleError);
        try {
          await supabase.from('profiles').delete().eq('id', newProfile.id);
          await supabase.auth.signOut();
        } catch (cleanupErr) {
          console.error('Cleanup error:', cleanupErr);
        }
        return {
          success: false,
          partialRegistration: true,
          error: 'Your authentication account was created, but we could not complete your profile setup. Please try again or contact the administrator.'
        };
      }

      // Company accounts start with approval_status = 'pending' and require TPO approval before access
      if (role === 'company') {
        await supabase.auth.signOut();
        return {
          success: true,
          emailConfirmationRequired: false,
          companyPendingApproval: true,
          user: authUser,
          profile: newProfile,
          message: 'Company account registered! Your account is pending approval by the College Placement Cell before you can sign in.'
        };
      }

      return {
        success: true,
        emailConfirmationRequired: false,
        user: authUser,
        profile: newProfile
      };
    }

    // 5. Session is NULL -> Email confirmation is ENABLED in Supabase Auth
    return {
      success: true,
      emailConfirmationRequired: true,
      message: 'Account created successfully. Please verify your email before signing in.'
    };

  } catch (err) {
    console.error('Unexpected error during registration:', err);
    return {
      success: false,
      error: 'Unable to create your account right now. Please check your connection and try again.'
    };
  }
};

/**
 * Authenticate with Supabase Auth and verify application role against `profiles`
 * 
 * @param {string} email 
 * @param {string} password 
 * @param {string} selectedRole 'student' | 'company'
 * @returns {Promise<{ success: boolean, user?: object, profile?: object, error?: string }>}
 */
export const loginWithCredentials = async (email, password, selectedRole) => {
  if (!isSupabaseConfigured || !supabase) {
    return {
      success: false,
      error: 'Database authentication service is not configured. Please verify your Supabase environment settings.'
    };
  }

  // 1. Client-side Email Format Validation
  const emailVal = validateEmail(email);
  if (!emailVal.isValid) {
    return { success: false, error: emailVal.message };
  }

  // 2. Client-side Password Validation
  if (!password) {
    return { success: false, error: 'Please enter your password.' };
  }

  try {
    // 3. Supabase Auth sign in
    const { data, error: authError } = await supabase.auth.signInWithPassword({
      email: email.trim(),
      password
    });

    if (authError) {
      if (
        authError.code === 'email_not_confirmed' ||
        authError.message?.toLowerCase().includes('email not confirmed')
      ) {
        return {
          success: false,
          error: 'Your email address has not been verified yet. Please check your inbox and verify your email before signing in.'
        };
      }

      if (
        authError.message?.toLowerCase().includes('failed to fetch') ||
        authError.message?.toLowerCase().includes('network') ||
        authError.status === 0
      ) {
        return {
          success: false,
          error: 'Unable to connect to the server. Please check your internet connection and try again.'
        };
      }

      return {
        success: false,
        error: 'The email or password is incorrect. Please check your credentials and try again.'
      };
    }

    const authUser = data?.user;
    if (!authUser) {
      return {
        success: false,
        error: 'The email or password is incorrect. Please check your credentials and try again.'
      };
    }

    // 4. Retrieve trusted Profile from public.profiles (profiles.id = auth.users.id)
    // Never trust user_metadata or client-selected role for authorization.
    const { data: profile, error: profileError } = await supabase
      .from('profiles')
      .select('id, role, full_name, account_status')
      .eq('id', authUser.id)
      .maybeSingle();

    if (profileError || !profile || !profile.role) {
      await supabase.auth.signOut();
      return {
        success: false,
        error: profileError
          ? `Failed to verify profile authorization: ${profileError.message}`
          : 'No user profile found for this account. Please contact the administrator.'
      };
    }

    // 5. Enforce active account status
    if (profile.account_status !== 'active') {
      await supabase.auth.signOut();
      return {
        success: false,
        error: `Your account is currently ${profile.account_status || 'inactive'}. Please contact the placement cell.`
      };
    }

    // 6. Strict Role Validation against trusted database profile.role
    const actualRole = profile.role;
    const isAdminMatch = selectedRole === 'admin' && (actualRole === 'admin' || actualRole === 'tpo');

    if (!isAdminMatch && actualRole !== selectedRole) {
      await supabase.auth.signOut();
      if (selectedRole === 'company') {
        return {
          success: false,
          error: `Access denied. This account is registered as '${actualRole.toUpperCase()}', not a Company account.`
        };
      }
      if (selectedRole === 'admin') {
        return {
          success: false,
          error: `Access denied. This account is registered as '${actualRole.toUpperCase()}', not an Administrator.`
        };
      }
      return {
        success: false,
        error: `Access denied. This account is registered as '${actualRole.toUpperCase()}', not a Student.`
      };
    }

    // 7. For Company role, verify company record and approval_status in 'companies' table
    if (actualRole === 'company') {
      const { data: compRecord, error: compErr } = await supabase
        .from('companies')
        .select('id, company_name, approval_status')
        .eq('profile_id', profile.id)
        .maybeSingle();

      if (compErr) {
        await supabase.auth.signOut();
        return {
          success: false,
          error: `Failed to verify company records: ${compErr.message}`
        };
      }

      if (!compRecord) {
        await supabase.auth.signOut();
        return {
          success: false,
          error: 'Company registration details not found. Please contact TPO admin.'
        };
      }

      if (compRecord.approval_status !== 'approved') {
        await supabase.auth.signOut();
        return {
          success: false,
          error: compRecord.approval_status === 'pending'
            ? 'Your company account is pending approval by the College Placement Cell.'
            : `Your company account status is '${compRecord.approval_status}'. Access restricted.`
        };
      }

      profile.company = compRecord;
    }

    // 8. Return verified authentication payload
    return {
      success: true,
      user: authUser,
      profile
    };

  } catch (err) {
    console.error('Unexpected error during login:', err);
    try {
      await supabase.auth.signOut();
    } catch {
      // ignore cleanup error
    }
    return {
      success: false,
      error: 'Unable to connect to the server. Please check your internet connection and try again.'
    };
  }
};

/**
 * Sign out the current user session from Supabase Auth and clear local user cache
 */
export const logoutUser = async () => {
  try {
    if (supabase) {
      await supabase.auth.signOut();
    }
  } catch (err) {
    console.error('Error signing out:', err);
  } finally {
    if (typeof window !== 'undefined') {
      localStorage.removeItem('user');
    }
  }
};

/**
 * Get active session and authenticated user profile
 * @returns {Promise<{ session: object | null, profile: object | null }>}
 */
export const getCurrentSessionAndProfile = async () => {
  if (!isSupabaseConfigured || !supabase) {
    return { session: null, profile: null };
  }

  try {
    const { data: { session } } = await supabase.auth.getSession();
    if (!session?.user) {
      return { session: null, profile: null };
    }

    const { data: profile, error: profileError } = await supabase
      .from('profiles')
      .select('id, role, full_name, account_status')
      .eq('id', session.user.id)
      .maybeSingle();

    if (profileError || !profile) {
      return { session, profile: null };
    }

    if (profile.role === 'company') {
      const { data: comp } = await supabase
        .from('companies')
        .select('id, company_name, approval_status')
        .eq('profile_id', profile.id)
        .maybeSingle();
      profile.company = comp || null;
    }

    return { session, profile };
  } catch (err) {
    console.error('Error checking active session:', err);
    return { session: null, profile: null };
  }
};
