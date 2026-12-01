import { auth, db } from '../config/firebase';
import { doc, serverTimestamp, setDoc } from 'firebase/firestore';
import { generateId, logAudit } from './firestoreService';
import type { UserRole } from '../types';

async function callAiEndpoint<T>(
  endpoint: string,
  payload: Record<string, unknown>,
  userMeta: { uid: string; email: string; role: UserRole; featureType: string; promptSummary: string }
): Promise<T> {
  const token = await auth.currentUser?.getIdToken();
  if (!token) {
    throw new Error('Sesi login tidak ditemukan. Silakan masuk kembali.');
  }

  const res = await fetch(endpoint, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(payload),
  });

  const data = await res.json().catch(() => ({}));
  const genId = generateId('ai_generations');

  if (!res.ok) {
    try {
      await setDoc(doc(db, 'ai_generations', genId), {
        userId: userMeta.uid,
        userRole: userMeta.role,
        featureType: userMeta.featureType,
        promptSummary: userMeta.promptSummary.slice(0, 400),
        status: 'FAILED',
        createdAt: serverTimestamp(),
      });
    } catch {
      // non-blocking
    }
    throw new Error(data.error || `Permintaan AI gagal (${res.status})`);
  }

  try {
    await setDoc(doc(db, 'ai_generations', genId), {
      userId: userMeta.uid,
      userRole: userMeta.role,
      featureType: userMeta.featureType,
      promptSummary: userMeta.promptSummary.slice(0, 400),
      status: 'COMPLETED',
      createdAt: serverTimestamp(),
    });
    await logAudit({
      userId: userMeta.uid,
      userEmail: userMeta.email,
      userRole: userMeta.role,
      action: 'AI_GENERATE',
      recordType: userMeta.featureType,
      recordId: genId,
      summary: userMeta.promptSummary,
    });
  } catch {
    // non-blocking
  }

  return data as T;
}

export interface GeneratedLessonPlanDraft {
  atp?: string;
  objectives: string;
  materials: string;
  methods: string;
  activities: string;
  resources: string;
  media: string;
  assessmentStrategy: string;
  differentiation: string;
  deepLearningMindful: string;
  deepLearningMeaningful: string;
  deepLearningJoyful: string;
  reflection: string;
  followUp: string;
}

export async function generateLessonPlanDraft(
  input: {
    institutionName?: string;
    academicYear?: string;
    semester?: string;
    program: string;
    phase: string;
    subjectName: string;
    topic: string;
    durationMinutes: number;
    learningMode: string;
    cp: string;
    tp: string;
    atp?: string;
    materials?: string;
    assessmentRef?: string;
    studentCharacteristics: string;
  },
  userMeta: { uid: string; email: string; role: UserRole }
): Promise<GeneratedLessonPlanDraft> {
  const res = await callAiEndpoint<{ draft: GeneratedLessonPlanDraft }>('/api/ai/lesson-plan', input, {
    ...userMeta,
    featureType: 'LESSON_PLAN',
    promptSummary: `Draf RPP ${input.program} Fase ${input.phase} — ${input.subjectName}: ${input.topic}`,
  });
  return res.draft;
}

export interface GeneratedJournalDraft {
  activities: string;
  outcomes: string;
  obstacles: string;
  followUp: string;
  reflection: string;
}

export async function generateJournalDraft(
  input: {
    program?: string;
    subjectName: string;
    topic: string;
    rawNotes: string;
    obstaclesNotes: string;
  },
  userMeta: { uid: string; email: string; role: UserRole }
): Promise<GeneratedJournalDraft> {
  const res = await callAiEndpoint<{ draft: GeneratedJournalDraft }>('/api/ai/journal-draft', input, {
    ...userMeta,
    featureType: 'TEACHING_JOURNAL',
    promptSummary: `Rapikan Jurnal ${input.subjectName}: ${input.topic}`,
  });
  return res.draft;
}

export interface GeneratedStructuredQuestion {
  questionType: 'MULTIPLE_CHOICE' | 'SHORT_ANSWER' | 'ESSAY' | 'PRACTICE';
  difficulty: 'EASY' | 'MEDIUM' | 'HARD';
  topic: string;
  questionText: string;
  options: string[];
  answerKey: string;
  rubric: string;
  maxScore: number;
}

export interface GeneratedAssessmentDraft {
  instrument: string;
  answerKey: string;
  rubric: string;
  structuredQuestions: GeneratedStructuredQuestion[];
}

