import React, { useMemo, useState } from 'react';
import {
  Archive,
  CheckCircle2,
  Download,
  Edit3,
  Eye,
  FileText,
  Plus,
  Printer,
  RotateCcw,
  Search,
  Send,
  Sparkles,
} from 'lucide-react';
import { EmptyState, Modal, PageHeader, StatusText } from '../../components/UI';
import { useAuth } from '../../contexts/AuthContext';
import { useToast } from '../../contexts/ToastContext';
import { generateLessonPlanDraft } from '../../services/aiService';
import { exportOfficialDocx, exportOfficialPdf } from '../../services/documentExportService';
import {
  createDocument,
  createNotification,
  logAudit,
  updateDocument,
} from '../../services/firestoreService';
import {
  LEARNING_MODE_LABELS,
  PROGRAM_LABELS,
  PROGRAM_PHASES,
  WORKFLOW_STATUS_LABELS,
  type AcademicYear,
  type CurriculumReference,
  type LearningGroup,
  type LearningMode,
  type LessonPlan,
  type PhaseCode,
  type ProgramCode,
  type Semester,
  type Subject,
} from '../../types';

export function LessonPlansModule({
  lessonPlans,
  academicYears,
  semesters,
  groups,
  subjects,
  curriculumRefs,
}: {
  lessonPlans: LessonPlan[];
  academicYears: AcademicYear[];
  semesters: Semester[];
  groups: LearningGroup[];
  subjects: Subject[];
  curriculumRefs: CurriculumReference[];
}) {
  const { userProfile, institution } = useAuth();
  const { showToast } = useToast();
  const role = userProfile?.role || 'TEACHER';
  const canCreate = ['SUPER_ADMIN', 'ACADEMIC_ADMIN', 'LEARNING_TUTOR', 'TEACHER'].includes(role);
  const canReview = role === 'HEAD_OF_INSTITUTION' || role === 'SUPER_ADMIN';

  const [search, setSearch] = useState('');
  const [yearFilter, setYearFilter] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [progFilter, setProgFilter] = useState('ALL');
  const [modalOpen, setModalOpen] = useState(false);
  const [editingPlan, setEditingPlan] = useState<LessonPlan | null>(null);
  const [viewPlan, setViewPlan] = useState<LessonPlan | null>(null);
  const [reviewNote, setReviewNote] = useState('');
  const [aiGenerating, setAiGenerating] = useState(false);
  const [studentChars, setStudentChars] = useState('');
  const [selectedRefId, setSelectedRefId] = useState('');

  const [form, setForm] = useState({
    academicYearId: academicYears.find((y) => y.isActive)?.id || academicYears[0]?.id || '',
    semesterId: semesters.find((s) => s.isActive)?.id || semesters[0]?.id || '',
    programCode: 'PAKET_C' as ProgramCode,
    phaseCode: 'E' as PhaseCode,
    groupId: '',
    subjectId: '',
    topic: '',
    durationMinutes: 90,
    learningMode: 'TATAP_MUKA' as LearningMode,
    cp: '',
    tp: '',
    atp: '',
    materials: '',
    objectives: '',
    methods: '',
    activities: '',
    resources: '',
    media: '',
    assessmentStrategy: '',
    differentiation: '',
    deepLearningMindful: '',
    deepLearningMeaningful: '',
    deepLearningJoyful: '',
    reflection: '',
    followUp: '',
    aiGenerated: false,
  });

  const yearMap = useMemo(() => new Map(academicYears.map((y) => [y.id, y.name])), [academicYears]);
  const semMap = useMemo(() => new Map(semesters.map((s) => [s.id, s.name])), [semesters]);
  const groupMap = useMemo(() => new Map(groups.map((g) => [g.id, g.name])), [groups]);
  const subjectMap = useMemo(() => new Map(subjects.map((s) => [s.id, s.name])), [subjects]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return lessonPlans.filter((p) => {
      if (statusFilter === 'ALL' && p.status === 'ARCHIVED') return false;
      if (statusFilter !== 'ALL' && p.status !== statusFilter) return false;
      if (progFilter !== 'ALL' && p.programCode !== progFilter) return false;
      if (yearFilter !== 'ALL' && p.academicYearId !== yearFilter) return false;
      if (q) {
        const subName = (subjectMap.get(p.subjectId) || p.subjectId).toLowerCase();
        const grpName = (groupMap.get(p.groupId) || p.groupId).toLowerCase();
        if (
          !p.topic.toLowerCase().includes(q) &&
          !p.teacherName.toLowerCase().includes(q) &&
          !subName.includes(q) &&
          !grpName.includes(q)
        ) {
          return false;
        }
      }
      return true;
    });
  }, [lessonPlans, statusFilter, progFilter, yearFilter, search, subjectMap, groupMap]);

  const activeCurriculumRefs = useMemo(
    () => curriculumRefs.filter((c) => c.status === 'ACTIVE'),
    [curriculumRefs]
  );

  const openCreate = () => {
    setEditingPlan(null);
    setStudentChars('');
    setSelectedRefId('');
    setForm({
      academicYearId: academicYears.find((y) => y.isActive)?.id || academicYears[0]?.id || '',
      semesterId: semesters.find((s) => s.isActive)?.id || semesters[0]?.id || '',
      programCode: 'PAKET_C',
      phaseCode: 'E',
      groupId: '',
      subjectId: '',
      topic: '',
      durationMinutes: 90,
      learningMode: 'TATAP_MUKA',
      cp: '',
      tp: '',
      atp: '',
      materials: '',
      objectives: '',
      methods: '',
      activities: '',
      resources: '',
      media: '',
      assessmentStrategy: '',
      differentiation: '',
      deepLearningMindful: '',
      deepLearningMeaningful: '',
      deepLearningJoyful: '',
      reflection: '',
      followUp: '',
      aiGenerated: false,
    });
    setModalOpen(true);
  };

  const openEdit = (p: LessonPlan) => {
    setEditingPlan(p);
    setSelectedRefId('');
    setForm({
      academicYearId: p.academicYearId,
      semesterId: p.semesterId,
      programCode: p.programCode,
      phaseCode: p.phaseCode,
      groupId: p.groupId,
      subjectId: p.subjectId,
      topic: p.topic,
      durationMinutes: p.durationMinutes || 90,
      learningMode: p.learningMode,
      cp: p.cp || '',
      tp: p.tp || '',
      atp: p.atp || '',
      materials: p.materials || '',
      objectives: p.objectives || '',
      methods: p.methods || '',
      activities: p.activities || '',
      resources: p.resources || '',
      media: p.media || '',
      assessmentStrategy: p.assessmentStrategy || '',
      differentiation: p.differentiation || '',
      deepLearningMindful: p.deepLearningMindful || '',
      deepLearningMeaningful: p.deepLearningMeaningful || '',
      deepLearningJoyful: p.deepLearningJoyful || '',
      reflection: p.reflection || '',
      followUp: p.followUp || '',
      aiGenerated: Boolean(p.aiGenerated),
    });
    setModalOpen(true);
  };

  const loadSpecificCurriculumRef = (ref: CurriculumReference) => {
    setSelectedRefId(ref.id);
    setForm((prev) => ({
      ...prev,
      programCode: ref.programCode,
      phaseCode: ref.phaseCode,
      learningMode: ref.learningMode || prev.learningMode,
      cp: ref.cp || prev.cp,
      tp: ref.tp || prev.tp,
      atp: ref.atp || prev.atp,
      materials: ref.materials || prev.materials,
      assessmentStrategy: ref.assessmentRef || prev.assessmentStrategy,
    }));
    showToast(`Referensi kurikulum "${ref.subjectName}" (v${ref.version}) dimuat`, 'info');
  };

  const applyCurriculumReference = (subjectId: string, prog: ProgramCode, phase: PhaseCode) => {
    const subName = subjectMap.get(subjectId) || '';
    const ref = activeCurriculumRefs.find(
      (c) =>
        c.programCode === prog &&
        c.phaseCode === phase &&
        (c.subjectId === subjectId || c.subjectName.toLowerCase() === subName.toLowerCase())
    );
    if (ref) {
      loadSpecificCurriculumRef(ref);
    }
  };

  const handleGenerateAi = async () => {
    if (!userProfile) return;
    if (!form.subjectId || form.topic.trim().length < 2) {
      showToast('Pilih Mata Pelajaran dan isi Topik (min. 2 karakter) terlebih dahulu', 'error');
      return;
    }
    if (!form.cp.trim()) {
      showToast(
        'Capaian Pembelajaran (CP) resmi wajib diisi',
        'warning',
        'Sesuai aturan kurikulum, masukkan CP resmi atau muat dari referensi kurikulum terlebih dahulu agar AI tidak mengarang.'
      );
      return;
    }

    setAiGenerating(true);
    try {
      const selectedRef = activeCurriculumRefs.find((r) => r.id === selectedRefId);
      const draft = await generateLessonPlanDraft(
        {
          institutionName: institution?.name || 'SPNF SKB Minahasa Tenggara',
          academicYear: yearMap.get(form.academicYearId) || '',
          semester: semMap.get(form.semesterId) || '',
          program: PROGRAM_LABELS[form.programCode],
          phase: form.phaseCode,
          subjectName: subjectMap.get(form.subjectId) || form.subjectId,
          topic: form.topic.trim(),
          durationMinutes: Number(form.durationMinutes) || 90,
          learningMode: LEARNING_MODE_LABELS[form.learningMode],
          cp: form.cp,
          tp: form.tp,
          atp: form.atp,
          materials: form.materials,
          assessmentRef: selectedRef?.assessmentRef || form.assessmentStrategy,
          studentCharacteristics: studentChars,
        },
        { uid: userProfile.uid, email: userProfile.email, role: userProfile.role }
      );
      setForm((prev) => ({
        ...prev,
        atp: prev.atp.trim() ? prev.atp : draft.atp || '',
        objectives: draft.objectives || prev.objectives,
        materials: prev.materials.trim() ? prev.materials : draft.materials || '',
        methods: draft.methods || prev.methods,
        activities: draft.activities || prev.activities,
        resources: draft.resources || prev.resources,
        media: draft.media || prev.media,
        assessmentStrategy: draft.assessmentStrategy || prev.assessmentStrategy,
        differentiation: draft.differentiation || prev.differentiation,
        deepLearningMindful: draft.deepLearningMindful || prev.deepLearningMindful,
        deepLearningMeaningful: draft.deepLearningMeaningful || prev.deepLearningMeaningful,
        deepLearningJoyful: draft.deepLearningJoyful || prev.deepLearningJoyful,
        reflection: draft.reflection || prev.reflection,
        followUp: draft.followUp || prev.followUp,
        aiGenerated: true,
      }));
      showToast('Draf RPP berhasil disusun oleh Gemini AI', 'success', 'Harap tinjau dan sesuaikan sebelum disimpan.');
    } catch (err) {
      showToast('Gagal menghasilkan draf RPP', 'error', err instanceof Error ? err.message : undefined);
    } finally {
      setAiGenerating(false);
    }
  };

  const handleSave = async (targetStatus: 'DRAFT' | 'SUBMITTED') => {
    if (!userProfile) return;
    const ayId = form.academicYearId || academicYears[0]?.id || '';
    const semId = form.semesterId || semesters[0]?.id || '';
    const trimmedTopic = form.topic.trim();
    if (!ayId || !semId || !form.groupId || !form.subjectId || trimmedTopic.length < 2) {
      showToast('Tahun Pelajaran, Semester, Rombel, Mapel, dan Topik (min. 2 karakter) wajib diisi', 'error');
      return;
    }

    const duration = Math.min(1000, Math.max(0, Number(form.durationMinutes) || 90));

    try {
      const payload = {
        academicYearId: ayId,
        semesterId: semId,
        programCode: form.programCode,
        phaseCode: form.phaseCode,
        groupId: form.groupId,
        subjectId: form.subjectId,
        teacherId: editingPlan?.teacherId || userProfile.uid,
        teacherName: editingPlan?.teacherName || userProfile.fullName,
        topic: trimmedTopic.slice(0, 250),
        durationMinutes: duration,
        learningMode: form.learningMode,
        cp: form.cp.slice(0, 4000),
        tp: form.tp.slice(0, 4000),
        atp: form.atp.slice(0, 4000),
        materials: form.materials.slice(0, 4000),
        objectives: form.objectives.slice(0, 3000),
        methods: form.methods.slice(0, 2000),
        activities: form.activities.slice(0, 6000),
        resources: form.resources.slice(0, 2000),
        media: form.media.slice(0, 2000),
        assessmentStrategy: form.assessmentStrategy.slice(0, 3000),
        differentiation: form.differentiation.slice(0, 2000),
        deepLearningMindful: form.deepLearningMindful.slice(0, 1500),
        deepLearningMeaningful: form.deepLearningMeaningful.slice(0, 1500),
        deepLearningJoyful: form.deepLearningJoyful.slice(0, 1500),
        reflection: form.reflection.slice(0, 2000),
        followUp: form.followUp.slice(0, 2000),
        aiGenerated: Boolean(form.aiGenerated),
        reviewNote: editingPlan?.reviewNote || '',
        reviewedBy: editingPlan?.reviewedBy || '',
        status: targetStatus,
      };
      if (editingPlan) {
        await updateDocument('lesson_plans', editingPlan.id, payload, userProfile.uid);
        await logAudit({
          userId: userProfile.uid,
          userEmail: userProfile.email,
          userRole: userProfile.role,
          action: targetStatus === 'SUBMITTED' ? 'SUBMIT' : 'UPDATE',
          recordType: 'lesson_plans',
          recordId: editingPlan.id,
          summary: `${targetStatus === 'SUBMITTED' ? 'Mengajukan' : 'Memperbarui'} RPP: ${trimmedTopic}`,
        });
      } else {
        const id = await createDocument('lesson_plans', payload, userProfile.uid);
        await logAudit({
          userId: userProfile.uid,
          userEmail: userProfile.email,
          userRole: userProfile.role,
          action: targetStatus === 'SUBMITTED' ? 'SUBMIT' : 'CREATE',
          recordType: 'lesson_plans',
          recordId: id,
          summary: `Membuat RPP (${targetStatus}): ${trimmedTopic}`,
        });
      }

      if (targetStatus === 'SUBMITTED') {
        await createNotification({
          targetRole: 'HEAD_OF_INSTITUTION',
          title: 'Pengajuan RPP Baru',
          message: `${userProfile.fullName} mengajukan RPP "${trimmedTopic}" untuk ditinjau.`,
          type: 'INFO',
          linkModule: 'lesson-plans',
          createdBy: userProfile.uid,
        });
      }

      showToast(targetStatus === 'SUBMITTED' ? 'RPP diajukan untuk persetujuan' : 'Draf RPP disimpan', 'success');
      setModalOpen(false);
    } catch (err) {
      showToast('Gagal menyimpan RPP', 'error', err instanceof Error ? err.message : undefined);
    }
  };

  const handleArchive = async (plan: LessonPlan) => {
    if (!userProfile) return;
    try {
      await updateDocument('lesson_plans', plan.id, { status: 'ARCHIVED' }, userProfile.uid);
      await logAudit({
        userId: userProfile.uid,
        userEmail: userProfile.email,
        userRole: userProfile.role,
        action: 'ARCHIVE',
        recordType: 'lesson_plans',
        recordId: plan.id,
        summary: `Mengarsipkan RPP: ${plan.topic}`,
      });
      showToast('RPP diarsipkan', 'info');
    } catch (err) {
      showToast('Gagal mengarsipkan RPP', 'error', err instanceof Error ? err.message : undefined);
    }
  };

  const handleReviewDecision = async (plan: LessonPlan, decision: 'APPROVED' | 'REVISION') => {
    if (!canReview || !userProfile) return;
    if (decision === 'REVISION' && !reviewNote.trim()) {
      showToast('Catatan revisi wajib diisi saat mengembalikan dokumen', 'error');
      return;
    }
    try {
      await updateDocument(
        'lesson_plans',
        plan.id,
        {
          status: decision,
          reviewNote: reviewNote.trim().slice(0, 1000),
          reviewedBy: userProfile.uid,
        },
        userProfile.uid
      );
      await createNotification({
        targetUid: plan.teacherId,
        title: decision === 'APPROVED' ? 'RPP Disetujui' : 'RPP Dikembalikan untuk Revisi',
        message:
          decision === 'APPROVED'
            ? `RPP "${plan.topic}" telah disetujui oleh Kepala Lembaga.`
            : `RPP "${plan.topic}" memerlukan revisi: ${reviewNote.trim()}`,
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
        summary: `${decision === 'APPROVED' ? 'Menyetujui' : 'Mengembalikan'} RPP: ${plan.topic}`,
      });
      showToast(decision === 'APPROVED' ? 'RPP disetujui' : 'RPP dikembalikan untuk revisi', 'success');
      setViewPlan(null);
      setReviewNote('');
    } catch (err) {
      showToast('Gagal memproses tinjauan RPP', 'error', err instanceof Error ? err.message : undefined);
    }
  };

  const buildDocPayload = (p: LessonPlan) => ({
    filename: `RPP_${p.topic.replace(/\s+/g, '_')}`,
    title: 'Rencana Pelaksanaan Pembelajaran (Modul Ajar)',
    subtitle: `${PROGRAM_LABELS[p.programCode]} · Fase ${p.phaseCode} · ${LEARNING_MODE_LABELS[p.learningMode]}`,
    metadataPairs: [
      [
        'Identitas Lembaga',
        `${institution?.name || 'SPNF SKB Minahasa Tenggara'}${institution?.npsn ? ` (NPSN: ${institution.npsn})` : ''}`,
      ],
      ['Tahun Pelajaran / Semester', `${yearMap.get(p.academicYearId) || '-'} / Semester ${semMap.get(p.semesterId) || '-'}`],
      ['Program & Fase', `${PROGRAM_LABELS[p.programCode]} · Fase ${p.phaseCode}`],
      ['Rombongan Belajar', groupMap.get(p.groupId) || p.groupId],
      ['Mata Pelajaran', subjectMap.get(p.subjectId) || p.subjectId],
      ['Topik Pembelajaran', p.topic],
      ['Alokasi Waktu', `${p.durationMinutes || 90} Menit`],
      ['Pendidik / Pamong', p.teacherName],
      ['Status Dokumen', WORKFLOW_STATUS_LABELS[p.status]],
    ] as Array<[string, string]>,
    sections: [
      { heading: '1. Capaian Pembelajaran (CP)', body: p.cp || '-' },
      { heading: '2. Tujuan Pembelajaran (TP)', body: p.tp || '-' },
      { heading: '3. Alur Tujuan Pembelajaran (ATP)', body: p.atp || '-' },
      { heading: '4. Tujuan Pembelajaran Spesifik', body: p.objectives || '-' },
      { heading: '5. Materi Pembelajaran', body: p.materials || '-' },
      {
        heading: '6. Metode, Sumber & Media Belajar',
        body: `Metode Pembelajaran: ${p.methods || '-'}\nSumber Belajar: ${p.resources || '-'}\nMedia Belajar: ${p.media || '-'}`,
      },
      {
        heading: '7. Prinsip Pembelajaran Mendalam (Deep Learning)',
        body: `• Berkesadaran (Mindful): ${p.deepLearningMindful || '-'}\n• Bermakna (Meaningful): ${p.deepLearningMeaningful || '-'}\n• Menggembirakan (Joyful): ${p.deepLearningJoyful || '-'}`,
      },
      { heading: '8. Langkah Kegiatan Pembelajaran', body: p.activities || '-' },
      {
        heading: '9. Metode / Strategi Asesmen & Diferensiasi',
        body: `Asesmen: ${p.assessmentStrategy || '-'}\n\nDiferensiasi: ${p.differentiation || '-'}`,
      },
      {
        heading: '10. Refleksi Pembelajaran & Rencana Tindak Lanjut',
        body: `Refleksi: ${p.reflection || '-'}\n\nTindak Lanjut: ${p.followUp || '-'}`,
      },
    ],
    signatureLeftLabel: 'Kepala SPNF SKB Minahasa Tenggara',
    signatureRightLabel: 'Pendidik / Pamong Belajar',
    signatureRightName: p.teacherName,
  });

  return (
    <div>
      <PageHeader
        title="Rencana Pembelajaran (RPP / Modul Ajar)"
        description="Penyusunan rencana pembelajaran terstruktur berbasis referensi kurikulum resmi dan asisten draf Gemini AI."
        actions={
          canCreate && (
            <button
              type="button"
              onClick={openCreate}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#17365D] px-4 py-2 text-xs font-semibold text-white hover:bg-[#1e4677]"
            >
              <Plus className="h-4 w-4" />
              Buat RPP Baru
            </button>
          )
        }
      />

      {/* Filters */}
      <div className="mb-4 grid grid-cols-1 gap-3 rounded-xl border border-slate-200 bg-white p-4 sm:grid-cols-2 lg:grid-cols-5">
        <div className="relative lg:col-span-2">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Cari topik, mata pelajaran, rombel, atau pendidik..."
            className="w-full rounded-lg border border-slate-300 py-2 pl-9 pr-3 text-xs"
          />
        </div>
        <select
          value={yearFilter}
          onChange={(e) => setYearFilter(e.target.value)}
          className="rounded-lg border border-slate-300 px-3 py-2 text-xs"
        >
          <option value="ALL">Semua Tahun Pelajaran</option>
          {academicYears.map((y) => (
            <option key={y.id} value={y.id}>
              TA {y.name}
            </option>
          ))}
        </select>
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
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="rounded-lg border border-slate-300 px-3 py-2 text-xs"
        >
          <option value="ALL">Semua Status Aktif</option>
          <option value="DRAFT">Draf</option>
          <option value="SUBMITTED">Diajukan (Menunggu Persetujuan)</option>
          <option value="REVISION">Perlu Revisi</option>
          <option value="APPROVED">Disetujui</option>
          <option value="ARCHIVED">Diarsipkan</option>
        </select>
      </div>

      {filtered.length === 0 ? (
        <EmptyState
          title="Belum ada RPP / Modul Ajar"
          description="Buat rencana pembelajaran baru secara manual atau gunakan bantuan draf Gemini AI berdasarkan CP resmi."
          icon={<FileText className="h-6 w-6" />}
          action={
            canCreate && (
              <button
                type="button"
                onClick={openCreate}
                className="inline-flex items-center gap-2 rounded-lg bg-[#17365D] px-4 py-2 text-xs font-semibold text-white"
              >
                <Plus className="h-4 w-4" />
                Buat RPP Pertama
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
                  <th className="px-5 py-3 font-semibold">Topik Pembelajaran</th>
                  <th className="px-4 py-3 font-semibold">Mapel & Rombel</th>
                  <th className="px-4 py-3 font-semibold">Periode</th>
                  <th className="px-4 py-3 font-semibold">Pendidik</th>
                  <th className="px-4 py-3 font-semibold">Status</th>
                  <th className="px-5 py-3 text-right font-semibold">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map((p) => {
                  const isMine = p.teacherId === userProfile?.uid;
                  const editable =
                    (isMine || role === 'SUPER_ADMIN') && (p.status === 'DRAFT' || p.status === 'REVISION');
                  return (
                    <tr key={p.id} className="hover:bg-slate-50">
                      <td className="px-5 py-3">
                        <p className="font-semibold text-slate-900">{p.topic}</p>
                        <p className="text-[11px] text-slate-500">
                          {p.programCode.replace('_', ' ')} · Fase {p.phaseCode} ·{' '}
                          {LEARNING_MODE_LABELS[p.learningMode]} · {p.durationMinutes} menit
                        </p>
                      </td>
                      <td className="px-4 py-3 text-slate-700">
                        <p>{subjectMap.get(p.subjectId) || p.subjectId}</p>
                        <p className="text-[11px] text-slate-500">{groupMap.get(p.groupId) || p.groupId}</p>
                      </td>
                      <td className="px-4 py-3 text-slate-600">
                        {yearMap.get(p.academicYearId) || '-'} / {semMap.get(p.semesterId) || '-'}
                      </td>
                      <td className="px-4 py-3 text-slate-600">{p.teacherName}</td>
                      <td className="px-4 py-3">
                        <StatusText status={p.status} label={WORKFLOW_STATUS_LABELS[p.status]} />
                      </td>
                      <td className="px-5 py-3 text-right">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => {
                              setReviewNote(p.reviewNote || '');
                              setViewPlan(p);
                            }}
                            title="Lihat / Tinjau"
                            className="rounded-lg border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-100"
                          >
                            <Eye className="h-3.5 w-3.5" />
                          </button>
                          {editable && (
                            <>
                              <button
                                type="button"
                                onClick={() => openEdit(p)}
                                title="Edit RPP"
                                className="rounded-lg border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-100"
                              >
                                <Edit3 className="h-3.5 w-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => void handleArchive(p)}
                                title="Arsipkan Draf"
                                className="rounded-lg border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-100"
                              >
                                <Archive className="h-3.5 w-3.5" />
                              </button>
                            </>
                          )}
                          <button
                            type="button"
                            onClick={() => void exportOfficialDocx(institution, buildDocPayload(p))}
                            title="Ekspor Word (.docx)"
                            className="rounded-lg border border-slate-200 px-2 py-1 text-[11px] font-medium text-blue-700 hover:bg-blue-50"
                          >
                            DOCX
                          </button>
                          <button
                            type="button"
                            onClick={() => void exportOfficialPdf(institution, buildDocPayload(p))}
                            title="Ekspor PDF"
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

      {/* Create / Edit Modal */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editingPlan ? 'Ubah Rencana Pembelajaran' : 'Buat Rencana Pembelajaran Baru'}
        subtitle="Lengkapi identitas lembaga, periode, dan referensi kurikulum resmi, lalu gunakan Gemini AI bila memerlukan draf."
        size="2xl"
      >
        <div className="space-y-4">
          {/* Identitas Lembaga */}
          <div className="rounded-lg border border-slate-200 bg-slate-50 px-4 py-3 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="font-semibold text-slate-900">
                  {institution?.name || 'SPNF SKB Minahasa Tenggara'}
                </p>
                <p className="text-slate-600">
                  {institution?.address || 'Kabupaten Minahasa Tenggara, Sulawesi Utara'}
                  {institution?.npsn ? ` · NPSN: ${institution.npsn}` : ''}
                </p>
              </div>
              <div className="text-right">
                <span className="text-slate-500">Penyusun:</span>{' '}
                <span className="font-semibold text-slate-900">
                  {editingPlan?.teacherName || userProfile?.fullName}
                </span>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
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
              <label className="block text-xs font-medium text-slate-700">Moda Pembelajaran *</label>
              <select
                value={form.learningMode}
                onChange={(e) => setForm({ ...form, learningMode: e.target.value as LearningMode })}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              >
                {Object.entries(LEARNING_MODE_LABELS).map(([k, lbl]) => (
                  <option key={k} value={k}>
                    {lbl}
                  </option>
                ))}
              </select>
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
                  <option key={k} value={k}>
                    {lbl}
                  </option>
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
                  <option key={ph} value={ph}>
                    Fase {ph}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700">Rombel *</label>
              <select
                value={form.groupId}
                onChange={(e) => {
                  const grp = groups.find((g) => g.id === e.target.value);
                  setForm({
                    ...form,
                    groupId: e.target.value,
                    programCode: grp?.programCode || form.programCode,
                    phaseCode: grp?.phaseCode || form.phaseCode,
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
                onChange={(e) => {
                  setForm({ ...form, subjectId: e.target.value });
                  applyCurriculumReference(e.target.value, form.programCode, form.phaseCode);
                }}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              >
                <option value="">-- Pilih Mata Pelajaran --</option>
                {subjects
                  .filter((s) => s.status === 'ACTIVE')
                  .map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name} ({s.programCode.replace('_', ' ')} Fase {s.phaseCode})
                    </option>
                  ))}
              </select>
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-slate-700">
                Muat dari Referensi Kurikulum Resmi (Opsional)
              </label>
              <select
                value={selectedRefId}
                onChange={(e) => {
                  const found = activeCurriculumRefs.find((r) => r.id === e.target.value);
                  if (found) loadSpecificCurriculumRef(found);
                  else setSelectedRefId('');
                }}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              >
                <option value="">-- Pilih Dokumen Referensi Kurikulum Tersimpan --</option>
                {activeCurriculumRefs.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.subjectName} · {r.programCode.replace('_', ' ')} Fase {r.phaseCode} (v{r.version})
                  </option>
                ))}
              </select>
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-slate-700">Topik / Materi Pokok *</label>
              <input
                type="text"
                value={form.topic}
                onChange={(e) => setForm({ ...form, topic: e.target.value })}
                placeholder="Tuliskan topik utama pertemuan pembelajaran"
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700">Alokasi Waktu (Menit)</label>
              <input
                type="number"
                min={10}
                max={1000}
                value={form.durationMinutes}
                onChange={(e) => setForm({ ...form, durationMinutes: Number(e.target.value) })}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm"
              />
            </div>
            <div className="sm:col-span-3">
              <label className="block text-xs font-medium text-slate-700">
                Karakteristik & Kebutuhan Warga Belajar (Opsional, untuk penyesuaian draf AI)
              </label>
              <input
                type="text"
                value={studentChars}
                onChange={(e) => setStudentChars(e.target.value)}
                placeholder="Mis. Warga belajar dewasa pekerja, variasi kemampuan literasi, fokus praktik terapan"
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div>
              <label className="block text-xs font-medium text-slate-700">Capaian Pembelajaran (CP) Resmi *</label>
              <textarea
                rows={3}
                value={form.cp}
                onChange={(e) => setForm({ ...form, cp: e.target.value })}
                placeholder="Otomatis terisi jika referensi kurikulum tersedia, atau masukkan CP resmi di sini."
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700">Tujuan Pembelajaran (TP)</label>
              <textarea
                rows={3}
                value={form.tp}
                onChange={(e) => setForm({ ...form, tp: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700">Alur Tujuan Pembelajaran (ATP)</label>
              <textarea
                rows={3}
                value={form.atp}
                onChange={(e) => setForm({ ...form, atp: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
          </div>

          <div className="flex flex-col gap-2 rounded-lg border border-teal-200 bg-teal-50/60 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="text-xs text-teal-900">
              <strong>Generator Draf RPP Gemini AI:</strong> Menyusun draf editable lengkap berdasarkan referensi kurikulum (CP/TP/ATP) dan masukan Anda.
            </div>
            <button
              type="button"
              disabled={aiGenerating}
              onClick={() => void handleGenerateAi()}
              className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#0D9488] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#0f766e] disabled:opacity-60 whitespace-nowrap"
            >
              <Sparkles className="h-3.5 w-3.5" />
              {aiGenerating ? 'Menyusun Draf...' : 'Susun Draf dengan AI'}
            </button>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-medium text-slate-700">Tujuan Pembelajaran Spesifik</label>
              <textarea
                rows={2}
                value={form.objectives}
                onChange={(e) => setForm({ ...form, objectives: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700">Materi Pembelajaran</label>
              <textarea
                rows={2}
                value={form.materials}
                onChange={(e) => setForm({ ...form, materials: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700">Metode Pembelajaran</label>
              <input
                type="text"
                value={form.methods}
                onChange={(e) => setForm({ ...form, methods: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700">Sumber Belajar</label>
              <input
                type="text"
                value={form.resources}
                onChange={(e) => setForm({ ...form, resources: e.target.value })}
                placeholder="Buku modul kesetaraan, tautan sumber belajar, lingkungan sekitar"
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-slate-700">Media & Alat Bantu Belajar</label>
              <input
                type="text"
                value={form.media}
                onChange={(e) => setForm({ ...form, media: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-slate-700">Kegiatan Pembelajaran (Pendahuluan, Inti, Penutup)</label>
              <textarea
                rows={4}
                value={form.activities}
                onChange={(e) => setForm({ ...form, activities: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700">Metode & Strategi Asesmen</label>
              <textarea
                rows={2}
                value={form.assessmentStrategy}
                onChange={(e) => setForm({ ...form, assessmentStrategy: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700">Strategi Diferensiasi</label>
              <textarea
                rows={2}
                value={form.differentiation}
                onChange={(e) => setForm({ ...form, differentiation: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700">Prinsip Berkesadaran (Mindful)</label>
              <textarea
                rows={2}
                value={form.deepLearningMindful}
                onChange={(e) => setForm({ ...form, deepLearningMindful: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700">Prinsip Bermakna (Meaningful)</label>
              <textarea
                rows={2}
                value={form.deepLearningMeaningful}
                onChange={(e) => setForm({ ...form, deepLearningMeaningful: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-slate-700">Prinsip Menggembirakan (Joyful)</label>
              <textarea
                rows={2}
                value={form.deepLearningJoyful}
                onChange={(e) => setForm({ ...form, deepLearningJoyful: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700">Refleksi Pembelajaran</label>
              <textarea
                rows={2}
                value={form.reflection}
                onChange={(e) => setForm({ ...form, reflection: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700">Rencana Tindak Lanjut</label>
              <textarea
                rows={2}
                value={form.followUp}
                onChange={(e) => setForm({ ...form, followUp: e.target.value })}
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
              className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-800 hover:bg-slate-50"
            >
              Simpan Draf
            </button>
            <button
              type="button"
              onClick={() => void handleSave('SUBMITTED')}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#17365D] px-4 py-2 text-sm font-semibold text-white hover:bg-[#1e4677]"
            >
              <Send className="h-3.5 w-3.5" />
              Ajukan ke Kepala Lembaga
            </button>
          </div>
        </div>
      </Modal>

      {/* View / Review Modal */}
      <Modal
        open={Boolean(viewPlan)}
        onClose={() => setViewPlan(null)}
        title={viewPlan?.topic || 'Detail RPP'}
        subtitle={
          viewPlan
            ? `${PROGRAM_LABELS[viewPlan.programCode]} · Fase ${viewPlan.phaseCode} · Oleh ${viewPlan.teacherName}`
            : undefined
        }
        size="xl"
      >
        {viewPlan && (
          <div className="space-y-4 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-slate-50 p-3">
              <StatusText status={viewPlan.status} label={WORKFLOW_STATUS_LABELS[viewPlan.status]} />
              <div className="flex flex-wrap gap-2">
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
                  onClick={() => void exportOfficialDocx(institution, buildDocPayload(viewPlan))}
                  className="inline-flex items-center gap-1 rounded border border-slate-200 bg-white px-2.5 py-1.5 font-medium text-blue-700"
                >
                  <Download className="h-3.5 w-3.5" />
                  Word (.docx)
                </button>
                <button
                  type="button"
                  onClick={() => void exportOfficialPdf(institution, buildDocPayload(viewPlan))}
                  className="inline-flex items-center gap-1 rounded border border-slate-200 bg-white px-2.5 py-1.5 font-medium text-red-700"
                >
                  <Download className="h-3.5 w-3.5" />
                  PDF
                </button>
              </div>
            </div>

            {viewPlan.reviewNote && (
              <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-amber-900">
                <strong>Catatan Peninjau:</strong> {viewPlan.reviewNote}
              </div>
            )}

            <div className="grid grid-cols-2 gap-3 rounded-lg border border-slate-200 bg-white p-3 sm:grid-cols-3">
              <div>
                <span className="text-slate-500">Satuan Pendidikan</span>
                <p className="font-semibold text-slate-900">{institution?.name || 'SPNF SKB Minahasa Tenggara'}</p>
              </div>
              <div>
                <span className="text-slate-500">Tahun Pelajaran / Semester</span>
                <p className="font-semibold text-slate-900">
                  {yearMap.get(viewPlan.academicYearId) || '-'} / {semMap.get(viewPlan.semesterId) || '-'}
                </p>
              </div>
              <div>
                <span className="text-slate-500">Rombel & Mapel</span>
                <p className="font-semibold text-slate-900">
                  {groupMap.get(viewPlan.groupId) || viewPlan.groupId} · {subjectMap.get(viewPlan.subjectId) || viewPlan.subjectId}
                </p>
              </div>
            </div>

            <div className="space-y-3">
              <div>
                <h4 className="font-semibold text-slate-900">Capaian Pembelajaran (CP)</h4>
                <p className="mt-1 whitespace-pre-wrap text-slate-700">{viewPlan.cp || '-'}</p>
              </div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <h4 className="font-semibold text-slate-900">Tujuan Pembelajaran (TP)</h4>
                  <p className="mt-1 whitespace-pre-wrap text-slate-700">{viewPlan.tp || '-'}</p>
                </div>
                <div>
                  <h4 className="font-semibold text-slate-900">Alur Tujuan Pembelajaran (ATP)</h4>
                  <p className="mt-1 whitespace-pre-wrap text-slate-700">{viewPlan.atp || '-'}</p>
                </div>
              </div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <h4 className="font-semibold text-slate-900">Tujuan Pembelajaran Spesifik</h4>
                  <p className="mt-1 whitespace-pre-wrap text-slate-700">{viewPlan.objectives || '-'}</p>
                </div>
                <div>
                  <h4 className="font-semibold text-slate-900">Materi Pembelajaran</h4>
                  <p className="mt-1 whitespace-pre-wrap text-slate-700">{viewPlan.materials || '-'}</p>
                </div>
              </div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div>
                  <h4 className="font-semibold text-slate-900">Metode Pembelajaran</h4>
                  <p className="mt-1 whitespace-pre-wrap text-slate-700">{viewPlan.methods || '-'}</p>
                </div>
                <div>
                  <h4 className="font-semibold text-slate-900">Sumber Belajar</h4>
                  <p className="mt-1 whitespace-pre-wrap text-slate-700">{viewPlan.resources || '-'}</p>
                </div>
                <div>
                  <h4 className="font-semibold text-slate-900">Media Belajar</h4>
                  <p className="mt-1 whitespace-pre-wrap text-slate-700">{viewPlan.media || '-'}</p>
                </div>
              </div>
              <div>
                <h4 className="font-semibold text-slate-900">Pembelajaran Mendalam (Mindful · Meaningful · Joyful)</h4>
                <p className="mt-1 text-slate-700">Berkesadaran: {viewPlan.deepLearningMindful || '-'}</p>
                <p className="mt-1 text-slate-700">Bermakna: {viewPlan.deepLearningMeaningful || '-'}</p>
                <p className="mt-1 text-slate-700">Menggembirakan: {viewPlan.deepLearningJoyful || '-'}</p>
              </div>
              <div>
                <h4 className="font-semibold text-slate-900">Kegiatan Pembelajaran</h4>
                <p className="mt-1 whitespace-pre-wrap text-slate-700">{viewPlan.activities || '-'}</p>
              </div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <h4 className="font-semibold text-slate-900">Metode / Strategi Asesmen</h4>
                  <p className="mt-1 whitespace-pre-wrap text-slate-700">{viewPlan.assessmentStrategy || '-'}</p>
                </div>
                <div>
                  <h4 className="font-semibold text-slate-900">Diferensiasi</h4>
                  <p className="mt-1 whitespace-pre-wrap text-slate-700">{viewPlan.differentiation || '-'}</p>
                </div>
              </div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <h4 className="font-semibold text-slate-900">Refleksi Pembelajaran</h4>
                  <p className="mt-1 whitespace-pre-wrap text-slate-700">{viewPlan.reflection || '-'}</p>
                </div>
                <div>
                  <h4 className="font-semibold text-slate-900">Rencana Tindak Lanjut</h4>
                  <p className="mt-1 whitespace-pre-wrap text-slate-700">{viewPlan.followUp || '-'}</p>
                </div>
              </div>
            </div>

            {canReview && (viewPlan.status === 'SUBMITTED' || viewPlan.status === 'REVISION') && (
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
                    onClick={() => void handleReviewDecision(viewPlan, 'REVISION')}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-amber-300 bg-amber-50 px-3.5 py-2 text-xs font-semibold text-amber-800 hover:bg-amber-100"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    Kembalikan untuk Revisi
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleReviewDecision(viewPlan, 'APPROVED')}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-800"
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    Setujui RPP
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
