import React, { useMemo, useState } from 'react';
import {
  Copy,
  Database,
  Download,
  FileSpreadsheet,
  FileText,
  Save,
  Send,
  ShieldAlert,
  Sparkles,
} from 'lucide-react';
import { PageHeader } from '../../components/UI';
import { useAuth } from '../../contexts/AuthContext';
import { useToast } from '../../contexts/ToastContext';
import {
  askEducationalAssistant,
  generateInstitutionalReportDraft,
} from '../../services/aiService';
import {
  exportExcelWorkbook,
  exportOfficialDocx,
  exportOfficialPdf,
} from '../../services/documentExportService';
import { createDocument, logAudit } from '../../services/firestoreService';
import {
  PROGRAM_LABELS,
  PROGRAM_PHASES,
  type AcademicYear,
  type Assessment,
  type AssessmentScore,
  type AttendanceRecord,
  type CurriculumReference,
  type GradingPolicy,
  type LearningGroup,
  type LessonPlan,
  type PhaseCode,
  type ProgramCode,
  type Schedule,
  type Semester,
  type StaffDirectoryEntry,
  type Student,
  type Subject,
  type TeachingJournal,
} from '../../types';
import { computeInstitutionalAnalytics } from '../../utils/institutionalAnalytics';

interface TaskPreset {
  key: string;
  label: string;
  requiresRealData: boolean;
  supportsReportSave?: 'MONTHLY' | 'SEMESTER';
  placeholder: string;
  defaultInstruction: string;
}

const TASK_PRESETS: TaskPreset[] = [
  {
    key: 'RPP_MENDALAM',
    label: '1. Susun Draf Rencana Pembelajaran (RPP / Modul Ajar)',
    requiresRealData: false,
    placeholder:
      'Sebutkan topik, durasi, mode (Tatap Muka/Tutorial/Mandiri), dan muat Referensi Kurikulum (CP/TP) di atas.',
    defaultInstruction:
      'Susun draf RPP/Modul Ajar lengkap berbasis Pembelajaran Mendalam (Berkesadaran, Bermakna, Menggembirakan) sesuai CP/TP terlampir tanpa mengarang CP baru.',
  },
  {
    key: 'JURNAL_MENGAJAR',
    label: '2. Susun / Rapikan Draf Jurnal Mengajar Harian',
    requiresRealData: false,
    placeholder:
      'Tuliskan ringkasan kegiatan belajar & kendala di kelas, atau muat konteks jadwal & presensi nyata.',
    defaultInstruction:
      'Susun redaksi Jurnal Mengajar Harian formal yang rapi mencakup kegiatan terlaksana, capaian, kendala, tindak lanjut, dan refleksi sesuai catatan nyata.',
  },
  {
    key: 'INSTRUMEN_ASESMEN',
    label: '3. Susun Instrumen Asesmen & Kunci Jawaban',
    requiresRealData: false,
    placeholder:
      'Sebutkan jenis asesmen (Diagnostik/Formatif/Sumatif/Akhir Semester), jumlah soal, tipe soal, dan topik.',
    defaultInstruction:
      'Susun draf instrumen asesmen beserta kunci jawaban terstruktur yang selaras dengan TP dan konteks pendidikan kesetaraan.',
  },
  {
    key: 'RUBRIK_PENILAIAN',
    label: '4. Susun Rubrik Penilaian Ketercapaian Kompetensi',
    requiresRealData: false,
    placeholder:
      'Sebutkan tugas/proyek/praktik keterampilan yang dinilai beserta aspek penilaian yang diinginkan.',
    defaultInstruction:
      'Susun rubrik penilaian 4 tingkat (Perlu Bimbingan, Cukup, Baik, Sangat Baik) beserta indikator skor terukur.',
  },
  {
    key: 'ANALISIS_PERFORMA',
    label: '5. Analisis Performa & Hasil Belajar Peserta Didik',
    requiresRealData: true,
    placeholder:
      'Klik tombol "Muat Data Nyata dari Firestore" di atas untuk melampirkan statistik nilai asesmen nyata teranonimisasi.',
    defaultInstruction:
      'Analisis pola capaian belajar kelompok berdasarkan skor nyata terlampir, identifikasi bagian yang belum tuntas, tanpa mengarang angka baru.',
  },
  {
    key: 'DESKRIPSI_KOMPETENSI',
    label: '6. Susun Deskripsi Capaian Kompetensi Peserta Didik',
    requiresRealData: true,
    placeholder:
      'Pilih rombel/siswa atau lampirkan ringkasan nilai formatif/sumatif & presensi nyata teranonimisasi.',
    defaultInstruction:
      'Susun narasi deskripsi capaian kompetensi rapor yang santun, objektif, dan hanya merujuk pada angka asesmen & kehadiran nyata yang terlampir.',
  },
  {
    key: 'INTERVENSI_BELAJAR',
    label: '7. Rekomendasi Intervensi, Remedial & Pengayaan Belajar',
    requiresRealData: true,
    placeholder:
      'Klik "Muat Data Nyata dari Firestore" untuk melampirkan data peserta didik di bawah KKTP atau dengan alpa tinggi.',
    defaultInstruction:
      'Berikan rekomendasi intervensi pembelajaran konkret (remedial, tutorial khusus, pendampingan kehadiran, serta pengayaan) berdasarkan data tantangan belajar terlampir.',
  },
  {
    key: 'LAPORAN_BULANAN',
    label: '8. Susun Laporan Pengajaran Bulanan Lembaga',
    requiresRealData: true,
    supportsReportSave: 'MONTHLY',
    placeholder:
      'Pilih bulan laporan lalu klik "Muat Data Nyata dari Firestore" untuk menyusun laporan bulanan dari catatan aktual.',
    defaultInstruction:
      'Rangkai Laporan Pengajaran Bulanan resmi SPNF SKB Minahasa Tenggara hanya dari angka jurnal, RPP, presensi, dan asesmen nyata terlampir.',
  },
  {
    key: 'LAPORAN_SEMESTER',
    label: '9. Susun Laporan Akademik Semester Lembaga',
    requiresRealData: true,
    supportsReportSave: 'SEMESTER',
    placeholder:
      'Pilih Tahun Pelajaran & Semester lalu klik "Muat Data Nyata dari Firestore" untuk menyusun laporan akademik semester.',
    defaultInstruction:
      'Rangkai Laporan Akademik Semester lengkap SPNF SKB Minahasa Tenggara hanya dari statistik dan perbandingan rombel nyata terlampir.',
  },
  {
    key: 'RINGKASAN_LEMBAGA',
    label: '10. Ringkasan Eksekutif Aktivitas Pembelajaran Lembaga',
    requiresRealData: true,
    placeholder:
      'Klik "Muat Data Nyata dari Firestore" untuk menyusun ikhtisar eksekutif seluruh aktivitas pembelajaran SKB.',
    defaultInstruction:
      'Buat ringkasan eksekutif kondisi pembelajaran lembaga secara objektif hanya berdasarkan angka dan tren nyata yang terlampir.',
  },
];