export async function generateAssessmentDraft(
  input: {
    program: string;
    phase: string;
    subjectName: string;
    category: string;
    topic: string;
    learningObjectives: string;
    cp?: string;
    tp?: string;
    questionCount?: number;
    questionType?: string;
    difficulty?: string;
  },
  userMeta: { uid: string; email: string; role: UserRole }
): Promise<GeneratedAssessmentDraft> {
  const res = await callAiEndpoint<{ draft: GeneratedAssessmentDraft }>('/api/ai/assessment', input, {
    ...userMeta,
    featureType: 'ASSESSMENT',
    promptSummary: `Draf Soal, Kunci & Rubrik ${input.category} ${input.subjectName}: ${input.topic}`,
  });
  return res.draft;
}

export interface GeneratedAssessmentAnalysis {
  outcomeAnalysis: string;
  masteryRateNote: string;
  remedialRecommendations: string;
  enrichmentRecommendations: string;
  studentDescriptions: Array<{ label: string; competencyDescription: string }>;
}

export async function generateAssessmentAnalysis(
  input: {
    program: string;
    phase: string;
    subjectName: string;
    topic: string;
    learningObjectives: string;
    passingGrade: number;
    anonymizedScores: Array<{
      label: string;
      numericScore: number | null;
      rubricLevel?: string;
      achieved: boolean | null;
      descriptiveNote?: string;
    }>;
  },
  userMeta: { uid: string; email: string; role: UserRole }
): Promise<GeneratedAssessmentAnalysis> {
  const res = await callAiEndpoint<{ analysis: GeneratedAssessmentAnalysis }>('/api/ai/assessment-analysis', input, {
    ...userMeta,
    featureType: 'ASSESSMENT_ANALYSIS',
    promptSummary: `Analisis Hasil Belajar & Rekomendasi ${input.subjectName}: ${input.topic}`,
  });
  return res.analysis;
}

export interface GeneratedCompetencySummary {
  competencyDescription: string;
  followUpRecommendation: string;
}

export async function generateCompetencySummary(
  input: {
    program: string;
    phase: string;
    subjectSummaries: Array<Record<string, unknown>>;
    attendanceText: string;
    teacherNotes: string;
  },
  userMeta: { uid: string; email: string; role: UserRole }
): Promise<GeneratedCompetencySummary> {
  const res = await callAiEndpoint<{ draft: GeneratedCompetencySummary }>(
    '/api/ai/competency-summary',
    input,
    {
      ...userMeta,
      featureType: 'COMPETENCY_SUMMARY',
      promptSummary: `Deskripsi Kompetensi Rapor ${input.program} Fase ${input.phase}`,
    }
  );
  return res.draft;
}

export async function askEducationalAssistant(
  input: {
    taskType: string;
    program: string;
    phase: string;
    contextData: string;
    instruction: string;
  },
  userMeta: { uid: string; email: string; role: UserRole }
): Promise<string> {
  const res = await callAiEndpoint<{ text: string }>('/api/ai/assistant', input, {
    ...userMeta,
    featureType: `ASSISTANT_${input.taskType}`,
    promptSummary: input.instruction.slice(0, 200),
  });
  return res.text;
}

export interface GeneratedInstitutionalReportDraft {
  title: string;
  executiveSummary: string;
  learningActivitiesSummary: string;
  attendanceAndParticipationAnalysis: string;
  assessmentAndAchievementAnalysis: string;
  teacherMonitoringNotes: string;
  groupComparisonInsights: string;
  recommendationsAndActionPlan: string;
  fullEditableDraft: string;
}

export async function generateInstitutionalReportDraft(
  input: {
    institutionName?: string;
    periodScope: 'MONTHLY' | 'SEMESTER';
    periodLabel: string;
    filterSummary: string;
    additionalNotes?: string;
    stats: Record<string, unknown>;
  },
  userMeta: { uid: string; email: string; role: UserRole }
): Promise<GeneratedInstitutionalReportDraft> {
  const res = await callAiEndpoint<{ draft: GeneratedInstitutionalReportDraft }>(
    '/api/ai/institutional-report',
    input,
    {
      ...userMeta,
      featureType: `INSTITUTIONAL_REPORT_${input.periodScope}`,
      promptSummary: `Laporan ${input.periodScope === 'MONTHLY' ? 'Bulanan' : 'Semester'} (${input.periodLabel})`,
    }
  );
  return res.draft;
}
