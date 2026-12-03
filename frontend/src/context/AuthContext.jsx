import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import { supabase, isSupabaseConfigured } from '../lib/supabaseClient';

const AuthContext = createContext(null);

export const AuthProvider = ({ children }) => {
  const [session, setSession] = useState(null);
  const [user, setUser] = useState(null);
  const [profile, setProfile] = useState(null);
  const [profileError, setProfileError] = useState(null);
  const [loading, setLoading] = useState(true);

  /**
   * Fetch verified profile and company approval state from the database.
   * Never trusts localStorage or client-supplied user_metadata for role authorization.
   */
  const fetchProfile = useCallback(async (userId) => {
    if (!supabase || !userId) {
      setProfile(null);
      return null;
    }

    try {
      setProfileError(null);
      const { data, error } = await supabase
        .from('profiles')
        .select('id, role, full_name, account_status')
        .eq('id', userId)
        .maybeSingle();

      if (error) {
        setProfile(null);
        setProfileError(error.message || 'Failed to verify user profile.');
        return null;
      }

      if (!data) {
        setProfile(null);
        setProfileError('User profile not found in database.');
        return null;
      }

      if (data.account_status !== 'active') {
        setProfile(null);
        setProfileError(`Account is ${data.account_status || 'inactive'}. Access denied.`);
        return null;
      }

      if (data.role === 'company') {
        const { data: comp, error: compErr } = await supabase
          .from('companies')
          .select('id, company_name, approval_status')
          .eq('profile_id', userId)
          .maybeSingle();

        if (compErr) {
          setProfile(null);
          setProfileError(compErr.message || 'Failed to verify company profile.');
          return null;
        }
        data.company = comp || null;
      }

      setProfile(data);
      return data;
    } catch (err) {
      console.warn('Could not fetch user profile:', err.message);
      setProfile(null);
      setProfileError(err.message || 'Could not fetch user profile.');
      return null;
    }
  }, []);

  useEffect(() => {
    let isMounted = true;

    if (!supabase) {
      setLoading(false);
      return undefined;
    }

    // 1. Restore initial session and await verified DB profile before releasing loading state
    const initializeAuth = async () => {
      try {
        const { data: { session: initialSession } } = await supabase.auth.getSession();
        if (!isMounted) return;

        setSession(initialSession);
        setUser(initialSession?.user ?? null);

        if (initialSession?.user?.id) {
          await fetchProfile(initialSession.user.id);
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

    // 2. Unified auth state listener
    const { data: { subscription } } = supabase.auth.onAuthStateChange(
      async (_event, currentSession) => {
        if (!isMounted) return;
        setSession(currentSession);
        setUser(currentSession?.user ?? null);

        if (currentSession?.user?.id) {
          await fetchProfile(currentSession.user.id);
        } else {
          setProfile(null);
          setProfileError(null);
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
    const result = await supabase.auth.signInWithPassword({
      email,
      password,
    });
    if (result.error) throw result.error;
    if (result.data?.user?.id) {
      await fetchProfile(result.data.user.id);
    }
    return result.data;
  };

  // Restrict AuthContext helper signUp strictly to 'student' role
  const signUp = async ({ email, password, fullName, department }) => {
    if (!supabase) {
      throw new Error('Supabase is not configured on the frontend.');
    }

    const result = await supabase.auth.signUp({
      email,
      password,
      options: {
        data: {
          full_name: fullName,
          department: department,
          role: 'student'
        }
      }
    });

    if (result.error) throw result.error;
    return result.data;
  };

  const signOut = async () => {
    try {
      if (supabase) {
        await supabase.auth.signOut();
      }
    } finally {
      setSession(null);
      setUser(null);
      setProfile(null);
      setProfileError(null);
      if (typeof window !== 'undefined') {
        localStorage.removeItem('user');
      }
    }
  };

  const value = {
    session,
    user,
    profile,
    profileError,
    loading,
    isConfigured: isSupabaseConfigured,
    signIn,
    signUp,
    signOut,
    refreshProfile: () => (user?.id ? fetchProfile(user.id) : Promise.resolve(null)),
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

export default AuthContext;
