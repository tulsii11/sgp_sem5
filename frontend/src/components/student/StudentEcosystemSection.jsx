import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  BookOpen,
  Briefcase,
  CheckCircle2,
  Compass,
  Download,
  FileText,
  FolderGit2,
  Loader2,
  Plus,
  Sparkles,
  Trash2,
  UploadCloud
} from 'lucide-react';
import {
  addStudentBacklog,
  addStudentExperience,
  addStudentPreference,
  addStudentSkill,
  deleteStudentResume,
  getResumeDownloadUrl,
  getStudentResumes,
  removeStudentBacklog,
  removeStudentExperience,
  removeStudentPreference,
  removeStudentSkill,
  updateStudentBacklog,
  uploadStudentResume
} from '../../lib/api';

const MAX_RESUME_BYTES = 2 * 1024 * 1024; // 2 MB limit enforced by Supabase resumes bucket

const fileToBase64 = (file) =>
  new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Failed to read selected file.'));
    reader.readAsDataURL(file);
  });

const StudentEcosystemSection = ({ studentData, onDataChanged }) => {
  const hasAcademicProfile = Boolean(studentData?.hasAcademicProfile);

  // Skills form
  const [skillName, setSkillName] = useState('');
  const [skillCategory, setSkillCategory] = useState('technical');
  const [skillLevel, setSkillLevel] = useState('intermediate');
  const [savingSkill, setSavingSkill] = useState(false);

  // Experience form
  const [expType, setExpType] = useState('project');
  const [expTitle, setExpTitle] = useState('');
  const [expOrg, setExpOrg] = useState('');
  const [expTech, setExpTech] = useState('');
  const [expDesc, setExpDesc] = useState('');
  const [savingExp, setSavingExp] = useState(false);

  // Backlog form
  const [backlogSubject, setBacklogSubject] = useState('');
  const [backlogSem, setBacklogSem] = useState('1');
  const [backlogStatus, setBacklogStatus] = useState('active');
  const [savingBacklog, setSavingBacklog] = useState(false);

  // Preference form
  const [prefType, setPrefType] = useState('job_role');
  const [prefValue, setPrefValue] = useState('');
  const [savingPref, setSavingPref] = useState(false);

  // Resumes state
  const [resumes, setResumes] = useState([]);
  const [loadingResumes, setLoadingResumes] = useState(false);
  const [uploadingResume, setUploadingResume] = useState(false);

  // Shared section notice
  const [notice, setNotice] = useState({ type: '', text: '', section: 'global' });

  const loadResumes = useCallback(async () => {
    if (!hasAcademicProfile) {
      setResumes([]);
      return;
    }
    setLoadingResumes(true);
    try {
      const res = await getStudentResumes();
      setResumes(Array.isArray(res?.resumes) ? res.resumes : []);
    } catch {
      setResumes([]);
    } finally {
      setLoadingResumes(false);
    }
  }, [hasAcademicProfile]);

  useEffect(() => {
    loadResumes();
  }, [loadResumes]);

  const showNotice = (type, text, section = 'global') => {
    setNotice({ type, text, section });
  };

  const renderNoticeBanner = (section, extraClass = '') => {
    if (!notice.text || notice.section !== section) return null;
    return (
      <div
        className={`p-3.5 rounded-2xl flex items-center gap-2 text-xs font-semibold border ${
          notice.type === 'success'
            ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
            : 'bg-red-50 border-red-200 text-red-700'
        } ${extraClass}`.trim()}
      >
        {notice.type === 'success' ? (
          <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
        ) : (
          <AlertCircle className="w-4 h-4 text-red-600 shrink-0" />
        )}
        <span>{notice.text}</span>
      </div>
    );
  };

  const handleAddSkill = async (e) => {
    e.preventDefault();
    if (!skillName.trim()) return;
    setSavingSkill(true);
    setNotice({ type: '', text: '', section: 'skills' });
    try {
      await addStudentSkill({
        skillName: skillName.trim(),
        category: skillCategory,
        proficiencyLevel: skillLevel
      });
      setSkillName('');
      showNotice('success', 'Skill saved to skills & student_skills.', 'skills');
      await onDataChanged();
    } catch (err) {
      showNotice('error', err.message || 'Unable to add skill.', 'skills');
    } finally {
      setSavingSkill(false);
    }
  };

  const handleRemoveSkill = async (skillId) => {
    setNotice({ type: '', text: '', section: 'skills' });
    try {
      await removeStudentSkill(skillId);
      await onDataChanged();
    } catch (err) {
      showNotice('error', err.message || 'Unable to remove skill.', 'skills');
    }
  };

  const handleAddExperience = async (e) => {
    e.preventDefault();
    if (!expTitle.trim()) return;
    setSavingExp(true);
    setNotice({ type: '', text: '' });
    try {
      await addStudentExperience({
        experienceType: expType,
        title: expTitle.trim(),
        organizationName: expOrg.trim() || null,
        technologies: expTech,
        description: expDesc.trim() || null
      });
      setExpTitle('');
      setExpOrg('');
      setExpTech('');
      setExpDesc('');
      showNotice('success', 'Experience added to student_experiences.');
      await onDataChanged();
    } catch (err) {
      showNotice('error', err.message || 'Unable to add experience.');
    } finally {
      setSavingExp(false);
    }
  };

  const handleRemoveExperience = async (id) => {
    try {
      await removeStudentExperience(id);
      await onDataChanged();
    } catch (err) {
      showNotice('error', err.message || 'Unable to remove experience.');
    }
  };

  const handleAddBacklog = async (e) => {
    e.preventDefault();
    if (!backlogSubject.trim()) return;
    setSavingBacklog(true);
    setNotice({ type: '', text: '' });
    try {
      await addStudentBacklog({
        subjectName: backlogSubject.trim(),
        semester: Number(backlogSem),
        status: backlogStatus
      });
      setBacklogSubject('');
      showNotice('success', 'Backlog recorded in student_backlogs.');
      await onDataChanged();
    } catch (err) {
      showNotice('error', err.message || 'Unable to save backlog.');
    } finally {
      setSavingBacklog(false);
    }
  };

  const handleToggleBacklog = async (backlog) => {
    const nextStatus = backlog.status === 'active' ? 'cleared' : 'active';
    try {
      await updateStudentBacklog(backlog.id, nextStatus);
      await onDataChanged();
    } catch (err) {
      showNotice('error', err.message || 'Unable to update backlog status.');
    }
  };

  const handleRemoveBacklog = async (id) => {
    try {
      await removeStudentBacklog(id);
      await onDataChanged();
    } catch (err) {
      showNotice('error', err.message || 'Unable to remove backlog.');
    }
  };

  const handleAddPreference = async (e) => {
    e.preventDefault();
    if (!prefValue.trim()) return;
    setSavingPref(true);
    setNotice({ type: '', text: '', section: 'preferences' });
    try {
      await addStudentPreference({
        preferenceType: prefType,
        preferenceValue: prefValue.trim()
      });
      setPrefValue('');
      showNotice('success', 'Job preference saved to student_job_preferences.', 'preferences');
      await onDataChanged();
    } catch (err) {
      showNotice('error', err.message || 'Unable to save preference.', 'preferences');
    } finally {
      setSavingPref(false);
    }
  };

  const handleRemovePreference = async (id) => {
    try {
      await removeStudentPreference(id);
      await onDataChanged();
    } catch (err) {
      showNotice('error', err.message || 'Unable to remove preference.', 'preferences');
    }
  };

  const handleResumeSelect = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setNotice({ type: '', text: '' });

    if (file.size > MAX_RESUME_BYTES) {
      showNotice('error', 'Resume exceeds the 2 MB storage bucket limit. Please upload a PDF or DOCX under 2 MB.');
      return;
    }

    const lowerName = file.name.toLowerCase();
    if (!lowerName.endsWith('.pdf') && !lowerName.endsWith('.docx')) {
      showNotice('error', 'Only .pdf and .docx resume files are supported.');
      return;
    }

    setUploadingResume(true);
    try {
      const fileBase64 = await fileToBase64(file);
      const res = await uploadStudentResume({
        fileName: file.name,
        mimeType: file.type,
        fileBase64
      });
      showNotice('success', res?.message || 'Resume uploaded to Supabase Storage and analyzed.');
      await Promise.all([loadResumes(), onDataChanged()]);
    } catch (err) {
      showNotice('error', err.message || 'Resume upload failed.');
    } finally {
      setUploadingResume(false);
    }
  };

  const handleDownloadResume = async (resumeId) => {
    try {
      const res = await getResumeDownloadUrl(resumeId);
      if (res?.url) {
        window.open(res.url, '_blank', 'noopener,noreferrer');
      }
    } catch (err) {
      showNotice('error', err.message || 'Unable to download resume.');
    }
  };

  const handleDeleteResume = async (resumeId) => {
    try {
      await deleteStudentResume(resumeId);
      showNotice('success', 'Resume removed from Storage and database.');
      await Promise.all([loadResumes(), onDataChanged()]);
    } catch (err) {
      showNotice('error', err.message || 'Unable to delete resume.');
    }
  };

  const activeResume = resumes.find((r) => r.is_active) || resumes[0] || studentData?.activeResume || null;
  const skillDetails = studentData?.skillDetails || [];
  const experiences = studentData?.experiences || [];
  const backlogs = studentData?.backlogs || [];
  const preferences = studentData?.preferences || [];

  return (
    <div className="space-y-8 mt-8 pt-8 border-t border-[#EAF2FB]">
      {!hasAcademicProfile && (
        <div className="p-4 bg-amber-50 border border-amber-200 rounded-2xl flex items-center gap-2.5 text-xs font-semibold text-amber-800">
          <AlertCircle className="w-4 h-4 text-amber-600 shrink-0" />
          <span>Save your Academic Profile above first to enable adding skills, projects, backlogs, preferences, and resumes.</span>
        </div>
      )}

      {renderNoticeBanner('global')}

      {/* 1. RESUME UPLOAD & STORAGE-BACKED ATS PREVIEW */}
      <div>
        <h3 className="text-base font-extrabold text-[#0B2A52] mb-4">Resume Upload & ATS Storage</h3>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <div className="border-2 border-dashed border-[#18B7C9]/40 rounded-3xl p-8 text-center flex flex-col items-center justify-center bg-[#F5F8FC]/60">
            <UploadCloud className="w-12 h-12 text-[#18B7C9] mb-3" />
            <h4 className="text-sm font-bold text-[#0B2A52]">Upload Resume to Private Vault</h4>
            <p className="text-xs text-slate-500 mt-1 mb-4">Supports PDF, DOCX (Max size 2 MB)</p>

            <label
              className={`px-4 py-2.5 bg-[#0B2A52] text-white text-xs font-bold rounded-xl shadow-md transition-colors inline-flex items-center gap-2 ${
                !hasAcademicProfile || uploadingResume
                  ? 'opacity-50 cursor-not-allowed'
                  : 'hover:bg-[#071D3A] cursor-pointer'
              }`}
            >
              {uploadingResume ? (
                <>
                  <Loader2 className="w-4 h-4 text-[#18B7C9] animate-spin" />
                  <span>Uploading & Parsing...</span>
                </>
              ) : (
                <>
                  <FileText className="w-4 h-4 text-[#18B7C9]" />
                  <span>Select Resume File</span>
                </>
              )}
              <input
                type="file"
                accept=".pdf,.docx"
                disabled={!hasAcademicProfile || uploadingResume}
                className="hidden"
                onChange={handleResumeSelect}
              />
            </label>
          </div>

          <div className="p-6 rounded-3xl border border-[#EAF2FB] bg-white flex flex-col justify-between shadow-xs">
            {loadingResumes ? (
              <div className="flex items-center justify-center py-10 text-xs font-semibold text-slate-500 gap-2">
                <Loader2 className="w-4 h-4 animate-spin text-[#18B7C9]" />
                <span>Loading resumes...</span>
              </div>
            ) : activeResume ? (
              <>
                <div>
                  <div className="flex items-center justify-between pb-3 border-b border-[#EAF2FB] mb-3">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <FileText className="w-5 h-5 text-[#18B7C9] shrink-0" />
                      <div className="min-w-0">
                        <h4 className="text-xs font-bold text-[#0B2A52] truncate">{activeResume.file_name}</h4>
                        <span className="text-[10px] text-slate-400 font-semibold">
                          {activeResume.file_size_bytes ? `${Math.round(activeResume.file_size_bytes / 1024)} KB` : 'Stored'} • Uploaded{' '}
                          {activeResume.uploaded_at ? new Date(activeResume.uploaded_at).toLocaleDateString() : 'Recently'}
                        </span>
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => handleDownloadResume(activeResume.id)}
                        className="p-1.5 rounded-lg bg-[#EAF2FB] text-[#0B2A52] hover:bg-[#18B7C9] hover:text-white transition-colors cursor-pointer"
                        title="Download Resume"
                      >
                        <Download className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteResume(activeResume.id)}
                        className="p-1.5 rounded-lg bg-red-50 text-red-600 hover:bg-red-100 transition-colors cursor-pointer"
                        title="Delete Resume"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  <h5 className="text-xs font-bold text-[#0B2A52] mb-2">Extracted Skills:</h5>
                  <div className="flex flex-wrap gap-1.5 mb-4">
                    {Array.isArray(activeResume.extracted_skills) && activeResume.extracted_skills.length > 0 ? (
                      activeResume.extracted_skills.map((skill) => (
                        <span key={skill} className="px-2.5 py-1 rounded-lg bg-[#F5F8FC] text-[#0B2A52] border border-[#EAF2FB] text-[10px] font-bold">
                          {skill}
                        </span>
                      ))
                    ) : (
                      <span className="text-[11px] text-slate-400">No keyword tags matched yet.</span>
                    )}
                  </div>
                </div>

                <div className="p-3 bg-emerald-50 rounded-2xl border border-emerald-200 text-xs text-emerald-800 font-semibold">
                  ATS Readiness Score: <strong>{activeResume.ats_score ?? 65}%</strong> • Stored securely in private `resumes` bucket.
                </div>
              </>
            ) : (
              <div className="text-center py-8 text-xs text-slate-500">
                No resume uploaded yet. Upload a PDF or DOCX (max 2 MB) to save it in Supabase Storage and unlock job attachments.
              </div>
            )}
          </div>
        </div>
      </div>

      {/* 2. SKILLS (skills + student_skills) */}
      <div className="bg-[#F5F8FC]/70 rounded-3xl p-6 border border-[#EAF2FB]">
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-[#18B7C9]" />
            <h3 className="text-sm font-extrabold text-[#0B2A52]">Technical & Soft Skills ({skillDetails.length})</h3>
          </div>
        </div>

        <form onSubmit={handleAddSkill} className="grid grid-cols-1 sm:grid-cols-4 gap-3 mb-4">
          <input
            type="text"
            disabled={!hasAcademicProfile || savingSkill}
            value={skillName}
            onChange={(e) => setSkillName(e.target.value)}
            placeholder="e.g. React.js, Python, SQL"
            className="sm:col-span-2 px-3.5 py-2 bg-white border border-[#EAF2FB] rounded-xl text-xs font-semibold text-[#0B2A52]"
          />
          <select
            disabled={!hasAcademicProfile || savingSkill}
            value={skillLevel}
            onChange={(e) => setSkillLevel(e.target.value)}
            className="px-3 py-2 bg-white border border-[#EAF2FB] rounded-xl text-xs font-semibold text-[#0B2A52]"
          >
            <option value="beginner">Beginner</option>
            <option value="intermediate">Intermediate</option>
            <option value="advanced">Advanced</option>
          </select>
          <div className="flex gap-2">
            <select
              disabled={!hasAcademicProfile || savingSkill}
              value={skillCategory}
              onChange={(e) => setSkillCategory(e.target.value)}
              className="flex-1 px-2.5 py-2 bg-white border border-[#EAF2FB] rounded-xl text-xs font-semibold text-[#0B2A52]"
            >
              <option value="technical">Technical</option>
              <option value="programming_language">Language</option>
              <option value="framework">Framework</option>
              <option value="database">Database</option>
              <option value="tool">Tool</option>
              <option value="soft_skill">Soft Skill</option>
            </select>
            <button
              type="submit"
              disabled={!hasAcademicProfile || savingSkill}
              className="px-4 py-2 bg-[#0B2A52] text-white text-xs font-bold rounded-xl hover:bg-[#071D3A] disabled:opacity-50 inline-flex items-center gap-1 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5 text-[#18B7C9]" />
              <span>Add</span>
            </button>
          </div>
        </form>

        {renderNoticeBanner('skills', 'mb-3')}

        <div className="flex flex-wrap gap-2">
          {skillDetails.length === 0 ? (
            <span className="text-xs text-slate-400">No skills added yet.</span>
          ) : (
            skillDetails.map((s) => (
              <span
                key={s.id || s.name}
                className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-white border border-[#EAF2FB] text-xs font-bold text-[#0B2A52] shadow-2xs"
              >
                <span>{s.name}</span>
                <span className="text-[10px] font-semibold text-[#18B7C9] uppercase">{s.proficiencyLevel}</span>
                {s.id && (
                  <button
                    type="button"
                    onClick={() => handleRemoveSkill(s.id)}
                    className="text-slate-400 hover:text-red-600 cursor-pointer"
                    title="Remove skill"
                  >
                    <Trash2 className="w-3 h-3" />
                  </button>
                )}
              </span>
            ))
          )}
        </div>
      </div>

      {/* 3. PROJECTS, INTERNSHIPS & CERTIFICATIONS (student_experiences) */}
      <div className="bg-[#F5F8FC]/70 rounded-3xl p-6 border border-[#EAF2FB]">
        <div className="flex items-center gap-2 mb-4">
          <FolderGit2 className="w-4 h-4 text-[#18B7C9]" />
          <h3 className="text-sm font-extrabold text-[#0B2A52]">Projects, Internships & Certifications ({experiences.length})</h3>
        </div>

        <form onSubmit={handleAddExperience} className="grid grid-cols-1 md:grid-cols-3 gap-3 mb-4">
          <select
            disabled={!hasAcademicProfile || savingExp}
            value={expType}
            onChange={(e) => setExpType(e.target.value)}
            className="px-3 py-2 bg-white border border-[#EAF2FB] rounded-xl text-xs font-semibold text-[#0B2A52]"
          >
            <option value="project">Project</option>
            <option value="internship">Internship</option>
            <option value="work">Work Experience</option>
            <option value="research">Research</option>
            <option value="certification">Certification</option>
          </select>
          <input
            type="text"
            disabled={!hasAcademicProfile || savingExp}
            value={expTitle}
            onChange={(e) => setExpTitle(e.target.value)}
            placeholder="Title (e.g. AI Placement Predictor)"
            className="px-3.5 py-2 bg-white border border-[#EAF2FB] rounded-xl text-xs font-semibold text-[#0B2A52]"
          />
          <input
            type="text"
            disabled={!hasAcademicProfile || savingExp}
            value={expOrg}
            onChange={(e) => setExpOrg(e.target.value)}
            placeholder="Organization / Tech (optional)"
            className="px-3.5 py-2 bg-white border border-[#EAF2FB] rounded-xl text-xs font-semibold text-[#0B2A52]"
          />
          <input
            type="text"
            disabled={!hasAcademicProfile || savingExp}
            value={expTech}
            onChange={(e) => setExpTech(e.target.value)}
            placeholder="Technologies comma-separated (React, Python)"
            className="md:col-span-2 px-3.5 py-2 bg-white border border-[#EAF2FB] rounded-xl text-xs font-semibold text-[#0B2A52]"
          />
          <button
            type="submit"
            disabled={!hasAcademicProfile || savingExp}
            className="px-4 py-2 bg-[#0B2A52] text-white text-xs font-bold rounded-xl hover:bg-[#071D3A] disabled:opacity-50 inline-flex items-center justify-center gap-1 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5 text-[#18B7C9]" />
            <span>{savingExp ? 'Saving...' : 'Add Experience'}</span>
          </button>
          <input
            type="text"
            disabled={!hasAcademicProfile || savingExp}
            value={expDesc}
            onChange={(e) => setExpDesc(e.target.value)}
            placeholder="Short summary (optional)"
            className="md:col-span-3 px-3.5 py-2 bg-white border border-[#EAF2FB] rounded-xl text-xs font-medium text-[#0B2A52]"
          />
        </form>

        <div className="space-y-2.5">
          {experiences.length === 0 ? (
            <p className="text-xs text-slate-400">No projects, internships, or certifications added yet.</p>
          ) : (
            experiences.map((exp) => (
              <div key={exp.id} className="p-3.5 bg-white rounded-2xl border border-[#EAF2FB] flex items-start justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="px-2 py-0.5 rounded-full bg-[#EAF2FB] text-[#0B2A52] text-[10px] font-extrabold uppercase">
                      {exp.experience_type}
                    </span>
                    <span className="text-xs font-extrabold text-[#0B2A52]">{exp.title}</span>
                    {exp.organization_name && <span className="text-[11px] text-slate-500">• {exp.organization_name}</span>}
                  </div>
                  {exp.description && <p className="text-[11px] text-slate-600 mt-1">{exp.description}</p>}
                  {Array.isArray(exp.technologies) && exp.technologies.length > 0 && (
                    <div className="flex flex-wrap gap-1 mt-1.5">
                      {exp.technologies.map((tech) => (
                        <span key={tech} className="px-2 py-0.5 rounded bg-[#F5F8FC] text-[10px] font-semibold text-slate-600">
                          {tech}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => handleRemoveExperience(exp.id)}
                  className="p-1.5 text-slate-400 hover:text-red-600 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            ))
          )}
        </div>
      </div>

      {/* 4. BACKLOGS & JOB PREFERENCES */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <div className="bg-[#F5F8FC]/70 rounded-3xl p-6 border border-[#EAF2FB]">
          <div className="flex items-center gap-2 mb-4">
            <BookOpen className="w-4 h-4 text-[#18B7C9]" />
            <h3 className="text-sm font-extrabold text-[#0B2A52]">Academic Backlogs ({backlogs.length})</h3>
          </div>

          <form onSubmit={handleAddBacklog} className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 mb-4">
            <input
              type="text"
              disabled={!hasAcademicProfile || savingBacklog}
              value={backlogSubject}
              onChange={(e) => setBacklogSubject(e.target.value)}
              placeholder="Subject name"
              className="sm:col-span-3 px-3 py-2 bg-white border border-[#EAF2FB] rounded-xl text-xs font-semibold text-[#0B2A52]"
            />
            <input
              type="number"
              min="1"
              max="12"
              disabled={!hasAcademicProfile || savingBacklog}
              value={backlogSem}
              onChange={(e) => setBacklogSem(e.target.value)}
              placeholder="Sem"
              className="px-3 py-2 bg-white border border-[#EAF2FB] rounded-xl text-xs font-semibold text-[#0B2A52]"
            />
            <select
              disabled={!hasAcademicProfile || savingBacklog}
              value={backlogStatus}
              onChange={(e) => setBacklogStatus(e.target.value)}
              className="px-3 py-2 bg-white border border-[#EAF2FB] rounded-xl text-xs font-semibold text-[#0B2A52]"
            >
              <option value="active">Active</option>
              <option value="cleared">Cleared</option>
            </select>
            <button
              type="submit"
              disabled={!hasAcademicProfile || savingBacklog}
              className="px-3 py-2 bg-[#0B2A52] text-white text-xs font-bold rounded-xl hover:bg-[#071D3A] disabled:opacity-50 cursor-pointer"
            >
              Add Backlog
            </button>
          </form>

          <div className="space-y-2">
            {backlogs.length === 0 ? (
              <p className="text-xs text-slate-400">No backlogs recorded (0 active).</p>
            ) : (
              backlogs.map((b) => (
                <div key={b.id} className="p-2.5 bg-white rounded-xl border border-[#EAF2FB] flex items-center justify-between gap-2 text-xs">
                  <div>
                    <span className="font-bold text-[#0B2A52]">{b.subject_name}</span>
                    <span className="text-slate-400 ml-2">Sem {b.semester}</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => handleToggleBacklog(b)}
                      className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold uppercase cursor-pointer ${
                        b.status === 'active' ? 'bg-amber-100 text-amber-800' : 'bg-emerald-100 text-emerald-700'
                      }`}
                    >
                      {b.status}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleRemoveBacklog(b.id)}
                      className="text-slate-400 hover:text-red-600 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>

        <div className="bg-[#F5F8FC]/70 rounded-3xl p-6 border border-[#EAF2FB]">
          <div className="flex items-center gap-2 mb-4">
            <Compass className="w-4 h-4 text-[#18B7C9]" />
            <h3 className="text-sm font-extrabold text-[#0B2A52]">Job Preferences ({preferences.length})</h3>
          </div>

          <form onSubmit={handleAddPreference} className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 mb-4">
            <select
              disabled={!hasAcademicProfile || savingPref}
              value={prefType}
              onChange={(e) => setPrefType(e.target.value)}
              className="px-3 py-2 bg-white border border-[#EAF2FB] rounded-xl text-xs font-semibold text-[#0B2A52]"
            >
              <option value="job_role">Job Role</option>
              <option value="location">Location</option>
            </select>
            <input
              type="text"
              disabled={!hasAcademicProfile || savingPref}
              value={prefValue}
              onChange={(e) => setPrefValue(e.target.value)}
              placeholder={
                prefType === 'location'
                  ? 'e.g. Bengaluru, Mumbai, Remote'
                  : 'e.g. Software Engineer, Data Analyst'
              }
              className="sm:col-span-2 px-3 py-2 bg-white border border-[#EAF2FB] rounded-xl text-xs font-semibold text-[#0B2A52]"
            />
            <button
              type="submit"
              disabled={!hasAcademicProfile || savingPref}
              className="sm:col-span-3 px-3 py-2 bg-[#0B2A52] text-white text-xs font-bold rounded-xl hover:bg-[#071D3A] disabled:opacity-50 inline-flex items-center justify-center gap-1 cursor-pointer"
            >
              <Briefcase className="w-3.5 h-3.5 text-[#18B7C9]" />
              <span>Save Preference</span>
            </button>
          </form>

          {renderNoticeBanner('preferences', 'mb-3')}

          <div className="flex flex-wrap gap-2">
            {preferences.length === 0 ? (
              <p className="text-xs text-slate-400">No job preferences set yet.</p>
            ) : (
              preferences.map((p) => (
                <span
                  key={p.id}
                  className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-white border border-[#EAF2FB] text-xs font-bold text-[#0B2A52]"
                >
                  <span className="text-[10px] uppercase text-[#18B7C9]">
                    {p.preference_type === 'job_role' ? 'Job Role' : p.preference_type}:
                  </span>
                  <span>{p.preference_value}</span>
                  <button
                    type="button"
                    onClick={() => handleRemovePreference(p.id)}
                    className="text-slate-400 hover:text-red-600 cursor-pointer"
                  >
                    <Trash2 className="w-3 h-3" />
                  </button>
                </span>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

export default StudentEcosystemSection;
