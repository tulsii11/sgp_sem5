import React from 'react';
import { Routes, Route, Navigate } from 'react-router-dom';
import MainLayout from '../layouts/MainLayout';
import Landing from '../pages/Landing';
import Login from '../pages/Login';
import SignUp from '../pages/SignUp';
import VerifyEmail from '../pages/VerifyEmail';
import ForgotPassword from '../pages/ForgotPassword';
import ResetPassword from '../pages/ResetPassword';
import ChangePassword from '../pages/ChangePassword';
import Dashboard from '../pages/Dashboard';
import ProtectedRoute from '../components/ProtectedRoute';

const AppRoutes = () => {
  return (
    <Routes>
      {/* Landing Page with MainLayout (Navbar + Footer) */}
      <Route
        path="/"
        element={
          <MainLayout>
            <Landing />
          </MainLayout>
        }
      />

      {/* Login Page */}
      <Route path="/login" element={<Login />} />

      {/* Sign Up Page */}
      <Route path="/signup" element={<SignUp />} />

      {/* Email Verification Callback */}
      <Route path="/verify-email" element={<VerifyEmail />} />

      {/* Password Recovery & Change Password Routes */}
      <Route path="/forgot-password" element={<ForgotPassword />} />
      <Route path="/reset-password" element={<ResetPassword />} />
      <Route
        path="/change-password"
        element={
          <ProtectedRoute allowPasswordChangePending>
            <ChangePassword />
          </ProtectedRoute>
        }
      />

      {/* Protected Student Dashboard Route */}
      <Route
        path="/dashboard"
        element={
          <ProtectedRoute allowedRoles={['student']}>
            <Dashboard defaultRole="student" />
          </ProtectedRoute>
        }
      />

      {/* ========================================================= */}
      {/* PROTECTED COMPANY PORTAL ROUTES                           */}
      {/* ========================================================= */}
      <Route
        path="/company"
        element={
          <ProtectedRoute allowedRoles={['company']}>
            <Dashboard defaultRole="company" defaultTab="company_overview" />
          </ProtectedRoute>
        }
      />
      <Route
        path="/company/profile"
        element={
          <ProtectedRoute allowedRoles={['company']}>
            <Dashboard defaultRole="company" defaultTab="company_profile" />
          </ProtectedRoute>
        }
      />
      <Route
        path="/company/jobs"
        element={
          <ProtectedRoute allowedRoles={['company']}>
            <Dashboard defaultRole="company" defaultTab="company_jobs" />
          </ProtectedRoute>
        }
      />
      <Route
        path="/company/jobs/new"
        element={
          <ProtectedRoute allowedRoles={['company']}>
            <Dashboard defaultRole="company" defaultTab="company_create_job" />
          </ProtectedRoute>
        }
      />
      <Route
        path="/company/applicants"
        element={
          <ProtectedRoute allowedRoles={['company']}>
            <Dashboard defaultRole="company" defaultTab="company_applicants" />
          </ProtectedRoute>
        }
      />

      {/* Protected TPO / Admin Panel Route */}
      <Route
        path="/admin"
        element={
          <ProtectedRoute allowedRoles={['admin', 'tpo']}>
            <Dashboard defaultRole="admin" />
          </ProtectedRoute>
        }
      />

      {/* Catch-All Fallback Redirect */}
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
};

export default AppRoutes;
