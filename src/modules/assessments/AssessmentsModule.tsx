import React, { useEffect, useMemo, useState } from 'react';
import {
  Archive,
  Award,
  BarChart3,
  BookOpen,
  CheckCircle2,
  ClipboardList,
  Download,
  Edit3,
  Eye,
  FileSpreadsheet,
  FileText,
  History,
  KeyRound,
  Layers,
  Plus,
  Save,
  Search,
  Settings,
  Sparkles,
} from 'lucide-react';
import { EmptyState, Modal, PageHeader, StatCard, StatusText } from '../../components/UI';
import { useAuth } from '../../contexts/AuthContext';
import { useToast } from '../../contexts/ToastContext';
import {
  generateAssessmentAnalysis,
  generateAssessmentDraft,
  type GeneratedAssessmentAnalysis,
  type GeneratedStructuredQuestion,
} from '../../services/aiService';
import {
  exportExcelWorkbook,
  exportOfficialDocx,
  exportOfficialPdf,
} from '../../services/documentExportService';
import { createDocument, logAudit, updateDocument } from '../../services/firestoreService';
import {
  PROGRAM_LABELS,
  PROGRAM_PHASES,
  type AcademicYear,
  type Assessment,
  type AssessmentCategory,
  type AssessmentHistoryEntry,
  type AssessmentScore,
  type CurriculumReference,
  type GradingPolicy,
  type LearningGroup,
  type PhaseCode,
  type ProgramCode,
  type QuestionBankItem,
  type QuestionDifficulty,
  type QuestionType,
  type ScoringType,
  type Semester,
  type Student,
  type Subject,
} from '../../types';

const CATEGORY_LABELS: Record<AssessmentCategory, string> = {
  DIAGNOSTIC: 'Diagnostik Pra-Semester',
  FORMATIVE: 'Asesmen Formatif',
  SUMMATIVE: 'Asesmen Sumatif',
  END_OF_SEMESTER: 'Asesmen Akhir Semester (PAS)',
};

const CATEGORY_SHORT_LABELS: Record<AssessmentCategory, string> = {
  DIAGNOSTIC: 'Diagnostik',
  FORMATIVE: 'Formatif',
  SUMMATIVE: 'Sumatif',
  END_OF_SEMESTER: 'Akhir Semester',
};

const SCORING_TYPE_LABELS: Record<ScoringType, string> = {
  NUMERIC: 'Skor Angka (0–100)',
  RUBRIC: 'Tingkatan Rubrik',
  DESCRIPTIVE: 'Penilaian Deskriptif',
};

const QUESTION_TYPE_LABELS: Record<QuestionType, string> = {
  MULTIPLE_CHOICE: 'Pilihan Ganda',
  SHORT_ANSWER: 'Isian Singkat',
  ESSAY: 'Uraian / Esai',
  PRACTICE: 'Tugas Praktik / Proyek',
};

const DIFFICULTY_LABELS: Record<QuestionDifficulty, string> = {
  EASY: 'Mudah',
  MEDIUM: 'Sedang',
  HARD: 'Sukar',
};

const DEFAULT_RUBRIC_LEVELS = [
  'Perlu Bimbingan',
  'Cukup Berkembang',
  'Berkembang Sesuai Harapan',
  'Sangat Mahir',
];

type ScoreDraftRow = {
  studentId: string;
  studentName: string;
  nis: string;
  scoreInput: string;
  rubricLevel: string;
  descriptiveNote: string;
  competencyAchieved: boolean;
  feedback: string;
  touched: boolean;
  existingId?: string;
  existingHistory?: AssessmentHistoryEntry[];
};

