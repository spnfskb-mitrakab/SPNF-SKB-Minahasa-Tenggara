import React, { useMemo, useState } from 'react';
import {
  Archive,
  Bell,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Download,
  Edit3,
  Plus,
  RotateCcw,
  Search,
} from 'lucide-react';
import { EmptyState, Modal, PageHeader, StatusText } from '../../components/UI';
import { useAuth } from '../../contexts/AuthContext';
import { useToast } from '../../contexts/ToastContext';
import { createDocument, logAudit, updateDocument } from '../../services/firestoreService';
import { exportOfficialPdf } from '../../services/documentExportService';
import {
  CALENDAR_CATEGORY_LABELS,
  type AcademicCalendarEvent,
  type AcademicYear,
  type CalendarCategory,
  type Semester,
} from '../../types';

const CATEGORY_COLORS: Record<CalendarCategory, string> = {
  AWAL_SEMESTER: 'bg-blue-50 text-blue-800 border-blue-200',
  PEMBELAJARAN: 'bg-teal-50 text-teal-800 border-teal-200',
  ASESMEN: 'bg-indigo-50 text-indigo-800 border-indigo-200',
  LIBUR_SEKOLAH: 'bg-amber-50 text-amber-800 border-amber-200',
  LIBUR_NASIONAL: 'bg-red-50 text-red-800 border-red-200',
  KEGIATAN_LEMBAGA: 'bg-slate-100 text-slate-800 border-slate-200',
  UJIAN: 'bg-purple-50 text-purple-800 border-purple-200',
  PEMBAGIAN_RAPOR: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  LAINNYA: 'bg-slate-50 text-slate-700 border-slate-200',
};

const MONTH_NAMES_ID = [
  'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
  'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember',
];

