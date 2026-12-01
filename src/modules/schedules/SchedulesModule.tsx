import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Archive,
  CalendarRange,
  ChevronLeft,
  ChevronRight,
  Download,
  Edit3,
  Plus,
  Printer,
  RotateCcw,
} from 'lucide-react';
import { EmptyState, Modal, PageHeader, StatusText } from '../../components/UI';
import { useAuth } from '../../contexts/AuthContext';
import { useToast } from '../../contexts/ToastContext';
import { createDocument, logAudit, updateDocument } from '../../services/firestoreService';
import { exportOfficialPdf } from '../../services/documentExportService';
import {
  CALENDAR_CATEGORY_LABELS,
  LEARNING_MODE_LABELS,
  type AcademicCalendarEvent,
  type AcademicYear,
  type DayOfWeek,
  type LearningGroup,
  type LearningMode,
  type ProgramCode,
  type Schedule,
  type Semester,
  type StaffDirectoryEntry,
  type Subject,
} from '../../types';

const DAYS: DayOfWeek[] = ['Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];

const JS_WEEKDAY_TO_ID: Record<number, DayOfWeek | null> = {
  0: null,
  1: 'Senin',
  2: 'Selasa',
  3: 'Rabu',
  4: 'Kamis',
  5: 'Jumat',
  6: 'Sabtu',
};

const MONTH_NAMES_ID = [
  'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
  'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember',
];

function timeToMinutes(t: string): number {
  const [h, m] = t.split(':').map(Number);
  return (h || 0) * 60 + (m || 0);
}

export function SchedulesModule({
  schedules,
  academicYears,
  semesters,
  groups,
  subjects,
  staff,
  calendarEvents = [],
}: {
  schedules: Schedule[];
  academicYears: AcademicYear[];
  semesters: Semester[];
  groups: LearningGroup[];
  subjects: Subject[];
  staff: StaffDirectoryEntry[];
  calendarEvents?: AcademicCalendarEvent[];
}) {
  const { userProfile, institution } = useAuth();
  const { showToast } = useToast();
  const canManage = userProfile?.role === 'SUPER_ADMIN' || userProfile?.role === 'ACADEMIC_ADMIN';

  const now = new Date();
  const [viewMode, setViewMode] = useState<'weekly' | 'daily' | 'monthly' | 'list'>('weekly');
  const [selectedDay, setSelectedDay] = useState<DayOfWeek>('Senin');
  const [cursorYear, setCursorYear] = useState(now.getFullYear());
  const [cursorMonth, setCursorMonth] = useState(now.getMonth());

  const [yearFilter, setYearFilter] = useState('ALL');
  const [semesterFilter, setSemesterFilter] = useState('ALL');
  const [teacherFilter, setTeacherFilter] = useState('ALL');
  const [groupFilter, setGroupFilter] = useState('ALL');
  const [subjectFilter, setSubjectFilter] = useState('ALL');
  const [showArchived, setShowArchived] = useState(false);

  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);

  const [form, setForm] = useState({
    academicYearId: academicYears.find((y) => y.isActive)?.id || academicYears[0]?.id || '',
    semesterId: semesters.find((s) => s.isActive)?.id || semesters[0]?.id || '',
    programCode: 'PAKET_C' as ProgramCode,
    groupId: '',
    subjectId: '',
    teacherId: '',
    dayOfWeek: 'Senin' as DayOfWeek,
    startTime: '08:00',
    endTime: '09:30',
    location: 'Ruang Belajar 1',
    learningMode: 'TATAP_MUKA' as LearningMode,
    notes: '',
  });

  const activeStaff = useMemo(
    () =>
      staff.filter(
        (s) => s.active && ['SUPER_ADMIN', 'LEARNING_TUTOR', 'TEACHER', 'ACADEMIC_ADMIN'].includes(s.role)
      ),
    [staff]
  );
  const yearMap = useMemo(() => new Map(academicYears.map((y) => [y.id, y.name])), [academicYears]);
  const semMap = useMemo(() => new Map(semesters.map((s) => [s.id, s.name])), [semesters]);
  const groupMap = useMemo(() => new Map(groups.map((g) => [g.id, g.name])), [groups]);
  const subjectMap = useMemo(() => new Map(subjects.map((s) => [s.id, s.name])), [subjects]);

  const filteredSchedules = useMemo(
    () =>
      schedules.filter((s) => {
        if (!showArchived && s.status !== 'ACTIVE') return false;
        if (yearFilter !== 'ALL' && s.academicYearId !== yearFilter) return false;
        if (semesterFilter !== 'ALL' && s.semesterId !== semesterFilter) return false;
        if (teacherFilter !== 'ALL' && s.teacherId !== teacherFilter) return false;
        if (groupFilter !== 'ALL' && s.groupId !== groupFilter) return false;
        if (subjectFilter !== 'ALL' && s.subjectId !== subjectFilter) return false;
        return true;
      }),
    [schedules, showArchived, yearFilter, semesterFilter, teacherFilter, groupFilter, subjectFilter]
  );

  // Active-only schedules for monthly/weekly/daily grid views
  const activeFilteredSchedules = useMemo(
    () => filteredSchedules.filter((s) => s.status === 'ACTIVE'),
    [filteredSchedules]
  );

  const activeCalEvents = useMemo(
    () => calendarEvents.filter((ev) => ev.status === 'ACTIVE'),
    [calendarEvents]
  );

  // Build monthly cells for Monthly Schedule View
  const monthlyCells = useMemo(() => {
    const firstDay = new Date(cursorYear, cursorMonth, 1);
    const startWeekday = (firstDay.getDay() + 6) % 7; // Monday = 0
    const daysInMonth = new Date(cursorYear, cursorMonth + 1, 0).getDate();

    const cells: Array<{ day: number | null; dateStr: string; dayName: DayOfWeek | null }> = [];
    for (let i = 0; i < startWeekday; i++) {
      cells.push({ day: null, dateStr: '', dayName: null });
    }
    for (let d = 1; d <= daysInMonth; d++) {
      const mm = String(cursorMonth + 1).padStart(2, '0');
      const dd = String(d).padStart(2, '0');
      const jsDay = new Date(cursorYear, cursorMonth, d).getDay();
      cells.push({
        day: d,
        dateStr: `${cursorYear}-${mm}-${dd}`,
        dayName: JS_WEEKDAY_TO_ID[jsDay] || null,
      });
    }
    return cells;
  }, [cursorYear, cursorMonth]);

  // Detect overlapping schedule conflicts for teacher, group, AND room (location)
  const conflictWarnings = useMemo(() => {
    const warnings: string[] = [];
    const start = timeToMinutes(form.startTime);
    const end = timeToMinutes(form.endTime);
    if (end <= start) {
      warnings.push('Jam selesai harus lebih akhir daripada jam mulai.');
      return warnings;
    }

    const targetAyId = form.academicYearId || academicYears.find((y) => y.isActive)?.id || academicYears[0]?.id || '';
    const targetSemId = form.semesterId || semesters.find((s) => s.isActive)?.id || semesters[0]?.id || '';
    const normalizedLoc = form.location.trim().toLowerCase();

    for (const s of schedules) {
      if (s.status !== 'ACTIVE') continue;
      if (editingId && s.id === editingId) continue;
      if (s.dayOfWeek !== form.dayOfWeek) continue;
      if (targetAyId && s.academicYearId !== targetAyId) continue;
      if (targetSemId && s.semesterId !== targetSemId) continue;

      const sStart = timeToMinutes(s.startTime);
      const sEnd = timeToMinutes(s.endTime);
      const overlaps = start < sEnd && end > sStart;
      if (!overlaps) continue;

      const slotLabel = `${s.dayOfWeek} (${s.startTime}–${s.endTime})`;
      if (form.teacherId && s.teacherId === form.teacherId) {
        warnings.push(
          `Bentrok Pendidik: ${s.teacherName} sudah terjadwal pada ${slotLabel} (${subjectMap.get(s.subjectId) || s.subjectId}).`
        );
      }
      if (form.groupId && s.groupId === form.groupId) {
        warnings.push(
          `Bentrok Rombel: ${groupMap.get(s.groupId) || s.groupId} sudah memiliki jadwal pada ${slotLabel}.`
        );
      }
      if (normalizedLoc && s.location && s.location.trim().toLowerCase() === normalizedLoc) {
        warnings.push(
          `Bentrok Ruang: "${s.location}" sudah digunakan pada ${slotLabel} (${groupMap.get(s.groupId) || s.groupId}).`
        );
      }
    }

    return warnings;
  }, [form, schedules, academicYears, semesters, editingId, subjectMap, groupMap]);

  const openCreate = () => {
    setEditingId(null);
    setForm({
      academicYearId: academicYears.find((y) => y.isActive)?.id || academicYears[0]?.id || '',
      semesterId: semesters.find((s) => s.isActive)?.id || semesters[0]?.id || '',
      programCode: 'PAKET_C',
      groupId: '',
      subjectId: '',
      teacherId: '',
      dayOfWeek: 'Senin',
      startTime: '08:00',
      endTime: '09:30',
      location: 'Ruang Belajar 1',
      learningMode: 'TATAP_MUKA',
      notes: '',
    });
    setModalOpen(true);
  };

  const openEdit = (sch: Schedule) => {
    setEditingId(sch.id);
    setForm({
      academicYearId: sch.academicYearId,
      semesterId: sch.semesterId,
      programCode: sch.programCode,
      groupId: sch.groupId,
      subjectId: sch.subjectId,
      teacherId: sch.teacherId,
      dayOfWeek: sch.dayOfWeek,
      startTime: sch.startTime,
      endTime: sch.endTime,
      location: sch.location || '',
      learningMode: sch.learningMode,
      notes: sch.notes || '',
    });
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canManage || !userProfile) return;
    if (conflictWarnings.length > 0) {
      showToast('Jadwal bentrok terdeteksi', 'error', conflictWarnings[0]);
      return;
    }
    const ayId = form.academicYearId || academicYears[0]?.id || '';
    const semId = form.semesterId || semesters[0]?.id || '';
    const teacher = activeStaff.find((t) => t.uid === form.teacherId);
    if (!ayId || !semId || !form.groupId || !form.subjectId || !teacher) {
      showToast('Lengkapi seluruh data jadwal', 'error');
      return;
    }

    const payload = {
      academicYearId: ayId,
      semesterId: semId,
      programCode: form.programCode,
      groupId: form.groupId,
      subjectId: form.subjectId,
      teacherId: teacher.uid,
      teacherName: teacher.fullName,
      dayOfWeek: form.dayOfWeek,
      startTime: form.startTime,
      endTime: form.endTime,
      location: form.location.trim().slice(0, 120),
      learningMode: form.learningMode,
      notes: form.notes.trim().slice(0, 400),
      status: 'ACTIVE',
    };

    try {
      if (editingId) {
        await updateDocument('schedules', editingId, payload, userProfile.uid);
        await logAudit({
          userId: userProfile.uid,
          userEmail: userProfile.email,
          userRole: userProfile.role,
          action: 'UPDATE',
          recordType: 'schedules',
          recordId: editingId,
          summary: `Memperbarui jadwal ${form.dayOfWeek} ${form.startTime}-${form.endTime} (${teacher.fullName})`,
        });
        showToast('Jadwal mengajar diperbarui', 'success');
      } else {
        const id = await createDocument('schedules', payload, userProfile.uid);
        await logAudit({
          userId: userProfile.uid,
          userEmail: userProfile.email,
          userRole: userProfile.role,
          action: 'CREATE',
          recordType: 'schedules',
          recordId: id,
          summary: `Menambah jadwal ${form.dayOfWeek} ${form.startTime}-${form.endTime} (${teacher.fullName})`,
        });
        showToast('Jadwal mengajar berhasil disimpan', 'success');
      }
      setModalOpen(false);
      setEditingId(null);
    } catch (err) {
      showToast('Gagal menyimpan jadwal', 'error', err instanceof Error ? err.message : undefined);
    }
  };

  const handleToggleArchive = async (sch: Schedule) => {
    if (!canManage || !userProfile) return;
    const nextStatus = sch.status === 'ARCHIVED' ? 'ACTIVE' : 'ARCHIVED';
    try {
      await updateDocument('schedules', sch.id, { status: nextStatus }, userProfile.uid);
      await logAudit({
        userId: userProfile.uid,
        userEmail: userProfile.email,
        userRole: userProfile.role,
        action: nextStatus === 'ARCHIVED' ? 'ARCHIVE' : 'UPDATE',
        recordType: 'schedules',
        recordId: sch.id,
        summary: `${nextStatus === 'ARCHIVED' ? 'Mengarsipkan' : 'Memulihkan'} jadwal ${sch.dayOfWeek} ${sch.startTime}-${sch.endTime}`,
      });
      showToast(nextStatus === 'ARCHIVED' ? 'Jadwal diarsipkan' : 'Jadwal dipulihkan', 'info');
    } catch (err) {
      showToast('Gagal mengubah status jadwal', 'error', err instanceof Error ? err.message : undefined);
    }
  };

  const handleExportPdf = async () => {
    await exportOfficialPdf(institution, {
      filename: 'Jadwal_Pembelajaran_SKB_Mitra',
      title: 'Jadwal Kegiatan Belajar Mengajar',
      subtitle: `SPNF SKB Minahasa Tenggara · Total ${activeFilteredSchedules.length} Sesi`,
      orientation: 'landscape',
      table: {
        headers: ['Hari', 'Jam', 'Program', 'Rombel', 'Mata Pelajaran', 'Pendidik / Pamong', 'Moda', 'Lokasi'],
        rows: activeFilteredSchedules.map((s) => [
          s.dayOfWeek,
          `${s.startTime}–${s.endTime}`,
          s.programCode.replace('_', ' '),
          groupMap.get(s.groupId) || s.groupId,
          subjectMap.get(s.subjectId) || s.subjectId,
          s.teacherName,
          LEARNING_MODE_LABELS[s.learningMode],
          s.location || '-',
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
        title="Jadwal Mengajar"
        description="Pengelolaan jadwal harian, mingguan, dan bulanan untuk tatap muka, tutorial, dan belajar mandiri dengan deteksi bentrok otomatis (pendidik, ruang, rombel)."
        actions={
          <div className="no-print flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              <Printer className="h-3.5 w-3.5" />
              Cetak
            </button>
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
                onClick={openCreate}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#17365D] px-4 py-2 text-xs font-semibold text-white hover:bg-[#1e4677]"
              >
                <Plus className="h-4 w-4" />
                Tambah Jadwal
              </button>
            )}
          </div>
        }
      />

      {/* View Mode & Filters */}
      <div className="no-print mb-5 space-y-3 rounded-xl border border-slate-200 bg-white p-4">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-wrap gap-1 rounded-lg bg-slate-100 p-1 w-fit">
            {[
              { id: 'weekly', label: 'Mingguan' },
              { id: 'daily', label: 'Harian' },
              { id: 'monthly', label: 'Bulanan' },
              { id: 'list', label: 'Daftar Tabel' },
            ].map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => setViewMode(m.id as 'weekly' | 'daily' | 'monthly' | 'list')}
                className={`rounded-md px-3 py-1.5 text-xs font-semibold whitespace-nowrap ${
                  viewMode === m.id ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
                }`}
              >
                {m.label}
              </button>
            ))}
          </div>

          <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-600 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={showArchived}
              onChange={(e) => setShowArchived(e.target.checked)}
              className="rounded border-slate-300"
            />
            Tampilkan jadwal diarsipkan
          </label>
        </div>

        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-5">
          <select
            value={yearFilter}
            onChange={(e) => setYearFilter(e.target.value)}
            className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs"
          >
            <option value="ALL">Semua Tahun Pelajaran</option>
            {academicYears.map((y) => (
              <option key={y.id} value={y.id}>
                TA {y.name}
              </option>
            ))}
          </select>
          <select
            value={semesterFilter}
            onChange={(e) => setSemesterFilter(e.target.value)}
            className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs"
          >
            <option value="ALL">Semua Semester</option>
            {semesters
              .filter((s) => yearFilter === 'ALL' || s.academicYearId === yearFilter)
              .map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name} ({yearMap.get(s.academicYearId) || ''})
                </option>
              ))}
          </select>
          <select
            value={teacherFilter}
            onChange={(e) => setTeacherFilter(e.target.value)}
            className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs"
          >
            <option value="ALL">Semua Pendidik</option>
            {activeStaff.map((s) => (
              <option key={s.uid} value={s.uid}>
                {s.fullName}
              </option>
            ))}
          </select>
          <select
            value={groupFilter}
            onChange={(e) => setGroupFilter(e.target.value)}
            className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs"
          >
            <option value="ALL">Semua Rombel</option>
            {groups.map((g) => (
              <option key={g.id} value={g.id}>
                {g.name}
              </option>
            ))}
          </select>
          <select
            value={subjectFilter}
            onChange={(e) => setSubjectFilter(e.target.value)}
            className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs"
          >
            <option value="ALL">Semua Mapel</option>
            {subjects.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
        </div>
      </div>

      {filteredSchedules.length === 0 ? (
        <EmptyState
          title="Belum ada jadwal mengajar"
          description="Tambahkan jadwal kegiatan belajar untuk rombel dan mata pelajaran aktif."
          icon={<CalendarRange className="h-6 w-6" />}
        />
      ) : viewMode === 'weekly' ? (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {DAYS.map((day) => {
            const items = activeFilteredSchedules
              .filter((s) => s.dayOfWeek === day)
              .sort((a, b) => a.startTime.localeCompare(b.startTime));
            return (
              <div key={day} className="rounded-xl border border-slate-200 bg-white">
                <div className="flex items-center justify-between border-b border-slate-200 bg-slate-50 px-4 py-3">
                  <h3 className="text-sm font-semibold text-slate-900">{day}</h3>
                  <span className="font-mono text-xs text-slate-500 tabular-nums">{items.length} sesi</span>
                </div>
                <div className="divide-y divide-slate-100 p-3">
                  {items.length === 0 ? (
                    <p className="py-4 text-center text-xs text-slate-400">Tidak ada sesi terjadwal</p>
                  ) : (
                    items.map((s) => (
                      <div key={s.id} className="py-2.5 first:pt-1 last:pb-1">
                        <div className="flex items-start justify-between gap-2">
                          <span className="font-mono text-xs font-semibold text-[#17365D] tabular-nums">
                            {s.startTime}–{s.endTime}
                          </span>
                          {canManage && (
                            <div className="no-print flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => openEdit(s)}
                                className="text-slate-400 hover:text-[#17365D]"
                                title="Ubah jadwal"
                              >
                                <Edit3 className="h-3.5 w-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => void handleToggleArchive(s)}
                                className="text-slate-400 hover:text-red-600"
                                title="Arsipkan jadwal"
                              >
                                <Archive className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          )}
                        </div>
                        <p className="mt-1 text-xs font-semibold text-slate-900">
                          {subjectMap.get(s.subjectId) || s.subjectId}
                        </p>
                        <p className="mt-0.5 text-[11px] text-slate-600">
                          {groupMap.get(s.groupId) || s.groupId} · {s.teacherName}
                        </p>
                        <p className="mt-0.5 text-[11px] text-slate-500">
                          {LEARNING_MODE_LABELS[s.learningMode]} · {s.location || '-'}
                        </p>
                      </div>
                    ))
                  )}
                </div>
              </div>
            );
          })}
        </div>
      ) : viewMode === 'daily' ? (
        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <div className="mb-4 flex flex-wrap gap-1.5">
            {DAYS.map((d) => (
              <button
                key={d}
                type="button"
                onClick={() => setSelectedDay(d)}
                className={`rounded-lg px-3.5 py-1.5 text-xs font-semibold ${
                  selectedDay === d ? 'bg-[#17365D] text-white' : 'bg-slate-100 text-slate-700'
                }`}
              >
                {d}
              </button>
            ))}
          </div>
          <div className="divide-y divide-slate-100">
            {activeFilteredSchedules
              .filter((s) => s.dayOfWeek === selectedDay)
              .sort((a, b) => a.startTime.localeCompare(b.startTime))
              .map((s) => (
                <div key={s.id} className="flex flex-col gap-2 py-3 sm:flex-row sm:items-center sm:justify-between">
                  <div>
                    <p className="text-sm font-semibold text-slate-900">
                      {subjectMap.get(s.subjectId) || s.subjectId}
                    </p>
                    <p className="text-xs text-slate-600">
                      {groupMap.get(s.groupId) || s.groupId} · {s.teacherName} · {LEARNING_MODE_LABELS[s.learningMode]} ·{' '}
                      {s.location || '-'}
                    </p>
                    {s.notes && <p className="mt-0.5 text-[11px] text-slate-500">{s.notes}</p>}
                  </div>
                  <div className="flex items-center gap-3">
                    <span className="font-mono text-xs font-semibold text-[#17365D] tabular-nums">
                      {s.startTime}–{s.endTime}
                    </span>
                    {canManage && (
                      <div className="no-print flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => openEdit(s)}
                          className="rounded-lg border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-100"
                          title="Ubah jadwal"
                        >
                          <Edit3 className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleToggleArchive(s)}
                          className="rounded-lg border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-100"
                          title="Arsipkan jadwal"
                        >
                          <Archive className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              ))}
          </div>
        </div>
      ) : viewMode === 'monthly' ? (
        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="font-display text-base font-semibold text-slate-900">
                Jadwal Bulanan · {MONTH_NAMES_ID[cursorMonth]} {cursorYear}
              </h2>
              <p className="text-xs text-slate-500">
                Proyeksi sesi pembelajaran mingguan beserta penanda hari libur dan agenda kalender akademik.
              </p>
            </div>
            <div className="no-print flex items-center gap-1.5">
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
                Bulan Ini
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
            <div className="min-w-[640px]">
              <div className="grid grid-cols-7 gap-1 text-center text-[11px] font-semibold text-slate-500">
                {['Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab', 'Min'].map((d) => (
                  <div key={d} className="py-2">
                    {d}
                  </div>
                ))}
              </div>
              <div className="grid grid-cols-7 gap-1">
                {monthlyCells.map((cell, idx) => {
                  if (!cell.day) {
                    return <div key={`empty-${idx}`} className="min-h-[96px] rounded-lg bg-slate-50/50" />;
                  }
                  const dayEvents = activeCalEvents.filter(
                    (ev) => cell.dateStr >= ev.startDate && cell.dateStr <= ev.endDate
                  );
                  const isHoliday = dayEvents.some(
                    (ev) => ev.category === 'LIBUR_NASIONAL' || ev.category === 'LIBUR_SEKOLAH'
                  );
                  const daySessions =
                    cell.dayName && !isHoliday
                      ? activeFilteredSchedules
                          .filter((s) => s.dayOfWeek === cell.dayName)
                          .sort((a, b) => a.startTime.localeCompare(b.startTime))
                      : [];
                  const isToday = cell.dateStr === now.toISOString().slice(0, 10);

                  return (
                    <div
                      key={cell.dateStr}
                      className={`min-h-[96px] rounded-lg border p-1.5 ${
                        isHoliday
                          ? 'border-red-200 bg-red-50/40'
                          : isToday
                            ? 'border-[#2563EB] bg-blue-50/30'
                            : 'border-slate-200 bg-white'
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <span
                          className={`font-mono text-[11px] font-semibold tabular-nums ${
                            isHoliday ? 'text-red-700' : isToday ? 'text-[#2563EB]' : 'text-slate-700'
                          }`}
                        >
                          {cell.day}
                        </span>
                        {daySessions.length > 0 && (
                          <span className="text-[10px] font-mono text-slate-400">{daySessions.length} sesi</span>
                        )}
                      </div>

                      <div className="mt-1 space-y-1">
                        {dayEvents.slice(0, 1).map((ev) => (
                          <div
                            key={ev.id}
                            className="truncate rounded border border-red-200 bg-red-50 px-1 py-0.5 text-[10px] font-medium text-red-800"
                            title={`${ev.title} (${CALENDAR_CATEGORY_LABELS[ev.category]})`}
                          >
                            {ev.title}
                          </div>
                        ))}
                        {daySessions.slice(0, 2).map((s) => (
                          <div
                            key={s.id}
                            onClick={() => canManage && openEdit(s)}
                            className={`truncate rounded bg-slate-100 px-1 py-0.5 text-[10px] text-slate-800 ${
                              canManage ? 'cursor-pointer hover:bg-blue-50 hover:text-[#17365D]' : ''
                            }`}
                            title={`${s.startTime}–${s.endTime} · ${subjectMap.get(s.subjectId) || s.subjectId} · ${groupMap.get(s.groupId) || s.groupId} (${s.location || '-'})`}
                          >
                            <span className="font-mono font-semibold">{s.startTime}</span>{' '}
                            {subjectMap.get(s.subjectId) || s.subjectId}
                          </div>
                        ))}
                        {daySessions.length > 2 && (
                          <p className="text-[10px] text-slate-500">+{daySessions.length - 2} sesi lagi</p>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      ) : (
        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 bg-slate-50 text-slate-600">
                <tr>
                  <th className="px-5 py-3 font-semibold">Hari & Jam</th>
                  <th className="px-4 py-3 font-semibold">Rombel</th>
                  <th className="px-4 py-3 font-semibold">Mata Pelajaran</th>
                  <th className="px-4 py-3 font-semibold">Pendidik</th>
                  <th className="px-4 py-3 font-semibold">Moda & Lokasi</th>
                  <th className="px-4 py-3 font-semibold">Periode</th>
                  {showArchived && <th className="px-4 py-3 font-semibold">Status</th>}
                  {canManage && <th className="no-print px-5 py-3 text-right font-semibold">Aksi</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredSchedules.map((s) => (
                  <tr key={s.id} className="hover:bg-slate-50">
                    <td className="px-5 py-3 font-mono font-semibold text-slate-900">
                      {s.dayOfWeek} · {s.startTime}–{s.endTime}
                    </td>
                    <td className="px-4 py-3 text-slate-700">{groupMap.get(s.groupId) || s.groupId}</td>
                    <td className="px-4 py-3 font-medium text-slate-900">
                      {subjectMap.get(s.subjectId) || s.subjectId}
                    </td>
                    <td className="px-4 py-3 text-slate-600">{s.teacherName}</td>
                    <td className="px-4 py-3 text-slate-600">
                      {LEARNING_MODE_LABELS[s.learningMode]} · {s.location || '-'}
                    </td>
                    <td className="px-4 py-3 text-slate-500">
                      {yearMap.get(s.academicYearId) || '-'} / {semMap.get(s.semesterId) || '-'}
                    </td>
                    {showArchived && (
                      <td className="px-4 py-3">
                        <StatusText status={s.status} label={s.status === 'ACTIVE' ? 'Aktif' : 'Arsip'} />
                      </td>
                    )}
                    {canManage && (
                      <td className="no-print px-5 py-3 text-right">
                        <div className="inline-flex gap-1">
                          <button
                            type="button"
                            onClick={() => openEdit(s)}
                            className="rounded-lg border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-100"
                            title="Ubah jadwal"
                          >
                            <Edit3 className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleToggleArchive(s)}
                            className="rounded-lg border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-100"
                            title={s.status === 'ARCHIVED' ? 'Pulihkan jadwal' : 'Arsipkan jadwal'}
                          >
                            {s.status === 'ARCHIVED' ? (
                              <RotateCcw className="h-3.5 w-3.5 text-emerald-700" />
                            ) : (
                              <Archive className="h-3.5 w-3.5" />
                            )}
                          </button>
                        </div>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Modal Add / Edit Schedule */}
      <Modal
        open={modalOpen}
        onClose={() => {
          setModalOpen(false);
          setEditingId(null);
        }}
        title={editingId ? 'Ubah Jadwal Mengajar' : 'Tambah Jadwal Mengajar'}
        size="lg"
      >
        <form onSubmit={handleSave} className="space-y-4">
          {conflictWarnings.length > 0 && (
            <div className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
              <div className="space-y-1">
                {conflictWarnings.map((w, idx) => (
                  <p key={idx}>{w}</p>
                ))}
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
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
                      {s.name} ({yearMap.get(s.academicYearId) || ''})
                    </option>
                  ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700">Rombel *</label>
              <select
                required
                value={form.groupId}
                onChange={(e) => {
                  const g = groups.find((x) => x.id === e.target.value);
                  setForm({
                    ...form,
                    groupId: e.target.value,
                    programCode: g?.programCode || form.programCode,
                    location: g?.room || form.location,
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
                required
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
            <div>
              <label className="block text-xs font-medium text-slate-700">Pendidik / Pamong *</label>
              <select
                required
                value={form.teacherId}
                onChange={(e) => setForm({ ...form, teacherId: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              >
                <option value="">-- Pilih Pendidik --</option>
                {activeStaff.map((s) => (
                  <option key={s.uid} value={s.uid}>
                    {s.fullName}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700">Hari *</label>
              <select
                value={form.dayOfWeek}
                onChange={(e) => setForm({ ...form, dayOfWeek: e.target.value as DayOfWeek })}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              >
                {DAYS.map((d) => (
                  <option key={d} value={d}>
                    {d}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700">Jam Mulai *</label>
              <input
                type="time"
                required
                value={form.startTime}
                onChange={(e) => setForm({ ...form, startTime: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700">Jam Selesai *</label>
              <input
                type="time"
                required
                value={form.endTime}
                onChange={(e) => setForm({ ...form, endTime: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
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
              <label className="block text-xs font-medium text-slate-700">Lokasi / Ruang</label>
              <input
                type="text"
                value={form.location}
                onChange={(e) => setForm({ ...form, location: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-slate-700">Catatan Tambahan</label>
              <input
                type="text"
                value={form.notes}
                onChange={(e) => setForm({ ...form, notes: e.target.value })}
                placeholder="Opsional (mis. Praktikum vokasi atau pertemuan Pokjar)"
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2">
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
            <button
              type="submit"
              disabled={conflictWarnings.length > 0}
              className="rounded-lg bg-[#17365D] px-4 py-2 text-sm font-semibold text-white disabled:opacity-50"
            >
              {editingId ? 'Simpan Perubahan' : 'Simpan Jadwal'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
