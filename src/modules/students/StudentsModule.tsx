import React, { useMemo, useState } from 'react';
import {
  Archive,
  Download,
  Edit3,
  Eye,
  FileSpreadsheet,
  Plus,
  Search,
  Upload,
} from 'lucide-react';
import { ConfirmDialog, EmptyState, Modal, PageHeader, StatusText } from '../../components/UI';
import { useAuth } from '../../contexts/AuthContext';
import { useToast } from '../../contexts/ToastContext';
import { createDocument, logAudit, updateDocument } from '../../services/firestoreService';
import {
  exportExcelWorkbook,
  exportOfficialPdf,
  parseExcelFile,
} from '../../services/documentExportService';
import {
  PROGRAM_LABELS,
  PROGRAM_PHASES,
  type LearningGroup,
  type PhaseCode,
  type ProgramCode,
  type Student,
} from '../../types';

const INITIAL_FORM = {
  nis: '',
  nisn: '',
  fullName: '',
  gender: 'L' as 'L' | 'P',
  birthPlace: '',
  birthDate: '',
  address: '',
  parentName: '',
  phone: '',
  programCode: 'PAKET_C' as ProgramCode,
  phaseCode: 'E' as PhaseCode,
  groupId: '',
  enrollmentYear: String(new Date().getFullYear()),
  status: 'ACTIVE' as Student['status'],
};

