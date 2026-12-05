import React, { useState, useEffect, useRef, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import Logo from '../components/Logo';
import { useAuth } from '../context/AuthContext';
import {
  getStudentProfile,
  createStudentProfile,
  updateStudentProfile,
  predictPlacement,
  getMyNotifications
} from '../lib/api';
import Stage1Profile from '../components/ScrollStory/Stage1Profile';
import Stage2Potential from '../components/ScrollStory/Stage2Potential';
import Stage3Probability from '../components/ScrollStory/Stage3Probability';
import Stage4Gaps from '../components/ScrollStory/Stage4Gaps';
import Stage5Guided from '../components/ScrollStory/Stage5Guided';

// Company Portal Components
import CompanyOverviewTab from '../components/company/CompanyOverviewTab';
import CompanyProfileTab from '../components/company/CompanyProfileTab';
import CompanyJobsTab from '../components/company/CompanyJobsTab';
import CompanyJobForm from '../components/company/CompanyJobForm';
import CompanyApplicantsTab from '../components/company/CompanyApplicantsTab';

// Admin / TPO Portal Component
import AdminPortalViews from '../components/admin/AdminPortalViews';
import NotificationsCenter from '../components/common/NotificationsCenter';
import NotificationsFeedTab from '../components/common/NotificationsFeedTab';
import { formatNotificationTime, getNotificationBadge } from '../components/common/notificationMeta';

// Student Live Jobs & Ecosystem Components
import StudentJobsView from '../components/student/StudentJobsView';
import StudentEcosystemSection from '../components/student/StudentEcosystemSection';

// Services
import { companyService } from '../services/companyService';

import {
  LayoutDashboard,
  UserCheck,
  TrendingUp,
  Target,
  Briefcase,
  LogOut,
  Bell,
  CheckCircle2,
  AlertCircle,
  ChevronRight,
  Sparkles,
  ShieldCheck,
  Users,
  Plus,
  Building2,
  BarChart3,
  Megaphone,
  Settings,
  GraduationCap,
  Cpu,
  Compass,
  Pencil,
  Save,
  Loader2,
  KeyRound
} from 'lucide-react';

const resolvePortalRole = (roleValue) => {
  if (roleValue === 'company') return 'company';
  if (roleValue === 'admin' || roleValue === 'tpo') return 'admin';
  return 'student';
};

const getDefaultTabForRole = (portalRole, explicitTab) => {
  if (explicitTab) return explicitTab;
  if (portalRole === 'company') return 'company_overview';
  if (portalRole === 'admin') return 'admin_overview';
  return 'overview';
};

const Dashboard = ({ defaultRole, defaultTab }) => {
  const navigate = useNavigate();
  const { user: authUser, session, profile, signOut } = useAuth();

  const getInitials = (nameStr) => {
    if (!nameStr) return 'CP';
    const parts = nameStr.trim().split(/\s+/);
    if (parts.length >= 2) {
      return (parts[0][0] + parts[1][0]).toUpperCase();
    }
    return nameStr.slice(0, 2).toUpperCase();
  };

  // Derive active portal mode strictly from verified database profile or protected route role
  const verifiedPortalRole = resolvePortalRole(profile?.role || defaultRole);
  const [roleMode, setRoleMode] = useState(verifiedPortalRole);
  const [activeTab, setActiveTab] = useState(() => getDefaultTabForRole(verifiedPortalRole, defaultTab));

  useEffect(() => {
    const nextRole = resolvePortalRole(profile?.role || defaultRole);
    setRoleMode(nextRole);
    if (defaultTab) {
      setActiveTab(defaultTab);
    } else if (nextRole === 'company' && !activeTab.startsWith('company_')) {
      setActiveTab('company_overview');
    } else if (nextRole === 'admin' && !activeTab.startsWith('admin_')) {
      setActiveTab('admin_overview');
    }
  }, [profile?.role, defaultRole, defaultTab]);

  const [user, setUser] = useState(() => ({
    name: profile?.full_name || authUser?.user_metadata?.full_name || (verifiedPortalRole === 'admin' ? 'TPO Administrator' : verifiedPortalRole === 'company' ? 'Partner Recruiter' : 'Enrolled Student'),
    email: authUser?.email || '',
    department: authUser?.user_metadata?.department || (verifiedPortalRole === 'admin' ? 'Training & Placement Cell' : verifiedPortalRole === 'company' ? 'Talent Acquisition' : 'Engineering'),
    phone: '+91 98765 43210',
    rollNo: verifiedPortalRole === 'admin' ? 'ADM-TPO' : verifiedPortalRole === 'company' ? 'REC-2026' : 'STU-2026',
    batch: '2026 Batch',
    role: verifiedPortalRole
  }));

  useEffect(() => {
    if (profile || authUser) {
      const nextRole = resolvePortalRole(profile?.role || defaultRole);
      setUser(prev => ({
        ...prev,
        name: profile?.full_name || authUser?.user_metadata?.full_name || prev.name,
        email: authUser?.email || prev.email,
        role: nextRole
      }));
    }
  }, [profile, authUser, defaultRole]);

  // Company Portal Data State
  const [companyData, setCompanyData] = useState(null);
  const [selectedApplicantJobId, setSelectedApplicantJobId] = useState(null);

  const loadCompany = useCallback(async () => {
    if (roleMode !== 'company') return;
    try {
      const comp = await companyService.getAuthenticatedCompany();
      setCompanyData(comp);
    } catch (err) {
      console.error('Failed to resolve company data:', err);
    }
  }, [roleMode]);

  useEffect(() => {
    loadCompany();
  }, [loadCompany]);

  // Shared Live Notifications State (Bell, Sidebar Badge, Overview Card & Feed Tab)
  const [notifications, setNotifications] = useState([]);
  const unreadNotificationsCount = notifications.filter((n) => !n.is_read).length;

  const refreshNotifications = useCallback(async () => {
    if (!session?.access_token) return;
    try {
      const res = await getMyNotifications();
      setNotifications(Array.isArray(res?.notifications) ? res.notifications : []);
    } catch {
      // Best-effort refresh
    }
  }, [session?.access_token]);

  // Authenticated Student API & Prediction State
  const [studentData, setStudentData] = useState(null);
  const [isProfileLoading, setIsProfileLoading] = useState(true);
  const [profileFetchError, setProfileFetchError] = useState(null);
  const [predictionData, setPredictionData] = useState(null);
  const [isPredicting, setIsPredicting] = useState(false);
  const [dbStatus, setDbStatus] = useState(null);
  const lastFetchedTokenRef = useRef(null);

  // Student Academic Profile Form State (Creation & Editing)
  const [isEditingProfile, setIsEditingProfile] = useState(false);
  const [profileForm, setProfileForm] = useState({
    collegeName: '',
    degree: 'B.Tech',
    branch: '',
    graduationYear: 2026,
    cgpa: '',
    cgpaScale: 10.0
  });
  const [isSavingProfile, setIsSavingProfile] = useState(false);
  const [profileFormError, setProfileFormError] = useState('');
  const [profileFormSuccess, setProfileFormSuccess] = useState('');

  const fetchDashboardData = useCallback(async () => {
    if (roleMode !== 'student') {
      setIsProfileLoading(false);
      return;
    }

    if (!session?.access_token) {
      setDbStatus({
        saved: false,
        note: 'Not authenticated with Supabase session. Database sync disabled.'
      });
      setIsProfileLoading(false);
      return;
    }

    try {
      setIsProfileLoading(true);
      setProfileFetchError(null);

      // 1. Fetch student profile via authenticated Express API
      let fetchedProfile = null;
      try {
        const profileRes = await getStudentProfile();
        if (profileRes?.student) {
          fetchedProfile = {
            ...profileRes.student,
            hasAcademicProfile: Boolean(profileRes.hasAcademicProfile ?? true),
            fromDatabase: Boolean(profileRes.fromDatabase ?? true)
          };
          setStudentData(fetchedProfile);
          setProfileForm({
            collegeName: fetchedProfile.collegeName || fetchedProfile.university || '',
            degree: fetchedProfile.degree || 'B.Tech',
            branch: fetchedProfile.branch || '',
            graduationYear: fetchedProfile.graduationYear || 2026,
            cgpa: fetchedProfile.cgpa !== null && fetchedProfile.cgpa !== undefined ? fetchedProfile.cgpa : '',
            cgpaScale: fetchedProfile.cgpaScale || 10.0
          });
        } else {
          setStudentData({ hasAcademicProfile: false, fromDatabase: false });
        }
      } catch (err) {
        console.warn('Authenticated profile fetch notice:', err.message);
        setProfileFetchError(err.message || 'Unable to retrieve academic profile.');
      } finally {
        setIsProfileLoading(false);
      }

      // 2. Fetch or recalculate placement prediction
      setIsPredicting(true);
      const payload = {
        cgpa: fetchedProfile?.cgpa ?? 8.5,
        techSkills: fetchedProfile?.skills?.length ? fetchedProfile.skills : ['React.js', 'Node.js', 'Python'],
        projectsCount: fetchedProfile?.projectsCount ?? 0,
        internshipsCount: fetchedProfile?.internshipsCount ?? 0
      };

      const predRes = await predictPlacement(payload);
      if (predRes?.prediction) {
        setPredictionData(predRes.prediction);
      }
      setDbStatus({
        saved: Boolean(predRes?.databaseSaved),
        note: predRes?.databaseNote || (predRes?.databaseSaved ? 'Verified & saved to placement_predictions' : 'In-memory estimate')
      });
    } catch (err) {
      console.error('Placement API error:', err);
      setDbStatus({
        saved: false,
        note: err.message || 'Failed to connect to prediction engine'
      });
    } finally {
      setIsPredicting(false);
    }
  }, [roleMode, session?.access_token]);

  useEffect(() => {
    if (profile?.role !== 'student' || roleMode !== 'student') {
      setIsProfileLoading(false);
      return;
    }

    if (session?.access_token) {
      if (lastFetchedTokenRef.current !== session.access_token) {
        lastFetchedTokenRef.current = session.access_token;
        fetchDashboardData();
      }
    } else {
      lastFetchedTokenRef.current = null;
      setIsProfileLoading(false);
    }
  }, [roleMode, session?.access_token, fetchDashboardData]);

  const handleRecalculate = () => {
    fetchDashboardData();
  };

  // Handle Save / Update Student Academic Profile Submission
  const handleSaveAcademicProfile = async (e) => {
    e.preventDefault();
    setProfileFormError('');
    setProfileFormSuccess('');

    if (!profileForm.collegeName.trim()) {
      setProfileFormError('College or University name is required.');
      return;
    }
    if (!profileForm.degree.trim()) {
      setProfileFormError('Degree program is required (e.g. B.Tech, MCA).');
      return;
    }
    if (!profileForm.branch.trim()) {
      setProfileFormError('Branch or Department is required.');
      return;
    }
    const gradYearNum = parseInt(profileForm.graduationYear, 10);
    if (isNaN(gradYearNum) || gradYearNum < 2000 || gradYearNum > 2100) {
      setProfileFormError('Graduation year must be between 2000 and 2100.');
      return;
    }
    const cgpaNum = parseFloat(profileForm.cgpa);
    const scaleNum = parseFloat(profileForm.cgpaScale) || 10.0;
    if (isNaN(cgpaNum) || cgpaNum < 0 || cgpaNum > scaleNum) {
      setProfileFormError(`Cumulative CGPA must be a valid number between 0.0 and ${scaleNum}.`);
      return;
    }

    setIsSavingProfile(true);

    try {
      const payload = {
        collegeName: profileForm.collegeName.trim(),
        degree: profileForm.degree.trim(),
        branch: profileForm.branch.trim(),
        graduationYear: gradYearNum,
        cgpa: cgpaNum,
        cgpaScale: scaleNum
      };

      const shouldUpdate = Boolean(studentData?.id || studentData?.hasAcademicProfile);
      let res = shouldUpdate
        ? await updateStudentProfile(payload)
        : await createStudentProfile(payload);

      if (!res?.success && res?.status === 409) {
        res = await updateStudentProfile(payload);
      }

      if (res?.success) {
        setProfileFormSuccess(res.message || 'Academic profile saved successfully!');
        setIsEditingProfile(false);
        await fetchDashboardData();
      } else {
        setProfileFormError(res?.error || 'Failed to save academic profile.');
      }
    } catch (err) {
      setProfileFormError(err.message || 'Error communicating with server.');
    } finally {
      setIsSavingProfile(false);
    }
  };

  const navButtonClass = (tabKey) =>
    `w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-xs font-semibold transition-all cursor-pointer ${activeTab === tabKey
      ? 'bg-[#18B7C9] text-[#0B2A52] font-extrabold shadow-md'
      : 'text-slate-300 hover:bg-white/10 hover:text-white'
    }`;

  return (
    <div className="min-h-screen bg-[#F5F8FC] flex flex-col md:flex-row select-none">

      {/* SIDEBAR NAVIGATION */}
      <aside className="w-full md:w-64 bg-[#071D3A] text-white flex flex-col justify-between shrink-0 p-5 border-r border-[#0B2A52]">
        <div>
          {/* Logo */}
          <div className="pb-5 border-b border-white/10 flex items-center justify-between">
            <Logo size="md" variant="full" light={true} />
          </div>

          {/* User / Company / Admin Profile Mini Badge */}
          <div className="mt-5 p-3.5 rounded-2xl bg-white/5 border border-white/10 flex items-center gap-3">
            <div className={`w-10 h-10 rounded-xl text-white flex items-center justify-center font-bold text-sm shadow-md ${roleMode === 'company' || roleMode === 'admin' ? 'bg-[#18B7C9]' : 'bg-[#3B82D0]'
              }`}>
              {roleMode === 'company'
                ? <Building2 className="w-5 h-5 text-[#0B2A52]" />
                : roleMode === 'admin'
                  ? <ShieldCheck className="w-5 h-5 text-[#0B2A52]" />
                  : getInitials(user.name)}
            </div>
            <div className="overflow-hidden">
              <h4 className="text-xs font-bold text-white truncate">
                {roleMode === 'company'
                  ? (companyData?.companyProfile?.company_name || profile?.company?.company_name || user.name)
                  : user.name}
              </h4>
              <p className="text-[10px] text-slate-300 truncate">
                {roleMode === 'company'
                  ? 'Campus Recruiter • Verified'
                  : roleMode === 'admin'
                    ? 'Placement Director • Admin'
                    : `${studentData?.branch || user.department || 'Student'} • ${studentData?.graduationYear ? `${studentData.graduationYear} Batch` : "Batch '26"}`}
              </p>
            </div>
          </div>

          {/* Nav Items */}
          <nav className="mt-6 space-y-1">
            {roleMode === 'company' ? (
              /* COMPANY PORTAL NAV ITEMS */
              <>
                <button onClick={() => setActiveTab('company_overview')} className={navButtonClass('company_overview')}>
                  <LayoutDashboard className="w-4 h-4" />
                  <span>Company Overview</span>
                </button>
                <button onClick={() => setActiveTab('company_profile')} className={navButtonClass('company_profile')}>
                  <Building2 className="w-4 h-4" />
                  <span>Company Profile</span>
                </button>
                <button onClick={() => setActiveTab('company_jobs')} className={navButtonClass('company_jobs')}>
                  <Briefcase className="w-4 h-4" />
                  <span>My Job Openings</span>
                </button>
                <button onClick={() => setActiveTab('company_create_job')} className={navButtonClass('company_create_job')}>
                  <Plus className="w-4 h-4" />
                  <span>Post New Opening</span>
                </button>
                <button
                  onClick={() => {
                    setSelectedApplicantJobId(null);
                    setActiveTab('company_applicants');
                  }}
                  className={navButtonClass('company_applicants')}
                >
                  <Users className="w-4 h-4" />
                  <span>Candidate Applicants</span>
                </button>
                <button onClick={() => setActiveTab('company_notifications')} className={navButtonClass('company_notifications')}>
                  <Bell className="w-4 h-4" />
                  <span className="flex-1 text-left">Notifications</span>
                  {unreadNotificationsCount > 0 && (
                    <span className="px-1.5 py-0.5 rounded-full bg-[#0B2A52] text-white text-[10px] font-extrabold">
                      {unreadNotificationsCount}
                    </span>
                  )}
                </button>
              </>
            ) : roleMode === 'admin' ? (
              /* ADMIN PANEL NAV ITEMS */
              <>
                <button onClick={() => setActiveTab('admin_overview')} className={navButtonClass('admin_overview')}>
                  <LayoutDashboard className="w-4 h-4" />
                  <span>Admin Overview</span>
                </button>
                <button onClick={() => setActiveTab('admin_companies')} className={navButtonClass('admin_companies')}>
                  <ShieldCheck className="w-4 h-4" />
                  <span>Companies &amp; Reports</span>
                </button>
                <button onClick={() => setActiveTab('admin_students')} className={navButtonClass('admin_students')}>
                  <Users className="w-4 h-4" />
                  <span>Student Roster</span>
                </button>
                <button onClick={() => setActiveTab('admin_drives')} className={navButtonClass('admin_drives')}>
                  <Building2 className="w-4 h-4" />
                  <span>Drive Manager</span>
                </button>
                <button onClick={() => setActiveTab('admin_analytics')} className={navButtonClass('admin_analytics')}>
                  <BarChart3 className="w-4 h-4" />
                  <span>Placement Analytics</span>
                </button>
                <button onClick={() => setActiveTab('admin_notices')} className={navButtonClass('admin_notices')}>
                  <Megaphone className="w-4 h-4" />
                  <span>Broadcast Notices</span>
                </button>
                <button onClick={() => setActiveTab('admin_settings')} className={navButtonClass('admin_settings')}>
                  <Settings className="w-4 h-4" />
                  <span>Cell Settings</span>
                </button>
              </>
            ) : (
              /* STUDENT PORTAL NAV ITEMS */
              <>
                <button onClick={() => setActiveTab('overview')} className={navButtonClass('overview')}>
                  <LayoutDashboard className="w-4 h-4" />
                  <span>Dashboard Overview</span>
                </button>
                <button onClick={() => setActiveTab('profile')} className={navButtonClass('profile')}>
                  <UserCheck className="w-4 h-4" />
                  <span>Profile & Resume Upload</span>
                </button>
                <button onClick={() => setActiveTab('stage1_profile')} className={navButtonClass('stage1_profile')}>
                  <GraduationCap className="w-4 h-4" />
                  <span>Stage 1 — Profile Matrix</span>
                </button>
                <button onClick={() => setActiveTab('stage2_potential')} className={navButtonClass('stage2_potential')}>
                  <Cpu className="w-4 h-4" />
                  <span>Stage 2 — AI Potential</span>
                </button>
                <button onClick={() => setActiveTab('prediction')} className={navButtonClass('prediction')}>
                  <TrendingUp className="w-4 h-4" />
                  <span>Stage 3 — ML Prediction</span>
                </button>
                <button onClick={() => setActiveTab('gaps')} className={navButtonClass('gaps')}>
                  <Target className="w-4 h-4" />
                  <span>Stage 4 — Skill Gap Matrix</span>
                </button>
                <button onClick={() => setActiveTab('stage5_guided')} className={navButtonClass('stage5_guided')}>
                  <Compass className="w-4 h-4" />
                  <span>Stage 5 — AI Roadmap</span>
                </button>
                <button onClick={() => setActiveTab('jobs')} className={navButtonClass('jobs')}>
                  <Briefcase className="w-4 h-4" />
                  <span>Campus Job Drives</span>
                </button>
                <button onClick={() => setActiveTab('notifications')} className={navButtonClass('notifications')}>
                  <Bell className="w-4 h-4" />
                  <span className="flex-1 text-left">Notifications &amp; Alerts</span>
                  {unreadNotificationsCount > 0 && (
                    <span className="px-1.5 py-0.5 rounded-full bg-[#0B2A52] text-white text-[10px] font-extrabold">
                      {unreadNotificationsCount}
                    </span>
                  )}
                </button>
              </>
            )}
          </nav>
        </div>

        {/* Account Actions & Logout CTA */}
        <div className="pt-6 border-t border-white/10 space-y-1.5">
          <button
            onClick={() => navigate('/change-password')}
            className="w-full flex items-center gap-2 px-3 py-2 text-xs font-semibold text-slate-300 hover:text-white hover:bg-white/10 rounded-xl transition-all cursor-pointer"
          >
            <KeyRound className="w-4 h-4 text-[#18B7C9]" />
            <span>Change Password</span>
          </button>
          <button
            onClick={async () => {
              await signOut();
              navigate('/login');
            }}
            className="w-full flex items-center gap-2 px-3 py-2 text-xs font-semibold text-slate-300 hover:text-white hover:bg-white/10 rounded-xl transition-all cursor-pointer"
          >
            <LogOut className="w-4 h-4 text-[#18B7C9]" />
            <span>Sign Out</span>
          </button>
        </div>
      </aside>

      {/* MAIN CONTENT AREA */}
      <main className="flex-1 p-6 md:p-10 overflow-y-auto bg-gradient-to-b from-[#F5F8FC] via-[#EAF2FB] to-[#DEECF9] relative">

        {/* Background Subtle Decor */}
        <div className="absolute top-16 left-10 pointer-events-none opacity-20 hidden md:grid grid-cols-6 gap-2.5 z-0">
          {[...Array(30)].map((_, i) => (
            <div key={i} className="w-1.5 h-1.5 rounded-full bg-[#18B7C9]" />
          ))}
        </div>

        <div className="relative z-10 max-w-7xl mx-auto space-y-6">
          {/* Top Header Bar */}
          <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 pb-6 border-b border-[#EAF2FB]">
            <div>
              <div className="flex items-center gap-2">
                <span className="text-xs font-bold text-[#18B7C9] uppercase tracking-wider">
                  {roleMode === 'company'
                    ? 'Company Recruiter Workspace'
                    : roleMode === 'admin'
                      ? 'University Placement Control Center'
                      : 'Student Placement Platform'}
                </span>
                <span className="px-2.5 py-0.5 rounded-full text-[10px] font-extrabold bg-[#0B2A52] text-white flex items-center gap-1">
                  {roleMode === 'company' ? (
                    <>
                      <Building2 className="w-3 h-3 text-[#18B7C9]" />
                      <span>COMPANY PORTAL</span>
                    </>
                  ) : roleMode === 'admin' ? (
                    <>
                      <ShieldCheck className="w-3 h-3 text-[#18B7C9]" />
                      <span>ADMIN PANEL</span>
                    </>
                  ) : (
                    <>
                      <GraduationCap className="w-3 h-3 text-[#18B7C9]" />
                      <span>STUDENT PORTAL</span>
                    </>
                  )}
                </span>
              </div>
              <h1 className="text-2xl md:text-3xl font-extrabold text-[#0B2A52] tracking-tight mt-0.5">
                {roleMode === 'company' ? (
                  <>
                    {activeTab === 'company_overview' && 'Recruiter Overview'}
                    {activeTab === 'company_profile' && 'Company Profile & Branding'}
                    {activeTab === 'company_jobs' && 'My Campus Job Postings'}
                    {activeTab === 'company_create_job' && 'Post New Campus Drive'}
                    {activeTab === 'company_applicants' && 'Candidate Applicants Pipeline'}
                    {activeTab === 'company_notifications' && 'Notifications & Alerts'}
                  </>
                ) : roleMode === 'admin' ? (
                  <>
                    {activeTab === 'admin_overview' && 'TPO Admin Overview'}
                    {activeTab === 'admin_companies' && 'Company Approvals & Placements'}
                    {activeTab === 'admin_students' && 'Student Roster & Verification'}
                    {activeTab === 'admin_drives' && 'Campus Drive Management'}
                    {activeTab === 'admin_analytics' && 'Placement Performance Analytics'}
                    {activeTab === 'admin_notices' && 'Broadcast Announcement Board'}
                    {activeTab === 'admin_settings' && 'Placement Cell Settings'}
                  </>
                ) : (
                  <>
                    {activeTab === 'overview' && `Welcome back, ${user.name}`}
                    {activeTab === 'profile' && 'Student Placement Profile'}
                    {activeTab === 'jobs' && 'Campus Placement Drives'}
                    {activeTab === 'stage1_profile' && 'Stage 1 — Academic Profile Matrix'}
                    {activeTab === 'stage2_potential' && 'Stage 2 — AI Placement Potential'}
                    {activeTab === 'prediction' && 'Stage 3 — ML Placement Probability'}
                    {activeTab === 'gaps' && 'Stage 4 — Skill Gap Analysis'}
                    {activeTab === 'stage5_guided' && 'Stage 5 — AI Learning Roadmap'}
                    {activeTab === 'notifications' && 'Notifications & Campus Announcements'}
                  </>
                )}
              </h1>
            </div>

            <div className="flex items-center gap-3">
              {roleMode === 'company' && activeTab !== 'company_create_job' && (
                <button
                  onClick={() => setActiveTab('company_create_job')}
                  className="px-4 py-2 bg-[#18B7C9] text-white text-xs font-extrabold rounded-xl shadow-md hover:bg-[#159FB0] transition-colors flex items-center gap-1.5 cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                  <span>Post New Opening</span>
                </button>
              )}

              {roleMode === 'admin' && (
                <button
                  onClick={() => setActiveTab(activeTab === 'admin_companies' ? 'admin_drives' : 'admin_companies')}
                  className="px-4 py-2 bg-[#18B7C9] text-white text-xs font-bold rounded-xl shadow-md hover:bg-[#159FB0] transition-colors flex items-center gap-1.5 cursor-pointer"
                >
                  <ShieldCheck className="w-4 h-4" />
                  <span>{activeTab === 'admin_companies' ? 'Manage Drives' : 'Company Approvals'}</span>
                </button>
              )}

              <NotificationsCenter
                accessToken={session?.access_token || null}
                notifications={notifications}
                onNotificationsSync={setNotifications}
                onOpenFeedTab={
                  roleMode === 'admin'
                    ? () => setActiveTab('admin_notices')
                    : () => setActiveTab(roleMode === 'company' ? 'company_notifications' : 'notifications')
                }
              />
            </div>
          </div>

          {/* ========================================================== */}
          {/* COMPANY PORTAL VIEWS                                       */}
          {/* ========================================================== */}
          {roleMode === 'company' && (
            <div className="mt-4">
              {activeTab === 'company_overview' && (
                <CompanyOverviewTab
                  company={companyData}
                  onNavigateTab={(tab) => setActiveTab(tab)}
                  onSelectJobForApplicants={(jId) => setSelectedApplicantJobId(jId)}
                />
              )}

              {activeTab === 'company_profile' && <CompanyProfileTab onProfileUpdated={loadCompany} />}

              {activeTab === 'company_jobs' && (
                <CompanyJobsTab
                  companyId={companyData?.companyId}
                  onNavigateToApplicants={(jId) => {
                    setSelectedApplicantJobId(jId);
                    setActiveTab('company_applicants');
                  }}
                  onPostNewClick={() => setActiveTab('company_create_job')}
                />
              )}

              {activeTab === 'company_create_job' && (
                <CompanyJobForm
                  companyId={companyData?.companyId}
                  onSuccess={() => setActiveTab('company_jobs')}
                  onCancel={() => setActiveTab('company_jobs')}
                />
              )}

              {activeTab === 'company_applicants' && (
                <CompanyApplicantsTab
                  companyId={companyData?.companyId}
                  initialJobFilter={selectedApplicantJobId}
                />
              )}

              {activeTab === 'company_notifications' && (
                <NotificationsFeedTab notifications={notifications} onRefresh={refreshNotifications} />
              )}
            </div>
          )}

          {/* ========================================================== */}
          {/* ADMIN PORTAL VIEWS (LIVE EXPRESS APIs)                     */}
          {/* ========================================================== */}
          {roleMode === 'admin' && (
            <AdminPortalViews activeTab={activeTab} onNavigateTab={setActiveTab} />
          )}

          {/* ========================================================== */}
          {/* STUDENT PORTAL VIEWS                                       */}
          {/* ========================================================== */}
          {roleMode === 'student' && (
            <div className="mt-4">
              {/* OVERVIEW */}
              {activeTab === 'overview' && (
                <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.3 }}>
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                    {/* Card 1: Profile Completion */}
                    <div className="bg-white rounded-3xl p-6 border border-[#EAF2FB] shadow-xs flex flex-col justify-between">
                      <div>
                        <div className="flex items-center justify-between mb-4">
                          <span className="text-xs font-bold text-slate-400 uppercase tracking-wider">Profile Status</span>
                          <span className="px-2.5 py-1 rounded-full text-xs font-bold bg-[#EAF2FB] text-[#18B7C9]">
                            {studentData?.profileCompletion || (studentData?.hasAcademicProfile ? 85 : 25)}% Complete
                          </span>
                        </div>
                        <h3 className="text-lg font-bold text-[#0B2A52]">Profile Completion</h3>
                        <p className="text-xs text-slate-500 mt-1">
                          {studentData?.hasAcademicProfile
                            ? 'Upload your latest resume & certifications to reach 100% score.'
                            : 'Complete your academic profile to sync with placement drives & predictions.'}
                        </p>

                        <div className="mt-4 w-full h-2.5 bg-[#EAF2FB] rounded-full overflow-hidden">
                          <div
                            className="h-full bg-[#18B7C9] rounded-full transition-all"
                            style={{ width: `${studentData?.profileCompletion || (studentData?.hasAcademicProfile ? 85 : 25)}%` }}
                          />
                        </div>
                      </div>

                      <button
                        onClick={() => setActiveTab('profile')}
                        className="mt-5 inline-flex items-center gap-1 text-xs font-bold text-[#0B2A52] hover:text-[#18B7C9] transition-colors cursor-pointer"
                      >
                        <span>{studentData?.hasAcademicProfile ? 'Edit Student Profile' : 'Complete Academic Profile'}</span>
                        <ChevronRight className="w-4 h-4" />
                      </button>
                    </div>

                    {/* Card 2: Placement Score */}
                    <div className="bg-gradient-to-br from-[#0B2A52] to-[#071D3A] text-white rounded-3xl p-6 shadow-md border border-[#0B2A52] flex flex-col justify-between relative overflow-hidden">
                      <div>
                        <div className="flex items-center justify-between mb-3">
                          <span className="text-xs font-bold text-[#18B7C9] uppercase tracking-wider">Placement Score</span>
                          <Sparkles className="w-4 h-4 text-[#18B7C9]" />
                        </div>

                        <div className="flex items-baseline gap-2">
                          <span className="text-4xl font-extrabold text-white">
                            {predictionData?.placementProbability || '88%'}
                          </span>
                          <span className="text-xs font-bold text-[#18B7C9]">Hiring Likelihood</span>
                        </div>

                        <p className="text-xs text-slate-300 mt-2">
                          {predictionData?.readinessLevel || 'High Probability for Tier-1 Product Companies.'}
                        </p>
                      </div>

                      <button
                        onClick={() => setActiveTab('prediction')}
                        className="mt-5 inline-flex items-center gap-1 text-xs font-bold text-[#18B7C9] hover:text-white transition-colors cursor-pointer"
                      >
                        <span>View Prediction Engine</span>
                        <ChevronRight className="w-4 h-4" />
                      </button>
                    </div>

                    {/* Card 3: Next Step / Drives */}
                    <div className="bg-white rounded-3xl p-6 border border-[#EAF2FB] shadow-xs flex flex-col justify-between">
                      <div>
                        <div className="flex items-center justify-between mb-4">
                          <span className="text-xs font-bold text-slate-400 uppercase tracking-wider">Next Step</span>
                          <Target className="w-4 h-4 text-[#0B2A52]" />
                        </div>
                        <h3 className="text-lg font-bold text-[#0B2A52]">System Design & Drives</h3>
                        <p className="text-xs text-slate-500 mt-1">
                          Review your skill gaps and apply to active campus recruitment drives.
                        </p>
                      </div>

                      <div className="mt-5 flex items-center justify-between gap-2">
                        <button
                          onClick={() => setActiveTab('gaps')}
                          className="inline-flex items-center gap-1 text-xs font-bold text-[#0B2A52] hover:text-[#18B7C9] transition-colors cursor-pointer"
                        >
                          <span>Open Gap Matrix</span>
                          <ChevronRight className="w-4 h-4" />
                        </button>
                        <button
                          onClick={() => setActiveTab('jobs')}
                          className="text-xs text-[#18B7C9] font-bold hover:underline cursor-pointer"
                        >
                          Browse Jobs &rarr;
                        </button>
                      </div>
                    </div>
                  </div>

                  {/* Recent Announcements & Notifications Card */}
                  <div className="mt-6 bg-white rounded-3xl p-6 border border-[#EAF2FB] shadow-xs space-y-4">
                    <div className="flex items-center justify-between gap-3">
                      <div className="flex items-center gap-2">
                        <Megaphone className="w-4 h-4 text-[#18B7C9]" />
                        <h3 className="text-base font-extrabold text-[#0B2A52]">
                          Recent Announcements &amp; Alerts ({notifications.length})
                        </h3>
                      </div>
                      <button
                        onClick={() => setActiveTab('notifications')}
                        className="text-xs font-bold text-[#18B7C9] hover:underline cursor-pointer"
                      >
                        Open Notification Feed &rarr;
                      </button>
                    </div>

                    {notifications.length === 0 ? (
                      <p className="text-xs text-slate-400">
                        No announcements or alerts yet. New TPO notices, interview invites, and status updates will appear here.
                      </p>
                    ) : (
                      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                        {notifications.slice(0, 3).map((n) => {
                          const badge = getNotificationBadge(n.notification_type);
                          return (
                            <div
                              key={n.id}
                              onClick={() => setActiveTab('notifications')}
                              className={`p-4 rounded-2xl border cursor-pointer transition-all hover:shadow-xs space-y-1.5 ${
                                n.is_read ? 'bg-[#F5F8FC]/60 border-[#EAF2FB]' : 'bg-[#F5F8FC] border-[#18B7C9]/40'
                              }`}
                            >
                              <div className="flex items-center justify-between gap-2">
                                <span className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold capitalize ${badge.style}`}>
                                  {badge.label}
                                </span>
                                <span className="text-[10px] text-slate-400 font-medium">
                                  {formatNotificationTime(n.created_at)}
                                </span>
                              </div>
                              <h4 className="text-xs font-extrabold text-[#0B2A52]">{n.title}</h4>
                              <p className="text-[11px] text-slate-600 leading-relaxed whitespace-pre-line break-words">
                                {n.message}
                              </p>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                </motion.div>
              )}

              {/* PROFILE & RESUME UPLOAD TAB (Phase 1 DB CRUD + Resume ATS UI) */}
              {activeTab === 'profile' && (
                <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.3 }} className="space-y-8">
                  <div className="bg-white rounded-3xl p-8 border border-[#EAF2FB] shadow-xs">
                    {/* Top Bar */}
                    <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-6 pb-6 border-b border-[#EAF2FB]">
                      <div className="flex items-center gap-4">
                        <div className="w-16 h-16 rounded-2xl bg-[#18B7C9] text-white font-extrabold text-2xl flex items-center justify-center shadow-md">
                          {getInitials(user.name)}
                        </div>
                        <div>
                          <h2 className="text-xl font-extrabold text-[#0B2A52]">{user.name}</h2>
                          <p className="text-xs text-slate-500 font-medium">
                            {studentData?.hasAcademicProfile
                              ? `${studentData.degree || 'B.Tech'} in ${studentData.branch || 'Engineering'} • ${studentData.graduationYear ? `${studentData.graduationYear} Batch` : ''}`
                              : 'Academic Profile Registration Required'}
                          </p>
                          <div className="flex items-center gap-2 mt-2">
                            {studentData?.hasAcademicProfile ? (
                              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
                                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                                <span>Verified in student_profiles DB</span>
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-amber-50 text-amber-800 border border-amber-200">
                                <AlertCircle className="w-3.5 h-3.5 text-amber-600" />
                                <span>Academic Profile Incomplete (DB Record Pending)</span>
                              </span>
                            )}
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center gap-3">
                        <div className="bg-[#F5F8FC] p-4 rounded-2xl border border-[#EAF2FB] text-right">
                          <span className="text-xs font-bold text-slate-500">Cumulative CGPA</span>
                          <p className="text-2xl font-extrabold text-[#0B2A52]">
                            {studentData?.cgpa ? `${studentData.cgpa} / ${studentData.cgpaScale || 10.0}` : 'Not Registered'}
                          </p>
                        </div>

                        {studentData?.hasAcademicProfile && !isEditingProfile && (
                          <button
                            type="button"
                            onClick={() => {
                              setIsEditingProfile(true);
                              setProfileFormError('');
                              setProfileFormSuccess('');
                            }}
                            className="px-4 py-3 bg-[#0B2A52] hover:bg-[#071D3A] text-white text-xs font-bold rounded-2xl transition-all shadow-md flex items-center gap-1.5 cursor-pointer"
                          >
                            <Pencil className="w-3.5 h-3.5 text-[#18B7C9]" />
                            <span>Edit Profile</span>
                          </button>
                        )}
                      </div>
                    </div>

                    {/* Profile Body */}
                    {isProfileLoading ? (
                      <div className="py-16 text-center">
                        <Loader2 className="w-8 h-8 text-[#18B7C9] animate-spin mx-auto mb-3" />
                        <p className="text-xs font-bold text-slate-500">Loading student academic credentials from database...</p>
                      </div>
                    ) : profileFetchError ? (
                      <div className="my-6 p-4 bg-red-50 border border-red-200 rounded-2xl flex items-center justify-between text-xs text-red-700">
                        <div className="flex items-center gap-2">
                          <AlertCircle className="w-4 h-4 text-red-500 shrink-0" />
                          <span className="font-semibold">{profileFetchError}</span>
                        </div>
                        <button
                          onClick={() => fetchDashboardData()}
                          className="px-3 py-1 bg-red-600 text-white font-bold rounded-lg hover:bg-red-700 transition-colors cursor-pointer"
                        >
                          Retry
                        </button>
                      </div>
                    ) : (!studentData?.hasAcademicProfile || !studentData?.collegeName || isEditingProfile) ? (
                      <div className="mt-6 pt-2">
                        <div className="mb-6 p-4 rounded-2xl bg-[#F5F8FC] border border-[#EAF2FB]">
                          <h3 className="text-sm font-extrabold text-[#0B2A52]">
                            {isEditingProfile ? 'Update Academic Information' : 'Register Your Academic Profile'}
                          </h3>
                          <p className="text-xs text-slate-500 mt-0.5">
                            Fill in your university and performance marks. Saving persists directly to the <span className="font-bold text-[#0B2A52]">student_profiles</span> table in Supabase and unlocks persistent placement prediction scores.
                          </p>
                        </div>

                        {profileFormError && (
                          <div className="mb-4 p-3.5 bg-red-50 border border-red-200 rounded-2xl flex items-center gap-2 text-xs text-red-700 font-semibold">
                            <AlertCircle className="w-4 h-4 text-red-500 shrink-0" />
                            <span>{profileFormError}</span>
                          </div>
                        )}

                        {profileFormSuccess && (
                          <div className="mb-4 p-3.5 bg-emerald-50 border border-emerald-200 rounded-2xl flex items-center gap-2 text-xs text-emerald-700 font-semibold">
                            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                            <span>{profileFormSuccess}</span>
                          </div>
                        )}

                        <form onSubmit={handleSaveAcademicProfile} className="space-y-4">
                          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                            <div>
                              <label className="block text-xs font-bold text-[#0B2A52] mb-1.5">
                                College / University Name <span className="text-red-500">*</span>
                              </label>
                              <input
                                type="text"
                                required
                                value={profileForm.collegeName}
                                onChange={(e) => setProfileForm({ ...profileForm, collegeName: e.target.value })}
                                placeholder="e.g. SGP Institute of Engineering & Technology"
                                className="w-full px-4 py-2.5 bg-[#F5F8FC] border border-[#EAF2FB] rounded-xl text-xs font-semibold text-[#0B2A52] placeholder-slate-400 focus:outline-none focus:border-[#18B7C9] focus:bg-white transition-all"
                              />
                            </div>

                            <div>
                              <label className="block text-xs font-bold text-[#0B2A52] mb-1.5">
                                Degree Program <span className="text-red-500">*</span>
                              </label>
                              <select
                                value={profileForm.degree}
                                onChange={(e) => setProfileForm({ ...profileForm, degree: e.target.value })}
                                className="w-full px-4 py-2.5 bg-[#F5F8FC] border border-[#EAF2FB] rounded-xl text-xs font-semibold text-[#0B2A52] focus:outline-none focus:border-[#18B7C9] focus:bg-white transition-all"
                              >
                                <option value="B.Tech">B.Tech (Bachelor of Technology)</option>
                                <option value="B.E.">B.E. (Bachelor of Engineering)</option>
                                <option value="BCA">BCA (Bachelor of Computer Applications)</option>
                                <option value="MCA">MCA (Master of Computer Applications)</option>
                                <option value="M.Tech">M.Tech (Master of Technology)</option>
                                <option value="B.Sc CS/IT">B.Sc Computer Science / IT</option>
                                <option value="Diploma Engineering">Diploma in Engineering</option>
                              </select>
                            </div>

                            <div>
                              <label className="block text-xs font-bold text-[#0B2A52] mb-1.5">
                                Branch / Discipline <span className="text-red-500">*</span>
                              </label>
                              <input
                                type="text"
                                required
                                value={profileForm.branch}
                                onChange={(e) => setProfileForm({ ...profileForm, branch: e.target.value })}
                                placeholder="e.g. Computer Science & Engineering"
                                className="w-full px-4 py-2.5 bg-[#F5F8FC] border border-[#EAF2FB] rounded-xl text-xs font-semibold text-[#0B2A52] placeholder-slate-400 focus:outline-none focus:border-[#18B7C9] focus:bg-white transition-all"
                              />
                            </div>

                            <div>
                              <label className="block text-xs font-bold text-[#0B2A52] mb-1.5">
                                Graduation Year <span className="text-red-500">*</span>
                              </label>
                              <input
                                type="number"
                                required
                                min="2000"
                                max="2100"
                                value={profileForm.graduationYear}
                                onChange={(e) => setProfileForm({ ...profileForm, graduationYear: e.target.value })}
                                placeholder="2026"
                                className="w-full px-4 py-2.5 bg-[#F5F8FC] border border-[#EAF2FB] rounded-xl text-xs font-semibold text-[#0B2A52] placeholder-slate-400 focus:outline-none focus:border-[#18B7C9] focus:bg-white transition-all"
                              />
                            </div>

                            <div>
                              <label className="block text-xs font-bold text-[#0B2A52] mb-1.5">
                                Cumulative CGPA <span className="text-red-500">*</span>
                              </label>
                              <input
                                type="number"
                                step="0.01"
                                min="0"
                                max={profileForm.cgpaScale || 10.0}
                                required
                                value={profileForm.cgpa}
                                onChange={(e) => setProfileForm({ ...profileForm, cgpa: e.target.value })}
                                placeholder="e.g. 8.65"
                                className="w-full px-4 py-2.5 bg-[#F5F8FC] border border-[#EAF2FB] rounded-xl text-xs font-semibold text-[#0B2A52] placeholder-slate-400 focus:outline-none focus:border-[#18B7C9] focus:bg-white transition-all"
                              />
                            </div>

                            <div>
                              <label className="block text-xs font-bold text-[#0B2A52] mb-1.5">
                                CGPA Scale (Standard: 10.0)
                              </label>
                              <input
                                type="number"
                                step="0.1"
                                min="4"
                                max="100"
                                value={profileForm.cgpaScale}
                                onChange={(e) => setProfileForm({ ...profileForm, cgpaScale: e.target.value })}
                                placeholder="10.0"
                                className="w-full px-4 py-2.5 bg-[#F5F8FC] border border-[#EAF2FB] rounded-xl text-xs font-semibold text-[#0B2A52] placeholder-slate-400 focus:outline-none focus:border-[#18B7C9] focus:bg-white transition-all"
                              />
                            </div>
                          </div>

                          <div className="pt-4 flex items-center justify-end gap-3">
                            {isEditingProfile && (
                              <button
                                type="button"
                                onClick={() => {
                                  setIsEditingProfile(false);
                                  setProfileFormError('');
                                }}
                                className="px-5 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold rounded-xl transition-colors cursor-pointer"
                              >
                                Cancel
                              </button>
                            )}

                            <button
                              type="submit"
                              disabled={isSavingProfile}
                              className="px-6 py-2.5 bg-[#0B2A52] hover:bg-[#071D3A] text-white text-xs font-extrabold rounded-xl shadow-lg transition-all flex items-center gap-2 cursor-pointer disabled:opacity-50"
                            >
                              {isSavingProfile ? (
                                <>
                                  <Loader2 className="w-4 h-4 animate-spin text-[#18B7C9]" />
                                  <span>Saving to Supabase...</span>
                                </>
                              ) : (
                                <>
                                  <Save className="w-4 h-4 text-[#18B7C9]" />
                                  <span>{isEditingProfile ? 'Update Academic Profile' : 'Save Academic Profile'}</span>
                                </>
                              )}
                            </button>
                          </div>
                        </form>
                      </div>
                    ) : (
                      <div className="mt-6">
                        {profileFormSuccess && (
                          <div className="mb-4 p-3.5 bg-emerald-50 border border-emerald-200 rounded-2xl flex items-center gap-2 text-xs text-emerald-700 font-semibold">
                            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                            <span>{profileFormSuccess}</span>
                          </div>
                        )}
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                          <div className="p-4 bg-[#F5F8FC] rounded-2xl border border-[#EAF2FB]">
                            <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">College / University</span>
                            <p className="text-sm font-extrabold text-[#0B2A52] mt-1">
                              {studentData.collegeName || studentData.university || 'Not Specified'}
                            </p>
                          </div>
                          <div className="p-4 bg-[#F5F8FC] rounded-2xl border border-[#EAF2FB]">
                            <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">Degree & Branch</span>
                            <p className="text-sm font-extrabold text-[#0B2A52] mt-1">
                              {studentData.degree} in {studentData.branch}
                            </p>
                          </div>
                          <div className="p-4 bg-[#F5F8FC] rounded-2xl border border-[#EAF2FB]">
                            <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">Graduation Batch</span>
                            <p className="text-sm font-extrabold text-[#0B2A52] mt-1">
                              {studentData.graduationYear ? `${studentData.graduationYear} Batch` : 'Not Specified'}
                            </p>
                          </div>
                          <div className="p-4 bg-[#F5F8FC] rounded-2xl border border-[#EAF2FB]">
                            <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">Registered CGPA</span>
                            <p className="text-sm font-extrabold text-[#0B2A52] mt-1">
                              {studentData.cgpa} / {studentData.cgpaScale || 10.0}
                            </p>
                          </div>
                          <div className="p-4 bg-[#F5F8FC] rounded-2xl border border-[#EAF2FB]">
                            <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">Institutional Email</span>
                            <p className="text-sm font-semibold text-slate-700 mt-1">
                              {user.email || 'student@campushire.edu'}
                            </p>
                          </div>
                          <div className="p-4 bg-[#F5F8FC] rounded-2xl border border-[#EAF2FB]">
                            <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">Database Synchronization</span>
                            <div className="flex items-center gap-1.5 mt-1 text-emerald-700 text-xs font-extrabold">
                              <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                              <span>Synchronized with PostgreSQL student_profiles</span>
                            </div>
                          </div>
                        </div>
                      </div>
                    )}

                    {/* Resume Vault, Skills, Experiences, Backlogs & Preferences (Phase 1B) */}
                    <StudentEcosystemSection
                      studentData={studentData}
                      onDataChanged={fetchDashboardData}
                    />
                  </div>
                </motion.div>
              )}

              {/* STAGE 1: PROFILE MATRIX */}
              {activeTab === 'stage1_profile' && (
                <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.3 }}>
                  <Stage1Profile studentProfile={studentData} />
                </motion.div>
              )}

              {/* STAGE 2: AI POTENTIAL */}
              {activeTab === 'stage2_potential' && (
                <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.3 }}>
                  <Stage2Potential />
                </motion.div>
              )}

              {/* STAGE 3: PLACEMENT PREDICTION ENGINE */}
              {activeTab === 'prediction' && (
                <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.3 }}>
                  <Stage3Probability
                    prediction={predictionData}
                    isPredicting={isPredicting}
                    onRefresh={handleRecalculate}
                    dbStatus={dbStatus}
                  />
                </motion.div>
              )}

              {/* STAGE 4: SKILL GAP MATRIX */}
              {activeTab === 'gaps' && (
                <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.3 }}>
                  <Stage4Gaps />
                </motion.div>
              )}

              {/* STAGE 5: GUIDED AI ROADMAP */}
              {activeTab === 'stage5_guided' && (
                <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.3 }}>
                  <Stage5Guided />
                </motion.div>
              )}

              {/* LIVE JOBS & APPLICATIONS TAB */}
              {activeTab === 'jobs' && (
                <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.3 }}>
                  <StudentJobsView />
                </motion.div>
              )}

              {/* NOTIFICATIONS & ANNOUNCEMENTS TAB */}
              {activeTab === 'notifications' && (
                <NotificationsFeedTab notifications={notifications} onRefresh={refreshNotifications} />
              )}
            </div>
          )}

        </div>
      </main>
    </div>
  );
};

export default Dashboard;
