import React, { useMemo, useState } from 'react';
import {
  Archive,
  BookOpen,
  CopyPlus,
  Download,
  Edit3,
  FileSpreadsheet,
  FileText,
  Plus,
  RotateCcw,
  Search,
  Upload,
} from 'lucide-react';
import { EmptyState, Modal, PageHeader, StatusText } from '../../components/UI';
import { useAuth } from '../../contexts/AuthContext';
import { useToast } from '../../contexts/ToastContext';
import { createDocument, logAudit, updateDocument } from '../../services/firestoreService';
import {
  exportExcelWorkbook,
  exportOfficialDocx,
  exportOfficialPdf,
  parseExcelFile,
} from '../../services/documentExportService';
import {
  LEARNING_MODE_LABELS,
  PROGRAM_LABELS,
  PROGRAM_PHASES,
  type AcademicYear,
  type CurriculumReference,
  type LearningMode,
  type PhaseCode,
  type ProgramCode,
  type Subject,
} from '../../types';

const DEFAULT_FORM = {
  curriculumName: 'Kurikulum Merdeka Kesetaraan',
  version: '2025.1',
  regulationRef: 'Permendikdasmen No. 13 Tahun 2025',
  effectiveDate: '2026-07-13',
  academicYearId: '',
  programCode: 'PAKET_C' as ProgramCode,
  phaseCode: 'E' as PhaseCode,
  subjectId: '',
  subjectName: '',
  learningMode: 'TATAP_MUKA' as LearningMode,
  skk: 2,
  cp: '',
  tp: '',
  atp: '',
  materials: '',
  assessmentRef: '',
  empowermentContent: '',
  vocationalContent: '',
  localContent: '',
};

function suggestNextVersion(current: string): string {
  const trimmed = current.trim();
  const match = trimmed.match(/^(.*?)(\d+)$/);
  if (match) {
    return `${match[1]}${Number(match[2]) + 1}`;
  }
  return trimmed ? `${trimmed}.1` : '2025.2';
}

