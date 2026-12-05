import { useState, useEffect } from 'react';
import { motion } from 'framer-motion';
import {
  Briefcase,
  MapPin,
  DollarSign,
  Calendar,
  X,
  Search,
  Check,
  AlertCircle,
  RefreshCw,
  Save,
  Sparkles,
  Plus,
  GraduationCap
} from 'lucide-react';
import { companyService } from '../../services/companyService';

export const CompanyJobForm = ({ companyId, jobToEdit = null, onSuccess, onCancel }) => {
  const existingCrit = (jobToEdit?.eligibility_criteria || [])[0] || {};

  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  // Live public.jobs fields
  const [title, setTitle] = useState(jobToEdit?.title || '');
  const [employmentType, setEmploymentType] = useState(jobToEdit?.employment_type || 'full_time');
  const [workMode, setWorkMode] = useState(jobToEdit?.work_mode || 'onsite');
  const [location, setLocation] = useState(jobToEdit?.location || '');
  const [salaryMin, setSalaryMin] = useState(
    jobToEdit?.salary_min !== null && jobToEdit?.salary_min !== undefined ? String(jobToEdit.salary_min) : ''
  );
  const [salaryMax, setSalaryMax] = useState(
    jobToEdit?.salary_max !== null && jobToEdit?.salary_max !== undefined ? String(jobToEdit.salary_max) : ''
  );
  const [openings, setOpenings] = useState(jobToEdit?.openings ? String(jobToEdit.openings) : '1');
  const [status, setStatus] = useState(jobToEdit?.status || 'published');
  const [deadline, setDeadline] = useState(
    jobToEdit?.application_deadline
      ? new Date(jobToEdit.application_deadline).toISOString().split('T')[0]
      : ''
  );
  const [externalUrl, setExternalUrl] = useState(jobToEdit?.external_application_url || '');
  const [description, setDescription] = useState(jobToEdit?.description || '');

  // Live public.job_eligibility_criteria fields (optional rule)
  const [includeEligibility, setIncludeEligibility] = useState(Boolean(existingCrit.id));
  const [critDegree, setCritDegree] = useState(existingCrit.degree || 'B.Tech');
  const [critBranch, setCritBranch] = useState(existingCrit.branch || 'CE');
  const [critGradYear, setCritGradYear] = useState(
    existingCrit.graduation_year ? String(existingCrit.graduation_year) : '2026'
  );
  const [critMinCgpa, setCritMinCgpa] = useState(
    existingCrit.min_cgpa !== null && existingCrit.min_cgpa !== undefined ? String(existingCrit.min_cgpa) : '7.0'
  );
  const [critMaxBacklogs, setCritMaxBacklogs] = useState(
    existingCrit.max_active_backlogs !== null && existingCrit.max_active_backlogs !== undefined
      ? String(existingCrit.max_active_backlogs)
      : '0'
  );

  // Skills catalog & selection
  const [allSkills, setAllSkills] = useState([]);
  const [selectedSkills, setSelectedSkills] = useState(
    (jobToEdit?.required_skills || []).map((s) => (typeof s === 'string' ? s : s.id))
  );
  const [skillSearch, setSkillSearch] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('All');
  const [newSkillName, setNewSkillName] = useState('');
  const [newSkillCat, setNewSkillCat] = useState('technical');
  const [addingSkill, setAddingSkill] = useState(false);

  const loadSkills = async () => {
    try {
      const skills = await companyService.getAvailableSkills();
      setAllSkills(skills);
    } catch (err) {
      console.error('Failed to load skills catalog:', err);
    }
  };

  useEffect(() => {
    loadSkills();
  }, []);

  const categories = ['All', ...new Set(allSkills.map((s) => s.category).filter(Boolean))];

  const filteredSkills = allSkills.filter((s) => {
    const label = (s.name || s.skill_name || '').toLowerCase();
    const matchesSearch = label.includes(skillSearch.toLowerCase());
    const matchesCat = selectedCategory === 'All' || s.category === selectedCategory;
    return matchesSearch && matchesCat;
  });

  const toggleSkill = (skillId) => {
    setSelectedSkills((prev) =>
      prev.includes(skillId) ? prev.filter((id) => id !== skillId) : [...prev, skillId]
    );
  };

  const handleQuickCreateSkill = async () => {
    const trimmed = newSkillName.trim();
    if (!trimmed) return;
    setAddingSkill(true);
    setErrorMsg('');
    try {
      const created = await companyService.addSkillToCatalog({
        skillName: trimmed,
        category: newSkillCat
      });
      if (created?.id) {
        setAllSkills((prev) => (prev.some((s) => s.id === created.id) ? prev : [...prev, created]));
        setSelectedSkills((prev) => (prev.includes(created.id) ? prev : [...prev, created.id]));
        setNewSkillName('');
      }
    } catch (err) {
      setErrorMsg(err.message || 'Unable to register skill in catalog.');
    } finally {
      setAddingSkill(false);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setErrorMsg('');

    if (!title.trim()) {
      setErrorMsg('Job Title is required.');
      return;
    }
    if (!description.trim()) {
      setErrorMsg('Job description is required.');
      return;
    }

    setLoading(true);
    try {
      const payload = {
        title: title.trim(),
        employment_type: employmentType,
        work_mode: workMode,
        location: location.trim() || null,
        salary_min: salaryMin !== '' ? Number(salaryMin) : null,
        salary_max: salaryMax !== '' ? Number(salaryMax) : null,
        openings: Number(openings) || 1,
        status,
        application_deadline: deadline || null,
        external_application_url: externalUrl.trim() || null,
        description: description.trim()
      };

      const eligibilityCriteria = includeEligibility
        ? [
            {
              degree: critDegree.trim(),
              branch: critBranch.trim(),
              graduation_year: Number(critGradYear),
              min_cgpa: critMinCgpa !== '' ? Number(critMinCgpa) : null,
              cgpa_scale: 10.0,
              max_active_backlogs: critMaxBacklogs !== '' ? Number(critMaxBacklogs) : null
            }
          ]
        : [];

      if (jobToEdit?.id) {
        await companyService.updateJob({
          jobId: jobToEdit.id,
          jobData: payload,
          skillIds: selectedSkills,
          eligibilityCriteria
        });
      } else {
        await companyService.createJob({
          companyId,
          jobData: payload,
          skillIds: selectedSkills,
          eligibilityCriteria
        });
      }

      if (onSuccess) onSuccess();
    } catch (err) {
      console.error('Job save error:', err);
      setErrorMsg(err.message || 'Failed to save job opening.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <motion.div
      initial={{ opacity: 0, scale: 0.98 }}
      animate={{ opacity: 1, scale: 1 }}
      className="bg-white rounded-3xl p-6 sm:p-8 border border-[#EAF2FB] shadow-xs"
    >
      <div className="flex items-center justify-between pb-4 mb-6 border-b border-[#EAF2FB]">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-[#18B7C9]/15 text-[#18B7C9] flex items-center justify-center font-bold">
            <Briefcase className="w-5 h-5" />
          </div>
          <div>
            <h3 className="text-base font-extrabold text-[#0B2A52]">
              {jobToEdit ? 'Edit Placement Opening' : 'Create New Campus Drive Opening'}
            </h3>
            <p className="text-[11px] text-slate-400 font-medium">
              Persisted to public.jobs, public.job_skills &amp; public.job_eligibility_criteria
            </p>
          </div>
        </div>

        {onCancel && (
          <button
            type="button"
            onClick={onCancel}
            className="p-2 rounded-xl text-slate-400 hover:text-slate-600 hover:bg-slate-100 transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        )}
      </div>

      {errorMsg && (
        <div className="p-4 mb-6 bg-rose-50 border border-rose-200 rounded-2xl flex items-center gap-3 text-xs font-bold text-rose-800">
          <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-6">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="md:col-span-2">
            <label className="block text-xs font-bold text-[#0B2A52] mb-1.5">
              Job / Role Title <span className="text-rose-500">*</span>
            </label>
            <input
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. Software Development Engineer"
              className="w-full px-4 py-2.5 bg-[#F5F8FC] border border-[#EAF2FB] rounded-xl text-xs font-semibold text-[#0B2A52] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#18B7C9]"
            />
          </div>

          <div>
            <label className="block text-xs font-bold text-[#0B2A52] mb-1.5">Employment Type</label>
            <select
              value={employmentType}
              onChange={(e) => setEmploymentType(e.target.value)}
              className="w-full px-4 py-2.5 bg-[#F5F8FC] border border-[#EAF2FB] rounded-xl text-xs font-semibold text-[#0B2A52]"
            >
              <option value="full_time">Full Time</option>
              <option value="internship">Internship</option>
              <option value="part_time">Part Time</option>
              <option value="contract">Contract</option>
            </select>
          </div>

          <div>
            <label className="block text-xs font-bold text-[#0B2A52] mb-1.5">Work Mode</label>
            <select
              value={workMode}
              onChange={(e) => setWorkMode(e.target.value)}
              className="w-full px-4 py-2.5 bg-[#F5F8FC] border border-[#EAF2FB] rounded-xl text-xs font-semibold text-[#0B2A52]"
            >
              <option value="onsite">Onsite</option>
              <option value="hybrid">Hybrid</option>
              <option value="remote">Remote</option>
            </select>
          </div>

          <div>
            <label className="block text-xs font-bold text-[#0B2A52] mb-1.5">Work Location</label>
            <div className="relative">
              <MapPin className="w-4 h-4 text-slate-400 absolute left-3.5 top-3 pointer-events-none" />
              <input
                type="text"
                value={location}
                onChange={(e) => setLocation(e.target.value)}
                placeholder="e.g. Bengaluru / Pune"
                className="w-full pl-10 pr-4 py-2.5 bg-[#F5F8FC] border border-[#EAF2FB] rounded-xl text-xs font-semibold text-[#0B2A52]"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-bold text-[#0B2A52] mb-1.5">Openings</label>
              <input
                type="number"
                min="1"
                value={openings}
                onChange={(e) => setOpenings(e.target.value)}
                className="w-full px-3.5 py-2.5 bg-[#F5F8FC] border border-[#EAF2FB] rounded-xl text-xs font-semibold text-[#0B2A52]"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-[#0B2A52] mb-1.5">Drive Status</label>
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value)}
                className="w-full px-3 py-2.5 bg-[#F5F8FC] border border-[#EAF2FB] rounded-xl text-xs font-semibold text-[#0B2A52]"
              >
                <option value="published">Published (Open)</option>
                <option value="draft">Draft</option>
                <option value="closed">Closed</option>
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-bold text-[#0B2A52] mb-1.5">Min Salary (LPA)</label>
            <div className="relative">
              <DollarSign className="w-4 h-4 text-slate-400 absolute left-3.5 top-3 pointer-events-none" />
              <input
                type="number"
                step="0.5"
                min="0"
                value={salaryMin}
                onChange={(e) => setSalaryMin(e.target.value)}
                placeholder="e.g. 8"
                className="w-full pl-10 pr-4 py-2.5 bg-[#F5F8FC] border border-[#EAF2FB] rounded-xl text-xs font-semibold text-[#0B2A52]"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-bold text-[#0B2A52] mb-1.5">Max Salary (LPA)</label>
            <div className="relative">
              <DollarSign className="w-4 h-4 text-slate-400 absolute left-3.5 top-3 pointer-events-none" />
              <input
                type="number"
                step="0.5"
                min="0"
                value={salaryMax}
                onChange={(e) => setSalaryMax(e.target.value)}
                placeholder="e.g. 14"
                className="w-full pl-10 pr-4 py-2.5 bg-[#F5F8FC] border border-[#EAF2FB] rounded-xl text-xs font-semibold text-[#0B2A52]"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-bold text-[#0B2A52] mb-1.5">Application Deadline</label>
            <div className="relative">
              <Calendar className="w-4 h-4 text-slate-400 absolute left-3.5 top-3 pointer-events-none" />
              <input
                type="date"
                value={deadline}
                onChange={(e) => setDeadline(e.target.value)}
                className="w-full pl-10 pr-4 py-2.5 bg-[#F5F8FC] border border-[#EAF2FB] rounded-xl text-xs font-semibold text-[#0B2A52]"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-bold text-[#0B2A52] mb-1.5">External Apply Link (Optional)</label>
            <input
              type="url"
              value={externalUrl}
              onChange={(e) => setExternalUrl(e.target.value)}
              placeholder="https://careers.example.com/job/123"
              className="w-full px-4 py-2.5 bg-[#F5F8FC] border border-[#EAF2FB] rounded-xl text-xs font-semibold text-[#0B2A52]"
            />
          </div>

          <div className="md:col-span-2">
            <label className="block text-xs font-bold text-[#0B2A52] mb-1.5">
              Role Description &amp; Responsibilities <span className="text-rose-500">*</span>
            </label>
            <textarea
              rows={4}
              required
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Outline responsibilities, interview process, and technical expectations..."
              className="w-full p-3.5 bg-[#F5F8FC] border border-[#EAF2FB] rounded-xl text-xs font-semibold text-[#0B2A52]"
            />
          </div>
        </div>

        {/* ACADEMIC ELIGIBILITY CRITERIA */}
        <div className="p-5 rounded-2xl bg-[#F5F8FC] border border-[#EAF2FB] space-y-3">
          <label className="flex items-center justify-between cursor-pointer">
            <div className="flex items-center gap-2">
              <GraduationCap className="w-4 h-4 text-[#18B7C9]" />
              <div>
                <span className="text-xs font-extrabold text-[#0B2A52] block">
                  Enforce Academic Eligibility Criteria (public.job_eligibility_criteria)
                </span>
                <span className="text-[11px] text-slate-400">
                  Students must meet degree, branch, graduation year, CGPA, and backlog limits to apply.
                </span>
              </div>
            </div>
            <input
              type="checkbox"
              checked={includeEligibility}
              onChange={(e) => setIncludeEligibility(e.target.checked)}
              className="w-4 h-4 accent-[#18B7C9]"
            />
          </label>

          {includeEligibility && (
            <div className="grid grid-cols-2 md:grid-cols-5 gap-3 pt-2 border-t border-[#EAF2FB]">
              <div>
                <label className="block text-[11px] font-bold text-[#0B2A52] mb-1">Degree</label>
                <input
                  type="text"
                  value={critDegree}
                  onChange={(e) => setCritDegree(e.target.value)}
                  placeholder="B.Tech"
                  className="w-full px-3 py-2 bg-white border border-[#EAF2FB] rounded-xl text-xs font-semibold text-[#0B2A52]"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-[#0B2A52] mb-1">Branch</label>
                <input
                  type="text"
                  value={critBranch}
                  onChange={(e) => setCritBranch(e.target.value)}
                  placeholder="CE / CSE / All"
                  className="w-full px-3 py-2 bg-white border border-[#EAF2FB] rounded-xl text-xs font-semibold text-[#0B2A52]"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-[#0B2A52] mb-1">Grad Year</label>
                <input
                  type="number"
                  value={critGradYear}
                  onChange={(e) => setCritGradYear(e.target.value)}
                  className="w-full px-3 py-2 bg-white border border-[#EAF2FB] rounded-xl text-xs font-semibold text-[#0B2A52]"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-[#0B2A52] mb-1">Min CGPA</label>
                <input
                  type="number"
                  step="0.1"
                  min="0"
                  max="10"
                  value={critMinCgpa}
                  onChange={(e) => setCritMinCgpa(e.target.value)}
                  className="w-full px-3 py-2 bg-white border border-[#EAF2FB] rounded-xl text-xs font-semibold text-[#0B2A52]"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-[#0B2A52] mb-1">Max Active Backlogs</label>
                <input
                  type="number"
                  min="0"
                  value={critMaxBacklogs}
                  onChange={(e) => setCritMaxBacklogs(e.target.value)}
                  className="w-full px-3 py-2 bg-white border border-[#EAF2FB] rounded-xl text-xs font-semibold text-[#0B2A52]"
                />
              </div>
            </div>
          )}
        </div>

        {/* REQUIRED SKILLS */}
        <div className="p-5 rounded-2xl bg-[#F5F8FC] border border-[#EAF2FB] space-y-3">
          <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2">
            <div>
              <h4 className="text-xs font-extrabold text-[#0B2A52] flex items-center gap-1.5">
                <Sparkles className="w-3.5 h-3.5 text-[#18B7C9]" />
                <span>Required Skills (public.job_skills)</span>
              </h4>
              <p className="text-[11px] text-slate-400">
                Select existing skills from public.skills or add a new skill below.
              </p>
            </div>
            <span className="text-[11px] font-extrabold px-2.5 py-0.5 rounded-full bg-[#18B7C9]/15 text-[#0B2A52]">
              {selectedSkills.length} Selected
            </span>
          </div>

          <div className="flex flex-wrap gap-2 items-center">
            <input
              type="text"
              value={newSkillName}
              onChange={(e) => setNewSkillName(e.target.value)}
              placeholder="Add skill to catalog (e.g. React.js, Python)..."
              className="flex-1 min-w-[200px] px-3 py-2 bg-white border border-[#EAF2FB] rounded-xl text-xs font-semibold text-[#0B2A52]"
            />
            <select
              value={newSkillCat}
              onChange={(e) => setNewSkillCat(e.target.value)}
              className="px-3 py-2 bg-white border border-[#EAF2FB] rounded-xl text-xs font-semibold text-[#0B2A52]"
            >
              <option value="technical">Technical</option>
              <option value="programming_language">Language</option>
              <option value="framework">Framework</option>
              <option value="database">Database</option>
              <option value="tool">Tool</option>
              <option value="soft_skill">Soft Skill</option>
            </select>
            <button
              type="button"
              disabled={addingSkill || !newSkillName.trim()}
              onClick={handleQuickCreateSkill}
              className="px-3.5 py-2 bg-[#0B2A52] text-white text-xs font-bold rounded-xl hover:bg-[#071D3A] disabled:opacity-50 inline-flex items-center gap-1 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5 text-[#18B7C9]" />
              <span>{addingSkill ? 'Adding...' : 'Add Skill'}</span>
            </button>
          </div>

          {selectedSkills.length > 0 && (
            <div className="flex flex-wrap gap-1.5 pt-1 pb-2 border-b border-[#EAF2FB]">
              {selectedSkills.map((sId) => {
                const skillObj = allSkills.find((s) => s.id === sId);
                const skillName = skillObj ? skillObj.name || skillObj.skill_name : sId;
                return (
                  <span
                    key={sId}
                    className="inline-flex items-center gap-1 px-3 py-1 rounded-xl bg-[#0B2A52] text-white text-[11px] font-bold shadow-xs"
                  >
                    <span>{skillName}</span>
                    <button
                      type="button"
                      onClick={() => toggleSkill(sId)}
                      className="p-0.5 hover:bg-white/20 rounded-full cursor-pointer"
                    >
                      <X className="w-3 h-3 text-[#18B7C9]" />
                    </button>
                  </span>
                );
              })}
            </div>
          )}

          {allSkills.length > 0 && (
            <>
              <div className="flex flex-col sm:flex-row gap-2 pt-1">
                <div className="flex-1 relative">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2.5 pointer-events-none" />
                  <input
                    type="text"
                    placeholder="Filter skills..."
                    value={skillSearch}
                    onChange={(e) => setSkillSearch(e.target.value)}
                    className="w-full pl-8 pr-3 py-2 bg-white border border-[#EAF2FB] rounded-xl text-xs font-semibold text-[#0B2A52]"
                  />
                </div>
                <select
                  value={selectedCategory}
                  onChange={(e) => setSelectedCategory(e.target.value)}
                  className="px-3 py-2 bg-white border border-[#EAF2FB] rounded-xl text-xs font-semibold text-[#0B2A52]"
                >
                  {categories.map((c) => (
                    <option key={c} value={c}>{c}</option>
                  ))}
                </select>
              </div>

              <div className="max-h-36 overflow-y-auto p-2 bg-white rounded-xl border border-[#EAF2FB] flex flex-wrap gap-1.5">
                {filteredSkills.map((skill) => {
                  const isSelected = selectedSkills.includes(skill.id);
                  return (
                    <button
                      key={skill.id}
                      type="button"
                      onClick={() => toggleSkill(skill.id)}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border transition-all cursor-pointer inline-flex items-center gap-1 ${
                        isSelected
                          ? 'bg-[#18B7C9] text-white border-[#18B7C9]'
                          : 'bg-[#F5F8FC] text-slate-700 border-slate-200 hover:border-[#18B7C9]'
                      }`}
                    >
                      {isSelected && <Check className="w-3 h-3" />}
                      <span>{skill.name || skill.skill_name}</span>
                    </button>
                  );
                })}
              </div>
            </>
          )}
        </div>

        <div className="flex items-center justify-end gap-3 pt-3 border-t border-[#EAF2FB]">
          {onCancel && (
            <button
              type="button"
              onClick={onCancel}
              className="px-4 py-2.5 text-xs font-bold text-slate-600 bg-slate-100 hover:bg-slate-200 rounded-xl transition-colors cursor-pointer"
            >
              Cancel
            </button>
          )}

          <button
            type="submit"
            disabled={loading}
            className="inline-flex items-center gap-2 px-6 py-2.5 bg-[#18B7C9] text-white rounded-xl text-xs font-extrabold hover:bg-[#159FB0] shadow-md transition-all cursor-pointer disabled:opacity-50"
          >
            {loading ? (
              <>
                <RefreshCw className="w-4 h-4 animate-spin" />
                <span>Saving...</span>
              </>
            ) : (
              <>
                <Save className="w-4 h-4" />
                <span>{jobToEdit ? 'Save Changes' : 'Publish Job Drive'}</span>
              </>
            )}
          </button>
        </div>
      </form>
    </motion.div>
  );
};

export default CompanyJobForm;
