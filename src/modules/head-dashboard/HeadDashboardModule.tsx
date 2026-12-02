import React, { useMemo, useState } from 'react';
import {
  Award,
  BarChart3,
  BookOpen,
  Building2,
  CheckCircle2,
  ClipboardCheck,
  Download,
  Edit3,
  Eye,
  FileSpreadsheet,
  FileText,
  Filter,
  GraduationCap,
  Layers,
  NotebookPen,
  RotateCcw,
  Save,
  Send,
  ShieldAlert,
  Sparkles,
  Users,
} from 'lucide-react';
import { EmptyState, Modal, PageHeader, StatCard, StatusText } from '../../components/UI';
import { useAuth } from '../../contexts/AuthContext';
import { useToast } from '../../contexts/ToastContext';
import { generateInstitutionalReportDraft } from '../../services/aiService';
import {
  exportExcelWorkbook,
  exportOfficialDocx,
  exportOfficialPdf,
} from '../../services/documentExportService';
import {
  createDocument,
  createNotification,
  logAudit,
  updateDocument,
} from '../../services/firestoreService';
import {
  LEARNING_MODE_LABELS,
  PROGRAM_LABELS,
  WORKFLOW_STATUS_LABELS,
  type AcademicYear,
  type Assessment,
  type AssessmentScore,
  type AttendanceRecord,
  type GradingPolicy,
  type LearningGroup,
  type LessonPlan,
  type ModuleKey,
  type ProgramCode,
  type Report,
  type Semester,
  type StaffDirectoryEntry,
  type Student,
  type Subject,
  type TeachingJournal,
} from '../../types';
import {
  computeInstitutionalAnalytics,
  type InstitutionalFilters,
} from '../../utils/institutionalAnalytics';

