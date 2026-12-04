import { supabase } from '../lib/supabaseClient';

const DEFAULT_FALLBACK_PROFILE = {
  isAuthenticated: false,
  profileId: null,
  studentProfileId: null,
  full_name: 'John Doe',
  email: 'john.doe@xyzcollege.edu.in',
  phone: '+91 98765 43210',
  location: 'Ahmedabad, India',
  university: 'Campus Engineering University',
  degree: 'B.Tech',
  branch: 'CSE',
  semester: 7,
  cgpa: 8.6,
  backlogs: 0,
  attendance: 86,
  dsa_problems_solved: 180,
  skills: ['Python', 'JavaScript', 'React', 'Node.js', 'SQL', 'Git'],
  projects: [
    { id: 'demo-p1', title: 'CampusHire AI Portal', technologies: 'React, Express, FastAPI, Supabase' },
    { id: 'demo-p2', title: 'Placement ML Predictor', technologies: 'Python, scikit-learn, Pandas' }
  ],
  internships: [
    { id: 'demo-i1', company_name: 'TechCorp Solutions', role: 'Software Intern' }
  ],
  certifications: [
    { id: 'demo-c1', name: 'AWS Cloud Practitioner', issuer: 'Amazon' }
  ]
};

export const studentProfileService = {
  /**
   * Fetch full student profile, academic details, skills, projects, internships, certifications from Supabase.
   */
  async getFullStudentProfile() {
    let localUser = null;
    try {
      const saved = localStorage.getItem('user');
      if (saved) localUser = JSON.parse(saved);
    } catch {
      localUser = null;
    }

    try {
      const { data: { session } } = await supabase.auth.getSession();
      const authUser = session?.user;

      if (!authUser) {
        return {
          ...DEFAULT_FALLBACK_PROFILE,
          full_name: localUser?.name || DEFAULT_FALLBACK_PROFILE.full_name,
          email: localUser?.email || DEFAULT_FALLBACK_PROFILE.email,
          phone: localUser?.phone || DEFAULT_FALLBACK_PROFILE.phone,
          branch: localUser?.department || DEFAULT_FALLBACK_PROFILE.branch
        };
      }

      const { data: profile } = await supabase
        .from('profiles')
        .select('*')
        .eq('user_id', authUser.id)
        .maybeSingle();

      if (!profile) {
        return {
          ...DEFAULT_FALLBACK_PROFILE,
          isAuthenticated: true,
          full_name: localUser?.name || authUser.user_metadata?.full_name || DEFAULT_FALLBACK_PROFILE.full_name,
          email: authUser.email || DEFAULT_FALLBACK_PROFILE.email
        };
      }

      let { data: studentProfile } = await supabase
        .from('student_profiles')
        .select('*')
        .eq('profile_id', profile.id)
        .maybeSingle();

      // Auto-create student_profiles row if user has student role and row doesn't exist yet
      if (!studentProfile && profile.role === 'student') {
        const { data: created } = await supabase
          .from('student_profiles')
          .insert({
            profile_id: profile.id,
            branch: localUser?.department || authUser.user_metadata?.department || 'CSE',
            semester: 7,
            cgpa: 8.0,
            backlogs: 0,
            attendance: 85
          })
          .select()
          .maybeSingle();
        studentProfile = created;
      }

      if (!studentProfile) {
        return {
          ...DEFAULT_FALLBACK_PROFILE,
          isAuthenticated: true,
          profileId: profile.id,
          full_name: profile.full_name,
          email: profile.email,
          phone: profile.phone || '',
          location: profile.location || ''
        };
      }

      const [skillsRes, projectsRes, internshipsRes, certsRes] = await Promise.all([
        supabase
          .from('student_skills')
          .select('id, proficiency_level, skills:skill_id (id, name, normalized_name, category)')
          .eq('student_id', studentProfile.id),
        supabase
          .from('projects')
          .select('*')
          .eq('student_id', studentProfile.id)
          .order('created_at', { ascending: false }),
        supabase
          .from('internships')
          .select('*')
          .eq('student_id', studentProfile.id)
          .order('created_at', { ascending: false }),
        supabase
          .from('certifications')
          .select('*')
          .eq('student_id', studentProfile.id)
          .order('created_at', { ascending: false })
      ]);

      const skillNames = (skillsRes.data || [])
        .map((row) => row.skills?.name)
        .filter(Boolean);

      return {
        isAuthenticated: true,
        profileId: profile.id,
        studentProfileId: studentProfile.id,
        full_name: profile.full_name || localUser?.name || 'Student',
        email: profile.email || authUser.email,
        phone: profile.phone || '',
        location: profile.location || '',
        university: studentProfile.university || '',
        degree: studentProfile.degree || 'B.Tech',
        branch: studentProfile.branch || localUser?.department || 'CSE',
        semester: studentProfile.semester ?? 7,
        cgpa: studentProfile.cgpa !== null && studentProfile.cgpa !== undefined ? Number(studentProfile.cgpa) : 8.0,
        backlogs: studentProfile.backlogs ?? 0,
        attendance: studentProfile.attendance !== null && studentProfile.attendance !== undefined ? Number(studentProfile.attendance) : 85,
        dsa_problems_solved: localUser?.dsa_problems_solved ?? 150,
        skills: skillNames.length > 0 ? skillNames : DEFAULT_FALLBACK_PROFILE.skills,
        projects: projectsRes.data || [],
        internships: internshipsRes.data || [],
        certifications: certsRes.data || []
      };
    } catch (err) {
      console.warn('studentProfileService.getFullStudentProfile fallback:', err.message);
      return {
        ...DEFAULT_FALLBACK_PROFILE,
        full_name: localUser?.name || DEFAULT_FALLBACK_PROFILE.full_name,
        email: localUser?.email || DEFAULT_FALLBACK_PROFILE.email
      };
    }
  },

  /**
   * Persist academic and personal details back to Supabase profiles + student_profiles.
   */
  async saveStudentAcademicProfile(updates) {
    try {
      const saved = JSON.parse(localStorage.getItem('user') || '{}');
      localStorage.setItem('user', JSON.stringify({
        ...saved,
        name: updates.full_name ?? saved.name,
        phone: updates.phone ?? saved.phone,
        department: updates.branch ?? saved.department,
        dsa_problems_solved: updates.dsa_problems_solved ?? saved.dsa_problems_solved
      }));
    } catch {
      // ignore localStorage errors
    }

    if (!updates.profileId || !updates.studentProfileId) {
      return { savedToSupabase: false };
    }

    const { error: pErr } = await supabase
      .from('profiles')
      .update({
        full_name: updates.full_name,
        phone: updates.phone || null,
        location: updates.location || null
      })
      .eq('id', updates.profileId);

    if (pErr) throw pErr;

    const { error: spErr } = await supabase
      .from('student_profiles')
      .update({
        university: updates.university || null,
        degree: updates.degree || null,
        branch: updates.branch || null,
        semester: updates.semester ? Number(updates.semester) : null,
        cgpa: updates.cgpa !== '' && updates.cgpa !== null ? Number(updates.cgpa) : null,
        backlogs: updates.backlogs !== '' && updates.backlogs !== null ? Number(updates.backlogs) : 0,
        attendance: updates.attendance !== '' && updates.attendance !== null ? Number(updates.attendance) : null
      })
      .eq('id', updates.studentProfileId);

    if (spErr) throw spErr;
    return { savedToSupabase: true };
  },

  /**
   * Sync matched skills from resume/manual entry into Supabase student_skills table.
   */
  async syncStudentSkills(studentProfileId, skillNames = []) {
    if (!studentProfileId || !Array.isArray(skillNames) || skillNames.length === 0) {
      return { syncedCount: 0 };
    }

    try {
      const { data: masterSkills, error: sErr } = await supabase
        .from('skills')
        .select('id, name, normalized_name');

      if (sErr || !masterSkills) return { syncedCount: 0 };

      const aliasMap = {
        nlp: 'natural language processing',
        'react.js': 'react',
        nodejs: 'node.js',
        postgres: 'postgresql'
      };

      const normalizedInput = skillNames.map((s) => {
        const low = s.toLowerCase().trim();
        return aliasMap[low] || low;
      });

      const matchedIds = masterSkills
        .filter((ms) => normalizedInput.includes(ms.normalized_name))
        .map((ms) => ms.id);

      if (matchedIds.length === 0) return { syncedCount: 0 };

      const rows = matchedIds.map((skillId) => ({
        student_id: studentProfileId,
        skill_id: skillId,
        proficiency_level: 'intermediate'
      }));

      const { error: upErr } = await supabase
        .from('student_skills')
        .upsert(rows, { onConflict: 'student_id,skill_id', ignoreDuplicates: true });

      if (upErr) {
        console.warn('syncStudentSkills upsert warning:', upErr.message);
        return { syncedCount: 0 };
      }

      return { syncedCount: rows.length };
    } catch (err) {
      console.warn('syncStudentSkills error:', err.message);
      return { syncedCount: 0 };
    }
  }
};

export default studentProfileService;
