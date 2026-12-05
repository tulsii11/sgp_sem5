import { useState } from 'react';
import { motion } from 'framer-motion';
import {
  User,
  Mail,
  GraduationCap,
  FolderGit2,
  Briefcase,
  FileCheck2,
  X,
  ShieldCheck,
  Target,
  Sparkles,
  Download,
  Calendar,
  CheckCircle2,
  AlertCircle,
  Clock
} from 'lucide-react';
import { companyService } from '../../services/companyService';

const STATUS_OPTIONS = [
  'Submitted',
  'Under Review',
  'Shortlisted',
  'Interview Scheduled',
  'Offered',
  'Selected',
  'Rejected'
];

export const StudentDossierModal = ({ applicant, onClose, onApplicantUpdated }) => {
  const [nextStatus, setNextStatus] = useState(applicant?.status || 'Submitted');
  const [statusNote, setStatusNote] = useState('');
  const [updatingStatus, setUpdatingStatus] = useState(false);

  const [roundName, setRoundName] = useState('Technical Round 1');
  const [interviewMode, setInterviewMode] = useState('online');
  const [scheduledAt, setScheduledAt] = useState('');
  const [meetingLink, setMeetingLink] = useState('');
  const [venue, setVenue] = useState('');
  const [instructions, setInstructions] = useState('');
  const [schedulingInterview, setSchedulingInterview] = useState(false);

  const [actionSuccess, setActionSuccess] = useState('');
  const [actionError, setActionError] = useState('');

  if (!applicant) return null;

  const { student, job, applied_at, status, resume, interviews = [], status_history = [] } = applicant;
  const user = student?.user || {};

  const handleStatusUpdate = async (e) => {
    e.preventDefault();
    setUpdatingStatus(true);
    setActionError('');
    setActionSuccess('');
    try {
      await companyService.updateApplicationStatus(applicant.application_id, {
        status: nextStatus,
        note: statusNote
      });
      setStatusNote('');
      setActionSuccess(`Application status updated to "${nextStatus}".`);
      if (onApplicantUpdated) await onApplicantUpdated();
    } catch (err) {
      setActionError(err.message || 'Unable to update application status.');
    } finally {
      setUpdatingStatus(false);
    }
  };

  const handleScheduleInterview = async (e) => {
    e.preventDefault();
    if (!scheduledAt) {
      setActionError('Please choose interview date & time.');
      return;
    }
    setSchedulingInterview(true);
    setActionError('');
    setActionSuccess('');
    try {
      await companyService.scheduleInterview(applicant.application_id, {
        roundName,
        interviewMode,
        scheduledAt,
        meetingLink,
        venue,
        instructions
      });
      setMeetingLink('');
      setVenue('');
      setInstructions('');
      setScheduledAt('');
      setActionSuccess(`Interview "${roundName}" scheduled and student notified.`);
      if (onApplicantUpdated) await onApplicantUpdated();
    } catch (err) {
      setActionError(err.message || 'Unable to schedule interview.');
    } finally {
      setSchedulingInterview(false);
    }
  };

  const handleInterviewStatusChange = async (interviewId, newIvStatus) => {
    setActionError('');
    setActionSuccess('');
    try {
      await companyService.updateInterviewStatus(interviewId, newIvStatus);
      setActionSuccess(`Interview marked as ${newIvStatus}.`);
      if (onApplicantUpdated) await onApplicantUpdated();
    } catch (err) {
      setActionError(err.message || 'Unable to update interview.');
    }
  };

  const handleDownloadResume = async () => {
    if (!resume?.id) return;
    setActionError('');
    try {
      const url = await companyService.getApplicantResumeDownloadUrl(resume.id);
      if (url) window.open(url, '_blank', 'noopener,noreferrer');
    } catch (err) {
      setActionError(err.message || 'Unable to generate resume download URL.');
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-6 overflow-y-auto">
      <motion.div
        initial={{ scale: 0.95, opacity: 0 }}
        animate={{ scale: 1, opacity: 1 }}
        exit={{ scale: 0.95, opacity: 0 }}
        className="bg-white rounded-3xl max-w-4xl w-full p-6 sm:p-8 shadow-2xl border border-slate-100 max-h-[92vh] overflow-y-auto space-y-6"
      >
        <div className="flex items-start justify-between pb-4 border-b border-[#EAF2FB]">
          <div className="flex items-center gap-3">
            <div className="w-12 h-12 rounded-2xl bg-[#0B2A52] text-white flex items-center justify-center font-extrabold text-base shadow-md">
              {user.full_name ? user.full_name.slice(0, 2).toUpperCase() : 'ST'}
            </div>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <h3 className="text-lg font-extrabold text-[#0B2A52]">{user.full_name || 'Student Applicant'}</h3>
                <span className="px-2 py-0.5 rounded-full bg-blue-50 text-[#1967d2] text-[10px] font-extrabold uppercase">
                  {status || 'Submitted'}
                </span>
              </div>
              <p className="text-xs text-slate-500 mt-0.5">
                Applied for <strong className="text-[#0B2A52]">{job?.title}</strong> on{' '}
                {new Date(applied_at).toLocaleDateString()}
              </p>
            </div>
          </div>

          <button onClick={onClose} className="p-2 text-slate-400 hover:text-slate-600 rounded-xl hover:bg-slate-100 cursor-pointer">
            <X className="w-5 h-5" />
          </button>
        </div>

        {actionSuccess && (
          <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-2xl flex items-center gap-2 text-xs font-bold text-emerald-800">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            <span>{actionSuccess}</span>
          </div>
        )}
        {actionError && (
          <div className="p-3 bg-rose-50 border border-rose-200 rounded-2xl flex items-center gap-2 text-xs font-bold text-rose-800">
            <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
            <span>{actionError}</span>
          </div>
        )}

        {/* ACADEMICS, CONTACT & RESUME */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="p-5 rounded-2xl bg-[#F5F8FC] border border-[#EAF2FB] space-y-3">
            <h4 className="text-xs font-extrabold text-[#0B2A52] flex items-center gap-2">
              <GraduationCap className="w-4 h-4 text-[#18B7C9]" />
              <span>Academic Credentials (student_profiles)</span>
            </h4>
            <div className="grid grid-cols-2 gap-2 text-xs">
              <div>
                <span className="text-[10px] text-slate-400 font-semibold block">College / University</span>
                <span className="font-bold text-[#0B2A52]">{student?.college_name || student?.university || 'N/A'}</span>
              </div>
              <div>
                <span className="text-[10px] text-slate-400 font-semibold block">Degree &amp; Branch</span>
                <span className="font-bold text-[#0B2A52]">{student?.degree || 'N/A'} - {student?.branch || 'N/A'}</span>
              </div>
              <div>
                <span className="text-[10px] text-slate-400 font-semibold block">Graduation Year</span>
                <span className="font-bold text-[#0B2A52]">{student?.graduation_year || 'N/A'}</span>
              </div>
              <div>
                <span className="text-[10px] text-slate-400 font-semibold block">CGPA</span>
                <span className="font-extrabold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-md inline-block">
                  {student?.cgpa !== null && student?.cgpa !== undefined ? `${student.cgpa} / ${student.cgpa_scale || 10}` : 'N/A'}
                </span>
              </div>
              <div>
                <span className="text-[10px] text-slate-400 font-semibold block">Active Backlogs</span>
                <span className="font-bold text-[#0B2A52]">{student?.backlogs ?? 0}</span>
              </div>
            </div>
          </div>

          <div className="p-5 rounded-2xl bg-[#F5F8FC] border border-[#EAF2FB] space-y-3">
            <h4 className="text-xs font-extrabold text-[#0B2A52] flex items-center gap-2">
              <User className="w-4 h-4 text-[#3B82D0]" />
              <span>Contact, Preferences &amp; Resume</span>
            </h4>
            <div className="space-y-2 text-xs">
              <div className="flex items-center gap-2 text-slate-700 font-semibold">
                <Mail className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                <span className="truncate">{user?.email || 'Email hidden'}</span>
              </div>
              <div className="flex items-center gap-2 text-slate-700 font-semibold">
                <Target className="w-3.5 h-3.5 text-[#18B7C9] shrink-0" />
                <span>
                  Preferred Roles:{' '}
                  {(student?.preferred_roles || []).length > 0 ? student.preferred_roles.join(', ') : 'Not specified'}
                </span>
              </div>
              <div className="flex items-center gap-2 text-slate-700 font-semibold">
                <Target className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                <span>
                  Preferred Locations:{' '}
                  {(student?.preferred_locations || []).length > 0 ? student.preferred_locations.join(', ') : 'Any'}
                </span>
              </div>
              {resume ? (
                <div className="pt-2 flex items-center justify-between gap-2 border-t border-[#EAF2FB]">
                  <span className="text-[11px] font-bold text-[#0B2A52] truncate">
                    {resume.file_name} {resume.ats_score ? `(ATS ${resume.ats_score}%)` : ''}
                  </span>
                  <button
                    type="button"
                    onClick={handleDownloadResume}
                    className="inline-flex items-center gap-1 px-2.5 py-1 bg-[#0B2A52] text-white rounded-lg text-[11px] font-bold hover:bg-[#071D3A] cursor-pointer shrink-0"
                  >
                    <Download className="w-3 h-3 text-[#18B7C9]" />
                    <span>Resume</span>
                  </button>
                </div>
              ) : (
                <p className="text-[11px] text-slate-400 italic pt-1">No resume attached to this application.</p>
              )}
            </div>
          </div>
        </div>

        {/* SKILLS */}
        <div className="space-y-2">
          <h4 className="text-xs font-extrabold text-[#0B2A52] flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-[#18B7C9]" />
            <span>Student Skills ({(student?.skills || []).length})</span>
          </h4>
          <div className="flex flex-wrap gap-2">
            {(student?.skills || []).length === 0 ? (
              <span className="text-xs text-slate-400 italic">No skills listed by student.</span>
            ) : (
              student.skills.map((s, idx) => (
                <div key={idx} className="px-3 py-1.5 rounded-xl bg-[#F5F8FC] border border-[#EAF2FB] text-xs font-bold text-[#0B2A52] flex items-center gap-1.5">
                  <span>{s.skills?.name || s.skills?.skill_name || 'Skill'}</span>
                  {s.proficiency_level && (
                    <span className="text-[10px] px-1.5 py-0.5 rounded-md bg-[#18B7C9]/20 text-[#0B2A52] font-semibold uppercase">
                      {s.proficiency_level}
                    </span>
                  )}
                </div>
              ))
            )}
          </div>
        </div>

        {/* PROJECTS & INTERNSHIPS */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="space-y-2">
            <h4 className="text-xs font-extrabold text-[#0B2A52] flex items-center gap-2">
              <FolderGit2 className="w-4 h-4 text-[#18B7C9]" />
              <span>Projects &amp; Research ({(student?.projects || []).length})</span>
            </h4>
            {(student?.projects || []).length === 0 ? (
              <p className="text-xs text-slate-400 italic">None recorded.</p>
            ) : (
              student.projects.map((proj) => (
                <div key={proj.id} className="p-3 rounded-2xl bg-[#F5F8FC] border border-[#EAF2FB] text-xs space-y-1">
                  <div className="font-extrabold text-[#0B2A52]">{proj.title}</div>
                  {proj.technologies && <div className="text-[10px] font-semibold text-[#18B7C9]">{proj.technologies}</div>}
                  {proj.description && <div className="text-slate-600">{proj.description}</div>}
                </div>
              ))
            )}
          </div>

          <div className="space-y-2">
            <h4 className="text-xs font-extrabold text-[#0B2A52] flex items-center gap-2">
              <Briefcase className="w-4 h-4 text-[#18B7C9]" />
              <span>Internships &amp; Certifications ({(student?.internships || []).length + (student?.certifications || []).length})</span>
            </h4>
            {(student?.internships || []).length === 0 && (student?.certifications || []).length === 0 ? (
              <p className="text-xs text-slate-400 italic">None recorded.</p>
            ) : (
              <div className="space-y-2">
                {(student?.internships || []).map((int) => (
                  <div key={int.id} className="p-3 rounded-2xl bg-[#F5F8FC] border border-[#EAF2FB] text-xs">
                    <div className="font-extrabold text-[#0B2A52]">{int.title} • {int.company_name}</div>
                    {int.description && <div className="text-slate-600 mt-0.5">{int.description}</div>}
                  </div>
                ))}
                {(student?.certifications || []).map((c) => (
                  <div key={c.id} className="p-2.5 rounded-xl bg-[#F5F8FC] border border-[#EAF2FB] text-xs flex items-center gap-2">
                    <FileCheck2 className="w-3.5 h-3.5 text-[#18B7C9] shrink-0" />
                    <span className="font-bold text-[#0B2A52]">{c.name} ({c.issuer})</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* RECRUITER ACTIONS: STATUS & INTERVIEWS */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2 border-t border-[#EAF2FB]">
          <form onSubmit={handleStatusUpdate} className="p-5 rounded-2xl bg-[#F5F8FC] border border-[#EAF2FB] space-y-3">
            <h4 className="text-xs font-extrabold text-[#0B2A52]">Update Application Status</h4>
            <select
              value={nextStatus}
              onChange={(e) => setNextStatus(e.target.value)}
              className="w-full px-3 py-2 bg-white border border-[#EAF2FB] rounded-xl text-xs font-semibold text-[#0B2A52]"
            >
              {STATUS_OPTIONS.map((opt) => (
                <option key={opt} value={opt}>{opt}</option>
              ))}
            </select>
            <input
              type="text"
              value={statusNote}
              onChange={(e) => setStatusNote(e.target.value)}
              placeholder="Optional status note (e.g. Cleared coding assessment)..."
              className="w-full px-3 py-2 bg-white border border-[#EAF2FB] rounded-xl text-xs font-semibold text-[#0B2A52]"
            />
            <button
              type="submit"
              disabled={updatingStatus}
              className="w-full py-2 bg-[#0B2A52] text-white text-xs font-bold rounded-xl hover:bg-[#071D3A] disabled:opacity-50 cursor-pointer"
            >
              {updatingStatus ? 'Updating...' : 'Save Application Status'}
            </button>
          </form>

          <form onSubmit={handleScheduleInterview} className="p-5 rounded-2xl bg-[#F5F8FC] border border-[#EAF2FB] space-y-2.5">
            <h4 className="text-xs font-extrabold text-[#0B2A52] flex items-center gap-1.5">
              <Calendar className="w-4 h-4 text-[#18B7C9]" />
              <span>Schedule Interview Round</span>
            </h4>
            <div className="grid grid-cols-2 gap-2">
              <input
                type="text"
                required
                value={roundName}
                onChange={(e) => setRoundName(e.target.value)}
                placeholder="Round name"
                className="px-3 py-2 bg-white border border-[#EAF2FB] rounded-xl text-xs font-semibold text-[#0B2A52]"
              />
              <select
                value={interviewMode}
                onChange={(e) => setInterviewMode(e.target.value)}
                className="px-3 py-2 bg-white border border-[#EAF2FB] rounded-xl text-xs font-semibold text-[#0B2A52]"
              >
                <option value="online">Online</option>
                <option value="onsite">Onsite</option>
                <option value="phone">Phone</option>
              </select>
            </div>
            <input
              type="datetime-local"
              required
              value={scheduledAt}
              onChange={(e) => setScheduledAt(e.target.value)}
              className="w-full px-3 py-2 bg-white border border-[#EAF2FB] rounded-xl text-xs font-semibold text-[#0B2A52]"
            />
            <input
              type="text"
              value={interviewMode === 'online' ? meetingLink : venue}
              onChange={(e) => (interviewMode === 'online' ? setMeetingLink(e.target.value) : setVenue(e.target.value))}
              placeholder={interviewMode === 'online' ? 'Meeting link (https://...)' : 'Campus room / office venue'}
              className="w-full px-3 py-2 bg-white border border-[#EAF2FB] rounded-xl text-xs font-semibold text-[#0B2A52]"
            />
            <input
              type="text"
              value={instructions}
              onChange={(e) => setInstructions(e.target.value)}
              placeholder="Candidate instructions (optional)"
              className="w-full px-3 py-2 bg-white border border-[#EAF2FB] rounded-xl text-xs font-semibold text-[#0B2A52]"
            />
            <button
              type="submit"
              disabled={schedulingInterview}
              className="w-full py-2 bg-[#18B7C9] text-white text-xs font-extrabold rounded-xl hover:bg-[#159FB0] disabled:opacity-50 cursor-pointer"
            >
              {schedulingInterview ? 'Scheduling...' : 'Schedule Interview'}
            </button>
          </form>
        </div>

        {/* SCHEDULED INTERVIEWS & STATUS HISTORY */}
        {(interviews.length > 0 || status_history.length > 0) && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {interviews.length > 0 && (
              <div className="space-y-2">
                <h4 className="text-xs font-extrabold text-[#0B2A52]">Scheduled Interviews ({interviews.length})</h4>
                {interviews.map((iv) => (
                  <div key={iv.id} className="p-3 rounded-2xl bg-[#F5F8FC] border border-[#EAF2FB] text-xs space-y-1">
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-[#0B2A52]">{iv.round_name} ({iv.interview_mode})</span>
                      <span className="px-2 py-0.5 rounded-full bg-white border border-[#EAF2FB] text-[10px] font-bold uppercase">
                        {iv.status}
                      </span>
                    </div>
                    <div className="text-[11px] text-slate-500">
                      {new Date(iv.scheduled_at).toLocaleString()}
                    </div>
                    {iv.status === 'scheduled' && (
                      <div className="flex gap-2 pt-1">
                        <button
                          type="button"
                          onClick={() => handleInterviewStatusChange(iv.id, 'completed')}
                          className="px-2.5 py-1 bg-emerald-600 text-white text-[10px] font-bold rounded-lg cursor-pointer"
                        >
                          Mark Completed
                        </button>
                        <button
                          type="button"
                          onClick={() => handleInterviewStatusChange(iv.id, 'cancelled')}
                          className="px-2.5 py-1 bg-rose-600 text-white text-[10px] font-bold rounded-lg cursor-pointer"
                        >
                          Cancel
                        </button>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}

            {status_history.length > 0 && (
              <div className="space-y-2">
                <h4 className="text-xs font-extrabold text-[#0B2A52]">Application Audit Timeline</h4>
                <div className="space-y-1.5 max-h-40 overflow-y-auto">
                  {status_history.map((h) => (
                    <div key={h.id} className="p-2.5 rounded-xl bg-[#F5F8FC] border border-[#EAF2FB] text-[11px] flex items-start gap-2">
                      <Clock className="w-3.5 h-3.5 text-[#18B7C9] shrink-0 mt-0.5" />
                      <div>
                        <span className="font-bold text-[#0B2A52]">
                          {h.previous_status ? `${h.previous_status} → ` : ''}
                          {h.new_status}
                        </span>
                        {h.change_note && <p className="text-slate-500">{h.change_note}</p>}
                        <p className="text-[10px] text-slate-400">{new Date(h.changed_at).toLocaleString()}</p>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        <div className="pt-4 border-t border-[#EAF2FB] flex items-center justify-between text-xs text-slate-400">
          <span className="flex items-center gap-1.5">
            <ShieldCheck className="w-4 h-4 text-emerald-600" />
            <span>Authenticated Company Review Session</span>
          </span>
          <button
            onClick={onClose}
            className="px-5 py-2.5 bg-[#0B2A52] text-white text-xs font-bold rounded-xl hover:bg-[#071D3A] transition-colors cursor-pointer"
          >
            Close
          </button>
        </div>
      </motion.div>
    </div>
  );
};

export default StudentDossierModal;
