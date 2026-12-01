import React, { useMemo, useState } from 'react';
import {
  BarChart3,
  CheckCircle2,
  Download,
  Eye,
  FileSpreadsheet,
  FileText,
  Plus,
  Printer,
  RotateCcw,
  Send,
  Sparkles,
} from 'lucide-react';
import { EmptyState, Modal, PageHeader, StatCard, StatusText } from '../../components/UI';
import { useAuth } from '../../contexts/AuthContext';
import { useToast } from '../../contexts/ToastContext';
import { generateCompetencySummary } from '../../services/aiService';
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
  PROGRAM_LABELS,
  WORKFLOW_STATUS_LABELS,
  type AcademicYear,
  type Assessment,
  type AssessmentScore,
  type AttendanceRecord,
  type GradingPolicy,
  type LearningGroup,
  type LessonPlan,
  type ProgramCode,
  type Report,
  type ReportSubjectSummary,
  type Semester,
  type StaffDirectoryEntry,
  type Student,
  type Subject,
  type TeachingJournal,
} from '../../types';

export function ReportsModule({
  reports,
  academicYears,
  semesters,
  groups,
  subjects,
  students,
  staff,
  assessments,
  scores,
  gradingPolicies,
  attendanceRecords,
  lessonPlans,
  journals,
}: {
  reports: Report[];
  academicYears: AcademicYear[];
  semesters: Semester[];
  groups: LearningGroup[];
  subjects: Subject[];
  students: Student[];
  staff: StaffDirectoryEntry[];
  assessments: Assessment[];
  scores: AssessmentScore[];
  gradingPolicies: GradingPolicy[];
  attendanceRecords: AttendanceRecord[];
  lessonPlans: LessonPlan[];
  journals: TeachingJournal[];
}) {
  const { userProfile, institution } = useAuth();
  const { showToast } = useToast();
  const role = userProfile?.role || 'TEACHER';
  const canCreate = ['SUPER_ADMIN', 'ACADEMIC_ADMIN', 'LEARNING_TUTOR', 'TEACHER'].includes(role);
  const canReview = role === 'HEAD_OF_INSTITUTION' || role === 'SUPER_ADMIN';

  const [tab, setTab] = useState<'rapor' | 'monitoring'>('rapor');

  // Rapor builder state
  const activeYear = academicYears.find((y) => y.isActive) || academicYears[0];
  const activeSemester = semesters.find((s) => s.isActive) || semesters[0];

  const [raporModalOpen, setRaporModalOpen] = useState(false);
  const [editingReport, setEditingReport] = useState<Report | null>(null);
  const [viewReport, setViewReport] = useState<Report | null>(null);
  const [reviewNote, setReviewNote] = useState('');
  const [aiLoading, setAiLoading] = useState(false);
  const [saving, setSaving] = useState(false);

  const [raporForm, setRaporForm] = useState({
    academicYearId: activeYear?.id || '',
    semesterId: activeSemester?.id || '',
    groupId: '',
    studentId: '',
    teacherNotes: '',
    aiCompetencySummary: '',
    attendanceSummary: '',
    subjectSummaries: [] as ReportSubjectSummary[],
  });

  // Institutional monitoring filters
  const [monProgFilter, setMonProgFilter] = useState<string>('ALL');
  const [monGroupFilter, setMonGroupFilter] = useState<string>('ALL');
  const [monTeacherFilter, setMonTeacherFilter] = useState<string>('ALL');
  const [monStartDate, setMonStartDate] = useState('');
  const [monEndDate, setMonEndDate] = useState('');

  const groupMap = useMemo(() => new Map(groups.map((g) => [g.id, g])), [groups]);
  const subjectMap = useMemo(() => new Map(subjects.map((s) => [s.id, s])), [subjects]);
  const yearMap = useMemo(() => new Map(academicYears.map((y) => [y.id, y.name])), [academicYears]);
  const semMap = useMemo(() => new Map(semesters.map((s) => [s.id, s.name])), [semesters]);
  const studentReports = useMemo(() => reports.filter((r) => r.type === 'STUDENT_RAPOR'), [reports]);

  const computeStudentReportData = (studentId: string, groupId: string, yearId: string, semesterId?: string) => {
    const grp = groupMap.get(groupId);
    const progCode: ProgramCode = grp?.programCode || 'PAKET_C';
    const policy = gradingPolicies.find((p) => p.academicYearId === yearId && p.programCode === progCode);
    const fWeight = policy?.formativeWeight ?? 40;
    const sWeight = policy?.summativeWeight ?? 35;
    const eWeight = policy ? (policy.endOfSemesterWeight ?? 0) : 25;
    const kktp = policy?.passingGrade ?? 70;

    // Group subjects matching program & phase (or any subject with assessments in this group)
    const groupAssessments = assessments.filter(
      (a) =>
        a.status === 'ACTIVE' &&
        a.groupId === groupId &&
        (!yearId || a.academicYearId === yearId) &&
        (!semesterId || a.semesterId === semesterId)
    );
    const assessedSubjectIds = new Set(groupAssessments.map((a) => a.subjectId));
    const candidateSubjects = subjects.filter(
      (s) =>
        s.status === 'ACTIVE' &&
        ((s.programCode === progCode && (!grp || s.phaseCode === grp.phaseCode)) || assessedSubjectIds.has(s.id))
    );

    const summaries: ReportSubjectSummary[] = candidateSubjects.map((sub) => {
      const subAssessments = groupAssessments.filter((a) => a.subjectId === sub.id);
      const formArr: number[] = [];
      const sumArr: number[] = [];
      const eosArr: number[] = [];

      for (const a of subAssessments) {
        if (a.category === 'DIAGNOSTIC' || !a.countsTowardFinal) continue;
        const sc = scores.find((x) => x.assessmentId === a.id && x.studentId === studentId);
        if (!sc || typeof sc.numericScore !== 'number' || Number.isNaN(sc.numericScore)) continue;
        const normalized = a.maxScore > 0 ? Math.round((sc.numericScore / a.maxScore) * 1000) / 10 : sc.numericScore;
        if (a.category === 'FORMATIVE') formArr.push(normalized);
        else if (a.category === 'SUMMATIVE') sumArr.push(normalized);
        else if (a.category === 'END_OF_SEMESTER') eosArr.push(normalized);
      }

      const avg = (arr: number[]) =>
        arr.length > 0 ? Math.round((arr.reduce((sum, v) => sum + v, 0) / arr.length) * 10) / 10 : null;

      const formativeAvg = avg(formArr);
      const summativeAvg = avg(sumArr);
      const endOfSemesterAvg = avg(eosArr);

      let weightedTotal = 0;
      let totalWeightUsed = 0;
      if (formativeAvg !== null && fWeight > 0) {
        weightedTotal += formativeAvg * fWeight;
        totalWeightUsed += fWeight;
      }
      if (summativeAvg !== null && sWeight > 0) {
        weightedTotal += summativeAvg * sWeight;
        totalWeightUsed += sWeight;
      }
      if (endOfSemesterAvg !== null && eWeight > 0) {
        weightedTotal += endOfSemesterAvg * eWeight;
        totalWeightUsed += eWeight;
      }

      const finalScore: number | null =
        totalWeightUsed > 0 ? Math.round((weightedTotal / totalWeightUsed) * 10) / 10 : null;

      const achieved = finalScore !== null ? finalScore >= kktp : false;
      const desc =
        finalScore === null
          ? 'Belum terdapat data nilai asesmen formatif/sumatif/akhir semester.'
          : achieved
          ? `Mencapai ketuntasan kompetensi (Nilai Akhir ${finalScore}, KKTP ${kktp}).`
          : `Memerlukan pendampingan remedial (Nilai Akhir ${finalScore}, di bawah KKTP ${kktp}).`;

      return {
        subjectId: sub.id,
        subjectName: sub.name,
        formativeAvg,
        summativeAvg,
        endOfSemesterAvg,
        finalScore,
        achieved,
        competencyDesc: desc,
      };
    });

    // Real attendance summary for student
    let present = 0;
    let sick = 0;
    let perm = 0;
    let absent = 0;
    let valid = 0;
    for (const rec of attendanceRecords) {
      if (!rec.requireAttendance || rec.groupId !== groupId) continue;
      const item = rec.records.find((r) => r.studentId === studentId);
      if (!item) continue;
      valid += 1;
      if (item.status === 'PRESENT') present += 1;
      else if (item.status === 'SICK') sick += 1;
      else if (item.status === 'PERMISSION') perm += 1;
      else if (item.status === 'ABSENT') absent += 1;
    }
    const pct = valid > 0 ? Math.round((present / valid) * 1000) / 10 : 0;
    const attText =
      valid > 0
        ? `Hadir ${present} dari ${valid} pertemuan (${pct}%) · Sakit: ${sick}, Izin: ${perm}, Alpa: ${absent}`
        : 'Belum ada data presensi wajib hadir yang tercatat.';

    return { summaries, attText };
  };

  const openNewRapor = () => {
    setEditingReport(null);
    const defaultGroupId = groups.find((g) => g.status === 'ACTIVE')?.id || '';
    const ayId = activeYear?.id || academicYears[0]?.id || '';
    const semId = activeSemester?.id || semesters[0]?.id || '';
    setRaporForm({
      academicYearId: ayId,
      semesterId: semId,
      groupId: defaultGroupId,
      studentId: '',
      teacherNotes: '',
      aiCompetencySummary: '',
      attendanceSummary: '',
      subjectSummaries: [],
    });
    setRaporModalOpen(true);
  };

  const openEditRapor = (rep: Report) => {
    setEditingReport(rep);
    setRaporForm({
      academicYearId: rep.academicYearId,
      semesterId: rep.semesterId,
      groupId: rep.groupId,
      studentId: rep.studentId,
      teacherNotes: rep.teacherNotes || '',
      aiCompetencySummary: rep.aiCompetencySummary || '',
      attendanceSummary: rep.attendanceSummary || '',
      subjectSummaries: rep.subjectSummaries || [],
    });
    setRaporModalOpen(true);
  };

  const handleSelectStudentForRapor = (studentId: string) => {
    const ayId = raporForm.academicYearId || activeYear?.id || '';
    const semId = raporForm.semesterId || activeSemester?.id || '';
    const { summaries, attText } = computeStudentReportData(studentId, raporForm.groupId, ayId, semId);
    setRaporForm((prev) => ({
      ...prev,
      studentId,
      subjectSummaries: summaries,
      attendanceSummary: attText,
    }));
  };

  const handleGenerateAiSummary = async () => {
    if (!userProfile) return;
    const graded = raporForm.subjectSummaries.filter((s) => s.finalScore !== null);
    if (graded.length === 0) {
      showToast(
        'Belum ada nilai asesmen nyata',
        'warning',
        'Input nilai formatif/sumatif/akhir semester pada modul Asesmen & Nilai terlebih dahulu agar AI menyusun narasi berbasis data nyata.'
      );
      return;
    }

    const grp = groupMap.get(raporForm.groupId);
    setAiLoading(true);
    try {
      const res = await generateCompetencySummary(
        {
          program: grp ? PROGRAM_LABELS[grp.programCode] : 'Pendidikan Kesetaraan',
          phase: grp?.phaseCode || 'E',
          subjectSummaries: graded.map((s) => ({
            subjectName: s.subjectName,
            formativeAvg: s.formativeAvg,
            summativeAvg: s.summativeAvg,
            endOfSemesterAvg: s.endOfSemesterAvg ?? null,
            finalScore: s.finalScore,
            achieved: s.achieved,
            note: s.competencyDesc,
          })),
          attendanceText: raporForm.attendanceSummary,
          teacherNotes: raporForm.teacherNotes,
        },
        { uid: userProfile.uid, email: userProfile.email, role: userProfile.role }
      );
      setRaporForm((prev) => ({
        ...prev,
        aiCompetencySummary: `${res.competencyDescription}\n\nRekomendasi Tindak Lanjut:\n${res.followUpRecommendation}`,
      }));
      showToast('Narasi kompetensi disusun oleh Gemini AI', 'success', 'Harap tinjau narasi sebelum menyimpan rapor.');
    } catch (err) {
      showToast('Gagal menyusun deskripsi AI', 'error', err instanceof Error ? err.message : undefined);
    } finally {
      setAiLoading(false);
    }
  };

  const handleSaveRapor = async (targetStatus: 'DRAFT' | 'SUBMITTED') => {
    if (!userProfile || !canCreate) return;
    const ayId = raporForm.academicYearId || activeYear?.id || '';
    const semId = raporForm.semesterId || activeSemester?.id || '';
    const stu = students.find((s) => s.id === raporForm.studentId);
    const grp = groupMap.get(raporForm.groupId);
    if (!ayId || !semId || !stu || !grp) {
      showToast('Tahun Pelajaran, Semester, Rombel, dan Peserta Didik wajib dipilih', 'error');
      return;
    }

    setSaving(true);
    try {
      const payload = {
        type: 'STUDENT_RAPOR' as const,
        academicYearId: ayId,
        semesterId: semId,
        programCode: grp.programCode,
        phaseCode: grp.phaseCode,
        groupId: grp.id,
        studentId: stu.id,
        studentName: stu.fullName,
        teacherId: editingReport?.teacherId || userProfile.uid,
        subjectSummaries: raporForm.subjectSummaries,
        attendanceSummary: raporForm.attendanceSummary,
        teacherNotes: raporForm.teacherNotes.trim(),
        aiCompetencySummary: raporForm.aiCompetencySummary.trim(),
        reviewNote: editingReport?.reviewNote || '',
        approvedBy: editingReport?.approvedBy || '',
        status: targetStatus,
      };

      if (editingReport) {
        await updateDocument('reports', editingReport.id, payload, userProfile.uid);
        await logAudit({
          userId: userProfile.uid,
          userEmail: userProfile.email,
          userRole: userProfile.role,
          action: targetStatus === 'SUBMITTED' ? 'SUBMIT' : 'UPDATE',
          recordType: 'reports',
          recordId: editingReport.id,
          summary: `${targetStatus === 'SUBMITTED' ? 'Mengajukan' : 'Memperbarui'} rapor ${stu.fullName}`,
        });
      } else {
        const id = await createDocument('reports', payload, userProfile.uid);
        await logAudit({
          userId: userProfile.uid,
          userEmail: userProfile.email,
          userRole: userProfile.role,
          action: targetStatus === 'SUBMITTED' ? 'SUBMIT' : 'CREATE',
          recordType: 'reports',
          recordId: id,
          summary: `Membuat rapor ${stu.fullName}`,
        });
      }

      if (targetStatus === 'SUBMITTED') {
        await createNotification({
          targetRole: 'HEAD_OF_INSTITUTION',
          title: 'Pengajuan Rapor Peserta Didik',
          message: `${userProfile.fullName} mengajukan rapor atas nama ${stu.fullName} untuk disahkan.`,
          type: 'INFO',
          linkModule: 'reports',
          createdBy: userProfile.uid,
        });
      }

      showToast(targetStatus === 'SUBMITTED' ? 'Rapor diajukan untuk persetujuan Kepala SKB' : 'Draf rapor disimpan', 'success');
      setRaporModalOpen(false);
    } catch (err) {
      showToast('Gagal menyimpan rapor', 'error', err instanceof Error ? err.message : undefined);
    } finally {
      setSaving(false);
    }
  };

  const handleReviewRapor = async (rep: Report, decision: 'APPROVED' | 'REVISION') => {
    if (!canReview || !userProfile) return;
    if (decision === 'REVISION' && !reviewNote.trim()) {
      showToast('Catatan revisi wajib diisi', 'error');
      return;
    }
    try {
      await updateDocument(
        'reports',
        rep.id,
        {
          status: decision,
          reviewNote: reviewNote.trim(),
          approvedBy: decision === 'APPROVED' ? userProfile.uid : '',
        },
        userProfile.uid
      );
      await createNotification({
        targetUid: rep.teacherId,
        title: decision === 'APPROVED' ? 'Rapor Disetujui' : 'Rapor Perlu Revisi',
        message:
          decision === 'APPROVED'
            ? `Rapor ${rep.studentName} telah disahkan oleh Kepala Lembaga.`
            : `Rapor ${rep.studentName} dikembalikan untuk revisi: ${reviewNote.trim()}`,
        type: decision === 'APPROVED' ? 'SUCCESS' : 'REVISION',
        linkModule: 'reports',
        createdBy: userProfile.uid,
      });
      await logAudit({
        userId: userProfile.uid,
        userEmail: userProfile.email,
        userRole: userProfile.role,
        action: decision === 'APPROVED' ? 'APPROVE' : 'RETURN',
        recordType: 'reports',
        recordId: rep.id,
        summary: `${decision === 'APPROVED' ? 'Mengesahkan' : 'Mengembalikan'} rapor ${rep.studentName}`,
      });
      showToast(decision === 'APPROVED' ? 'Rapor disahkan' : 'Rapor dikembalikan untuk revisi', 'success');
      setViewReport(null);
      setReviewNote('');
    } catch (err) {
      showToast('Gagal memproses tinjauan rapor', 'error', err instanceof Error ? err.message : undefined);
    }
  };

  const buildRaporDocPayload = (rep: Report) => ({
    filename: `Rapor_${rep.studentName.replace(/\s+/g, '_')}`,
    title: 'Laporan Hasil Belajar (Rapor Pendidikan Kesetaraan)',
    subtitle: `${PROGRAM_LABELS[rep.programCode as ProgramCode] || rep.programCode} · Fase ${rep.phaseCode} · TA ${yearMap.get(rep.academicYearId) || '-'} · Semester ${semMap.get(rep.semesterId) || '-'}`,
    metadataPairs: [
      ['Nama Peserta Didik', rep.studentName],
      ['Rombongan Belajar', groupMap.get(rep.groupId)?.name || rep.groupId],
      ['Kehadiran', rep.attendanceSummary || '-'],
      ['Status Dokumen', WORKFLOW_STATUS_LABELS[rep.status]],
    ] as Array<[string, string]>,
    table: {
      headers: ['No', 'Mata Pelajaran', 'Formatif', 'Sumatif', 'PAS', 'Nilai Akhir', 'Ketuntasan', 'Capaian Kompetensi'],
      rows: (rep.subjectSummaries || []).map((s, idx) => [
        idx + 1,
        s.subjectName,
        s.formativeAvg ?? '-',
        s.summativeAvg ?? '-',
        s.endOfSemesterAvg ?? '-',
        s.finalScore ?? '-',
        s.finalScore === null ? 'Belum Ada' : s.achieved ? 'Tuntas' : 'Pendampingan',
        s.competencyDesc || '-',
      ]),
    },
    sections: [
      {
        heading: 'Deskripsi Capaian Kompetensi & Rekomendasi',
        body: rep.aiCompetencySummary || '-',
      },
      {
        heading: 'Catatan Wali Rombel / Pamong Belajar',
        body: rep.teacherNotes || '-',
      },
    ],
    signatureLeftLabel: 'Kepala SPNF SKB Minahasa Tenggara',
    signatureRightLabel: 'Wali Rombel / Pamong Belajar',
    signatureRightName: staff.find((s) => s.uid === rep.teacherId)?.fullName || '',
  });

  const handleExportRaporExcel = (rep: Report) => {
    exportExcelWorkbook(`Rapor_${rep.studentName.replace(/\s+/g, '_')}`, [
      {
        name: 'Nilai Rapor',
        rows: (rep.subjectSummaries || []).map((s, idx) => ({
          No: idx + 1,
          'Nama Peserta Didik': rep.studentName,
          Program: PROGRAM_LABELS[rep.programCode as ProgramCode] || rep.programCode,
          Fase: rep.phaseCode,
          'Mata Pelajaran': s.subjectName,
          Formatif: s.formativeAvg ?? '-',
          Sumatif: s.summativeAvg ?? '-',
          'Akhir Semester (PAS)': s.endOfSemesterAvg ?? '-',
          'Nilai Akhir': s.finalScore ?? '-',
          Ketuntasan: s.finalScore === null ? 'Belum Ada' : s.achieved ? 'Tuntas' : 'Pendampingan',
          'Capaian Kompetensi': s.competencyDesc || '-',
        })),
      },
    ]);
  };

  // TAB 2: INSTITUTIONAL MONITORING DATA (strictly real Firestore aggregations)
  const educatorActivityRows = useMemo(() => {
    const educators = staff.filter(
      (s) =>
        s.active &&
        ['TEACHER', 'LEARNING_TUTOR', 'ACADEMIC_ADMIN', 'HEAD_OF_INSTITUTION'].includes(s.role) &&
        (monTeacherFilter === 'ALL' || s.uid === monTeacherFilter)
    );

    return educators.map((ed) => {
      const edPlans = lessonPlans.filter(
        (p) =>
          p.teacherId === ed.uid &&
          (monProgFilter === 'ALL' || p.programCode === monProgFilter) &&
          (monGroupFilter === 'ALL' || p.groupId === monGroupFilter)
      );
      const edJournals = journals.filter(
        (j) =>
          j.teacherId === ed.uid &&
          (monProgFilter === 'ALL' || j.programCode === monProgFilter) &&
          (monGroupFilter === 'ALL' || j.groupId === monGroupFilter) &&
          (!monStartDate || j.date >= monStartDate) &&
          (!monEndDate || j.date <= monEndDate)
      );
      const edAttendance = attendanceRecords.filter(
        (a) =>
          a.teacherId === ed.uid &&
          (monGroupFilter === 'ALL' || a.groupId === monGroupFilter) &&
          (!monStartDate || a.date >= monStartDate) &&
          (!monEndDate || a.date <= monEndDate)
      );
      const edAssessments = assessments.filter(
        (as) =>
          as.status === 'ACTIVE' &&
          as.teacherId === ed.uid &&
          (monProgFilter === 'ALL' || as.programCode === monProgFilter) &&
          (monGroupFilter === 'ALL' || as.groupId === monGroupFilter)
      );

      return {
        educator: ed,
        plansTotal: edPlans.length,
        plansApproved: edPlans.filter((p) => p.status === 'APPROVED').length,
        journalsTotal: edJournals.length,
        journalsApproved: edJournals.filter((j) => j.status === 'APPROVED').length,
        attendanceSessions: edAttendance.length,
        assessmentsTotal: edAssessments.length,
      };
    });
  }, [
    staff,
    lessonPlans,
    journals,
    attendanceRecords,
    assessments,
    monProgFilter,
    monGroupFilter,
    monTeacherFilter,
    monStartDate,
    monEndDate,
  ]);

  const handleExportMonitoringExcel = () => {
    exportExcelWorkbook('Laporan_Pemantauan_SKB_Minahasa_Tenggara', [
      {
        name: 'Aktivitas Pendidik',
        rows: educatorActivityRows.map((r, i) => ({
          No: i + 1,
          'Nama Pendidik / Pamong': r.educator.fullName,
          Peran: r.educator.role,
          'Total RPP': r.plansTotal,
          'RPP Disetujui': r.plansApproved,
          'Total Jurnal': r.journalsTotal,
          'Jurnal Disetujui': r.journalsApproved,
          'Sesi Presensi': r.attendanceSessions,
          'Instrumen Asesmen': r.assessmentsTotal,
        })),
      },
    ]);
  };

  const handleExportMonitoringPdf = async () => {
    await exportOfficialPdf(institution, {
      filename: 'Laporan_Pemantauan_Pembelajaran_SKB',
      title: 'Laporan Pemantauan & Evaluasi Pembelajaran Lembaga',
      subtitle: `TA ${activeYear?.name || '-'} · Semester ${activeSemester?.name || '-'}`,
      metadataPairs: [
        ['Filter Program', monProgFilter === 'ALL' ? 'Semua Program' : PROGRAM_LABELS[monProgFilter as ProgramCode]],
        ['Rentang Tanggal', monStartDate || monEndDate ? `${monStartDate || '...'} s.d. ${monEndDate || '...'}` : 'Semua Periode'],
      ],
      table: {
        headers: ['No', 'Pendidik / Pamong', 'RPP', 'RPP Disetujui', 'Jurnal', 'Jurnal Sah', 'Presensi', 'Asesmen'],
        rows: educatorActivityRows.map((r, i) => [
          i + 1,
          r.educator.fullName,
          r.plansTotal,
          r.plansApproved,
          r.journalsTotal,
          r.journalsApproved,
          r.attendanceSessions,
          r.assessmentsTotal,
        ]),
      },
      signatureLeftLabel: 'Kepala SPNF SKB Minahasa Tenggara',
      signatureRightLabel: 'Admin Akademik / Operator',
      signatureRightName: userProfile?.fullName,
    });
  };

  const handleExportMonitoringDocx = async () => {
    await exportOfficialDocx(institution, {
      filename: 'Laporan_Pemantauan_Pembelajaran_SKB',
      title: 'Laporan Pemantauan & Evaluasi Pembelajaran Lembaga',
      subtitle: `TA ${activeYear?.name || '-'} · Semester ${activeSemester?.name || '-'}`,
      table: {
        headers: ['No', 'Pendidik / Pamong', 'RPP', 'RPP Sah', 'Jurnal', 'Jurnal Sah', 'Presensi', 'Asesmen'],
        rows: educatorActivityRows.map((r, i) => [
          i + 1,
          r.educator.fullName,
          r.plansTotal,
          r.plansApproved,
          r.journalsTotal,
          r.journalsApproved,
          r.attendanceSessions,
          r.assessmentsTotal,
        ]),
      },
      signatureLeftLabel: 'Kepala SPNF SKB Minahasa Tenggara',
    });
  };

  return (
    <div>
      <PageHeader
        title="Rapor & Pusat Laporan Lembaga"
        description="Penyusunan rapor hasil belajar peserta didik dengan alur persetujuan Kepala Lembaga serta laporan pemantauan institusional."
        actions={
          tab === 'rapor' &&
          canCreate && (
            <button
              type="button"
              onClick={openNewRapor}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#17365D] px-4 py-2 text-xs font-semibold text-white hover:bg-[#1e4677]"
            >
              <Plus className="h-4 w-4" />
              Susun Rapor Siswa
            </button>
          )
        }
      />

      {/* Tabs */}
      <div className="mb-5 flex flex-wrap gap-1 rounded-xl border border-slate-200 bg-slate-100 p-1 w-fit">
        <button
          type="button"
          onClick={() => setTab('rapor')}
          className={`rounded-lg px-4 py-2 text-xs font-semibold ${
            tab === 'rapor' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
          }`}
        >
          Rapor Peserta Didik ({studentReports.length})
        </button>
        <button
          type="button"
          onClick={() => setTab('monitoring')}
          className={`inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-xs font-semibold ${
            tab === 'monitoring' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
          }`}
        >
          <BarChart3 className="h-3.5 w-3.5" />
          Pemantauan & Laporan Lembaga
        </button>
      </div>

      {/* TAB 1: STUDENT RAPOR */}
      {tab === 'rapor' && (
        <div>
          {studentReports.length === 0 ? (
            <EmptyState
              title="Belum ada rapor tersusun"
              description="Susun rapor peserta didik dengan rekap nilai formatif/sumatif nyata, kehadiran otomatis, dan draf narasi kompetensi AI."
              icon={<FileText className="h-6 w-6" />}
              action={
                canCreate && (
                  <button
                    type="button"
                    onClick={openNewRapor}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-[#17365D] px-4 py-2 text-xs font-semibold text-white"
                  >
                    <Plus className="h-4 w-4" />
                    Susun Rapor Pertama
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
                      <th className="px-5 py-3 font-semibold">Peserta Didik</th>
                      <th className="px-4 py-3 font-semibold">Program / Rombel</th>
                      <th className="px-4 py-3 font-semibold">Tahun / Semester</th>
                      <th className="px-4 py-3 font-semibold">Status</th>
                      <th className="px-5 py-3 text-right font-semibold">Aksi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {studentReports.map((rep) => {
                      const editable =
                        (rep.teacherId === userProfile?.uid || role === 'SUPER_ADMIN') &&
                        (rep.status === 'DRAFT' || rep.status === 'REVISION');
                      return (
                        <tr key={rep.id} className="hover:bg-slate-50">
                          <td className="px-5 py-3 font-semibold text-slate-900">{rep.studentName}</td>
                          <td className="px-4 py-3 text-slate-700">
                            {rep.programCode.replace('_', ' ')} Fase {rep.phaseCode} ·{' '}
                            {groupMap.get(rep.groupId)?.name || rep.groupId}
                          </td>
                          <td className="px-4 py-3 text-slate-600">
                            {yearMap.get(rep.academicYearId) || '-'} · {semMap.get(rep.semesterId) || '-'}
                          </td>
                          <td className="px-4 py-3">
                            <StatusText status={rep.status} label={WORKFLOW_STATUS_LABELS[rep.status]} />
                          </td>
                          <td className="px-5 py-3 text-right">
                            <div className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => {
                                  setReviewNote(rep.reviewNote || '');
                                  setViewReport(rep);
                                }}
                                title="Lihat / Tinjau"
                                className="rounded-lg border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-100"
                              >
                                <Eye className="h-3.5 w-3.5" />
                              </button>
                              {editable && (
                                <button
                                  type="button"
                                  onClick={() => openEditRapor(rep)}
                                  className="rounded-lg border border-slate-200 px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100"
                                >
                                  Edit
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => handleExportRaporExcel(rep)}
                                className="rounded-lg border border-slate-200 px-2 py-1 text-[11px] font-medium text-emerald-700 hover:bg-emerald-50"
                              >
                                XLSX
                              </button>
                              <button
                                type="button"
                                onClick={() => void exportOfficialDocx(institution, buildRaporDocPayload(rep))}
                                className="rounded-lg border border-slate-200 px-2 py-1 text-[11px] font-medium text-blue-700 hover:bg-blue-50"
                              >
                                DOCX
                              </button>
                              <button
                                type="button"
                                onClick={() => void exportOfficialPdf(institution, buildRaporDocPayload(rep))}
                                className="rounded-lg border border-slate-200 px-2 py-1 text-[11px] font-medium text-red-700 hover:bg-red-50"
                              >
                                PDF
                              </button>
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

      {/* TAB 2: INSTITUTIONAL MONITORING */}
      {tab === 'monitoring' && (
        <div>
          <div className="mb-5 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <StatCard label="Total RPP Tersusun" value={lessonPlans.length} subtext={`${lessonPlans.filter((p) => p.status === 'APPROVED').length} disetujui`} />
            <StatCard label="Jurnal Mengajar" value={journals.length} subtext={`${journals.filter((j) => j.status === 'APPROVED').length} disahkan`} />
            <StatCard label="Sesi Presensi" value={attendanceRecords.length} subtext="Rekaman harian tercatat" />
            <StatCard label="Instrumen Asesmen" value={assessments.filter((a) => a.status === 'ACTIVE').length} subtext={`${scores.length} entri nilai siswa`} />
          </div>

          <div className="mb-4 flex flex-wrap items-end justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4">
            <div className="grid flex-1 grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-5">
              <select
                value={monProgFilter}
                onChange={(e) => setMonProgFilter(e.target.value)}
                className="rounded-lg border border-slate-300 px-2.5 py-2 text-xs"
              >
                <option value="ALL">Semua Program</option>
                <option value="PAKET_A">Paket A</option>
                <option value="PAKET_B">Paket B</option>
                <option value="PAKET_C">Paket C</option>
              </select>
              <select
                value={monGroupFilter}
                onChange={(e) => setMonGroupFilter(e.target.value)}
                className="rounded-lg border border-slate-300 px-2.5 py-2 text-xs"
              >
                <option value="ALL">Semua Rombel</option>
                {groups.filter((g) => g.status === 'ACTIVE').map((g) => (
                  <option key={g.id} value={g.id}>{g.name}</option>
                ))}
              </select>
              <select
                value={monTeacherFilter}
                onChange={(e) => setMonTeacherFilter(e.target.value)}
                className="rounded-lg border border-slate-300 px-2.5 py-2 text-xs"
              >
                <option value="ALL">Semua Pendidik</option>
                {staff.filter((s) => s.active).map((s) => (
                  <option key={s.uid} value={s.uid}>{s.fullName}</option>
                ))}
              </select>
              <input
                type="date"
                value={monStartDate}
                onChange={(e) => setMonStartDate(e.target.value)}
                title="Tanggal Mulai"
                className="rounded-lg border border-slate-300 px-2.5 py-2 text-xs"
              />
              <input
                type="date"
                value={monEndDate}
                onChange={(e) => setMonEndDate(e.target.value)}
                title="Tanggal Akhir"
                className="rounded-lg border border-slate-300 px-2.5 py-2 text-xs"
              />
            </div>

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={handleExportMonitoringExcel}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                <FileSpreadsheet className="h-3.5 w-3.5 text-emerald-700" />
                Excel
              </button>
              <button
                type="button"
                onClick={() => void handleExportMonitoringDocx()}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-blue-700 hover:bg-blue-50"
              >
                <Download className="h-3.5 w-3.5" />
                DOCX
              </button>
              <button
                type="button"
                onClick={() => void handleExportMonitoringPdf()}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-red-700 hover:bg-red-50"
              >
                <Download className="h-3.5 w-3.5" />
                PDF
              </button>
            </div>
          </div>

          <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-200 bg-slate-50 text-slate-600">
                  <tr>
                    <th className="px-5 py-3 font-semibold">Pendidik / Pamong Belajar</th>
                    <th className="px-4 py-3 text-right font-semibold">Total RPP</th>
                    <th className="px-4 py-3 text-right font-semibold">RPP Disetujui</th>
                    <th className="px-4 py-3 text-right font-semibold">Total Jurnal</th>
                    <th className="px-4 py-3 text-right font-semibold">Jurnal Disetujui</th>
                    <th className="px-4 py-3 text-right font-semibold">Sesi Presensi</th>
                    <th className="px-5 py-3 text-right font-semibold">Asesmen</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {educatorActivityRows.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="px-5 py-8 text-center text-slate-500">
                        Belum ada data aktivitas pendidik sesuai filter.
                      </td>
                    </tr>
                  ) : (
                    educatorActivityRows.map((row) => (
                      <tr key={row.educator.uid} className="hover:bg-slate-50">
                        <td className="px-5 py-3">
                          <p className="font-semibold text-slate-900">{row.educator.fullName}</p>
                          <p className="text-[11px] text-slate-500">{row.educator.role}</p>
                        </td>
                        <td className="px-4 py-3 text-right font-mono tabular-nums">{row.plansTotal}</td>
                        <td className="px-4 py-3 text-right font-mono text-emerald-700 tabular-nums">{row.plansApproved}</td>
                        <td className="px-4 py-3 text-right font-mono tabular-nums">{row.journalsTotal}</td>
                        <td className="px-4 py-3 text-right font-mono text-emerald-700 tabular-nums">{row.journalsApproved}</td>
                        <td className="px-4 py-3 text-right font-mono tabular-nums">{row.attendanceSessions}</td>
                        <td className="px-5 py-3 text-right font-mono tabular-nums">{row.assessmentsTotal}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* CREATE / EDIT RAPOR MODAL */}
      <Modal
        open={raporModalOpen}
        onClose={() => setRaporModalOpen(false)}
        title={editingReport ? `Ubah Rapor: ${editingReport.studentName}` : 'Susun Rapor Peserta Didik'}
        subtitle="Nilai dihitung otomatis dari skor formatif dan sumatif nyata. Asesmen diagnostik dikecualikan."
        size="2xl"
      >
        <div className="space-y-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-medium text-slate-700">Rombongan Belajar *</label>
              <select
                disabled={Boolean(editingReport)}
                value={raporForm.groupId}
                onChange={(e) =>
                  setRaporForm({
                    ...raporForm,
                    groupId: e.target.value,
                    studentId: '',
                    subjectSummaries: [],
                    attendanceSummary: '',
                  })
                }
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              >
                <option value="">-- Pilih Rombel --</option>
                {groups.filter((g) => g.status === 'ACTIVE').map((g) => (
                  <option key={g.id} value={g.id}>{g.name}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700">Peserta Didik *</label>
              <select
                disabled={Boolean(editingReport) || !raporForm.groupId}
                value={raporForm.studentId}
                onChange={(e) => handleSelectStudentForRapor(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              >
                <option value="">-- Pilih Peserta Didik --</option>
                {students
                  .filter((s) => s.status === 'ACTIVE' && s.groupId === raporForm.groupId)
                  .map((s) => (
                    <option key={s.id} value={s.id}>{s.fullName} ({s.nis})</option>
                  ))}
              </select>
            </div>
          </div>

          {raporForm.studentId && (
            <>
              <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs text-slate-700">
                <strong>Rekap Kehadiran:</strong> {raporForm.attendanceSummary}
              </div>

              <div className="overflow-x-auto rounded-lg border border-slate-200">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-slate-200 bg-slate-50 text-slate-600">
                    <tr>
                      <th className="px-3 py-2 font-semibold">Mata Pelajaran</th>
                      <th className="px-3 py-2 text-right font-semibold">Formatif</th>
                      <th className="px-3 py-2 text-right font-semibold">Sumatif</th>
                      <th className="px-3 py-2 text-right font-semibold">PAS</th>
                      <th className="px-3 py-2 text-right font-semibold">Akhir</th>
                      <th className="px-3 py-2 font-semibold">Deskripsi Capaian</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {raporForm.subjectSummaries.map((sub, idx) => (
                      <tr key={sub.subjectId}>
                        <td className="px-3 py-2 font-medium text-slate-900">{sub.subjectName}</td>
                        <td className="px-3 py-2 text-right font-mono tabular-nums">{sub.formativeAvg ?? '-'}</td>
                        <td className="px-3 py-2 text-right font-mono tabular-nums">{sub.summativeAvg ?? '-'}</td>
                        <td className="px-3 py-2 text-right font-mono tabular-nums">{sub.endOfSemesterAvg ?? '-'}</td>
                        <td className="px-3 py-2 text-right font-mono font-semibold tabular-nums">{sub.finalScore ?? '-'}</td>
                        <td className="px-3 py-2">
                          <input
                            type="text"
                            value={sub.competencyDesc}
                            onChange={(e) => {
                              const val = e.target.value;
                              setRaporForm((prev) => ({
                                ...prev,
                                subjectSummaries: prev.subjectSummaries.map((item, i) =>
                                  i === idx ? { ...item, competencyDesc: val } : item
                                ),
                              }));
                            }}
                            className="w-full rounded border border-slate-300 px-2 py-1 text-xs"
                          />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="flex items-center justify-between rounded-lg border border-teal-200 bg-teal-50/60 px-4 py-2.5">
                <span className="text-xs text-teal-900">
                  Susun narasi deskripsi kompetensi & rekomendasi berdasarkan data nilai nyata di atas (tanpa PII):
                </span>
                <button
                  type="button"
                  disabled={aiLoading}
                  onClick={() => void handleGenerateAiSummary()}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#0D9488] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#0f766e] disabled:opacity-60 whitespace-nowrap"
                >
                  <Sparkles className="h-3.5 w-3.5" />
                  {aiLoading ? 'Menyusun...' : 'Susun Narasi AI'}
                </button>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700">Narasi Capaian Kompetensi & Rekomendasi</label>
                <textarea
                  rows={4}
                  value={raporForm.aiCompetencySummary}
                  onChange={(e) => setRaporForm({ ...raporForm, aiCompetencySummary: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700">Catatan Wali Rombel / Pamong Belajar</label>
                <textarea
                  rows={2}
                  value={raporForm.teacherNotes}
                  onChange={(e) => setRaporForm({ ...raporForm, teacherNotes: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
            </>
          )}

          <div className="flex flex-wrap justify-end gap-2 border-t border-slate-200 pt-4">
            <button
              type="button"
              onClick={() => setRaporModalOpen(false)}
              className="rounded-lg border border-slate-200 px-4 py-2 text-sm"
            >
              Batal
            </button>
            <button
              type="button"
              disabled={saving || !raporForm.studentId}
              onClick={() => void handleSaveRapor('DRAFT')}
              className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-800 hover:bg-slate-50 disabled:opacity-50"
            >
              Simpan Draf
            </button>
            <button
              type="button"
              disabled={saving || !raporForm.studentId}
              onClick={() => void handleSaveRapor('SUBMITTED')}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#17365D] px-4 py-2 text-sm font-semibold text-white hover:bg-[#1e4677] disabled:opacity-50"
            >
              <Send className="h-3.5 w-3.5" />
              Ajukan ke Kepala Lembaga
            </button>
          </div>
        </div>
      </Modal>

      {/* VIEW / REVIEW RAPOR MODAL */}
      <Modal
        open={Boolean(viewReport)}
        onClose={() => setViewReport(null)}
        title={viewReport ? `Rapor Peserta Didik: ${viewReport.studentName}` : 'Detail Rapor'}
        subtitle={
          viewReport
            ? `${PROGRAM_LABELS[viewReport.programCode as ProgramCode] || viewReport.programCode} Fase ${viewReport.phaseCode} · ${groupMap.get(viewReport.groupId)?.name || ''}`
            : undefined
        }
        size="xl"
      >
        {viewReport && (
          <div className="space-y-4 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-slate-50 p-3">
              <StatusText status={viewReport.status} label={WORKFLOW_STATUS_LABELS[viewReport.status]} />
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="inline-flex items-center gap-1 rounded border border-slate-200 bg-white px-2.5 py-1.5 font-medium"
                >
                  <Printer className="h-3.5 w-3.5" />
                  Cetak
                </button>
                <button
                  type="button"
                  onClick={() => handleExportRaporExcel(viewReport)}
                  className="inline-flex items-center gap-1 rounded border border-slate-200 bg-white px-2.5 py-1.5 font-medium text-emerald-700"
                >
                  <FileSpreadsheet className="h-3.5 w-3.5" />
                  Excel (.xlsx)
                </button>
                <button
                  type="button"
                  onClick={() => void exportOfficialDocx(institution, buildRaporDocPayload(viewReport))}
                  className="inline-flex items-center gap-1 rounded border border-slate-200 bg-white px-2.5 py-1.5 font-medium text-blue-700"
                >
                  <Download className="h-3.5 w-3.5" />
                  Word (.docx)
                </button>
                <button
                  type="button"
                  onClick={() => void exportOfficialPdf(institution, buildRaporDocPayload(viewReport))}
                  className="inline-flex items-center gap-1 rounded border border-slate-200 bg-white px-2.5 py-1.5 font-medium text-red-700"
                >
                  <Download className="h-3.5 w-3.5" />
                  PDF
                </button>
              </div>
            </div>

            {viewReport.reviewNote && (
              <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-amber-900">
                <strong>Catatan Peninjau:</strong> {viewReport.reviewNote}
              </div>
            )}

            <p className="text-slate-700">
              <strong>Kehadiran:</strong> {viewReport.attendanceSummary || '-'}
            </p>

            <div className="overflow-x-auto rounded-lg border border-slate-200">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-200 bg-slate-50">
                  <tr>
                    <th className="px-3 py-2 font-semibold">Mata Pelajaran</th>
                    <th className="px-3 py-2 text-right font-semibold">Formatif</th>
                    <th className="px-3 py-2 text-right font-semibold">Sumatif</th>
                    <th className="px-3 py-2 text-right font-semibold">PAS</th>
                    <th className="px-3 py-2 text-right font-semibold">Nilai Akhir</th>
                    <th className="px-3 py-2 font-semibold">Keterangan</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {(viewReport.subjectSummaries || []).map((s) => (
                    <tr key={s.subjectId}>
                      <td className="px-3 py-2 font-medium text-slate-900">{s.subjectName}</td>
                      <td className="px-3 py-2 text-right font-mono tabular-nums">{s.formativeAvg ?? '-'}</td>
                      <td className="px-3 py-2 text-right font-mono tabular-nums">{s.summativeAvg ?? '-'}</td>
                      <td className="px-3 py-2 text-right font-mono tabular-nums">{s.endOfSemesterAvg ?? '-'}</td>
                      <td className="px-3 py-2 text-right font-mono font-semibold tabular-nums">{s.finalScore ?? '-'}</td>
                      <td className="px-3 py-2 text-slate-600">{s.competencyDesc}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div>
              <h4 className="font-semibold text-slate-900">Deskripsi Capaian Kompetensi</h4>
              <p className="mt-1 whitespace-pre-wrap text-slate-700">{viewReport.aiCompetencySummary || '-'}</p>
            </div>
            <div>
              <h4 className="font-semibold text-slate-900">Catatan Pendidik / Pamong</h4>
              <p className="mt-1 whitespace-pre-wrap text-slate-700">{viewReport.teacherNotes || '-'}</p>
            </div>

            {canReview && (viewReport.status === 'SUBMITTED' || viewReport.status === 'REVISION') && (
              <div className="border-t border-slate-200 pt-4">
                <label className="block text-xs font-medium text-slate-700">
                  Catatan Persetujuan / Revisi Kepala SPNF SKB
                </label>
                <textarea
                  rows={2}
                  value={reviewNote}
                  onChange={(e) => setReviewNote(e.target.value)}
                  placeholder="Wajib diisi jika mengembalikan untuk revisi..."
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                />
                <div className="mt-3 flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => void handleReviewRapor(viewReport, 'REVISION')}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-amber-300 bg-amber-50 px-3.5 py-2 text-xs font-semibold text-amber-800 hover:bg-amber-100"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    Kembalikan untuk Revisi
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleReviewRapor(viewReport, 'APPROVED')}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-800"
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    Sahkan Rapor
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
      </Modal>
    </div>
  );
}
