import {
  PROGRAM_LABELS,
  ROLE_LABELS,
  type AcademicYear,
  type Assessment,
  type AssessmentCategory,
  type AssessmentScore,
  type AttendanceRecord,
  type GradingPolicy,
  type LearningGroup,
  type LessonPlan,
  type ProgramCode,
  type Semester,
  type StaffDirectoryEntry,
  type Student,
  type Subject,
  type TeachingJournal,
} from '../types';

export interface InstitutionalFilters {
  academicYearId: string;
  semesterId: string;
  programCode: ProgramCode | 'ALL';
  groupId: string;
  teacherId: string;
  subjectId: string;
  startDate: string;
  endDate: string;
}

export interface TeacherActivitySummary {
  uid: string;
  fullName: string;
  role: StaffDirectoryEntry['role'];
  roleLabel: string;
  rppTotal: number;
  rppApproved: number;
  journalsTotal: number;
  journalsApproved: number;
  attendanceSessions: number;
  assessmentsTotal: number;
  latestActivityDate: string;
}

export interface GroupComparisonSummary {
  groupId: string;
  groupName: string;
  programCode: ProgramCode;
  programLabel: string;
  phaseCode: string;
  tutorName: string;
  studentCount: number;
  attendancePct: number | null;
  attendanceSessions: number;
  rppCount: number;
  rppApprovedCount: number;
  journalCount: number;
  journalApprovedCount: number;
  assessmentCount: number;
  scoredStudentsCount: number;
  avgFinalScore: number | null;
  masteryRatePct: number | null;
}

export interface InstitutionalAnalyticsSnapshot {
  totalEducators: number;
  totalTeachers: number;
  totalTutors: number;
  totalAdminHeads: number;
  totalActiveStudents: number;
  totalAllStudents: number;
  studentDistribution: Record<ProgramCode, number>;
  lessonPlans: {
    total: number;
    draft: number;
    submitted: number;
    revision: number;
    approved: number;
    completionPct: number | null;
    items: LessonPlan[];
  };
  journals: {
    total: number;
    draft: number;
    submitted: number;
    revision: number;
    approved: number;
    submissionPct: number | null;
    approvalPct: number | null;
    items: TeachingJournal[];
  };
  attendance: {
    totalSessions: number;
    requiredSessions: number;
    approvedSessions: number;
    present: number;
    sick: number;
    permission: number;
    absent: number;
    other: number;
    totalEntries: number;
    attendancePct: number | null;
    monthlyTrend: Array<{ month: string; present: number; total: number; pct: number }>;
    items: AttendanceRecord[];
  };
  assessments: {
    totalInstruments: number;
    byCategory: Record<AssessmentCategory, number>;
    recordedScoreEntries: number;
    expectedScoreSlots: number;
    completionPct: number | null;
    items: Assessment[];
  };
  teacherActivities: TeacherActivitySummary[];
  groupComparisons: GroupComparisonSummary[];
}

