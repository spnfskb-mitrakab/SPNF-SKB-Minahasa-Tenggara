/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useMemo, useState } from 'react';
import { ErrorBoundary } from './components/ErrorBoundary';
import { LayoutShell } from './components/LayoutShell';
import { LoginView } from './components/LoginView';
import { AuthProvider, useAuth } from './contexts/AuthContext';
import { ToastProvider } from './contexts/ToastContext';
import { AcademicsModule } from './modules/academics/AcademicsModule';
import { AiAssistantModule } from './modules/ai-assistant/AiAssistantModule';
import { AssessmentsModule } from './modules/assessments/AssessmentsModule';
import { AttendanceModule } from './modules/attendance/AttendanceModule';
import { AuditLogsModule } from './modules/audit/AuditLogsModule';
import { CalendarModule } from './modules/calendar/CalendarModule';
import { CurriculumModule } from './modules/curriculum/CurriculumModule';
import { DashboardModule } from './modules/dashboard/DashboardModule';
import { HeadDashboardModule } from './modules/head-dashboard/HeadDashboardModule';
import { InstitutionModule } from './modules/institution/InstitutionModule';
import { JournalsModule } from './modules/journals/JournalsModule';
import { LessonPlansModule } from './modules/lesson-plans/LessonPlansModule';
import { ProfileModule } from './modules/profile/ProfileModule';
import { ReportsModule } from './modules/reports/ReportsModule';
import { SchedulesModule } from './modules/schedules/SchedulesModule';
import { StudentsModule } from './modules/students/StudentsModule';
import { UsersModule } from './modules/users/UsersModule';
import { subscribeCollection } from './services/firestoreService';
import type {
  AcademicCalendarEvent,
  AcademicYear,
  Assessment,
  AssessmentScore,
  AttendanceRecord,
  CurriculumReference,
  GradingPolicy,
  LearningGroup,
  LessonPlan,
  ModuleKey,
  Phase,
  Program,
  QuestionBankItem,
  Report,
  Schedule,
  Semester,
  StaffDirectoryEntry,
  Student,
  Subject,
  TeachingAssignment,
  TeachingJournal,
  UserRole,
} from './types';

const RESTRICTED_MODULE_ROLES: Partial<Record<ModuleKey, UserRole[]>> = {
  institution: ['SUPER_ADMIN', 'HEAD_OF_INSTITUTION', 'ACADEMIC_ADMIN'],
  users: ['SUPER_ADMIN', 'HEAD_OF_INSTITUTION', 'ACADEMIC_ADMIN'],
  academics: ['SUPER_ADMIN', 'HEAD_OF_INSTITUTION', 'ACADEMIC_ADMIN'],
  'head-dashboard': ['SUPER_ADMIN', 'HEAD_OF_INSTITUTION'],
  'audit-logs': ['SUPER_ADMIN', 'HEAD_OF_INSTITUTION'],
};

