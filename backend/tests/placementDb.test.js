import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import {
  validateAcademicProfileInput,
  createPlacementController
} from '../controllers/placementController.js';

function createMockRes() {
  return {
    statusCode: 200,
    body: null,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(payload) {
      this.body = payload;
      return this;
    }
  };
}

function buildChain({ singleResult = { data: null, error: null }, listResult = { data: [], error: null }, upsertResult = { error: null } } = {}) {
  const resultPromise = Promise.resolve(listResult);
  const chain = {
    _upsertPayload: null,
    _insertPayload: null,
    _updatePayload: null,
    select() { return chain; },
    eq() { return chain; },
    order() { return chain; },
    limit() { return chain; },
    maybeSingle: async () => singleResult,
    single: async () => singleResult,
    insert(payload) {
      chain._insertPayload = payload;
      return {
        select() {
          return {
            single: async () => singleResult
          };
        }
      };
    },
    update(payload) {
      chain._updatePayload = payload;
      return {
        eq() {
          return {
            select() {
              return {
                single: async () => singleResult
              };
            }
          };
        }
      };
    },
    upsert: async (payload, options) => {
      chain._upsertPayload = { payload, options };
      return upsertResult;
    },
    then: resultPromise.then.bind(resultPromise),
    catch: resultPromise.catch.bind(resultPromise)
  };
  return chain;
}