export function HeadDashboardModule({
  academicYears,
  semesters,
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
  reports,
  onNavigate,
}: {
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
  reports: Report[];
  onNavigate: (m: ModuleKey) => void;
}) {
  const { userProfile, institution } = useAuth();
  const { showToast } = useToast();
  const role = userProfile?.role || 'TEACHER';
  const canManageInstitutional = role === 'HEAD_OF_INSTITUTION' || role === 'SUPER_ADMIN';

  const activeYear = academicYears.find((y) => y.isActive) || academicYears[0];
  const activeSemester = semesters.find((s) => s.isActive) || semesters[0];

  const [subTab, setSubTab] = useState<'overview' | 'comparisons' | 'reports'>('overview');

  // 7 Required Institutional Filters
  const [filters, setFilters] = useState<InstitutionalFilters>({
    academicYearId: 'ALL',
    semesterId: 'ALL',
    programCode: 'ALL',
    groupId: 'ALL',
    teacherId: 'ALL',
    subjectId: 'ALL',
    startDate: '',
    endDate: '',
  });

  // Institutional Report Builder State
  const [periodScope, setPeriodScope] = useState<'MONTHLY' | 'SEMESTER'>('MONTHLY');
  const [reportMonth, setReportMonth] = useState<string>(new Date().toISOString().slice(0, 7));
  const [editingReportId, setEditingReportId] = useState<string | null>(null);
  const [editingReportStatus, setEditingReportStatus] = useState<Report['status']>('DRAFT');
  const [reportTitle, setReportTitle] = useState('');
  const [reportAttendanceSummary, setReportAttendanceSummary] = useState('');
  const [reportNotes, setReportNotes] = useState('');
  const [reportBody, setReportBody] = useState('');
  const [aiGenerating, setAiGenerating] = useState(false);
  const [savingReport, setSavingReport] = useState(false);
  const [previewReport, setPreviewReport] = useState<Report | null>(null);
  const [reviewNoteInput, setReviewNoteInput] = useState('');

  const yearMap = useMemo(() => new Map(academicYears.map((y) => [y.id, y.name])), [academicYears]);
  const semMap = useMemo(() => new Map(semesters.map((s) => [s.id, s.name])), [semesters]);
  const groupMap = useMemo(() => new Map(groups.map((g) => [g.id, g])), [groups]);
  const subjectMap = useMemo(() => new Map(subjects.map((s) => [s.id, s])), [subjects]);

  const educatorOptions = useMemo(
    () =>
      staff.filter(
        (s) =>
          s.active &&
          ['TEACHER', 'LEARNING_TUTOR', 'ACADEMIC_ADMIN', 'HEAD_OF_INSTITUTION'].includes(s.role)
      ),
    [staff]
  );

  const filteredGroupOptions = useMemo(
    () =>
      groups.filter(
        (g) =>
          g.status === 'ACTIVE' &&
          (filters.academicYearId === 'ALL' || g.academicYearId === filters.academicYearId) &&
          (filters.programCode === 'ALL' || g.programCode === filters.programCode)
      ),
    [groups, filters.academicYearId, filters.programCode]
  );

  const filteredSubjectOptions = useMemo(
    () =>
      subjects.filter(
        (s) =>
          s.status === 'ACTIVE' &&
          (filters.programCode === 'ALL' || s.programCode === filters.programCode)
      ),
    [subjects, filters.programCode]
  );

  const filteredSemesterOptions = useMemo(
    () =>
      semesters.filter(
        (s) => filters.academicYearId === 'ALL' || s.academicYearId === filters.academicYearId
      ),
    [semesters, filters.academicYearId]
  );

  const analytics = useMemo(
    () =>
      computeInstitutionalAnalytics(filters, {
        academicYears,
        semesters,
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
      }),
    [
      filters,
      academicYears,
      semesters,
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
    ]
  );

  // Scoped snapshot specifically for Monthly vs Semester Report Generation
  const reportScopedFilters = useMemo<InstitutionalFilters>(() => {
    if (periodScope === 'MONTHLY' && reportMonth) {
      const [yrStr, moStr] = reportMonth.split('-');
      const yr = Number(yrStr);
      const mo = Number(moStr);
      const lastDay = yr && mo ? new Date(yr, mo, 0).getDate() : 31;
      return {
        ...filters,
        startDate: `${reportMonth}-01`,
        endDate: `${reportMonth}-${String(lastDay).padStart(2, '0')}`,
      };
    }
    return {
      ...filters,
      academicYearId: filters.academicYearId !== 'ALL' ? filters.academicYearId : activeYear?.id || 'ALL',
      semesterId: filters.semesterId !== 'ALL' ? filters.semesterId : activeSemester?.id || 'ALL',
    };
  }, [filters, periodScope, reportMonth, activeYear?.id, activeSemester?.id]);

  const reportAnalytics = useMemo(
    () =>
      computeInstitutionalAnalytics(reportScopedFilters, {
        academicYears,
        semesters,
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
      }),
    [
      reportScopedFilters,
      academicYears,
      semesters,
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
    ]
  );

  const institutionalReports = useMemo(
    () => reports.filter((r) => r.type === 'INSTITUTIONAL'),
    [reports]
  );

  const pendingPlansQueue = useMemo(
    () => analytics.lessonPlans.items.filter((p) => p.status === 'SUBMITTED'),
    [analytics.lessonPlans.items]
  );

  const pendingJournalsQueue = useMemo(
    () => analytics.journals.items.filter((j) => j.status === 'SUBMITTED'),
    [analytics.journals.items]
  );

  const filterSummaryText = useMemo(() => {
    const parts = [
      filters.academicYearId === 'ALL' ? 'Semua TA' : `TA ${yearMap.get(filters.academicYearId) || '-'}`,
      filters.semesterId === 'ALL' ? 'Semua Semester' : `Sem. ${semMap.get(filters.semesterId) || '-'}`,
      filters.programCode === 'ALL' ? 'Semua Program' : PROGRAM_LABELS[filters.programCode],
      filters.groupId === 'ALL' ? 'Semua Rombel' : groupMap.get(filters.groupId)?.name || '-',
      filters.teacherId === 'ALL'
        ? 'Semua Pendidik'
        : staff.find((s) => s.uid === filters.teacherId)?.fullName || '-',
      filters.subjectId === 'ALL' ? 'Semua Mapel' : subjectMap.get(filters.subjectId)?.name || '-',
    ];
    if (filters.startDate || filters.endDate) {
      parts.push(`Periode ${filters.startDate || '...'} s.d. ${filters.endDate || '...'}`);
    }
    return parts.join(' · ');
  }, [filters, yearMap, semMap, groupMap, staff, subjectMap]);

  const resetFilters = () => {
    setFilters({
      academicYearId: 'ALL',
      semesterId: 'ALL',
      programCode: 'ALL',
      groupId: 'ALL',
      teacherId: 'ALL',
      subjectId: 'ALL',
      startDate: '',
      endDate: '',
    });
  };

  // Quick Approve RPP / Journal directly from Head Dashboard monitoring
  const handleQuickApprovePlan = async (plan: LessonPlan, decision: 'APPROVED' | 'REVISION') => {
    if (!userProfile || !canManageInstitutional) return;
    try {
      await updateDocument(
        'lesson_plans',
        plan.id,
        {
          status: decision,
          reviewedBy: userProfile.uid,
          reviewNote: decision === 'APPROVED' ? 'Disetujui melalui Dasbor Kepala SKB' : 'Mohon dilengkapi ulang sesuai kurikulum.',
        },
        userProfile.uid
      );
      await createNotification({
        targetUid: plan.teacherId,
        title: decision === 'APPROVED' ? 'RPP Disetujui Kepala SKB' : 'RPP Dikembalikan untuk Revisi',
        message: `RPP "${plan.topic}" telah ${decision === 'APPROVED' ? 'disetujui' : 'dikembalikan untuk revisi'}.`,
        type: decision === 'APPROVED' ? 'SUCCESS' : 'REVISION',
        linkModule: 'lesson-plans',
        createdBy: userProfile.uid,
      });
      await logAudit({
        userId: userProfile.uid,
        userEmail: userProfile.email,
        userRole: userProfile.role,
        action: decision === 'APPROVED' ? 'APPROVE' : 'RETURN',
        recordType: 'lesson_plans',
        recordId: plan.id,
        summary: `${decision === 'APPROVED' ? 'Menyetujui' : 'Mengembalikan'} RPP "${plan.topic}"`,
      });
      showToast(decision === 'APPROVED' ? 'RPP disetujui' : 'RPP dikembalikan untuk revisi', 'success');
    } catch (err) {
      showToast('Gagal memproses tinjauan RPP', 'error', err instanceof Error ? err.message : undefined);
    }
  };

  const handleQuickApproveJournal = async (journal: TeachingJournal, decision: 'APPROVED' | 'REVISION') => {
    if (!userProfile || !canManageInstitutional) return;
    try {
      await updateDocument(
        'teaching_journals',
        journal.id,
        {
          status: decision,
          reviewedBy: userProfile.uid,
          reviewNote: decision === 'APPROVED' ? 'Disahkan melalui Dasbor Kepala SKB' : 'Mohon perbaiki rincian jurnal mengajar.',
        },
        userProfile.uid
      );
      await createNotification({
        targetUid: journal.teacherId,
        title: decision === 'APPROVED' ? 'Jurnal Mengajar Disahkan' : 'Jurnal Perlu Revisi',
        message: `Jurnal "${journal.topic}" (${journal.date}) telah ${decision === 'APPROVED' ? 'disahkan' : 'dikembalikan'}.`,
        type: decision === 'APPROVED' ? 'SUCCESS' : 'REVISION',
        linkModule: 'journals',
        createdBy: userProfile.uid,
      });
      await logAudit({
        userId: userProfile.uid,
        userEmail: userProfile.email,
        userRole: userProfile.role,
        action: decision === 'APPROVED' ? 'APPROVE' : 'RETURN',
        recordType: 'teaching_journals',
        recordId: journal.id,
        summary: `${decision === 'APPROVED' ? 'Mengesahkan' : 'Mengembalikan'} jurnal "${journal.topic}"`,
      });
      showToast(decision === 'APPROVED' ? 'Jurnal disahkan' : 'Jurnal dikembalikan untuk revisi', 'success');
    } catch (err) {
      showToast('Gagal memproses tinjauan jurnal', 'error', err instanceof Error ? err.message : undefined);
    }
  };

  // Dashboard Executive Exports (DOCX, XLSX, PDF)
  const handleExportExecutiveExcel = () => {
    exportExcelWorkbook('Dasbor_Eksekutif_Kepala_SKB_Mitra', [
      {
        name: 'Ringkasan Lembaga',
        rows: [
          { Indikator: 'Cakupan Filter', Nilai: filterSummaryText },
          { Indikator: 'Total Pendidik & Pamong Aktif', Nilai: analytics.totalEducators },
          { Indikator: 'Guru', Nilai: analytics.totalTeachers },
          { Indikator: 'Pamong Belajar', Nilai: analytics.totalTutors },
          { Indikator: 'Peserta Didik Aktif', Nilai: analytics.totalActiveStudents },
          { Indikator: 'Peserta Didik Paket A', Nilai: analytics.studentDistribution.PAKET_A },
          { Indikator: 'Peserta Didik Paket B', Nilai: analytics.studentDistribution.PAKET_B },
          { Indikator: 'Peserta Didik Paket C', Nilai: analytics.studentDistribution.PAKET_C },
          { Indikator: 'Total RPP', Nilai: analytics.lessonPlans.total },
          { Indikator: 'RPP Disetujui', Nilai: analytics.lessonPlans.approved },
          {
            Indikator: 'Persentase Ketuntasan RPP',
            Nilai: analytics.lessonPlans.completionPct !== null ? `${analytics.lessonPlans.completionPct}%` : '-',
          },
          { Indikator: 'Total Jurnal Mengajar', Nilai: analytics.journals.total },
          { Indikator: 'Jurnal Disahkan', Nilai: analytics.journals.approved },
          { Indikator: 'Sesi Presensi Wajib Hadir', Nilai: analytics.attendance.requiredSessions },
          {
            Indikator: 'Persentase Kehadiran',
            Nilai: analytics.attendance.attendancePct !== null ? `${analytics.attendance.attendancePct}%` : '-',
          },
          { Indikator: 'Total Instrumen Asesmen', Nilai: analytics.assessments.totalInstruments },
          {
            Indikator: 'Kelengkapan Pengisian Skor Asesmen',
            Nilai: analytics.assessments.completionPct !== null ? `${analytics.assessments.completionPct}%` : '-',
          },
        ],
      },
      {
        name: 'Aktivitas Pendidik',
        rows: analytics.teacherActivities.map((t, i) => ({
          No: i + 1,
          Nama: t.fullName,
          Peran: t.roleLabel,
          'RPP Total': t.rppTotal,
          'RPP Disetujui': t.rppApproved,
          'Jurnal Total': t.journalsTotal,
          'Jurnal Disahkan': t.journalsApproved,
          'Sesi Presensi': t.attendanceSessions,
          'Instrumen Asesmen': t.assessmentsTotal,
          'Aktivitas Terakhir': t.latestActivityDate,
        })),
      },
      {
        name: 'Perbandingan Rombel',
        rows: analytics.groupComparisons.map((g, i) => ({
          No: i + 1,
          Rombel: g.groupName,
          Program: g.programLabel,
          Fase: g.phaseCode,
          'Wali / Pamong': g.tutorName,
          'Siswa Aktif': g.studentCount,
          'Kehadiran (%)': g.attendancePct ?? '-',
          'RPP Sah / Total': `${g.rppApprovedCount} / ${g.rppCount}`,
          'Jurnal Sah / Total': `${g.journalApprovedCount} / ${g.journalCount}`,
          Asesmen: g.assessmentCount,
          'Rata-rata Nilai Nyata': g.avgFinalScore ?? '-',
          'Ketuntasan KKTP (%)': g.masteryRatePct ?? '-',
        })),
      },
    ]);
    showToast('Rekap eksekutif berhasil diekspor ke Excel', 'success');
  };

  const buildExecutiveDocPayload = () => ({
    filename: 'Laporan_Eksekutif_Kepala_SPNF_SKB',
    title: 'Laporan Eksekutif Pemantauan Pembelajaran Lembaga',
    subtitle: institution?.name || 'SPNF SKB Minahasa Tenggara',
    orientation: 'landscape' as const,
    metadataPairs: [
      ['Cakupan Filter', filterSummaryText],
      ['Tenaga Pendidik', `${analytics.totalEducators} aktif (${analytics.totalTeachers} Guru, ${analytics.totalTutors} Pamong Belajar)`],
      ['Peserta Didik Aktif', `${analytics.totalActiveStudents} siswa (Paket A: ${analytics.studentDistribution.PAKET_A}, Paket B: ${analytics.studentDistribution.PAKET_B}, Paket C: ${analytics.studentDistribution.PAKET_C})`],
      [
        'RPP & Jurnal',
        `RPP Disetujui: ${analytics.lessonPlans.approved}/${analytics.lessonPlans.total} · Jurnal Disahkan: ${analytics.journals.approved}/${analytics.journals.total}`,
      ],
      [
        'Presensi & Asesmen',
        `Kehadiran: ${analytics.attendance.attendancePct !== null ? `${analytics.attendance.attendancePct}%` : 'Belum ada'} · Instrumen Asesmen: ${analytics.assessments.totalInstruments} (${analytics.assessments.recordedScoreEntries} entri nilai)`,
      ],
    ] as Array<[string, string]>,
    sections: [
      {
        heading: 'Ringkasan Aktivitas Pendidik & Perbandingan Rombel',
        body: `Laporan ini dihimpun langsung dari catatan nyata basis data lembaga SIMPEL SKB MITRA. Jumlah pendidik terlacak: ${analytics.teacherActivities.length} orang; rombongan belajar aktif: ${analytics.groupComparisons.length} rombel.`,
      },
    ],
    table: {
      headers: [
        'No',
        'Rombel',
        'Program',
        'Siswa',
        'Hadir (%)',
        'RPP Sah/Tot',
        'Jurnal Sah/Tot',
        'Asesmen',
        'Rata2 Nilai',
        'Tuntas (%)',
      ],
      rows: analytics.groupComparisons.map((g, i) => [
        i + 1,
        g.groupName,
        `${g.programCode.replace('_', ' ')} (${g.phaseCode})`,
        g.studentCount,
        g.attendancePct !== null ? `${g.attendancePct}%` : '-',
        `${g.rppApprovedCount}/${g.rppCount}`,
        `${g.journalApprovedCount}/${g.journalCount}`,
        g.assessmentCount,
        g.avgFinalScore ?? '-',
        g.masteryRatePct !== null ? `${g.masteryRatePct}%` : '-',
      ]),
    },
    signatureLeftLabel: 'Kepala SPNF SKB Minahasa Tenggara',
    signatureRightLabel: 'Disusun Pada Sistem SIMPEL SKB MITRA',
    signatureRightName: userProfile?.fullName || '',
  });

  // Institutional AI Monthly / Semester Report Generation
  const handleGenerateInstitutionalAiDraft = async () => {
    if (!userProfile || !canManageInstitutional) return;

    const periodLabel =
      periodScope === 'MONTHLY'
        ? `Bulan ${reportMonth}`
        : `Semester ${
            filters.semesterId !== 'ALL'
              ? semMap.get(filters.semesterId) || '-'
              : activeSemester?.name || 'Aktif'
          } TA ${
            filters.academicYearId !== 'ALL'
              ? yearMap.get(filters.academicYearId) || '-'
              : activeYear?.name || '-'
          }`;

    const totalActivityCount =
      reportAnalytics.lessonPlans.total +
      reportAnalytics.journals.total +
      reportAnalytics.attendance.totalSessions +
      reportAnalytics.assessments.totalInstruments;

    if (totalActivityCount === 0 && reportAnalytics.totalActiveStudents === 0) {
      showToast(
        'Belum ada catatan data pada periode/filter ini',
        'warning',
        'AI tidak dapat membuat narasi tanpa catatan nyata. Sesuaikan bulan/filter atau catat aktivitas terlebih dahulu.'
      );
      return;
    }

    setAiGenerating(true);
    try {
      const statsPayload = {
        totalActiveStudents: reportAnalytics.totalActiveStudents,
        studentDistributionByProgram: reportAnalytics.studentDistribution,
        totalEducators: reportAnalytics.totalEducators,
        totalTeachers: reportAnalytics.totalTeachers,
        totalTutors: reportAnalytics.totalTutors,
        lessonPlans: {
          total: reportAnalytics.lessonPlans.total,
          draft: reportAnalytics.lessonPlans.draft,
          submitted: reportAnalytics.lessonPlans.submitted,
          revision: reportAnalytics.lessonPlans.revision,
          approved: reportAnalytics.lessonPlans.approved,
          completionPct: reportAnalytics.lessonPlans.completionPct,
        },
        journals: {
          total: reportAnalytics.journals.total,
          draft: reportAnalytics.journals.draft,
          submitted: reportAnalytics.journals.submitted,
          revision: reportAnalytics.journals.revision,
          approved: reportAnalytics.journals.approved,
          submissionPct: reportAnalytics.journals.submissionPct,
          approvalPct: reportAnalytics.journals.approvalPct,
        },
        attendance: {
          totalSessions: reportAnalytics.attendance.totalSessions,
          requiredSessions: reportAnalytics.attendance.requiredSessions,
          present: reportAnalytics.attendance.present,
          sick: reportAnalytics.attendance.sick,
          permission: reportAnalytics.attendance.permission,
          absent: reportAnalytics.attendance.absent,
          other: reportAnalytics.attendance.other,
          attendancePct: reportAnalytics.attendance.attendancePct,
        },
        assessments: {
          totalInstruments: reportAnalytics.assessments.totalInstruments,
          byCategory: reportAnalytics.assessments.byCategory,
          recordedScoreEntries: reportAnalytics.assessments.recordedScoreEntries,
          expectedScoreSlots: reportAnalytics.assessments.expectedScoreSlots,
          completionPct: reportAnalytics.assessments.completionPct,
        },
        teacherActivities: reportAnalytics.teacherActivities.slice(0, 25),
        groupComparisons: reportAnalytics.groupComparisons.slice(0, 20),
      };

      const draft = await generateInstitutionalReportDraft(
        {
          institutionName: institution?.name || 'SPNF SKB Minahasa Tenggara',
          periodScope,
          periodLabel,
          filterSummary: filterSummaryText,
          additionalNotes: reportNotes,
          stats: statsPayload,
        },
        { uid: userProfile.uid, email: userProfile.email, role: userProfile.role }
      );

      setEditingReportId(null);
      setEditingReportStatus('DRAFT');
      setReportTitle(draft.title || `Laporan ${periodScope === 'MONTHLY' ? 'Bulanan' : 'Semester'} - ${periodLabel}`);
      setReportAttendanceSummary(
        reportAnalytics.attendance.attendancePct !== null
          ? `Kehadiran ${reportAnalytics.attendance.attendancePct}% (${reportAnalytics.attendance.present}/${reportAnalytics.attendance.totalEntries} entri wajib hadir)`
          : 'Belum ada data presensi tercatat pada periode ini'
      );
      setReportBody(
        draft.fullEditableDraft ||
          [
            `RINGKASAN EKSEKUTIF\n${draft.executiveSummary}`,
            `RINGKASAN KEGIATAN PEMBELAJARAN (RPP & JURNAL)\n${draft.learningActivitiesSummary}`,
            `ANALISIS PRESENSI & PARTISIPASI WARGA BELAJAR\n${draft.attendanceAndParticipationAnalysis}`,
            `ANALISIS ASESMEN & CAPAIAN KOMPETENSI\n${draft.assessmentAndAchievementAnalysis}`,
            `CATATAN PEMANTAUAN PENDIDIK & PAMONG BELAJAR\n${draft.teacherMonitoringNotes}`,
            `PERBANDINGAN ANTAR ROMBONGAN BELAJAR\n${draft.groupComparisonInsights}`,
            `REKOMENDASI & RENCANA TINDAK LANJUT\n${draft.recommendationsAndActionPlan}`,
          ].join('\n\n')
      );
      showToast('Draf laporan disusun AI dari data nyata', 'success', 'Silakan tinjau & sunting naskah sebelum disimpan dan disahkan.');
    } catch (err) {
      showToast('Gagal menyusun draf laporan AI', 'error', err instanceof Error ? err.message : undefined);
    } finally {
      setAiGenerating(false);
    }
  };

  const handleSaveInstitutionalReport = async (targetStatus: 'DRAFT' | 'SUBMITTED' | 'APPROVED') => {
    if (!userProfile || !canManageInstitutional) return;
    if (!reportTitle.trim() || !reportBody.trim()) {
      showToast('Judul dan isi naskah laporan wajib diisi', 'error');
      return;
    }

    const ayId =
      filters.academicYearId !== 'ALL'
        ? filters.academicYearId
        : activeYear?.id || academicYears[0]?.id || 'ALL';
    const semId =
      filters.semesterId !== 'ALL'
        ? filters.semesterId
        : activeSemester?.id || semesters[0]?.id || 'ALL';

    const progCode: ProgramCode | 'ALL' = filters.programCode === 'ALL' ? 'ALL' : filters.programCode;
    const selectedGrp = filters.groupId !== 'ALL' ? groupMap.get(filters.groupId) : undefined;
    const phaseCode = selectedGrp ? selectedGrp.phaseCode : 'ALL';

    const periodLabel =
      periodScope === 'MONTHLY'
        ? `Bulan ${reportMonth}`
        : `Semester ${semMap.get(semId) || '-'} TA ${yearMap.get(ayId) || '-'}`;

    setSavingReport(true);
    try {
      const payload = {
        type: 'INSTITUTIONAL' as const,
        academicYearId: ayId,
        semesterId: semId,
        programCode: progCode,
        phaseCode,
        groupId: filters.groupId !== 'ALL' ? filters.groupId : '',
        studentId: '',
        studentName: '',
        teacherId: userProfile.uid,
        subjectSummaries: [],
        attendanceSummary: reportAttendanceSummary.slice(0, 500),
        teacherNotes: reportNotes.slice(0, 2000),
        aiCompetencySummary: reportBody.slice(0, 3000),
        title: reportTitle.trim().slice(0, 200),
        periodScope,
        periodLabel: periodLabel.slice(0, 80),
        filterSummary: filterSummaryText.slice(0, 400),
        reportBody: reportBody.slice(0, 12000),
        reviewNote: '',
        approvedBy: targetStatus === 'APPROVED' ? userProfile.uid : '',
        status: targetStatus === 'APPROVED' && !editingReportId ? 'DRAFT' : targetStatus,
      };

      if (editingReportId) {
        await updateDocument('reports', editingReportId, payload, userProfile.uid);
        setEditingReportStatus(targetStatus);
        await logAudit({
          userId: userProfile.uid,
          userEmail: userProfile.email,
          userRole: userProfile.role,
          action: targetStatus === 'APPROVED' ? 'APPROVE' : 'UPDATE',
          recordType: 'reports',
          recordId: editingReportId,
          summary: `${targetStatus === 'APPROVED' ? 'Mengesahkan' : 'Memperbarui'} laporan institusional: ${reportTitle.trim()}`,
        });
        showToast(
          targetStatus === 'APPROVED' ? 'Laporan institusional disahkan' : 'Perubahan draf laporan disimpan',
          'success'
        );
      } else {
        // Always save as editable DRAFT/SUBMITTED first before final approval
        const initialStatus = targetStatus === 'SUBMITTED' ? 'SUBMITTED' : 'DRAFT';
        const newId = await createDocument('reports', { ...payload, status: initialStatus }, userProfile.uid);
        setEditingReportId(newId);
        setEditingReportStatus(initialStatus);
        await logAudit({
          userId: userProfile.uid,
          userEmail: userProfile.email,
          userRole: userProfile.role,
          action: 'CREATE',
          recordType: 'reports',
          recordId: newId,
          summary: `Menyimpan draf laporan institusional: ${reportTitle.trim()}`,
        });
        showToast(
          'Draf laporan berhasil disimpan di Firestore. Silakan sunting atau klik Sahkan Final bila sudah sesuai.',
          'success'
        );
      }
    } catch (err) {
      showToast('Gagal menyimpan laporan institusional', 'error', err instanceof Error ? err.message : undefined);
    } finally {
      setSavingReport(false);
    }
  };

  const handleLoadReportToEditor = (rep: Report) => {
    setEditingReportId(rep.id);
    setEditingReportStatus(rep.status);
    setPeriodScope(rep.periodScope || 'SEMESTER');
    setReportTitle(rep.title || `Laporan Lembaga (${rep.periodLabel || '-'})`);
    setReportAttendanceSummary(rep.attendanceSummary || '');
    setReportNotes(rep.teacherNotes || '');
    setReportBody(rep.reportBody || rep.aiCompetencySummary || '');
    showToast('Laporan dimuat ke editor untuk ditinjau/disunting', 'info');
  };

  const buildInstitutionalReportExport = (rep: Report) => ({
    filename: `${(rep.title || 'Laporan_Lembaga').replace(/[^a-zA-Z0-9_-]+/g, '_')}`,
    title: rep.title || 'Laporan Pembelajaran Lembaga SPNF SKB',
    subtitle: `${rep.periodScope === 'MONTHLY' ? 'Laporan Bulanan' : 'Laporan Akademik Semester'} · ${rep.periodLabel || '-'}`,
    metadataPairs: [
      ['Tahun Pelajaran', yearMap.get(rep.academicYearId) || rep.academicYearId],
      ['Semester', semMap.get(rep.semesterId) || rep.semesterId],
      ['Cakupan Filter', rep.filterSummary || 'Semua Program'],
      ['Ringkasan Presensi', rep.attendanceSummary || '-'],
      ['Status Dokumen', WORKFLOW_STATUS_LABELS[rep.status]],
    ] as Array<[string, string]>,
    sections: [
      {
        heading: 'Naskah Laporan Kelembagaan',
        body: rep.reportBody || rep.aiCompetencySummary || '-',
      },
      ...(rep.teacherNotes
        ? [{ heading: 'Catatan / Arahan Kepala Lembaga', body: rep.teacherNotes }]
        : []),
    ],
    signatureLeftLabel: 'Kepala SPNF SKB Minahasa Tenggara',
    signatureRightLabel: 'Peninjau / Pengesah',
    signatureRightName: userProfile?.fullName || '',
  });

  const handleExportInstitutionalReportExcel = (rep: Report) => {
    exportExcelWorkbook(`${(rep.title || 'Laporan_Lembaga').replace(/[^a-zA-Z0-9_-]+/g, '_')}`, [
      {
        name: 'Metadata & Naskah',
        rows: [
          { Bidang: 'Judul Laporan', Keterangan: rep.title || '-' },
          { Bidang: 'Jenis Periode', Keterangan: rep.periodScope === 'MONTHLY' ? 'Bulanan' : 'Semester' },
          { Bidang: 'Periode', Keterangan: rep.periodLabel || '-' },
          { Bidang: 'Cakupan Filter', Keterangan: rep.filterSummary || '-' },
          { Bidang: 'Ringkasan Kehadiran', Keterangan: rep.attendanceSummary || '-' },
          { Bidang: 'Status', Keterangan: WORKFLOW_STATUS_LABELS[rep.status] },
          { Bidang: 'Catatan Pimpinan', Keterangan: rep.teacherNotes || '-' },
          { Bidang: 'Naskah Laporan', Keterangan: rep.reportBody || rep.aiCompetencySummary || '-' },
        ],
      },
    ]);
  };

  return (
    <div>
      <PageHeader
        title="Dasbor Eksekutif Kepala SPNF SKB"
        description="Pemantauan menyeluruh pendidik, peserta didik, RPP, jurnal, presensi, asesmen, perbandingan rombel, serta laporan bulanan & semester berbasis data nyata."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleExportExecutiveExcel}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-emerald-700 hover:bg-emerald-50"
            >
              <FileSpreadsheet className="h-3.5 w-3.5" />
              Ekspor XLSX
            </button>
            <button
              type="button"
              onClick={() => void exportOfficialDocx(institution, buildExecutiveDocPayload())}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-blue-700 hover:bg-blue-50"
            >
              <Download className="h-3.5 w-3.5" />
              Ekspor DOCX
            </button>
            <button
              type="button"
              onClick={() => void exportOfficialPdf(institution, buildExecutiveDocPayload())}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#17365D] px-3 py-2 text-xs font-semibold text-white hover:bg-[#1e4677]"
            >
              <Download className="h-3.5 w-3.5" />
              Ekspor PDF
            </button>
          </div>
        }
      />

      {/* Comprehensive 7-Dimension Filter Panel */}
      <div className="mb-6 rounded-xl border border-slate-200 bg-white p-4">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs font-semibold text-[#17365D]">
            <Filter className="h-4 w-4" />
            Filter Analitik Lembaga (7 Parameter)
          </div>
          <button
            type="button"
            onClick={resetFilters}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 text-[11px] font-medium text-slate-600 hover:bg-slate-50"
          >
            <RotateCcw className="h-3 w-3" />
            Reset Semua Filter
          </button>
        </div>

        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-8">
          <div>
            <label className="block text-[11px] font-medium text-slate-600">Tahun Pelajaran</label>
            <select
              value={filters.academicYearId}
              onChange={(e) =>
                setFilters((f) => ({
                  ...f,
                  academicYearId: e.target.value,
                  semesterId: 'ALL',
                  groupId: 'ALL',
                }))
              }
              className="mt-1 w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
            >
              <option value="ALL">Semua Tahun</option>
              {academicYears.map((y) => (
                <option key={y.id} value={y.id}>
                  {y.name} {y.isActive ? '(Aktif)' : ''}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-medium text-slate-600">Semester</label>
            <select
              value={filters.semesterId}
              onChange={(e) => setFilters((f) => ({ ...f, semesterId: e.target.value }))}
              className="mt-1 w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
            >
              <option value="ALL">Semua Semester</option>
              {filteredSemesterOptions.map((s) => (
                <option key={s.id} value={s.id}>
                  Semester {s.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-medium text-slate-600">Program Kesetaraan</label>
            <select
              value={filters.programCode}
              onChange={(e) =>
                setFilters((f) => ({
                  ...f,
                  programCode: e.target.value as ProgramCode | 'ALL',
                  groupId: 'ALL',
                  subjectId: 'ALL',
                }))
              }
              className="mt-1 w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
            >
              <option value="ALL">Semua Program</option>
              {Object.entries(PROGRAM_LABELS).map(([k, lbl]) => (
                <option key={k} value={k}>
                  {lbl}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-medium text-slate-600">Rombongan Belajar</label>
            <select
              value={filters.groupId}
              onChange={(e) => setFilters((f) => ({ ...f, groupId: e.target.value }))}
              className="mt-1 w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
            >
              <option value="ALL">Semua Rombel</option>
              {filteredGroupOptions.map((g) => (
                <option key={g.id} value={g.id}>
                  {g.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-medium text-slate-600">Pendidik / Pamong</label>
            <select
              value={filters.teacherId}
              onChange={(e) => setFilters((f) => ({ ...f, teacherId: e.target.value }))}
              className="mt-1 w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
            >
              <option value="ALL">Semua Pendidik</option>
              {educatorOptions.map((ed) => (
                <option key={ed.uid} value={ed.uid}>
                  {ed.fullName}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-medium text-slate-600">Mata Pelajaran</label>
            <select
              value={filters.subjectId}
              onChange={(e) => setFilters((f) => ({ ...f, subjectId: e.target.value }))}
              className="mt-1 w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
            >
              <option value="ALL">Semua Mapel</option>
              {filteredSubjectOptions.map((sub) => (
                <option key={sub.id} value={sub.id}>
                  {sub.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-medium text-slate-600">Tanggal Mulai</label>
            <input
              type="date"
              value={filters.startDate}
              onChange={(e) => setFilters((f) => ({ ...f, startDate: e.target.value }))}
              className="mt-1 w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
            />
          </div>

          <div>
            <label className="block text-[11px] font-medium text-slate-600">Tanggal Akhir</label>
            <input
              type="date"
              value={filters.endDate}
              onChange={(e) => setFilters((f) => ({ ...f, endDate: e.target.value }))}
              className="mt-1 w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
            />
          </div>
        </div>
      </div>

      {/* Executive KPI Strip */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-5">
        <StatCard
          label="Guru & Pamong Belajar"
          value={analytics.totalEducators}
          subtext={`Guru: ${analytics.totalTeachers} · Pamong: ${analytics.totalTutors}`}
          icon={<Users className="h-4 w-4" />}
          accent="teal"
        />
        <StatCard
          label="Peserta Didik Aktif"
          value={analytics.totalActiveStudents}
          subtext={`Total terdaftar: ${analytics.totalAllStudents} siswa`}
          icon={<GraduationCap className="h-4 w-4" />}
          accent="blue"
        />
        <StatCard
          label="Kehadiran Belajar"
          value={analytics.attendance.attendancePct !== null ? `${analytics.attendance.attendancePct}%` : 'Belum ada'}
          subtext={
            analytics.attendance.totalEntries > 0
              ? `${analytics.attendance.present} hadir / ${analytics.attendance.totalEntries} entri`
              : `${analytics.attendance.totalSessions} sesi tercatat`
          }
          icon={<ClipboardCheck className="h-4 w-4" />}
          accent="emerald"
        />
        <StatCard
          label="Ketuntasan RPP"
          value={
            analytics.lessonPlans.completionPct !== null
              ? `${analytics.lessonPlans.completionPct}%`
              : 'Belum ada'
          }
          subtext={`${analytics.lessonPlans.approved} disetujui dari ${analytics.lessonPlans.total} RPP`}
          icon={<BookOpen className="h-4 w-4" />}
          accent="indigo"
        />
        <StatCard
          label="Jurnal & Asesmen"
          value={`${analytics.journals.approved} / ${analytics.journals.total}`}
          subtext={`${analytics.assessments.totalInstruments} asesmen (${analytics.assessments.completionPct ?? 0}% skor)`}
          icon={<Award className="h-4 w-4" />}
          accent="amber"
        />
      </div>

      {/* Sub-navigation Tabs */}
      <div className="my-6 flex flex-wrap gap-1 rounded-xl border border-slate-200 bg-slate-100 p-1 w-fit">
        <button
          type="button"
          onClick={() => setSubTab('overview')}
          className={`inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-xs font-semibold ${
            subTab === 'overview' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
          }`}
        >
          <BarChart3 className="h-3.5 w-3.5" />
          Ikhtisar, Presensi, RPP & Jurnal
        </button>
        <button
          type="button"
          onClick={() => setSubTab('comparisons')}
          className={`inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-xs font-semibold ${
            subTab === 'comparisons' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
          }`}
        >
          <Layers className="h-3.5 w-3.5" />
          Aktivitas Pendidik & Perbandingan Rombel
        </button>
        <button
          type="button"
          onClick={() => setSubTab('reports')}
          className={`inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-xs font-semibold ${
            subTab === 'reports' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
          }`}
        >
          <Sparkles className="h-3.5 w-3.5" />
          Laporan Bulanan & Semester AI ({institutionalReports.length})
        </button>
      </div>

      {/* SUBTAB 1: OVERVIEW, ATTENDANCE, RPP, JOURNAL & ASSESSMENT */}
      {subTab === 'overview' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            {/* Student Distribution by Program */}
            <div className="rounded-xl border border-slate-200 bg-white p-6 lg:col-span-5">
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="text-sm font-semibold text-slate-900">Distribusi Siswa per Program</h2>
                  <p className="mt-0.5 text-xs text-slate-500">Berdasarkan filter rombel & program aktif</p>
                </div>
                <button
                  type="button"
                  onClick={() => onNavigate('students')}
                  className="text-xs font-medium text-[#2563EB] hover:underline"
                >
                  Data Siswa
                </button>
              </div>
              <div className="mt-5 space-y-4">
                {(['PAKET_A', 'PAKET_B', 'PAKET_C'] as const).map((code) => {
                  const count = analytics.studentDistribution[code];
                  const pct =
                    analytics.totalActiveStudents > 0
                      ? Math.round((count / analytics.totalActiveStudents) * 1000) / 10
                      : 0;
                  const barColor =
                    code === 'PAKET_A'
                      ? 'bg-gradient-to-r from-emerald-500 to-teal-400'
                      : code === 'PAKET_B'
                        ? 'bg-gradient-to-r from-blue-600 to-sky-400'
                        : 'bg-gradient-to-r from-indigo-600 to-violet-500';
                  return (
                    <div key={code}>
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-semibold text-slate-700">{PROGRAM_LABELS[code]}</span>
                        <span className="font-mono font-semibold text-slate-900 tabular-nums">
                          {count} siswa ({pct}%)
                        </span>
                      </div>
                      <div className="mt-1.5 h-3 w-full overflow-hidden rounded-full bg-slate-100">
                        <div
                          className={`h-full rounded-full transition-all ${barColor}`}
                          style={{ width: `${Math.min(100, pct)}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Attendance Detailed Statistics */}
            <div className="rounded-xl border border-slate-200 bg-white p-6 lg:col-span-7">
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="text-sm font-semibold text-slate-900">Statistik Presensi Peserta Didik</h2>
                  <p className="mt-0.5 text-xs text-slate-500">
                    {analytics.attendance.requiredSessions} sesi wajib hadir ({analytics.attendance.approvedSessions} sesi sah/final)
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onNavigate('attendance')}
                  className="text-xs font-medium text-[#2563EB] hover:underline"
                >
                  Buka Presensi
                </button>
              </div>

              <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-5">
                {[
                  { label: 'Hadir', count: analytics.attendance.present, cls: 'bg-emerald-50 text-emerald-800 border-emerald-200' },
                  { label: 'Sakit', count: analytics.attendance.sick, cls: 'bg-amber-50 text-amber-800 border-amber-200' },
                  { label: 'Izin', count: analytics.attendance.permission, cls: 'bg-blue-50 text-blue-800 border-blue-200' },
                  { label: 'Alpa', count: analytics.attendance.absent, cls: 'bg-red-50 text-red-800 border-red-200' },
                  { label: 'Lainnya', count: analytics.attendance.other, cls: 'bg-slate-50 text-slate-700 border-slate-200' },
                ].map((box) => (
                  <div key={box.label} className={`rounded-lg border p-3 text-center ${box.cls}`}>
                    <p className="text-[11px] font-medium">{box.label}</p>
                    <p className="mt-1 font-mono text-lg font-bold tabular-nums">{box.count}</p>
                  </div>
                ))}
              </div>

              {analytics.attendance.monthlyTrend.length > 0 && (
                <div className="mt-5 flex h-28 items-end gap-3 border-b border-slate-200 pb-2">
                  {analytics.attendance.monthlyTrend.map((m) => (
                    <div key={m.month} className="flex flex-1 flex-col items-center gap-1">
                      <span className="font-mono text-[10px] font-semibold text-slate-700">{m.pct}%</span>
                      <div className="flex h-16 w-full max-w-[36px] items-end rounded-t bg-slate-100">
                        <div
                          className="w-full rounded-t bg-[#0D9488]"
                          style={{ height: `${Math.max(5, m.pct)}%` }}
                        />
                      </div>
                      <span className="font-mono text-[10px] text-slate-500">{m.month}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Lesson Plan Completion, Journal Monitoring & Assessment Completion */}
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
            {/* Lesson Plan Completion */}
            <div className="rounded-xl border border-slate-200 bg-white p-6">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-semibold text-slate-900">Penyelesaian RPP / Modul Ajar</h2>
                <button
                  type="button"
                  onClick={() => onNavigate('lesson-plans')}
                  className="text-xs font-medium text-[#2563EB] hover:underline"
                >
                  Semua RPP
                </button>
              </div>
              <div className="mt-4 grid grid-cols-2 gap-2.5 text-xs">
                <div className="rounded-lg bg-emerald-50 p-3">
                  <p className="text-emerald-700">Disetujui</p>
                  <p className="mt-1 font-mono text-lg font-bold text-emerald-900">{analytics.lessonPlans.approved}</p>
                </div>
                <div className="rounded-lg bg-blue-50 p-3">
                  <p className="text-blue-700">Menunggu Tinjauan</p>
                  <p className="mt-1 font-mono text-lg font-bold text-blue-900">{analytics.lessonPlans.submitted}</p>
                </div>
                <div className="rounded-lg bg-amber-50 p-3">
                  <p className="text-amber-700">Perlu Revisi</p>
                  <p className="mt-1 font-mono text-lg font-bold text-amber-900">{analytics.lessonPlans.revision}</p>
                </div>
                <div className="rounded-lg bg-slate-100 p-3">
                  <p className="text-slate-600">Draf Pendidik</p>
                  <p className="mt-1 font-mono text-lg font-bold text-slate-800">{analytics.lessonPlans.draft}</p>
                </div>
              </div>
            </div>

            {/* Journal Submission Monitoring */}
            <div className="rounded-xl border border-slate-200 bg-white p-6">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-semibold text-slate-900">Monitoring Pengiriman Jurnal</h2>
                <button
                  type="button"
                  onClick={() => onNavigate('journals')}
                  className="text-xs font-medium text-[#2563EB] hover:underline"
                >
                  Semua Jurnal
                </button>
              </div>
              <div className="mt-4 grid grid-cols-2 gap-2.5 text-xs">
                <div className="rounded-lg bg-emerald-50 p-3">
                  <p className="text-emerald-700">Disahkan</p>
                  <p className="mt-1 font-mono text-lg font-bold text-emerald-900">{analytics.journals.approved}</p>
                </div>
                <div className="rounded-lg bg-blue-50 p-3">
                  <p className="text-blue-700">Diajukan (Antrean)</p>
                  <p className="mt-1 font-mono text-lg font-bold text-blue-900">{analytics.journals.submitted}</p>
                </div>
                <div className="rounded-lg bg-amber-50 p-3">
                  <p className="text-amber-700">Revisi</p>
                  <p className="mt-1 font-mono text-lg font-bold text-amber-900">{analytics.journals.revision}</p>
                </div>
                <div className="rounded-lg bg-slate-100 p-3">
                  <p className="text-slate-600">Draf</p>
                  <p className="mt-1 font-mono text-lg font-bold text-slate-800">{analytics.journals.draft}</p>
                </div>
              </div>
            </div>

            {/* Assessment Completion */}
            <div className="rounded-xl border border-slate-200 bg-white p-6">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-semibold text-slate-900">Kelengkapan Asesmen & Penilaian</h2>
                <button
                  type="button"
                  onClick={() => onNavigate('assessments')}
                  className="text-xs font-medium text-[#2563EB] hover:underline"
                >
                  Buka Asesmen
                </button>
              </div>
              <div className="mt-4 space-y-2 text-xs">
                <div className="flex items-center justify-between rounded-lg bg-slate-50 px-3 py-2">
                  <span>1. Diagnostik Awal</span>
                  <span className="font-mono font-semibold">{analytics.assessments.byCategory.DIAGNOSTIC}</span>
                </div>
                <div className="flex items-center justify-between rounded-lg bg-slate-50 px-3 py-2">
                  <span>2. Asesmen Formatif</span>
                  <span className="font-mono font-semibold">{analytics.assessments.byCategory.FORMATIVE}</span>
                </div>
                <div className="flex items-center justify-between rounded-lg bg-slate-50 px-3 py-2">
                  <span>3. Asesmen Sumatif</span>
                  <span className="font-mono font-semibold">{analytics.assessments.byCategory.SUMMATIVE}</span>
                </div>
                <div className="flex items-center justify-between rounded-lg bg-slate-50 px-3 py-2">
                  <span>4. Penilaian Akhir Semester</span>
                  <span className="font-mono font-semibold">{analytics.assessments.byCategory.END_OF_SEMESTER}</span>
                </div>
                <div className="pt-1 text-[11px] text-slate-500">
                  Pengisian nilai siswa: <strong>{analytics.assessments.recordedScoreEntries}</strong> dari{' '}
                  <strong>{analytics.assessments.expectedScoreSlots}</strong> slot terduga (
                  {analytics.assessments.completionPct !== null ? `${analytics.assessments.completionPct}%` : '-'})
                </div>
              </div>
            </div>
          </div>

          {/* Pending Approvals Queue (RPP & Teaching Journals) */}
          {(pendingPlansQueue.length > 0 || pendingJournalsQueue.length > 0) && (
            <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
              {pendingPlansQueue.length > 0 && (
                <div className="rounded-xl border border-slate-200 bg-white">
                  <div className="border-b border-slate-200 px-5 py-3.5">
                    <h3 className="text-xs font-semibold text-slate-900">
                      Antrean Persetujuan RPP ({pendingPlansQueue.length})
                    </h3>
                  </div>
                  <div className="divide-y divide-slate-100">
                    {pendingPlansQueue.slice(0, 5).map((plan) => (
                      <div key={plan.id} className="flex items-center justify-between gap-3 px-5 py-3">
                        <div className="min-w-0">
                          <p className="truncate text-xs font-semibold text-slate-900">{plan.topic}</p>
                          <p className="truncate text-[11px] text-slate-500">
                            {plan.teacherName} · {subjectMap.get(plan.subjectId)?.name || '-'} ·{' '}
                            {LEARNING_MODE_LABELS[plan.learningMode]}
                          </p>
                        </div>
                        {canManageInstitutional && (
                          <div className="flex shrink-0 items-center gap-1">
                            <button
                              type="button"
                              onClick={() => void handleQuickApprovePlan(plan, 'APPROVED')}
                              className="rounded-lg bg-emerald-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-emerald-700"
                            >
                              Setujui
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleQuickApprovePlan(plan, 'REVISION')}
                              className="rounded-lg border border-amber-300 px-2 py-1 text-[11px] font-medium text-amber-800 hover:bg-amber-50"
                            >
                              Revisi
                            </button>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {pendingJournalsQueue.length > 0 && (
                <div className="rounded-xl border border-slate-200 bg-white">
                  <div className="border-b border-slate-200 px-5 py-3.5">
                    <h3 className="text-xs font-semibold text-slate-900">
                      Antrean Pengesahan Jurnal Mengajar ({pendingJournalsQueue.length})
                    </h3>
                  </div>
                  <div className="divide-y divide-slate-100">
                    {pendingJournalsQueue.slice(0, 5).map((j) => (
                      <div key={j.id} className="flex items-center justify-between gap-3 px-5 py-3">
                        <div className="min-w-0">
                          <p className="truncate text-xs font-semibold text-slate-900">
                            {j.date} · {j.topic}
                          </p>
                          <p className="truncate text-[11px] text-slate-500">
                            {j.teacherName} · {groupMap.get(j.groupId)?.name || '-'}
                          </p>
                        </div>
                        {canManageInstitutional && (
                          <div className="flex shrink-0 items-center gap-1">
                            <button
                              type="button"
                              onClick={() => void handleQuickApproveJournal(j, 'APPROVED')}
                              className="rounded-lg bg-emerald-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-emerald-700"
                            >
                              Sahkan
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleQuickApproveJournal(j, 'REVISION')}
                              className="rounded-lg border border-amber-300 px-2 py-1 text-[11px] font-medium text-amber-800 hover:bg-amber-50"
                            >
                              Revisi
                            </button>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* SUBTAB 2: LEARNING ACTIVITIES BY TEACHER & LEARNING GROUP COMPARISONS */}
      {subTab === 'comparisons' && (
        <div className="space-y-6">
          {/* Teacher / Tutor Activities Table */}
          <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
            <div className="border-b border-slate-200 px-6 py-4">
              <h2 className="text-sm font-semibold text-slate-900">
                Rekap Aktivitas Pembelajaran per Pendidik & Pamong Belajar
              </h2>
              <p className="mt-0.5 text-xs text-slate-500">
                Menampilkan catatan aktual RPP, jurnal, sesi presensi, dan instrumen asesmen sesuai filter aktif
              </p>
            </div>
            {analytics.teacherActivities.length === 0 ? (
              <div className="p-8 text-center text-xs text-slate-500">
                Tidak ada data pendidik/pamong belajar aktif pada filter yang dipilih.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-slate-200 bg-slate-50 text-slate-600">
                    <tr>
                      <th className="px-5 py-3 font-semibold">Nama Pendidik / Pamong</th>
                      <th className="px-4 py-3 font-semibold">Peran</th>
                      <th className="px-4 py-3 text-center font-semibold">RPP (Sah / Total)</th>
                      <th className="px-4 py-3 text-center font-semibold">Jurnal (Sah / Total)</th>
                      <th className="px-4 py-3 text-center font-semibold">Sesi Presensi</th>
                      <th className="px-4 py-3 text-center font-semibold">Instrumen Asesmen</th>
                      <th className="px-5 py-3 font-semibold">Aktivitas Terakhir</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {analytics.teacherActivities.map((t) => (
                      <tr key={t.uid} className="hover:bg-slate-50">
                        <td className="px-5 py-3 font-semibold text-slate-900">{t.fullName}</td>
                        <td className="px-4 py-3 text-slate-600">{t.roleLabel}</td>
                        <td className="px-4 py-3 text-center font-mono tabular-nums">
                          <span className="font-semibold text-emerald-700">{t.rppApproved}</span> / {t.rppTotal}
                        </td>
                        <td className="px-4 py-3 text-center font-mono tabular-nums">
                          <span className="font-semibold text-emerald-700">{t.journalsApproved}</span> / {t.journalsTotal}
                        </td>
                        <td className="px-4 py-3 text-center font-mono tabular-nums">{t.attendanceSessions}</td>
                        <td className="px-4 py-3 text-center font-mono tabular-nums">{t.assessmentsTotal}</td>
                        <td className="px-5 py-3 font-mono text-slate-600">{t.latestActivityDate}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* Learning Group Comparison Table */}
          <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
            <div className="border-b border-slate-200 px-6 py-4">
              <h2 className="text-sm font-semibold text-slate-900">Perbandingan Kinerja Antar Rombongan Belajar</h2>
              <p className="mt-0.5 text-xs text-slate-500">
                Rata-rata nilai & persentase ketuntasan dihitung murni dari nilai asesmen nyata sesuai kebijakan bobot (tanda &quot;-&quot; bila belum ada nilai).
              </p>
            </div>
            {analytics.groupComparisons.length === 0 ? (
              <div className="p-8 text-center text-xs text-slate-500">
                Belum ada rombongan belajar aktif yang sesuai dengan filter.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-slate-200 bg-slate-50 text-slate-600">
                    <tr>
                      <th className="px-5 py-3 font-semibold">Rombongan Belajar</th>
                      <th className="px-4 py-3 font-semibold">Program / Fase</th>
                      <th className="px-4 py-3 font-semibold">Wali / Pamong</th>
                      <th className="px-4 py-3 text-center font-semibold">Siswa</th>
                      <th className="px-4 py-3 text-center font-semibold">Kehadiran</th>
                      <th className="px-4 py-3 text-center font-semibold">RPP Sah</th>
                      <th className="px-4 py-3 text-center font-semibold">Jurnal Sah</th>
                      <th className="px-4 py-3 text-center font-semibold">Asesmen</th>
                      <th className="px-4 py-3 text-center font-semibold">Rata2 Nilai</th>
                      <th className="px-5 py-3 text-center font-semibold">Tuntas KKTP</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {analytics.groupComparisons.map((g) => (
                      <tr key={g.groupId} className="hover:bg-slate-50">
                        <td className="px-5 py-3 font-semibold text-slate-900">{g.groupName}</td>
                        <td className="px-4 py-3 text-slate-600">
                          {g.programCode.replace('_', ' ')} · Fase {g.phaseCode}
                        </td>
                        <td className="px-4 py-3 text-slate-600">{g.tutorName}</td>
                        <td className="px-4 py-3 text-center font-mono font-semibold">{g.studentCount}</td>
                        <td className="px-4 py-3 text-center font-mono">
                          {g.attendancePct !== null ? `${g.attendancePct}%` : '-'}
                        </td>
                        <td className="px-4 py-3 text-center font-mono">
                          {g.rppApprovedCount} / {g.rppCount}
                        </td>
                        <td className="px-4 py-3 text-center font-mono">
                          {g.journalApprovedCount} / {g.journalCount}
                        </td>
                        <td className="px-4 py-3 text-center font-mono">{g.assessmentCount}</td>
                        <td className="px-4 py-3 text-center font-mono font-semibold text-[#17365D]">
                          {g.avgFinalScore !== null ? g.avgFinalScore : '-'}
                        </td>
                        <td className="px-5 py-3 text-center font-mono font-semibold text-emerald-700">
                          {g.masteryRatePct !== null ? `${g.masteryRatePct}%` : '-'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* SUBTAB 3: MONTHLY & SEMESTER INSTITUTIONAL REPORTS (AI DRAFT + EDITABLE + APPROVAL + EXPORTS) */}
      {subTab === 'reports' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            {/* Left: Report Period Selector & Real Data Preview + AI Draft Trigger */}
            <div className="space-y-4 rounded-xl border border-slate-200 bg-white p-6 lg:col-span-5">
              <div className="flex items-center gap-2">
                <Building2 className="h-4 w-4 text-[#17365D]" />
                <h2 className="text-sm font-semibold text-slate-900">
                  Generator Laporan Bulanan & Semester Lembaga
                </h2>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setPeriodScope('MONTHLY')}
                  className={`rounded-lg border px-3 py-2 text-xs font-semibold ${
                    periodScope === 'MONTHLY'
                      ? 'border-[#17365D] bg-[#17365D] text-white'
                      : 'border-slate-200 text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  Laporan Bulanan
                </button>
                <button
                  type="button"
                  onClick={() => setPeriodScope('SEMESTER')}
                  className={`rounded-lg border px-3 py-2 text-xs font-semibold ${
                    periodScope === 'SEMESTER'
                      ? 'border-[#17365D] bg-[#17365D] text-white'
                      : 'border-slate-200 text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  Laporan Semester
                </button>
              </div>

              {periodScope === 'MONTHLY' && (
                <div>
                  <label className="block text-xs font-medium text-slate-700">Pilih Bulan Laporan</label>
                  <input
                    type="month"
                    value={reportMonth}
                    onChange={(e) => setReportMonth(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                  />
                </div>
              )}

              {/* Verified Data Preview Box */}
              <div className="rounded-lg border border-slate-200 bg-slate-50 p-3.5 text-xs">
                <p className="font-semibold text-slate-800">
                  Ringkasan Data Nyata Periode Ini ({periodScope === 'MONTHLY' ? reportMonth : 'Semester Terpilih'}):
                </p>
                <ul className="mt-2 space-y-1 text-[11px] text-slate-600">
                  <li>· Pendidik & Pamong Aktif: <strong>{reportAnalytics.totalEducators}</strong></li>
                  <li>· Peserta Didik Aktif: <strong>{reportAnalytics.totalActiveStudents}</strong></li>
                  <li>
                    · RPP: <strong>{reportAnalytics.lessonPlans.total}</strong> ({reportAnalytics.lessonPlans.approved} disetujui)
                  </li>
                  <li>
                    · Jurnal Mengajar: <strong>{reportAnalytics.journals.total}</strong> ({reportAnalytics.journals.approved} disahkan)
                  </li>
                  <li>
                    · Presensi: <strong>{reportAnalytics.attendance.requiredSessions}</strong> sesi wajib hadir (
                    <strong>
                      {reportAnalytics.attendance.attendancePct !== null
                        ? `${reportAnalytics.attendance.attendancePct}%`
                        : 'Belum ada data'}
                    </strong>
                    )
                  </li>
                  <li>
                    · Asesmen: <strong>{reportAnalytics.assessments.totalInstruments}</strong> instrumen (
                    <strong>{reportAnalytics.assessments.recordedScoreEntries}</strong> entri nilai)
                  </li>
                </ul>
              </div>

              <div className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 p-3 text-[11px] text-amber-900">
                <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
                <span>
                  Gemini AI hanya merangkum angka nyata di atas dan tidak pernah mengarang capaian. Naskah hasil selalu berstatus DRAF untuk disunting sebelum disahkan.
                </span>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700">
                  Arahan / Catatan Kepala Lembaga (Opsional)
                </label>
                <textarea
                  rows={3}
                  value={reportNotes}
                  onChange={(e) => setReportNotes(e.target.value)}
                  placeholder="Contoh: Fokus evaluasi pada peningkatan kehadiran Paket B dan ketuntasan jurnal akhir bulan..."
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                />
              </div>

              <button
                type="button"
                disabled={aiGenerating || !canManageInstitutional}
                onClick={() => void handleGenerateInstitutionalAiDraft()}
                className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-[#0D9488] px-4 py-2.5 text-xs font-semibold text-white hover:bg-[#0f766e] disabled:opacity-60"
              >
                <Sparkles className="h-4 w-4" />
                {aiGenerating
                  ? 'Menyusun Laporan dari Data Nyata...'
                  : `Susun Draf Laporan ${periodScope === 'MONTHLY' ? 'Bulanan' : 'Semester'} (AI)`}
              </button>
            </div>

            {/* Right: Editable Report Editor Before Final Approval */}
            <div className="flex flex-col rounded-xl border border-slate-200 bg-white p-6 lg:col-span-7">
              <div className="mb-4 flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-3">
                <div>
                  <h2 className="text-sm font-semibold text-slate-900">
                    Editor Naskah Laporan (Wajib Dapat Disunting Sebelum Pengesahan)
                  </h2>
                  <p className="text-[11px] text-slate-500">
                    {editingReportId
                      ? `Sedang menyunting dokumen ID ${editingReportId.slice(0, 8)} · Status: ${WORKFLOW_STATUS_LABELS[editingReportStatus]}`
                      : 'Draf baru — simpan sebagai draf sebelum melakukan pengesahan final.'}
                  </p>
                </div>
                {editingReportId && (
                  <StatusText
                    status={editingReportStatus}
                    label={WORKFLOW_STATUS_LABELS[editingReportStatus]}
                  />
                )}
              </div>

              <div className="space-y-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700">Judul Laporan *</label>
                  <input
                    type="text"
                    value={reportTitle}
                    onChange={(e) => setReportTitle(e.target.value)}
                    disabled={editingReportStatus === 'APPROVED'}
                    placeholder="Contoh: Laporan Pembelajaran Bulanan SPNF SKB Minahasa Tenggara"
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs disabled:bg-slate-50"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700">Ringkasan Presensi</label>
                  <input
                    type="text"
                    value={reportAttendanceSummary}
                    onChange={(e) => setReportAttendanceSummary(e.target.value)}
                    disabled={editingReportStatus === 'APPROVED'}
                    placeholder="Otomatis terisi saat menyusun draf AI atau ketik manual"
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs disabled:bg-slate-50"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700">Isi Naskah Laporan *</label>
                  <textarea
                    rows={14}
                    value={reportBody}
                    onChange={(e) => setReportBody(e.target.value)}
                    disabled={editingReportStatus === 'APPROVED'}
                    placeholder="Klik 'Susun Draf Laporan (AI)' di panel kiri atau tulis langsung naskah laporan resmi lembaga di sini..."
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-slate-50/50 p-3 text-xs leading-relaxed text-slate-800 focus:border-[#17365D] focus:bg-white focus:outline-none disabled:bg-slate-100"
                  />
                </div>
              </div>

              <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 pt-4">
                <div className="flex flex-wrap gap-2">
                  {reportBody && (
                    <>
                      <button
                        type="button"
                        onClick={() =>
                          handleExportInstitutionalReportExcel({
                            id: editingReportId || 'draft',
                            type: 'INSTITUTIONAL',
                            academicYearId: filters.academicYearId,
                            semesterId: filters.semesterId,
                            programCode: filters.programCode,
                            phaseCode: 'ALL',
                            groupId: '',
                            studentId: '',
                            studentName: '',
                            teacherId: userProfile?.uid || '',
                            subjectSummaries: [],
                            attendanceSummary: reportAttendanceSummary,
                            teacherNotes: reportNotes,
                            aiCompetencySummary: reportBody.slice(0, 3000),
                            title: reportTitle || 'Draf Laporan Lembaga',
                            periodScope,
                            periodLabel: periodScope === 'MONTHLY' ? reportMonth : 'Semester',
                            filterSummary: filterSummaryText,
                            reportBody,
                            reviewNote: '',
                            approvedBy: '',
                            status: editingReportStatus,
                          })
                        }
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-emerald-700 hover:bg-emerald-50"
                      >
                        <FileSpreadsheet className="h-3.5 w-3.5" />
                        XLSX
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          void exportOfficialDocx(
                            institution,
                            buildInstitutionalReportExport({
                              id: editingReportId || 'draft',
                              type: 'INSTITUTIONAL',
                              academicYearId: filters.academicYearId,
                              semesterId: filters.semesterId,
                              programCode: filters.programCode,
                              phaseCode: 'ALL',
                              groupId: '',
                              studentId: '',
                              studentName: '',
                              teacherId: userProfile?.uid || '',
                              subjectSummaries: [],
                              attendanceSummary: reportAttendanceSummary,
                              teacherNotes: reportNotes,
                              aiCompetencySummary: reportBody.slice(0, 3000),
                              title: reportTitle || 'Draf Laporan Lembaga',
                              periodScope,
                              periodLabel: periodScope === 'MONTHLY' ? reportMonth : 'Semester',
                              filterSummary: filterSummaryText,
                              reportBody,
                              reviewNote: '',
                              approvedBy: '',
                              status: editingReportStatus,
                            })
                          )
                        }
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-blue-700 hover:bg-blue-50"
                      >
                        <Download className="h-3.5 w-3.5" />
                        DOCX
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          void exportOfficialPdf(
                            institution,
                            buildInstitutionalReportExport({
                              id: editingReportId || 'draft',
                              type: 'INSTITUTIONAL',
                              academicYearId: filters.academicYearId,
                              semesterId: filters.semesterId,
                              programCode: filters.programCode,
                              phaseCode: 'ALL',
                              groupId: '',
                              studentId: '',
                              studentName: '',
                              teacherId: userProfile?.uid || '',
                              subjectSummaries: [],
                              attendanceSummary: reportAttendanceSummary,
                              teacherNotes: reportNotes,
                              aiCompetencySummary: reportBody.slice(0, 3000),
                              title: reportTitle || 'Draf Laporan Lembaga',
                              periodScope,
                              periodLabel: periodScope === 'MONTHLY' ? reportMonth : 'Semester',
                              filterSummary: filterSummaryText,
                              reportBody,
                              reviewNote: '',
                              approvedBy: '',
                              status: editingReportStatus,
                            })
                          )
                        }
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-red-700 hover:bg-red-50"
                      >
                        <Download className="h-3.5 w-3.5" />
                        PDF
                      </button>
                    </>
                  )}
                </div>

                {canManageInstitutional && editingReportStatus !== 'APPROVED' && (
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={savingReport}
                      onClick={() => void handleSaveInstitutionalReport('DRAFT')}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-60"
                    >
                      <Save className="h-3.5 w-3.5" />
                      Simpan Draf
                    </button>
                    {editingReportId && (
                      <button
                        type="button"
                        disabled={savingReport}
                        onClick={() => void handleSaveInstitutionalReport('APPROVED')}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-[#17365D] px-4 py-2 text-xs font-semibold text-white hover:bg-[#1e4677] disabled:opacity-60"
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        Sahkan Laporan Final
                      </button>
                    )}
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Saved Institutional Reports Repository */}
          <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
            <div className="border-b border-slate-200 px-6 py-4">
              <h3 className="text-sm font-semibold text-slate-900">
                Arsip Laporan Bulanan & Semester Lembaga ({institutionalReports.length})
              </h3>
            </div>
            {institutionalReports.length === 0 ? (
              <EmptyState
                title="Belum ada laporan institusional tersimpan"
                description="Gunakan generator laporan bulanan atau semester di atas untuk menyusun draf berbasis data nyata, menyuntingnya, dan mengesahkannya."
                icon={<FileText className="h-6 w-6" />}
              />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-slate-200 bg-slate-50 text-slate-600">
                    <tr>
                      <th className="px-5 py-3 font-semibold">Judul Laporan</th>
                      <th className="px-4 py-3 font-semibold">Periode</th>
                      <th className="px-4 py-3 font-semibold">Cakupan</th>
                      <th className="px-4 py-3 font-semibold">Status</th>
                      <th className="px-5 py-3 text-right font-semibold">Aksi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {institutionalReports.map((rep) => (
                      <tr key={rep.id} className="hover:bg-slate-50">
                        <td className="px-5 py-3 font-semibold text-slate-900">
                          {rep.title || 'Laporan Kelembagaan'}
                        </td>
                        <td className="px-4 py-3 text-slate-600">
                          {rep.periodScope === 'MONTHLY' ? 'Bulanan' : 'Semester'} · {rep.periodLabel || '-'}
                        </td>
                        <td className="px-4 py-3 text-slate-500 max-w-xs truncate">
                          {rep.filterSummary || '-'}
                        </td>
                        <td className="px-4 py-3">
                          <StatusText status={rep.status} label={WORKFLOW_STATUS_LABELS[rep.status]} />
                        </td>
                        <td className="px-5 py-3 text-right">
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => {
                                setReviewNoteInput(rep.reviewNote || '');
                                setPreviewReport(rep);
                              }}
                              title="Pratinjau / Tinjau"
                              className="rounded-lg border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-100"
                            >
                              <Eye className="h-3.5 w-3.5" />
                            </button>
                            {rep.status !== 'APPROVED' && canManageInstitutional && (
                              <button
                                type="button"
                                onClick={() => handleLoadReportToEditor(rep)}
                                title="Sunting Draf"
                                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100"
                              >
                                <Edit3 className="h-3 w-3" />
                                Sunting
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => handleExportInstitutionalReportExcel(rep)}
                              className="rounded-lg border border-slate-200 px-2 py-1 text-[11px] font-medium text-emerald-700 hover:bg-emerald-50"
                            >
                              XLSX
                            </button>
                            <button
                              type="button"
                              onClick={() => void exportOfficialDocx(institution, buildInstitutionalReportExport(rep))}
                              className="rounded-lg border border-slate-200 px-2 py-1 text-[11px] font-medium text-blue-700 hover:bg-blue-50"
                            >
                              DOCX
                            </button>
                            <button
                              type="button"
                              onClick={() => void exportOfficialPdf(institution, buildInstitutionalReportExport(rep))}
                              className="rounded-lg border border-slate-200 px-2 py-1 text-[11px] font-medium text-red-700 hover:bg-red-50"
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
        </div>
      )}

      {/* Preview / Approval Modal */}
      {previewReport && (
        <Modal
          open={!!previewReport}
          onClose={() => setPreviewReport(null)}
          title={previewReport.title || 'Pratinjau Laporan Lembaga'}
          size="xl"
        >
          <div className="space-y-4 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-slate-50 p-3">
              <div>
                <p className="font-semibold text-slate-800">
                  {previewReport.periodScope === 'MONTHLY' ? 'Laporan Bulanan' : 'Laporan Semester'} ·{' '}
                  {previewReport.periodLabel || '-'}
                </p>
                <p className="text-[11px] text-slate-500">{previewReport.filterSummary || '-'}</p>
              </div>
              <StatusText
                status={previewReport.status}
                label={WORKFLOW_STATUS_LABELS[previewReport.status]}
              />
            </div>

            <div className="max-h-96 overflow-y-auto whitespace-pre-wrap rounded-lg border border-slate-200 bg-white p-4 leading-relaxed text-slate-800">
              {previewReport.reportBody || previewReport.aiCompetencySummary || '-'}
            </div>

            {previewReport.status !== 'APPROVED' && canManageInstitutional && (
              <div className="space-y-3 border-t border-slate-200 pt-3">
                <div>
                  <label className="block font-medium text-slate-700">Catatan Pengesahan / Revisi</label>
                  <input
                    type="text"
                    value={reviewNoteInput}
                    onChange={(e) => setReviewNoteInput(e.target.value)}
                    placeholder="Tambahkan catatan pengesahan atau arahan revisi..."
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                  />
                </div>
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      handleLoadReportToEditor(previewReport);
                      setPreviewReport(null);
                    }}
                    className="rounded-lg border border-slate-300 px-3.5 py-2 font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    Sunting di Editor
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      if (!userProfile) return;
                      try {
                        await updateDocument(
                          'reports',
                          previewReport.id,
                          {
                            status: 'APPROVED',
                            approvedBy: userProfile.uid,
                            reviewNote: reviewNoteInput.trim(),
                          },
                          userProfile.uid
                        );
                        await logAudit({
                          userId: userProfile.uid,
                          userEmail: userProfile.email,
                          userRole: userProfile.role,
                          action: 'APPROVE',
                          recordType: 'reports',
                          recordId: previewReport.id,
                          summary: `Mengesahkan laporan institusional: ${previewReport.title || previewReport.id}`,
                        });
                        showToast('Laporan institusional disahkan', 'success');
                        setPreviewReport(null);
                      } catch (err) {
                        showToast(
                          'Gagal mengesahkan laporan',
                          'error',
                          err instanceof Error ? err.message : undefined
                        );
                      }
                    }}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-[#1D4ED8] to-[#0D9488] px-4 py-2 font-semibold text-white shadow-sm hover:opacity-95"
                  >
                    <Send className="h-3.5 w-3.5" />
                    Sahkan Laporan Final
                  </button>
                </div>
              </div>
            )}
          </div>
        </Modal>
      )}
    </div>
  );
}
