import {
  fetchStudentJobs,
  fetchStudentApplications,
  submitJobApplication,
  getStudentProfile
} from '../lib/api.js';

export const createStudentJobService = (deps = {}) => {
  const {
    listJobsApi = fetchStudentJobs,
    listApplicationsApi = fetchStudentApplications,
    applyJobApi = submitJobApplication,
    getProfileApi = getStudentProfile
  } = deps;

  return {
    async getAvailableJobs() {
      try {
        const res = await listJobsApi();
        return Array.isArray(res?.jobs) ? res.jobs : [];
      } catch (err) {
        console.warn('Error fetching jobs for students:', err.message);
        return [];
      }
    },

    async getActiveStudentId() {
      try {
        const res = await getProfileApi();
        if (res?.hasAcademicProfile && res?.student?.id) {
          return res.student.id;
        }
        return null;
      } catch (err) {
        console.warn('getActiveStudentId error:', err.message);
        return null;
      }
    },

    async getMyApplications() {
      try {
        const res = await listApplicationsApi();
        return Array.isArray(res?.applications) ? res.applications : [];
      } catch (err) {
        console.warn('Error fetching student applications:', err.message);
        return [];
      }
    },

    async applyForJob({ jobId, resumeId = null }) {
      if (!jobId) {
        throw new Error('Job ID is required.');
      }
      const res = await applyJobApi({ jobId, ...(resumeId ? { resumeId } : {}) });
      return res?.application || res;
    }
  };
};

export const studentJobService = createStudentJobService();

export default studentJobService;