export function AssessmentsModule({
  assessments,
  questionBank,
  scores,
  gradingPolicies,
  academicYears,
  semesters,
  groups,
  subjects,
  students,
  curriculumRefs,
}: {
  assessments: Assessment[];
  questionBank: QuestionBankItem[];
  scores: AssessmentScore[];
  gradingPolicies: GradingPolicy[];
  academicYears: AcademicYear[];
  semesters: Semester[];
  groups: LearningGroup[];
  subjects: Subject[];
  students: Student[];
  curriculumRefs: CurriculumReference[];
}) {
  const { userProfile, institution } = useAuth();
  const { showToast } = useToast();
  const role = userProfile?.role || 'TEACHER';
  const canCreate = ['SUPER_ADMIN', 'ACADEMIC_ADMIN', 'LEARNING_TUTOR', 'TEACHER'].includes(role);
  const canManagePolicy = role === 'SUPER_ADMIN' || role === 'ACADEMIC_ADMIN';

  const [tab, setTab] = useState<'instruments' | 'question-bank' | 'gradebook' | 'policy' | 'history'>('instruments');

  // Filters for Tab 1 (Instruments)
  const [progFilter, setProgFilter] = useState<string>('ALL');
  const [groupFilter, setGroupFilter] = useState<string>('ALL');
  const [subjectFilter, setSubjectFilter] = useState<string>('ALL');
  const [categoryFilter, setCategoryFilter] = useState<string>('ALL');
  const [searchAssessment, setSearchAssessment] = useState('');

  // Create / Edit assessment modal
  const [modalOpen, setModalOpen] = useState(false);
  const [editingAssessment, setEditingAssessment] = useState<Assessment | null>(null);
  const [aiLoading, setAiLoading] = useState(false);
  const [savingAssessment, setSavingAssessment] = useState(false);
  const [aiQuestionCount, setAiQuestionCount] = useState(5);
  const [aiQuestionType, setAiQuestionType] = useState<QuestionType | 'MIXED'>('ESSAY');
  const [aiDifficulty, setAiDifficulty] = useState<QuestionDifficulty>('MEDIUM');
  const [lastAiStructuredQuestions, setLastAiStructuredQuestions] = useState<GeneratedStructuredQuestion[]>([]);
  const [savingAiToBank, setSavingAiToBank] = useState(false);

  // Question Bank picker modal for Assessments
  const [bankPickerOpen, setBankPickerOpen] = useState(false);
  const [selectedBankIds, setSelectedBankIds] = useState<string[]>([]);

  // View Assessment History modal
  const [historyModalAssessment, setHistoryModalAssessment] = useState<Assessment | null>(null);

  const activeYear = academicYears.find((y) => y.isActive) || academicYears[0];
  const activeSemester = semesters.find((s) => s.isActive) || semesters[0];

  const [form, setForm] = useState({
    name: '',
    academicYearId: activeYear?.id || '',
    semesterId: activeSemester?.id || '',
    programCode: 'PAKET_C' as ProgramCode,
    phaseCode: 'E' as PhaseCode,
    groupId: '',
    subjectId: '',
    date: new Date().toISOString().slice(0, 10),
    category: 'FORMATIVE' as AssessmentCategory,
    scoringType: 'NUMERIC' as ScoringType,
    learningObjectives: '',
    instrument: '',
    answerKey: '',
    rubric: '',
    questionIds: [] as string[],
    maxScore: 100,
    countsTowardFinal: true,
  });

  // Score Entry Modal
  const [scoringAssessment, setScoringAssessment] = useState<Assessment | null>(null);
  const [draftScores, setDraftScores] = useState<ScoreDraftRow[]>([]);
  const [savingScores, setSavingScores] = useState(false);
  const [scoringAiLoading, setScoringAiLoading] = useState(false);

  // Tab 2: Question Bank State
  const [qbProgFilter, setQbProgFilter] = useState<string>('ALL');
  const [qbSubFilter, setQbSubFilter] = useState<string>('ALL');
  const [qbCatFilter, setQbCatFilter] = useState<string>('ALL');
  const [qbTypeFilter, setQbTypeFilter] = useState<string>('ALL');
  const [qbSearch, setQbSearch] = useState('');
  const [qbModalOpen, setQbModalOpen] = useState(false);
  const [editingQuestion, setEditingQuestion] = useState<QuestionBankItem | null>(null);
  const [savingQuestion, setSavingQuestion] = useState(false);
  const [qbAiModalOpen, setQbAiModalOpen] = useState(false);
  const [qbAiLoading, setQbAiLoading] = useState(false);
  const [qbForm, setQbForm] = useState({
    programCode: 'PAKET_C' as ProgramCode,
    phaseCode: 'E' as PhaseCode,
    subjectId: '',
    category: 'FORMATIVE' as AssessmentCategory,
    questionType: 'MULTIPLE_CHOICE' as QuestionType,
    difficulty: 'MEDIUM' as QuestionDifficulty,
    topic: '',
    questionText: '',
    optionsText: '',
    answerKey: '',
    rubric: '',
    maxScore: 10,
  });
  const [qbAiForm, setQbAiForm] = useState({
    programCode: 'PAKET_C' as ProgramCode,
    phaseCode: 'E' as PhaseCode,
    subjectId: '',
    category: 'FORMATIVE' as AssessmentCategory,
    questionType: 'MULTIPLE_CHOICE' as QuestionType,
    difficulty: 'MEDIUM' as QuestionDifficulty,
    topic: '',
    learningObjectives: '',
    questionCount: 5,
  });

  // Tab 3: Gradebook & Group Recap State
  const [gbMode, setGbMode] = useState<'subject' | 'group-recap'>('subject');
  const [gbYearId, setGbYearId] = useState(activeYear?.id || '');
  const [gbSemId, setGbSemId] = useState(activeSemester?.id || '');
  const [gbGroupId, setGbGroupId] = useState(groups.find((g) => g.status === 'ACTIVE')?.id || '');
  const [gbSubjectId, setGbSubjectId] = useState(subjects.find((s) => s.status === 'ACTIVE')?.id || '');
  const [analysisLoading, setAnalysisLoading] = useState(false);
  const [analysisModalOpen, setAnalysisModalOpen] = useState(false);
  const [analysisResult, setAnalysisResult] = useState<{
    result: GeneratedAssessmentAnalysis;
    studentLabelMap: Array<{ label: string; studentName: string; nis: string; finalScore: number | null }>;
  } | null>(null);
  const [studentCardTarget, setStudentCardTarget] = useState<Student | null>(null);

  // Tab 4: Policy Editor
  const [policyProgram, setPolicyProgram] = useState<ProgramCode>('PAKET_C');
  const [policyYearId, setPolicyYearId] = useState(activeYear?.id || '');
  const [policyForm, setPolicyForm] = useState({
    includeDiagnosticInFinal: false,
    formativeWeight: 40,
    summativeWeight: 35,
    endOfSemesterWeight: 25,
    passingGrade: 70,
    notes: '',
  });
  const [savingPolicy, setSavingPolicy] = useState(false);

  const groupMap = useMemo(() => new Map(groups.map((g) => [g.id, g])), [groups]);
  const subjectMap = useMemo(() => new Map(subjects.map((s) => [s.id, s])), [subjects]);
  const yearMap = useMemo(() => new Map(academicYears.map((y) => [y.id, y])), [academicYears]);
  const semMap = useMemo(() => new Map(semesters.map((s) => [s.id, s])), [semesters]);

  useEffect(() => {
    if (!gbYearId && activeYear?.id) setGbYearId(activeYear.id);
    if (!gbSemId && activeSemester?.id) setGbSemId(activeSemester.id);
    if (!policyYearId && activeYear?.id) setPolicyYearId(activeYear.id);
  }, [activeYear?.id, activeSemester?.id, gbYearId, gbSemId, policyYearId]);

  useEffect(() => {
    const existing = gradingPolicies.find(
      (p) => p.academicYearId === policyYearId && p.programCode === policyProgram
    );
    if (existing) {
      setPolicyForm({
        includeDiagnosticInFinal: existing.includeDiagnosticInFinal,
        formativeWeight: existing.formativeWeight,
        summativeWeight: existing.summativeWeight,
        endOfSemesterWeight: existing.endOfSemesterWeight ?? 0,
        passingGrade: existing.passingGrade,
        notes: existing.notes || '',
      });
    } else {
      setPolicyForm({
        includeDiagnosticInFinal: false,
        formativeWeight: 40,
        summativeWeight: 35,
        endOfSemesterWeight: 25,
        passingGrade: 70,
        notes:
          'Asesmen diagnostik pra-semester digunakan untuk pemetaan awal kesiapan belajar dan tidak otomatis dimasukkan ke nilai rapor semester.',
      });
    }
  }, [gradingPolicies, policyYearId, policyProgram]);

  const getPolicyFor = (yearId: string, progCode: ProgramCode) => {
    const policy = gradingPolicies.find((p) => p.academicYearId === yearId && p.programCode === progCode);
    const fWeight = policy?.formativeWeight ?? 40;
    const sWeight = policy?.summativeWeight ?? 35;
    const eWeight = policy ? (policy.endOfSemesterWeight ?? 0) : 25;
    const kktp = policy?.passingGrade ?? 70;
    const includeDiag = policy?.includeDiagnosticInFinal ?? false;
    return { fWeight, sWeight, eWeight, kktp, includeDiag };
  };

  const computeSubjectSummaryForStudent = (
    studentId: string,
    groupId: string,
    subjectId: string,
    yearId: string,
    semesterId: string
  ) => {
    const grp = groupMap.get(groupId);
    const { fWeight, sWeight, eWeight, kktp, includeDiag } = getPolicyFor(
      yearId,
      grp?.programCode || 'PAKET_C'
    );

    const relevant = assessments.filter(
      (a) =>
        a.status === 'ACTIVE' &&
        a.groupId === groupId &&
        a.subjectId === subjectId &&
        (!yearId || a.academicYearId === yearId) &&
        (!semesterId || a.semesterId === semesterId)
    );

    const diagScores: number[] = [];
    const formScores: number[] = [];
    const sumScores: number[] = [];
    const eosScores: number[] = [];

    for (const a of relevant) {
      const sc = scores.find((x) => x.assessmentId === a.id && x.studentId === studentId);
      if (!sc || typeof sc.numericScore !== 'number' || Number.isNaN(sc.numericScore)) continue;
      const normalized = a.maxScore > 0 ? Math.round((sc.numericScore / a.maxScore) * 1000) / 10 : sc.numericScore;
      if (a.category === 'DIAGNOSTIC') diagScores.push(normalized);
      else if (a.category === 'FORMATIVE' && a.countsTowardFinal) formScores.push(normalized);
      else if (a.category === 'SUMMATIVE' && a.countsTowardFinal) sumScores.push(normalized);
      else if (a.category === 'END_OF_SEMESTER' && a.countsTowardFinal) eosScores.push(normalized);
    }

    const avg = (arr: number[]) =>
      arr.length > 0 ? Math.round((arr.reduce((sum, v) => sum + v, 0) / arr.length) * 10) / 10 : null;

    const diagAvg = avg(diagScores);
    const formAvg = avg(formScores);
    const sumAvg = avg(sumScores);
    const eosAvg = avg(eosScores);

    let weightedTotal = 0;
    let totalWeightUsed = 0;
    if (formAvg !== null && fWeight > 0) {
      weightedTotal += formAvg * fWeight;
      totalWeightUsed += fWeight;
    }
    if (sumAvg !== null && sWeight > 0) {
      weightedTotal += sumAvg * sWeight;
      totalWeightUsed += sWeight;
    }
    if (eosAvg !== null && eWeight > 0) {
      weightedTotal += eosAvg * eWeight;
      totalWeightUsed += eWeight;
    }

    let finalScore: number | null = null;
    if (totalWeightUsed > 0) {
      finalScore = Math.round((weightedTotal / totalWeightUsed) * 10) / 10;
    } else if (includeDiag && diagAvg !== null) {
      // Only when institutional policy explicitly enables diagnostic fallback
      finalScore = diagAvg;
    }

    return {
      diagAvg,
      formAvg,
      sumAvg,
      eosAvg,
      finalScore,
      achieved: finalScore !== null ? finalScore >= kktp : null,
    };
  };

  // Filtered Lists
  const filteredAssessments = useMemo(() => {
    const q = searchAssessment.trim().toLowerCase();
    return assessments
      .filter((a) => a.status === 'ACTIVE')
      .filter((a) => {
        if (progFilter !== 'ALL' && a.programCode !== progFilter) return false;
        if (groupFilter !== 'ALL' && a.groupId !== groupFilter) return false;
        if (subjectFilter !== 'ALL' && a.subjectId !== subjectFilter) return false;
        if (categoryFilter !== 'ALL' && a.category !== categoryFilter) return false;
        if (q && !a.name.toLowerCase().includes(q) && !(a.learningObjectives || '').toLowerCase().includes(q)) {
          return false;
        }
        return true;
      })
      .sort((a, b) => b.date.localeCompare(a.date));
  }, [assessments, progFilter, groupFilter, subjectFilter, categoryFilter, searchAssessment]);

  const filteredQuestions = useMemo(() => {
    const q = qbSearch.trim().toLowerCase();
    return questionBank
      .filter((item) => item.status === 'ACTIVE')
      .filter((item) => {
        if (qbProgFilter !== 'ALL' && item.programCode !== qbProgFilter) return false;
        if (qbSubFilter !== 'ALL' && item.subjectId !== qbSubFilter) return false;
        if (qbCatFilter !== 'ALL' && item.category !== qbCatFilter) return false;
        if (qbTypeFilter !== 'ALL' && item.questionType !== qbTypeFilter) return false;
        if (
          q &&
          !item.topic.toLowerCase().includes(q) &&
          !item.questionText.toLowerCase().includes(q)
        ) {
          return false;
        }
        return true;
      });
  }, [questionBank, qbProgFilter, qbSubFilter, qbCatFilter, qbTypeFilter, qbSearch]);

  const scoreCountByAssessment = useMemo(() => {
    const map = new Map<string, number>();
    for (const sc of scores) {
      map.set(sc.assessmentId, (map.get(sc.assessmentId) || 0) + 1);
    }
    return map;
  }, [scores]);

  // Matched Curriculum Reference for current Assessment Form
  const matchedCurriculum = useMemo(() => {
    return curriculumRefs.find(
      (c) =>
        c.status === 'ACTIVE' &&
        c.programCode === form.programCode &&
        c.phaseCode === form.phaseCode &&
        (c.subjectId === form.subjectId ||
          c.subjectName.toLowerCase() === (subjectMap.get(form.subjectId)?.name || '').toLowerCase())
    );
  }, [curriculumRefs, form.programCode, form.phaseCode, form.subjectId, subjectMap]);

  // Tab 1 Handlers
  const openCreate = () => {
    setEditingAssessment(null);
    setLastAiStructuredQuestions([]);
    setForm({
      name: '',
      academicYearId: activeYear?.id || academicYears[0]?.id || '',
      semesterId: activeSemester?.id || semesters[0]?.id || '',
      programCode: 'PAKET_C',
      phaseCode: 'E',
      groupId: groups.find((g) => g.status === 'ACTIVE')?.id || '',
      subjectId: subjects.find((s) => s.status === 'ACTIVE')?.id || '',
      date: new Date().toISOString().slice(0, 10),
      category: 'FORMATIVE',
      scoringType: 'NUMERIC',
      learningObjectives: '',
      instrument: '',
      answerKey: '',
      rubric: '',
      questionIds: [],
      maxScore: 100,
      countsTowardFinal: true,
    });
    setModalOpen(true);
  };

  const openEdit = (a: Assessment) => {
    setEditingAssessment(a);
    setLastAiStructuredQuestions([]);
    setForm({
      name: a.name,
      academicYearId: a.academicYearId,
      semesterId: a.semesterId,
      programCode: a.programCode,
      phaseCode: a.phaseCode,
      groupId: a.groupId,
      subjectId: a.subjectId,
      date: a.date,
      category: a.category,
      scoringType: a.scoringType,
      learningObjectives: a.learningObjectives || '',
      instrument: a.instrument || '',
      answerKey: a.answerKey || '',
      rubric: a.rubric || '',
      questionIds: a.questionIds || [],
      maxScore: a.maxScore || 100,
      countsTowardFinal: a.countsTowardFinal,
    });
    setModalOpen(true);
  };

  const handleGenerateAi = async () => {
    if (!userProfile) return;
    if (!form.subjectId || (!form.learningObjectives.trim() && !form.name.trim())) {
      showToast('Pilih Mata Pelajaran dan isi Nama/Topik atau Tujuan Pembelajaran', 'error');
      return;
    }
    setAiLoading(true);
    try {
      const subName = subjectMap.get(form.subjectId)?.name || form.subjectId;
      const draft = await generateAssessmentDraft(
        {
          program: PROGRAM_LABELS[form.programCode],
          phase: form.phaseCode,
          subjectName: subName,
          category: CATEGORY_LABELS[form.category],
          topic: form.name.trim() || subName,
          learningObjectives: form.learningObjectives,
          cp: matchedCurriculum?.cp || '',
          tp: matchedCurriculum?.tp || '',
          questionCount: aiQuestionCount,
          questionType: aiQuestionType,
          difficulty: aiDifficulty,
        },
        { uid: userProfile.uid, email: userProfile.email, role: userProfile.role }
      );
      setForm((prev) => ({
        ...prev,
        instrument: draft.instrument || prev.instrument,
        answerKey: draft.answerKey || prev.answerKey,
        rubric: draft.rubric || prev.rubric,
      }));
      setLastAiStructuredQuestions(Array.isArray(draft.structuredQuestions) ? draft.structuredQuestions : []);
      showToast(
        'Soal, kunci jawaban, & rubrik disusun Gemini AI',
        'success',
        'Silakan tinjau atau simpan butir soal ke Bank Soal.'
      );
    } catch (err) {
      showToast('Gagal membuat draf asesmen AI', 'error', err instanceof Error ? err.message : undefined);
    } finally {
      setAiLoading(false);
    }
  };

  const handleSaveAiQuestionsToBank = async () => {
    if (!userProfile || lastAiStructuredQuestions.length === 0 || !form.subjectId) return;
    setSavingAiToBank(true);
    try {
      const savedIds: string[] = [];
      for (const q of lastAiStructuredQuestions) {
        const id = await createDocument(
          'question_bank',
          {
            academicYearId: form.academicYearId || activeYear?.id || '',
            programCode: form.programCode,
            phaseCode: form.phaseCode,
            subjectId: form.subjectId,
            category: form.category,
            questionType: q.questionType || 'ESSAY',
            difficulty: q.difficulty || 'MEDIUM',
            topic: (q.topic || form.name || 'Umum').slice(0, 200),
            questionText: q.questionText.slice(0, 4000),
            options: Array.isArray(q.options) ? q.options.slice(0, 10) : [],
            answerKey: (q.answerKey || '').slice(0, 3000),
            rubric: (q.rubric || '').slice(0, 3000),
            maxScore: Number(q.maxScore) || 10,
            aiGenerated: true,
            teacherId: userProfile.uid,
            teacherName: userProfile.fullName,
            status: 'ACTIVE',
          },
          userProfile.uid
        );
        savedIds.push(id);
      }
      setForm((prev) => ({
        ...prev,
        questionIds: Array.from(new Set([...prev.questionIds, ...savedIds])).slice(0, 100),
      }));
      setLastAiStructuredQuestions([]);
      showToast(`${savedIds.length} butir soal AI ditambahkan ke Bank Soal`, 'success');
    } catch (err) {
      showToast('Gagal menyimpan soal ke Bank Soal', 'error', err instanceof Error ? err.message : undefined);
    } finally {
      setSavingAiToBank(false);
    }
  };

  const handleApplyPickedQuestions = () => {
    const picked = questionBank.filter((q) => selectedBankIds.includes(q.id));
    if (picked.length === 0) {
      setBankPickerOpen(false);
      return;
    }
    const qBlock = picked
      .map((q, idx) => {
        const opts = q.options && q.options.length > 0 ? `\n${q.options.join('\n')}` : '';
        return `${idx + 1}. [${QUESTION_TYPE_LABELS[q.questionType]} · Skor Maks ${q.maxScore}] ${q.questionText}${opts}`;
      })
      .join('\n\n');
    const keyBlock = picked
      .map((q, idx) => `${idx + 1}. ${q.answerKey || '-'}`)
      .join('\n');
    const rubBlock = picked
      .map((q, idx) => `${idx + 1}. (Skor ${q.maxScore}) ${q.rubric || '-'}`)
      .join('\n');

    setForm((prev) => ({
      ...prev,
      questionIds: Array.from(new Set([...prev.questionIds, ...picked.map((p) => p.id)])).slice(0, 100),
      instrument: prev.instrument ? `${prev.instrument}\n\n${qBlock}` : qBlock,
      answerKey: prev.answerKey ? `${prev.answerKey}\n\n${keyBlock}` : keyBlock,
      rubric: prev.rubric ? `${prev.rubric}\n\n${rubBlock}` : rubBlock,
    }));
    setBankPickerOpen(false);
    showToast(`${picked.length} soal dari Bank Soal dilampirkan ke instrumen`, 'success');
  };

  const handleSaveAssessment = async () => {
    if (!userProfile || !canCreate) return;
    const ayId = form.academicYearId || activeYear?.id || '';
    const semId = form.semesterId || activeSemester?.id || '';
    if (!form.name.trim() || !ayId || !semId || !form.groupId || !form.subjectId) {
      showToast('Nama asesmen, Tahun Ajaran, Semester, Rombel, dan Mapel wajib diisi', 'error');
      return;
    }

    // Diagnostic assessments strictly do NOT automatically feed final grade unless policy overrides
    const countsTowardFinal = form.category === 'DIAGNOSTIC' ? false : form.countsTowardFinal;

    const historyEntry: AssessmentHistoryEntry = {
      editedAt: new Date().toISOString(),
      editedBy: userProfile.uid,
      editedByName: userProfile.fullName,
      actionType: editingAssessment ? 'UPDATE_INSTRUMENT' : 'CREATE_INSTRUMENT',
      summary: editingAssessment
        ? `Memperbarui instrumen asesmen (${CATEGORY_SHORT_LABELS[form.category]})`
        : `Membuat instrumen ${CATEGORY_SHORT_LABELS[form.category]} (${SCORING_TYPE_LABELS[form.scoringType]})`,
    };

    const nextHistory = [...(editingAssessment?.history || []), historyEntry].slice(-100);

    setSavingAssessment(true);
    try {
      const payload = {
        name: form.name.trim(),
        academicYearId: ayId,
        semesterId: semId,
        programCode: form.programCode,
        phaseCode: form.phaseCode,
        groupId: form.groupId,
        subjectId: form.subjectId,
        teacherId: editingAssessment?.teacherId || userProfile.uid,
        teacherName: editingAssessment?.teacherName || userProfile.fullName,
        date: form.date,
        category: form.category,
        scoringType: form.scoringType,
        learningObjectives: form.learningObjectives.trim(),
        instrument: form.instrument.trim().slice(0, 8000),
        answerKey: form.answerKey.trim().slice(0, 6000),
        rubric: form.rubric.trim().slice(0, 6000),
        questionIds: form.questionIds.slice(0, 100),
        history: nextHistory,
        maxScore: Number(form.maxScore) || 100,
        countsTowardFinal,
        status: 'ACTIVE' as const,
      };

      if (editingAssessment) {
        await updateDocument('assessments', editingAssessment.id, payload, userProfile.uid);
        await logAudit({
          userId: userProfile.uid,
          userEmail: userProfile.email,
          userRole: userProfile.role,
          action: 'UPDATE',
          recordType: 'assessments',
          recordId: editingAssessment.id,
          summary: `Memperbarui asesmen ${payload.category}: ${payload.name}`,
        });
        showToast('Instrumen asesmen diperbarui', 'success');
      } else {
        const id = await createDocument('assessments', payload, userProfile.uid);
        await logAudit({
          userId: userProfile.uid,
          userEmail: userProfile.email,
          userRole: userProfile.role,
          action: 'CREATE',
          recordType: 'assessments',
          recordId: id,
          summary: `Membuat asesmen ${payload.category}: ${payload.name}`,
        });
        showToast('Instrumen asesmen berhasil dibuat', 'success');
      }
      setModalOpen(false);
    } catch (err) {
      showToast('Gagal menyimpan asesmen', 'error', err instanceof Error ? err.message : undefined);
    } finally {
      setSavingAssessment(false);
    }
  };

  const handleArchiveAssessment = async (a: Assessment) => {
    if (!userProfile) return;
    try {
      const entry: AssessmentHistoryEntry = {
        editedAt: new Date().toISOString(),
        editedBy: userProfile.uid,
        editedByName: userProfile.fullName,
        actionType: 'ARCHIVE',
        summary: 'Mengarsipkan instrumen asesmen',
      };
      await updateDocument(
        'assessments',
        a.id,
        { status: 'ARCHIVED', history: [...(a.history || []), entry].slice(-100) },
        userProfile.uid
      );
      await logAudit({
        userId: userProfile.uid,
        userEmail: userProfile.email,
        userRole: userProfile.role,
        action: 'ARCHIVE',
        recordType: 'assessments',
        recordId: a.id,
        summary: `Mengarsipkan asesmen: ${a.name}`,
      });
      showToast('Instrumen asesmen diarsipkan', 'success');
    } catch (err) {
      showToast('Gagal mengarsipkan asesmen', 'error', err instanceof Error ? err.message : undefined);
    }
  };

  const handleExportInstrumentDoc = async (a: Assessment, format: 'docx' | 'pdf') => {
    const subName = subjectMap.get(a.subjectId)?.name || a.subjectId;
    const grpName = groupMap.get(a.groupId)?.name || a.groupId;
    const payload = {
      filename: `Instrumen_${a.name.replace(/\s+/g, '_')}`,
      title: `Instrumen ${CATEGORY_LABELS[a.category]}`,
      subtitle: `${PROGRAM_LABELS[a.programCode]} · Fase ${a.phaseCode} · ${subName}`,
      metadataPairs: [
        ['Nama Asesmen', a.name],
        ['Rombel & Tanggal', `${grpName} · ${a.date}`],
        ['Pendidik / Pamong', a.teacherName],
        ['Jenis Penilaian', `${SCORING_TYPE_LABELS[a.scoringType]} (Skor Maks ${a.maxScore})`],
        ['Status Nilai Rapor', a.countsTowardFinal ? 'Diperhitungkan ke Nilai Akhir' : 'Pemetaan / Non-Rapor'],
      ] as Array<[string, string]>,
      sections: [
        { heading: 'Tujuan Pembelajaran yang Diukur', body: a.learningObjectives || '-' },
        { heading: 'Naskah Soal / Tugas Asesmen', body: a.instrument || '-' },
        { heading: 'Kunci Jawaban', body: a.answerKey || 'Belum dilampirkan' },
        { heading: 'Rubrik & Pedoman Penskoran', body: a.rubric || '-' },
      ],
      signatureLeftLabel: 'Kepala SPNF SKB Minahasa Tenggara',
      signatureRightLabel: 'Pendidik / Pamong Belajar',
      signatureRightName: a.teacherName,
    };
    if (format === 'docx') await exportOfficialDocx(institution, payload);
    else await exportOfficialPdf(institution, payload);
  };

  // Scoring Modal Handlers
  const openScoringModal = (a: Assessment) => {
    const groupStudents = students
      .filter((s) => s.status === 'ACTIVE' && s.groupId === a.groupId)
      .sort((x, y) => x.fullName.localeCompare(y.fullName));

    const existingForAssessment = scores.filter((sc) => sc.assessmentId === a.id);
    const byStudent = new Map(existingForAssessment.map((sc) => [sc.studentId, sc]));
    const { kktp } = getPolicyFor(a.academicYearId, a.programCode);

    const rows: ScoreDraftRow[] = groupStudents.map((st) => {
      const prev = byStudent.get(st.id);
      const hasNumeric = prev && typeof prev.numericScore === 'number';
      return {
        studentId: st.id,
        studentName: st.fullName,
        nis: st.nis,
        scoreInput: hasNumeric ? String(prev.numericScore) : '',
        rubricLevel: prev?.rubricLevel ?? DEFAULT_RUBRIC_LEVELS[2],
        descriptiveNote: prev?.descriptiveNote ?? '',
        competencyAchieved: prev?.competencyAchieved ?? (hasNumeric ? (prev.numericScore! / (a.maxScore || 100)) * 100 >= kktp : false),
        feedback: prev?.feedback ?? '',
        touched: Boolean(prev),
        existingId: prev?.id,
        existingHistory: prev?.history || [],
      };
    });

    setDraftScores(rows);
    setScoringAssessment(a);
  };

  const handleSaveScores = async () => {
    if (!scoringAssessment || !userProfile || !canCreate) return;
    // Never invent missing scores: only save students who actually have a numeric entry, existing doc, or explicit descriptive/rubric feedback entered
    const rowsToSave = draftScores.filter((row) => {
      if (row.existingId) return true;
      if (row.scoreInput.trim() !== '') return true;
      if (scoringAssessment.scoringType !== 'NUMERIC' && (row.touched || row.descriptiveNote.trim() || row.feedback.trim())) {
        return true;
      }
      return false;
    });

    if (rowsToSave.length === 0) {
      showToast('Belum ada nilai yang diinput untuk disimpan', 'warning');
      return;
    }

    setSavingScores(true);
    try {
      const nowIso = new Date().toISOString();
      for (const row of rowsToSave) {
        const docId = `${scoringAssessment.id}_${row.studentId}`.replace(/[^a-zA-Z0-9_\-]/g, '_');
        const parsedNum = row.scoreInput.trim() === '' ? undefined : Math.max(0, Math.min(Number(scoringAssessment.maxScore || 100), Number(row.scoreInput)));
        const scoreHistoryEntry: AssessmentHistoryEntry = {
          editedAt: nowIso,
          editedBy: userProfile.uid,
          editedByName: userProfile.fullName,
          actionType: row.existingId ? 'UPDATE_SCORE' : 'CREATE_SCORE',
          summary:
            parsedNum !== undefined
              ? `Nilai ${parsedNum}/${scoringAssessment.maxScore} (${row.rubricLevel})`
              : `Penilaian ${row.rubricLevel}${row.competencyAchieved ? ' (Tuntas)' : ''}`,
        };

        const payload: Record<string, unknown> = {
          assessmentId: scoringAssessment.id,
          studentId: row.studentId,
          studentName: row.studentName,
          groupId: scoringAssessment.groupId,
          subjectId: scoringAssessment.subjectId,
          teacherId: row.existingId ? scoringAssessment.teacherId : userProfile.uid,
          rubricLevel: row.rubricLevel,
          descriptiveNote: row.descriptiveNote.trim(),
          competencyAchieved: Boolean(row.competencyAchieved),
          feedback: row.feedback.trim(),
          history: [...(row.existingHistory || []), scoreHistoryEntry].slice(-50),
          status: 'ACTIVE' as const,
        };
        if (parsedNum !== undefined && !Number.isNaN(parsedNum)) {
          payload.numericScore = parsedNum;
        }

        if (row.existingId) {
          await updateDocument('assessment_scores', row.existingId, payload, userProfile.uid);
        } else {
          await createDocument('assessment_scores', payload, userProfile.uid, docId);
        }
      }

      // Append assessment-level history
      const assessmentHistoryEntry: AssessmentHistoryEntry = {
        editedAt: nowIso,
        editedBy: userProfile.uid,
        editedByName: userProfile.fullName,
        actionType: 'SCORE_ENTRY',
        summary: `Menyimpan/memperbarui nilai untuk ${rowsToSave.length} peserta didik`,
      };
      await updateDocument(
        'assessments',
        scoringAssessment.id,
        {
          history: [...(scoringAssessment.history || []), assessmentHistoryEntry].slice(-100),
        },
        userProfile.uid
      );

      await logAudit({
        userId: userProfile.uid,
        userEmail: userProfile.email,
        userRole: userProfile.role,
        action: 'UPDATE',
        recordType: 'assessment_scores',
        recordId: scoringAssessment.id,
        summary: `Menyimpan nilai ${rowsToSave.length} siswa untuk asesmen "${scoringAssessment.name}"`,
      });
      showToast(`Nilai ${rowsToSave.length} peserta didik tersimpan`, 'success');
      setScoringAssessment(null);
    } catch (err) {
      showToast('Gagal menyimpan nilai asesmen', 'error', err instanceof Error ? err.message : undefined);
    } finally {
      setSavingScores(false);
    }
  };

  const handleGenerateScoringAiFeedback = async () => {
    if (!scoringAssessment || !userProfile) return;
    const gradedRows = draftScores.filter(
      (r) => r.scoreInput.trim() !== '' || r.descriptiveNote.trim() !== '' || r.touched
    );
    if (gradedRows.length === 0) {
      showToast('Input nilai nyata minimal 1 siswa terlebih dahulu sebelum meminta deskripsi AI', 'warning');
      return;
    }

    const { kktp } = getPolicyFor(scoringAssessment.academicYearId, scoringAssessment.programCode);
    setScoringAiLoading(true);
    try {
      const labelToStudentId = new Map<string, string>();
      const anonymized = gradedRows.map((r, idx) => {
        const label = `Peserta Didik #${idx + 1}`;
        labelToStudentId.set(label, r.studentId);
        const num = r.scoreInput.trim() !== '' ? Number(r.scoreInput) : null;
        return {
          label,
          numericScore: num !== null && !Number.isNaN(num) ? num : null,
          rubricLevel: r.rubricLevel,
          achieved: r.competencyAchieved,
          descriptiveNote: r.descriptiveNote,
        };
      });

      const subName = subjectMap.get(scoringAssessment.subjectId)?.name || scoringAssessment.subjectId;
      const aiRes = await generateAssessmentAnalysis(
        {
          program: PROGRAM_LABELS[scoringAssessment.programCode],
          phase: scoringAssessment.phaseCode,
          subjectName: subName,
          topic: scoringAssessment.name,
          learningObjectives: scoringAssessment.learningObjectives || '',
          passingGrade: kktp,
          anonymizedScores: anonymized,
        },
        { uid: userProfile.uid, email: userProfile.email, role: userProfile.role }
      );

      const descByStudentId = new Map<string, string>();
      for (const sd of aiRes.studentDescriptions || []) {
        const sid = labelToStudentId.get(sd.label);
        if (sid) descByStudentId.set(sid, sd.competencyDescription);
      }

      setDraftScores((prev) =>
        prev.map((row) => {
          const gen = descByStudentId.get(row.studentId);
          if (!gen) return row;
          return {
            ...row,
            feedback: row.feedback.trim() ? row.feedback : gen,
            touched: true,
          };
        })
      );
      showToast('Draf umpan balik kompetensi diisi berdasarkan nilai nyata', 'success');
    } catch (err) {
      showToast('Gagal menyusun deskripsi umpan balik AI', 'error', err instanceof Error ? err.message : undefined);
    } finally {
      setScoringAiLoading(false);
    }
  };

  // Tab 2: Question Bank CRUD & AI
  const openCreateQuestion = () => {
    setEditingQuestion(null);
    setQbForm({
      programCode: 'PAKET_C',
      phaseCode: 'E',
      subjectId: subjects.find((s) => s.status === 'ACTIVE')?.id || '',
      category: 'FORMATIVE',
      questionType: 'MULTIPLE_CHOICE',
      difficulty: 'MEDIUM',
      topic: '',
      questionText: '',
      optionsText: 'A. \nB. \nC. \nD. ',
      answerKey: '',
      rubric: '',
      maxScore: 10,
    });
    setQbModalOpen(true);
  };

  const openEditQuestion = (q: QuestionBankItem) => {
    setEditingQuestion(q);
    setQbForm({
      programCode: q.programCode,
      phaseCode: q.phaseCode,
      subjectId: q.subjectId,
      category: q.category,
      questionType: q.questionType,
      difficulty: q.difficulty,
      topic: q.topic,
      questionText: q.questionText,
      optionsText: (q.options || []).join('\n'),
      answerKey: q.answerKey || '',
      rubric: q.rubric || '',
      maxScore: q.maxScore || 10,
    });
    setQbModalOpen(true);
  };

  const handleSaveQuestion = async () => {
    if (!userProfile || !canCreate) return;
    if (!qbForm.subjectId || !qbForm.topic.trim() || !qbForm.questionText.trim()) {
      showToast('Mata Pelajaran, Topik, dan Teks Pertanyaan wajib diisi', 'error');
      return;
    }
    const options =
      qbForm.questionType === 'MULTIPLE_CHOICE'
        ? qbForm.optionsText
            .split('\n')
            .map((line) => line.trim())
            .filter(Boolean)
            .slice(0, 10)
        : [];
    setSavingQuestion(true);
    try {
      const payload = {
        academicYearId: activeYear?.id || '',
        programCode: qbForm.programCode,
        phaseCode: qbForm.phaseCode,
        subjectId: qbForm.subjectId,
        category: qbForm.category,
        questionType: qbForm.questionType,
        difficulty: qbForm.difficulty,
        topic: qbForm.topic.trim().slice(0, 200),
        questionText: qbForm.questionText.trim().slice(0, 4000),
        options,
        answerKey: qbForm.answerKey.trim().slice(0, 3000),
        rubric: qbForm.rubric.trim().slice(0, 3000),
        maxScore: Number(qbForm.maxScore) || 10,
        aiGenerated: editingQuestion?.aiGenerated ?? false,
        teacherId: editingQuestion?.teacherId || userProfile.uid,
        teacherName: editingQuestion?.teacherName || userProfile.fullName,
        status: 'ACTIVE' as const,
      };
      if (editingQuestion) {
        await updateDocument('question_bank', editingQuestion.id, payload, userProfile.uid);
        await logAudit({
          userId: userProfile.uid,
          userEmail: userProfile.email,
          userRole: userProfile.role,
          action: 'UPDATE',
          recordType: 'question_bank',
          recordId: editingQuestion.id,
          summary: `Memperbarui butir bank soal: ${payload.topic}`,
        });
        showToast('Butir soal diperbarui', 'success');
      } else {
        const id = await createDocument('question_bank', payload, userProfile.uid);
        await logAudit({
          userId: userProfile.uid,
          userEmail: userProfile.email,
          userRole: userProfile.role,
          action: 'CREATE',
          recordType: 'question_bank',
          recordId: id,
          summary: `Menambah butir bank soal: ${payload.topic}`,
        });
        showToast('Butir soal disimpan ke Bank Soal', 'success');
      }
      setQbModalOpen(false);
    } catch (err) {
      showToast('Gagal menyimpan butir soal', 'error', err instanceof Error ? err.message : undefined);
    } finally {
      setSavingQuestion(false);
    }
  };

  const handleArchiveQuestion = async (q: QuestionBankItem) => {
    if (!userProfile) return;
    try {
      await updateDocument('question_bank', q.id, { status: 'ARCHIVED' }, userProfile.uid);
      showToast('Butir soal diarsipkan', 'success');
    } catch (err) {
      showToast('Gagal mengarsipkan butir soal', 'error', err instanceof Error ? err.message : undefined);
    }
  };

  const handleGenerateBankQuestionsAi = async () => {
    if (!userProfile) return;
    if (!qbAiForm.subjectId || (!qbAiForm.topic.trim() && !qbAiForm.learningObjectives.trim())) {
      showToast('Pilih Mata Pelajaran dan isi Topik/TP', 'error');
      return;
    }
    setQbAiLoading(true);
    try {
      const subName = subjectMap.get(qbAiForm.subjectId)?.name || qbAiForm.subjectId;
      const cur = curriculumRefs.find(
        (c) =>
          c.status === 'ACTIVE' &&
          c.programCode === qbAiForm.programCode &&
          c.phaseCode === qbAiForm.phaseCode &&
          (c.subjectId === qbAiForm.subjectId || c.subjectName.toLowerCase() === subName.toLowerCase())
      );
      const draft = await generateAssessmentDraft(
        {
          program: PROGRAM_LABELS[qbAiForm.programCode],
          phase: qbAiForm.phaseCode,
          subjectName: subName,
          category: CATEGORY_LABELS[qbAiForm.category],
          topic: qbAiForm.topic.trim() || subName,
          learningObjectives: qbAiForm.learningObjectives,
          cp: cur?.cp || '',
          tp: cur?.tp || '',
          questionCount: qbAiForm.questionCount,
          questionType: qbAiForm.questionType,
          difficulty: qbAiForm.difficulty,
        },
        { uid: userProfile.uid, email: userProfile.email, role: userProfile.role }
      );
      const items = draft.structuredQuestions || [];
      if (items.length === 0) {
        showToast('AI tidak menghasilkan butir soal terstruktur', 'warning');
        return;
      }
      for (const item of items) {
        await createDocument(
          'question_bank',
          {
            academicYearId: activeYear?.id || '',
            programCode: qbAiForm.programCode,
            phaseCode: qbAiForm.phaseCode,
            subjectId: qbAiForm.subjectId,
            category: qbAiForm.category,
            questionType: item.questionType || qbAiForm.questionType,
            difficulty: item.difficulty || qbAiForm.difficulty,
            topic: (item.topic || qbAiForm.topic || subName).slice(0, 200),
            questionText: item.questionText.slice(0, 4000),
            options: Array.isArray(item.options) ? item.options.slice(0, 10) : [],
            answerKey: (item.answerKey || '').slice(0, 3000),
            rubric: (item.rubric || '').slice(0, 3000),
            maxScore: Number(item.maxScore) || 10,
            aiGenerated: true,
            teacherId: userProfile.uid,
            teacherName: userProfile.fullName,
            status: 'ACTIVE',
          },
          userProfile.uid
        );
      }
      showToast(`${items.length} butir soal AI tersimpan ke Bank Soal`, 'success');
      setQbAiModalOpen(false);
    } catch (err) {
      showToast('Gagal membuat soal AI untuk Bank Soal', 'error', err instanceof Error ? err.message : undefined);
    } finally {
      setQbAiLoading(false);
    }
  };

  const handleExportQuestionBank = async (format: 'xlsx' | 'docx' | 'pdf') => {
    if (format === 'xlsx') {
      exportExcelWorkbook('Bank_Soal_SIMPEL_SKB_Mitra', [
        {
          name: 'Bank Soal',
          rows: filteredQuestions.map((q, i) => ({
            No: i + 1,
            Program: PROGRAM_LABELS[q.programCode],
            Fase: q.phaseCode,
            'Mata Pelajaran': subjectMap.get(q.subjectId)?.name || q.subjectId,
            Kategori: CATEGORY_SHORT_LABELS[q.category],
            Tipe: QUESTION_TYPE_LABELS[q.questionType],
            Kesulitan: DIFFICULTY_LABELS[q.difficulty],
            Topik: q.topic,
            Pertanyaan: q.questionText,
            Opsi: (q.options || []).join(' | '),
            'Kunci Jawaban': q.answerKey,
            Rubrik: q.rubric,
            'Skor Maks': q.maxScore,
          })),
        },
      ]);
      return;
    }
    const payload = {
      filename: 'Bank_Soal_SPNF_SKB_Minahasa_Tenggara',
      title: 'Kumpulan Bank Soal & Kunci Jawaban',
      subtitle: `Total ${filteredQuestions.length} butir soal aktif`,
      table: {
        headers: ['No', 'Mapel / Fase', 'Tipe', 'Topik & Pertanyaan', 'Kunci & Rubrik', 'Skor'],
        rows: filteredQuestions.map((q, i) => [
          i + 1,
          `${subjectMap.get(q.subjectId)?.name || q.subjectId} (${q.phaseCode})`,
          `${QUESTION_TYPE_LABELS[q.questionType]} (${DIFFICULTY_LABELS[q.difficulty]})`,
          `${q.topic}\n${q.questionText}${q.options && q.options.length ? `\n${q.options.join('\n')}` : ''}`,
          `Kunci: ${q.answerKey || '-'}\nRubrik: ${q.rubric || '-'}`,
          q.maxScore,
        ]),
      },
      signatureLeftLabel: 'Kepala SPNF SKB Minahasa Tenggara',
      signatureRightLabel: 'Koordinator Kurikulum / Pendidik',
      signatureRightName: userProfile?.fullName,
    };
    if (format === 'docx') await exportOfficialDocx(institution, payload);
    else await exportOfficialPdf(institution, payload);
  };

  // Tab 3: Gradebook & Group Recap Data
  const gradebookData = useMemo(() => {
    const groupObj = groupMap.get(gbGroupId);
    const groupStudents = students
      .filter((s) => s.status === 'ACTIVE' && s.groupId === gbGroupId)
      .sort((a, b) => a.fullName.localeCompare(b.fullName));

    const { fWeight, sWeight, eWeight, kktp, includeDiag } = getPolicyFor(
      gbYearId,
      groupObj?.programCode || 'PAKET_C'
    );

    const rows = groupStudents.map((st) => {
      const calc = computeSubjectSummaryForStudent(st.id, gbGroupId, gbSubjectId, gbYearId, gbSemId);
      return {
        student: st,
        ...calc,
      };
    });

    return { rows, fWeight, sWeight, eWeight, kktp, includeDiag };
  }, [gbGroupId, gbSubjectId, gbYearId, gbSemId, students, assessments, scores, gradingPolicies, groupMap]);

  // Multi-Subject Group Recap Matrix
  const groupRecapData = useMemo(() => {
    const grp = groupMap.get(gbGroupId);
    if (!grp) return { group: null, groupSubjects: [] as Subject[], rows: [] };
    const groupStudents = students
      .filter((s) => s.status === 'ACTIVE' && s.groupId === gbGroupId)
      .sort((a, b) => a.fullName.localeCompare(b.fullName));
    const assessedSubjectIds = new Set(
      assessments.filter((a) => a.status === 'ACTIVE' && a.groupId === gbGroupId).map((a) => a.subjectId)
    );
    const groupSubjects = subjects.filter(
      (s) =>
        s.status === 'ACTIVE' &&
        ((s.programCode === grp.programCode && s.phaseCode === grp.phaseCode) || assessedSubjectIds.has(s.id))
    );

    const rows = groupStudents.map((st) => {
      const bySubject = groupSubjects.map((sub) => ({
        subject: sub,
        ...computeSubjectSummaryForStudent(st.id, gbGroupId, sub.id, gbYearId, gbSemId),
      }));
      const validFinals = bySubject.map((x) => x.finalScore).filter((v): v is number => v !== null);
      const overallAvg =
        validFinals.length > 0
          ? Math.round((validFinals.reduce((acc, v) => acc + v, 0) / validFinals.length) * 10) / 10
          : null;
      const passedCount = bySubject.filter((x) => x.achieved === true).length;
      return {
        student: st,
        bySubject,
        overallAvg,
        passedCount,
        assessedCount: validFinals.length,
      };
    });

    return { group: grp, groupSubjects, rows };
  }, [gbGroupId, gbYearId, gbSemId, groupMap, students, subjects, assessments, scores, gradingPolicies]);

  const handleRunOutcomeAnalysisAi = async () => {
    if (!userProfile || !gbGroupId || !gbSubjectId) return;
    const scoredRows = gradebookData.rows.filter(
      (r) => r.finalScore !== null || r.diagAvg !== null
    );
    if (scoredRows.length === 0) {
      showToast(
        'Belum ada skor peserta didik yang diinput',
        'warning',
        'AI hanya dapat menganalisis hasil belajar dari skor nyata yang sudah tercatat.'
      );
      return;
    }

    const grp = groupMap.get(gbGroupId);
    const sub = subjectMap.get(gbSubjectId);
    setAnalysisLoading(true);
    try {
      const studentLabelMap: Array<{ label: string; studentName: string; nis: string; finalScore: number | null }> = [];
      const anonymized = scoredRows.map((r, idx) => {
        const label = `Peserta Didik #${idx + 1}`;
        studentLabelMap.push({
          label,
          studentName: r.student.fullName,
          nis: r.student.nis,
          finalScore: r.finalScore,
        });
        return {
          label,
          numericScore: r.finalScore ?? r.diagAvg,
          achieved: r.achieved,
          descriptiveNote: `Formatif: ${r.formAvg ?? '-'}, Sumatif: ${r.sumAvg ?? '-'}, PAS: ${r.eosAvg ?? '-'}`,
        };
      });

      const res = await generateAssessmentAnalysis(
        {
          program: grp ? PROGRAM_LABELS[grp.programCode] : 'Pendidikan Kesetaraan',
          phase: grp?.phaseCode || 'E',
          subjectName: sub?.name || gbSubjectId,
          topic: `Rekap Capaian Belajar Rombel ${grp?.name || ''}`,
          learningObjectives: `Ketuntasan minimal KKTP ${gradebookData.kktp}`,
          passingGrade: gradebookData.kktp,
          anonymizedScores: anonymized,
        },
        { uid: userProfile.uid, email: userProfile.email, role: userProfile.role }
      );
      setAnalysisResult({ result: res, studentLabelMap });
      setAnalysisModalOpen(true);
    } catch (err) {
      showToast('Gagal menganalisis hasil belajar', 'error', err instanceof Error ? err.message : undefined);
    } finally {
      setAnalysisLoading(false);
    }
  };

  const handleExportGradebook = async (format: 'xlsx' | 'docx' | 'pdf') => {
    const grp = groupMap.get(gbGroupId)?.name || 'Rombel';
    const sub = subjectMap.get(gbSubjectId)?.name || 'Mapel';
    const yearName = yearMap.get(gbYearId)?.name || '-';
    const semName = semMap.get(gbSemId)?.name || '-';

    if (format === 'xlsx') {
      exportExcelWorkbook(`Leger_Nilai_${grp}_${sub}`.replace(/\s+/g, '_'), [
        {
          name: 'Rekap Nilai Mapel',
          rows: gradebookData.rows.map((r, i) => ({
            No: i + 1,
            NIS: r.student.nis,
            'Nama Peserta Didik': r.student.fullName,
            'Diagnostik (Non-Rapor)': r.diagAvg ?? '-',
            [`Formatif (${gradebookData.fWeight}%)`]: r.formAvg ?? '-',
            [`Sumatif (${gradebookData.sWeight}%)`]: r.sumAvg ?? '-',
            [`Akhir Semester (${gradebookData.eWeight}%)`]: r.eosAvg ?? '-',
            'Nilai Akhir': r.finalScore ?? '-',
            Keterangan: r.achieved === null ? 'Belum Lengkap' : r.achieved ? 'Tuntas (KKTP)' : 'Perlu Pendampingan',
          })),
        },
      ]);
      return;
    }

    const payload = {
      filename: `Leger_Nilai_${grp}_${sub}`.replace(/\s+/g, '_'),
      title: 'Daftar Nilai & Ketuntasan Peserta Didik',
      subtitle: `Rombel: ${grp} · Mapel: ${sub} · TA ${yearName} (${semName}) · KKTP: ${gradebookData.kktp}`,
      metadataPairs: [
        [
          'Formula Nilai',
          `Formatif ${gradebookData.fWeight}% · Sumatif ${gradebookData.sWeight}% · Akhir Semester ${gradebookData.eWeight}%`,
        ],
        [
          'Kebijakan Diagnostik',
          gradebookData.includeDiag ? 'Diikutsertakan sesuai kebijakan' : 'Dikecualikan dari nilai rapor',
        ],
      ] as Array<[string, string]>,
      table: {
        headers: ['No', 'NIS', 'Nama Peserta Didik', 'Diagnostik', 'Formatif', 'Sumatif', 'PAS', 'Akhir', 'Status'],
        rows: gradebookData.rows.map((r, i) => [
          i + 1,
          r.student.nis,
          r.student.fullName,
          r.diagAvg ?? '-',
          r.formAvg ?? '-',
          r.sumAvg ?? '-',
          r.eosAvg ?? '-',
          r.finalScore ?? '-',
          r.achieved === null ? 'Belum Ada' : r.achieved ? 'Tuntas' : 'Pendampingan',
        ]),
      },
      signatureLeftLabel: 'Kepala SPNF SKB Minahasa Tenggara',
      signatureRightLabel: 'Pendidik / Pamong Belajar',
      signatureRightName: userProfile?.fullName,
    };
    if (format === 'docx') await exportOfficialDocx(institution, payload);
    else await exportOfficialPdf(institution, payload);
  };

  const handleExportGroupRecap = async (format: 'xlsx' | 'docx' | 'pdf') => {
    if (!groupRecapData.group) return;
    const grp = groupRecapData.group;
    const yearName = yearMap.get(gbYearId)?.name || '-';
    const semName = semMap.get(gbSemId)?.name || '-';

    if (format === 'xlsx') {
      exportExcelWorkbook(`Rekap_Nilai_Rombel_${grp.name}`.replace(/\s+/g, '_'), [
        {
          name: 'Rekap Rombel',
          rows: groupRecapData.rows.map((r, i) => {
            const base: Record<string, unknown> = {
              No: i + 1,
              NIS: r.student.nis,
              'Nama Peserta Didik': r.student.fullName,
            };
            for (const subRow of r.bySubject) {
              base[subRow.subject.name] = subRow.finalScore ?? '-';
            }
            base['Rata-Rata Nilai Akhir'] = r.overallAvg ?? '-';
            base['Mapel Tuntas'] = `${r.passedCount}/${r.assessedCount}`;
            return base;
          }),
        },
      ]);
      return;
    }

    const headers = [
      'No',
      'NIS',
      'Nama Siswa',
      ...groupRecapData.groupSubjects.map((s) => s.code || s.name.slice(0, 12)),
      'Rata-rata',
      'Tuntas',
    ];
    const rows = groupRecapData.rows.map((r, i) => [
      i + 1,
      r.student.nis,
      r.student.fullName,
      ...r.bySubject.map((subRow) => subRow.finalScore ?? '-'),
      r.overallAvg ?? '-',
      `${r.passedCount}/${r.assessedCount}`,
    ]);
    const payload = {
      filename: `Rekap_Nilai_Rombel_${grp.name}`.replace(/\s+/g, '_'),
      title: 'Rekapitulasi Nilai Akhir Rombongan Belajar',
      subtitle: `${grp.name} · ${PROGRAM_LABELS[grp.programCode]} Fase ${grp.phaseCode} · TA ${yearName} (${semName})`,
      orientation: 'landscape' as const,
      table: { headers, rows },
      signatureLeftLabel: 'Kepala SPNF SKB Minahasa Tenggara',
      signatureRightLabel: 'Wali Rombel / Pamong Belajar',
      signatureRightName: grp.tutorName || userProfile?.fullName,
    };
    if (format === 'docx') await exportOfficialDocx(institution, payload);
    else await exportOfficialPdf(institution, payload);
  };

  const handleExportStudentScoreCard = async (student: Student, format: 'docx' | 'pdf') => {
    const grp = groupMap.get(student.groupId);
    const yearName = yearMap.get(gbYearId)?.name || '-';
    const semName = semMap.get(gbSemId)?.name || '-';
    const { kktp } = getPolicyFor(gbYearId, student.programCode);
    const recap = groupRecapData.rows.find((r) => r.student.id === student.id);
    const subRows = recap?.bySubject || [];

    const payload = {
      filename: `Kartu_Nilai_${student.fullName.replace(/\s+/g, '_')}`,
      title: 'Kartu Hasil Belajar Peserta Didik',
      subtitle: `${PROGRAM_LABELS[student.programCode]} Fase ${student.phaseCode} · TA ${yearName} (${semName})`,
      metadataPairs: [
        ['Nama Peserta Didik', student.fullName],
        ['NIS / NISN', `${student.nis} / ${student.nisn || '-'}`],
        ['Rombongan Belajar', grp?.name || '-'],
        ['KKTP Program', String(kktp)],
      ] as Array<[string, string]>,
      table: {
        headers: ['No', 'Mata Pelajaran', 'Diagnostik (Pemetaan)', 'Formatif', 'Sumatif', 'Akhir Semester', 'Nilai Akhir', 'Status'],
        rows: subRows.map((sr, i) => [
          i + 1,
          sr.subject.name,
          sr.diagAvg ?? '-',
          sr.formAvg ?? '-',
          sr.sumAvg ?? '-',
          sr.eosAvg ?? '-',
          sr.finalScore ?? '-',
          sr.achieved === null ? 'Belum Dinilai' : sr.achieved ? 'Tuntas KKTP' : 'Perlu Remedial',
        ]),
      },
      signatureLeftLabel: 'Kepala SPNF SKB Minahasa Tenggara',
      signatureRightLabel: 'Pamong Belajar / Wali Rombel',
      signatureRightName: grp?.tutorName || userProfile?.fullName,
    };
    if (format === 'docx') await exportOfficialDocx(institution, payload);
    else await exportOfficialPdf(institution, payload);
  };

  // Tab 4: Save Policy
  const handleSavePolicy = async () => {
    if (!canManagePolicy || !userProfile || !policyYearId) return;
    const sumWeights =
      Number(policyForm.formativeWeight) +
      Number(policyForm.summativeWeight) +
      Number(policyForm.endOfSemesterWeight);
    if (sumWeights !== 100) {
      showToast('Total bobot Formatif + Sumatif + Akhir Semester harus tepat 100%', 'error');
      return;
    }
    setSavingPolicy(true);
    try {
      const docId = `${policyYearId}_${policyProgram}`.replace(/[^a-zA-Z0-9_\-]/g, '_');
      const existing = gradingPolicies.find((p) => p.id === docId);
      const payload = {
        academicYearId: policyYearId,
        programCode: policyProgram,
        includeDiagnosticInFinal: Boolean(policyForm.includeDiagnosticInFinal),
        formativeWeight: Number(policyForm.formativeWeight),
        summativeWeight: Number(policyForm.summativeWeight),
        endOfSemesterWeight: Number(policyForm.endOfSemesterWeight),
        passingGrade: Number(policyForm.passingGrade),
        notes: policyForm.notes.trim(),
        status: 'ACTIVE' as const,
      };
      if (existing) {
        await updateDocument('grading_policies', docId, payload, userProfile.uid);
      } else {
        await createDocument('grading_policies', payload, userProfile.uid, docId);
      }
      await logAudit({
        userId: userProfile.uid,
        userEmail: userProfile.email,
        userRole: userProfile.role,
        action: 'UPDATE',
        recordType: 'grading_policies',
        recordId: docId,
        summary: `Formula ${PROGRAM_LABELS[policyProgram]}: F ${payload.formativeWeight}% / S ${payload.summativeWeight}% / PAS ${payload.endOfSemesterWeight}% (KKTP ${payload.passingGrade})`,
      });
      showToast('Kebijakan & formula penilaian tersimpan', 'success');
    } catch (err) {
      showToast('Gagal menyimpan kebijakan penilaian', 'error', err instanceof Error ? err.message : undefined);
    } finally {
      setSavingPolicy(false);
    }
  };

  // Tab 5: Chronological Assessment History across instruments and scores
  const timelineHistory = useMemo(() => {
    const entries: Array<{
      id: string;
      editedAt: string;
      editedByName: string;
      assessmentName: string;
      subjectName: string;
      groupName: string;
      actionType: string;
      summary: string;
    }> = [];

    for (const a of assessments) {
      const subName = subjectMap.get(a.subjectId)?.name || a.subjectId;
      const grpName = groupMap.get(a.groupId)?.name || a.groupId;
      for (let i = 0; i < (a.history || []).length; i++) {
        const h = a.history![i];
        entries.push({
          id: `${a.id}_${i}`,
          editedAt: h.editedAt,
          editedByName: h.editedByName,
          assessmentName: a.name,
          subjectName: subName,
          groupName: grpName,
          actionType: h.actionType,
          summary: h.summary,
        });
      }
    }

    return entries.sort((x, y) => y.editedAt.localeCompare(x.editedAt)).slice(0, 120);
  }, [assessments, subjectMap, groupMap]);

  // Stats
  const activeAssessments = assessments.filter((a) => a.status === 'ACTIVE');
  const diagnosticCount = activeAssessments.filter((a) => a.category === 'DIAGNOSTIC').length;
  const formativeCount = activeAssessments.filter((a) => a.category === 'FORMATIVE').length;
  const summativeCount = activeAssessments.filter((a) => a.category === 'SUMMATIVE').length;
  const eosCount = activeAssessments.filter((a) => a.category === 'END_OF_SEMESTER').length;
  const activeQuestionCount = questionBank.filter((q) => q.status === 'ACTIVE').length;

  const weightTotal =
    Number(policyForm.formativeWeight || 0) +
    Number(policyForm.summativeWeight || 0) +
    Number(policyForm.endOfSemesterWeight || 0);

  return (
    <div>
      <PageHeader
        title="Asesmen, Bank Soal & Penilaian Peserta Didik"
        description="Asesmen diagnostik pra-semester, formatif, sumatif, akhir semester (PAS), bank soal, rubrik, analisis hasil belajar AI, dan leger nilai."
        actions={
          canCreate && (
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => {
                  setTab('question-bank');
                  openCreateQuestion();
                }}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                <BookOpen className="h-4 w-4 text-teal-700" />
                Tambah Butir Soal
              </button>
              <button
                type="button"
                onClick={openCreate}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#17365D] px-4 py-2 text-xs font-semibold text-white hover:bg-[#1e4677]"
              >
                <Plus className="h-4 w-4" />
                Buat Asesmen Baru
              </button>
            </div>
          )
        }
      />

      {/* Summary Strip */}
      <div className="mb-6 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-5">
        <StatCard
          label="Diagnostik (Pemetaan)"
          value={diagnosticCount}
          subtext="Non-nilai rapor"
          icon={<Award className="h-4 w-4" />}
        />
        <StatCard label="Formatif (Proses)" value={formativeCount} subtext="Umpan balik belajar" />
        <StatCard label="Sumatif (Lingkup)" value={summativeCount} subtext="Capaian tujuan" />
        <StatCard label="Akhir Semester (PAS)" value={eosCount} subtext="Evaluasi semester" />
        <StatCard label="Bank Soal Aktif" value={activeQuestionCount} subtext="Soal & kunci jawaban" />
      </div>

      {/* Tabs */}
      <div className="mb-5 flex flex-wrap gap-1 rounded-xl border border-slate-200 bg-slate-100 p-1 w-fit">
        <button
          type="button"
          onClick={() => setTab('instruments')}
          className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold ${
            tab === 'instruments' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
          }`}
        >
          <ClipboardList className="h-3.5 w-3.5" />
          Instrumen Asesmen ({activeAssessments.length})
        </button>
        <button
          type="button"
          onClick={() => setTab('question-bank')}
          className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold ${
            tab === 'question-bank' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
          }`}
        >
          <Layers className="h-3.5 w-3.5" />
          Bank Soal & Kunci ({activeQuestionCount})
        </button>
        <button
          type="button"
          onClick={() => setTab('gradebook')}
          className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold ${
            tab === 'gradebook' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
          }`}
        >
          <BarChart3 className="h-3.5 w-3.5" />
          Buku Nilai & Analisis
        </button>
        <button
          type="button"
          onClick={() => setTab('policy')}
          className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold ${
            tab === 'policy' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
          }`}
        >
          <Settings className="h-3.5 w-3.5" />
          Formula Nilai
        </button>
        <button
          type="button"
          onClick={() => setTab('history')}
          className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold ${
            tab === 'history' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
          }`}
        >
          <History className="h-3.5 w-3.5" />
          Riwayat Penilaian
        </button>
      </div>

      {/* TAB 1: INSTRUMENTS */}
      {tab === 'instruments' && (
        <div>
          <div className="mb-4 grid grid-cols-1 gap-3 rounded-xl border border-slate-200 bg-white p-4 sm:grid-cols-5">
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-2.5 h-3.5 w-3.5 text-slate-400" />
              <input
                type="text"
                value={searchAssessment}
                onChange={(e) => setSearchAssessment(e.target.value)}
                placeholder="Cari asesmen..."
                className="w-full rounded-lg border border-slate-300 py-2 pl-8 pr-3 text-xs"
              />
            </div>
            <select
              value={progFilter}
              onChange={(e) => setProgFilter(e.target.value)}
              className="rounded-lg border border-slate-300 px-3 py-2 text-xs"
            >
              <option value="ALL">Semua Program</option>
              <option value="PAKET_A">Paket A</option>
              <option value="PAKET_B">Paket B</option>
              <option value="PAKET_C">Paket C</option>
            </select>
            <select
              value={groupFilter}
              onChange={(e) => setGroupFilter(e.target.value)}
              className="rounded-lg border border-slate-300 px-3 py-2 text-xs"
            >
              <option value="ALL">Semua Rombel</option>
              {groups.filter((g) => g.status === 'ACTIVE').map((g) => (
                <option key={g.id} value={g.id}>{g.name}</option>
              ))}
            </select>
            <select
              value={subjectFilter}
              onChange={(e) => setSubjectFilter(e.target.value)}
              className="rounded-lg border border-slate-300 px-3 py-2 text-xs"
            >
              <option value="ALL">Semua Mata Pelajaran</option>
              {subjects.filter((s) => s.status === 'ACTIVE').map((s) => (
                <option key={s.id} value={s.id}>{s.name}</option>
              ))}
            </select>
            <select
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              className="rounded-lg border border-slate-300 px-3 py-2 text-xs"
            >
              <option value="ALL">Semua Kategori (4 Jenis)</option>
              <option value="DIAGNOSTIC">Diagnostik Pra-Semester</option>
              <option value="FORMATIVE">Formatif</option>
              <option value="SUMMATIVE">Sumatif</option>
              <option value="END_OF_SEMESTER">Akhir Semester (PAS)</option>
            </select>
          </div>

          {filteredAssessments.length === 0 ? (
            <EmptyState
              title="Belum ada instrumen asesmen"
              description="Tambahkan instrumen penilaian diagnostik pra-semester, formatif, sumatif, atau akhir semester untuk mencatat pencapaian warga belajar."
              icon={<ClipboardList className="h-6 w-6" />}
              action={
                canCreate && (
                  <button
                    type="button"
                    onClick={openCreate}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-[#17365D] px-4 py-2 text-xs font-semibold text-white"
                  >
                    <Plus className="h-4 w-4" />
                    Buat Asesmen Pertama
                  </button>
                )
              }
            />
          ) : (
            <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-slate-200 bg-slate-50 text-slate-600">
                    <tr>
                      <th className="px-5 py-3 font-semibold">Nama Asesmen</th>
                      <th className="px-4 py-3 font-semibold">Mapel & Rombel</th>
                      <th className="px-4 py-3 font-semibold">Kategori & Tipe</th>
                      <th className="px-4 py-3 font-semibold">Tanggal</th>
                      <th className="px-4 py-3 font-semibold">Nilai Masuk</th>
                      <th className="px-5 py-3 text-right font-semibold">Aksi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredAssessments.map((a) => {
                      const canEditThis =
                        role === 'SUPER_ADMIN' ||
                        role === 'ACADEMIC_ADMIN' ||
                        a.teacherId === userProfile?.uid;
                      const recorded = scoreCountByAssessment.get(a.id) || 0;
                      return (
                        <tr key={a.id} className="hover:bg-slate-50">
                          <td className="px-5 py-3">
                            <p className="font-semibold text-slate-900">{a.name}</p>
                            <p className="text-[11px] text-slate-500">
                              {a.programCode.replace('_', ' ')} · Fase {a.phaseCode} · {a.teacherName}
                            </p>
                          </td>
                          <td className="px-4 py-3">
                            <p className="text-slate-800">{subjectMap.get(a.subjectId)?.name || a.subjectId}</p>
                            <p className="text-[11px] text-slate-500">{groupMap.get(a.groupId)?.name || a.groupId}</p>
                          </td>
                          <td className="px-4 py-3">
                            <p className="font-medium text-slate-800">{CATEGORY_LABELS[a.category]}</p>
                            <p className="text-[11px] text-slate-500">
                              {SCORING_TYPE_LABELS[a.scoringType]} ·{' '}
                              {a.category === 'DIAGNOSTIC' || !a.countsTowardFinal
                                ? 'Non-Nilai Rapor'
                                : 'Masuk Nilai Akhir'}
                            </p>
                          </td>
                          <td className="px-4 py-3 font-mono text-slate-600 tabular-nums">{a.date}</td>
                          <td className="px-4 py-3 font-mono font-semibold text-slate-700 tabular-nums">
                            {recorded} siswa
                          </td>
                          <td className="px-5 py-3 text-right">
                            <div className="inline-flex flex-wrap items-center justify-end gap-1.5">
                              <button
                                type="button"
                                onClick={() => openScoringModal(a)}
                                className="inline-flex items-center gap-1 rounded-lg bg-[#0D9488] px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-[#0f766e]"
                              >
                                <CheckCircle2 className="h-3.5 w-3.5" />
                                {canCreate ? 'Input Nilai' : 'Lihat Nilai'}
                              </button>
                              <button
                                type="button"
                                onClick={() => void handleExportInstrumentDoc(a, 'docx')}
                                title="Unduh Instrumen & Kunci (DOCX)"
                                className="rounded-lg border border-slate-200 px-2 py-1 text-[11px] font-medium text-blue-700 hover:bg-blue-50"
                              >
                                DOCX
                              </button>
                              <button
                                type="button"
                                onClick={() => void handleExportInstrumentDoc(a, 'pdf')}
                                title="Unduh Instrumen & Kunci (PDF)"
                                className="rounded-lg border border-slate-200 px-2 py-1 text-[11px] font-medium text-red-700 hover:bg-red-50"
                              >
                                PDF
                              </button>
                              <button
                                type="button"
                                onClick={() => setHistoryModalAssessment(a)}
                                title="Riwayat Instrumen & Nilai"
                                className="rounded-lg border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-100"
                              >
                                <History className="h-3.5 w-3.5" />
                              </button>
                              {canEditThis && (
                                <>
                                  <button
                                    type="button"
                                    onClick={() => openEdit(a)}
                                    title="Ubah Instrumen"
                                    className="rounded-lg border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-100"
                                  >
                                    <Edit3 className="h-3.5 w-3.5" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => void handleArchiveAssessment(a)}
                                    title="Arsipkan Instrumen"
                                    className="rounded-lg border border-slate-200 p-1.5 text-slate-500 hover:bg-amber-50 hover:text-amber-700"
                                  >
                                    <Archive className="h-3.5 w-3.5" />
                                  </button>
                                </>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}

      {/* TAB 2: QUESTION BANK */}
      {tab === 'question-bank' && (
        <div>
          <div className="mb-4 flex flex-wrap items-end justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4">
            <div className="grid flex-1 grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-5">
              <div className="relative">
                <Search className="pointer-events-none absolute left-3 top-2.5 h-3.5 w-3.5 text-slate-400" />
                <input
                  type="text"
                  value={qbSearch}
                  onChange={(e) => setQbSearch(e.target.value)}
                  placeholder="Cari topik / soal..."
                  className="w-full rounded-lg border border-slate-300 py-2 pl-8 pr-3 text-xs"
                />
              </div>
              <select
                value={qbProgFilter}
                onChange={(e) => setQbProgFilter(e.target.value)}
                className="rounded-lg border border-slate-300 px-3 py-2 text-xs"
              >
                <option value="ALL">Semua Program</option>
                <option value="PAKET_A">Paket A</option>
                <option value="PAKET_B">Paket B</option>
                <option value="PAKET_C">Paket C</option>
              </select>
              <select
                value={qbSubFilter}
                onChange={(e) => setQbSubFilter(e.target.value)}
                className="rounded-lg border border-slate-300 px-3 py-2 text-xs"
              >
                <option value="ALL">Semua Mapel</option>
                {subjects.filter((s) => s.status === 'ACTIVE').map((s) => (
                  <option key={s.id} value={s.id}>{s.name}</option>
                ))}
              </select>
              <select
                value={qbCatFilter}
                onChange={(e) => setQbCatFilter(e.target.value)}
                className="rounded-lg border border-slate-300 px-3 py-2 text-xs"
              >
                <option value="ALL">Semua Kategori</option>
                {Object.entries(CATEGORY_SHORT_LABELS).map(([k, lbl]) => (
                  <option key={k} value={k}>{lbl}</option>
                ))}
              </select>
              <select
                value={qbTypeFilter}
                onChange={(e) => setQbTypeFilter(e.target.value)}
                className="rounded-lg border border-slate-300 px-3 py-2 text-xs"
              >
                <option value="ALL">Semua Tipe Soal</option>
                {Object.entries(QUESTION_TYPE_LABELS).map(([k, lbl]) => (
                  <option key={k} value={k}>{lbl}</option>
                ))}
              </select>
            </div>
            <div className="flex flex-wrap gap-2">
              {canCreate && (
                <button
                  type="button"
                  onClick={() => {
                    setQbAiForm({
                      programCode: 'PAKET_C',
                      phaseCode: 'E',
                      subjectId: subjects.find((s) => s.status === 'ACTIVE')?.id || '',
                      category: 'FORMATIVE',
                      questionType: 'MULTIPLE_CHOICE',
                      difficulty: 'MEDIUM',
                      topic: '',
                      learningObjectives: '',
                      questionCount: 5,
                    });
                    setQbAiModalOpen(true);
                  }}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#0D9488] px-3 py-2 text-xs font-semibold text-white hover:bg-[#0f766e]"
                >
                  <Sparkles className="h-3.5 w-3.5" />
                  Buat Soal & Kunci AI
                </button>
              )}
              <button
                type="button"
                onClick={() => void handleExportQuestionBank('xlsx')}
                disabled={filteredQuestions.length === 0}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-3 py-2 text-xs font-medium text-emerald-700 hover:bg-emerald-50 disabled:opacity-50"
              >
                <FileSpreadsheet className="h-3.5 w-3.5" />
                Excel
              </button>
              <button
                type="button"
                onClick={() => void handleExportQuestionBank('docx')}
                disabled={filteredQuestions.length === 0}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-3 py-2 text-xs font-medium text-blue-700 hover:bg-blue-50 disabled:opacity-50"
              >
                <FileText className="h-3.5 w-3.5" />
                DOCX
              </button>
              <button
                type="button"
                onClick={() => void handleExportQuestionBank('pdf')}
                disabled={filteredQuestions.length === 0}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-3 py-2 text-xs font-medium text-red-700 hover:bg-red-50 disabled:opacity-50"
              >
                <Download className="h-3.5 w-3.5" />
                PDF
              </button>
            </div>
          </div>

          {filteredQuestions.length === 0 ? (
            <EmptyState
              title="Bank Soal masih kosong"
              description="Tambahkan butir soal secara manual atau buat otomatis bersama kunci jawaban dan rubrik melalui Gemini AI."
              icon={<Layers className="h-6 w-6" />}
              action={
                canCreate && (
                  <button
                    type="button"
                    onClick={openCreateQuestion}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-[#17365D] px-4 py-2 text-xs font-semibold text-white"
                  >
                    <Plus className="h-4 w-4" />
                    Tambah Butir Soal Pertama
                  </button>
                )
              }
            />
          ) : (
            <div className="space-y-3">
              {filteredQuestions.map((q, idx) => {
                const canEditQ =
                  role === 'SUPER_ADMIN' ||
                  role === 'ACADEMIC_ADMIN' ||
                  q.teacherId === userProfile?.uid;
                return (
                  <div key={q.id} className="rounded-xl border border-slate-200 bg-white p-4">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2 text-[11px] font-semibold">
                          <span className="rounded bg-slate-100 px-2 py-0.5 text-slate-700">#{idx + 1}</span>
                          <span className="rounded bg-blue-50 px-2 py-0.5 text-blue-800">
                            {subjectMap.get(q.subjectId)?.name || q.subjectId} · Fase {q.phaseCode}
                          </span>
                          <span className="rounded bg-teal-50 px-2 py-0.5 text-teal-800">
                            {CATEGORY_SHORT_LABELS[q.category]}
                          </span>
                          <span className="rounded bg-slate-100 px-2 py-0.5 text-slate-700">
                            {QUESTION_TYPE_LABELS[q.questionType]} · {DIFFICULTY_LABELS[q.difficulty]} · Skor {q.maxScore}
                          </span>
                          {q.aiGenerated && (
                            <span className="rounded bg-amber-50 px-2 py-0.5 text-amber-800">Draf AI</span>
                          )}
                        </div>
                        <p className="text-xs font-semibold text-slate-900">Topik: {q.topic}</p>
                        <p className="whitespace-pre-wrap text-xs text-slate-800">{q.questionText}</p>
                        {q.options && q.options.length > 0 && (
                          <div className="mt-1 space-y-0.5 pl-3 text-[11px] text-slate-600">
                            {q.options.map((opt, oi) => (
                              <p key={oi}>{opt}</p>
                            ))}
                          </div>
                        )}
                      </div>
                      {canEditQ && (
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => openEditQuestion(q)}
                            className="rounded-lg border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-100"
                            title="Ubah Butir Soal"
                          >
                            <Edit3 className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleArchiveQuestion(q)}
                            className="rounded-lg border border-slate-200 p-1.5 text-slate-500 hover:bg-amber-50 hover:text-amber-700"
                            title="Arsipkan Butir Soal"
                          >
                            <Archive className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      )}
                    </div>
                    <div className="mt-3 grid grid-cols-1 gap-2 border-t border-slate-100 pt-2.5 text-[11px] sm:grid-cols-2">
                      <div className="rounded-lg bg-slate-50 p-2.5">
                        <span className="inline-flex items-center gap-1 font-semibold text-slate-700">
                          <KeyRound className="h-3 w-3 text-teal-700" />
                          Kunci Jawaban:
                        </span>
                        <p className="mt-0.5 whitespace-pre-wrap text-slate-600">{q.answerKey || '-'}</p>
                      </div>
                      <div className="rounded-lg bg-slate-50 p-2.5">
                        <span className="font-semibold text-slate-700">Rubrik Penskoran:</span>
                        <p className="mt-0.5 whitespace-pre-wrap text-slate-600">{q.rubric || '-'}</p>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* TAB 3: GRADEBOOK, GROUP RECAP & AI ANALYSIS */}
      {tab === 'gradebook' && (
        <div>
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <div className="inline-flex rounded-lg border border-slate-200 bg-white p-1">
              <button
                type="button"
                onClick={() => setGbMode('subject')}
                className={`rounded-md px-3 py-1.5 text-xs font-semibold ${
                  gbMode === 'subject' ? 'bg-[#17365D] text-white' : 'text-slate-600'
                }`}
              >
                Leger Per Mata Pelajaran
              </button>
              <button
                type="button"
                onClick={() => setGbMode('group-recap')}
                className={`rounded-md px-3 py-1.5 text-xs font-semibold ${
                  gbMode === 'group-recap' ? 'bg-[#17365D] text-white' : 'text-slate-600'
                }`}
              >
                Rekap Nilai Rombel (Semua Mapel)
              </button>
            </div>
          </div>

          <div className="mb-4 flex flex-wrap items-end justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4">
            <div className="grid flex-1 grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <div>
                <label className="block text-[11px] font-medium text-slate-600">Tahun Pelajaran</label>
                <select
                  value={gbYearId}
                  onChange={(e) => setGbYearId(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                >
                  {academicYears.map((y) => (
                    <option key={y.id} value={y.id}>{y.name}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-medium text-slate-600">Semester</label>
                <select
                  value={gbSemId}
                  onChange={(e) => setGbSemId(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                >
                  <option value="">Semua Semester</option>
                  {semesters
                    .filter((s) => !gbYearId || s.academicYearId === gbYearId)
                    .map((s) => (
                      <option key={s.id} value={s.id}>{s.name}</option>
                    ))}
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-medium text-slate-600">Rombongan Belajar</label>
                <select
                  value={gbGroupId}
                  onChange={(e) => setGbGroupId(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                >
                  <option value="">-- Pilih Rombel --</option>
                  {groups.filter((g) => g.status === 'ACTIVE').map((g) => (
                    <option key={g.id} value={g.id}>{g.name}</option>
                  ))}
                </select>
              </div>
              {gbMode === 'subject' && (
                <div>
                  <label className="block text-[11px] font-medium text-slate-600">Mata Pelajaran</label>
                  <select
                    value={gbSubjectId}
                    onChange={(e) => setGbSubjectId(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                  >
                    <option value="">-- Pilih Mata Pelajaran --</option>
                    {subjects.filter((s) => s.status === 'ACTIVE').map((s) => (
                      <option key={s.id} value={s.id}>{s.name}</option>
                    ))}
                  </select>
                </div>
              )}
            </div>

            {gbMode === 'subject' ? (
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={!gbGroupId || !gbSubjectId || analysisLoading}
                  onClick={() => void handleRunOutcomeAnalysisAi()}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#0D9488] px-3 py-2 text-xs font-semibold text-white hover:bg-[#0f766e] disabled:opacity-50"
                >
                  <Sparkles className="h-3.5 w-3.5" />
                  {analysisLoading ? 'Menganalisis...' : 'Analisis & Rekomendasi AI'}
                </button>
                <button
                  type="button"
                  onClick={() => void handleExportGradebook('xlsx')}
                  disabled={!gbGroupId || !gbSubjectId}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-emerald-700 hover:bg-emerald-50 disabled:opacity-50"
                >
                  <FileSpreadsheet className="h-3.5 w-3.5" />
                  Excel
                </button>
                <button
                  type="button"
                  onClick={() => void handleExportGradebook('docx')}
                  disabled={!gbGroupId || !gbSubjectId}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-blue-700 hover:bg-blue-50 disabled:opacity-50"
                >
                  <FileText className="h-3.5 w-3.5" />
                  DOCX
                </button>
                <button
                  type="button"
                  onClick={() => void handleExportGradebook('pdf')}
                  disabled={!gbGroupId || !gbSubjectId}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-red-700 hover:bg-red-50 disabled:opacity-50"
                >
                  <Download className="h-3.5 w-3.5" />
                  PDF
                </button>
              </div>
            ) : (
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => void handleExportGroupRecap('xlsx')}
                  disabled={!gbGroupId}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-emerald-700 hover:bg-emerald-50 disabled:opacity-50"
                >
                  <FileSpreadsheet className="h-3.5 w-3.5" />
                  Rekap Excel
                </button>
                <button
                  type="button"
                  onClick={() => void handleExportGroupRecap('docx')}
                  disabled={!gbGroupId}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-blue-700 hover:bg-blue-50 disabled:opacity-50"
                >
                  <FileText className="h-3.5 w-3.5" />
                  Rekap DOCX
                </button>
                <button
                  type="button"
                  onClick={() => void handleExportGroupRecap('pdf')}
                  disabled={!gbGroupId}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-red-700 hover:bg-red-50 disabled:opacity-50"
                >
                  <Download className="h-3.5 w-3.5" />
                  Rekap PDF
                </button>
              </div>
            )}
          </div>

          {gbMode === 'subject' ? (
            <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
              <div className="border-b border-slate-200 bg-slate-50 px-5 py-3 text-xs text-slate-600">
                Formula aktif: <strong>Formatif {gradebookData.fWeight}%</strong> ·{' '}
                <strong>Sumatif {gradebookData.sWeight}%</strong> ·{' '}
                <strong>Akhir Semester {gradebookData.eWeight}%</strong> · KKTP{' '}
                <strong>{gradebookData.kktp}</strong> · Diagnostik{' '}
                <strong>{gradebookData.includeDiag ? 'Diikutsertakan' : 'Dikecualikan dari nilai rapor'}</strong>.
              </div>
              {!gbGroupId || !gbSubjectId ? (
                <div className="p-8 text-center text-xs text-slate-500">
                  Pilih rombongan belajar dan mata pelajaran untuk menampilkan buku nilai.
                </div>
              ) : gradebookData.rows.length === 0 ? (
                <div className="p-8 text-center text-xs text-slate-500">
                  Belum ada peserta didik aktif pada rombongan belajar ini.
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-slate-200 bg-slate-50 text-slate-600">
                      <tr>
                        <th className="px-5 py-3 font-semibold">NIS</th>
                        <th className="px-4 py-3 font-semibold">Nama Peserta Didik</th>
                        <th className="px-3 py-3 text-right font-semibold">Diagnostik (Pemetaan)</th>
                        <th className="px-3 py-3 text-right font-semibold">Formatif</th>
                        <th className="px-3 py-3 text-right font-semibold">Sumatif</th>
                        <th className="px-3 py-3 text-right font-semibold">Akhir Sem (PAS)</th>
                        <th className="px-3 py-3 text-right font-semibold">Nilai Akhir</th>
                        <th className="px-5 py-3 font-semibold">Ketercapaian</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {gradebookData.rows.map((r) => (
                        <tr key={r.student.id} className="hover:bg-slate-50">
                          <td className="px-5 py-3 font-mono text-slate-600 tabular-nums">{r.student.nis}</td>
                          <td className="px-4 py-3 font-medium text-slate-900">{r.student.fullName}</td>
                          <td className="px-3 py-3 text-right font-mono text-slate-500 tabular-nums">
                            {r.diagAvg ?? '-'}
                          </td>
                          <td className="px-3 py-3 text-right font-mono tabular-nums">{r.formAvg ?? '-'}</td>
                          <td className="px-3 py-3 text-right font-mono tabular-nums">{r.sumAvg ?? '-'}</td>
                          <td className="px-3 py-3 text-right font-mono tabular-nums">{r.eosAvg ?? '-'}</td>
                          <td className="px-3 py-3 text-right font-mono font-semibold text-slate-900 tabular-nums">
                            {r.finalScore ?? '-'}
                          </td>
                          <td className="px-5 py-3">
                            {r.achieved === null ? (
                              <StatusText status="DRAFT" label="Belum dinilai" />
                            ) : r.achieved ? (
                              <StatusText status="APPROVED" label="Tuntas" />
                            ) : (
                              <StatusText status="REVISION" label="Perlu Remedial" />
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          ) : (
            <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
              {!gbGroupId ? (
                <div className="p-8 text-center text-xs text-slate-500">
                  Pilih rombongan belajar untuk menampilkan rekap nilai seluruh mata pelajaran.
                </div>
              ) : groupRecapData.rows.length === 0 ? (
                <div className="p-8 text-center text-xs text-slate-500">
                  Belum ada peserta didik aktif pada rombongan belajar ini.
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-slate-200 bg-slate-50 text-slate-600">
                      <tr>
                        <th className="px-4 py-3 font-semibold">NIS</th>
                        <th className="px-4 py-3 font-semibold">Nama Peserta Didik</th>
                        {groupRecapData.groupSubjects.map((sub) => (
                          <th key={sub.id} className="px-3 py-3 text-right font-semibold" title={sub.name}>
                            {sub.code || sub.name.slice(0, 12)}
                          </th>
                        ))}
                        <th className="px-3 py-3 text-right font-semibold">Rata-rata</th>
                        <th className="px-3 py-3 text-center font-semibold">Ketuntasan</th>
                        <th className="px-4 py-3 text-right font-semibold">Kartu Nilai</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {groupRecapData.rows.map((r) => (
                        <tr key={r.student.id} className="hover:bg-slate-50">
                          <td className="px-4 py-3 font-mono text-slate-500 tabular-nums">{r.student.nis}</td>
                          <td className="px-4 py-3 font-medium text-slate-900">{r.student.fullName}</td>
                          {r.bySubject.map((sr) => (
                            <td
                              key={sr.subject.id}
                              className={`px-3 py-3 text-right font-mono tabular-nums ${
                                sr.achieved === false
                                  ? 'font-semibold text-amber-700'
                                  : sr.achieved === true
                                  ? 'text-slate-900'
                                  : 'text-slate-400'
                              }`}
                            >
                              {sr.finalScore ?? '-'}
                            </td>
                          ))}
                          <td className="px-3 py-3 text-right font-mono font-semibold text-[#17365D] tabular-nums">
                            {r.overallAvg ?? '-'}
                          </td>
                          <td className="px-3 py-3 text-center font-mono text-xs tabular-nums">
                            {r.assessedCount > 0 ? `${r.passedCount}/${r.assessedCount} mapel` : '-'}
                          </td>
                          <td className="px-4 py-3 text-right">
                            <div className="inline-flex gap-1">
                              <button
                                type="button"
                                onClick={() => setStudentCardTarget(r.student)}
                                className="rounded border border-slate-200 p-1 text-slate-600 hover:bg-slate-100"
                                title="Pratinjau Kartu Nilai"
                              >
                                <Eye className="h-3.5 w-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => void handleExportStudentScoreCard(r.student, 'docx')}
                                className="rounded border border-slate-200 px-1.5 py-0.5 text-[11px] font-medium text-blue-700 hover:bg-blue-50"
                              >
                                DOCX
                              </button>
                              <button
                                type="button"
                                onClick={() => void handleExportStudentScoreCard(r.student, 'pdf')}
                                className="rounded border border-slate-200 px-1.5 py-0.5 text-[11px] font-medium text-red-700 hover:bg-red-50"
                              >
                                PDF
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* TAB 4: POLICY */}
      {tab === 'policy' && (
        <div className="rounded-xl border border-slate-200 bg-white p-6">
          <h2 className="text-sm font-semibold text-slate-900">Kebijakan & Formula Pembobotan Penilaian</h2>
          <p className="mt-1 text-xs text-slate-500">
            Atur bobot Formatif, Sumatif, Asesmen Akhir Semester (PAS), Nilai Minimal Ketuntasan (KKTP), dan kebijakan asesmen diagnostik.
          </p>

          <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div>
              <label className="block text-xs font-medium text-slate-700">Tahun Pelajaran</label>
              <select
                value={policyYearId}
                onChange={(e) => setPolicyYearId(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              >
                {academicYears.map((y) => (
                  <option key={y.id} value={y.id}>{y.name}</option>
                ))}
              </select>
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-slate-700">Program Kesetaraan</label>
              <select
                value={policyProgram}
                onChange={(e) => setPolicyProgram(e.target.value as ProgramCode)}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              >
                {Object.entries(PROGRAM_LABELS).map(([k, lbl]) => (
                  <option key={k} value={k}>{lbl}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700">Bobot Formatif (%)</label>
              <input
                type="number"
                min={0}
                max={100}
                disabled={!canManagePolicy}
                value={policyForm.formativeWeight}
                onChange={(e) => setPolicyForm({ ...policyForm, formativeWeight: Number(e.target.value) })}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700">Bobot Sumatif (%)</label>
              <input
                type="number"
                min={0}
                max={100}
                disabled={!canManagePolicy}
                value={policyForm.summativeWeight}
                onChange={(e) => setPolicyForm({ ...policyForm, summativeWeight: Number(e.target.value) })}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700">Bobot Akhir Semester / PAS (%)</label>
              <input
                type="number"
                min={0}
                max={100}
                disabled={!canManagePolicy}
                value={policyForm.endOfSemesterWeight}
                onChange={(e) => setPolicyForm({ ...policyForm, endOfSemesterWeight: Number(e.target.value) })}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700">Nilai Minimal Ketuntasan (KKTP)</label>
              <input
                type="number"
                min={0}
                max={100}
                disabled={!canManagePolicy}
                value={policyForm.passingGrade}
                onChange={(e) => setPolicyForm({ ...policyForm, passingGrade: Number(e.target.value) })}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm"
              />
            </div>
            <div className="sm:col-span-2 flex flex-col justify-center pt-3">
              <div className={`mb-2 text-xs font-semibold ${weightTotal === 100 ? 'text-emerald-700' : 'text-red-600'}`}>
                Total Bobot Saat Ini: {weightTotal}% {weightTotal === 100 ? '(Valid)' : '(Harus tepat 100%)'}
              </div>
              <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700">
                <input
                  type="checkbox"
                  disabled={!canManagePolicy}
                  checked={policyForm.includeDiagnosticInFinal}
                  onChange={(e) => setPolicyForm({ ...policyForm, includeDiagnosticInFinal: e.target.checked })}
                />
                Izinkan Diagnostik sebagai cadangan nilai rapor (Default: Nonaktif / Tidak Disarankan)
              </label>
            </div>
            <div className="sm:col-span-3">
              <label className="block text-xs font-medium text-slate-700">Catatan Kebijakan Lembaga</label>
              <textarea
                rows={2}
                disabled={!canManagePolicy}
                value={policyForm.notes}
                onChange={(e) => setPolicyForm({ ...policyForm, notes: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
          </div>

          {canManagePolicy && (
            <div className="mt-5 flex justify-end">
              <button
                type="button"
                disabled={savingPolicy || weightTotal !== 100}
                onClick={() => void handleSavePolicy()}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#17365D] px-4 py-2 text-xs font-semibold text-white hover:bg-[#1e4677] disabled:opacity-60"
              >
                <Save className="h-3.5 w-3.5" />
                {savingPolicy ? 'Menyimpan...' : 'Simpan Formula Penilaian'}
              </button>
            </div>
          )}
        </div>
      )}

      {/* TAB 5: ASSESSMENT HISTORY */}
      {tab === 'history' && (
        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
          <div className="border-b border-slate-200 bg-slate-50 px-5 py-3">
            <h2 className="text-xs font-semibold text-slate-800">
              Riwayat Pembuatan, Perubahan Instrumen & Pemutakhiran Nilai Asesmen
            </h2>
          </div>
          {timelineHistory.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-500">
              Belum ada catatan riwayat perubahan asesmen yang terekam.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-200 bg-slate-50 text-slate-600">
                  <tr>
                    <th className="px-5 py-3 font-semibold">Waktu</th>
                    <th className="px-4 py-3 font-semibold">Asesmen</th>
                    <th className="px-4 py-3 font-semibold">Mapel / Rombel</th>
                    <th className="px-4 py-3 font-semibold">Pelaksana</th>
                    <th className="px-5 py-3 font-semibold">Ringkasan Perubahan</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {timelineHistory.map((item) => (
                    <tr key={item.id} className="hover:bg-slate-50">
                      <td className="px-5 py-3 font-mono text-[11px] text-slate-500 tabular-nums">
                        {new Date(item.editedAt).toLocaleString('id-ID')}
                      </td>
                      <td className="px-4 py-3 font-semibold text-slate-900">{item.assessmentName}</td>
                      <td className="px-4 py-3 text-slate-600">
                        {item.subjectName} · {item.groupName}
                      </td>
                      <td className="px-4 py-3 text-slate-700">{item.editedByName}</td>
                      <td className="px-5 py-3 text-slate-700">{item.summary}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* CREATE / EDIT ASSESSMENT MODAL */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editingAssessment ? 'Ubah Instrumen Asesmen' : 'Buat Instrumen Asesmen Baru'}
        subtitle="Asesmen diagnostik otomatis bersifat pemetaan awal dan tidak dimasukkan ke perhitungan nilai akhir rapor."
        size="2xl"
      >
        <div className="space-y-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-slate-700">Nama / Judul Asesmen *</label>
              <input
                type="text"
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                placeholder="Contoh: Penilaian Sumatif Akhir Bab 1 / PAS Ganjil"
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700">Tanggal Pelaksanaan *</label>
              <input
                type="date"
                value={form.date}
                onChange={(e) => setForm({ ...form, date: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700">Program *</label>
              <select
                value={form.programCode}
                onChange={(e) => {
                  const prog = e.target.value as ProgramCode;
                  setForm({ ...form, programCode: prog, phaseCode: PROGRAM_PHASES[prog][0] });
                }}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              >
                {Object.entries(PROGRAM_LABELS).map(([k, lbl]) => (
                  <option key={k} value={k}>{lbl}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700">Fase *</label>
              <select
                value={form.phaseCode}
                onChange={(e) => setForm({ ...form, phaseCode: e.target.value as PhaseCode })}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              >
                {PROGRAM_PHASES[form.programCode].map((ph) => (
                  <option key={ph} value={ph}>Fase {ph}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700">Kategori Asesmen *</label>
              <select
                value={form.category}
                onChange={(e) => {
                  const cat = e.target.value as AssessmentCategory;
                  setForm({
                    ...form,
                    category: cat,
                    countsTowardFinal: cat === 'DIAGNOSTIC' ? false : true,
                  });
                }}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              >
                {Object.entries(CATEGORY_LABELS).map(([k, lbl]) => (
                  <option key={k} value={k}>{lbl}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700">Rombel *</label>
              <select
                value={form.groupId}
                onChange={(e) => setForm({ ...form, groupId: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              >
                <option value="">-- Pilih Rombel --</option>
                {groups.filter((g) => g.status === 'ACTIVE').map((g) => (
                  <option key={g.id} value={g.id}>{g.name}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700">Mata Pelajaran *</label>
              <select
                value={form.subjectId}
                onChange={(e) => setForm({ ...form, subjectId: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              >
                <option value="">-- Pilih Mata Pelajaran --</option>
                {subjects.filter((s) => s.status === 'ACTIVE').map((s) => (
                  <option key={s.id} value={s.id}>{s.name}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700">Jenis Penilaian & Skor Maks</label>
              <div className="mt-1 flex gap-2">
                <select
                  value={form.scoringType}
                  onChange={(e) => setForm({ ...form, scoringType: e.target.value as ScoringType })}
                  className="flex-1 rounded-lg border border-slate-300 px-2 py-2 text-xs"
                >
                  {Object.entries(SCORING_TYPE_LABELS).map(([k, lbl]) => (
                    <option key={k} value={k}>{lbl}</option>
                  ))}
                </select>
                <input
                  type="number"
                  value={form.maxScore}
                  onChange={(e) => setForm({ ...form, maxScore: Number(e.target.value) })}
                  className="w-20 rounded-lg border border-slate-300 px-2 py-2 font-mono text-xs"
                />
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs">
            <label className="inline-flex items-center gap-2 font-medium text-slate-700">
              <input
                type="checkbox"
                disabled={form.category === 'DIAGNOSTIC'}
                checked={form.category === 'DIAGNOSTIC' ? false : form.countsTowardFinal}
                onChange={(e) => setForm({ ...form, countsTowardFinal: e.target.checked })}
              />
              {form.category === 'DIAGNOSTIC'
                ? 'Asesmen Diagnostik tidak dihitung ke nilai rapor semester (kebijakan wajib).'
                : 'Masukkan hasil asesmen ini ke perhitungan nilai akhir rapor.'}
            </label>
            {matchedCurriculum && (
              <button
                type="button"
                onClick={() =>
                  setForm((prev) => ({
                    ...prev,
                    learningObjectives: matchedCurriculum.tp || prev.learningObjectives,
                  }))
                }
                className="text-xs font-semibold text-blue-700 hover:underline"
              >
                Salin TP dari Kurikulum ({matchedCurriculum.version})
              </button>
            )}
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700">Tujuan Pembelajaran yang Diukur</label>
            <textarea
              rows={2}
              value={form.learningObjectives}
              onChange={(e) => setForm({ ...form, learningObjectives: e.target.value })}
              placeholder="Tuliskan TP yang diukur pada asesmen ini..."
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>

          {/* AI + Question Bank Toolbar */}
          <div className="rounded-lg border border-teal-200 bg-teal-50/70 p-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className="font-semibold text-teal-900">Bantuan Susun Soal, Kunci & Rubrik:</span>
                <select
                  value={aiQuestionCount}
                  onChange={(e) => setAiQuestionCount(Number(e.target.value))}
                  className="rounded border border-teal-300 bg-white px-2 py-1 text-xs"
                >
                  {[3, 5, 8, 10].map((n) => (
                    <option key={n} value={n}>{n} Butir</option>
                  ))}
                </select>
                <select
                  value={aiQuestionType}
                  onChange={(e) => setAiQuestionType(e.target.value as QuestionType | 'MIXED')}
                  className="rounded border border-teal-300 bg-white px-2 py-1 text-xs"
                >
                  <option value="ESSAY">Uraian / Esai</option>
                  <option value="MULTIPLE_CHOICE">Pilihan Ganda</option>
                  <option value="SHORT_ANSWER">Isian Singkat</option>
                  <option value="PRACTICE">Tugas Praktik</option>
                </select>
                <select
                  value={aiDifficulty}
                  onChange={(e) => setAiDifficulty(e.target.value as QuestionDifficulty)}
                  className="rounded border border-teal-300 bg-white px-2 py-1 text-xs"
                >
                  <option value="EASY">Mudah</option>
                  <option value="MEDIUM">Sedang</option>
                  <option value="HARD">Sukar</option>
                </select>
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setSelectedBankIds([]);
                    setBankPickerOpen(true);
                  }}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  <Layers className="h-3.5 w-3.5" />
                  Ambil dari Bank Soal
                </button>
                <button
                  type="button"
                  disabled={aiLoading}
                  onClick={() => void handleGenerateAi()}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#0D9488] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#0f766e] disabled:opacity-60"
                >
                  <Sparkles className="h-3.5 w-3.5" />
                  {aiLoading ? 'Menyusun...' : 'Buat Soal, Kunci & Rubrik AI'}
                </button>
              </div>
            </div>
            {lastAiStructuredQuestions.length > 0 && (
              <div className="mt-2.5 flex items-center justify-between border-t border-teal-200 pt-2 text-xs">
                <span className="text-teal-900">
                  {lastAiStructuredQuestions.length} butir soal AI siap disimpan ke Bank Soal institusi.
                </span>
                <button
                  type="button"
                  disabled={savingAiToBank}
                  onClick={() => void handleSaveAiQuestionsToBank()}
                  className="rounded bg-[#17365D] px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-[#1e4677]"
                >
                  {savingAiToBank ? 'Menyimpan...' : 'Simpan ke Bank Soal'}
                </button>
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
            <div>
              <label className="block text-xs font-medium text-slate-700">Instrumen / Butir Soal</label>
              <textarea
                rows={6}
                value={form.instrument}
                onChange={(e) => setForm({ ...form, instrument: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700">Kunci Jawaban</label>
              <textarea
                rows={6}
                value={form.answerKey}
                onChange={(e) => setForm({ ...form, answerKey: e.target.value })}
                placeholder="Kunci jawaban per nomor soal..."
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700">Rubrik & Pedoman Penskoran</label>
              <textarea
                rows={6}
                value={form.rubric}
                onChange={(e) => setForm({ ...form, rubric: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
              />
            </div>
          </div>

          <div className="flex justify-end gap-2 border-t border-slate-200 pt-4">
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              className="rounded-lg border border-slate-200 px-4 py-2 text-sm"
            >
              Batal
            </button>
            <button
              type="button"
              disabled={savingAssessment}
              onClick={() => void handleSaveAssessment()}
              className="rounded-lg bg-[#17365D] px-4 py-2 text-sm font-semibold text-white hover:bg-[#1e4677] disabled:opacity-60"
            >
              {savingAssessment ? 'Menyimpan...' : 'Simpan Instrumen'}
            </button>
          </div>
        </div>
      </Modal>

      {/* PICK QUESTIONS FROM BANK MODAL */}
      <Modal
        open={bankPickerOpen}
        onClose={() => setBankPickerOpen(false)}
        title="Pilih Butir Soal dari Bank Soal"
        subtitle="Butir soal terpilih akan dilampirkan lengkap dengan kunci jawaban dan rubrik penskorannya."
        size="xl"
      >
        <div className="space-y-3">
          {questionBank.filter((q) => q.status === 'ACTIVE' && (!form.subjectId || q.subjectId === form.subjectId)).length === 0 ? (
            <p className="py-6 text-center text-xs text-slate-500">
              Belum ada butir soal aktif untuk mata pelajaran ini di Bank Soal.
            </p>
          ) : (
            <div className="max-h-96 space-y-2 overflow-y-auto pr-1">
              {questionBank
                .filter((q) => q.status === 'ACTIVE' && (!form.subjectId || q.subjectId === form.subjectId))
                .map((q) => {
                  const checked = selectedBankIds.includes(q.id);
                  return (
                    <label
                      key={q.id}
                      className={`flex cursor-pointer items-start gap-3 rounded-lg border p-3 text-xs ${
                        checked ? 'border-[#17365D] bg-blue-50/40' : 'border-slate-200'
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={(e) => {
                          if (e.target.checked) setSelectedBankIds((prev) => [...prev, q.id]);
                          else setSelectedBankIds((prev) => prev.filter((id) => id !== q.id));
                        }}
                        className="mt-1"
                      />
                      <div className="flex-1">
                        <div className="flex flex-wrap gap-1.5 text-[11px] font-semibold text-slate-600">
                          <span>{QUESTION_TYPE_LABELS[q.questionType]}</span>
                          <span>· {DIFFICULTY_LABELS[q.difficulty]}</span>
                          <span>· Topik: {q.topic}</span>
                          <span>· Skor {q.maxScore}</span>
                        </div>
                        <p className="mt-1 text-slate-900">{q.questionText}</p>
                      </div>
                    </label>
                  );
                })}
            </div>
          )}
          <div className="flex justify-end gap-2 border-t border-slate-200 pt-3">
            <button
              type="button"
              onClick={() => setBankPickerOpen(false)}
              className="rounded-lg border border-slate-200 px-4 py-2 text-xs"
            >
              Tutup
            </button>
            <button
              type="button"
              onClick={handleApplyPickedQuestions}
              disabled={selectedBankIds.length === 0}
              className="rounded-lg bg-[#17365D] px-4 py-2 text-xs font-semibold text-white disabled:opacity-50"
            >
              Lampirkan {selectedBankIds.length} Soal Terpilih
            </button>
          </div>
        </div>
      </Modal>

      {/* SCORE INPUT MODAL */}
      <Modal
        open={Boolean(scoringAssessment)}
        onClose={() => setScoringAssessment(null)}
        title={scoringAssessment ? `Input Nilai: ${scoringAssessment.name}` : 'Input Nilai'}
        subtitle={
          scoringAssessment
            ? `${subjectMap.get(scoringAssessment.subjectId)?.name || ''} · ${groupMap.get(scoringAssessment.groupId)?.name || ''} · ${SCORING_TYPE_LABELS[scoringAssessment.scoringType]} · Skor Maks ${scoringAssessment.maxScore}`
            : undefined
        }
        size="2xl"
      >
        {scoringAssessment && (
          <div>
            {scoringAssessment.rubric && (
              <details className="mb-3 rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs">
                <summary className="cursor-pointer font-semibold text-slate-700">
                  Lihat Rubrik & Kunci Jawaban Asesmen
                </summary>
                <div className="mt-2 grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <p className="font-semibold text-slate-700">Rubrik:</p>
                    <p className="mt-0.5 whitespace-pre-wrap text-slate-600">{scoringAssessment.rubric}</p>
                  </div>
                  {scoringAssessment.answerKey && (
                    <div>
                      <p className="font-semibold text-slate-700">Kunci Jawaban:</p>
                      <p className="mt-0.5 whitespace-pre-wrap text-slate-600">{scoringAssessment.answerKey}</p>
                    </div>
                  )}
                </div>
              </details>
            )}

            {canCreate && draftScores.length > 0 && (
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-teal-200 bg-teal-50/70 px-3 py-2 text-xs">
                <span className="text-teal-900">
                  Kosongkan kolom skor jika peserta didik belum dinilai (sistem tidak pernah mengarang nilai 0).
                </span>
                <button
                  type="button"
                  disabled={scoringAiLoading}
                  onClick={() => void handleGenerateScoringAiFeedback()}
                  className="inline-flex items-center gap-1 rounded-lg bg-[#0D9488] px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-[#0f766e] disabled:opacity-60"
                >
                  <Sparkles className="h-3.5 w-3.5" />
                  {scoringAiLoading ? 'Menyusun...' : 'Susun Umpan Balik AI dari Nilai Nyata'}
                </button>
              </div>
            )}

            {draftScores.length === 0 ? (
              <p className="py-6 text-center text-xs text-slate-500">
                Belum ada peserta didik aktif pada rombongan belajar ini.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-slate-200 bg-slate-50 text-slate-600">
                    <tr>
                      <th className="px-3 py-2.5 font-semibold">NIS</th>
                      <th className="px-3 py-2.5 font-semibold">Nama Peserta Didik</th>
                      <th className="px-3 py-2.5 font-semibold w-24">Skor</th>
                      <th className="px-3 py-2.5 font-semibold">Capaian Rubrik</th>
                      <th className="px-3 py-2.5 font-semibold">Tercapai</th>
                      <th className="px-3 py-2.5 font-semibold">Catatan Deskriptif & Umpan Balik</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {draftScores.map((row, idx) => {
                      const { kktp } = getPolicyFor(scoringAssessment.academicYearId, scoringAssessment.programCode);
                      return (
                        <tr key={row.studentId}>
                          <td className="px-3 py-2 font-mono text-slate-500 tabular-nums">{row.nis}</td>
                          <td className="px-3 py-2 font-medium text-slate-900">{row.studentName}</td>
                          <td className="px-3 py-2">
                            <input
                              type="number"
                              disabled={!canCreate}
                              min={0}
                              max={scoringAssessment.maxScore}
                              placeholder="-"
                              value={row.scoreInput}
                              onChange={(e) => {
                                const raw = e.target.value;
                                const num = raw === '' ? null : Number(raw);
                                const pct =
                                  num !== null && !Number.isNaN(num) && scoringAssessment.maxScore > 0
                                    ? (num / scoringAssessment.maxScore) * 100
                                    : null;
                                setDraftScores((prev) =>
                                  prev.map((it, i) =>
                                    i === idx
                                      ? {
                                          ...it,
                                          scoreInput: raw,
                                          touched: true,
                                          competencyAchieved: pct !== null ? pct >= kktp : it.competencyAchieved,
                                        }
                                      : it
                                  )
                                );
                              }}
                              className="w-20 rounded border border-slate-300 px-2 py-1 font-mono text-xs tabular-nums"
                            />
                          </td>
                          <td className="px-3 py-2">
                            <select
                              disabled={!canCreate}
                              value={row.rubricLevel}
                              onChange={(e) =>
                                setDraftScores((prev) =>
                                  prev.map((it, i) =>
                                    i === idx ? { ...it, rubricLevel: e.target.value, touched: true } : it
                                  )
                                )
                              }
                              className="rounded border border-slate-300 px-2 py-1 text-xs"
                            >
                              {DEFAULT_RUBRIC_LEVELS.map((lvl) => (
                                <option key={lvl} value={lvl}>{lvl}</option>
                              ))}
                            </select>
                          </td>
                          <td className="px-3 py-2">
                            <input
                              type="checkbox"
                              disabled={!canCreate}
                              checked={row.competencyAchieved}
                              onChange={(e) =>
                                setDraftScores((prev) =>
                                  prev.map((it, i) =>
                                    i === idx ? { ...it, competencyAchieved: e.target.checked, touched: true } : it
                                  )
                                )
                              }
                            />
                          </td>
                          <td className="px-3 py-2 space-y-1">
                            {scoringAssessment.scoringType !== 'NUMERIC' && (
                              <input
                                type="text"
                                disabled={!canCreate}
                                value={row.descriptiveNote}
                                onChange={(e) =>
                                  setDraftScores((prev) =>
                                    prev.map((it, i) =>
                                      i === idx ? { ...it, descriptiveNote: e.target.value, touched: true } : it
                                    )
                                  )
                                }
                                placeholder="Catatan capaian deskriptif..."
                                className="w-full rounded border border-slate-300 px-2 py-1 text-xs"
                              />
                            )}
                            <input
                              type="text"
                              disabled={!canCreate}
                              value={row.feedback}
                              onChange={(e) =>
                                setDraftScores((prev) =>
                                  prev.map((it, i) =>
                                    i === idx ? { ...it, feedback: e.target.value, touched: true } : it
                                  )
                                )
                              }
                              placeholder="Umpan balik individual pendidik..."
                              className="w-full rounded border border-slate-300 px-2 py-1 text-xs"
                            />
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
            <div className="mt-5 flex justify-end gap-2 border-t border-slate-200 pt-4">
              <button
                type="button"
                onClick={() => setScoringAssessment(null)}
                className="rounded-lg border border-slate-200 px-4 py-2 text-sm"
              >
                Tutup
              </button>
              {canCreate && draftScores.length > 0 && (
                <button
                  type="button"
                  disabled={savingScores}
                  onClick={() => void handleSaveScores()}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#17365D] px-4 py-2 text-sm font-semibold text-white hover:bg-[#1e4677] disabled:opacity-60"
                >
                  <Save className="h-4 w-4" />
                  {savingScores ? 'Menyimpan...' : 'Simpan Nilai Terisi'}
                </button>
              )}
            </div>
          </div>
        )}
      </Modal>

      {/* CREATE / EDIT QUESTION BANK MODAL */}
      <Modal
        open={qbModalOpen}
        onClose={() => setQbModalOpen(false)}
        title={editingQuestion ? 'Ubah Butir Soal' : 'Tambah Butir Soal ke Bank Soal'}
        size="xl"
      >
        <div className="space-y-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div>
              <label className="block text-xs font-medium text-slate-700">Program *</label>
              <select
                value={qbForm.programCode}
                onChange={(e) => {
                  const prog = e.target.value as ProgramCode;
                  setQbForm({ ...qbForm, programCode: prog, phaseCode: PROGRAM_PHASES[prog][0] });
                }}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
              >
                {Object.entries(PROGRAM_LABELS).map(([k, lbl]) => (
                  <option key={k} value={k}>{lbl}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700">Fase *</label>
              <select
                value={qbForm.phaseCode}
                onChange={(e) => setQbForm({ ...qbForm, phaseCode: e.target.value as PhaseCode })}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
              >
                {PROGRAM_PHASES[qbForm.programCode].map((ph) => (
                  <option key={ph} value={ph}>Fase {ph}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700">Mata Pelajaran *</label>
              <select
                value={qbForm.subjectId}
                onChange={(e) => setQbForm({ ...qbForm, subjectId: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
              >
                <option value="">-- Pilih Mapel --</option>
                {subjects.filter((s) => s.status === 'ACTIVE').map((s) => (
                  <option key={s.id} value={s.id}>{s.name}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700">Kategori Asesmen</label>
              <select
                value={qbForm.category}
                onChange={(e) => setQbForm({ ...qbForm, category: e.target.value as AssessmentCategory })}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
              >
                {Object.entries(CATEGORY_LABELS).map(([k, lbl]) => (
                  <option key={k} value={k}>{lbl}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700">Tipe Soal</label>
              <select
                value={qbForm.questionType}
                onChange={(e) => setQbForm({ ...qbForm, questionType: e.target.value as QuestionType })}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
              >
                {Object.entries(QUESTION_TYPE_LABELS).map(([k, lbl]) => (
                  <option key={k} value={k}>{lbl}</option>
                ))}
              </select>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-xs font-medium text-slate-700">Kesulitan</label>
                <select
                  value={qbForm.difficulty}
                  onChange={(e) => setQbForm({ ...qbForm, difficulty: e.target.value as QuestionDifficulty })}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-2 py-2 text-xs"
                >
                  {Object.entries(DIFFICULTY_LABELS).map(([k, lbl]) => (
                    <option key={k} value={k}>{lbl}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700">Skor Maks</label>
                <input
                  type="number"
                  value={qbForm.maxScore}
                  onChange={(e) => setQbForm({ ...qbForm, maxScore: Number(e.target.value) })}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-2 py-2 font-mono text-xs"
                />
              </div>
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700">Topik / Materi Soal *</label>
            <input
              type="text"
              value={qbForm.topic}
              onChange={(e) => setQbForm({ ...qbForm, topic: e.target.value })}
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700">Pertanyaan / Instruksi Soal *</label>
            <textarea
              rows={3}
              value={qbForm.questionText}
              onChange={(e) => setQbForm({ ...qbForm, questionText: e.target.value })}
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>

          {qbForm.questionType === 'MULTIPLE_CHOICE' && (
            <div>
              <label className="block text-xs font-medium text-slate-700">Pilihan Jawaban (satu per baris)</label>
              <textarea
                rows={4}
                value={qbForm.optionsText}
                onChange={(e) => setQbForm({ ...qbForm, optionsText: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
              />
            </div>
          )}

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-medium text-slate-700">Kunci Jawaban</label>
              <textarea
                rows={3}
                value={qbForm.answerKey}
                onChange={(e) => setQbForm({ ...qbForm, answerKey: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700">Rubrik Penskoran</label>
              <textarea
                rows={3}
                value={qbForm.rubric}
                onChange={(e) => setQbForm({ ...qbForm, rubric: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
              />
            </div>
          </div>

          <div className="flex justify-end gap-2 border-t border-slate-200 pt-3">
            <button
              type="button"
              onClick={() => setQbModalOpen(false)}
              className="rounded-lg border border-slate-200 px-4 py-2 text-sm"
            >
              Batal
            </button>
            <button
              type="button"
              disabled={savingQuestion}
              onClick={() => void handleSaveQuestion()}
              className="rounded-lg bg-[#17365D] px-4 py-2 text-sm font-semibold text-white disabled:opacity-60"
            >
              {savingQuestion ? 'Menyimpan...' : 'Simpan Butir Soal'}
            </button>
          </div>
        </div>
      </Modal>

      {/* AI BATCH QUESTION BANK MODAL */}
      <Modal
        open={qbAiModalOpen}
        onClose={() => setQbAiModalOpen(false)}
        title="Buat Kumpulan Soal, Kunci & Rubrik dengan Gemini AI"
        subtitle="Butir soal yang dihasilkan akan langsung disimpan sebagai draf aktif di Bank Soal."
        size="lg"
      >
        <div className="space-y-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div>
              <label className="block text-xs font-medium text-slate-700">Program</label>
              <select
                value={qbAiForm.programCode}
                onChange={(e) => {
                  const prog = e.target.value as ProgramCode;
                  setQbAiForm({ ...qbAiForm, programCode: prog, phaseCode: PROGRAM_PHASES[prog][0] });
                }}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
              >
                {Object.entries(PROGRAM_LABELS).map(([k, lbl]) => (
                  <option key={k} value={k}>{lbl}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700">Fase</label>
              <select
                value={qbAiForm.phaseCode}
                onChange={(e) => setQbAiForm({ ...qbAiForm, phaseCode: e.target.value as PhaseCode })}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
              >
                {PROGRAM_PHASES[qbAiForm.programCode].map((ph) => (
                  <option key={ph} value={ph}>Fase {ph}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700">Mata Pelajaran *</label>
              <select
                value={qbAiForm.subjectId}
                onChange={(e) => setQbAiForm({ ...qbAiForm, subjectId: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
              >
                <option value="">-- Pilih Mapel --</option>
                {subjects.filter((s) => s.status === 'ACTIVE').map((s) => (
                  <option key={s.id} value={s.id}>{s.name}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700">Kategori</label>
              <select
                value={qbAiForm.category}
                onChange={(e) => setQbAiForm({ ...qbAiForm, category: e.target.value as AssessmentCategory })}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
              >
                {Object.entries(CATEGORY_LABELS).map(([k, lbl]) => (
                  <option key={k} value={k}>{lbl}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700">Tipe & Jumlah</label>
              <div className="mt-1 flex gap-1.5">
                <select
                  value={qbAiForm.questionType}
                  onChange={(e) => setQbAiForm({ ...qbAiForm, questionType: e.target.value as QuestionType })}
                  className="flex-1 rounded-lg border border-slate-300 px-2 py-2 text-xs"
                >
                  {Object.entries(QUESTION_TYPE_LABELS).map(([k, lbl]) => (
                    <option key={k} value={k}>{lbl}</option>
                  ))}
                </select>
                <input
                  type="number"
                  min={1}
                  max={10}
                  value={qbAiForm.questionCount}
                  onChange={(e) => setQbAiForm({ ...qbAiForm, questionCount: Number(e.target.value) })}
                  className="w-16 rounded-lg border border-slate-300 px-2 py-2 font-mono text-xs"
                />
              </div>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700">Kesulitan</label>
              <select
                value={qbAiForm.difficulty}
                onChange={(e) => setQbAiForm({ ...qbAiForm, difficulty: e.target.value as QuestionDifficulty })}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
              >
                {Object.entries(DIFFICULTY_LABELS).map(([k, lbl]) => (
                  <option key={k} value={k}>{lbl}</option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700">Topik Materi *</label>
            <input
              type="text"
              value={qbAiForm.topic}
              onChange={(e) => setQbAiForm({ ...qbAiForm, topic: e.target.value })}
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700">Tujuan Pembelajaran / Fokus Kompetensi</label>
            <textarea
              rows={2}
              value={qbAiForm.learningObjectives}
              onChange={(e) => setQbAiForm({ ...qbAiForm, learningObjectives: e.target.value })}
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>

          <div className="flex justify-end gap-2 border-t border-slate-200 pt-3">
            <button
              type="button"
              onClick={() => setQbAiModalOpen(false)}
              className="rounded-lg border border-slate-200 px-4 py-2 text-sm"
            >
              Batal
            </button>
            <button
              type="button"
              disabled={qbAiLoading}
              onClick={() => void handleGenerateBankQuestionsAi()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#0D9488] px-4 py-2 text-sm font-semibold text-white disabled:opacity-60"
            >
              <Sparkles className="h-4 w-4" />
              {qbAiLoading ? 'Membuat Soal...' : 'Buat & Simpan ke Bank Soal'}
            </button>
          </div>
        </div>
      </Modal>

      {/* AI OUTCOME ANALYSIS, REMEDIAL & ENRICHMENT MODAL */}
      <Modal
        open={analysisModalOpen && Boolean(analysisResult)}
        onClose={() => setAnalysisModalOpen(false)}
        title="Analisis Hasil Belajar, Remedial & Pengayaan (Gemini AI)"
        subtitle="Disusun berdasarkan skor asesmen nyata peserta didik pada buku nilai (tanpa mengirim data pribadi sensitif)."
        size="xl"
      >
        {analysisResult && (
          <div className="space-y-4 text-xs">
            <div className="rounded-lg border border-blue-200 bg-blue-50/70 p-3.5">
              <h4 className="font-semibold text-[#17365D]">Ringkasan Ketuntasan KKTP</h4>
              <p className="mt-1 whitespace-pre-wrap text-slate-800">{analysisResult.result.masteryRateNote}</p>
            </div>
            <div className="rounded-lg border border-slate-200 bg-white p-3.5">
              <h4 className="font-semibold text-slate-900">Analisis Capaian Hasil Belajar</h4>
              <p className="mt-1 whitespace-pre-wrap text-slate-700">{analysisResult.result.outcomeAnalysis}</p>
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="rounded-lg border border-amber-200 bg-amber-50/60 p-3.5">
                <h4 className="font-semibold text-amber-900">Rekomendasi Kegiatan Remedial</h4>
                <p className="mt-1 whitespace-pre-wrap text-slate-800">
                  {analysisResult.result.remedialRecommendations}
                </p>
              </div>
              <div className="rounded-lg border border-emerald-200 bg-emerald-50/60 p-3.5">
                <h4 className="font-semibold text-emerald-900">Rekomendasi Kegiatan Pengayaan</h4>
                <p className="mt-1 whitespace-pre-wrap text-slate-800">
                  {analysisResult.result.enrichmentRecommendations}
                </p>
              </div>
            </div>
            <div className="overflow-hidden rounded-lg border border-slate-200">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-200 bg-slate-50 text-slate-600">
                  <tr>
                    <th className="px-3 py-2 font-semibold">Peserta Didik</th>
                    <th className="px-3 py-2 text-right font-semibold">Nilai Akhir</th>
                    <th className="px-3 py-2 font-semibold">Deskripsi Capaian Kompetensi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {analysisResult.studentLabelMap.map((st) => {
                    const desc =
                      analysisResult.result.studentDescriptions.find((d) => d.label === st.label)
                        ?.competencyDescription || '-';
                    return (
                      <tr key={st.label}>
                        <td className="px-3 py-2 font-medium text-slate-900">
                          {st.studentName} <span className="font-mono text-slate-400">({st.nis})</span>
                        </td>
                        <td className="px-3 py-2 text-right font-mono font-semibold tabular-nums">
                          {st.finalScore ?? '-'}
                        </td>
                        <td className="px-3 py-2 text-slate-700">{desc}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <div className="flex justify-end gap-2 border-t border-slate-200 pt-3">
              <button
                type="button"
                onClick={() =>
                  void exportOfficialPdf(institution, {
                    filename: `Analisis_Hasil_Belajar_${groupMap.get(gbGroupId)?.name || 'Rombel'}`,
                    title: 'Analisis Hasil Belajar, Remedial & Pengayaan',
                    subtitle: `${groupMap.get(gbGroupId)?.name || '-'} · ${subjectMap.get(gbSubjectId)?.name || '-'}`,
                    sections: [
                      { heading: 'Ringkasan Ketuntasan', body: analysisResult.result.masteryRateNote },
                      { heading: 'Analisis Hasil Belajar', body: analysisResult.result.outcomeAnalysis },
                      { heading: 'Rekomendasi Remedial', body: analysisResult.result.remedialRecommendations },
                      { heading: 'Rekomendasi Pengayaan', body: analysisResult.result.enrichmentRecommendations },
                    ],
                    table: {
                      headers: ['Nama Peserta Didik', 'NIS', 'Nilai Akhir', 'Deskripsi Capaian Kompetensi'],
                      rows: analysisResult.studentLabelMap.map((st) => [
                        st.studentName,
                        st.nis,
                        st.finalScore ?? '-',
                        analysisResult.result.studentDescriptions.find((d) => d.label === st.label)
                          ?.competencyDescription || '-',
                      ]),
                    },
                    signatureLeftLabel: 'Kepala SPNF SKB Minahasa Tenggara',
                    signatureRightLabel: 'Pendidik / Pamong Belajar',
                    signatureRightName: userProfile?.fullName,
                  })
                }
                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-red-700 hover:bg-red-50"
              >
                <Download className="h-3.5 w-3.5" />
                Ekspor PDF Analisis
              </button>
              <button
                type="button"
                onClick={() => setAnalysisModalOpen(false)}
                className="rounded-lg bg-[#17365D] px-4 py-1.5 text-xs font-semibold text-white"
              >
                Tutup
              </button>
            </div>
          </div>
        )}
      </Modal>

      {/* ASSESSMENT INSTRUMENT HISTORY MODAL */}
      <Modal
        open={Boolean(historyModalAssessment)}
        onClose={() => setHistoryModalAssessment(null)}
        title={historyModalAssessment ? `Riwayat: ${historyModalAssessment.name}` : 'Riwayat Asesmen'}
        size="lg"
      >
        {historyModalAssessment && (
          <div className="space-y-2 text-xs">
            {(historyModalAssessment.history || []).length === 0 ? (
              <p className="py-4 text-center text-slate-500">Belum ada riwayat perubahan pada instrumen ini.</p>
            ) : (
              [...(historyModalAssessment.history || [])]
                .reverse()
                .map((h, i) => (
                  <div key={i} className="rounded-lg border border-slate-200 bg-slate-50 p-3">
                    <div className="flex justify-between text-[11px] text-slate-500">
                      <span className="font-semibold text-slate-700">{h.editedByName}</span>
                      <span className="font-mono">{new Date(h.editedAt).toLocaleString('id-ID')}</span>
                    </div>
                    <p className="mt-1 text-slate-800">{h.summary}</p>
                  </div>
                ))
            )}
          </div>
        )}
      </Modal>

      {/* INDIVIDUAL STUDENT SCORE CARD PREVIEW MODAL */}
      <Modal
        open={Boolean(studentCardTarget)}
        onClose={() => setStudentCardTarget(null)}
        title={studentCardTarget ? `Kartu Hasil Belajar: ${studentCardTarget.fullName}` : 'Kartu Nilai'}
        subtitle={studentCardTarget ? `NIS ${studentCardTarget.nis} · ${PROGRAM_LABELS[studentCardTarget.programCode]} Fase ${studentCardTarget.phaseCode}` : undefined}
        size="xl"
      >
        {studentCardTarget && (
          <div className="space-y-4 text-xs">
            <div className="overflow-x-auto rounded-lg border border-slate-200">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-200 bg-slate-50 text-slate-600">
                  <tr>
                    <th className="px-3 py-2 font-semibold">Mata Pelajaran</th>
                    <th className="px-3 py-2 text-right font-semibold">Diagnostik</th>
                    <th className="px-3 py-2 text-right font-semibold">Formatif</th>
                    <th className="px-3 py-2 text-right font-semibold">Sumatif</th>
                    <th className="px-3 py-2 text-right font-semibold">PAS</th>
                    <th className="px-3 py-2 text-right font-semibold">Nilai Akhir</th>
                    <th className="px-3 py-2 font-semibold">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {(groupRecapData.rows.find((r) => r.student.id === studentCardTarget.id)?.bySubject || []).map(
                    (sr) => (
                      <tr key={sr.subject.id}>
                        <td className="px-3 py-2 font-medium text-slate-900">{sr.subject.name}</td>
                        <td className="px-3 py-2 text-right font-mono text-slate-500 tabular-nums">{sr.diagAvg ?? '-'}</td>
                        <td className="px-3 py-2 text-right font-mono tabular-nums">{sr.formAvg ?? '-'}</td>
                        <td className="px-3 py-2 text-right font-mono tabular-nums">{sr.sumAvg ?? '-'}</td>
                        <td className="px-3 py-2 text-right font-mono tabular-nums">{sr.eosAvg ?? '-'}</td>
                        <td className="px-3 py-2 text-right font-mono font-semibold tabular-nums">
                          {sr.finalScore ?? '-'}
                        </td>
                        <td className="px-3 py-2">
                          {sr.achieved === null ? (
                            <StatusText status="DRAFT" label="Belum Dinilai" />
                          ) : sr.achieved ? (
                            <StatusText status="APPROVED" label="Tuntas" />
                          ) : (
                            <StatusText status="REVISION" label="Perlu Remedial" />
                          )}
                        </td>
                      </tr>
                    )
                  )}
                </tbody>
              </table>
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => void handleExportStudentScoreCard(studentCardTarget, 'docx')}
                className="rounded-lg border border-slate-200 px-3 py-1.5 font-medium text-blue-700 hover:bg-blue-50"
              >
                Unduh DOCX
              </button>
              <button
                type="button"
                onClick={() => void handleExportStudentScoreCard(studentCardTarget, 'pdf')}
                className="rounded-lg border border-slate-200 px-3 py-1.5 font-medium text-red-700 hover:bg-red-50"
              >
                Unduh PDF
              </button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