export function computeInstitutionalAnalytics(
  filters: InstitutionalFilters,
  data: {
    academicYears: AcademicYear[];
    semesters: Semester[];
    groups: LearningGroup[];
    subjects: Subject[];
    students: Student[];
    staff: StaffDirectoryEntry[];
    lessonPlans: LessonPlan[];
    journals: TeachingJournal[];
    attendanceRecords: AttendanceRecord[];
    assessments: Assessment[];
    scores: AssessmentScore[];
    gradingPolicies: GradingPolicy[];
  }
): InstitutionalAnalyticsSnapshot {
  const {
    groups,
    subjects,
    students,
    staff,
    lessonPlans,
    journals,
    attendanceRecords,
    assessments,
    scores,
    gradingPolicies,
  } = data;

  const groupMap = new Map(groups.map((g) => [g.id, g]));
  const subjectMap = new Map(subjects.map((s) => [s.id, s]));
  const hasBothDates = Boolean(filters.startDate && filters.endDate);
  const effStart =
    hasBothDates && filters.startDate > filters.endDate ? filters.endDate : filters.startDate;
  const effEnd =
    hasBothDates && filters.startDate > filters.endDate ? filters.startDate : filters.endDate;

  // 1. Educators (Teachers & Tutors)
  const educatorStaff = staff.filter(
    (s) =>
      s.active &&
      ['TEACHER', 'LEARNING_TUTOR', 'ACADEMIC_ADMIN', 'HEAD_OF_INSTITUTION'].includes(s.role) &&
      (filters.teacherId === 'ALL' || s.uid === filters.teacherId)
  );
  const totalTeachers = educatorStaff.filter((s) => s.role === 'TEACHER').length;
  const totalTutors = educatorStaff.filter((s) => s.role === 'LEARNING_TUTOR').length;
  const totalAdminHeads = educatorStaff.filter(
    (s) => s.role === 'ACADEMIC_ADMIN' || s.role === 'HEAD_OF_INSTITUTION'
  ).length;

  // 2. Active Students & Program Distribution
  const filteredStudents = students.filter((st) => {
    if (st.status !== 'ACTIVE') return false;
    if (filters.programCode !== 'ALL' && st.programCode !== filters.programCode) return false;
    if (filters.groupId !== 'ALL' && st.groupId !== filters.groupId) return false;
    if (filters.academicYearId !== 'ALL' && st.groupId) {
      const grp = groupMap.get(st.groupId);
      if (grp && grp.academicYearId !== filters.academicYearId) return false;
    }
    return true;
  });

  const studentDistribution: Record<ProgramCode, number> = {
    PAKET_A: 0,
    PAKET_B: 0,
    PAKET_C: 0,
  };
  for (const st of filteredStudents) {
    if (st.programCode in studentDistribution) {
      studentDistribution[st.programCode] += 1;
    }
  }

  // 3. Lesson Plans
  const filteredPlans = lessonPlans.filter((p) => {
    if (p.status === 'ARCHIVED') return false;
    if (filters.academicYearId !== 'ALL' && p.academicYearId !== filters.academicYearId) return false;
    if (filters.semesterId !== 'ALL' && p.semesterId !== filters.semesterId) return false;
    if (filters.programCode !== 'ALL' && p.programCode !== filters.programCode) return false;
    if (filters.groupId !== 'ALL' && p.groupId !== filters.groupId) return false;
    if (filters.teacherId !== 'ALL' && p.teacherId !== filters.teacherId) return false;
    if (filters.subjectId !== 'ALL' && p.subjectId !== filters.subjectId) return false;
    return true;
  });
  const planDraft = filteredPlans.filter((p) => p.status === 'DRAFT').length;
  const planSubmitted = filteredPlans.filter((p) => p.status === 'SUBMITTED').length;
  const planRevision = filteredPlans.filter((p) => p.status === 'REVISION').length;
  const planApproved = filteredPlans.filter((p) => p.status === 'APPROVED').length;
  const planCompletionPct =
    filteredPlans.length > 0 ? Math.round((planApproved / filteredPlans.length) * 1000) / 10 : null;

  // 4. Teaching Journals
  const filteredJournals = journals.filter((j) => {
    if (filters.academicYearId !== 'ALL' && j.academicYearId !== filters.academicYearId) return false;
    if (filters.semesterId !== 'ALL' && j.semesterId !== filters.semesterId) return false;
    if (filters.programCode !== 'ALL' && j.programCode !== filters.programCode) return false;
    if (filters.groupId !== 'ALL' && j.groupId !== filters.groupId) return false;
    if (filters.teacherId !== 'ALL' && j.teacherId !== filters.teacherId) return false;
    if (filters.subjectId !== 'ALL' && j.subjectId !== filters.subjectId) return false;
    if (effStart && j.date < effStart) return false;
    if (effEnd && j.date > effEnd) return false;
    return true;
  });
  const jDraft = filteredJournals.filter((j) => j.status === 'DRAFT').length;
  const jSubmitted = filteredJournals.filter((j) => j.status === 'SUBMITTED').length;
  const jRevision = filteredJournals.filter((j) => j.status === 'REVISION').length;
  const jApproved = filteredJournals.filter((j) => j.status === 'APPROVED').length;
  const jSubPct =
    filteredJournals.length > 0
      ? Math.round(((jSubmitted + jApproved) / filteredJournals.length) * 1000) / 10
      : null;
  const jAppPct =
    filteredJournals.length > 0 ? Math.round((jApproved / filteredJournals.length) * 1000) / 10 : null;

  // 5. Attendance Records
  const filteredAttendance = attendanceRecords.filter((rec) => {
    const recProg = rec.programCode || groupMap.get(rec.groupId)?.programCode || subjectMap.get(rec.subjectId)?.programCode;
    if (filters.academicYearId !== 'ALL' && rec.academicYearId !== filters.academicYearId) return false;
    if (filters.semesterId !== 'ALL' && rec.semesterId !== filters.semesterId) return false;
    if (filters.programCode !== 'ALL' && recProg !== filters.programCode) return false;
    if (filters.groupId !== 'ALL' && rec.groupId !== filters.groupId) return false;
    if (filters.teacherId !== 'ALL' && rec.teacherId !== filters.teacherId) return false;
    if (filters.subjectId !== 'ALL' && rec.subjectId !== filters.subjectId) return false;
    if (effStart && rec.date < effStart) return false;
    if (effEnd && rec.date > effEnd) return false;
    return true;
  });

  let present = 0;
  let sick = 0;
  let permission = 0;
  let absent = 0;
  let other = 0;
  let totalEntries = 0;
  let requiredSessions = 0;
  let approvedSessions = 0;
  const byMonth = new Map<string, { present: number; total: number }>();

  for (const rec of filteredAttendance) {
    if (rec.status === 'APPROVED' || rec.status === 'FINAL') approvedSessions += 1;
    if (!rec.requireAttendance || rec.status === 'DRAFT') continue;
    requiredSessions += 1;
    const monthKey = (rec.date || '').slice(0, 7);
    const monthAcc = monthKey ? byMonth.get(monthKey) || { present: 0, total: 0 } : null;

    for (const item of rec.records || []) {
      totalEntries += 1;
      if (monthAcc) monthAcc.total += 1;
      if (item.status === 'PRESENT') {
        present += 1;
        if (monthAcc) monthAcc.present += 1;
      } else if (item.status === 'SICK') sick += 1;
      else if (item.status === 'PERMISSION') permission += 1;
      else if (item.status === 'ABSENT') absent += 1;
      else other += 1;
    }
    if (monthKey && monthAcc) {
      byMonth.set(monthKey, monthAcc);
    }
  }

  const attendancePct = totalEntries > 0 ? Math.round((present / totalEntries) * 1000) / 10 : null;
  const monthlyTrend = Array.from(byMonth.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .slice(-6)
    .map(([month, val]) => ({
      month,
      present: val.present,
      total: val.total,
      pct: val.total > 0 ? Math.round((val.present / val.total) * 1000) / 10 : 0,
    }));

  // 6. Assessments & Scores Completion
  const filteredAssessments = assessments.filter((a) => {
    if (a.status !== 'ACTIVE') return false;
    if (filters.academicYearId !== 'ALL' && a.academicYearId !== filters.academicYearId) return false;
    if (filters.semesterId !== 'ALL' && a.semesterId !== filters.semesterId) return false;
    if (filters.programCode !== 'ALL' && a.programCode !== filters.programCode) return false;
    if (filters.groupId !== 'ALL' && a.groupId !== filters.groupId) return false;
    if (filters.teacherId !== 'ALL' && a.teacherId !== filters.teacherId) return false;
    if (filters.subjectId !== 'ALL' && a.subjectId !== filters.subjectId) return false;
    if (effStart && a.date < effStart) return false;
    if (effEnd && a.date > effEnd) return false;
    return true;
  });

  const byCategory: Record<AssessmentCategory, number> = {
    DIAGNOSTIC: 0,
    FORMATIVE: 0,
    SUMMATIVE: 0,
    END_OF_SEMESTER: 0,
  };
  const filteredAssessmentIds = new Set<string>();
  let expectedScoreSlots = 0;

  for (const a of filteredAssessments) {
    byCategory[a.category] = (byCategory[a.category] || 0) + 1;
    filteredAssessmentIds.add(a.id);
    const groupStudentCount = students.filter((st) => st.status === 'ACTIVE' && st.groupId === a.groupId).length;
    expectedScoreSlots += groupStudentCount;
  }

  const filteredScores = scores.filter((sc) => filteredAssessmentIds.has(sc.assessmentId));
  const recordedScoreEntries = filteredScores.length;
  const assessmentCompletionPct =
    expectedScoreSlots > 0
      ? Math.min(100, Math.round((recordedScoreEntries / expectedScoreSlots) * 1000) / 10)
      : null;

  // 7. Teacher Activities Summary
  const teacherActivities: TeacherActivitySummary[] = educatorStaff
    .filter((ed) => ed.role === 'TEACHER' || ed.role === 'LEARNING_TUTOR' || filters.teacherId === ed.uid)
    .map((ed) => {
      const edPlans = filteredPlans.filter((p) => p.teacherId === ed.uid);
      const edJournals = filteredJournals.filter((j) => j.teacherId === ed.uid);
      const edAtt = filteredAttendance.filter((a) => a.teacherId === ed.uid);
      const edAssess = filteredAssessments.filter((a) => a.teacherId === ed.uid);

      const dates = [
        ...edJournals.map((j) => j.date),
        ...edAtt.map((a) => a.date),
        ...edAssess.map((a) => a.date),
      ].filter(Boolean);
      dates.sort((a, b) => b.localeCompare(a));

      return {
        uid: ed.uid,
        fullName: ed.fullName,
        role: ed.role,
        roleLabel: ROLE_LABELS[ed.role],
        rppTotal: edPlans.length,
        rppApproved: edPlans.filter((p) => p.status === 'APPROVED').length,
        journalsTotal: edJournals.length,
        journalsApproved: edJournals.filter((j) => j.status === 'APPROVED').length,
        attendanceSessions: edAtt.length,
        assessmentsTotal: edAssess.length,
        latestActivityDate: dates[0] || '-',
      };
    });

  // 8. Learning Group Comparisons (Real Metrics Only)
  const candidateGroups = groups.filter((g) => {
    if (g.status !== 'ACTIVE') return false;
    if (filters.academicYearId !== 'ALL' && g.academicYearId !== filters.academicYearId) return false;
    if (filters.programCode !== 'ALL' && g.programCode !== filters.programCode) return false;
    if (filters.groupId !== 'ALL' && g.id !== filters.groupId) return false;
    return true;
  });

  const groupComparisons: GroupComparisonSummary[] = candidateGroups.map((grp) => {
    const grpStudents = students.filter((st) => st.status === 'ACTIVE' && st.groupId === grp.id);
    const grpAttendance = filteredAttendance.filter((a) => a.groupId === grp.id);
    let grpPresent = 0;
    let grpAttTotal = 0;
    for (const rec of grpAttendance) {
      if (!rec.requireAttendance || rec.status === 'DRAFT') continue;
      for (const item of rec.records || []) {
        grpAttTotal += 1;
        if (item.status === 'PRESENT') grpPresent += 1;
      }
    }
    const grpAttPct = grpAttTotal > 0 ? Math.round((grpPresent / grpAttTotal) * 1000) / 10 : null;

    const grpPlans = filteredPlans.filter((p) => p.groupId === grp.id);
    const grpJournals = filteredJournals.filter((j) => j.groupId === grp.id);
    const grpAssessments = filteredAssessments.filter((a) => a.groupId === grp.id);

    // Compute actual student final scores using GradingPolicy
    const policy =
      gradingPolicies.find(
        (gp) =>
          gp.programCode === grp.programCode &&
          (filters.academicYearId === 'ALL' || gp.academicYearId === filters.academicYearId)
      ) || gradingPolicies.find((gp) => gp.programCode === grp.programCode);
    const fW = policy?.formativeWeight ?? 40;
    const sW = policy?.summativeWeight ?? 35;
    const eW = policy ? policy.endOfSemesterWeight ?? 0 : 25;
    const kktp = policy?.passingGrade ?? 70;

    const finalScoringAssessments = grpAssessments.filter(
      (a) => a.category !== 'DIAGNOSTIC' && a.countsTowardFinal
    );

    const studentAverages: number[] = [];
    for (const stu of grpStudents) {
      const fArr: number[] = [];
      const sArr: number[] = [];
      const eArr: number[] = [];
      for (const a of finalScoringAssessments) {
        const sc = filteredScores.find((x) => x.assessmentId === a.id && x.studentId === stu.id);
        if (!sc || typeof sc.numericScore !== 'number' || Number.isNaN(sc.numericScore)) continue;
        const norm = a.maxScore > 0 ? (sc.numericScore / a.maxScore) * 100 : sc.numericScore;
        if (a.category === 'FORMATIVE') fArr.push(norm);
        else if (a.category === 'SUMMATIVE') sArr.push(norm);
        else if (a.category === 'END_OF_SEMESTER') eArr.push(norm);
      }

      const avg = (arr: number[]) => (arr.length ? arr.reduce((sum, v) => sum + v, 0) / arr.length : null);
      const fAvg = avg(fArr);
      const sAvg = avg(sArr);
      const eAvg = avg(eArr);

      let wSum = 0;
      let wUsed = 0;
      if (fAvg !== null && fW > 0) {
        wSum += fAvg * fW;
        wUsed += fW;
      }
      if (sAvg !== null && sW > 0) {
        wSum += sAvg * sW;
        wUsed += sW;
      }
      if (eAvg !== null && eW > 0) {
        wSum += eAvg * eW;
        wUsed += eW;
      }
      if (wUsed > 0) {
        studentAverages.push(Math.round((wSum / wUsed) * 10) / 10);
      }
    }

    const avgFinalScore =
      studentAverages.length > 0
        ? Math.round((studentAverages.reduce((a, b) => a + b, 0) / studentAverages.length) * 10) / 10
        : null;
    const masteryRatePct =
      studentAverages.length > 0
        ? Math.round((studentAverages.filter((v) => v >= kktp).length / studentAverages.length) * 1000) / 10
        : null;

    return {
      groupId: grp.id,
      groupName: grp.name,
      programCode: grp.programCode,
      programLabel: PROGRAM_LABELS[grp.programCode],
      phaseCode: grp.phaseCode,
      tutorName: grp.tutorName || '-',
      studentCount: grpStudents.length,
      attendancePct: grpAttPct,
      attendanceSessions: grpAttendance.length,
      rppCount: grpPlans.length,
      rppApprovedCount: grpPlans.filter((p) => p.status === 'APPROVED').length,
      journalCount: grpJournals.length,
      journalApprovedCount: grpJournals.filter((j) => j.status === 'APPROVED').length,
      assessmentCount: grpAssessments.length,
      scoredStudentsCount: studentAverages.length,
      avgFinalScore,
      masteryRatePct,
    };
  });

  return {
    totalEducators: educatorStaff.length,
    totalTeachers,
    totalTutors,
    totalAdminHeads,
    totalActiveStudents: filteredStudents.length,
    totalAllStudents: students.length,
    studentDistribution,
    lessonPlans: {
      total: filteredPlans.length,
      draft: planDraft,
      submitted: planSubmitted,
      revision: planRevision,
      approved: planApproved,
      completionPct: planCompletionPct,
      items: filteredPlans,
    },
    journals: {
      total: filteredJournals.length,
      draft: jDraft,
      submitted: jSubmitted,
      revision: jRevision,
      approved: jApproved,
      submissionPct: jSubPct,
      approvalPct: jAppPct,
      items: filteredJournals,
    },
    attendance: {
      totalSessions: filteredAttendance.length,
      requiredSessions,
      approvedSessions,
      present,
      sick,
      permission,
      absent,
      other,
      totalEntries,
      attendancePct,
      monthlyTrend,
      items: filteredAttendance,
    },
    assessments: {
      totalInstruments: filteredAssessments.length,
      byCategory,
      recordedScoreEntries,
      expectedScoreSlots,
      completionPct: assessmentCompletionPct,
      items: filteredAssessments,
    },
    teacherActivities,
    groupComparisons,
  };
}