export function StudentsModule({
  students,
  groups,
}: {
  students: Student[];
  groups: LearningGroup[];
}) {
  const { userProfile, institution } = useAuth();
  const { showToast } = useToast();
  const canManage = userProfile?.role === 'SUPER_ADMIN' || userProfile?.role === 'ACADEMIC_ADMIN';

  const [search, setSearch] = useState('');
  const [programFilter, setProgramFilter] = useState<string>('ALL');
  const [groupFilter, setGroupFilter] = useState<string>('ALL');
  const [statusFilter, setStatusFilter] = useState<string>('ACTIVE');
  const [page, setPage] = useState(1);
  const pageSize = 15;

  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [viewStudent, setViewStudent] = useState<Student | null>(null);
  const [archiveTarget, setArchiveTarget] = useState<Student | null>(null);
  const [form, setForm] = useState(INITIAL_FORM);
  const [saving, setSaving] = useState(false);

  const groupMap = useMemo(() => new Map(groups.map((g) => [g.id, g])), [groups]);

  const filtered = useMemo(() => {
    return students.filter((s) => {
      const q = search.toLowerCase();
      const matchSearch =
        !q ||
        s.fullName.toLowerCase().includes(q) ||
        s.nis.toLowerCase().includes(q) ||
        (s.nisn || '').toLowerCase().includes(q);
      const matchProg = programFilter === 'ALL' || s.programCode === programFilter;
      const matchGroup = groupFilter === 'ALL' || s.groupId === groupFilter;
      const matchStatus = statusFilter === 'ALL' || s.status === statusFilter;
      return matchSearch && matchProg && matchGroup && matchStatus;
    });
  }, [students, search, programFilter, groupFilter, statusFilter]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const paginated = filtered.slice((page - 1) * pageSize, page * pageSize);

  const openCreate = () => {
    setEditingId(null);
    setForm(INITIAL_FORM);
    setModalOpen(true);
  };

  const openEdit = (s: Student) => {
    setEditingId(s.id);
    setForm({
      nis: s.nis,
      nisn: s.nisn || '',
      fullName: s.fullName,
      gender: s.gender,
      birthPlace: s.birthPlace || '',
      birthDate: s.birthDate || '',
      address: s.address || '',
      parentName: s.parentName || '',
      phone: s.phone || '',
      programCode: s.programCode,
      phaseCode: s.phaseCode,
      groupId: s.groupId || '',
      enrollmentYear: s.enrollmentYear || '',
      status: s.status,
    });
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canManage || !userProfile) return;
    if (!form.nis.trim() || form.fullName.trim().length < 2) {
      showToast('NIS dan Nama Lengkap (minimal 2 karakter) wajib diisi', 'error');
      return;
    }
    const trimmedNis = form.nis.trim();
    const trimmedNisn = form.nisn.trim();
    const duplicateNis = students.some(
      (s) => s.id !== editingId && s.nis.trim().toLowerCase() === trimmedNis.toLowerCase()
    );
    if (duplicateNis) {
      showToast(`NIS "${trimmedNis}" sudah terdaftar pada peserta didik lain`, 'error');
      return;
    }
    if (trimmedNisn) {
      const duplicateNisn = students.some(
        (s) => s.id !== editingId && (s.nisn || '').trim().toLowerCase() === trimmedNisn.toLowerCase()
      );
      if (duplicateNisn) {
        showToast(`NISN "${trimmedNisn}" sudah terdaftar pada peserta didik lain`, 'error');
        return;
      }
    }

    setSaving(true);
    try {
      const payload = {
        ...form,
        nis: form.nis.trim(),
        nisn: form.nisn.trim(),
        fullName: form.fullName.trim(),
      };
      if (editingId) {
        await updateDocument('students', editingId, payload, userProfile.uid);
        await logAudit({
          userId: userProfile.uid,
          userEmail: userProfile.email,
          userRole: userProfile.role,
          action: 'UPDATE',
          recordType: 'students',
          recordId: editingId,
          summary: `Memperbarui data peserta didik ${payload.fullName}`,
        });
        showToast('Data peserta didik diperbarui', 'success');
      } else {
        const id = await createDocument('students', payload, userProfile.uid);
        await logAudit({
          userId: userProfile.uid,
          userEmail: userProfile.email,
          userRole: userProfile.role,
          action: 'CREATE',
          recordType: 'students',
          recordId: id,
          summary: `Menambahkan peserta didik ${payload.fullName} (${payload.nis})`,
        });
        showToast('Peserta didik baru berhasil ditambahkan', 'success');
      }
      setModalOpen(false);
    } catch (err) {
      showToast('Gagal menyimpan data siswa', 'error', err instanceof Error ? err.message : undefined);
    } finally {
      setSaving(false);
    }
  };

  const handleArchiveToggle = async () => {
    if (!archiveTarget || !canManage || !userProfile) return;
    const nextStatus = archiveTarget.status === 'ARCHIVED' ? 'ACTIVE' : 'ARCHIVED';
    try {
      await updateDocument('students', archiveTarget.id, { status: nextStatus }, userProfile.uid);
      await logAudit({
        userId: userProfile.uid,
        userEmail: userProfile.email,
        userRole: userProfile.role,
        action: 'ARCHIVE',
        recordType: 'students',
        recordId: archiveTarget.id,
        summary: `${nextStatus === 'ARCHIVED' ? 'Mengarsipkan' : 'Mengaktifkan kembali'} siswa ${archiveTarget.fullName}`,
      });
      showToast(nextStatus === 'ARCHIVED' ? 'Siswa diarsipkan' : 'Siswa diaktifkan kembali', 'success');
      setArchiveTarget(null);
    } catch (err) {
      showToast('Gagal mengubah status siswa', 'error', err instanceof Error ? err.message : undefined);
    }
  };

  const handleExportExcel = () => {
    const rows = filtered.map((s, idx) => ({
      No: idx + 1,
      NIS: s.nis,
      NISN: s.nisn || '',
      'Nama Lengkap': s.fullName,
      'Jenis Kelamin': s.gender,
      'Tempat Lahir': s.birthPlace || '',
      'Tanggal Lahir': s.birthDate || '',
      Program: s.programCode,
      Fase: s.phaseCode,
      Rombel: groupMap.get(s.groupId)?.name || '',
      'Orang Tua / Wali': s.parentName || '',
      Telepon: s.phone || '',
      Alamat: s.address || '',
      'Tahun Masuk': s.enrollmentYear || '',
      Status: s.status,
    }));
    exportExcelWorkbook('Daftar_Peserta_Didik_SKB_Mitra', [{ name: 'Peserta Didik', rows }]);
    if (userProfile) {
      void logAudit({
        userId: userProfile.uid,
        userEmail: userProfile.email,
        userRole: userProfile.role,
        action: 'EXPORT',
        recordType: 'students',
        recordId: 'excel_export',
        summary: `Ekspor Excel ${rows.length} peserta didik`,
      });
    }
  };

  const handleDownloadTemplate = () => {
    exportExcelWorkbook('Template_Impor_Peserta_Didik', [
      {
        name: 'Template',
        rows: [
          {
            NIS: '2026001',
            NISN: '0098765432',
            'Nama Lengkap': 'Contoh Nama Siswa',
            'Jenis Kelamin': 'L',
            'Tempat Lahir': 'Ratahan',
            'Tanggal Lahir': '2008-05-14',
            Program: 'PAKET_C',
            Fase: 'E',
            'Tahun Masuk': '2026',
            'Orang Tua / Wali': 'Nama Wali',
            Telepon: '081234567890',
            Alamat: 'Ratahan, Minahasa Tenggara',
          },
        ],
      },
    ]);
  };

  const handleImportExcel = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !canManage || !userProfile) return;
    e.target.value = '';

    try {
      const rows = await parseExcelFile(file);
      if (rows.length === 0) {
        showToast('File Excel kosong', 'warning');
        return;
      }
      const seenNis = new Set(students.map((s) => s.nis.trim().toLowerCase()).filter(Boolean));
      const seenNisn = new Set(students.map((s) => (s.nisn || '').trim().toLowerCase()).filter(Boolean));
      let imported = 0;
      let skipped = 0;
      for (const row of rows) {
        const nis = String(row['NIS'] || row['nis'] || '').trim();
        const nisn = String(row['NISN'] || row['nisn'] || '').trim();
        const fullName = String(row['Nama Lengkap'] || row['fullName'] || '').trim();
        if (!nis || fullName.length < 2) {
          skipped += 1;
          continue;
        }
        const nisKey = nis.toLowerCase();
        const nisnKey = nisn.toLowerCase();
        if (seenNis.has(nisKey) || (nisnKey && seenNisn.has(nisnKey))) {
          skipped += 1;
          continue;
        }
        seenNis.add(nisKey);
        if (nisnKey) seenNisn.add(nisnKey);
        const progRaw = String(row['Program'] || row['programCode'] || 'PAKET_C').toUpperCase().replace(/\s+/g, '_');
        const programCode: ProgramCode =
          progRaw === 'PAKET_A' || progRaw === 'PAKET_B' || progRaw === 'PAKET_C' ? progRaw : 'PAKET_C';
        const phaseRaw = String(row['Fase'] || row['phaseCode'] || PROGRAM_PHASES[programCode][0]).toUpperCase();
        const phaseCode: PhaseCode = PROGRAM_PHASES[programCode].includes(phaseRaw as PhaseCode)
          ? (phaseRaw as PhaseCode)
          : PROGRAM_PHASES[programCode][0];
        const gender = String(row['Jenis Kelamin'] || row['gender'] || 'L').toUpperCase() === 'P' ? 'P' : 'L';

        await createDocument(
          'students',
          {
            nis,
            nisn,
            fullName,
            gender,
            birthPlace: String(row['Tempat Lahir'] || '').trim(),
            birthDate: String(row['Tanggal Lahir'] || '').trim(),
            address: String(row['Alamat'] || '').trim(),
            parentName: String(row['Orang Tua / Wali'] || '').trim(),
            phone: String(row['Telepon'] || '').trim(),
            programCode,
            phaseCode,
            groupId: '',
            enrollmentYear: String(row['Tahun Masuk'] || new Date().getFullYear()).trim(),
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
          recordType: 'students',
          recordId: 'excel_import',
          summary: `Impor Excel ${imported} peserta didik (${skipped} dilewati)`,
        });
      }
      showToast(
        `Berhasil mengimpor ${imported} peserta didik${skipped > 0 ? ` (${skipped} baris duplikat/tidak lengkap dilewati)` : ''}`,
        imported > 0 ? 'success' : 'warning'
      );
    } catch (err) {
      showToast('Gagal mengimpor file Excel', 'error', err instanceof Error ? err.message : undefined);
    }
  };

  const handleExportPdf = async () => {
    await exportOfficialPdf(institution, {
      filename: 'Daftar_Peserta_Didik_SKB_Mitra',
      title: 'Daftar Induk Peserta Didik',
      subtitle: `Total Data: ${filtered.length} Peserta Didik`,
      orientation: 'landscape',
      table: {
        headers: ['No', 'NIS', 'NISN', 'Nama Lengkap', 'L/P', 'Program', 'Fase', 'Rombel', 'Status'],
        rows: filtered.map((s, i) => [
          i + 1,
          s.nis,
          s.nisn || '-',
          s.fullName,
          s.gender,
          s.programCode.replace('_', ' '),
          `Fase ${s.phaseCode}`,
          groupMap.get(s.groupId)?.name || '-',
          s.status,
        ]),
      },
      signatureLeftLabel: 'Kepala SPNF SKB Minahasa Tenggara',
    });
  };

  return (
    <div>
      <PageHeader
        title="Data Induk Peserta Didik"
        description="Pengelolaan peserta didik Paket A, Paket B, dan Paket C beserta penempatan fase dan rombel."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleExportExcel}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
            >
              <FileSpreadsheet className="h-3.5 w-3.5 text-emerald-700" />
              Ekspor Excel
            </button>
            <button
              type="button"
              onClick={() => void handleExportPdf()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
            >
              <Download className="h-3.5 w-3.5 text-red-600" />
              Ekspor PDF
            </button>
            {canManage && (
              <>
                <button
                  type="button"
                  onClick={handleDownloadTemplate}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
                >
                  Template Excel
                </button>
                <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap">
                  <Upload className="h-3.5 w-3.5 text-[#2563EB]" />
                  <span>Impor Excel</span>
                  <input type="file" accept=".xlsx,.xls" onChange={handleImportExcel} className="hidden" />
                </label>
                <button
                  type="button"
                  onClick={openCreate}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#17365D] px-4 py-2 text-xs font-semibold text-white hover:bg-[#1e4677] whitespace-nowrap"
                >
                  <Plus className="h-4 w-4" />
                  Tambah Siswa
                </button>
              </>
            )}
          </div>
        }
      />

      {/* Search & Filters */}
      <div className="mb-4 grid grid-cols-1 gap-3 rounded-xl border border-slate-200 bg-white p-4 sm:grid-cols-2 lg:grid-cols-5">
        <div className="relative lg:col-span-2">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            placeholder="Cari nama, NIS, atau NISN..."
            className="w-full rounded-lg border border-slate-300 py-2 pl-9 pr-3 text-sm"
          />
        </div>
        <select
          value={programFilter}
          onChange={(e) => {
            setProgramFilter(e.target.value);
            setPage(1);
          }}
          className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
        >
          <option value="ALL">Semua Program</option>
          <option value="PAKET_A">Paket A</option>
          <option value="PAKET_B">Paket B</option>
          <option value="PAKET_C">Paket C</option>
        </select>
        <select
          value={groupFilter}
          onChange={(e) => {
            setGroupFilter(e.target.value);
            setPage(1);
          }}
          className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
        >
          <option value="ALL">Semua Rombel</option>
          {groups.map((g) => (
            <option key={g.id} value={g.id}>
              {g.name}
            </option>
          ))}
        </select>
        <select
          value={statusFilter}
          onChange={(e) => {
            setStatusFilter(e.target.value);
            setPage(1);
          }}
          className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
        >
          <option value="ACTIVE">Aktif</option>
          <option value="GRADUATED">Lulus</option>
          <option value="ARCHIVED">Diarsipkan</option>
          <option value="ALL">Semua Status</option>
        </select>
      </div>

      {/* Table */}
      {filtered.length === 0 ? (
        <EmptyState
          title="Belum ada data peserta didik"
          description="Tambahkan data peserta didik satu per satu atau impor melalui template Excel resmi."
          action={
            canManage && (
              <button
                type="button"
                onClick={openCreate}
                className="inline-flex items-center gap-2 rounded-lg bg-[#17365D] px-4 py-2 text-xs font-semibold text-white"
              >
                <Plus className="h-4 w-4" />
                Tambah Peserta Didik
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
                  <th className="px-5 py-3 font-semibold">NIS / NISN</th>
                  <th className="px-4 py-3 font-semibold">Nama Lengkap</th>
                  <th className="px-4 py-3 font-semibold">L/P</th>
                  <th className="px-4 py-3 font-semibold">Program & Fase</th>
                  <th className="px-4 py-3 font-semibold">Rombel</th>
                  <th className="px-4 py-3 font-semibold">Status</th>
                  <th className="px-5 py-3 text-right font-semibold">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {paginated.map((s) => (
                  <tr key={s.id} className="hover:bg-slate-50">
                    <td className="px-5 py-3 font-mono">
                      <p className="font-semibold text-slate-900 tabular-nums">{s.nis}</p>
                      {s.nisn && <p className="text-[11px] text-slate-500 tabular-nums">{s.nisn}</p>}
                    </td>
                    <td className="px-4 py-3 font-medium text-slate-900">{s.fullName}</td>
                    <td className="px-4 py-3 text-slate-600">{s.gender}</td>
                    <td className="px-4 py-3 text-slate-700">
                      {s.programCode.replace('_', ' ')} · Fase {s.phaseCode}
                    </td>
                    <td className="px-4 py-3 text-slate-600">{groupMap.get(s.groupId)?.name || '-'}</td>
                    <td className="px-4 py-3">
                      <StatusText
                        status={s.status}
                        label={s.status === 'ACTIVE' ? 'Aktif' : s.status === 'GRADUATED' ? 'Lulus' : 'Arsip'}
                      />
                    </td>
                    <td className="px-5 py-3 text-right">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => setViewStudent(s)}
                          title="Lihat Detail"
                          className="rounded-lg border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-100"
                        >
                          <Eye className="h-3.5 w-3.5" />
                        </button>
                        {canManage && (
                          <>
                            <button
                              type="button"
                              onClick={() => openEdit(s)}
                              title="Edit"
                              className="rounded-lg border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-100"
                            >
                              <Edit3 className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setArchiveTarget(s)}
                              title={s.status === 'ARCHIVED' ? 'Aktifkan' : 'Arsipkan'}
                              className="rounded-lg border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-100"
                            >
                              <Archive className="h-3.5 w-3.5" />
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
          {totalPages > 1 && (
            <div className="flex items-center justify-between border-t border-slate-200 px-5 py-3 text-xs text-slate-600">
              <span className="tabular-nums">
                Halaman {page} dari {totalPages} ({filtered.length} data)
              </span>
              <div className="flex gap-2">
                <button
                  type="button"
                  disabled={page <= 1}
                  onClick={() => setPage((p) => p - 1)}
                  className="rounded-lg border border-slate-200 px-3 py-1.5 disabled:opacity-40"
                >
                  Sebelumnya
                </button>
                <button
                  type="button"
                  disabled={page >= totalPages}
                  onClick={() => setPage((p) => p + 1)}
                  className="rounded-lg border border-slate-200 px-3 py-1.5 disabled:opacity-40"
                >
                  Berikutnya
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Add/Edit Modal */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editingId ? 'Ubah Data Peserta Didik' : 'Tambah Peserta Didik Baru'}
      >
        <form onSubmit={handleSave} className="space-y-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-medium text-slate-700">NIS (Nomor Induk Siswa) *</label>
              <input
                type="text"
                required
                value={form.nis}
                onChange={(e) => setForm({ ...form, nis: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700">NISN (Opsional)</label>
              <input
                type="text"
                value={form.nisn}
                onChange={(e) => setForm({ ...form, nisn: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-slate-700">Nama Lengkap *</label>
              <input
                type="text"
                required
                value={form.fullName}
                onChange={(e) => setForm({ ...form, fullName: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700">Jenis Kelamin *</label>
              <select
                value={form.gender}
                onChange={(e) => setForm({ ...form, gender: e.target.value as 'L' | 'P' })}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              >
                <option value="L">Laki-laki (L)</option>
                <option value="P">Perempuan (P)</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700">Tahun Masuk</label>
              <input
                type="text"
                value={form.enrollmentYear}
                onChange={(e) => setForm({ ...form, enrollmentYear: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700">Tempat Lahir</label>
              <input
                type="text"
                value={form.birthPlace}
                onChange={(e) => setForm({ ...form, birthPlace: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700">Tanggal Lahir</label>
              <input
                type="date"
                value={form.birthDate}
                onChange={(e) => setForm({ ...form, birthDate: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700">Program Kesetaraan *</label>
              <select
                value={form.programCode}
                onChange={(e) => {
                  const prog = e.target.value as ProgramCode;
                  const currentGroup = groupMap.get(form.groupId);
                  setForm({
                    ...form,
                    programCode: prog,
                    phaseCode: PROGRAM_PHASES[prog][0],
                    groupId: currentGroup?.programCode === prog ? form.groupId : '',
                  });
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
              <label className="block text-xs font-medium text-slate-700">Rombongan Belajar</label>
              <select
                value={form.groupId}
                onChange={(e) => setForm({ ...form, groupId: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              >
                <option value="">-- Belum ditempatkan --</option>
                {groups
                  .filter((g) => g.status === 'ACTIVE' && g.programCode === form.programCode)
                  .map((g) => (
                    <option key={g.id} value={g.id}>
                      {g.name} (Fase {g.phaseCode})
                    </option>
                  ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700">Status</label>
              <select
                value={form.status}
                onChange={(e) => setForm({ ...form, status: e.target.value as Student['status'] })}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              >
                <option value="ACTIVE">Aktif</option>
                <option value="GRADUATED">Lulus</option>
                <option value="ARCHIVED">Diarsipkan</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700">Nama Orang Tua / Wali</label>
              <input
                type="text"
                value={form.parentName}
                onChange={(e) => setForm({ ...form, parentName: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700">Nomor Telepon</label>
              <input
                type="text"
                value={form.phone}
                onChange={(e) => setForm({ ...form, phone: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-slate-700">Alamat Lengkap</label>
              <textarea
                rows={2}
                value={form.address}
                onChange={(e) => setForm({ ...form, address: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
          </div>
          <div className="flex justify-end gap-2.5 pt-2">
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              className="rounded-lg border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={saving}
              className="rounded-lg bg-[#17365D] px-4 py-2 text-sm font-semibold text-white hover:bg-[#1e4677] disabled:opacity-60"
            >
              {saving ? 'Menyimpan...' : 'Simpan Data Siswa'}
            </button>
          </div>
        </form>
      </Modal>

      {/* View Detail Modal */}
      <Modal
        open={Boolean(viewStudent)}
        onClose={() => setViewStudent(null)}
        title={viewStudent?.fullName || 'Detail Peserta Didik'}
        subtitle={viewStudent ? `NIS: ${viewStudent.nis}${viewStudent.nisn ? ` · NISN: ${viewStudent.nisn}` : ''}` : undefined}
      >
        {viewStudent && (
          <dl className="grid grid-cols-1 gap-4 text-xs sm:grid-cols-2">
            <div>
              <dt className="text-slate-500">Program & Fase</dt>
              <dd className="mt-0.5 font-semibold text-slate-900">
                {PROGRAM_LABELS[viewStudent.programCode]} · Fase {viewStudent.phaseCode}
              </dd>
            </div>
            <div>
              <dt className="text-slate-500">Rombongan Belajar</dt>
              <dd className="mt-0.5 font-semibold text-slate-900">
                {groupMap.get(viewStudent.groupId)?.name || 'Belum ditempatkan'}
              </dd>
            </div>
            <div>
              <dt className="text-slate-500">Tempat, Tanggal Lahir</dt>
              <dd className="mt-0.5 text-slate-800">
                {viewStudent.birthPlace || '-'}, {viewStudent.birthDate || '-'}
              </dd>
            </div>
            <div>
              <dt className="text-slate-500">Jenis Kelamin</dt>
              <dd className="mt-0.5 text-slate-800">{viewStudent.gender === 'L' ? 'Laki-laki' : 'Perempuan'}</dd>
            </div>
            <div>
              <dt className="text-slate-500">Orang Tua / Wali</dt>
              <dd className="mt-0.5 text-slate-800">{viewStudent.parentName || '-'}</dd>
            </div>
            <div>
              <dt className="text-slate-500">Telepon</dt>
              <dd className="mt-0.5 text-slate-800">{viewStudent.phone || '-'}</dd>
            </div>
            <div className="sm:col-span-2">
              <dt className="text-slate-500">Alamat</dt>
              <dd className="mt-0.5 text-slate-800">{viewStudent.address || '-'}</dd>
            </div>
          </dl>
        )}
      </Modal>

      <ConfirmDialog
        open={Boolean(archiveTarget)}
        title={archiveTarget?.status === 'ARCHIVED' ? 'Aktifkan Peserta Didik' : 'Arsipkan Peserta Didik'}
        message={`Apakah Anda yakin ingin ${
          archiveTarget?.status === 'ARCHIVED' ? 'mengaktifkan kembali' : 'mengarsipkan'
        } data ${archiveTarget?.fullName}?`}
        confirmLabel={archiveTarget?.status === 'ARCHIVED' ? 'Ya, Aktifkan' : 'Ya, Arsipkan'}
        danger={archiveTarget?.status !== 'ARCHIVED'}
        onConfirm={() => void handleArchiveToggle()}
        onCancel={() => setArchiveTarget(null)}
      />
    </div>
  );
}