export function CurriculumModule({
  curriculumRefs,
  academicYears,
  subjects,
}: {
  curriculumRefs: CurriculumReference[];
  academicYears: AcademicYear[];
  subjects: Subject[];
}) {
  const { userProfile, institution } = useAuth();
  const { showToast } = useToast();
  const canManage = userProfile?.role === 'SUPER_ADMIN' || userProfile?.role === 'ACADEMIC_ADMIN';

  const [search, setSearch] = useState('');
  const [progFilter, setProgFilter] = useState('ALL');
  const [yearFilter, setYearFilter] = useState('ALL');
  const [versionFilter, setVersionFilter] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState('ACTIVE');

  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [cloneSource, setCloneSource] = useState<{ id: string; version: string } | null>(null);
  const [archivePrevOnClone, setArchivePrevOnClone] = useState(true);
  const [viewItem, setViewItem] = useState<CurriculumReference | null>(null);
  const [form, setForm] = useState(DEFAULT_FORM);

  const yearMap = useMemo(() => new Map(academicYears.map((y) => [y.id, y.name])), [academicYears]);

  const availableVersions = useMemo(() => {
    const set = new Set<string>();
    curriculumRefs.forEach((c) => {
      if (c.version) set.add(c.version);
    });
    return Array.from(set).sort().reverse();
  }, [curriculumRefs]);

  const filtered = useMemo(() => {
    return curriculumRefs.filter((c) => {
      const q = search.toLowerCase();
      const matchSearch =
        !q ||
        c.subjectName.toLowerCase().includes(q) ||
        c.curriculumName.toLowerCase().includes(q) ||
        c.regulationRef.toLowerCase().includes(q) ||
        c.version.toLowerCase().includes(q);
      const matchProg = progFilter === 'ALL' || c.programCode === progFilter;
      const matchYear = yearFilter === 'ALL' || c.academicYearId === yearFilter;
      const matchVer = versionFilter === 'ALL' || c.version === versionFilter;
      const matchStatus = statusFilter === 'ALL' || c.status === statusFilter;
      return matchSearch && matchProg && matchYear && matchVer && matchStatus;
    });
  }, [curriculumRefs, search, progFilter, yearFilter, versionFilter, statusFilter]);

  const openCreate = () => {
    setEditingId(null);
    setCloneSource(null);
    setForm({
      ...DEFAULT_FORM,
      academicYearId: academicYears.find((y) => y.isActive)?.id || academicYears[0]?.id || '',
    });
    setModalOpen(true);
  };

  const openEdit = (item: CurriculumReference) => {
    setEditingId(item.id);
    setCloneSource(null);
    setForm({
      curriculumName: item.curriculumName,
      version: item.version,
      regulationRef: item.regulationRef,
      effectiveDate: item.effectiveDate || '',
      academicYearId: item.academicYearId,
      programCode: item.programCode,
      phaseCode: item.phaseCode,
      subjectId: item.subjectId || '',
      subjectName: item.subjectName,
      learningMode: item.learningMode,
      skk: item.skk,
      cp: item.cp || '',
      tp: item.tp || '',
      atp: item.atp || '',
      materials: item.materials || '',
      assessmentRef: item.assessmentRef || '',
      empowermentContent: item.empowermentContent || '',
      vocationalContent: item.vocationalContent || '',
      localContent: item.localContent || '',
    });
    setModalOpen(true);
  };

  const openCloneNewVersion = (item: CurriculumReference) => {
    setEditingId(null);
    setCloneSource({ id: item.id, version: item.version });
    setArchivePrevOnClone(true);
    setViewItem(null);
    setForm({
      curriculumName: item.curriculumName,
      version: suggestNextVersion(item.version),
      regulationRef: item.regulationRef,
      effectiveDate: new Date().toISOString().slice(0, 10),
      academicYearId:
        academicYears.find((y) => y.isActive)?.id || item.academicYearId || academicYears[0]?.id || '',
      programCode: item.programCode,
      phaseCode: item.phaseCode,
      subjectId: item.subjectId || '',
      subjectName: item.subjectName,
      learningMode: item.learningMode,
      skk: item.skk,
      cp: item.cp || '',
      tp: item.tp || '',
      atp: item.atp || '',
      materials: item.materials || '',
      assessmentRef: item.assessmentRef || '',
      empowermentContent: item.empowermentContent || '',
      vocationalContent: item.vocationalContent || '',
      localContent: item.localContent || '',
    });
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canManage || !userProfile) return;
    const trimmedSubject = form.subjectName.trim();
    const trimmedCur = form.curriculumName.trim();
    const trimmedReg = form.regulationRef.trim();
    const trimmedVer = form.version.trim();

    if (trimmedSubject.length < 2 || trimmedCur.length < 2 || trimmedReg.length < 2 || !trimmedVer || !form.academicYearId) {
      showToast('Lengkapi Nama Kurikulum, Versi, Regulasi, Tahun Pelajaran, dan Mata Pelajaran (min. 2 karakter)', 'error');
      return;
    }

    const skkVal = Number(form.skk);
    if (Number.isNaN(skkVal) || skkVal < 0 || skkVal > 100) {
      showToast('Alokasi SKK harus antara 0 hingga 100', 'error');
      return;
    }

    try {
      const payload = {
        curriculumName: trimmedCur.slice(0, 200),
        version: trimmedVer.slice(0, 60),
        regulationRef: trimmedReg.slice(0, 200),
        effectiveDate: form.effectiveDate.slice(0, 20),
        academicYearId: form.academicYearId,
        programCode: form.programCode,
        phaseCode: form.phaseCode,
        subjectId: form.subjectId,
        subjectName: trimmedSubject.slice(0, 150),
        learningMode: form.learningMode,
        skk: skkVal || 0,
        cp: form.cp.slice(0, 4000),
        tp: form.tp.slice(0, 4000),
        atp: form.atp.slice(0, 4000),
        materials: form.materials.slice(0, 4000),
        assessmentRef: form.assessmentRef.slice(0, 2000),
        empowermentContent: form.empowermentContent.slice(0, 2000),
        vocationalContent: form.vocationalContent.slice(0, 2000),
        localContent: form.localContent.slice(0, 2000),
        status: 'ACTIVE',
      };
      if (editingId) {
        await updateDocument('curriculum_references', editingId, payload, userProfile.uid);
        await logAudit({
          userId: userProfile.uid,
          userEmail: userProfile.email,
          userRole: userProfile.role,
          action: 'UPDATE',
          recordType: 'curriculum_references',
          recordId: editingId,
          summary: `Memperbarui referensi kurikulum ${trimmedSubject} (v${trimmedVer})`,
        });
        showToast('Referensi kurikulum diperbarui', 'success');
      } else {
        const id = await createDocument('curriculum_references', payload, userProfile.uid);
        if (cloneSource && archivePrevOnClone) {
          await updateDocument(
            'curriculum_references',
            cloneSource.id,
            { status: 'ARCHIVED' },
            userProfile.uid
          );
        }
        await logAudit({
          userId: userProfile.uid,
          userEmail: userProfile.email,
          userRole: userProfile.role,
          action: 'CREATE',
          recordType: 'curriculum_references',
          recordId: id,
          summary: cloneSource
            ? `Membuat versi baru v${trimmedVer} referensi kurikulum ${trimmedSubject} (dari v${cloneSource.version})`
            : `Menambahkan referensi kurikulum ${trimmedSubject} (${trimmedReg})`,
        });
        showToast(
          cloneSource ? `Versi baru v${trimmedVer} referensi kurikulum disimpan` : 'Referensi kurikulum disimpan',
          'success'
        );
      }
      setModalOpen(false);
      setCloneSource(null);
      setEditingId(null);
    } catch (err) {
      showToast('Gagal menyimpan referensi kurikulum', 'error', err instanceof Error ? err.message : undefined);
    }
  };

  const handleToggleArchive = async (item: CurriculumReference) => {
    if (!canManage || !userProfile) return;
    const nextStatus = item.status === 'ARCHIVED' ? 'ACTIVE' : 'ARCHIVED';
    try {
      await updateDocument('curriculum_references', item.id, { status: nextStatus }, userProfile.uid);
      await logAudit({
        userId: userProfile.uid,
        userEmail: userProfile.email,
        userRole: userProfile.role,
        action: nextStatus === 'ARCHIVED' ? 'ARCHIVE' : 'UPDATE',
        recordType: 'curriculum_references',
        recordId: item.id,
        summary: `${nextStatus === 'ARCHIVED' ? 'Mengarsipkan' : 'Mengaktifkan'} kurikulum ${item.subjectName} (v${item.version})`,
      });
      showToast(`Referensi kurikulum ${nextStatus === 'ARCHIVED' ? 'diarsipkan' : 'diaktifkan'}`, 'info');
    } catch (err) {
      showToast('Gagal mengubah status kurikulum', 'error', err instanceof Error ? err.message : undefined);
    }
  };

  const handleImportSpreadsheet = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !canManage || !userProfile) return;
    e.target.value = '';
    const ayId = academicYears.find((y) => y.isActive)?.id || academicYears[0]?.id || '';
    if (!ayId) {
      showToast('Tambahkan Tahun Pelajaran terlebih dahulu', 'error');
      return;
    }

    try {
      const rows = await parseExcelFile(file);
      let imported = 0;
      let skipped = 0;
      for (const row of rows) {
        const subjectName = String(row['Mata Pelajaran'] || row['subjectName'] || '').trim();
        if (subjectName.length < 2) {
          skipped += 1;
          continue;
        }
        const progRaw = String(row['Program'] || 'PAKET_C').toUpperCase().replace(/\s+/g, '_');
        const programCode: ProgramCode =
          progRaw === 'PAKET_A' || progRaw === 'PAKET_B' || progRaw === 'PAKET_C' ? progRaw : 'PAKET_C';
        const phaseRaw = String(row['Fase'] || PROGRAM_PHASES[programCode][0]).toUpperCase();
        const phaseCode: PhaseCode = PROGRAM_PHASES[programCode].includes(phaseRaw as PhaseCode)
          ? (phaseRaw as PhaseCode)
          : PROGRAM_PHASES[programCode][0];
        const modeRaw = String(row['Moda'] || 'TATAP_MUKA').toUpperCase().replace(/\s+/g, '_');
        const learningMode: LearningMode =
          modeRaw === 'TUTORIAL' || modeRaw === 'MANDIRI' ? modeRaw : 'TATAP_MUKA';
        const skkNum = Math.min(100, Math.max(0, Number(row['SKK'] ?? 2) || 0));

        await createDocument(
          'curriculum_references',
          {
            curriculumName: String(row['Nama Kurikulum'] || 'Kurikulum Merdeka Kesetaraan').trim().slice(0, 200),
            version: String(row['Versi'] || '2025.1').trim().slice(0, 60),
            regulationRef: String(row['Dasar Regulasi'] || 'Permendikdasmen No. 13 Tahun 2025').trim().slice(0, 200),
            effectiveDate: String(row['Tanggal Berlaku'] || '2026-07-13').trim().slice(0, 20),
            academicYearId: ayId,
            programCode,
            phaseCode,
            subjectId: '',
            subjectName: subjectName.slice(0, 150),
            learningMode,
            skk: skkNum,
            cp: String(row['CP'] || '').slice(0, 4000),
            tp: String(row['TP'] || '').slice(0, 4000),
            atp: String(row['ATP'] || '').slice(0, 4000),
            materials: String(row['Materi'] || '').slice(0, 4000),
            assessmentRef: String(row['Referensi Asesmen'] || '').slice(0, 2000),
            empowermentContent: String(row['Muatan Pemberdayaan'] || '').slice(0, 2000),
            vocationalContent: String(row['Muatan Keterampilan'] || '').slice(0, 2000),
            localContent: String(row['Muatan Lokal'] || '').slice(0, 2000),
            status: 'ACTIVE',
          },
          userProfile.uid
        );
        imported += 1;
      }
      if (imported > 0) {
        await logAudit({
          userId: userProfile.uid,
          userEmail: userProfile.email,
          userRole: userProfile.role,
          action: 'CREATE',
          recordType: 'curriculum_references',
          recordId: 'BULK_IMPORT',
          summary: `Mengimpor ${imported} referensi kurikulum dari berkas ${file.name}`,
        });
      }
      showToast(
        `Berhasil mengimpor ${imported} referensi kurikulum${skipped > 0 ? ` (${skipped} baris dilewati)` : ''}`,
        imported > 0 ? 'success' : 'warning'
      );
    } catch (err) {
      showToast('Gagal mengimpor dokumen Excel/CSV kurikulum', 'error', err instanceof Error ? err.message : undefined);
    }
  };

  const handleImportTextDraft = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !canManage) return;
    e.target.value = '';
    if (file.size > 2 * 1024 * 1024) {
      showToast('Ukuran dokumen teks maksimal 2 MB', 'error');
      return;
    }
    try {
      const rawText = (await file.text()).trim();
      if (!rawText) {
        showToast('Berkas dokumen kosong', 'error');
        return;
      }
      setEditingId(null);
      setCloneSource(null);
      setForm({
        ...DEFAULT_FORM,
        academicYearId: academicYears.find((y) => y.isActive)?.id || academicYears[0]?.id || '',
        cp: rawText.slice(0, 4000),
      });
      setModalOpen(true);
      showToast('Teks dokumen resmi dimuat ke draf CP. Lengkapi metadata mata pelajaran lalu simpan.', 'info');
    } catch (err) {
      showToast('Gagal membaca berkas dokumen teks', 'error', err instanceof Error ? err.message : undefined);
    }
  };

  const handleExportTemplate = () => {
    exportExcelWorkbook('Template_Referensi_Kurikulum_Resmi', [
      {
        name: 'Referensi Kurikulum',
        rows: [
          {
            'Nama Kurikulum': 'Kurikulum Nasional Kesetaraan',
            Versi: '2025.1',
            'Dasar Regulasi': 'Permendikdasmen No. 13 Tahun 2025',
            'Tanggal Berlaku': '2026-07-13',
            Program: 'PAKET_C',
            Fase: 'E',
            'Mata Pelajaran': 'Bahasa Indonesia',
            Moda: 'TATAP_MUKA',
            SKK: 2,
            CP: '',
            TP: '',
            ATP: '',
            Materi: '',
            'Referensi Asesmen': '',
            'Muatan Pemberdayaan': '',
            'Muatan Keterampilan': '',
            'Muatan Lokal': '',
          },
        ],
      },
    ]);
  };

  const handleExportListExcel = async () => {
    exportExcelWorkbook('Referensi_Kurikulum_SKB_Mitra', [
      {
        name: 'Referensi Kurikulum',
        rows: filtered.map((c) => ({
          'Mata Pelajaran': c.subjectName,
          Program: c.programCode.replace('_', ' '),
          Fase: `Fase ${c.phaseCode}`,
          Moda: LEARNING_MODE_LABELS[c.learningMode],
          SKK: c.skk,
          Versi: c.version,
          'Tahun Pelajaran': yearMap.get(c.academicYearId) || '-',
          'Dasar Regulasi': c.regulationRef,
          'Tanggal Berlaku': c.effectiveDate || '-',
          CP: c.cp || '',
          TP: c.tp || '',
          ATP: c.atp || '',
          Materi: c.materials || '',
          'Referensi Asesmen': c.assessmentRef || '',
          'Muatan Pemberdayaan': c.empowermentContent || '',
          'Muatan Keterampilan': c.vocationalContent || '',
          'Muatan Lokal': c.localContent || '',
          Status: c.status,
        })),
      },
    ]);
    if (userProfile) {
      await logAudit({
        userId: userProfile.uid,
        userEmail: userProfile.email,
        userRole: userProfile.role,
        action: 'EXPORT',
        recordType: 'curriculum_references',
        recordId: 'LIST_XLSX',
        summary: `Mengekspor ${filtered.length} referensi kurikulum ke Excel`,
      });
    }
  };

  const handleExportListPdf = async () => {
    await exportOfficialPdf(institution, {
      filename: 'Referensi_Kurikulum_SKB_Mitra',
      title: 'Daftar Referensi Kurikulum Kesetaraan',
      subtitle: `SPNF SKB Minahasa Tenggara · ${filtered.length} Dokumen Referensi`,
      orientation: 'landscape',
      table: {
        headers: ['Mata Pelajaran', 'Program / Fase', 'Moda', 'SKK', 'Versi', 'Regulasi', 'Status'],
        rows: filtered.map((c) => [
          c.subjectName,
          `${c.programCode.replace('_', ' ')} · Fase ${c.phaseCode}`,
          LEARNING_MODE_LABELS[c.learningMode],
          `${c.skk} SKK`,
          `v${c.version}`,
          c.regulationRef,
          c.status === 'ACTIVE' ? 'Berlaku' : 'Arsip',
        ]),
      },
      signatureLeftLabel: 'Kepala SPNF SKB Minahasa Tenggara',
    });
  };

  const buildSingleDocPayload = (item: CurriculumReference) => ({
    filename: `Kurikulum_${item.subjectName.replace(/\s+/g, '_')}_v${item.version}`,
    title: `Referensi Kurikulum: ${item.subjectName}`,
    subtitle: `${item.curriculumName} · Versi ${item.version}`,
    metadataPairs: [
      ['Program & Fase', `${item.programCode.replace('_', ' ')} · Fase ${item.phaseCode}`],
      ['Tahun Pelajaran', yearMap.get(item.academicYearId) || '-'],
      ['Dasar Regulasi', item.regulationRef],
      ['Tanggal Berlaku', item.effectiveDate || '-'],
      ['Moda & Alokasi', `${LEARNING_MODE_LABELS[item.learningMode]} · ${item.skk} SKK`],
    ] as Array<[string, string]>,
    sections: [
      { heading: 'Capaian Pembelajaran (CP)', body: item.cp || '-' },
      { heading: 'Tujuan Pembelajaran (TP)', body: item.tp || '-' },
      { heading: 'Alur Tujuan Pembelajaran (ATP)', body: item.atp || '-' },
      { heading: 'Materi Pembelajaran', body: item.materials || '-' },
      { heading: 'Referensi Asesmen', body: item.assessmentRef || '-' },
      { heading: 'Muatan Pemberdayaan', body: item.empowermentContent || '-' },
      { heading: 'Muatan Keterampilan / Vokasi', body: item.vocationalContent || '-' },
      { heading: 'Muatan Lokal', body: item.localContent || '-' },
    ],
    signatureLeftLabel: 'Kepala SPNF SKB Minahasa Tenggara',
  });

  return (
    <div>
      <PageHeader
        title="Manajemen Kurikulum Fleksibel"
        description="Pengelolaan CP, TP, ATP, materi, referensi asesmen, SKK, muatan pemberdayaan/keterampilan/lokal serta manajemen versi dokumen resmi."
        actions={
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => void handleExportListExcel()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              <Download className="h-3.5 w-3.5 text-emerald-700" />
              Ekspor Excel
            </button>
            <button
              type="button"
              onClick={() => void handleExportListPdf()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              <Download className="h-3.5 w-3.5 text-red-600" />
              Ekspor PDF
            </button>
            {canManage && (
              <>
                <button
                  type="button"
                  onClick={handleExportTemplate}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
                >
                  <FileSpreadsheet className="h-3.5 w-3.5 text-emerald-700" />
                  Template Excel
                </button>
                <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50">
                  <Upload className="h-3.5 w-3.5 text-[#2563EB]" />
                  <span>Impor Excel/CSV</span>
                  <input type="file" accept=".xlsx,.xls,.csv" onChange={handleImportSpreadsheet} className="hidden" />
                </label>
                <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50">
                  <FileText className="h-3.5 w-3.5 text-[#0D9488]" />
                  <span>Muat Teks Resmi</span>
                  <input type="file" accept=".txt,.md" onChange={handleImportTextDraft} className="hidden" />
                </label>
                <button
                  type="button"
                  onClick={openCreate}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#17365D] px-4 py-2 text-xs font-semibold text-white hover:bg-[#1e4677]"
                >
                  <Plus className="h-4 w-4" />
                  Tambah Referensi
                </button>
              </>
            )}
          </div>
        }
      />

      {/* Info Notice on Official References */}
      <div className="mb-4 rounded-xl border border-slate-200 bg-white px-5 py-3.5 text-xs text-slate-600">
        <strong className="text-slate-900">Catatan Tata Kelola Kurikulum:</strong> Sistem tidak mengarang teks resmi CP, TP, ATP, atau alokasi SKK. Admin Akademik dapat menginput, membuat versi baru, atau mengimpor lampiran resmi Kemendikdasmen (seperti Permendikdasmen No. 13 Tahun 2025 atau regulasi terbaru) sesuai tahun pelajaran yang berlaku.
      </div>

      {/* Filters */}
      <div className="mb-4 grid grid-cols-1 gap-3 rounded-xl border border-slate-200 bg-white p-4 sm:grid-cols-2 lg:grid-cols-6">
        <div className="relative lg:col-span-2">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Cari mata pelajaran, versi, atau regulasi..."
            className="w-full rounded-lg border border-slate-300 py-2 pl-9 pr-3 text-sm"
          />
        </div>
        <select
          value={progFilter}
          onChange={(e) => setProgFilter(e.target.value)}
          className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
        >
          <option value="ALL">Semua Program</option>
          <option value="PAKET_A">Paket A</option>
          <option value="PAKET_B">Paket B</option>
          <option value="PAKET_C">Paket C</option>
        </select>
        <select
          value={yearFilter}
          onChange={(e) => setYearFilter(e.target.value)}
          className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
        >
          <option value="ALL">Semua Tahun Pelajaran</option>
          {academicYears.map((y) => (
            <option key={y.id} value={y.id}>
              TA {y.name}
            </option>
          ))}
        </select>
        <select
          value={versionFilter}
          onChange={(e) => setVersionFilter(e.target.value)}
          className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
        >
          <option value="ALL">Semua Versi</option>
          {availableVersions.map((v) => (
            <option key={v} value={v}>
              Versi {v}
            </option>
          ))}
        </select>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
        >
          <option value="ACTIVE">Versi Berlaku</option>
          <option value="ARCHIVED">Diarsipkan</option>
          <option value="ALL">Semua Status</option>
        </select>
      </div>

      {filtered.length === 0 ? (
        <EmptyState
          title="Belum ada referensi kurikulum tercatat"
          description="Tambahkan atau impor referensi CP, TP, ATP, dan SKK resmi untuk Paket A, B, atau C."
          icon={<BookOpen className="h-6 w-6" />}
          action={
            canManage && (
              <button
                type="button"
                onClick={openCreate}
                className="inline-flex items-center gap-2 rounded-lg bg-[#17365D] px-4 py-2 text-xs font-semibold text-white"
              >
                <Plus className="h-4 w-4" />
                Tambah Referensi Kurikulum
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
                  <th className="px-5 py-3 font-semibold">Mata Pelajaran & Regulasi</th>
                  <th className="px-4 py-3 font-semibold">Program / Fase</th>
                  <th className="px-4 py-3 font-semibold">Moda & SKK</th>
                  <th className="px-4 py-3 font-semibold">Versi / TA</th>
                  <th className="px-4 py-3 font-semibold">Status</th>
                  <th className="px-5 py-3 text-right font-semibold">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map((item) => (
                  <tr key={item.id} className="hover:bg-slate-50">
                    <td className="px-5 py-3">
                      <button
                        type="button"
                        onClick={() => setViewItem(item)}
                        className="text-left font-semibold text-[#17365D] hover:underline"
                      >
                        {item.subjectName}
                      </button>
                      <p className="text-[11px] text-slate-500">{item.regulationRef}</p>
                    </td>
                    <td className="px-4 py-3 text-slate-700">
                      {item.programCode.replace('_', ' ')} · Fase {item.phaseCode}
                    </td>
                    <td className="px-4 py-3 text-slate-600">
                      {LEARNING_MODE_LABELS[item.learningMode]} · {item.skk} SKK
                    </td>
                    <td className="px-4 py-3 text-slate-600">
                      v{item.version} · {yearMap.get(item.academicYearId) || '-'}
                    </td>
                    <td className="px-4 py-3">
                      <StatusText status={item.status} label={item.status === 'ACTIVE' ? 'Berlaku' : 'Arsip'} />
                    </td>
                    <td className="px-5 py-3 text-right">
                      <div className="inline-flex gap-1">
                        <button
                          type="button"
                          onClick={() => void exportOfficialDocx(institution, buildSingleDocPayload(item))}
                          title="Unduh Word (.docx)"
                          className="rounded-lg border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-100"
                        >
                          <FileText className="h-3.5 w-3.5 text-[#2563EB]" />
                        </button>
                        {canManage && (
                          <>
                            <button
                              type="button"
                              onClick={() => openCloneNewVersion(item)}
                              title="Buat Versi Baru"
                              className="rounded-lg border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-100"
                            >
                              <CopyPlus className="h-3.5 w-3.5 text-[#0D9488]" />
                            </button>
                            <button
                              type="button"
                              onClick={() => openEdit(item)}
                              title="Ubah Referensi"
                              className="rounded-lg border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-100"
                            >
                              <Edit3 className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleToggleArchive(item)}
                              title={item.status === 'ARCHIVED' ? 'Aktifkan kembali' : 'Arsipkan'}
                              className="rounded-lg border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-100"
                            >
                              {item.status === 'ARCHIVED' ? (
                                <RotateCcw className="h-3.5 w-3.5 text-emerald-700" />
                              ) : (
                                <Archive className="h-3.5 w-3.5" />
                              )}
                            </button>
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Create / Edit / Clone Version Modal */}
      <Modal
        open={modalOpen}
        onClose={() => {
          setModalOpen(false);
          setCloneSource(null);
          setEditingId(null);
        }}
        title={
          editingId
            ? 'Ubah Referensi Kurikulum'
            : cloneSource
              ? `Buat Versi Baru Kurikulum (dari v${cloneSource.version})`
              : 'Tambah Referensi Kurikulum Resmi'
        }
        size="xl"
      >
        <form onSubmit={handleSave} className="space-y-4">
          {cloneSource && (
            <div className="rounded-lg border border-teal-200 bg-teal-50/70 p-3 text-xs text-teal-900">
              <p className="font-semibold">Pembuatan Versi Baru Referensi Kurikulum</p>
              <label className="mt-1.5 inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={archivePrevOnClone}
                  onChange={(e) => setArchivePrevOnClone(e.target.checked)}
                />
                Arsipkan versi sebelumnya (v{cloneSource.version}) secara otomatis setelah versi baru disimpan
              </label>
            </div>
          )}

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div>
              <label className="block text-xs font-medium text-slate-700">Nama Kurikulum *</label>
              <input
                type="text"
                required
                value={form.curriculumName}
                onChange={(e) => setForm({ ...form, curriculumName: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700">Versi *</label>
              <input
                type="text"
                required
                value={form.version}
                onChange={(e) => setForm({ ...form, version: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700">Tanggal Berlaku</label>
              <input
                type="date"
                value={form.effectiveDate}
                onChange={(e) => setForm({ ...form, effectiveDate: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-slate-700">Dasar Regulasi Kemendikdasmen *</label>
              <input
                type="text"
                required
                value={form.regulationRef}
                onChange={(e) => setForm({ ...form, regulationRef: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700">Tahun Pelajaran *</label>
              <select
                required
                value={form.academicYearId}
                onChange={(e) => setForm({ ...form, academicYearId: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              >
                {academicYears.map((y) => (
                  <option key={y.id} value={y.id}>
                    {y.name}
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
              <label className="block text-xs font-medium text-slate-700">Mata Pelajaran *</label>
              <input
                type="text"
                required
                list="subject-suggestions"
                value={form.subjectName}
                onChange={(e) => {
                  const matched = subjects.find((s) => s.name === e.target.value);
                  setForm({ ...form, subjectName: e.target.value, subjectId: matched?.id || '' });
                }}
                placeholder="Nama mata pelajaran"
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
              <datalist id="subject-suggestions">
                {subjects.map((s) => (
                  <option key={s.id} value={s.name} />
                ))}
              </datalist>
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
              <label className="block text-xs font-medium text-slate-700">Alokasi SKK *</label>
              <input
                type="number"
                min={0}
                max={100}
                value={form.skk}
                onChange={(e) => setForm({ ...form, skk: Number(e.target.value) })}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-medium text-slate-700">Capaian Pembelajaran (CP) Resmi</label>
              <textarea
                rows={3}
                value={form.cp}
                onChange={(e) => setForm({ ...form, cp: e.target.value })}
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
            <div>
              <label className="block text-xs font-medium text-slate-700">Materi Pembelajaran Pokok</label>
              <textarea
                rows={3}
                value={form.materials}
                onChange={(e) => setForm({ ...form, materials: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-slate-700">Referensi Asesmen & Penilaian</label>
              <textarea
                rows={2}
                value={form.assessmentRef}
                onChange={(e) => setForm({ ...form, assessmentRef: e.target.value })}
                placeholder="Acuan asesmen diagnostik, formatif, sumatif, atau kriteria ketercapaian tujuan pembelajaran (KKTP)..."
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div>
              <label className="block text-xs font-medium text-slate-700">Muatan Pemberdayaan</label>
              <input
                type="text"
                value={form.empowermentContent}
                onChange={(e) => setForm({ ...form, empowermentContent: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700">Muatan Keterampilan / Vokasi</label>
              <input
                type="text"
                value={form.vocationalContent}
                onChange={(e) => setForm({ ...form, vocationalContent: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700">Muatan Lokal</label>
              <input
                type="text"
                value={form.localContent}
                onChange={(e) => setForm({ ...form, localContent: e.target.value })}
                placeholder="Konten muatan lokal Minahasa Tenggara"
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => {
                setModalOpen(false);
                setCloneSource(null);
                setEditingId(null);
              }}
              className="rounded-lg border border-slate-200 px-4 py-2 text-sm"
            >
              Batal
            </button>
            <button type="submit" className="rounded-lg bg-[#17365D] px-4 py-2 text-sm font-semibold text-white">
              Simpan Referensi
            </button>
          </div>
        </form>
      </Modal>

      {/* View Detail Modal */}
      <Modal
        open={Boolean(viewItem)}
        onClose={() => setViewItem(null)}
        title={viewItem?.subjectName || 'Detail Referensi Kurikulum'}
        subtitle={
          viewItem
            ? `${viewItem.curriculumName} v${viewItem.version} · ${viewItem.regulationRef}`
            : undefined
        }
        size="xl"
      >
        {viewItem && (
          <div className="space-y-4 text-xs">
            <div className="grid grid-cols-2 gap-3 rounded-lg bg-slate-50 p-3 sm:grid-cols-5">
              <div>
                <span className="text-slate-500">Program</span>
                <p className="font-semibold text-slate-900">{viewItem.programCode.replace('_', ' ')}</p>
              </div>
              <div>
                <span className="text-slate-500">Fase</span>
                <p className="font-semibold text-slate-900">Fase {viewItem.phaseCode}</p>
              </div>
              <div>
                <span className="text-slate-500">Moda</span>
                <p className="font-semibold text-slate-900">{LEARNING_MODE_LABELS[viewItem.learningMode]}</p>
              </div>
              <div>
                <span className="text-slate-500">Alokasi</span>
                <p className="font-semibold text-slate-900">{viewItem.skk} SKK</p>
              </div>
              <div>
                <span className="text-slate-500">Tanggal Berlaku</span>
                <p className="font-semibold text-slate-900">{viewItem.effectiveDate || '-'}</p>
              </div>
            </div>
            <div>
              <h4 className="font-semibold text-slate-900">Capaian Pembelajaran (CP)</h4>
              <p className="mt-1 whitespace-pre-wrap text-slate-700">{viewItem.cp || '-'}</p>
            </div>
            <div>
              <h4 className="font-semibold text-slate-900">Tujuan Pembelajaran (TP)</h4>
              <p className="mt-1 whitespace-pre-wrap text-slate-700">{viewItem.tp || '-'}</p>
            </div>
            <div>
              <h4 className="font-semibold text-slate-900">Alur Tujuan Pembelajaran (ATP)</h4>
              <p className="mt-1 whitespace-pre-wrap text-slate-700">{viewItem.atp || '-'}</p>
            </div>
            <div>
              <h4 className="font-semibold text-slate-900">Materi Pembelajaran Pokok</h4>
              <p className="mt-1 whitespace-pre-wrap text-slate-700">{viewItem.materials || '-'}</p>
            </div>
            <div>
              <h4 className="font-semibold text-slate-900">Referensi Asesmen</h4>
              <p className="mt-1 whitespace-pre-wrap text-slate-700">{viewItem.assessmentRef || '-'}</p>
            </div>
            <div className="grid grid-cols-1 gap-3 border-t border-slate-100 pt-3 sm:grid-cols-3">
              <div>
                <h4 className="font-semibold text-slate-900">Pemberdayaan</h4>
                <p className="mt-1 text-slate-700">{viewItem.empowermentContent || '-'}</p>
              </div>
              <div>
                <h4 className="font-semibold text-slate-900">Keterampilan / Vokasi</h4>
                <p className="mt-1 text-slate-700">{viewItem.vocationalContent || '-'}</p>
              </div>
              <div>
                <h4 className="font-semibold text-slate-900">Muatan Lokal</h4>
                <p className="mt-1 text-slate-700">{viewItem.localContent || '-'}</p>
              </div>
            </div>
            <div className="flex flex-wrap justify-end gap-2 border-t border-slate-100 pt-3">
              <button
                type="button"
                onClick={() => void exportOfficialPdf(institution, buildSingleDocPayload(viewItem))}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                <Download className="h-3.5 w-3.5 text-red-600" />
                Ekspor PDF
              </button>
              <button
                type="button"
                onClick={() => void exportOfficialDocx(institution, buildSingleDocPayload(viewItem))}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                <FileText className="h-3.5 w-3.5 text-[#2563EB]" />
                Ekspor Word (.docx)
              </button>
              {canManage && (
                <button
                  type="button"
                  onClick={() => openCloneNewVersion(viewItem)}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#0D9488] px-3 py-1.5 text-xs font-semibold text-white"
                >
                  <CopyPlus className="h-3.5 w-3.5" />
                  Buat Versi Baru
                </button>
              )}
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
