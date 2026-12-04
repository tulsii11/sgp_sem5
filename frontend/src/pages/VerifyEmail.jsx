import React, { useEffect, useState } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { CheckCircle2, AlertCircle, Clock, Loader2, ArrowLeft } from 'lucide-react';
import Logo from '../components/Logo';
import { supabase } from '../lib/supabaseClient';
import { fetchCurrentAuthProfile } from '../lib/api';

const VerifyEmail = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const [status, setStatus] = useState('verifying'); // 'verifying' | 'verified' | 'pending_company' | 'error'
  const [message, setMessage] = useState('Verifying your email confirmation link...');

  useEffect(() => {
    let isMounted = true;

    const processCallback = async () => {
      try {
        const hashParams = new URLSearchParams(location.hash.replace(/^#/, ''));
        const queryParams = new URLSearchParams(location.search);

        const errDesc = hashParams.get('error_description') || queryParams.get('error_description');
        const errCode = hashParams.get('error_code') || queryParams.get('error_code');
        if (errDesc || errCode) {
          if (!isMounted) return;
          setStatus('error');
          setMessage(
            errCode === 'otp_expired'
              ? 'Your verification link has expired or was already used. Please request a new confirmation email or try signing in.'
              : errDesc || 'Email verification link is invalid or has expired.'
          );
          return;
        }

        if (!supabase) {
          if (!isMounted) return;
          setStatus('error');
          setMessage('Authentication service is not configured.');
          return;
        }

        const tokenHash = queryParams.get('token_hash');
        const type = queryParams.get('type') || 'signup';
        if (tokenHash) {
          const { error: otpErr } = await supabase.auth.verifyOtp({
            token_hash: tokenHash,
            type
          });
          if (otpErr) {
            if (!isMounted) return;
            setStatus('error');
            setMessage(otpErr.message || 'Verification token could not be validated.');
            return;
          }
        }

        const { data: { session } = {} } = await supabase.auth.getSession();
        if (session?.access_token) {
          try {
            const me = await fetchCurrentAuthProfile(session.access_token);
            if (!isMounted) return;
            if (me?.profile?.role === 'company') {
              setStatus('verified');
              setMessage('Your company email and account approval are confirmed. You may sign in.');
            } else {
              setStatus('verified');
              setMessage('Your email has been verified successfully! You can now sign in to your account.');
            }
          } catch (apiErr) {
            // Sign out any confirmed session that is still pending approval or otherwise gated
            await supabase.auth.signOut();
            if (!isMounted) return;
            if (apiErr?.code === 'COMPANY_PENDING_APPROVAL') {
              setStatus('pending_company');
              setMessage('Email verified! Your company account is now pending approval by the College Placement Cell.');
            } else {
              setStatus('error');
              setMessage(apiErr?.message || 'Verification completed, but account access is restricted.');
            }
          }
          return;
        }

        if (!isMounted) return;
        setStatus('verified');
        setMessage('Your email has been verified. Please sign in to continue.');
      } catch (err) {
        if (!isMounted) return;
        setStatus('error');
        setMessage(err?.message || 'Unable to verify email confirmation link.');
      }
    };

    processCallback();
    return () => {
      isMounted = false;
    };
  }, [location.hash, location.search]);

  return (
    <div className="min-h-screen bg-gradient-to-b from-[#F5F8FC] via-[#EAF2FB] to-[#DEECF9] flex flex-col items-center justify-center p-6">
      <div className="max-w-md w-full bg-white rounded-[32px] shadow-[0_20px_50px_rgba(11,42,82,0.14)] border border-slate-100 p-8 text-center">
        <Logo size="md" variant="full" className="justify-center mb-6" />

        {status === 'verifying' && (
          <div className="flex flex-col items-center py-4">
            <Loader2 className="w-12 h-12 text-[#18B7C9] animate-spin mb-4" />
            <h2 className="text-xl font-extrabold text-[#0B2A52]">Verifying Email</h2>
            <p className="text-xs text-slate-600 font-semibold mt-2">{message}</p>
          </div>
        )}

        {status === 'verified' && (
          <div className="flex flex-col items-center py-4">
            <div className="w-16 h-16 rounded-full bg-[#18B7C9] text-white flex items-center justify-center shadow-lg mb-4">
              <CheckCircle2 className="w-9 h-9" />
            </div>
            <h2 className="text-xl font-extrabold text-[#0B2A52]">Email Verified</h2>
            <p className="text-xs text-slate-600 font-semibold mt-2 leading-relaxed">{message}</p>
            <button
              type="button"
              onClick={() => navigate('/login')}
              className="mt-6 w-full py-3 bg-[#031B3A] text-white rounded-xl text-xs font-bold hover:bg-[#072852] transition-all cursor-pointer"
            >
              Continue to Login
            </button>
          </div>
        )}

        {status === 'pending_company' && (
          <div className="flex flex-col items-center py-4">
            <div className="w-16 h-16 rounded-full bg-amber-500 text-white flex items-center justify-center shadow-lg mb-4">
              <Clock className="w-9 h-9" />
            </div>
            <h2 className="text-xl font-extrabold text-[#0B2A52]">Email Verified — Pending TPO Approval</h2>
            <p className="text-xs text-slate-600 font-semibold mt-2 leading-relaxed">{message}</p>
            <button
              type="button"
              onClick={() => navigate('/login')}
              className="mt-6 w-full py-3 bg-[#031B3A] text-white rounded-xl text-xs font-bold hover:bg-[#072852] transition-all cursor-pointer"
            >
              Go to Login
            </button>
          </div>
        )}

        {status === 'error' && (
          <div className="flex flex-col items-center py-4">
            <div className="w-16 h-16 rounded-full bg-rose-500 text-white flex items-center justify-center shadow-lg mb-4">
              <AlertCircle className="w-9 h-9" />
            </div>
            <h2 className="text-xl font-extrabold text-[#0B2A52]">Verification Notice</h2>
            <p className="text-xs text-rose-600 font-semibold mt-2 leading-relaxed">{message}</p>
            <button
              type="button"
              onClick={() => navigate('/login')}
              className="mt-6 w-full py-3 bg-[#031B3A] text-white rounded-xl text-xs font-bold hover:bg-[#072852] transition-all cursor-pointer inline-flex items-center justify-center gap-2"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>Return to Login</span>
            </button>
          </div>
        )}
      </div>
    </div>
  );
};

export default VerifyEmail;
