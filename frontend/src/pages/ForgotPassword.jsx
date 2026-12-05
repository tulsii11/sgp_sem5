import React, { useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { ArrowLeft, CheckCircle2, Loader2, Mail, ShieldCheck } from 'lucide-react';
import Logo from '../components/Logo';
import { requestPasswordResetEmail, validateEmail } from '../services/authService';

const ForgotPassword = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const [email, setEmail] = useState(location.state?.email || '');
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [submittedMsg, setSubmittedMsg] = useState('');

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (loading) return;

    setErrorMsg('');
    const emailVal = validateEmail(email);
    if (!emailVal.isValid) {
      setErrorMsg(emailVal.message);
      return;
    }

    setLoading(true);
    try {
      const result = await requestPasswordResetEmail(email);
      if (!result.success) {
        setErrorMsg(result.error);
      } else {
        setSubmittedMsg(result.message);
      }
    } finally {
      setLoading(false);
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
        <div className="text-center mb-6">
          <Logo size="md" variant="full" className="justify-center mb-2" />
          <h1 className="text-2xl font-extrabold text-[#0B2A52] tracking-tight">
            Reset Your Password
          </h1>
          <p className="text-xs text-slate-500 font-medium mt-1.5 leading-relaxed">
            Enter your registered email address and we will send you a link to set a new password.
          </p>
        </div>

        {submittedMsg ? (
          <div className="text-center py-4">
            <div className="w-14 h-14 rounded-full bg-[#18B7C9] text-white flex items-center justify-center mx-auto mb-4 shadow-lg shadow-[#18B7C9]/30">
              <CheckCircle2 className="w-8 h-8" />
            </div>
            <p className="text-sm font-bold text-[#0B2A52]">Check Your Inbox</p>
            <p className="text-xs text-slate-600 font-medium mt-2 leading-relaxed">
              {submittedMsg}
            </p>
            <button
              type="button"
              onClick={() => navigate('/login')}
              className="mt-6 w-full py-3 bg-[#031B3A] hover:bg-[#072852] text-white rounded-xl text-sm font-bold transition-all shadow-md cursor-pointer"
            >
              Return to Login
            </button>
          </div>
        ) : (
          <form onSubmit={handleSubmit} noValidate className="space-y-4">
            {errorMsg && (
              <div className="p-3 bg-red-50 border border-red-200 rounded-xl text-xs font-semibold text-red-600 text-center">
                {errorMsg}
              </div>
            )}

            <div>
              <label className="block text-xs font-bold text-[#0B2A52] mb-1.5 ml-0.5">
                Registered Email Address
              </label>
              <div className="relative">
                <Mail className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="email"
                  disabled={loading}
                  value={email}
                  onChange={(e) => {
                    setEmail(e.target.value);
                    if (errorMsg) setErrorMsg('');
                  }}
                  placeholder="Enter your email address"
                  className="w-full pl-10 pr-4 py-3 bg-white border border-slate-200 rounded-xl text-sm font-medium text-[#0B2A52] placeholder:text-slate-400 focus:outline-none focus:border-[#18B7C9] focus:ring-2 focus:ring-[#18B7C9]/20 transition-all shadow-sm"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={loading}
              className={`w-full py-3.5 text-white rounded-xl text-sm font-bold transition-all shadow-md flex items-center justify-center gap-2 ${
                loading ? 'bg-slate-500 cursor-not-allowed' : 'bg-[#031B3A] hover:bg-[#072852] cursor-pointer'
              }`}
            >
              {loading ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin text-[#18B7C9]" />
                  <span>Sending Reset Link...</span>
                </>
              ) : (
                <span>Send Reset Link</span>
              )}
            </button>
          </form>
        )}
      </div>

      <div className="text-center text-xs text-slate-400 font-medium flex items-center justify-center gap-1.5">
        <ShieldCheck className="w-4 h-4" />
        <span>Password recovery is protected by server-side verification</span>
      </div>
    </div>
  );
};

export default ForgotPassword;
