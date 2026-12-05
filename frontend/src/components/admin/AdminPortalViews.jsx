import { useCallback, useEffect, useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import { ResponsiveContainer, BarChart, Bar, XAxis, YAxis, Tooltip } from 'recharts';
import {
  AlertCircle,
  Award,
  Building2,
  Check,
  CheckCircle2,
  Clock,
  Download,
  Megaphone,
  Plus,
  RefreshCw,
  Search,
  Send,
  ShieldCheck,
  Sparkles,
  Trash2,
  TrendingUp,
  Users,
  X,
  XCircle
} from 'lucide-react';
import {
  createAdminDrive,
  createAdminNotice,
  createPlacementReport,
  deleteAdminNotice,
  getAdminCompanies,
  getAdminDrives,
  getAdminNotices,
  getAdminOverview,
  getAdminSettings,
  getAdminStudents,
  getPlacementReports,
  reviewPlacementReport,
  updateAdminDriveStatus,
  updateAdminSettings,
  updateCompanyApproval,
  updateStudentAccountStatus
} from '../../lib/api';

const getInitials = (name = '') => {
  const parts = String(name).trim().split(/\s+/);
  if (parts.length >= 2) return (parts[0][0] + parts[1][0]).toUpperCase();
  return (name || 'ST').slice(0, 2).toUpperCase();
};

export const AdminPortalViews = ({ activeTab, onNavigateTab }) => {
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState({ type: '', text: '' });

  // Live backend state
  const [overview, setOverview] = useState(null);
  const [companies, setCompanies] = useState([]);
  const [students, setStudents] = useState([]);
  const [drives, setDrives] = useState([]);
  const [reports, setReports] = useState([]);
  const [adminNotices, setAdminNotices] = useState([]);
  const [settings, setSettings] = useState({
    cellName: 'CampusHire Training & Placement Cell',
    directorName: 'Placement Director',
    minPlacementCgpa: '6.5',
    maxOffersAllowed: '2'
  });

  // Filters
  const [companyFilter, setCompanyFilter] = useState('all');
  const [rosterSearch, setRosterSearch] = useState('');
  const [selectedBranch, setSelectedBranch] = useState('All');
  const [selectedStatusFilter, setSelectedStatusFilter] = useState('All');

  // Modals
  const [selectedStudent, setSelectedStudent] = useState(null);
  const [showAddDriveModal, setShowAddDriveModal] = useState(false);
  const [showAddNoticeModal, setShowAddNoticeModal] = useState(false);

  // Student placement report form inside modal
  const [placementCompanyId, setPlacementCompanyId] = useState('');
  const [placementRole, setPlacementRole] = useState('');
  const [placementType, setPlacementType] = useState('full_time');
  const [placementSalary, setPlacementSalary] = useState('');
  const [submittingAction, setSubmittingAction] = useState(false);

  // Drive creation modal state
  const [driveCompanyId, setDriveCompanyId] = useState('');
  const [driveTitle, setDriveTitle] = useState('');
  const [driveEmploymentType, setDriveEmploymentType] = useState('full_time');
  const [driveWorkMode, setDriveWorkMode] = useState('onsite');
  const [driveLocation, setDriveLocation] = useState('');
  const [driveSalaryMin, setDriveSalaryMin] = useState('');
  const [driveSalaryMax, setDriveSalaryMax] = useState('');
  const [driveMinCgpa, setDriveMinCgpa] = useState('7.0');
  const [driveBranch, setDriveBranch] = useState('CE');
  const [driveGradYear, setDriveGradYear] = useState('2026');
  const [driveDesc, setDriveDesc] = useState('');

  // Notice modal state
  const [newNoticeTitle, setNewNoticeTitle] = useState('');
  const [newNoticeTarget, setNewNoticeTarget] = useState('All Students');
  const [newNoticeCategory, setNewNoticeCategory] = useState('Drive Alert');
  const [newNoticeContent, setNewNoticeContent] = useState('');

  const showToast = (type, text) => {
    setNotice({ type, text });
    if (type === 'success') {
      setTimeout(() => setNotice((prev) => (prev.text === text ? { type: '', text: '' } : prev)), 4000);
    }
  };

  const loadAllAdminData = useCallback(async () => {
    setLoading(true);
    try {
      const [ovRes, compRes, studRes, drvRes, repRes, notRes, setRes] = await Promise.all([
        getAdminOverview(),
        getAdminCompanies('all'),
        getAdminStudents(),
        getAdminDrives(),
        getPlacementReports(),
        getAdminNotices(),
        getAdminSettings()
      ]);

      if (ovRes?.success) setOverview(ovRes);
      setCompanies(compRes?.companies || []);
      setStudents(studRes?.students || []);
      setDrives(drvRes?.drives || []);
      setReports(repRes?.reports || []);
      setAdminNotices(notRes?.notices || []);
      if (setRes?.settings) {
        setSettings({
          cellName: setRes.settings.cellName || '',
          directorName: setRes.settings.directorName || '',
          minPlacementCgpa: String(setRes.settings.minPlacementCgpa ?? '6.5'),
          maxOffersAllowed: String(setRes.settings.maxOffersAllowed ?? '2')
        });
      }
    } catch (err) {
      console.error('Failed to load admin portal data:', err);
      showToast('error', err.message || 'Unable to load TPO admin data.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadAllAdminData();
  }, [loadAllAdminData]);

  const branchOptions = useMemo(() => {
    const set = new Set(students.map((s) => s.branch).filter((b) => b && b !== 'Unspecified'));
    return ['All', ...Array.from(set)];
  }, [students]);

  const filteredRoster = useMemo(() => {
    const term = rosterSearch.toLowerCase();
    return students.filter((s) => {
      const matchesSearch =
        (s.name || '').toLowerCase().includes(term) ||
        (s.email || '').toLowerCase().includes(term) ||
        (s.collegeName || '').toLowerCase().includes(term);
      const matchesBranch = selectedBranch === 'All' || s.branch === selectedBranch;
      const matchesStatus = selectedStatusFilter === 'All' || s.placementStatus === selectedStatusFilter;
      return matchesSearch && matchesBranch && matchesStatus;
    });
  }, [students, rosterSearch, selectedBranch, selectedStatusFilter]);

  const filteredCompanies = useMemo(() => {
    if (companyFilter === 'all') return companies;
    return companies.filter((c) => c.approval_status === companyFilter);
  }, [companies, companyFilter]);

  const handleCompanyApproval = async (companyId, approvalStatus) => {
    setSubmittingAction(true);
    try {
      await updateCompanyApproval(companyId, { approvalStatus });
      showToast('success', `Company marked as ${approvalStatus}.`);
      await loadAllAdminData();
    } catch (err) {
      showToast('error', err.message || 'Unable to update company approval status.');
    } finally {
      setSubmittingAction(false);
    }
  };

  const handleToggleStudentStatus = async (student) => {
    const nextStatus = student.accountStatus === 'active' ? 'suspended' : 'active';
    setSubmittingAction(true);
    try {
      await updateStudentAccountStatus(student.profileId, nextStatus);
      showToast('success', `Student account status changed to ${nextStatus}.`);
      await loadAllAdminData();
      setSelectedStudent((prev) => (prev ? { ...prev, accountStatus: nextStatus, verified: nextStatus === 'active' && Boolean(prev.studentProfileId) } : null));
    } catch (err) {
      showToast('error', err.message || 'Unable to update student status.');
    } finally {
      setSubmittingAction(false);
    }
  };

  const handleRecordPlacement = async (e) => {
    e.preventDefault();
    if (!selectedStudent?.studentProfileId) {
      showToast('error', 'Student must complete their academic profile before recording a placement.');
      return;
    }
    setSubmittingAction(true);
    try {
      await createPlacementReport({
        studentProfileId: selectedStudent.studentProfileId,
        companyId: placementCompanyId || null,
        jobTitle: placementRole,
        placementType,
        salaryAmount: placementSalary !== '' ? Number(placementSalary) : null,
        status: 'approved'
      });
      setPlacementRole('');
      setPlacementSalary('');
      setSelectedStudent(null);
      showToast('success', 'Placement report recorded and approved.');
      await loadAllAdminData();
    } catch (err) {
      showToast('error', err.message || 'Unable to record placement report.');
    } finally {
      setSubmittingAction(false);
    }
  };

  const handleReviewReport = async (reportId, status) => {
    setSubmittingAction(true);
    try {
      await reviewPlacementReport(reportId, { status });
      showToast('success', `Placement report marked as ${status}.`);
      await loadAllAdminData();
    } catch (err) {
      showToast('error', err.message || 'Unable to review placement report.');
    } finally {
      setSubmittingAction(false);
    }
  };

  const handleCreateDriveSubmit = async (e) => {
    e.preventDefault();
    setSubmittingAction(true);
    try {
      await createAdminDrive({
        companyId: driveCompanyId,
        title: driveTitle,
        employment_type: driveEmploymentType,
        work_mode: driveWorkMode,
        location: driveLocation,
        salary_min: driveSalaryMin !== '' ? Number(driveSalaryMin) : null,
        salary_max: driveSalaryMax !== '' ? Number(driveSalaryMax) : null,
        description: driveDesc,
        status: 'published',
        eligibilityCriteria: driveBranch
          ? [
              {
                degree: 'B.Tech',
                branch: driveBranch,
                graduation_year: Number(driveGradYear) || 2026,
                min_cgpa: driveMinCgpa !== '' ? Number(driveMinCgpa) : null,
                cgpa_scale: 10.0,
                max_active_backlogs: 0
              }
            ]
          : []
      });
      setDriveTitle('');
      setDriveLocation('');
      setDriveSalaryMin('');
      setDriveSalaryMax('');
      setDriveDesc('');
      setShowAddDriveModal(false);
      showToast('success', 'Campus recruitment drive created and published.');
      await loadAllAdminData();
    } catch (err) {
      showToast('error', err.message || 'Failed to publish drive.');
    } finally {
      setSubmittingAction(false);
    }
  };

  const handleToggleDriveStatus = async (drive) => {
    const nextStatus = drive.status === 'closed' ? 'published' : 'closed';
    setSubmittingAction(true);
    try {
      await updateAdminDriveStatus(drive.id, nextStatus);
      showToast('success', `Drive "${drive.title}" marked as ${nextStatus}.`);
      await loadAllAdminData();
    } catch (err) {
      showToast('error', err.message || 'Failed to update drive status.');
    } finally {
      setSubmittingAction(false);
    }
  };

  const handleAddNoticeSubmit = async (e) => {
    e.preventDefault();
    setSubmittingAction(true);
    try {
      await createAdminNotice({
        title: newNoticeTitle,
        target: newNoticeTarget,
        category: newNoticeCategory,
        message: newNoticeContent
      });
      setNewNoticeTitle('');
      setNewNoticeContent('');
      setShowAddNoticeModal(false);
      showToast('success', 'Broadcast notice saved and delivered to student notifications.');
      await loadAllAdminData();
    } catch (err) {
      showToast('error', err.message || 'Failed to publish broadcast notice.');
    } finally {
      setSubmittingAction(false);
    }
  };

  const handleDeleteNotice = async (noticeId) => {
    setSubmittingAction(true);
    try {
      await deleteAdminNotice(noticeId);
      showToast('success', 'Broadcast notice removed.');
      await loadAllAdminData();
    } catch (err) {
      showToast('error', err.message || 'Failed to delete notice.');
    } finally {
      setSubmittingAction(false);
    }
  };

  const handleSaveSettings = async () => {
    setSubmittingAction(true);
    try {
      await updateAdminSettings(settings);
      showToast('success', 'Placement Cell policy settings saved to audit log.');
      await loadAllAdminData();
    } catch (err) {
      showToast('error', err.message || 'Failed to save settings.');
    } finally {
      setSubmittingAction(false);
    }
  };

  const handleExportCsv = () => {
    const header = ['Name', 'Email', 'College', 'Degree', 'Branch', 'Grad Year', 'CGPA', 'Account Status', 'Placement Status', 'Company', 'Package (LPA)'];
    const rows = filteredRoster.map((s) => [
      s.name || '',
      s.email || '',
      s.collegeName || '',
      s.degree || '',
      s.branch || '',
      s.graduationYear || '',
      s.cgpa ?? '',
      s.accountStatus || '',
      s.placementStatus || '',
      s.placedCompany || '',
      s.salaryAmount ?? ''
    ]);
    const csv = [header, ...rows]
      .map((r) => r.map((cell) => `"${String(cell).replace(/"/g, '""')}"`).join(','))
      .join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `campushire_student_roster_${new Date().toISOString().split('T')[0]}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  const metrics = overview?.metrics || {};
  const branchAnalytics = overview?.branchAnalytics || [];
  const salaryTiers = overview?.salaryTiers || [];
  const pendingCompanies = companies.filter((c) => c.approval_status === 'pending');

  return (
    <div className="mt-6 space-y-6">
      <div className="flex items-center justify-between gap-4">
        {notice.text ? (
          <div
            className={`flex-1 p-3.5 rounded-2xl flex items-center gap-2 text-xs font-bold border ${
              notice.type === 'success'
                ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                : 'bg-rose-50 border-rose-200 text-rose-800'
            }`}
          >
            {notice.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            ) : (
              <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
            )}
            <span>{notice.text}</span>
          </div>
        ) : (
          <div />
        )}

        <button
          onClick={loadAllAdminData}
          disabled={loading}
          className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-bold text-[#0B2A52] bg-white border border-[#EAF2FB] rounded-xl hover:bg-[#F5F8FC] cursor-pointer shrink-0"
        >
          <RefreshCw className={`w-3.5 h-3.5 text-[#18B7C9] ${loading ? 'animate-spin' : ''}`} />
          <span>Sync DB</span>
        </button>
      </div>

      {/* 1. ADMIN OVERVIEW */}
      {activeTab === 'admin_overview' && (
        <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="space-y-8">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
            <div className="bg-white rounded-3xl p-6 border border-[#EAF2FB] shadow-xs">
              <div className="flex items-center justify-between mb-2">
                <span className="text-xs font-bold text-slate-500 uppercase tracking-wider">Registered Students</span>
                <Users className="w-5 h-5 text-[#0B2A52]" />
              </div>
              <p className="text-3xl font-extrabold text-[#0B2A52]">{metrics.totalStudents ?? 0}</p>
              <p className="text-xs text-emerald-600 font-bold mt-1">
                {metrics.academicProfilesCompleted ?? 0} Academic Profiles Saved
              </p>
            </div>

            <div className="bg-white rounded-3xl p-6 border border-[#EAF2FB] shadow-xs">
              <div className="flex items-center justify-between mb-2">
                <span className="text-xs font-bold text-slate-500 uppercase tracking-wider">Placement Rate</span>
                <TrendingUp className="w-5 h-5 text-[#18B7C9]" />
              </div>
              <p className="text-3xl font-extrabold text-[#18B7C9]">{metrics.placementRate ?? 0}%</p>
              <p className="text-xs text-slate-500 font-semibold mt-1">
                {metrics.approvedPlacementsCount ?? 0} Approved Offers
              </p>
            </div>

            <div className="bg-white rounded-3xl p-6 border border-[#EAF2FB] shadow-xs">
              <div className="flex items-center justify-between mb-2">
                <span className="text-xs font-bold text-slate-500 uppercase tracking-wider">Companies &amp; Drives</span>
                <Building2 className="w-5 h-5 text-blue-600" />
              </div>
              <p className="text-3xl font-extrabold text-[#0B2A52]">{metrics.openDrivesCount ?? 0}</p>
              <p className="text-xs text-amber-600 font-bold mt-1">
                {metrics.pendingCompaniesCount ?? 0} Pending Company Approvals
              </p>
            </div>

            <div className="bg-gradient-to-br from-[#0B2A52] to-[#071D3A] text-white rounded-3xl p-6 shadow-md border border-[#0B2A52]">
              <div className="flex items-center justify-between mb-2">
                <span className="text-xs font-bold text-[#18B7C9] uppercase tracking-wider">Avg Package</span>
                <Sparkles className="w-4 h-4 text-[#18B7C9]" />
              </div>
              <p className="text-3xl font-extrabold text-white">
                {metrics.averagePackage ? `${metrics.averagePackage} LPA` : '—'}
              </p>
              <p className="text-xs text-slate-300 mt-1">
                {metrics.highestPackage ? `Highest: ${metrics.highestPackage} LPA (${metrics.highestPackageCompany || 'Verified'})` : 'No approved reports yet'}
              </p>
            </div>
          </div>

          {/* Pending Company Approvals Queue */}
          <div className="bg-white rounded-3xl p-6 border border-[#EAF2FB] shadow-xs">
            <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 mb-4">
              <div>
                <h3 className="text-lg font-bold text-[#0B2A52]">Company Approval Queue ({pendingCompanies.length})</h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Approve or reject newly registered employers before they can post campus jobs.
                </p>
              </div>
              <button
                onClick={() => onNavigateTab('admin_companies')}
                className="text-xs font-bold text-[#18B7C9] hover:underline cursor-pointer"
              >
                Manage All Companies &amp; Reports &rarr;
              </button>
            </div>

            {pendingCompanies.length === 0 ? (
              <p className="text-xs text-slate-400">No pending company registrations right now.</p>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {pendingCompanies.map((c) => (
                  <div key={c.id} className="p-4 rounded-2xl bg-[#F5F8FC] border border-[#EAF2FB] flex items-center justify-between gap-3">
                    <div>
                      <h4 className="text-sm font-extrabold text-[#0B2A52]">{c.company_name}</h4>
                      <p className="text-[11px] text-slate-500">
                        {c.industry || 'General'} • {c.contact_email || c.contact_name || 'Recruiter'}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        disabled={submittingAction}
                        onClick={() => handleCompanyApproval(c.id, 'approved')}
                        className="px-3 py-1.5 bg-emerald-600 text-white rounded-xl text-xs font-bold hover:bg-emerald-700 cursor-pointer"
                      >
                        Approve
                      </button>
                      <button
                        disabled={submittingAction}
                        onClick={() => handleCompanyApproval(c.id, 'rejected')}
                        className="px-3 py-1.5 bg-rose-600 text-white rounded-xl text-xs font-bold hover:bg-rose-700 cursor-pointer"
                      >
                        Reject
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Recent Students Queue */}
          <div className="bg-white rounded-3xl p-6 border border-[#EAF2FB] shadow-xs">
            <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 mb-6">
              <div>
                <h3 className="text-lg font-bold text-[#0B2A52]">Recent Student Registrations</h3>
                <p className="text-xs text-slate-500 mt-0.5">Click any student row to manage status or record placement</p>
              </div>
              <button onClick={() => onNavigateTab('admin_students')} className="text-xs font-bold text-[#18B7C9] hover:underline cursor-pointer">
                View Full Student Roster &rarr;
              </button>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="border-b border-[#EAF2FB] text-slate-500 uppercase text-[10px] font-extrabold">
                    <th className="py-3 px-4">Student Name</th>
                    <th className="py-3 px-4">Branch</th>
                    <th className="py-3 px-4">CGPA</th>
                    <th className="py-3 px-4">Account</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-4">Placement</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EAF2FB]">
                  {students.slice(0, 6).map((s) => (
                    <tr
                      key={s.profileId}
                      onClick={() => setSelectedStudent(s)}
                      className="hover:bg-[#F5F8FC] cursor-pointer transition-colors"
                    >
                      <td className="py-3.5 px-4 font-bold text-[#0B2A52]">{s.name}</td>
                      <td className="py-3.5 px-4 font-semibold text-[#0B2A52]">{s.branch}</td>
                      <td className="py-3.5 px-4 font-bold text-[#18B7C9]">{s.cgpa ?? '—'}</td>
                      <td className="py-3.5 px-4">
                        <span className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[10px] font-extrabold ${s.accountStatus === 'active' ? 'bg-emerald-100 text-emerald-700' : 'bg-amber-100 text-amber-700'}`}>
                          {s.accountStatus === 'active' ? <Check className="w-3 h-3" /> : <Clock className="w-3 h-3" />}
                          <span>{s.accountStatus}</span>
                        </span>
                      </td>
                      <td className="py-3.5 px-4">
                        <span className="px-2.5 py-1 rounded-full text-[10px] font-extrabold bg-blue-100 text-blue-700">
                          {s.placementStatus}
                        </span>
                      </td>
                      <td className="py-3.5 px-4 font-semibold text-[#0B2A52]">{s.placedCompany}</td>
                    </tr>
                  ))}
                  {students.length === 0 && (
                    <tr>
                      <td colSpan={6} className="py-6 text-center text-slate-400">
                        No students registered yet.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </motion.div>
      )}

      {/* 2. COMPANIES APPROVALS & PLACEMENT REPORTS */}
      {activeTab === 'admin_companies' && (
        <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="space-y-6">
          <div className="bg-white rounded-3xl p-6 border border-[#EAF2FB] shadow-xs space-y-5">
            <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 pb-4 border-b border-[#EAF2FB]">
              <div>
                <h3 className="text-lg font-bold text-[#0B2A52]">Employer Approvals (public.companies)</h3>
                <p className="text-xs text-slate-500 mt-0.5">Verify registered companies and control campus hiring access</p>
              </div>
              <select
                value={companyFilter}
                onChange={(e) => setCompanyFilter(e.target.value)}
                className="px-3 py-2 bg-[#F5F8FC] border border-[#EAF2FB] rounded-xl text-xs font-semibold text-[#0B2A52]"
              >
                <option value="all">All Companies ({companies.length})</option>
                <option value="pending">Pending ({companies.filter((c) => c.approval_status === 'pending').length})</option>
                <option value="approved">Approved ({companies.filter((c) => c.approval_status === 'approved').length})</option>
                <option value="rejected">Rejected ({companies.filter((c) => c.approval_status === 'rejected').length})</option>
              </select>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="border-b border-[#EAF2FB] text-slate-500 uppercase text-[10px] font-extrabold">
                    <th className="py-3 px-4">Company</th>
                    <th className="py-3 px-4">Industry</th>
                    <th className="py-3 px-4">Contact</th>
                    <th className="py-3 px-4">Jobs</th>
                    <th className="py-3 px-4">Approval Status</th>
                    <th className="py-3 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EAF2FB]">
                  {filteredCompanies.map((c) => (
                    <tr key={c.id} className="hover:bg-[#F5F8FC]">
                      <td className="py-3.5 px-4 font-bold text-[#0B2A52]">{c.company_name}</td>
                      <td className="py-3.5 px-4 text-slate-600">{c.industry || '—'}</td>
                      <td className="py-3.5 px-4 text-slate-600">{c.contact_email || c.contact_name || '—'}</td>
                      <td className="py-3.5 px-4 font-bold text-[#0B2A52]">{c.jobs_count}</td>
                      <td className="py-3.5 px-4">
                        <span className={`px-2.5 py-1 rounded-full text-[10px] font-extrabold uppercase ${
                          c.approval_status === 'approved'
                            ? 'bg-emerald-100 text-emerald-700'
                            : c.approval_status === 'rejected'
                              ? 'bg-rose-100 text-rose-700'
                              : 'bg-amber-100 text-amber-700'
                        }`}>
                          {c.approval_status}
                        </span>
                      </td>
                      <td className="py-3.5 px-4 text-right space-x-2">
                        {c.approval_status !== 'approved' && (
                          <button
                            disabled={submittingAction}
                            onClick={() => handleCompanyApproval(c.id, 'approved')}
                            className="px-2.5 py-1 bg-emerald-600 text-white rounded-lg text-[11px] font-bold hover:bg-emerald-700 cursor-pointer"
                          >
                            Approve
                          </button>
                        )}
                        {c.approval_status !== 'rejected' && (
                          <button
                            disabled={submittingAction}
                            onClick={() => handleCompanyApproval(c.id, 'rejected')}
                            className="px-2.5 py-1 bg-rose-600 text-white rounded-lg text-[11px] font-bold hover:bg-rose-700 cursor-pointer"
                          >
                            Reject
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                  {filteredCompanies.length === 0 && (
                    <tr>
                      <td colSpan={6} className="py-6 text-center text-slate-400">No companies match this filter.</td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>

          <div className="bg-white rounded-3xl p-6 border border-[#EAF2FB] shadow-xs space-y-5">
            <div>
              <h3 className="text-lg font-bold text-[#0B2A52] flex items-center gap-2">
                <Award className="w-5 h-5 text-[#18B7C9]" />
                <span>Placement Reports &amp; Offer Verification ({reports.length})</span>
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">Review student placement outcomes persisted in public.placement_reports</p>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="border-b border-[#EAF2FB] text-slate-500 uppercase text-[10px] font-extrabold">
                    <th className="py-3 px-4">Student</th>
                    <th className="py-3 px-4">Company</th>
                    <th className="py-3 px-4">Role &amp; Type</th>
                    <th className="py-3 px-4">Package (LPA)</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-4 text-right">Review</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EAF2FB]">
                  {reports.map((r) => (
                    <tr key={r.id} className="hover:bg-[#F5F8FC]">
                      <td className="py-3 px-4 font-bold text-[#0B2A52]">{r.student_name}</td>
                      <td className="py-3 px-4 text-slate-600">{r.company_name}</td>
                      <td className="py-3 px-4">{r.job_title} ({r.placement_type})</td>
                      <td className="py-3 px-4 font-bold text-emerald-700">{r.salary_amount ? `${r.salary_amount} LPA` : '—'}</td>
                      <td className="py-3 px-4">
                        <span className={`px-2.5 py-1 rounded-full text-[10px] font-extrabold uppercase ${
                          r.status === 'approved' ? 'bg-emerald-100 text-emerald-700' : r.status === 'rejected' ? 'bg-rose-100 text-rose-700' : 'bg-amber-100 text-amber-700'
                        }`}>
                          {r.status}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-right space-x-2">
                        {r.status !== 'approved' && (
                          <button
                            disabled={submittingAction}
                            onClick={() => handleReviewReport(r.id, 'approved')}
                            className="px-2.5 py-1 bg-emerald-600 text-white rounded-lg text-[11px] font-bold cursor-pointer"
                          >
                            Approve
                          </button>
                        )}
                        {r.status !== 'rejected' && (
                          <button
                            disabled={submittingAction}
                            onClick={() => handleReviewReport(r.id, 'rejected')}
                            className="px-2.5 py-1 bg-rose-600 text-white rounded-lg text-[11px] font-bold cursor-pointer"
                          >
                            Reject
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                  {reports.length === 0 && (
                    <tr>
                      <td colSpan={6} className="py-6 text-center text-slate-400">
                        No placement reports recorded yet. Open any student from Student Roster to record an offer.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </motion.div>
      )}

      {/* 3. STUDENT ROSTER */}
      {activeTab === 'admin_students' && (
        <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="space-y-6">
          <div className="bg-white rounded-3xl p-6 border border-[#EAF2FB] shadow-xs">
            <div className="flex flex-col sm:flex-row items-center justify-between gap-4 mb-6 pb-4 border-b border-[#EAF2FB]">
              <div className="flex flex-wrap items-center gap-3 w-full sm:w-auto">
                <div className="flex items-center gap-2 bg-[#F5F8FC] px-3.5 py-2 rounded-xl border border-[#EAF2FB] w-full sm:w-64">
                  <Search className="w-4 h-4 text-slate-400" />
                  <input
                    type="text"
                    value={rosterSearch}
                    onChange={(e) => setRosterSearch(e.target.value)}
                    placeholder="Search student, email, or college..."
                    className="bg-transparent text-xs font-semibold text-[#0B2A52] outline-none w-full"
                  />
                </div>

                <select
                  value={selectedBranch}
                  onChange={(e) => setSelectedBranch(e.target.value)}
                  className="px-3 py-2 bg-[#F5F8FC] border border-[#EAF2FB] rounded-xl text-xs font-semibold text-[#0B2A52]"
                >
                  {branchOptions.map((b) => (
                    <option key={b} value={b}>{b === 'All' ? 'All Branches' : b}</option>
                  ))}
                </select>

                <select
                  value={selectedStatusFilter}
                  onChange={(e) => setSelectedStatusFilter(e.target.value)}
                  className="px-3 py-2 bg-[#F5F8FC] border border-[#EAF2FB] rounded-xl text-xs font-semibold text-[#0B2A52]"
                >
                  <option value="All">All Statuses</option>
                  <option value="Placed">Placed</option>
                  <option value="Shortlisted">Shortlisted</option>
                  <option value="Eligible">Eligible</option>
                  <option value="Profile Pending">Profile Pending</option>
                </select>
              </div>

              <button
                onClick={handleExportCsv}
                className="px-4 py-2 bg-[#071D3A] text-white text-xs font-bold rounded-xl hover:bg-[#0B2A52] transition-colors flex items-center gap-1.5 cursor-pointer shadow-xs"
              >
                <Download className="w-4 h-4 text-[#18B7C9]" />
                <span>Export Roster (CSV)</span>
              </button>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="border-b border-[#EAF2FB] text-slate-500 uppercase text-[10px] font-extrabold">
                    <th className="py-3 px-4">Student</th>
                    <th className="py-3 px-4">Branch</th>
                    <th className="py-3 px-4">CGPA</th>
                    <th className="py-3 px-4">Account</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-4">Placement</th>
                    <th className="py-3 px-4 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EAF2FB]">
                  {filteredRoster.map((s) => (
                    <tr key={s.profileId} className="hover:bg-[#F5F8FC]">
                      <td className="py-3.5 px-4">
                        <div className="font-bold text-[#0B2A52]">{s.name}</div>
                        <div className="text-[11px] text-slate-400">{s.email || s.collegeName || '—'}</div>
                      </td>
                      <td className="py-3.5 px-4 font-semibold text-[#0B2A52]">{s.branch}</td>
                      <td className="py-3.5 px-4 font-bold text-[#18B7C9]">
                        {s.cgpa !== null && s.cgpa !== undefined ? `${s.cgpa}/${s.cgpaScale || 10}` : '—'}
                      </td>
                      <td className="py-3.5 px-4">
                        <span className={`px-2.5 py-1 rounded-full text-[10px] font-extrabold ${s.accountStatus === 'active' ? 'bg-emerald-100 text-emerald-700' : 'bg-rose-100 text-rose-700'}`}>
                          {s.accountStatus}
                        </span>
                      </td>
                      <td className="py-3.5 px-4">
                        <span className="px-2.5 py-1 rounded-full text-[10px] font-extrabold bg-blue-100 text-blue-700">
                          {s.placementStatus}
                        </span>
                      </td>
                      <td className="py-3.5 px-4 font-semibold text-[#0B2A52]">
                        {s.placedCompany} {s.salaryAmount ? `(${s.salaryAmount} LPA)` : ''}
                      </td>
                      <td className="py-3.5 px-4 text-right">
                        <button
                          onClick={() => setSelectedStudent(s)}
                          className="px-3 py-1 bg-[#EAF2FB] text-[#18B7C9] text-xs font-bold rounded-lg hover:bg-[#18B7C9] hover:text-white transition-colors cursor-pointer"
                        >
                          Manage
                        </button>
                      </td>
                    </tr>
                  ))}
                  {filteredRoster.length === 0 && (
                    <tr>
                      <td colSpan={7} className="py-6 text-center text-slate-400">No students match your filters.</td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </motion.div>
      )}

      {/* 4. DRIVE MANAGER */}
      {activeTab === 'admin_drives' && (
        <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="space-y-6">
          <div className="bg-white rounded-3xl p-6 border border-[#EAF2FB] shadow-xs">
            <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 mb-6 pb-4 border-b border-[#EAF2FB]">
              <div>
                <h3 className="text-lg font-bold text-[#0B2A52]">Campus Recruitment Drive Manager ({drives.length})</h3>
                <p className="text-xs text-slate-500 mt-0.5">Live campus drives across all partner employers</p>
              </div>
              <button
                onClick={() => {
                  if (!driveCompanyId && companies.length > 0) setDriveCompanyId(companies[0].id);
                  setShowAddDriveModal(true);
                }}
                className="px-4 py-2 bg-[#18B7C9] text-white text-xs font-bold rounded-xl shadow-md hover:bg-[#159FB0] transition-colors flex items-center gap-1.5 cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>Post Drive</span>
              </button>
            </div>

            {drives.length === 0 ? (
              <p className="text-xs text-slate-400 py-8 text-center">No drives published yet.</p>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                {drives.map((d) => (
                  <div key={d.id} className="p-6 rounded-3xl bg-[#F5F8FC] border border-[#EAF2FB] flex flex-col justify-between">
                    <div>
                      <div className="flex items-center justify-between mb-3">
                        <span className="px-3 py-1 rounded-full bg-[#EAF2FB] text-[#0B2A52] text-[10px] font-extrabold uppercase tracking-wider">
                          {d.employment_type} • {d.work_mode} • {d.status}
                        </span>
                        <span className="text-sm font-extrabold text-[#0B2A52]">{d.salary}</span>
                      </div>

                      <div className="flex items-center gap-3.5 mb-3">
                        <div className="w-12 h-12 rounded-2xl bg-[#0B2A52] text-white flex items-center justify-center font-extrabold text-sm shadow-md">
                          {getInitials(d.company_name)}
                        </div>
                        <div>
                          <h4 className="text-base font-bold text-[#0B2A52]">{d.title}</h4>
                          <p className="text-xs text-slate-500 font-semibold">{d.company_name}</p>
                        </div>
                      </div>

                      <p className="text-xs text-slate-600 line-clamp-2 my-2 font-medium">{d.description}</p>
                    </div>

                    <div className="pt-4 border-t border-slate-200/70 flex items-center justify-between text-xs mt-3">
                      <span className="font-bold text-[#0B2A52]">{d.applications_count} Applicants</span>
                      <button
                        disabled={submittingAction}
                        onClick={() => handleToggleDriveStatus(d)}
                        className="px-3 py-1 rounded-lg bg-white border border-[#EAF2FB] font-bold text-[#0B2A52] hover:bg-[#EAF2FB] cursor-pointer"
                      >
                        {d.status === 'closed' ? 'Reopen Drive' : 'Close Drive'}
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </motion.div>
      )}

      {/* 5. ANALYTICS */}
      {activeTab === 'admin_analytics' && (
        <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="space-y-6">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="bg-white rounded-3xl p-6 border border-[#EAF2FB] shadow-xs">
              <h3 className="text-base font-bold text-[#0B2A52] mb-1">Branch-wise Placement Rate (%)</h3>
              <p className="text-xs text-slate-500 mb-4">Computed live from student_profiles &amp; approved placement_reports</p>
              <div className="w-full h-72">
                {branchAnalytics.length === 0 ? (
                  <div className="h-full flex items-center justify-center text-xs text-slate-400">
                    No branch academic profiles recorded yet.
                  </div>
                ) : (
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={branchAnalytics}>
                      <XAxis dataKey="branch" stroke="#64748B" />
                      <YAxis domain={[0, 100]} stroke="#64748B" />
                      <Tooltip />
                      <Bar dataKey="rate" fill="#18B7C9" radius={[8, 8, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                )}
              </div>
            </div>

            <div className="bg-white rounded-3xl p-6 border border-[#EAF2FB] shadow-xs flex flex-col justify-between">
              <div>
                <h3 className="text-base font-bold text-[#0B2A52] mb-1">CTC Package Tier Breakdown</h3>
                <p className="text-xs text-slate-500 mb-4">Derived from approved placement_reports salaries</p>
                <div className="space-y-4">
                  {salaryTiers.map((tier) => (
                    <div key={tier.label}>
                      <div className="flex justify-between text-xs font-bold mb-1">
                        <span className="text-[#0B2A52]">{tier.label}</span>
                        <span className="text-[#18B7C9]">{tier.percentage}% ({tier.count} Offers)</span>
                      </div>
                      <div className="w-full h-2.5 bg-[#F5F8FC] rounded-full overflow-hidden">
                        <div className="h-full bg-[#18B7C9] rounded-full" style={{ width: `${tier.percentage}%` }} />
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <div className="p-4 bg-[#F5F8FC] rounded-2xl border border-[#EAF2FB] text-xs flex items-center justify-between mt-4">
                <span className="font-semibold text-slate-600">Average Verified CTC</span>
                <span className="font-extrabold text-[#0B2A52]">
                  {metrics.averagePackage ? `${metrics.averagePackage} LPA` : 'No verified offers yet'}
                </span>
              </div>
            </div>
          </div>
        </motion.div>
      )}

      {/* 6. BROADCAST NOTICES */}
      {activeTab === 'admin_notices' && (
        <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="space-y-6">
          <div className="bg-white rounded-3xl p-6 border border-[#EAF2FB] shadow-xs">
            <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 mb-6 pb-4 border-b border-[#EAF2FB]">
              <div>
                <h3 className="text-lg font-bold text-[#0B2A52]">Placement Broadcast Announcements</h3>
                <p className="text-xs text-slate-500 mt-0.5">Dispatches live rows to public.notifications &amp; audit_logs</p>
              </div>
              <button
                onClick={() => setShowAddNoticeModal(true)}
                className="px-4 py-2 bg-[#18B7C9] text-white text-xs font-bold rounded-xl shadow-md hover:bg-[#159FB0] transition-colors flex items-center gap-1.5 cursor-pointer"
              >
                <Megaphone className="w-4 h-4" />
                <span>Publish Notice</span>
              </button>
            </div>

            {adminNotices.length === 0 ? (
              <p className="text-xs text-slate-400 text-center py-8">No broadcast notices published yet.</p>
            ) : (
              <div className="space-y-4">
                {adminNotices.map((n) => (
                  <div key={n.id} className="p-5 rounded-2xl bg-[#F5F8FC] border border-[#EAF2FB] flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
                    <div className="flex gap-3.5 items-start">
                      <div className="w-10 h-10 rounded-2xl bg-[#0B2A52] text-white flex items-center justify-center shrink-0 shadow-xs mt-0.5">
                        <Megaphone className="w-5 h-5 text-[#18B7C9]" />
                      </div>
                      <div>
                        <div className="flex items-center gap-2 mb-1 flex-wrap">
                          <span className="px-2.5 py-0.5 rounded-full bg-red-100 text-red-700 text-[10px] font-extrabold">{n.category}</span>
                          <span className="text-xs text-slate-400 font-medium">• {new Date(n.date).toLocaleString()}</span>
                          <span className="text-xs font-bold text-[#18B7C9]">Target: {n.target} ({n.recipientCount} recipients)</span>
                        </div>
                        <h4 className="text-sm font-extrabold text-[#0B2A52]">{n.title}</h4>
                        <p className="text-xs text-slate-600 font-medium mt-1">{n.text}</p>
                      </div>
                    </div>

                    <button
                      disabled={submittingAction}
                      onClick={() => handleDeleteNotice(n.id)}
                      className="text-slate-400 hover:text-red-500 p-2 rounded-xl transition-colors cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </motion.div>
      )}

      {/* 7. CELL SETTINGS */}
      {activeTab === 'admin_settings' && (
        <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="space-y-6">
          <div className="bg-white rounded-3xl p-8 border border-[#EAF2FB] shadow-xs">
            <h3 className="text-lg font-bold text-[#0B2A52] mb-1">Institutional Placement Cell Policy</h3>
            <p className="text-xs text-slate-500 mb-6">Persisted across sessions via audit_logs (TPO_SETTINGS_UPDATED)</p>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <div>
                <label className="block text-xs font-bold text-[#0B2A52] mb-1">Placement Cell Name</label>
                <input
                  type="text"
                  value={settings.cellName}
                  onChange={(e) => setSettings((p) => ({ ...p, cellName: e.target.value }))}
                  className="w-full px-4 py-2.5 bg-[#F5F8FC] border border-[#EAF2FB] rounded-xl text-xs font-semibold text-[#0B2A52]"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-[#0B2A52] mb-1">Placement Director Name</label>
                <input
                  type="text"
                  value={settings.directorName}
                  onChange={(e) => setSettings((p) => ({ ...p, directorName: e.target.value }))}
                  className="w-full px-4 py-2.5 bg-[#F5F8FC] border border-[#EAF2FB] rounded-xl text-xs font-semibold text-[#0B2A52]"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-[#0B2A52] mb-1">Default Minimum CGPA Cutoff</label>
                <input
                  type="text"
                  value={settings.minPlacementCgpa}
                  onChange={(e) => setSettings((p) => ({ ...p, minPlacementCgpa: e.target.value }))}
                  className="w-full px-4 py-2.5 bg-[#F5F8FC] border border-[#EAF2FB] rounded-xl text-xs font-semibold text-[#0B2A52]"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-[#0B2A52] mb-1">Max Offers Allowed Per Student</label>
                <input
                  type="text"
                  value={settings.maxOffersAllowed}
                  onChange={(e) => setSettings((p) => ({ ...p, maxOffersAllowed: e.target.value }))}
                  className="w-full px-4 py-2.5 bg-[#F5F8FC] border border-[#EAF2FB] rounded-xl text-xs font-semibold text-[#0B2A52]"
                />
              </div>
            </div>

            <div className="mt-6 pt-6 border-t border-[#EAF2FB] flex justify-end">
              <button
                disabled={submittingAction}
                onClick={handleSaveSettings}
                className="px-5 py-2.5 bg-[#0B2A52] text-white text-xs font-bold rounded-xl hover:bg-[#071D3A] transition-colors cursor-pointer shadow-md disabled:opacity-50"
              >
                {submittingAction ? 'Saving...' : 'Save Policy Settings'}
              </button>
            </div>
          </div>
        </motion.div>
      )}

      {/* MODAL: POST NEW CAMPUS DRIVE */}
      {showAddDriveModal && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <motion.div initial={{ scale: 0.9, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} className="bg-white rounded-3xl max-w-md w-full p-6 shadow-2xl border border-slate-100 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between mb-4 pb-3 border-b border-slate-100">
              <h3 className="text-base font-extrabold text-[#0B2A52]">Post New Campus Hiring Drive</h3>
              <button onClick={() => setShowAddDriveModal(false)} className="text-slate-400 hover:text-slate-600 p-1 cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleCreateDriveSubmit} className="space-y-3 text-left">
              <div>
                <label className="block text-xs font-bold text-[#0B2A52] mb-1">Partner Company</label>
                <select
                  required
                  value={driveCompanyId}
                  onChange={(e) => setDriveCompanyId(e.target.value)}
                  className="w-full px-3.5 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold text-[#0B2A52]"
                >
                  <option value="">Select company...</option>
                  {companies.map((c) => (
                    <option key={c.id} value={c.id}>{c.company_name} ({c.approval_status})</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-bold text-[#0B2A52] mb-1">Role Title</label>
                <input type="text" required value={driveTitle} onChange={(e) => setDriveTitle(e.target.value)} placeholder="Software Development Engineer" className="w-full px-3.5 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold text-[#0B2A52]" />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-[#0B2A52] mb-1">Employment Type</label>
                  <select value={driveEmploymentType} onChange={(e) => setDriveEmploymentType(e.target.value)} className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold text-[#0B2A52]">
                    <option value="full_time">Full Time</option>
                    <option value="internship">Internship</option>
                    <option value="part_time">Part Time</option>
                    <option value="contract">Contract</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-bold text-[#0B2A52] mb-1">Work Mode</label>
                  <select value={driveWorkMode} onChange={(e) => setDriveWorkMode(e.target.value)} className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold text-[#0B2A52]">
                    <option value="onsite">Onsite</option>
                    <option value="hybrid">Hybrid</option>
                    <option value="remote">Remote</option>
                  </select>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-[#0B2A52] mb-1">Min Salary (LPA)</label>
                  <input type="number" step="0.5" value={driveSalaryMin} onChange={(e) => setDriveSalaryMin(e.target.value)} placeholder="8" className="w-full px-3.5 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold text-[#0B2A52]" />
                </div>
                <div>
                  <label className="block text-xs font-bold text-[#0B2A52] mb-1">Max Salary (LPA)</label>
                  <input type="number" step="0.5" value={driveSalaryMax} onChange={(e) => setDriveSalaryMax(e.target.value)} placeholder="14" className="w-full px-3.5 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold text-[#0B2A52]" />
                </div>
              </div>
              <div className="grid grid-cols-3 gap-2">
                <div>
                  <label className="block text-[11px] font-bold text-[#0B2A52] mb-1">Branch</label>
                  <input type="text" value={driveBranch} onChange={(e) => setDriveBranch(e.target.value)} placeholder="CE" className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold text-[#0B2A52]" />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-[#0B2A52] mb-1">Grad Year</label>
                  <input type="number" value={driveGradYear} onChange={(e) => setDriveGradYear(e.target.value)} className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold text-[#0B2A52]" />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-[#0B2A52] mb-1">Min CGPA</label>
                  <input type="number" step="0.1" value={driveMinCgpa} onChange={(e) => setDriveMinCgpa(e.target.value)} className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold text-[#0B2A52]" />
                </div>
              </div>
              <div>
                <label className="block text-xs font-bold text-[#0B2A52] mb-1">Location</label>
                <input type="text" value={driveLocation} onChange={(e) => setDriveLocation(e.target.value)} placeholder="Bengaluru / Campus" className="w-full px-3.5 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold text-[#0B2A52]" />
              </div>
              <div>
                <label className="block text-xs font-bold text-[#0B2A52] mb-1">Description</label>
                <textarea rows="2" required value={driveDesc} onChange={(e) => setDriveDesc(e.target.value)} placeholder="Role summary and hiring process..." className="w-full px-3.5 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold text-[#0B2A52]" />
              </div>
              <div className="pt-3 flex gap-2">
                <button type="button" onClick={() => setShowAddDriveModal(false)} className="flex-1 py-2.5 bg-slate-100 text-slate-700 rounded-xl text-xs font-bold cursor-pointer">Cancel</button>
                <button type="submit" disabled={submittingAction} className="flex-1 py-2.5 bg-[#18B7C9] text-white rounded-xl text-xs font-bold hover:bg-[#159FB0] shadow-md cursor-pointer">
                  {submittingAction ? 'Publishing...' : 'Publish Drive'}
                </button>
              </div>
            </form>
          </motion.div>
        </div>
      )}

      {/* MODAL: PUBLISH BROADCAST NOTICE */}
      {showAddNoticeModal && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <motion.div initial={{ scale: 0.9, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} className="bg-white rounded-3xl max-w-md w-full p-6 shadow-2xl border border-slate-100">
            <div className="flex items-center justify-between mb-4 pb-3 border-b border-slate-100">
              <h3 className="text-base font-extrabold text-[#0B2A52]">Publish Broadcast Notice</h3>
              <button onClick={() => setShowAddNoticeModal(false)} className="text-slate-400 hover:text-slate-600 p-1 cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleAddNoticeSubmit} className="space-y-3 text-left">
              <div>
                <label className="block text-xs font-bold text-[#0B2A52] mb-1">Notice Title</label>
                <input type="text" required value={newNoticeTitle} onChange={(e) => setNewNoticeTitle(e.target.value)} placeholder="Campus Drive Guidelines" className="w-full px-3.5 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold text-[#0B2A52]" />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-[#0B2A52] mb-1">Target Audience</label>
                  <select value={newNoticeTarget} onChange={(e) => setNewNoticeTarget(e.target.value)} className="w-full px-3.5 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold text-[#0B2A52]">
                    <option value="All Students">All Students</option>
                    <option value="Approved Companies">Approved Companies</option>
                    <option value="All Users (Students & Companies)">All Users (Students &amp; Companies)</option>
                    <option value="CSE & IT">CSE &amp; IT</option>
                    <option value="ECE & Mechanical">ECE &amp; Mechanical</option>
                    <option value="Batch 2026">Batch 2026</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-bold text-[#0B2A52] mb-1">Category</label>
                  <select value={newNoticeCategory} onChange={(e) => setNewNoticeCategory(e.target.value)} className="w-full px-3.5 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold text-[#0B2A52]">
                    <option value="Urgent Alert">Urgent Alert</option>
                    <option value="Drive Alert">Drive Alert</option>
                    <option value="General Announcement">General Announcement</option>
                  </select>
                </div>
              </div>
              <div>
                <label className="block text-xs font-bold text-[#0B2A52] mb-1">Notice Content</label>
                <textarea rows="3" required value={newNoticeContent} onChange={(e) => setNewNoticeContent(e.target.value)} placeholder="Enter notice message..." className="w-full px-3.5 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold text-[#0B2A52]" />
              </div>
              <div className="pt-3 flex gap-2">
                <button type="button" onClick={() => setShowAddNoticeModal(false)} className="flex-1 py-2.5 bg-slate-100 text-slate-700 rounded-xl text-xs font-bold cursor-pointer">Cancel</button>
                <button type="submit" disabled={submittingAction} className="flex-1 py-2.5 bg-[#18B7C9] text-white rounded-xl text-xs font-bold hover:bg-[#159FB0] shadow-md cursor-pointer flex items-center justify-center gap-1.5">
                  <Send className="w-3.5 h-3.5" />
                  <span>{submittingAction ? 'Publishing...' : 'Publish Notice'}</span>
                </button>
              </div>
            </form>
          </motion.div>
        </div>
      )}

      {/* MODAL: STUDENT MANAGEMENT & RECORD PLACEMENT */}
      {selectedStudent && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <motion.div initial={{ scale: 0.9, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} className="bg-white rounded-3xl max-w-md w-full p-6 shadow-2xl border border-slate-100 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between mb-4 pb-3 border-b border-slate-100">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-xl bg-[#0B2A52] text-white flex items-center justify-center text-xs font-extrabold">
                  {getInitials(selectedStudent.name)}
                </div>
                <div>
                  <h3 className="text-sm font-extrabold text-[#0B2A52]">{selectedStudent.name}</h3>
                  <p className="text-[10px] text-slate-400 font-semibold">{selectedStudent.email || selectedStudent.collegeName}</p>
                </div>
              </div>
              <button onClick={() => setSelectedStudent(null)} className="text-slate-400 hover:text-slate-600 p-1 cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-4 text-xs text-left">
              <div className="p-3 bg-[#F5F8FC] rounded-2xl border border-[#EAF2FB] space-y-1.5">
                <div className="flex justify-between"><span className="text-slate-500">College:</span><span className="font-bold text-[#0B2A52]">{selectedStudent.collegeName || 'Pending'}</span></div>
                <div className="flex justify-between"><span className="text-slate-500">Program:</span><span className="font-bold text-[#0B2A52]">{selectedStudent.degree || '—'} • {selectedStudent.branch}</span></div>
                <div className="flex justify-between"><span className="text-slate-500">CGPA:</span><span className="font-extrabold text-[#18B7C9]">{selectedStudent.cgpa ?? '—'} / {selectedStudent.cgpaScale || 10}</span></div>
                <div className="flex justify-between"><span className="text-slate-500">Active Backlogs:</span><span className="font-bold text-[#0B2A52]">{selectedStudent.activeBacklogs}</span></div>
                <div className="flex justify-between"><span className="text-slate-500">Applications / Resumes:</span><span className="font-bold text-[#0B2A52]">{selectedStudent.applicationsCount} / {selectedStudent.resumesCount}</span></div>
              </div>

              <div className="p-3 bg-[#F5F8FC] rounded-2xl border border-[#EAF2FB] flex items-center justify-between">
                <div>
                  <h4 className="font-bold text-[#0B2A52] flex items-center gap-1">
                    <ShieldCheck className="w-3.5 h-3.5 text-[#18B7C9]" />
                    <span>Account Status</span>
                  </h4>
                  <p className="text-[10px] text-slate-500">Persists to public.profiles.account_status</p>
                </div>
                <button
                  disabled={submittingAction}
                  onClick={() => handleToggleStudentStatus(selectedStudent)}
                  className={`px-3 py-1.5 rounded-xl text-xs font-bold cursor-pointer inline-flex items-center gap-1 ${
                    selectedStudent.accountStatus === 'active'
                      ? 'bg-emerald-600 text-white'
                      : 'bg-rose-600 text-white'
                  }`}
                >
                  {selectedStudent.accountStatus === 'active' ? <Check className="w-3.5 h-3.5" /> : <XCircle className="w-3.5 h-3.5" />}
                  <span>{selectedStudent.accountStatus === 'active' ? 'Active (Suspend?)' : 'Suspended (Activate?)'}</span>
                </button>
              </div>

              {selectedStudent.studentProfileId && (
                <form onSubmit={handleRecordPlacement} className="p-3.5 bg-[#F5F8FC] rounded-2xl border border-[#EAF2FB] space-y-2.5">
                  <h4 className="font-bold text-[#0B2A52]">Record Verified Placement Offer</h4>
                  <select
                    value={placementCompanyId}
                    onChange={(e) => setPlacementCompanyId(e.target.value)}
                    className="w-full px-3 py-2 bg-white border border-[#EAF2FB] rounded-xl text-xs font-semibold text-[#0B2A52]"
                  >
                    <option value="">External / Unlisted Company</option>
                    {companies.map((c) => (
                      <option key={c.id} value={c.id}>{c.company_name}</option>
                    ))}
                  </select>
                  <input
                    type="text"
                    required
                    value={placementRole}
                    onChange={(e) => setPlacementRole(e.target.value)}
                    placeholder="Role Title (e.g. Software Engineer)"
                    className="w-full px-3 py-2 bg-white border border-[#EAF2FB] rounded-xl text-xs font-semibold text-[#0B2A52]"
                  />
                  <div className="grid grid-cols-2 gap-2">
                    <select
                      value={placementType}
                      onChange={(e) => setPlacementType(e.target.value)}
                      className="px-3 py-2 bg-white border border-[#EAF2FB] rounded-xl text-xs font-semibold text-[#0B2A52]"
                    >
                      <option value="full_time">Full Time</option>
                      <option value="internship">Internship</option>
                      <option value="ppo">PPO</option>
                    </select>
                    <input
                      type="number"
                      step="0.5"
                      min="0"
                      value={placementSalary}
                      onChange={(e) => setPlacementSalary(e.target.value)}
                      placeholder="Package LPA"
                      className="px-3 py-2 bg-white border border-[#EAF2FB] rounded-xl text-xs font-semibold text-[#0B2A52]"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={submittingAction}
                    className="w-full py-2 bg-[#0B2A52] text-white rounded-xl text-xs font-bold hover:bg-[#071D3A] cursor-pointer"
                  >
                    {submittingAction ? 'Saving...' : 'Save Approved Placement Report'}
                  </button>
                </form>
              )}

              <button
                onClick={() => setSelectedStudent(null)}
                className="w-full py-2.5 bg-slate-100 text-slate-700 rounded-xl text-xs font-bold hover:bg-slate-200 cursor-pointer"
              >
                Close
              </button>
            </div>
          </motion.div>
        </div>
      )}
    </div>
  );
};

export default AdminPortalViews;
