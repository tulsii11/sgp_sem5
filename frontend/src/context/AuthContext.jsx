import React, { createContext, useContext, useState, useEffect, useCallback, useRef } from 'react';
import { supabase, isSupabaseConfigured } from '../lib/supabaseClient';
import { fetchCurrentAuthProfile, registerAccount } from '../lib/api';
import { logoutUser } from '../services/authService';

const AuthContext = createContext(null);

export const AuthProvider = ({ children }) => {
  const [session, setSession] = useState(null);
  const [user, setUser] = useState(null);
  const [profile, setProfile] = useState(null);
  const [profileError, setProfileError] = useState(null);
  const [profileErrorCode, setProfileErrorCode] = useState(null);
  const [loading, setLoading] = useState(true);
  const inFlightProfileRef = useRef(null);

  /**
   * Fetch verified profile and company approval state strictly from Express GET /api/auth/me.
   * Never trusts localStorage or client-supplied user_metadata, and clears unauthorized sessions.
   */
  const fetchProfile = useCallback(async (userId, accessToken = null) => {
    if (!supabase || !userId) {
      setProfile(null);
      return null;
    }

    if (inFlightProfileRef.current?.userId === userId && !accessToken) {
      return inFlightProfileRef.current.promise;
    }

    const run = (async () => {
      try {
        setProfileError(null);
        setProfileErrorCode(null);
        const res = await fetchCurrentAuthProfile(accessToken);
        const verifiedProfile = res?.profile || null;
        if (!verifiedProfile) {
          setProfile(null);
          setProfileError('User profile not found in database.');
          setProfileErrorCode('PROFILE_MISSING');
          return null;
        }
        setProfile(verifiedProfile);
        return verifiedProfile;
      } catch (err) {
        setProfile(null);
        setProfileError(err?.message || 'Could not fetch user profile.');
        setProfileErrorCode(err?.code || err?.data?.code || null);

        // If backend denies the session (missing profile, pending/rejected company, inactive, expired JWT), clear browser session
        if (err?.status === 401 || err?.status === 403) {
          try {
            await supabase.auth.signOut();
          } catch {
            // ignore signOut cleanup error
          }
          setSession(null);
          setUser(null);
        }
        return null;
      } finally {
        if (inFlightProfileRef.current?.userId === userId) {
          inFlightProfileRef.current = null;
        }
      }
    })();

    inFlightProfileRef.current = { userId, promise: run };
    return run;
  }, []);

  useEffect(() => {
    let isMounted = true;

    if (!supabase) {
      setLoading(false);
      return undefined;
    }

    const initializeAuth = async () => {
      try {
        const { data: { session: initialSession } } = await supabase.auth.getSession();
        if (!isMounted) return;

        setSession(initialSession);
        setUser(initialSession?.user ?? null);

        if (initialSession?.user?.id) {
          await fetchProfile(initialSession.user.id, initialSession.access_token);
        } else {
          setProfile(null);
        }
      } catch (err) {
        console.warn('Session restoration warning:', err.message);
      } finally {
        if (isMounted) {
          setLoading(false);
        }
      }
    };

    initializeAuth();

    const { data: { subscription } } = supabase.auth.onAuthStateChange(
      async (event, currentSession) => {
        if (!isMounted) return;
        setSession(currentSession);
        setUser(currentSession?.user ?? null);

        if (currentSession?.user?.id) {
          // Preserve existing verified profile error on SIGNED_OUT; otherwise verify via Express
          await fetchProfile(currentSession.user.id, currentSession.access_token);
        } else {
          setProfile(null);
          if (event === 'SIGNED_OUT') {
            // Keep profileError if it was just populated by an explicit authorization denial
          } else {
            setProfileError(null);
            setProfileErrorCode(null);
          }
        }

        if (isMounted) {
          setLoading(false);
        }
      }
    );

    return () => {
      isMounted = false;
      subscription?.unsubscribe();
    };
  }, [fetchProfile]);

  const signIn = async (email, password) => {
    if (!supabase) {
      throw new Error('Supabase is not configured on the frontend.');
    }
    const result = await supabase.auth.signInWithPassword({ email, password });
    if (result.error) throw result.error;
    if (result.data?.user?.id) {
      await fetchProfile(result.data.user.id, result.data.session?.access_token);
    }
    return result.data;
  };

  const signUp = async ({ email, password, fullName, department, role = 'student' }) => {
    return registerAccount({
      email,
      password,
      name: fullName,
      department,
      role: role === 'company' ? 'company' : 'student'
    });
  };

  const signOut = async () => {
    try {
      await logoutUser();
    } finally {
      setSession(null);
      setUser(null);
      setProfile(null);
      setProfileError(null);
      setProfileErrorCode(null);
    }
  };

  const value = {
    session,
    user,
    profile,
    profileError,
    profileErrorCode,
    mustChangePassword: Boolean(profile?.must_change_password),
    loading,
    isConfigured: isSupabaseConfigured,
    signIn,
    signUp,
    signOut,
    refreshProfile: () => (user?.id ? fetchProfile(user.id, session?.access_token) : Promise.resolve(null))
  };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
};

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
};
