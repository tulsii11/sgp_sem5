import {
  createCompanyJobApi,
  createCompanySkill,
  deleteCompanyJobApi,
  getApplicantResumeDownloadUrlApi,
  getCompanyApplicantsApi,
  getCompanyJobsApi,
  getCompanyProfile,
  getCompanySkills,
  scheduleApplicationInterviewApi,
  updateApplicationStatusApi,
  updateCompanyJobApi,
  updateCompanyProfile,
  updateInterviewStatusApi
} from '../lib/api';

/**
 * Authenticated Company Portal Service backed strictly by Express APIs
 * and the live 19-table PostgreSQL schema (`companies`, `jobs`, `job_skills`,
 * `job_eligibility_criteria`, `applications`, `application_status_history`, `interviews`).
 */
export const companyService = {
  async getAvailableSkills() {
    const res = await getCompanySkills();
    return Array.isArray(res?.skills) ? res.skills : [];
  },

  async addSkillToCatalog({ skillName, category = 'technical' }) {
    const res = await createCompanySkill({ skillName, category });
    return res?.skill || null;
  },

  async getAuthenticatedCompany() {
    const res = await getCompanyProfile();
    if (!res?.company) return null;
    return {
      profile: res.profile || null,
      companyProfile: res.company,
      companyId: res.company.id,
      userId: res.profile?.id || null
    };
  },

  async updateCompanyProfile({ profileData = {}, companyData = {} }) {
    const res = await updateCompanyProfile({
      company_name: companyData.company_name,
      description: companyData.description,
      website_url: companyData.website_url ?? companyData.website,
      industry: companyData.industry,
      full_name: profileData.full_name
    });
    return res?.company || null;
  },

  async getCompanyJobs() {
    const res = await getCompanyJobsApi();
    return Array.isArray(res?.jobs) ? res.jobs : [];
  },

  async createJob({ jobData = {}, skillIds = [], eligibilityCriteria = null }) {
    const res = await createCompanyJobApi({
      ...jobData,
      skillIds,
      eligibilityCriteria
    });
    return res?.job || null;
  },

  async updateJob({ jobId, jobData = {}, skillIds = [], eligibilityCriteria = undefined }) {
    const res = await updateCompanyJobApi(jobId, {
      ...jobData,
      skillIds,
      ...(eligibilityCriteria !== undefined ? { eligibilityCriteria } : {})
    });
    return res?.job || null;
  },

  async deleteJob(jobId) {
    await deleteCompanyJobApi(jobId);
    return true;
  },

  async getCompanyApplicants(_companyId, jobIdFilter = 'all', statusFilter = 'all') {
    const res = await getCompanyApplicantsApi({
      jobId: jobIdFilter || 'all',
      status: statusFilter || 'all'
    });
    return Array.isArray(res?.applicants) ? res.applicants : [];
  },

  async updateApplicationStatus(applicationId, { status, note }) {
    const res = await updateApplicationStatusApi(applicationId, { status, note });
    return res?.application || null;
  },

  async scheduleInterview(applicationId, payload) {
    const res = await scheduleApplicationInterviewApi(applicationId, payload);
    return res?.interview || null;
  },

  async updateInterviewStatus(interviewId, status) {
    const res = await updateInterviewStatusApi(interviewId, status);
    return res?.interview || null;
  },

  async getApplicantResumeDownloadUrl(resumeId) {
    const res = await getApplicantResumeDownloadUrlApi(resumeId);
    return res?.url || null;
  }
};

export default companyService;
