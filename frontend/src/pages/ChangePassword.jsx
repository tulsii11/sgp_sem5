import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { AlertTriangle, ArrowLeft, CheckCircle2, Eye, EyeOff, Loader2, Lock, LogOut, ShieldCheck } from 'lucide-react';
import Logo from '../components/Logo';
import { useAuth } from '../context/AuthContext';
import { changeUserPassword, validatePassword } from '../services/authService';

const ChangePassword = () => {
  const navigate = useNavigate();
  const { user, profile, mustChangePassword, refreshProfile, signOut } = useAuth();

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showCurrent, setShowCurrent] = useState(false);
  const [showNew, setShowNew] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [successMsg, setSuccessMsg] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const isForced = Boolean(mustChangePassword || profile?.must_change_password);
  const portalDestination =
    profile?.role === 'company'
      ? '/company'
      : (profile?.role === 'admin' || profile?.role === 'tpo')
        ? '/admin'
        : '/dashboard';

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (submitting) return;

    setErrorMsg('');
    setSuccessMsg('');

    if (!currentPassword) {
      setErrorMsg('Please enter your current password.');
      return;
    }

    const passVal = validatePassword(newPassword);
    if (!passVal.isValid) {
      setErrorMsg(passVal.message);
      return;
    }

    if (currentPassword === newPassword) {
      setErrorMsg('New password must be different from your current password.');
      return;
    }

    if (newPassword !== confirmPassword) {
      setErrorMsg('New password and confirmation do not match.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await changeUserPassword({ currentPassword, newPassword });
      if (!res.success) {
        setErrorMsg(res.error);
        return;
      }

      await refreshProfile();
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setSuccessMsg(res.message || 'Password updated successfully.');

      setTimeout(() => {
        navigate(portalDestination, { replace: true });
      }, 1200);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-gradient-to-b from-[#F5F8FC] via-[#EAF2FB] to-[#DEECF9] flex flex-col justify-between p-6">
      <div className="max-w-6xl mx-auto w-full flex items-center justify-between">
        <div className="cursor-pointer" onClick={() => navigate(isForced ? '/change-password' : portalDestination)}>
          <Logo size="md" variant="full" />
        </div>

        <div className="flex items-center gap-3">
          {!isForced && (
            <button
              type="button"
              onClick={() => navigate(portalDestination)}
              className="inline-flex items-center gap-2 text-xs sm:text-sm font-bold text-[#0B2A52] hover:text-[#18B7C9] transition-colors cursor-pointer bg-white/80 px-4 py-2 rounded-full border border-blue-100 shadow-sm"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>Back to Dashboard</span>
            </button>
          )}
          <button
            type="button"
            onClick={async () => {
              await signOut();
              navigate('/login');
            }}
            className="inline-flex items-center gap-2 text-xs sm:text-sm font-bold text-slate-600 hover:text-red-600 transition-colors cursor-pointer bg-white/80 px-4 py-2 rounded-full border border-slate-200 shadow-sm"
          >
            <LogOut className="w-4 h-4" />
            <span>Sign Out</span>
          </button>
        </div>
      </div>

      <div className="max-w-md w-full mx-auto bg-white rounded-[32px] shadow-[0_20px_50px_rgba(11,42,82,0.14)] border border-slate-100 p-8 my-8">
        <div className="text-center mb-5">
          <Logo size="md" variant="full" className="justify-center mb-2" />
          <h1 className="text-2xl font-extrabold text-[#0B2A52] tracking-tight">
            {isForced ? 'Password Change Required' : 'Change Password'}
          </h1>
          <p className="text-xs text-slate-500 font-medium mt-1">
            Signed in as <span className="font-bold text-[#0B2A52]">{user?.email}</span>
          </p>
        </div>

        {isForced && !successMsg && (
          <div className="mb-5 p-3.5 bg-amber-50 border border-amber-200 rounded-2xl flex items-start gap-2.5 text-left">
            <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
            <p className="text-xs font-semibold text-amber-900 leading-relaxed">
              Your account requires a password update before accessing the portal. Please verify your current password and set a new strong password.
            </p>
          </div>
        )}

        {successMsg ? (
          <div className="text-center py-4 flex flex-col items-center">
            <div className="w-14 h-14 rounded-full bg-[#18B7C9] text-white flex items-center justify-center mb-4 shadow-lg shadow-[#18B7C9]/30">
              <CheckCircle2 className="w-8 h-8" />
            </div>
            <p className="text-sm font-bold text-[#0B2A52]">{successMsg}</p>
            <p className="text-xs text-slate-500 mt-1">Redirecting to your dashboard...</p>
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
                Current Password
              </label>
              <div className="relative">
                <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type={showCurrent ? 'text' : 'password'}
                  disabled={submitting}
                  value={currentPassword}
                  onChange={(e) => {
                    setCurrentPassword(e.target.value);
                    if (errorMsg) setErrorMsg('');
                  }}
                  placeholder="Enter current password"
                  className="w-full pl-10 pr-12 py-3 bg-white border border-slate-200 rounded-xl text-sm font-medium text-[#0B2A52] placeholder:text-slate-400 focus:outline-none focus:border-[#18B7C9] focus:ring-2 focus:ring-[#18B7C9]/20"
                />
                <button
                  type="button"
                  onClick={() => setShowCurrent(!showCurrent)}
                  className="absolute right-3.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-[#0B2A52] p-1 cursor-pointer"
                >
                  {showCurrent ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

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
                  placeholder="Minimum 8 chars with A-Z, a-z, 0-9, symbol"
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
                <span>Update Password</span>
              )}
            </button>
          </form>
        )}
      </div>

      <div className="text-center text-xs text-slate-400 font-medium flex items-center justify-center gap-1.5">
        <ShieldCheck className="w-4 h-4" />
        <span>CampusHire Account Security</span>
      </div>
    </div>
  );
};

export default ChangePassword;