export function CalendarModule({
  events,
  academicYears,
  semesters,
}: {
  events: AcademicCalendarEvent[];
  academicYears: AcademicYear[];
  semesters: Semester[];
}) {
  const { userProfile, institution } = useAuth();
  const { showToast } = useToast();
  const canManage = userProfile?.role === 'SUPER_ADMIN' || userProfile?.role === 'ACADEMIC_ADMIN';

  const now = new Date();
  const [cursorYear, setCursorYear] = useState(now.getFullYear());
  const [cursorMonth, setCursorMonth] = useState(now.getMonth());
  const [search, setSearch] = useState('');
  const [catFilter, setCatFilter] = useState('ALL');
  const [yearFilter, setYearFilter] = useState('ALL');
  const [showArchived, setShowArchived] = useState(false);

  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);

  const [form, setForm] = useState({
    academicYearId: academicYears.find((y) => y.isActive)?.id || academicYears[0]?.id || '',
    semesterId: semesters.find((s) => s.isActive)?.id || semesters[0]?.id || '',
    title: '',
    category: 'PEMBELAJARAN' as CalendarCategory,
    startDate: now.toISOString().slice(0, 10),
    endDate: now.toISOString().slice(0, 10),
    description: '',
    reminderEnabled: true,
  });

  const yearMap = useMemo(() => new Map(academicYears.map((y) => [y.id, y.name])), [academicYears]);
  const semMap = useMemo(() => new Map(semesters.map((s) => [s.id, s.name])), [semesters]);

  const filteredEvents = useMemo(() => {
    const q = search.trim().toLowerCase();
    return events
      .filter((e) => {
        if (!showArchived && e.status !== 'ACTIVE') return false;
        if (catFilter !== 'ALL' && e.category !== catFilter) return false;
        if (yearFilter !== 'ALL' && e.academicYearId !== yearFilter) return false;
        if (
          q &&
          !e.title.toLowerCase().includes(q) &&
          !(e.description || '').toLowerCase().includes(q)
        ) {
          return false;
        }
        return true;
      })
      .sort((a, b) => a.startDate.localeCompare(b.startDate));
  }, [events, showArchived, catFilter, yearFilter, search]);

  const activeGridEvents = useMemo(
    () => filteredEvents.filter((e) => e.status === 'ACTIVE'),
    [filteredEvents]
  );

  // Build calendar grid cells
  const calendarCells = useMemo(() => {
    const firstDay = new Date(cursorYear, cursorMonth, 1);
    const startWeekday = (firstDay.getDay() + 6) % 7; // Monday = 0
    const daysInMonth = new Date(cursorYear, cursorMonth + 1, 0).getDate();

    const cells: Array<{ day: number | null; dateStr: string }> = [];
    for (let i = 0; i < startWeekday; i++) {
      cells.push({ day: null, dateStr: '' });
    }
    for (let d = 1; d <= daysInMonth; d++) {
      const mm = String(cursorMonth + 1).padStart(2, '0');
      const dd = String(d).padStart(2, '0');
      cells.push({ day: d, dateStr: `${cursorYear}-${mm}-${dd}` });
    }
    return cells;
  }, [cursorYear, cursorMonth]);

  const openCreate = (presetDate?: string) => {
    setEditingId(null);
    setForm({
      academicYearId: academicYears.find((y) => y.isActive)?.id || academicYears[0]?.id || '',
      semesterId: semesters.find((s) => s.isActive)?.id || semesters[0]?.id || '',
      title: '',
      category: 'PEMBELAJARAN',
      startDate: presetDate || new Date().toISOString().slice(0, 10),
      endDate: presetDate || new Date().toISOString().slice(0, 10),
      description: '',
      reminderEnabled: true,
    });
    setModalOpen(true);
  };

  const openEdit = (ev: AcademicCalendarEvent) => {
    setEditingId(ev.id);
    setForm({
      academicYearId: ev.academicYearId,
      semesterId: ev.semesterId || '',
      title: ev.title,
      category: ev.category,
      startDate: ev.startDate,
      endDate: ev.endDate,
      description: ev.description || '',
      reminderEnabled: ev.reminderEnabled,
    });
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canManage || !userProfile) return;
    const ayId = form.academicYearId || academicYears[0]?.id || '';
    const trimmedTitle = form.title.trim();
    if (!ayId || trimmedTitle.length < 2) {
      showToast('Judul agenda (minimal 2 karakter) dan tahun pelajaran wajib diisi', 'error');
      return;
    }
    if (form.endDate < form.startDate) {
      showToast('Tanggal selesai tidak boleh lebih awal daripada tanggal mulai', 'error');
      return;
    }

    try {
      const payload = {
        academicYearId: ayId,
        semesterId: form.semesterId || '',
        title: trimmedTitle.slice(0, 200),
        category: form.category,
        startDate: form.startDate,
        endDate: form.endDate,
        description: form.description.trim().slice(0, 600),
        reminderEnabled: form.reminderEnabled,
        status: 'ACTIVE',
      };
      if (editingId) {
        await updateDocument('academic_calendar', editingId, payload, userProfile.uid);
        await logAudit({
          userId: userProfile.uid,
          userEmail: userProfile.email,
          userRole: userProfile.role,
          action: 'UPDATE',
          recordType: 'academic_calendar',
          recordId: editingId,
          summary: `Memperbarui agenda kalender: ${trimmedTitle} (${form.startDate})`,
        });
        showToast('Agenda kalender diperbarui', 'success');
      } else {
        const id = await createDocument('academic_calendar', payload, userProfile.uid);
        await logAudit({
          userId: userProfile.uid,
          userEmail: userProfile.email,
          userRole: userProfile.role,
          action: 'CREATE',
          recordType: 'academic_calendar',
          recordId: id,
          summary: `Menambah agenda kalender: ${trimmedTitle} (${form.startDate})`,
        });
        showToast('Agenda kalender ditambahkan', 'success');
      }
      setModalOpen(false);
      setEditingId(null);
    } catch (err) {
      showToast('Gagal menyimpan agenda', 'error', err instanceof Error ? err.message : undefined);
    }
  };

  const handleToggleArchive = async (ev: AcademicCalendarEvent) => {
    if (!canManage || !userProfile) return;
    const nextStatus = ev.status === 'ARCHIVED' ? 'ACTIVE' : 'ARCHIVED';
    try {
      await updateDocument('academic_calendar', ev.id, { status: nextStatus }, userProfile.uid);
      await logAudit({
        userId: userProfile.uid,
        userEmail: userProfile.email,
        userRole: userProfile.role,
        action: nextStatus === 'ARCHIVED' ? 'ARCHIVE' : 'UPDATE',
        recordType: 'academic_calendar',
        recordId: ev.id,
        summary: `${nextStatus === 'ARCHIVED' ? 'Mengarsipkan' : 'Memulihkan'} agenda kalender: ${ev.title}`,
      });
      showToast(nextStatus === 'ARCHIVED' ? 'Agenda diarsipkan' : 'Agenda dipulihkan', 'info');
    } catch (err) {
      showToast('Gagal mengubah status agenda', 'error', err instanceof Error ? err.message : undefined);
    }
  };

  const handleExportPdf = async () => {
    await exportOfficialPdf(institution, {
      filename: 'Kalender_Akademik_SKB_Mitra',
      title: 'Kalender Pendidikan SPNF SKB Minahasa Tenggara',
      subtitle: `${MONTH_NAMES_ID[cursorMonth]} ${cursorYear}`,
      table: {
        headers: ['Tanggal Mulai', 'Tanggal Selesai', 'Kategori', 'Nama Kegiatan', 'Keterangan'],
        rows: activeGridEvents.map((e) => [
          e.startDate,
          e.endDate,
          CALENDAR_CATEGORY_LABELS[e.category],
          e.title,
          e.description || '-',
        ]),
      },
      signatureLeftLabel: 'Kepala SPNF SKB Minahasa Tenggara',
    });
  };

  const prevMonth = () => {
    if (cursorMonth === 0) {
      setCursorMonth(11);
      setCursorYear((y) => y - 1);
    } else {
      setCursorMonth((m) => m - 1);
    }
  };

  const nextMonth = () => {
    if (cursorMonth === 11) {
      setCursorMonth(0);
      setCursorYear((y) => y + 1);
    } else {
      setCursorMonth((m) => m + 1);
    }
  };

  return (
    <div>
      <PageHeader
        title="Kalender Akademik"
        description="Penjadwalan hari libur, asesmen/ujian, kegiatan lembaga, aktivitas pembelajaran, dan pembagian rapor."
        actions={
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => void handleExportPdf()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              <Download className="h-3.5 w-3.5 text-red-600" />
              Ekspor PDF
            </button>
            {canManage && (
              <button
                type="button"
                onClick={() => openCreate()}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#17365D] px-4 py-2 text-xs font-semibold text-white hover:bg-[#1e4677]"
              >
                <Plus className="h-4 w-4" />
                Tambah Agenda
              </button>
            )}
          </div>
        }
      />

      {/* Filter Toolbar */}
      <div className="mb-5 grid grid-cols-1 gap-3 rounded-xl border border-slate-200 bg-white p-4 sm:grid-cols-2 lg:grid-cols-5">
        <div className="relative lg:col-span-2">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Cari nama agenda atau keterangan..."
            className="w-full rounded-lg border border-slate-300 py-2 pl-9 pr-3 text-sm"
          />
        </div>
        <select
          value={catFilter}
          onChange={(e) => setCatFilter(e.target.value)}
          className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
        >
          <option value="ALL">Semua Kategori</option>
          {Object.entries(CALENDAR_CATEGORY_LABELS).map(([k, lbl]) => (
            <option key={k} value={k}>
              {lbl}
            </option>
          ))}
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
        <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-600 cursor-pointer select-none px-1">
          <input
            type="checkbox"
            checked={showArchived}
            onChange={(e) => setShowArchived(e.target.checked)}
            className="rounded border-slate-300"
          />
          Tampilkan arsip
        </label>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Monthly Grid */}
        <div className="rounded-xl border border-slate-200 bg-white p-5 lg:col-span-8">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="font-display text-base font-semibold text-slate-900">
              {MONTH_NAMES_ID[cursorMonth]} {cursorYear}
            </h2>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={prevMonth}
                className="rounded-lg border border-slate-200 p-1.5 hover:bg-slate-50"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => {
                  setCursorYear(now.getFullYear());
                  setCursorMonth(now.getMonth());
                }}
                className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium hover:bg-slate-50"
              >
                Hari Ini
              </button>
              <button
                type="button"
                onClick={nextMonth}
                className="rounded-lg border border-slate-200 p-1.5 hover:bg-slate-50"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>
          </div>

          <div className="overflow-x-auto">
            <div className="min-w-[580px]">
              <div className="grid grid-cols-7 gap-1 text-center text-[11px] font-semibold text-slate-500">
                {['Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab', 'Min'].map((d) => (
                  <div key={d} className="py-2">
                    {d}
                  </div>
                ))}
              </div>

              <div className="grid grid-cols-7 gap-1">
                {calendarCells.map((cell, idx) => {
                  if (!cell.day) {
                    return <div key={`empty-${idx}`} className="min-h-[84px] rounded-lg bg-slate-50/50" />;
                  }
                  const dayEvents = activeGridEvents.filter(
                    (e) => cell.dateStr >= e.startDate && cell.dateStr <= e.endDate
                  );
                  const isToday = cell.dateStr === now.toISOString().slice(0, 10);
                  return (
                    <div
                      key={cell.dateStr}
                      onClick={() => canManage && openCreate(cell.dateStr)}
                      className={`min-h-[84px] rounded-lg border p-1.5 transition-colors ${
                        canManage ? 'cursor-pointer hover:border-[#2563EB]' : ''
                      } ${isToday ? 'border-[#2563EB] bg-blue-50/30' : 'border-slate-200 bg-white'}`}
                    >
                      <span
                        className={`inline-block font-mono text-[11px] font-semibold tabular-nums ${
                          isToday ? 'text-[#2563EB]' : 'text-slate-700'
                        }`}
                      >
                        {cell.day}
                      </span>
                      <div className="mt-1 space-y-1">
                        {dayEvents.slice(0, 2).map((ev) => (
                          <div
                            key={ev.id}
                            onClick={(e) => {
                              e.stopPropagation();
                              if (canManage) openEdit(ev);
                            }}
                            className={`truncate rounded border px-1 py-0.5 text-[10px] font-medium ${
                              CATEGORY_COLORS[ev.category]
                            }`}
                            title={`${ev.title} (${CALENDAR_CATEGORY_LABELS[ev.category]})`}
                          >
                            {ev.title}
                          </div>
                        ))}
                        {dayEvents.length > 2 && (
                          <p className="text-[10px] text-slate-500">+{dayEvents.length - 2} lainnya</p>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </div>

        {/* Agenda List */}
        <div className="rounded-xl border border-slate-200 bg-white p-5 lg:col-span-4">
          <h3 className="text-sm font-semibold text-slate-900">Daftar Agenda Terjadwal</h3>
          <p className="mt-0.5 text-xs text-slate-500">
            Menampilkan {filteredEvents.length} kegiatan kalender pendidikan
          </p>

          <div className="mt-4 space-y-3 max-h-[540px] overflow-y-auto">
            {filteredEvents.length === 0 ? (
              <EmptyState
                title="Tidak ada agenda kalender"
                description="Belum ada agenda akademik sesuai filter saat ini."
                icon={<CalendarDays className="h-5 w-5" />}
              />
            ) : (
              filteredEvents.map((ev) => (
                <div key={ev.id} className={`rounded-lg border p-3 ${CATEGORY_COLORS[ev.category]}`}>
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <p className="text-xs font-semibold">{ev.title}</p>
                        {ev.status === 'ARCHIVED' && <StatusText status="ARCHIVED" label="Arsip" />}
                      </div>
                      <p className="mt-0.5 text-[11px] opacity-85">
                        {CALENDAR_CATEGORY_LABELS[ev.category]} · {ev.startDate}
                        {ev.endDate !== ev.startDate ? ` s.d. ${ev.endDate}` : ''}
                      </p>
                      <p className="mt-0.5 text-[10px] opacity-75">
                        TA {yearMap.get(ev.academicYearId) || '-'}
                        {ev.semesterId ? ` · Semester ${semMap.get(ev.semesterId) || '-'}` : ''}
                      </p>
                    </div>
                    {ev.reminderEnabled && <Bell className="h-3.5 w-3.5 shrink-0 opacity-75" />}
                  </div>
                  {ev.description && <p className="mt-1.5 text-[11px] opacity-90">{ev.description}</p>}
                  {canManage && (
                    <div className="mt-2 flex justify-end gap-1.5">
                      <button
                        type="button"
                        onClick={() => openEdit(ev)}
                        className="rounded bg-white/70 px-2 py-1 text-[11px] font-medium hover:bg-white"
                      >
                        <Edit3 className="inline h-3 w-3 mr-1" />
                        Ubah
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleToggleArchive(ev)}
                        className="rounded bg-white/70 px-2 py-1 text-[11px] font-medium hover:bg-white"
                      >
                        {ev.status === 'ARCHIVED' ? (
                          <>
                            <RotateCcw className="inline h-3 w-3 mr-1 text-emerald-700" />
                            Pulihkan
                          </>
                        ) : (
                          <>
                            <Archive className="inline h-3 w-3 mr-1" />
                            Arsip
                          </>
                        )}
                      </button>
                    </div>
                  )}
                </div>
              ))
            )}
          </div>
        </div>
      </div>

      {/* Modal Create / Edit */}
      <Modal
        open={modalOpen}
        onClose={() => {
          setModalOpen(false);
          setEditingId(null);
        }}
        title={editingId ? 'Ubah Agenda Kalender' : 'Tambah Agenda Kalender Akademik'}
      >
        <form onSubmit={handleSave} className="space-y-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-slate-700">Judul Kegiatan *</label>
              <input
                type="text"
                required
                value={form.title}
                onChange={(e) => setForm({ ...form, title: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700">Kategori *</label>
              <select
                value={form.category}
                onChange={(e) => setForm({ ...form, category: e.target.value as CalendarCategory })}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              >
                {Object.entries(CALENDAR_CATEGORY_LABELS).map(([k, lbl]) => (
                  <option key={k} value={k}>
                    {lbl}
                  </option>
                ))}
              </select>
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
                    {y.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-slate-700">Semester (Opsional)</label>
              <select
                value={form.semesterId}
                onChange={(e) => setForm({ ...form, semesterId: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              >
                <option value="">-- Berlaku Umum / Pilih Semester --</option>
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
              <label className="block text-xs font-medium text-slate-700">Tanggal Mulai *</label>
              <input
                type="date"
                required
                value={form.startDate}
                onChange={(e) => setForm({ ...form, startDate: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700">Tanggal Selesai *</label>
              <input
                type="date"
                required
                value={form.endDate}
                onChange={(e) => setForm({ ...form, endDate: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-slate-700">Keterangan</label>
              <textarea
                rows={2}
                value={form.description}
                onChange={(e) => setForm({ ...form, description: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
          </div>
          <label className="inline-flex items-center gap-2 text-xs text-slate-700">
            <input
              type="checkbox"
              checked={form.reminderEnabled}
              onChange={(e) => setForm({ ...form, reminderEnabled: e.target.checked })}
            />
            Aktifkan pengingat kegiatan
          </label>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => {
                setModalOpen(false);
                setEditingId(null);
              }}
              className="rounded-lg border border-slate-200 px-4 py-2 text-sm"
            >
              Batal
            </button>
            <button type="submit" className="rounded-lg bg-[#17365D] px-4 py-2 text-sm font-semibold text-white">
              Simpan Agenda
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
