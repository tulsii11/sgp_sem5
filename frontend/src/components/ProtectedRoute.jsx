import React from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { Loader2 } from 'lucide-react';
import Logo from './Logo';

/**
 * Reusable Route Guard for CampusHire:
 * - Prevents unauthenticated access to protected routes.
 * - Verifies authorization strictly against the database-backed `profile` (never user_metadata or localStorage).
 * - Enforces active account status and approved company status before granting access.
 *
 * @param {{ allowedRoles?: string[], children: React.ReactNode }} props
 */
const ProtectedRoute = ({ allowedRoles = [], allowPasswordChangePending = false, children }) => {
  const { user, session, profile, profileError, mustChangePassword, loading } = useAuth();
  const location = useLocation();

  // 1. Session & DB Profile Verification Loading Screen
  if (loading) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-[#F5F8FC] via-white to-[#EAF2FB] flex flex-col items-center justify-center p-6">
        <Logo size="md" variant="full" className="mb-6 justify-center" />
        <div className="flex items-center gap-3 text-slate-600 text-xs font-bold bg-white px-5 py-3 rounded-2xl shadow-sm border border-[#EAF2FB]">
          <Loader2 className="w-4 h-4 text-[#18B7C9] animate-spin" />
          <span>Verifying authentication session...</span>
        </div>
      </div>
    );
  }

  // 2. Unauthenticated or Missing/Inactive Database Profile Guard
  if (!user || !session || !profile || profile.account_status !== 'active') {
    return (
      <Navigate
        to="/login"
        state={{
          from: location,
          unauthorizedMessage: profileError || undefined
        }}
        replace
      />
    );
  }

  const verifiedRole = profile.role;

  // 3. Enforce Company Approval for Company Portal Routes
  if (verifiedRole === 'company') {
    if (!profile.company || profile.company.approval_status !== 'approved') {
      const msg = !profile.company
        ? 'Company profile not found. Please contact the TPO administrator.'
        : profile.company.approval_status === 'pending'
          ? 'Your company account is pending approval by the College Placement Cell.'
          : `Company account status is '${profile.company.approval_status}'. Access restricted.`;
      return <Navigate to="/login" replace state={{ unauthorizedMessage: msg }} />;
    }
  }

  // 4. Enforce forced password update when must_change_password is set
  const requiresPasswordUpdate = Boolean(mustChangePassword || profile.must_change_password);
  if (requiresPasswordUpdate && !allowPasswordChangePending) {
    return (
      <Navigate
        to="/change-password"
        state={{ from: location, mustChangePassword: true }}
        replace
      />
    );
  }

  // 5. Role-Based Access Guard
  if (allowedRoles.length > 0 && !allowedRoles.includes(verifiedRole)) {
    if (verifiedRole === 'student') {
      return <Navigate to="/dashboard" replace />;
    }
    if (verifiedRole === 'company') {
      return <Navigate to="/company" replace />;
    }
    if (verifiedRole === 'admin' || verifiedRole === 'tpo') {
      return <Navigate to="/admin" replace />;
    }
    return <Navigate to="/login" replace />;
  }

  return children;
};

export default ProtectedRoute;
