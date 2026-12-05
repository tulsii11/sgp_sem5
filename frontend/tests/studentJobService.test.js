import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { createStudentJobService } from '../src/services/studentJobService.js';

describe('Frontend Student Job Service (Express API backed)', () => {
  it('loads open jobs, resolves active student profile id, lists applications, and submits application via Express APIs', async () => {
    let appliedPayload = null;
    const service = createStudentJobService({
      listJobsApi: async () => ({
        jobs: [{ id: 'job-1', title: 'Backend Engineer', company_name: 'Acme', isEligible: true }]
      }),
      getProfileApi: async () => ({
        hasAcademicProfile: true,
        student: { id: 'sp-123' }
      }),
      listApplicationsApi: async () => ({
        applications: [{ id: 'app-1', job_id: 'job-1', status: 'Submitted' }]
      }),
      applyJobApi: async (payload) => {
        appliedPayload = payload;
        return { application: { id: 'app-new', job_id: payload.jobId, status: 'Submitted' } };
      }
    });

    const jobs = await service.getAvailableJobs();
    assert.equal(jobs.length, 1);
    assert.equal(jobs[0].company_name, 'Acme');

    const studentId = await service.getActiveStudentId();
    assert.equal(studentId, 'sp-123');

    const apps = await service.getMyApplications();
    assert.equal(apps.length, 1);

    const created = await service.applyForJob({ jobId: 'job-1', resumeId: 'res-9' });
    assert.deepEqual(appliedPayload, { jobId: 'job-1', resumeId: 'res-9' });
    assert.equal(created.status, 'Submitted');
  });
});