describe('Phase 2 DB Validation & placementController', () => {
  it('validateAcademicProfileInput accepts 0 CGPA and rejects empty strings explicitly passed on update', () => {
    const validZero = validateAcademicProfileInput({
      collegeName: 'Test Institute',
      degree: 'B.Tech',
      branch: 'CSE',
      graduationYear: 2026,
      cgpa: 0,
      cgpaScale: 10
    }, false);

    assert.equal(validZero.isValid, true);
    assert.equal(validZero.data.cgpa, 0);

    const invalidEmptyUpdate = validateAcademicProfileInput({
      collegeName: '   ',
      branch: ''
    }, true);

    assert.equal(invalidEmptyUpdate.isValid, false);
    assert.equal(invalidEmptyUpdate.errors.length, 2);
  });

  it('getStudentProfile queries live 19-table student ecosystem and preserves 0 CGPA', async () => {
    const studentProfileRow = {
      id: 'sp-uuid-1',
      student_id: 'user-uuid-1',
      college_name: 'SGP Tech',
      degree: 'B.Tech',
      branch: 'CSE',
      graduation_year: 2026,
      cgpa: 0,
      cgpa_scale: 10,
      created_at: '2026-10-01T00:00:00Z',
      updated_at: '2026-10-01T00:00:00Z'
    };

    const mockAdmin = {
      from(table) {
        if (table === 'student_profiles') {
          return buildChain({ singleResult: { data: studentProfileRow, error: null } });
        }
        if (table === 'student_skills') {
          return buildChain({
            listResult: {
              data: [{ proficiency_level: 'advanced', skills: { id: 'sk-1', skill_name: 'Python', category: 'technical' } }],
              error: null
            }
          });
        }
        if (table === 'student_experiences') {
          return buildChain({
            listResult: {
              data: [
                { id: 'exp-1', experience_type: 'project', title: 'ML App', is_current: false },
                { id: 'exp-2', experience_type: 'internship', title: 'SDE Intern', is_current: false }
              ],
              error: null
            }
          });
        }
        if (table === 'student_backlogs') {
          return buildChain({
            listResult: { data: [{ id: 'bl-1', subject_name: 'Math', semester: 2, status: 'cleared' }], error: null }
          });
        }
        if (table === 'student_job_preferences') {
          return buildChain({
            listResult: { data: [{ id: 'pref-1', preference_type: 'role', preference_value: 'Backend Engineer' }], error: null }
          });
        }
        if (table === 'resumes') {
          return buildChain({
            listResult: { data: [{ id: 'res-1', file_name: 'cv.pdf', is_active: true, ats_score: 88 }], error: null }
          });
        }
        return buildChain();
      }
    };

    const controller = createPlacementController({
      isConfigured: () => true,
      getAdmin: () => mockAdmin,
      auditLog: async () => ({ ok: true })
    });

    const req = { user: { id: 'user-uuid-1', fullName: 'Aarav', email: 'a@edu.in' } };
    const res = createMockRes();
    await controller.getStudentProfile(req, res);

    assert.equal(res.statusCode, 200);
    assert.equal(res.body.success, true);
    assert.equal(res.body.student.cgpa, 0);
    assert.deepEqual(res.body.student.skills, ['Python']);
    assert.equal(res.body.student.projectsCount, 1);
    assert.equal(res.body.student.internshipsCount, 1);
    assert.equal(res.body.student.activeBacklogsCount, 0);
    assert.equal(res.body.student.backlogsCount, 1);
    assert.equal(res.body.student.preferences.length, 1);
    assert.equal(res.body.student.activeResume.file_name, 'cv.pdf');
    assert.equal(res.body.student.profileCompletion, 100);
  });

  it('createStudentProfile enforces req.user.id scoping and logs audit trail', async () => {
    let callNum = 0;
    const audits = [];
    const createdRow = {
      id: 'sp-created-1',
      student_id: 'user-uuid-2',
      college_name: 'Tech Univ',
      degree: 'B.Tech',
      branch: 'IT',
      graduation_year: 2027,
      cgpa: 8.4,
      cgpa_scale: 10,
      created_at: '2026-12-01T00:00:00Z',
      updated_at: '2026-12-01T00:00:00Z'
    };

    const mockAdmin = {
      from(table) {
        assert.equal(table, 'student_profiles');
        callNum += 1;
        if (callNum === 1) {
          return buildChain({ singleResult: { data: null, error: null } });
        }
        return buildChain({ singleResult: { data: createdRow, error: null } });
      }
    };

    const controller = createPlacementController({
      isConfigured: () => true,
      getAdmin: () => mockAdmin,
      auditLog: async (entry) => { audits.push(entry); return { ok: true }; }
    });

    const res = createMockRes();
    await controller.createStudentProfile({
      user: { id: 'user-uuid-2' },
      body: {
        collegeName: 'Tech Univ',
        degree: 'B.Tech',
        branch: 'IT',
        graduationYear: 2027,
        cgpa: 8.4
      }
    }, res);

    assert.equal(res.statusCode, 201);
    assert.equal(res.body.student.studentId, 'user-uuid-2');
    assert.equal(audits.length, 1);
    assert.equal(audits[0].actionType, 'STUDENT_PROFILE_CREATED');
  });

  it('updateStudentProfile rejects CGPA exceeding stored scale on partial update', async () => {
    const mockAdmin = {
      from() {
        return buildChain({
          singleResult: {
            data: {
              id: 'sp-1',
              college_name: 'Uni',
              degree: 'B.Tech',
              branch: 'CSE',
              graduation_year: 2026,
              cgpa: 3.5,
              cgpa_scale: 4.0
            },
            error: null
          }
        });
      }
    };

    const controller = createPlacementController({
      isConfigured: () => true,
      getAdmin: () => mockAdmin,
      auditLog: async () => ({ ok: true })
    });

    const res = createMockRes();
    await controller.updateStudentProfile({
      user: { id: 'user-uuid-3' },
      body: { cgpa: 8.5 }
    }, res);

    assert.equal(res.statusCode, 400);
    assert.match(res.body.error, /cannot exceed CGPA scale/);
  });

  it('predictPlacement normalizes 4.0 scale CGPA, validates inputs, and persists to placement_predictions', async () => {
    const upserts = [];
    const audits = [];

    const mockAdmin = {
      from(table) {
        if (table === 'student_profiles') {
          return buildChain({
            singleResult: { data: { id: 'sp-4', cgpa: 3.8, cgpa_scale: 4.0 }, error: null }
          });
        }
        if (table === 'placement_predictions') {
          return {
            upsert: async (payload, options) => {
              upserts.push({ payload, options });
              return { error: null };
            }
          };
        }
        return buildChain();
      }
    };

    const controller = createPlacementController({
      isConfigured: () => true,
      getAdmin: () => mockAdmin,
      auditLog: async (entry) => { audits.push(entry); return { ok: true }; }
    });

    // Reject negative CGPA
    const badRes = createMockRes();
    await controller.predictPlacement({ user: { id: 'u-4' }, body: { cgpa: -2 } }, badRes);
    assert.equal(badRes.statusCode, 400);

    // Valid normalized prediction (3.8/4.0 -> 9.5/10 -> 9.5*8 = 76%)
    const okRes = createMockRes();
    await controller.predictPlacement({
      user: { id: 'u-4', email: 's4@edu.in' },
      body: {}
    }, okRes);

    assert.equal(okRes.statusCode, 200);
    assert.equal(okRes.body.databaseSaved, true);
    assert.equal(okRes.body.prediction.placementProbability, '76%');
    assert.equal(upserts.length, 1);
    assert.equal(upserts[0].payload.student_id, 'sp-4');
    assert.equal(upserts[0].payload.placement_probability, 76);
    assert.equal(upserts[0].options.onConflict, 'student_id');
    assert.equal(audits[0].actionType, 'PLACEMENT_PREDICTION_RECORDED');
  });
});
