import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  Download,
  Edit3,
  Eye,
  FileText,
  NotebookPen,
  Plus,
  Printer,
  RotateCcw,
  Search,
  Send,
  Sparkles,
  Users,
} from 'lucide-react';
import { EmptyState, Modal, PageHeader, StatusText } from '../../components/UI';
import { useAuth } from '../../contexts/AuthContext';
import { useToast } from '../../contexts/ToastContext';
import { generateJournalDraft } from '../../services/aiService';
import { exportOfficialDocx, exportOfficialPdf } from '../../services/documentExportService';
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
  type AttendanceRecord,
  type LearningGroup,
  type ProgramCode,
  type Schedule,
  type Semester,
  type Subject,
  type TeachingJournal,
} from '../../types';

export function JournalsModule({
  journals,
  academicYears,
  semesters,
  groups,
  subjects,
  schedules,
  attendanceRecords = [],
}: {
  journals: TeachingJournal[];
  academicYears: AcademicYear[];
  semesters: Semester[];
  groups: LearningGroup[];
  subjects: Subject[];
  schedules: Schedule[];
  attendanceRecords?: AttendanceRecord[];
}) {
  const { userProfile, institution } = useAuth();
  const { showToast } = useToast();
  const role = userProfile?.role || 'TEACHER';
  const canCreate = ['SUPER_ADMIN', 'ACADEMIC_ADMIN', 'LEARNING_TUTOR', 'TEACHER'].includes(role);
  const canReview = role === 'HEAD_OF_INSTITUTION' || role === 'SUPER_ADMIN';

  const todayStr = new Date().toISOString().slice(0, 10);
  const [periodView, setPeriodView] = useState<'all' | 'daily' | 'weekly' | 'monthly'>('all');
  const [refDate, setRefDate] = useState(todayStr);
  const [refMonth, setRefMonth] = useState(todayStr.slice(0, 7));
  const [search, setSearch] = useState('');
  const [progFilter, setProgFilter] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [modalOpen, setModalOpen] = useState(false);
  const [editingJournal, setEditingJournal] = useState<TeachingJournal | null>(null);
  const [viewJournal, setViewJournal] = useState<TeachingJournal | null>(null);
  const [reviewNote, setReviewNote] = useState('');
  const [rawNotes, setRawNotes] = useState('');
  const [aiBusy, setAiBusy] = useState(false);

  const [form, setForm] = useState({
    date: todayStr,
    academicYearId: academicYears.find((y) => y.isActive)?.id || academicYears[0]?.id || '',
    semesterId: semesters.find((s) => s.isActive)?.id || semesters[0]?.id || '',
    programCode: 'PAKET_C' as ProgramCode,
    groupId: '',
    subjectId: '',
    scheduleId: '',
    topic: '',
    objectives: '',
    activities: '',
    attendanceSummary: '',
    outcomes: '',
    obstacles: '',
    followUp: '',
    reflection: '',
    attachmentNote: '',
    aiAssisted: false,
  });

  const yearMap = useMemo(() => new Map(academicYears.map((y) => [y.id, y.name])), [academicYears]);
  const semMap = useMemo(() => new Map(semesters.map((s) => [s.id, s.name])), [semesters]);
  const groupMap = useMemo(() => new Map(groups.map((g) => [g.id, g.name])), [groups]);
  const subjectMap = useMemo(() => new Map(subjects.map((s) => [s.id, s.name])), [subjects]);
  const scheduleMap = useMemo(
    () =>
      new Map(
        schedules.map((s) => [
          s.id,
          `${s.dayOfWeek} ${s.startTime}–${s.endTime} (${s.location || '-'})`,
        ])
      ),
    [schedules]
  );

  const weekStartStr = useMemo(() => {
    const base = new Date(`${refDate}T00:00:00`);
    if (Number.isNaN(base.getTime())) return todayStr;
    const day = (base.getDay() + 6) % 7; // Monday = 0
    base.setDate(base.getDate() - day);
    return base.toISOString().slice(0, 10);
  }, [refDate, todayStr]);

  const weekEndStr = useMemo(() => {
    const start = new Date(`${weekStartStr}T00:00:00`);
    start.setDate(start.getDate() + 6);
    return start.toISOString().slice(0, 10);
  }, [weekStartStr]);

  const filtered = useMemo(() => {
    return journals
      .filter((j) => {
        if (periodView === 'daily' && j.date !== refDate) return false;
        if (periodView === 'weekly' && (j.date < weekStartStr || j.date > weekEndStr)) return false;
        if (periodView === 'monthly' && !j.date.startsWith(refMonth)) return false;
        if (progFilter !== 'ALL' && j.programCode !== progFilter) return false;
        if (statusFilter !== 'ALL' && j.status !== statusFilter) return false;
        if (search) {
          const q = search.toLowerCase();
          return (
            j.topic.toLowerCase().includes(q) ||
            j.teacherName.toLowerCase().includes(q) ||
            (subjectMap.get(j.subjectId) || '').toLowerCase().includes(q) ||
            (groupMap.get(j.groupId) || '').toLowerCase().includes(q)
          );
        }
        return true;
      })
      .sort((a, b) => b.date.localeCompare(a.date));
  }, [
    journals,
    periodView,
    refDate,
    weekStartStr,
    weekEndStr,
    refMonth,
    progFilter,
    statusFilter,
    search,
    subjectMap,
    groupMap,
  ]);

  const periodSubtitle = useMemo(() => {
    if (periodView === 'daily') return `Laporan Harian · Tanggal ${refDate}`;
    if (periodView === 'weekly') return `Laporan Mingguan · ${weekStartStr} s.d. ${weekEndStr}`;
    if (periodView === 'monthly') return `Laporan Bulanan · Periode ${refMonth}`;
    return 'Rekap Seluruh Jurnal Mengajar';
  }, [periodView, refDate, weekStartStr, weekEndStr, refMonth]);

  const openCreate = () => {
    setEditingJournal(null);
    setRawNotes('');
    setForm({
      date: refDate || todayStr,
      academicYearId: academicYears.find((y) => y.isActive)?.id || academicYears[0]?.id || '',
      semesterId: semesters.find((s) => s.isActive)?.id || semesters[0]?.id || '',
      programCode: 'PAKET_C',
      groupId: '',
      subjectId: '',
      scheduleId: '',
      topic: '',
      objectives: '',
      activities: '',
      attendanceSummary: '',
      outcomes: '',
      obstacles: '',
      followUp: '',
      reflection: '',
      attachmentNote: '',
      aiAssisted: false,
    });
    setModalOpen(true);
  };

  const openEdit = (j: TeachingJournal) => {
    setEditingJournal(j);
    setRawNotes('');
    setForm({
      date: j.date,
      academicYearId: j.academicYearId,
      semesterId: j.semesterId,
      programCode: j.programCode,
      groupId: j.groupId,
      subjectId: j.subjectId,
      scheduleId: j.scheduleId || '',
      topic: j.topic,
      objectives: j.objectives || '',
      activities: j.activities || '',
      attendanceSummary: j.attendanceSummary || '',
      outcomes: j.outcomes || '',
      obstacles: j.obstacles || '',
      followUp: j.followUp || '',
      reflection: j.reflection || '',
      attachmentNote: j.attachmentNote || '',
      aiAssisted: Boolean(j.aiAssisted),
    });
    setModalOpen(true);
  };

  const handleSyncAttendance = () => {
    if (!form.date || !form.groupId) {
      showToast('Pilih Tanggal dan Rombel terlebih dahulu', 'warning');
      return;
    }
    const exactMatch = attendanceRecords.find(
      (a) =>
        a.date === form.date &&
        a.groupId === form.groupId &&
        (!form.subjectId || a.subjectId === form.subjectId)
    );
    const groupMatch =
      exactMatch || attendanceRecords.find((a) => a.date === form.date && a.groupId === form.groupId);

    if (!groupMatch) {
      showToast(
        'Belum ada data presensi tercatat untuk tanggal & rombel tersebut',
        'info',
        'Silakan isi ringkasan kehadiran secara manual atau catat presensi terlebih dahulu.'
      );
      return;
    }

    const total = groupMatch.records.length;
    const hadir = groupMatch.records.filter((r) => r.status === 'PRESENT').length;
    const sakit = groupMatch.records.filter((r) => r.status === 'SICK').length;
    const izin = groupMatch.records.filter((r) => r.status === 'PERMISSION').length;
    const alpa = groupMatch.records.filter((r) => r.status === 'ABSENT').length;
    const lain = groupMatch.records.filter((r) => r.status === 'OTHER').length;

    const summaryText = `Total ${total}: Hadir ${hadir}, Sakit ${sakit}, Izin ${izin}, Alpa ${alpa}${
      lain > 0 ? `, Lainnya ${lain}` : ''
    }`;
    setForm((prev) => ({ ...prev, attendanceSummary: summaryText }));
    showToast('Ringkasan kehadiran berhasil diambil dari data presensi nyata', 'success');
  };

  const handleAiFormat = async () => {
    if (!userProfile) return;
    const notesSource = rawNotes.trim() || form.activities.trim();
    if (!notesSource) {
      showToast('Masukkan catatan singkat kegiatan terlebih dahulu', 'warning');
      return;
    }
    setAiBusy(true);
    try {
      const draft = await generateJournalDraft(
        {
          program: PROGRAM_LABELS[form.programCode],
          subjectName: subjectMap.get(form.subjectId) || form.subjectId,
          topic: form.topic,
          rawNotes: notesSource,
          obstaclesNotes: form.obstacles,
        },
        { uid: userProfile.uid, email: userProfile.email, role: userProfile.role }
      );
      setForm((prev) => ({
        ...prev,
        activities: draft.activities || prev.activities,
        outcomes: draft.outcomes || prev.outcomes,
        obstacles: draft.obstacles || prev.obstacles,
        followUp: draft.followUp || prev.followUp,
        reflection: draft.reflection || prev.reflection,
        aiAssisted: true,
      }));
      showToast('Bahasa jurnal dirapikan oleh AI', 'success', 'Harap periksa kembali sebelum disimpan.');
    } catch (err) {
      showToast('Gagal merapikan catatan jurnal', 'error', err instanceof Error ? err.message : undefined);
    } finally {
      setAiBusy(false);
    }
  };

  const handleSave = async (targetStatus: 'DRAFT' | 'SUBMITTED') => {
    if (!userProfile) return;
    const ayId = form.academicYearId || academicYears[0]?.id || '';
    const semId = form.semesterId || semesters[0]?.id || '';
    const trimmedTopic = form.topic.trim();
    if (!ayId || !semId || !form.date || !form.groupId || !form.subjectId || trimmedTopic.length < 2) {
      showToast('Tanggal, Tahun Pelajaran, Semester, Rombel, Mapel, dan Topik (min. 2 karakter) wajib diisi', 'error');
      return;
    }

    try {
      const payload = {
        date: form.date.slice(0, 20),
        academicYearId: ayId,
        semesterId: semId,
        programCode: form.programCode,
        groupId: form.groupId,
        subjectId: form.subjectId,
        scheduleId: form.scheduleId.slice(0, 128),
        teacherId: editingJournal?.teacherId || userProfile.uid,
        teacherName: editingJournal?.teacherName || userProfile.fullName,
        topic: trimmedTopic.slice(0, 250),
        objectives: form.objectives.slice(0, 2000),
        activities: form.activities.slice(0, 5000),
        attendanceSummary: form.attendanceSummary.slice(0, 500),
        outcomes: form.outcomes.slice(0, 3000),
        obstacles: form.obstacles.slice(0, 2000),
        followUp: form.followUp.slice(0, 2000),
        reflection: form.reflection.slice(0, 2000),
        attachmentNote: form.attachmentNote.slice(0, 500),
        aiAssisted: Boolean(form.aiAssisted),
        reviewNote: editingJournal?.reviewNote || '',
        reviewedBy: editingJournal?.reviewedBy || '',
        status: targetStatus,
      };
      if (editingJournal) {
        await updateDocument('teaching_journals', editingJournal.id, payload, userProfile.uid);
        await logAudit({
          userId: userProfile.uid,
          userEmail: userProfile.email,
          userRole: userProfile.role,
          action: targetStatus === 'SUBMITTED' ? 'SUBMIT' : 'UPDATE',
          recordType: 'teaching_journals',
          recordId: editingJournal.id,
          summary: `${targetStatus === 'SUBMITTED' ? 'Mengajukan' : 'Memperbarui'} jurnal ${form.date}: ${trimmedTopic}`,
        });
      } else {
        const id = await createDocument('teaching_journals', payload, userProfile.uid);
        await logAudit({
          userId: userProfile.uid,
          userEmail: userProfile.email,
          userRole: userProfile.role,
          action: targetStatus === 'SUBMITTED' ? 'SUBMIT' : 'CREATE',
          recordType: 'teaching_journals',
          recordId: id,
          summary: `Membuat jurnal ${form.date}: ${trimmedTopic}`,
        });
      }

      if (targetStatus === 'SUBMITTED') {
        await createNotification({
          targetRole: 'HEAD_OF_INSTITUTION',
          title: 'Jurnal Mengajar Diajukan',
          message: `${userProfile.fullName} mengirim jurnal mengajar tanggal ${form.date} (${trimmedTopic}).`,
          type: 'INFO',
          linkModule: 'journals',
          createdBy: userProfile.uid,
        });
      }

      showToast(targetStatus === 'SUBMITTED' ? 'Jurnal diajukan untuk disetujui' : 'Draf jurnal disimpan', 'success');
      setModalOpen(false);
    } catch (err) {
      showToast('Gagal menyimpan jurnal', 'error', err instanceof Error ? err.message : undefined);
    }
  };

  const handleReview = async (j: TeachingJournal, decision: 'APPROVED' | 'REVISION') => {
    if (!canReview || !userProfile) return;
    if (decision === 'REVISION' && !reviewNote.trim()) {
      showToast('Catatan revisi wajib diisi', 'error');
      return;
    }
    try {
      await updateDocument(
        'teaching_journals',
        j.id,
        { status: decision, reviewNote: reviewNote.trim().slice(0, 1000), reviewedBy: userProfile.uid },
        userProfile.uid
      );
      await createNotification({
        targetUid: j.teacherId,
        title: decision === 'APPROVED' ? 'Jurnal Mengajar Disetujui' : 'Jurnal Mengajar Perlu Revisi',
        message:
          decision === 'APPROVED'
            ? `Jurnal tanggal ${j.date} (${j.topic}) telah disetujui.`
            : `Jurnal tanggal ${j.date} (${j.topic}) dikembalikan: ${reviewNote.trim()}`,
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
        recordId: j.id,
        summary: `${decision === 'APPROVED' ? 'Menyetujui' : 'Mengembalikan'} jurnal ${j.date}`,
      });
      showToast(decision === 'APPROVED' ? 'Jurnal disetujui' : 'Jurnal dikembalikan untuk revisi', 'success');
      setViewJournal(null);
      setReviewNote('');
    } catch (err) {
      showToast('Gagal memproses tinjauan jurnal', 'error', err instanceof Error ? err.message : undefined);
    }
  };

  const buildDocPayload = (j: TeachingJournal) => ({
    filename: `Jurnal_Mengajar_${j.date}_${j.topic.replace(/\s+/g, '_')}`,
    title: 'Jurnal Mengajar Harian Pendidik / Pamong Belajar',
    subtitle: `Tanggal Pelaksanaan: ${j.date}`,
    metadataPairs: [
      ['Satuan Pendidikan', institution?.name || 'SPNF SKB Minahasa Tenggara'],
      ['Tahun Pelajaran / Semester', `${yearMap.get(j.academicYearId) || '-'} / Semester ${semMap.get(j.semesterId) || '-'}`],
      ['Pendidik / Pamong', j.teacherName],
      ['Program', PROGRAM_LABELS[j.programCode] || j.programCode.replace('_', ' ')],
      ['Rombongan Belajar', groupMap.get(j.groupId) || j.groupId],
      ['Mata Pelajaran', subjectMap.get(j.subjectId) || j.subjectId],
      ['Jadwal Pelajaran', (j.scheduleId && scheduleMap.get(j.scheduleId)) || 'Jadwal Reguler / Tambahan'],
      ['Topik Pembelajaran', j.topic],
      ['Ringkasan Kehadiran', j.attendanceSummary || '-'],
      ['Status', WORKFLOW_STATUS_LABELS[j.status]],
    ] as Array<[string, string]>,
    sections: [
      { heading: '1. Tujuan Pembelajaran', body: j.objectives || '-' },
      { heading: '2. Kegiatan Pembelajaran Terlaksana', body: j.activities || '-' },
      { heading: '3. Capaian Hasil Belajar', body: j.outcomes || '-' },
      { heading: '4. Hambatan / Kendala', body: j.obstacles || '-' },
      { heading: '5. Rencana Tindak Lanjut', body: j.followUp || '-' },
      { heading: '6. Refleksi Pendidik', body: j.reflection || '-' },
      ...(j.attachmentNote ? [{ heading: '7. Catatan Lampiran', body: j.attachmentNote }] : []),
    ],
    signatureLeftLabel: 'Kepala SPNF SKB Minahasa Tenggara',
    signatureRightLabel: 'Pendidik / Pamong Belajar',
    signatureRightName: j.teacherName,
  });

  const buildPeriodReportPayload = () => {
    const approvedCount = filtered.filter((j) => j.status === 'APPROVED').length;
    const submittedCount = filtered.filter((j) => j.status === 'SUBMITTED').length;
    const suffix =
      periodView === 'daily'
        ? `Harian_${refDate}`
        : periodView === 'weekly'
          ? `Mingguan_${weekStartStr}`
          : periodView === 'monthly'
            ? `Bulanan_${refMonth}`
            : 'Semua_Periode';
    return {
      filename: `Rekap_Jurnal_Mengajar_${suffix}`,
      title: 'Rekapitulasi Jurnal Mengajar Pendidik & Pamong Belajar',
      subtitle: `${periodSubtitle} · ${institution?.name || 'SPNF SKB Minahasa Tenggara'}`,
      orientation: 'landscape' as const,
      metadataPairs: [
        ['Periode Laporan', periodSubtitle],
        ['Total Catatan Jurnal', `${filtered.length} jurnal`],
        ['Status Persetujuan', `${approvedCount} disetujui · ${submittedCount} menunggu tinjauan`],
      ] as Array<[string, string]>,
      table: {
        headers: [
          'Tanggal',
          'Pendidik',
          'Program / Rombel / Mapel',
          'Topik & Kegiatan',
          'Presensi',
          'Capaian & Tindak Lanjut',
          'Status',
        ],
        rows: filtered.map((j) => [
          j.date,
          j.teacherName,
          `${j.programCode.replace('_', ' ')} · ${groupMap.get(j.groupId) || j.groupId} · ${subjectMap.get(j.subjectId) || j.subjectId}`,
          `${j.topic}${j.activities ? ` — ${j.activities}` : ''}`,
          j.attendanceSummary || '-',
          `Hasil: ${j.outcomes || '-'}\nKendala: ${j.obstacles || '-'}\nTindak Lanjut: ${j.followUp || '-'}`,
          WORKFLOW_STATUS_LABELS[j.status],
        ]),
      },
      signatureLeftLabel: 'Kepala SPNF SKB Minahasa Tenggara',
      signatureRightLabel: 'Koordinator Akademik / Pamong',
      signatureRightName: userProfile?.fullName || '',
    };
  };

  const handleExportPeriodReport = async (format: 'pdf' | 'docx') => {
    if (filtered.length === 0) {
      showToast('Tidak ada data jurnal pada periode terpilih untuk diekspor', 'warning');
      return;
    }
    const payload = buildPeriodReportPayload();
    if (format === 'pdf') {
      await exportOfficialPdf(institution, payload);
    } else {
      await exportOfficialDocx(institution, payload);
    }
    if (userProfile) {
      await logAudit({
        userId: userProfile.uid,
        userEmail: userProfile.email,
        userRole: userProfile.role,
        action: 'EXPORT',
        recordType: 'teaching_journals',
        recordId: `REPORT_${periodView.toUpperCase()}`,
        summary: `Mengekspor ${periodSubtitle} (${filtered.length} jurnal) ke ${format.toUpperCase()}`,
      });
    }
  };

  return (
    <div>
      <PageHeader
        title="Jurnal Mengajar Harian"
        description="Pencatatan pelaksanaan pembelajaran harian, laporan harian/mingguan/bulanan, alur persetujuan Kepala Lembaga, dan ekspor DOCX/PDF."
        actions={
          <div className="no-print flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => void handleExportPeriodReport('docx')}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-blue-700 hover:bg-blue-50"
            >
              <FileText className="h-3.5 w-3.5" />
              Laporan DOCX
            </button>
            <button
              type="button"
              onClick={() => void handleExportPeriodReport('pdf')}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-red-700 hover:bg-red-50"
            >
              <Download className="h-3.5 w-3.5" />
              Laporan PDF
            </button>
            {canCreate && (
              <button
                type="button"
                onClick={openCreate}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#17365D] px-4 py-2 text-xs font-semibold text-white hover:bg-[#1e4677]"
              >
                <Plus className="h-4 w-4" />
                Isi Jurnal Baru
              </button>
            )}
          </div>
        }
      />

      {/* Period Switch & Search */}
      <div className="mb-4 space-y-3 rounded-xl border border-slate-200 bg-white p-4">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex gap-1 rounded-lg bg-slate-100 p-1 w-fit">
              {[
                { id: 'all', label: 'Semua' },
                { id: 'daily', label: 'Laporan Harian' },
                { id: 'weekly', label: 'Laporan Mingguan' },
                { id: 'monthly', label: 'Laporan Bulanan' },
              ].map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => setPeriodView(p.id as 'all' | 'daily' | 'weekly' | 'monthly')}
                  className={`rounded-md px-3 py-1.5 text-xs font-semibold whitespace-nowrap ${
                    periodView === p.id ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
                  }`}
                >
                  {p.label}
                </button>
              ))}
            </div>

            {(periodView === 'daily' || periodView === 'weekly') && (
              <input
                type="date"
                value={refDate}
                onChange={(e) => setRefDate(e.target.value)}
                className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-mono"
              />
            )}
            {periodView === 'monthly' && (
              <input
                type="month"
                value={refMonth}
                onChange={(e) => setRefMonth(e.target.value)}
                className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-mono"
              />
            )}
          </div>

          <p className="text-xs font-medium text-slate-500">
            {periodSubtitle} ({filtered.length} catatan)
          </p>
        </div>

        <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
          <div className="relative">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cari topik, mapel, rombel, atau pendidik..."
              className="w-full rounded-lg border border-slate-300 py-1.5 pl-9 pr-3 text-xs"
            />
          </div>
          <select
            value={progFilter}
            onChange={(e) => setProgFilter(e.target.value)}
            className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs"
          >
            <option value="ALL">Semua Program</option>
            <option value="PAKET_A">Paket A</option>
            <option value="PAKET_B">Paket B</option>
            <option value="PAKET_C">Paket C</option>
          </select>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs"
          >
            <option value="ALL">Semua Status</option>
            <option value="DRAFT">Draf</option>
            <option value="SUBMITTED">Diajukan</option>
            <option value="REVISION">Perlu Revisi</option>
            <option value="APPROVED">Disetujui</option>
          </select>
        </div>
      </div>

      {filtered.length === 0 ? (
        <EmptyState
          title="Belum ada jurnal mengajar"
          description="Catat aktivitas pembelajaran harian Anda untuk dokumentasi akademik dan persetujuan Kepala Lembaga."
          icon={<NotebookPen className="h-6 w-6" />}
          action={
            canCreate && (
              <button
                type="button"
                onClick={openCreate}
                className="inline-flex items-center gap-2 rounded-lg bg-[#17365D] px-4 py-2 text-xs font-semibold text-white"
              >
                <Plus className="h-4 w-4" />
                Isi Jurnal Pertama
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
                  <th className="px-5 py-3 font-semibold">Tanggal</th>
                  <th className="px-4 py-3 font-semibold">Topik & Mata Pelajaran</th>
                  <th className="px-4 py-3 font-semibold">Program / Rombel / Pendidik</th>
                  <th className="px-4 py-3 font-semibold">Ringkasan Kehadiran</th>
                  <th className="px-4 py-3 font-semibold">Status</th>
                  <th className="px-5 py-3 text-right font-semibold">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map((j) => {
                  const isMine = j.teacherId === userProfile?.uid;
                  const editable =
                    (isMine || role === 'SUPER_ADMIN') && (j.status === 'DRAFT' || j.status === 'REVISION');
                  return (
                    <tr key={j.id} className="hover:bg-slate-50">
                      <td className="px-5 py-3 font-mono font-semibold text-slate-800 tabular-nums">{j.date}</td>
                      <td className="px-4 py-3">
                        <p className="font-semibold text-slate-900">{j.topic}</p>
                        <p className="text-[11px] text-slate-500">{subjectMap.get(j.subjectId) || j.subjectId}</p>
                      </td>
                      <td className="px-4 py-3 text-slate-600">
                        <p>
                          {j.programCode.replace('_', ' ')} · {groupMap.get(j.groupId) || j.groupId}
                        </p>
                        <p className="text-[11px] text-slate-500">{j.teacherName}</p>
                      </td>
                      <td className="px-4 py-3 text-slate-600">{j.attendanceSummary || '-'}</td>
                      <td className="px-4 py-3">
                        <StatusText status={j.status} label={WORKFLOW_STATUS_LABELS[j.status]} />
                      </td>
                      <td className="px-5 py-3 text-right">
                        <div className="inline-flex gap-1">
                          <button
                            type="button"
                            onClick={() => {
                              setReviewNote(j.reviewNote || '');
                              setViewJournal(j);
                            }}
                            title="Lihat / Tinjau"
                            className="rounded-lg border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-100"
                          >
                            <Eye className="h-3.5 w-3.5" />
                          </button>
                          {editable && (
                            <button
                              type="button"
                              onClick={() => openEdit(j)}
                              title="Edit Jurnal"
                              className="rounded-lg border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-100"
                            >
                              <Edit3 className="h-3.5 w-3.5" />
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => void exportOfficialDocx(institution, buildDocPayload(j))}
                            title="Ekspor Word (.docx)"
                            className="rounded-lg border border-slate-200 px-2 py-1 text-[11px] font-medium text-blue-700"
                          >
                            DOCX
                          </button>
                          <button
                            type="button"
                            onClick={() => void exportOfficialPdf(institution, buildDocPayload(j))}
                            title="Ekspor PDF"
                            className="rounded-lg border border-slate-200 px-2 py-1 text-[11px] font-medium text-red-700"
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

      {/* Modal Create / Edit */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editingJournal ? 'Ubah Jurnal Mengajar' : 'Isi Jurnal Mengajar Harian'}
        subtitle="Catat pelaksanaan pembelajaran harian sesuai jadwal dan data presensi nyata."
        size="2xl"
      >
        <div className="space-y-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div>
              <label className="block text-xs font-medium text-slate-700">Tanggal Mengajar *</label>
              <input
                type="date"
                value={form.date}
                onChange={(e) => setForm({ ...form, date: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700">Tahun Pelajaran *</label>
              <select
                value={form.academicYearId}
                onChange={(e) => setForm({ ...form, academicYearId: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              >
                {academicYears.map((y) => (
                  <option key={y.id} value={y.id}>
                    TA {y.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700">Semester *</label>
              <select
                value={form.semesterId}
                onChange={(e) => setForm({ ...form, semesterId: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              >
                {semesters
                  .filter((s) => s.status !== 'ARCHIVED')
                  .map((s) => (
                    <option key={s.id} value={s.id}>
                      Semester {s.name} ({yearMap.get(s.academicYearId) || ''})
                    </option>
                  ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700">Jadwal Terkait (Opsional)</label>
              <select
                value={form.scheduleId}
                onChange={(e) => {
                  const sch = schedules.find((x) => x.id === e.target.value);
                  setForm((prev) => ({
                    ...prev,
                    scheduleId: e.target.value,
                    programCode: sch?.programCode || prev.programCode,
                    groupId: sch?.groupId || prev.groupId,
                    subjectId: sch?.subjectId || prev.subjectId,
                    academicYearId: sch?.academicYearId || prev.academicYearId,
                    semesterId: sch?.semesterId || prev.semesterId,
                  }));
                }}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              >
                <option value="">-- Non-jadwal / Tambahan --</option>
                {schedules
                  .filter((s) => s.status === 'ACTIVE')
                  .map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.dayOfWeek} {s.startTime}–{s.endTime} · {subjectMap.get(s.subjectId) || s.subjectId} (
                      {groupMap.get(s.groupId) || s.groupId})
                    </option>
                  ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700">Program *</label>
              <select
                value={form.programCode}
                onChange={(e) => setForm({ ...form, programCode: e.target.value as ProgramCode })}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              >
                {Object.entries(PROGRAM_LABELS).map(([k, lbl]) => (
                  <option key={k} value={k}>
                    {lbl}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700">Rombongan Belajar *</label>
              <select
                value={form.groupId}
                onChange={(e) => {
                  const grp = groups.find((g) => g.id === e.target.value);
                  setForm({
                    ...form,
                    groupId: e.target.value,
                    programCode: grp?.programCode || form.programCode,
                  });
                }}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              >
                <option value="">-- Pilih Rombel --</option>
                {groups
                  .filter((g) => g.status === 'ACTIVE')
                  .map((g) => (
                    <option key={g.id} value={g.id}>
                      {g.name}
                    </option>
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
                {subjects
                  .filter((s) => s.status === 'ACTIVE')
                  .map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name} ({s.programCode.replace('_', ' ')})
                    </option>
                  ))}
              </select>
            </div>

            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-slate-700">Topik / Materi Pembelajaran *</label>
              <input
                type="text"
                value={form.topic}
                onChange={(e) => setForm({ ...form, topic: e.target.value })}
                placeholder="Topik pembelajaran yang dilaksanakan"
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
          </div>

          {/* AI Assistant Quick Notes Box */}
          <div className="rounded-lg border border-teal-200 bg-teal-50/50 p-4">
            <label className="block text-xs font-semibold text-teal-900">
              Asisten Bahasa Jurnal AI (Opsional)
            </label>
            <p className="mt-0.5 text-[11px] text-teal-800">
              Tuliskan catatan singkat kegiatan hari ini. Gemini AI akan menyusunnya ke dalam bahasa administrasi formal tanpa mengarang kegiatan baru.
            </p>
            <div className="mt-2 flex flex-col gap-2 sm:flex-row">
              <input
                type="text"
                value={rawNotes}
                onChange={(e) => setRawNotes(e.target.value)}
                placeholder="Contoh: diskusi teks eksposisi kelompok, 2 siswa belum paham struktur..."
                className="flex-1 rounded-lg border border-teal-300 bg-white px-3 py-2 text-sm"
              />
              <button
                type="button"
                disabled={aiBusy}
                onClick={() => void handleAiFormat()}
                className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#0D9488] px-4 py-2 text-xs font-semibold text-white hover:bg-[#0f766e] disabled:opacity-60 whitespace-nowrap"
              >
                <Sparkles className="h-3.5 w-3.5" />
                {aiBusy ? 'Merapikan...' : 'Rapikan ke Bahasa Resmi'}
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-medium text-slate-700">Tujuan Pembelajaran</label>
              <textarea
                rows={2}
                value={form.objectives}
                onChange={(e) => setForm({ ...form, objectives: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <div className="flex items-center justify-between gap-2">
                <label className="block text-xs font-medium text-slate-700">Ringkasan Kehadiran Siswa</label>
                <button
                  type="button"
                  onClick={handleSyncAttendance}
                  className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#2563EB] hover:underline"
                >
                  <Users className="h-3 w-3" />
                  Ambil Rekap Presensi
                </button>
              </div>
              <input
                type="text"
                value={form.attendanceSummary}
                onChange={(e) => setForm({ ...form, attendanceSummary: e.target.value })}
                placeholder="Contoh: Hadir 18, Sakit 1, Izin 1, Alpa 0"
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-slate-700">Kegiatan yang Dilaksanakan</label>
              <textarea
                rows={3}
                value={form.activities}
                onChange={(e) => setForm({ ...form, activities: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700">Hasil & Capaian Belajar</label>
              <textarea
                rows={2}
                value={form.outcomes}
                onChange={(e) => setForm({ ...form, outcomes: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700">Kendala / Hambatan</label>
              <textarea
                rows={2}
                value={form.obstacles}
                onChange={(e) => setForm({ ...form, obstacles: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700">Tindak Lanjut</label>
              <textarea
                rows={2}
                value={form.followUp}
                onChange={(e) => setForm({ ...form, followUp: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700">Refleksi Pendidik</label>
              <textarea
                rows={2}
                value={form.reflection}
                onChange={(e) => setForm({ ...form, reflection: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-slate-700">Catatan Lampiran / Dokumentasi (Opsional)</label>
              <input
                type="text"
                value={form.attachmentNote}
                onChange={(e) => setForm({ ...form, attachmentNote: e.target.value })}
                placeholder="Referensi lembar kerja, dokumentasi kelas, atau tautan bukti pelaksanaan"
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
          </div>

          <div className="flex flex-wrap justify-end gap-2 border-t border-slate-200 pt-4">
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              className="rounded-lg border border-slate-200 px-4 py-2 text-sm"
            >
              Batal
            </button>
            <button
              type="button"
              onClick={() => void handleSave('DRAFT')}
              className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-800"
            >
              Simpan Draf
            </button>
            <button
              type="button"
              onClick={() => void handleSave('SUBMITTED')}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#17365D] px-4 py-2 text-sm font-semibold text-white"
            >
              <Send className="h-3.5 w-3.5" />
              Ajukan Jurnal
            </button>
          </div>
        </div>
      </Modal>

      {/* View / Review Modal */}
      <Modal
        open={Boolean(viewJournal)}
        onClose={() => setViewJournal(null)}
        title={viewJournal ? `Jurnal Mengajar · ${viewJournal.date}` : 'Detail Jurnal'}
        subtitle={viewJournal ? `${viewJournal.topic} · ${viewJournal.teacherName}` : undefined}
        size="xl"
      >
        {viewJournal && (
          <div className="space-y-4 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-slate-50 p-3">
              <StatusText status={viewJournal.status} label={WORKFLOW_STATUS_LABELS[viewJournal.status]} />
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
                  onClick={() => void exportOfficialDocx(institution, buildDocPayload(viewJournal))}
                  className="inline-flex items-center gap-1 rounded border border-slate-200 bg-white px-2.5 py-1.5 font-medium text-blue-700"
                >
                  <Download className="h-3.5 w-3.5" />
                  Word (.docx)
                </button>
                <button
                  type="button"
                  onClick={() => void exportOfficialPdf(institution, buildDocPayload(viewJournal))}
                  className="inline-flex items-center gap-1 rounded border border-slate-200 bg-white px-2.5 py-1.5 font-medium text-red-700"
                >
                  <Download className="h-3.5 w-3.5" />
                  PDF
                </button>
              </div>
            </div>

            {viewJournal.reviewNote && (
              <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-amber-900">
                <strong>Catatan Peninjau:</strong> {viewJournal.reviewNote}
              </div>
            )}

            <div className="grid grid-cols-2 gap-3 rounded-lg border border-slate-200 bg-white p-3 sm:grid-cols-3">
              <div>
                <span className="text-slate-500">Program & Rombel</span>
                <p className="font-semibold text-slate-900">
                  {viewJournal.programCode.replace('_', ' ')} · {groupMap.get(viewJournal.groupId) || viewJournal.groupId}
                </p>
              </div>
              <div>
                <span className="text-slate-500">Mata Pelajaran</span>
                <p className="font-semibold text-slate-900">
                  {subjectMap.get(viewJournal.subjectId) || viewJournal.subjectId}
                </p>
              </div>
              <div>
                <span className="text-slate-500">Jadwal Terkait</span>
                <p className="font-semibold text-slate-900">
                  {(viewJournal.scheduleId && scheduleMap.get(viewJournal.scheduleId)) || 'Reguler / Tambahan'}
                </p>
              </div>
              <div>
                <span className="text-slate-500">Tahun Pelajaran / Semester</span>
                <p className="font-semibold text-slate-900">
                  {yearMap.get(viewJournal.academicYearId) || '-'} / {semMap.get(viewJournal.semesterId) || '-'}
                </p>
              </div>
              <div className="sm:col-span-2">
                <span className="text-slate-500">Ringkasan Kehadiran</span>
                <p className="font-semibold text-slate-900">{viewJournal.attendanceSummary || '-'}</p>
              </div>
            </div>

            <div className="space-y-3">
              <div>
                <h4 className="font-semibold text-slate-900">Tujuan Pembelajaran</h4>
                <p className="mt-1 whitespace-pre-wrap text-slate-700">{viewJournal.objectives || '-'}</p>
              </div>
              <div>
                <h4 className="font-semibold text-slate-900">Kegiatan Dilaksanakan</h4>
                <p className="mt-1 whitespace-pre-wrap text-slate-700">{viewJournal.activities || '-'}</p>
              </div>
              <div>
                <h4 className="font-semibold text-slate-900">Capaian Hasil Belajar</h4>
                <p className="mt-1 whitespace-pre-wrap text-slate-700">{viewJournal.outcomes || '-'}</p>
              </div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <h4 className="font-semibold text-slate-900">Kendala / Hambatan</h4>
                  <p className="mt-1 whitespace-pre-wrap text-slate-700">{viewJournal.obstacles || '-'}</p>
                </div>
                <div>
                  <h4 className="font-semibold text-slate-900">Tindak Lanjut</h4>
                  <p className="mt-1 whitespace-pre-wrap text-slate-700">{viewJournal.followUp || '-'}</p>
                </div>
              </div>
              <div>
                <h4 className="font-semibold text-slate-900">Refleksi Pendidik</h4>
                <p className="mt-1 whitespace-pre-wrap text-slate-700">{viewJournal.reflection || '-'}</p>
              </div>
              {viewJournal.attachmentNote && (
                <div>
                  <h4 className="font-semibold text-slate-900">Catatan Lampiran</h4>
                  <p className="mt-1 whitespace-pre-wrap text-slate-700">{viewJournal.attachmentNote}</p>
                </div>
              )}
            </div>

            {canReview && (viewJournal.status === 'SUBMITTED' || viewJournal.status === 'REVISION') && (
              <div className="border-t border-slate-200 pt-4">
                <label className="block text-xs font-medium text-slate-700">Catatan Kepala Lembaga</label>
                <textarea
                  rows={2}
                  value={reviewNote}
                  onChange={(e) => setReviewNote(e.target.value)}
                  placeholder="Wajib diisi jika mengembalikan jurnal untuk revisi..."
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                />
                <div className="mt-3 flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => void handleReview(viewJournal, 'REVISION')}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-amber-300 bg-amber-50 px-3.5 py-2 text-xs font-semibold text-amber-800"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    Kembalikan Revisi
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleReview(viewJournal, 'APPROVED')}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-3.5 py-2 text-xs font-semibold text-white"
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    Setujui Jurnal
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