export function AiAssistantModule({
  curriculumRefs,
  academicYears,
  semesters,
  groups,
  subjects,
  students,
  staff,
  schedules,
  lessonPlans,
  journals,
  attendanceRecords,
  assessments,
  scores,
  gradingPolicies,
}: {
  curriculumRefs: CurriculumReference[];
  academicYears: AcademicYear[];
  semesters: Semester[];
  groups: LearningGroup[];
  subjects: Subject[];
  students: Student[];
  staff: StaffDirectoryEntry[];
  schedules: Schedule[];
  lessonPlans: LessonPlan[];
  journals: TeachingJournal[];
  attendanceRecords: AttendanceRecord[];
  assessments: Assessment[];
  scores: AssessmentScore[];
  gradingPolicies: GradingPolicy[];
}) {
  const { userProfile, institution } = useAuth();
  const { showToast } = useToast();

  const activeYear = academicYears.find((y) => y.isActive) || academicYears[0];
  const activeSemester = semesters.find((s) => s.isActive) || semesters[0];

  const [taskType, setTaskType] = useState(TASK_PRESETS[0].key);
  const [programCode, setProgramCode] = useState<ProgramCode | 'ALL'>('PAKET_C');
  const [phaseCode, setPhaseCode] = useState<PhaseCode | 'ALL'>('E');
  const [selectedYearId, setSelectedYearId] = useState<string>(activeYear?.id || 'ALL');
  const [selectedSemesterId, setSelectedSemesterId] = useState<string>(activeSemester?.id || 'ALL');
  const [selectedGroupId, setSelectedGroupId] = useState<string>('ALL');
  const [selectedMonth, setSelectedMonth] = useState<string>(new Date().toISOString().slice(0, 7));
  const [selectedRefId, setSelectedRefId] = useState('');
  const [contextData, setContextData] = useState('');
  const [instruction, setInstruction] = useState(TASK_PRESETS[0].defaultInstruction);
  const [loading, setLoading] = useState(false);
  const [savingReport, setSavingReport] = useState(false);
  const [resultTitle, setResultTitle] = useState('');
  const [resultText, setResultText] = useState('');

  const activePreset = TASK_PRESETS.find((t) => t.key === taskType) || TASK_PRESETS[0];

  const yearMap = useMemo(() => new Map(academicYears.map((y) => [y.id, y.name])), [academicYears]);
  const semMap = useMemo(() => new Map(semesters.map((s) => [s.id, s.name])), [semesters]);
  const subjectMap = useMemo(() => new Map(subjects.map((s) => [s.id, s])), [subjects]);

  const handleTaskChange = (newKey: string) => {
    setTaskType(newKey);
    const preset = TASK_PRESETS.find((t) => t.key === newKey);
    if (preset) {
      setInstruction(preset.defaultInstruction);
    }
  };

  const handleLoadCurriculumRef = (refId: string) => {
    setSelectedRefId(refId);
    const ref = curriculumRefs.find((c) => c.id === refId);
    if (ref) {
      setContextData(
        `Referensi Kurikulum: ${ref.curriculumName} (${ref.regulationRef})\nMata Pelajaran: ${ref.subjectName}\nCP Resmi:\n${
          ref.cp || '(Belum diisi)'
        }\n\nTP:\n${ref.tp || '-'}\n\nATP:\n${ref.atp || '-'}`
      );
      showToast('Konteks referensi kurikulum dimuat', 'info');
    }
  };

  const buildScopedAnalytics = () => {
    let startDate = '';
    let endDate = '';
    if (taskType === 'LAPORAN_BULANAN' && selectedMonth) {
      const [yrStr, moStr] = selectedMonth.split('-');
      const yr = Number(yrStr);
      const mo = Number(moStr);
      const lastDay = yr && mo ? new Date(yr, mo, 0).getDate() : 31;
      startDate = `${selectedMonth}-01`;
      endDate = `${selectedMonth}-${String(lastDay).padStart(2, '0')}`;
    }
    return computeInstitutionalAnalytics(
      {
        academicYearId: selectedYearId,
        semesterId: selectedSemesterId,
        programCode,
        groupId: selectedGroupId,
        teacherId: 'ALL',
        subjectId: 'ALL',
        startDate,
        endDate,
      },
      {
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
      }
    );
  };

  const handleLoadRealFirestoreContext = () => {
    const snap = buildScopedAnalytics();

    if (taskType === 'JURNAL_MENGAJAR') {
      const recentSchedules = schedules
        .filter(
          (s) =>
            s.status === 'ACTIVE' &&
            (programCode === 'ALL' || s.programCode === programCode) &&
            (selectedGroupId === 'ALL' || s.groupId === selectedGroupId)
        )
        .slice(0, 6)
        .map(
          (s) =>
            `${s.dayOfWeek} ${s.startTime}-${s.endTime}: ${
              subjectMap.get(s.subjectId)?.name || s.subjectId
            } (${s.teacherName})`
        );
      const recentAtt = snap.attendance.items.slice(0, 5).map((a) => {
        const had = a.records.filter((r) => r.status === 'PRESENT').length;
        return `${a.date} · ${subjectMap.get(a.subjectId)?.name || a.subjectId}: Hadir ${had}/${a.records.length}`;
      });
      setContextData(
        `Jadwal Terkait:\n${recentSchedules.join('\n') || '(Belum ada jadwal)'}\n\nRekap Presensi Terbaru:\n${
          recentAtt.join('\n') || '(Belum ada presensi)'
        }`
      );
      showToast('Konteks jadwal & presensi nyata dimuat', 'info');
      return;
    }

    if (
      taskType === 'ANALISIS_PERFORMA' ||
      taskType === 'DESKRIPSI_KOMPETENSI' ||
      taskType === 'INTERVENSI_BELAJAR'
    ) {
      const assessmentMap = new Map(snap.assessments.items.map((a) => [a.id, a]));
      const activeScoreEntries = scores.filter((sc) => assessmentMap.has(sc.assessmentId));
      if (activeScoreEntries.length === 0) {
        showToast(
          'Belum ada nilai asesmen tercatat pada filter ini',
          'warning',
          'Input nilai pada modul Asesmen & Nilai terlebih dahulu.'
        );
        setContextData('');
        return;
      }

      // Build strictly anonymized summary per student index + per subject
      const byStudent = new Map<string, { scores: string[]; achievedCount: number; totalCount: number }>();
      let idxCounter = 0;
      const studentCodeMap = new Map<string, string>();
      for (const sc of activeScoreEntries) {
        let code = studentCodeMap.get(sc.studentId);
        if (!code) {
          idxCounter += 1;
          code = `WargaBelajar_${String(idxCounter).padStart(2, '0')}`;
          studentCodeMap.set(sc.studentId, code);
        }
        const assess = assessmentMap.get(sc.assessmentId);
        const subName = subjectMap.get(sc.subjectId)?.name || sc.subjectId;
        const entry = byStudent.get(code) || { scores: [], achievedCount: 0, totalCount: 0 };
        entry.totalCount += 1;
        if (sc.competencyAchieved) entry.achievedCount += 1;
        entry.scores.push(
          `${subName} (${assess?.category || '-'}): ${
            typeof sc.numericScore === 'number' ? sc.numericScore : sc.rubricLevel || 'Deskriptif'
          } [${sc.competencyAchieved ? 'Tuntas' : 'Belum Tuntas'}]`
        );
        byStudent.set(code, entry);
      }

      const anonymizedLines = Array.from(byStudent.entries())
        .slice(0, 30)
        .map(([code, v]) => `- ${code}: ${v.achievedCount}/${v.totalCount} tuntas -> ${v.scores.slice(0, 5).join('; ')}`);

      setContextData(
        `DATA NILAI NYATA TERANONIMISASI (Tanpa PII):\nTotal Asesmen Terfilter: ${snap.assessments.totalInstruments}\nTotal Entri Nilai Nyata: ${activeScoreEntries.length}\nKehadiran Kelompok: ${
          snap.attendance.attendancePct !== null ? `${snap.attendance.attendancePct}%` : 'Belum ada data'
        }\n\nRincian Per Peserta Didik (Anonim):\n${anonymizedLines.join('\n')}`
      );
      showToast('Data performa & kompetensi nyata teranonimisasi dimuat', 'success');
      return;
    }

    // Monthly, Semester, Institutional Summary
    const summaryPayload = {
      periode:
        taskType === 'LAPORAN_BULANAN'
          ? `Bulan ${selectedMonth}`
          : `TA ${yearMap.get(selectedYearId) || 'Semua'} · Sem. ${semMap.get(selectedSemesterId) || 'Semua'}`,
      pendidikAktif: snap.totalEducators,
      guru: snap.totalTeachers,
      pamongBelajar: snap.totalTutors,
      siswaAktif: snap.totalActiveStudents,
      distribusiProgram: snap.studentDistribution,
      rpp: {
        total: snap.lessonPlans.total,
        disetujui: snap.lessonPlans.approved,
        menunggu: snap.lessonPlans.submitted,
        revisi: snap.lessonPlans.revision,
        draf: snap.lessonPlans.draft,
      },
      jurnal: {
        total: snap.journals.total,
        disahkan: snap.journals.approved,
        menunggu: snap.journals.submitted,
      },
      presensi: {
        sesiWajib: snap.attendance.requiredSessions,
        persentaseHadir: snap.attendance.attendancePct,
        hadir: snap.attendance.present,
        sakit: snap.attendance.sick,
        izin: snap.attendance.permission,
        alpa: snap.attendance.absent,
      },
      asesmen: {
        instrumen: snap.assessments.totalInstruments,
        skorTerisi: snap.assessments.recordedScoreEntries,
        perKategori: snap.assessments.byCategory,
      },
      perbandinganRombel: snap.groupComparisons.map((g) => ({
        rombel: g.groupName,
        siswa: g.studentCount,
        kehadiranPct: g.attendancePct,
        rata2Nilai: g.avgFinalScore,
        ketuntasanPct: g.masteryRatePct,
      })),
    };
    setContextData(`STATISTIK NYATA FIRESTORE TERVERIFIKASI:\n${JSON.stringify(summaryPayload, null, 2)}`);
    showToast('Statistik nyata Firestore berhasil dilampirkan', 'success');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!userProfile) return;
    if (!instruction.trim()) {
      showToast('Tuliskan instruksi atau kebutuhan administrasi Anda', 'error');
      return;
    }
    if (activePreset.requiresRealData && !contextData.trim()) {
      showToast(
        'Lampirkan data nyata terlebih dahulu',
        'warning',
        'Klik tombol "Muat Data Nyata dari Firestore" agar AI tidak mengarang angka statistik atau nilai.'
      );
      return;
    }

    setLoading(true);
    try {
      if (taskType === 'LAPORAN_BULANAN' || taskType === 'LAPORAN_SEMESTER') {
        const snap = buildScopedAnalytics();
        const scope = taskType === 'LAPORAN_BULANAN' ? 'MONTHLY' : 'SEMESTER';
        const periodLabel =
          scope === 'MONTHLY'
            ? `Bulan ${selectedMonth}`
            : `Semester ${semMap.get(selectedSemesterId) || 'Semua'} TA ${
                yearMap.get(selectedYearId) || 'Semua'
              }`;

        const draft = await generateInstitutionalReportDraft(
          {
            institutionName: institution?.name || 'SPNF SKB Minahasa Tenggara',
            periodScope: scope,
            periodLabel,
            filterSummary: `${
              programCode === 'ALL' ? 'Semua Program' : PROGRAM_LABELS[programCode]
            } · ${selectedGroupId === 'ALL' ? 'Semua Rombel' : groups.find((g) => g.id === selectedGroupId)?.name || '-'}`,
            additionalNotes: instruction,
            stats: {
              totalActiveStudents: snap.totalActiveStudents,
              studentDistributionByProgram: snap.studentDistribution,
              totalEducators: snap.totalEducators,
              totalTeachers: snap.totalTeachers,
              totalTutors: snap.totalTutors,
              lessonPlans: {
                total: snap.lessonPlans.total,
                approved: snap.lessonPlans.approved,
                completionPct: snap.lessonPlans.completionPct,
              },
              journals: {
                total: snap.journals.total,
                approved: snap.journals.approved,
                approvalPct: snap.journals.approvalPct,
              },
              attendance: {
                requiredSessions: snap.attendance.requiredSessions,
                attendancePct: snap.attendance.attendancePct,
                present: snap.attendance.present,
                sick: snap.attendance.sick,
                permission: snap.attendance.permission,
                absent: snap.attendance.absent,
              },
              assessments: {
                totalInstruments: snap.assessments.totalInstruments,
                byCategory: snap.assessments.byCategory,
                recordedScoreEntries: snap.assessments.recordedScoreEntries,
                completionPct: snap.assessments.completionPct,
              },
              teacherActivities: snap.teacherActivities.slice(0, 20),
              groupComparisons: snap.groupComparisons.slice(0, 15),
            },
          },
          { uid: userProfile.uid, email: userProfile.email, role: userProfile.role }
        );
        setResultTitle(draft.title || `Laporan ${scope === 'MONTHLY' ? 'Bulanan' : 'Semester'} (${periodLabel})`);
        setResultText(draft.fullEditableDraft || draft.executiveSummary);
      } else {
        const text = await askEducationalAssistant(
          {
            taskType: activePreset.label,
            program: programCode === 'ALL' ? 'Semua Program (Paket A, B, C)' : PROGRAM_LABELS[programCode],
            phase: phaseCode,
            contextData,
            instruction,
          },
          { uid: userProfile.uid, email: userProfile.email, role: userProfile.role }
        );
        setResultTitle(activePreset.label);
        setResultText(text);
      }
      showToast('Draf AI berhasil disusun dari data terverifikasi', 'success');
    } catch (err) {
      showToast('Gagal memproses permintaan AI', 'error', err instanceof Error ? err.message : undefined);
    } finally {
      setLoading(false);
    }
  };

  const handleSaveAsInstitutionalReportDraft = async () => {
    if (!userProfile || !resultText.trim() || !activePreset.supportsReportSave) return;
    const allowedToSave = ['SUPER_ADMIN', 'HEAD_OF_INSTITUTION', 'ACADEMIC_ADMIN'].includes(userProfile.role);
    if (!allowedToSave) {
      showToast('Hanya Kepala SKB / Admin Akademik yang dapat menyimpan Laporan Lembaga resmi', 'warning');
      return;
    }

    const ayId = selectedYearId !== 'ALL' ? selectedYearId : activeYear?.id || academicYears[0]?.id || 'ALL';
    const semId =
      selectedSemesterId !== 'ALL' ? selectedSemesterId : activeSemester?.id || semesters[0]?.id || 'ALL';
    const scope = activePreset.supportsReportSave;
    const periodLabel =
      scope === 'MONTHLY' ? `Bulan ${selectedMonth}` : `Semester ${semMap.get(semId) || '-'} TA ${yearMap.get(ayId) || '-'}`;

    setSavingReport(true);
    try {
      const id = await createDocument(
        'reports',
        {
          type: 'INSTITUTIONAL',
          academicYearId: ayId,
          semesterId: semId,
          programCode: programCode === 'ALL' ? 'ALL' : programCode,
          phaseCode: phaseCode === 'ALL' ? 'ALL' : phaseCode,
          groupId: selectedGroupId !== 'ALL' ? selectedGroupId : '',
          studentId: '',
          studentName: '',
          teacherId: userProfile.uid,
          subjectSummaries: [],
          attendanceSummary: 'Dirangkum melalui Asisten AI Pendidikan',
          teacherNotes: instruction.slice(0, 1500),
          aiCompetencySummary: resultText.slice(0, 3000),
          title: (resultTitle || `${activePreset.label} - ${periodLabel}`).slice(0, 200),
          periodScope: scope,
          periodLabel: periodLabel.slice(0, 80),
          filterSummary: `${programCode === 'ALL' ? 'Semua Program' : PROGRAM_LABELS[programCode]}`,
          reportBody: resultText.slice(0, 12000),
          reviewNote: '',
          approvedBy: '',
          status: 'DRAFT',
        },
        userProfile.uid
      );
      await logAudit({
        userId: userProfile.uid,
        userEmail: userProfile.email,
        userRole: userProfile.role,
        action: 'CREATE',
        recordType: 'reports',
        recordId: id,
        summary: `Menyimpan draf laporan AI (${scope}) dari Asisten Pendidikan`,
      });
      showToast('Draf laporan disimpan ke Firestore (status Draf — dapat disunting di Dasbor Kepala SKB)', 'success');
    } catch (err) {
      showToast('Gagal menyimpan draf laporan', 'error', err instanceof Error ? err.message : undefined);
    } finally {
      setSavingReport(false);
    }
  };

  const handleCopy = async () => {
    if (!resultText) return;
    try {
      if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
        await navigator.clipboard.writeText(resultText);
      } else {
        const ta = document.createElement('textarea');
        ta.value = resultText;
        ta.setAttribute('readonly', '');
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        const copied = document.execCommand('copy');
        document.body.removeChild(ta);
        if (!copied) throw new Error('Clipboard tidak tersedia');
      }
      showToast('Hasil draf disalin ke papan klip', 'success');
    } catch {
      try {
        const ta = document.createElement('textarea');
        ta.value = resultText;
        ta.setAttribute('readonly', '');
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        const copied = document.execCommand('copy');
        document.body.removeChild(ta);
        if (copied) {
          showToast('Hasil draf disalin ke papan klip', 'success');
          return;
        }
      } catch {
        // ignore
      }
      showToast('Tidak dapat menyalin otomatis pada browser ini. Silakan salin manual dari kotak editor.', 'warning');
    }
  };

  const exportPayload = {
    filename: `Draf_AI_${taskType}`,
    title: resultTitle || 'Draf Dokumen Pembelajaran (Asisten Gemini AI)',
    subtitle: `${programCode === 'ALL' ? 'Semua Program' : PROGRAM_LABELS[programCode]} · ${
      phaseCode === 'ALL' ? 'Semua Fase' : `Fase ${phaseCode}`
    }`,
    metadataPairs: [
      ['Jenis Tugas', activePreset.label],
      ['Penyusun / Peninjau', userProfile?.fullName || '-'],
      ['Status Dokumen', 'Draf AI — Wajib Ditinjau & Disunting Pendidik Sebelum Pengesahan'],
    ] as Array<[string, string]>,
    sections: [{ heading: 'Hasil Penyusunan Draf', body: resultText || '-' }],
    signatureRightLabel: 'Pendidik / Peninjau',
    signatureRightName: userProfile?.fullName || '',
  };

  const handleExportExcel = () => {
    exportExcelWorkbook(`Draf_AI_${taskType}`, [
      {
        name: 'Draf Dokumen AI',
        rows: [
          { Kolom: 'Judul', Isi: resultTitle || activePreset.label },
          { Kolom: 'Program', Isi: programCode === 'ALL' ? 'Semua Program' : PROGRAM_LABELS[programCode] },
          { Kolom: 'Fase', Isi: phaseCode === 'ALL' ? 'Semua Fase' : `Fase ${phaseCode}` },
          { Kolom: 'Status', Isi: 'DRAF — Wajib Tinjau Pendidik' },
          { Kolom: 'Isi Draf', Isi: resultText || '-' },
        ],
      },
    ]);
  };

  return (
    <div>
      <PageHeader
        title="Asisten AI Pendidikan Terintegrasi (10 Kapabilitas)"
        description="Asisten Gemini AI berbasis data nyata SPNF SKB Minahasa Tenggara untuk perencanaan, jurnal, asesmen, analisis performa, deskripsi kompetensi, dan laporan lembaga."
      />

      {/* Guardrail Banner */}
      <div className="mb-6 flex items-start gap-3 rounded-xl border border-amber-200 bg-amber-50 p-4 text-xs text-amber-950">
        <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
        <div>
          <p className="font-semibold">Pedoman Akuntabilitas & Anti-Fabrikasi (Seluruh Draf Dapat Disunting)</p>
          <p className="mt-1 leading-relaxed text-amber-900">
            Asisten hanya menganalisis data nyata dari Firestore dan referensi resmi yang dilampirkan, tidak pernah mengarang statistik atau nilai siswa, serta menjaga anonimitas identitas sensitif. Setiap dokumen AI berstatus draf hingga disunting dan disahkan.
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Left Form */}
        <form
          onSubmit={(e) => void handleSubmit(e)}
          className="space-y-4 rounded-xl border border-slate-200 bg-white p-6 lg:col-span-5"
        >
          <div>
            <label className="block text-xs font-medium text-slate-700">Pilih Kapabilitas Asisten AI (1–10)</label>
            <select
              value={taskType}
              onChange={(e) => handleTaskChange(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs font-medium"
            >
              {TASK_PRESETS.map((t) => (
                <option key={t.key} value={t.key}>
                  {t.label}
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700">Program</label>
              <select
                value={programCode}
                onChange={(e) => {
                  const val = e.target.value as ProgramCode | 'ALL';
                  setProgramCode(val);
                  setPhaseCode(val === 'ALL' ? 'ALL' : PROGRAM_PHASES[val][0]);
                }}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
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
              <label className="block text-xs font-medium text-slate-700">Fase</label>
              <select
                value={phaseCode}
                onChange={(e) => setPhaseCode(e.target.value as PhaseCode | 'ALL')}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
              >
                <option value="ALL">Semua Fase</option>
                {(programCode === 'ALL'
                  ? (['A', 'B', 'C', 'D', 'E', 'F'] as PhaseCode[])
                  : PROGRAM_PHASES[programCode]
                ).map((ph) => (
                  <option key={ph} value={ph}>
                    Fase {ph}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700">Tahun Pelajaran</label>
              <select
                value={selectedYearId}
                onChange={(e) => setSelectedYearId(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
              >
                <option value="ALL">Semua Tahun</option>
                {academicYears.map((y) => (
                  <option key={y.id} value={y.id}>
                    {y.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700">Semester / Rombel</label>
              <select
                value={selectedGroupId}
                onChange={(e) => setSelectedGroupId(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
              >
                <option value="ALL">Semua Rombel</option>
                {groups
                  .filter((g) => g.status === 'ACTIVE' && (programCode === 'ALL' || g.programCode === programCode))
                  .map((g) => (
                    <option key={g.id} value={g.id}>
                      {g.name}
                    </option>
                  ))}
              </select>
            </div>
          </div>

          {taskType === 'LAPORAN_BULANAN' && (
            <div>
              <label className="block text-xs font-medium text-slate-700">Bulan Laporan</label>
              <input
                type="month"
                value={selectedMonth}
                onChange={(e) => setSelectedMonth(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
              />
            </div>
          )}

          {taskType === 'LAPORAN_SEMESTER' && (
            <div>
              <label className="block text-xs font-medium text-slate-700">Semester</label>
              <select
                value={selectedSemesterId}
                onChange={(e) => setSelectedSemesterId(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
              >
                <option value="ALL">Semua Semester</option>
                {semesters.map((s) => (
                  <option key={s.id} value={s.id}>
                    Semester {s.name}
                  </option>
                ))}
              </select>
            </div>
          )}

          {/* Context Loaders */}
          <div className="space-y-2 rounded-lg border border-slate-200 bg-slate-50 p-3">
            <p className="text-[11px] font-semibold text-slate-700">Lampirkan Data Nyata Terintegrasi:</p>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={handleLoadRealFirestoreContext}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#17365D] px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-[#1e4677]"
              >
                <Database className="h-3.5 w-3.5" />
                Muat Data Nyata dari Firestore
              </button>
            </div>
            <select
              value={selectedRefId}
              onChange={(e) => handleLoadCurriculumRef(e.target.value)}
              className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
            >
              <option value="">-- Atau Pilih Referensi Kurikulum (CP/TP/ATP) --</option>
              {curriculumRefs
                .filter((c) => c.status === 'ACTIVE')
                .map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.subjectName} · {c.programCode.replace('_', ' ')} Fase {c.phaseCode}
                  </option>
                ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700">
              Data Konteks Nyata / Referensi Kurikulum {activePreset.requiresRealData ? '*' : '(Opsional)'}
            </label>
            <textarea
              rows={5}
              value={contextData}
              onChange={(e) => setContextData(e.target.value)}
              placeholder={activePreset.placeholder}
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-[11px]"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700">Instruksi Spesifik *</label>
            <textarea
              rows={3}
              value={instruction}
              onChange={(e) => setInstruction(e.target.value)}
              placeholder={activePreset.placeholder}
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
            />
          </div>

          <button
            type="submit"
            disabled={loading}
            className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-[#0D9488] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#0f766e] disabled:opacity-60"
          >
            <Sparkles className="h-4 w-4" />
            {loading ? 'Sedang Menyusun Draf...' : 'Proses dengan Gemini AI'}
            <Send className="h-3.5 w-3.5" />
          </button>
        </form>

        {/* Right Editable Result Workspace */}
        <div className="flex flex-col rounded-xl border border-slate-200 bg-white lg:col-span-7">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-6 py-4">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">Editor Draf Asisten AI</h2>
              <p className="text-[11px] text-slate-500">
                Status: Draf AI — Dapat Disunting Bebas Sebelum Pengesahan & Ekspor
              </p>
            </div>
            {resultText && (
              <div className="flex flex-wrap gap-2">
                {activePreset.supportsReportSave &&
                  ['SUPER_ADMIN', 'HEAD_OF_INSTITUTION', 'ACADEMIC_ADMIN'].includes(
                    userProfile?.role || ''
                  ) && (
                    <button
                      type="button"
                      disabled={savingReport}
                      onClick={() => void handleSaveAsInstitutionalReportDraft()}
                      className="inline-flex items-center gap-1 rounded-lg bg-[#17365D] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#1e4677] disabled:opacity-60"
                    >
                      <Save className="h-3.5 w-3.5" />
                      Simpan Draf Laporan
                    </button>
                  )}
                <button
                  type="button"
                  onClick={() => void handleCopy()}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                >
                  <Copy className="h-3.5 w-3.5" />
                  Salin
                </button>
                <button
                  type="button"
                  onClick={handleExportExcel}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-emerald-700 hover:bg-emerald-50"
                >
                  <FileSpreadsheet className="h-3.5 w-3.5" />
                  XLSX
                </button>
                <button
                  type="button"
                  onClick={() => void exportOfficialDocx(institution, exportPayload)}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-blue-700 hover:bg-blue-50"
                >
                  <Download className="h-3.5 w-3.5" />
                  DOCX
                </button>
                <button
                  type="button"
                  onClick={() => void exportOfficialPdf(institution, exportPayload)}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-red-700 hover:bg-red-50"
                >
                  <Download className="h-3.5 w-3.5" />
                  PDF
                </button>
              </div>
            )}
          </div>

          <div className="flex-1 p-6">
            {loading ? (
              <div className="flex h-72 flex-col items-center justify-center text-xs text-slate-500">
                <div className="mb-3 h-7 w-7 animate-spin rounded-full border-2 border-[#0D9488] border-t-transparent" />
                Menyusun draf resmi dalam Bahasa Indonesia dari data terverifikasi...
              </div>
            ) : !resultText ? (
              <div className="flex h-72 flex-col items-center justify-center text-center text-xs text-slate-400">
                <FileText className="mb-2 h-8 w-8 text-slate-300" />
                <p className="max-w-md leading-relaxed">
                  Pilih salah satu dari 10 kapabilitas asisten pendidikan di sebelah kiri, klik{' '}
                  <strong className="text-slate-600">Muat Data Nyata dari Firestore</strong> atau pilih Referensi Kurikulum, lalu klik Proses untuk menyusun draf yang siap disunting.
                </p>
              </div>
            ) : (
              <div className="space-y-3">
                <input
                  type="text"
                  value={resultTitle}
                  onChange={(e) => setResultTitle(e.target.value)}
                  placeholder="Judul Dokumen"
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-900 focus:border-[#17365D] focus:outline-none"
                />
                <textarea
                  rows={20}
                  value={resultText}
                  onChange={(e) => setResultText(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 bg-slate-50/50 p-4 text-xs leading-relaxed text-slate-800 focus:border-[#17365D] focus:bg-white focus:outline-none"
                />
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