function AuthenticatedApp() {
  const { accessState, userProfile } = useAuth();
  const [activeModule, setActiveModule] = useState<ModuleKey>('dashboard');

  const [academicYears, setAcademicYears] = useState<AcademicYear[]>([]);
  const [semesters, setSemesters] = useState<Semester[]>([]);
  const [programs, setPrograms] = useState<Program[]>([]);
  const [phases, setPhases] = useState<Phase[]>([]);
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [groups, setGroups] = useState<LearningGroup[]>([]);
  const [students, setStudents] = useState<Student[]>([]);
  const [staff, setStaff] = useState<StaffDirectoryEntry[]>([]);
  const [assignments, setAssignments] = useState<TeachingAssignment[]>([]);
  const [schedules, setSchedules] = useState<Schedule[]>([]);
  const [calendarEvents, setCalendarEvents] = useState<AcademicCalendarEvent[]>([]);
  const [curriculumRefs, setCurriculumRefs] = useState<CurriculumReference[]>([]);
  const [lessonPlans, setLessonPlans] = useState<LessonPlan[]>([]);
  const [journals, setJournals] = useState<TeachingJournal[]>([]);
  const [attendanceRecords, setAttendanceRecords] = useState<AttendanceRecord[]>([]);
  const [assessments, setAssessments] = useState<Assessment[]>([]);
  const [questionBank, setQuestionBank] = useState<QuestionBankItem[]>([]);
  const [scores, setScores] = useState<AssessmentScore[]>([]);
  const [reports, setReports] = useState<Report[]>([]);
  const [gradingPolicies, setGradingPolicies] = useState<GradingPolicy[]>([]);

  useEffect(() => {
    if (accessState !== 'READY' || !userProfile?.uid) return;

    const unsubs = [
      subscribeCollection<AcademicYear>('academic_years', setAcademicYears),
      subscribeCollection<Semester>('semesters', setSemesters),
      subscribeCollection<Program>('programs', setPrograms),
      subscribeCollection<Phase>('phases', setPhases),
      subscribeCollection<Subject>('subjects', setSubjects),
      subscribeCollection<LearningGroup>('learning_groups', setGroups),
      subscribeCollection<Student>('students', setStudents),
      subscribeCollection<StaffDirectoryEntry>('staff_directory', setStaff),
      subscribeCollection<TeachingAssignment>('teaching_assignments', setAssignments),
      subscribeCollection<Schedule>('schedules', setSchedules),
      subscribeCollection<AcademicCalendarEvent>('academic_calendar', setCalendarEvents),
      subscribeCollection<CurriculumReference>('curriculum_references', setCurriculumRefs),
      subscribeCollection<LessonPlan>('lesson_plans', setLessonPlans),
      subscribeCollection<TeachingJournal>('teaching_journals', setJournals),
      subscribeCollection<AttendanceRecord>('attendance', setAttendanceRecords),
      subscribeCollection<Assessment>('assessments', setAssessments),
      subscribeCollection<QuestionBankItem>('question_bank', setQuestionBank),
      subscribeCollection<AssessmentScore>('assessment_scores', setScores),
      subscribeCollection<Report>('reports', setReports),
      subscribeCollection<GradingPolicy>('grading_policies', setGradingPolicies),
    ];

    return () => {
      for (const unsub of unsubs) {
        unsub();
      }
    };
  }, [accessState, userProfile?.uid]);

  const activeYear = useMemo(
    () => academicYears.find((y) => y.isActive) || academicYears[0] || null,
    [academicYears]
  );
  const activeSemester = useMemo(
    () => semesters.find((s) => s.isActive) || semesters[0] || null,
    [semesters]
  );

  const canAccessModule = useMemo(() => {
    if (!userProfile) return false;
    const allowed = RESTRICTED_MODULE_ROLES[activeModule];
    return !allowed || allowed.includes(userProfile.role);
  }, [activeModule, userProfile]);

  useEffect(() => {
    if (accessState === 'READY' && userProfile && !canAccessModule) {
      setActiveModule('dashboard');
    }
  }, [accessState, userProfile, canAccessModule]);

  if (accessState !== 'READY') {
    return <LoginView />;
  }

  return (
    <LayoutShell
      activeModule={activeModule}
      onSelectModule={setActiveModule}
      activeYear={activeYear}
      activeSemester={activeSemester}
    >
      {activeModule === 'dashboard' && (
        <DashboardModule
          students={students}
          staff={staff}
          groups={groups}
          subjects={subjects}
          activeYear={activeYear}
          activeSemester={activeSemester}
          schedules={schedules}
          calendarEvents={calendarEvents}
          lessonPlans={lessonPlans}
          journals={journals}
          attendanceRecords={attendanceRecords}
          assessments={assessments}
          onNavigate={setActiveModule}
        />
      )}

      {activeModule === 'institution' && canAccessModule && <InstitutionModule />}

      {activeModule === 'users' && canAccessModule && <UsersModule subjects={subjects} groups={groups} />}

      {activeModule === 'students' && <StudentsModule students={students} groups={groups} />}

      {activeModule === 'academics' && canAccessModule && (
        <AcademicsModule
          academicYears={academicYears}
          semesters={semesters}
          programs={programs}
          phases={phases}
          groups={groups}
          subjects={subjects}
          assignments={assignments}
          staff={staff}
        />
      )}

      {activeModule === 'curriculum' && (
        <CurriculumModule
          curriculumRefs={curriculumRefs}
          academicYears={academicYears}
          subjects={subjects}
        />
      )}

      {activeModule === 'schedules' && (
        <SchedulesModule
          schedules={schedules}
          academicYears={academicYears}
          semesters={semesters}
          groups={groups}
          subjects={subjects}
          staff={staff}
          calendarEvents={calendarEvents}
        />
      )}

      {activeModule === 'calendar' && (
        <CalendarModule
          events={calendarEvents}
          academicYears={academicYears}
          semesters={semesters}
        />
      )}

      {activeModule === 'lesson-plans' && (
        <LessonPlansModule
          lessonPlans={lessonPlans}
          academicYears={academicYears}
          semesters={semesters}
          groups={groups}
          subjects={subjects}
          curriculumRefs={curriculumRefs}
        />
      )}

      {activeModule === 'journals' && (
        <JournalsModule
          journals={journals}
          academicYears={academicYears}
          semesters={semesters}
          groups={groups}
          subjects={subjects}
          schedules={schedules}
          attendanceRecords={attendanceRecords}
        />
      )}

      {activeModule === 'attendance' && (
        <AttendanceModule
          attendanceRecords={attendanceRecords}
          students={students}
          groups={groups}
          subjects={subjects}
          academicYears={academicYears}
          semesters={semesters}
          schedules={schedules}
          assignments={assignments}
          calendarEvents={calendarEvents}
        />
      )}

      {activeModule === 'assessments' && (
        <AssessmentsModule
          assessments={assessments}
          questionBank={questionBank}
          scores={scores}
          gradingPolicies={gradingPolicies}
          academicYears={academicYears}
          semesters={semesters}
          groups={groups}
          subjects={subjects}
          students={students}
          curriculumRefs={curriculumRefs}
        />
      )}

      {activeModule === 'reports' && (
        <ReportsModule
          reports={reports}
          academicYears={academicYears}
          semesters={semesters}
          groups={groups}
          subjects={subjects}
          students={students}
          staff={staff}
          assessments={assessments}
          scores={scores}
          gradingPolicies={gradingPolicies}
          attendanceRecords={attendanceRecords}
          lessonPlans={lessonPlans}
          journals={journals}
        />
      )}

      {activeModule === 'head-dashboard' && canAccessModule && (
        <HeadDashboardModule
          academicYears={academicYears}
          semesters={semesters}
          groups={groups}
          subjects={subjects}
          students={students}
          staff={staff}
          lessonPlans={lessonPlans}
          journals={journals}
          attendanceRecords={attendanceRecords}
          assessments={assessments}
          scores={scores}
          gradingPolicies={gradingPolicies}
          reports={reports}
          onNavigate={setActiveModule}
        />
      )}

      {activeModule === 'ai-assistant' && (
        <AiAssistantModule
          curriculumRefs={curriculumRefs}
          academicYears={academicYears}
          semesters={semesters}
          groups={groups}
          subjects={subjects}
          students={students}
          staff={staff}
          schedules={schedules}
          lessonPlans={lessonPlans}
          journals={journals}
          attendanceRecords={attendanceRecords}
          assessments={assessments}
          scores={scores}
          gradingPolicies={gradingPolicies}
        />
      )}

      {activeModule === 'audit-logs' && canAccessModule && <AuditLogsModule />}

      {activeModule === 'profile' && <ProfileModule groups={groups} subjects={subjects} />}
    </LayoutShell>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <ToastProvider>
        <AuthProvider>
          <AuthenticatedApp />
        </AuthProvider>
      </ToastProvider>
    </ErrorBoundary>
  );
}
