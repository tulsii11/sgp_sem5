import React, { useEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { AlertCircle, ArrowLeft, CheckCircle2, Eye, EyeOff, Loader2, Lock, ShieldCheck } from 'lucide-react';
import Logo from '../components/Logo';
import { supabase } from '../lib/supabaseClient';
import { completePasswordResetWithSession, validatePassword } from '../services/authService';

const ResetPassword = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const [status, setStatus] = useState('checking'); // 'checking' | 'ready' | 'success' | 'error'
  const [statusMsg, setStatusMsg] = useState('Validating your password reset link...');
  const [recoveryToken, setRecoveryToken] = useState(null);

  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showNew, setShowNew] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    let isMounted = true;

    const initRecoverySession = async () => {
      try {
        const hashParams = new URLSearchParams(location.hash.replace(/^#/, ''));
        const queryParams = new URLSearchParams(location.search);

        const errDesc = hashParams.get('error_description') || queryParams.get('error_description');
        const errCode = hashParams.get('error_code') || queryParams.get('error_code');
        if (errDesc || errCode) {
          if (!isMounted) return;
          setStatus('error');
          setStatusMsg(
            errCode === 'otp_expired'
              ? 'This password reset link has expired or has already been used. Please request a new reset link.'
              : errDesc || 'Invalid password reset link.'
          );
          return;
        }

        if (!supabase) {
          if (!isMounted) return;
          setStatus('error');
          setStatusMsg('Authentication service is not configured.');
          return;
        }

        const tokenHash = queryParams.get('token_hash');
        const type = queryParams.get('type') || 'recovery';
        if (tokenHash) {
          const { data, error: otpErr } = await supabase.auth.verifyOtp({
            token_hash: tokenHash,
            type
          });
          if (otpErr) {
            if (!isMounted) return;
            setStatus('error');
            setStatusMsg(otpErr.message || 'Recovery token could not be verified.');
            return;
          }
          if (data?.session?.access_token && isMounted) {
            setRecoveryToken(data.session.access_token);
            setStatus('ready');
            return;
          }
        }

        const { data: { session } = {} } = await supabase.auth.getSession();
        if (session?.access_token) {
          if (!isMounted) return;
          setRecoveryToken(session.access_token);
          setStatus('ready');
          return;
        }

        if (!isMounted) return;
        setStatus('error');
        setStatusMsg('No active password recovery session found. Please open the reset link from your email or request a new one.');
      } catch (err) {
        if (!isMounted) return;
        setStatus('error');
        setStatusMsg(err?.message || 'Unable to validate password recovery link.');
      }
    };

    const { data: { subscription } = {} } = supabase
      ? supabase.auth.onAuthStateChange((event, session) => {
          if (event === 'PASSWORD_RECOVERY' && session?.access_token && isMounted) {
            setRecoveryToken(session.access_token);
            setStatus('ready');
          }
        })
      : { data: {} };

    initRecoverySession();
    return () => {
      isMounted = false;
      subscription?.unsubscribe();
    };
  }, [location.hash, location.search]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (submitting) return;

    setErrorMsg('');
    const passVal = validatePassword(newPassword);
    if (!passVal.isValid) {
      setErrorMsg(passVal.message);
      return;
    }

    if (newPassword !== confirmPassword) {
      setErrorMsg('Passwords do not match.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await completePasswordResetWithSession(newPassword, recoveryToken);
      if (!res.success) {
        setErrorMsg(res.error);
      } else {
        setStatus('success');
        setStatusMsg(res.message);
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-gradient-to-b from-[#F5F8FC] via-[#EAF2FB] to-[#DEECF9] flex flex-col justify-between p-6">
      <div className="max-w-6xl mx-auto w-full flex items-center justify-between">
        <div className="cursor-pointer" onClick={() => navigate('/')}>
          <Logo size="md" variant="full" />
        </div>
        <button
          type="button"
          onClick={() => navigate('/login')}
          className="inline-flex items-center gap-2 text-xs sm:text-sm font-bold text-[#0B2A52] hover:text-[#18B7C9] transition-colors cursor-pointer bg-white/80 px-4 py-2 rounded-full border border-blue-100 shadow-sm"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Back to Login</span>
        </button>
      </div>

      <div className="max-w-md w-full mx-auto bg-white rounded-[32px] shadow-[0_20px_50px_rgba(11,42,82,0.14)] border border-slate-100 p-8 my-8">
        <Logo size="md" variant="full" className="justify-center mb-5" />

        {status === 'checking' && (
          <div className="text-center py-6 flex flex-col items-center">
            <Loader2 className="w-10 h-10 text-[#18B7C9] animate-spin mb-3" />
            <h1 className="text-xl font-extrabold text-[#0B2A52]">Verifying Reset Link</h1>
            <p className="text-xs text-slate-600 font-medium mt-2">{statusMsg}</p>
          </div>
        )}

        {status === 'error' && (
          <div className="text-center py-4 flex flex-col items-center">
            <div className="w-14 h-14 rounded-full bg-red-500 text-white flex items-center justify-center mb-4 shadow-lg shadow-red-500/20">
              <AlertCircle className="w-8 h-8" />
            </div>
            <h1 className="text-xl font-extrabold text-[#0B2A52]">Reset Link Invalid</h1>
            <p className="text-xs text-slate-600 font-medium mt-2 leading-relaxed">{statusMsg}</p>
            <button
              type="button"
              onClick={() => navigate('/forgot-password')}
              className="mt-6 w-full py-3 bg-[#031B3A] hover:bg-[#072852] text-white rounded-xl text-sm font-bold transition-all shadow-md cursor-pointer"
            >
              Request New Reset Link
            </button>
          </div>
        )}

        {status === 'success' && (
          <div className="text-center py-4 flex flex-col items-center">
            <div className="w-14 h-14 rounded-full bg-[#18B7C9] text-white flex items-center justify-center mb-4 shadow-lg shadow-[#18B7C9]/30">
              <CheckCircle2 className="w-8 h-8" />
            </div>
            <h1 className="text-xl font-extrabold text-[#0B2A52]">Password Updated</h1>
            <p className="text-xs text-slate-600 font-medium mt-2 leading-relaxed">{statusMsg}</p>
            <button
              type="button"
              onClick={() => navigate('/login')}
              className="mt-6 w-full py-3 bg-[#031B3A] hover:bg-[#072852] text-white rounded-xl text-sm font-bold transition-all shadow-md cursor-pointer"
            >
              Go to Login
            </button>
          </div>
        )}

        {status === 'ready' && (
          <>
            <div className="text-center mb-5">
              <h1 className="text-2xl font-extrabold text-[#0B2A52] tracking-tight">
                Set New Password
              </h1>
              <p className="text-xs text-slate-500 font-medium mt-1">
                Create a strong password with at least 8 characters, uppercase, lowercase, number, and symbol.
              </p>
            </div>

            <form onSubmit={handleSubmit} noValidate className="space-y-4">
              {errorMsg && (
                <div className="p-3 bg-red-50 border border-red-200 rounded-xl text-xs font-semibold text-red-600 text-center">
                  {errorMsg}
                </div>
              )}

              <div>
                <label className="block text-xs font-bold text-[#0B2A52] mb-1.5 ml-0.5">
                  New Password
                </label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type={showNew ? 'text' : 'password'}
                    disabled={submitting}
                    value={newPassword}
                    onChange={(e) => {
                      setNewPassword(e.target.value);
                      if (errorMsg) setErrorMsg('');
                    }}
                    placeholder="Enter new password"
                    className="w-full pl-10 pr-12 py-3 bg-white border border-slate-200 rounded-xl text-sm font-medium text-[#0B2A52] placeholder:text-slate-400 focus:outline-none focus:border-[#18B7C9] focus:ring-2 focus:ring-[#18B7C9]/20"
                  />
                  <button
                    type="button"
                    onClick={() => setShowNew(!showNew)}
                    className="absolute right-3.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-[#0B2A52] p-1 cursor-pointer"
                  >
                    {showNew ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-[#0B2A52] mb-1.5 ml-0.5">
                  Confirm New Password
                </label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type={showConfirm ? 'text' : 'password'}
                    disabled={submitting}
                    value={confirmPassword}
                    onChange={(e) => {
                      setConfirmPassword(e.target.value);
                      if (errorMsg) setErrorMsg('');
                    }}
                    placeholder="Re-enter new password"
                    className="w-full pl-10 pr-12 py-3 bg-white border border-slate-200 rounded-xl text-sm font-medium text-[#0B2A52] placeholder:text-slate-400 focus:outline-none focus:border-[#18B7C9] focus:ring-2 focus:ring-[#18B7C9]/20"
                  />
                  <button
                    type="button"
                    onClick={() => setShowConfirm(!showConfirm)}
                    className="absolute right-3.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-[#0B2A52] p-1 cursor-pointer"
                  >
                    {showConfirm ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <button
                type="submit"
                disabled={submitting}
                className={`w-full py-3.5 text-white rounded-xl text-sm font-bold transition-all shadow-md flex items-center justify-center gap-2 ${
                  submitting ? 'bg-slate-500 cursor-not-allowed' : 'bg-[#031B3A] hover:bg-[#072852] cursor-pointer'
                }`}
              >
                {submitting ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin text-[#18B7C9]" />
                    <span>Updating Password...</span>
                  </>
                ) : (
                  <span>Reset Password</span>
                )}
              </button>
            </form>
          </>
        )}
      </div>

      <div className="text-center text-xs text-slate-400 font-medium flex items-center justify-center gap-1.5">
        <ShieldCheck className="w-4 h-4" />
        <span>CampusHire Account Security</span>
      </div>
    </div>
  );
};

export default ResetPassword;
