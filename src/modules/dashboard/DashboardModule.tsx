import React, { useMemo } from 'react';
import {
  Award,
  BookOpen,
  CalendarDays,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  FileText,
  GraduationCap,
  Layers,
  NotebookPen,
  Users,
} from 'lucide-react';
import { PageHeader, StatCard, StatusText } from '../../components/UI';
import { useAuth } from '../../contexts/AuthContext';
import {
  CALENDAR_CATEGORY_LABELS,
  LEARNING_MODE_LABELS,
  PROGRAM_LABELS,
  ROLE_LABELS,
  WORKFLOW_STATUS_LABELS,
  getLocalDateString,
  type AcademicCalendarEvent,
  type AcademicYear,
  type Assessment,
  type AttendanceRecord,
  type DayOfWeek,
  type LearningGroup,
  type LessonPlan,
  type ModuleKey,
  type Schedule,
  type Semester,
  type StaffDirectoryEntry,
  type Student,
  type Subject,
  type TeachingJournal,
} from '../../types';

const INDONESIAN_DAYS: Record<number, DayOfWeek | null> = {
  0: null,
  1: 'Senin',
  2: 'Selasa',
  3: 'Rabu',
  4: 'Kamis',
  5: 'Jumat',
  6: 'Sabtu',
};

export function DashboardModule({
  students,
  staff,
  groups,
  subjects,
  activeYear,
  activeSemester,
  schedules,
  calendarEvents,
  lessonPlans,
  journals,
  attendanceRecords,
  assessments,
  onNavigate,
}: {
  students: Student[];
  staff: StaffDirectoryEntry[];
  groups: LearningGroup[];
  subjects: Subject[];
  activeYear: AcademicYear | null;
  activeSemester: Semester | null;
  schedules: Schedule[];
  calendarEvents: AcademicCalendarEvent[];
  lessonPlans: LessonPlan[];
  journals: TeachingJournal[];
  attendanceRecords: AttendanceRecord[];
  assessments: Assessment[];
  onNavigate: (m: ModuleKey) => void;
}) {
  const { userProfile } = useAuth();
  const role = userProfile?.role || 'TEACHER';

  const activeStudents = useMemo(() => students.filter((s) => s.status === 'ACTIVE'), [students]);
  const activeEducators = useMemo(
    () =>
      staff.filter(
        (u) => u.active && ['TEACHER', 'LEARNING_TUTOR', 'ACADEMIC_ADMIN', 'HEAD_OF_INSTITUTION'].includes(u.role)
      ),
    [staff]
  );
  const activeGroups = useMemo(() => groups.filter((g) => g.status === 'ACTIVE'), [groups]);

  const todayName = INDONESIAN_DAYS[new Date().getDay()];
  const todaySchedules = useMemo(() => {
    const active = schedules.filter((s) => s.status === 'ACTIVE' && s.dayOfWeek === todayName);
    if (role === 'TEACHER' || role === 'LEARNING_TUTOR') {
      return active.filter((s) => s.teacherId === userProfile?.uid);
    }
    return active;
  }, [schedules, todayName, role, userProfile?.uid]);

  // Real attendance calculation
  const attendanceStats = useMemo(() => {
    let totalPresent = 0;
    let totalValid = 0;
    for (const rec of attendanceRecords) {
      if (!rec.requireAttendance || rec.status === 'DRAFT') continue;
      for (const item of rec.records || []) {
        totalValid += 1;
        if (item.status === 'PRESENT') totalPresent += 1;
      }
    }
    const pct = totalValid > 0 ? Math.round((totalPresent / totalValid) * 1000) / 10 : 0;
    return { totalPresent, totalValid, pct };
  }, [attendanceRecords]);

  // Program distribution
  const programCounts = useMemo(() => {
    const counts = { PAKET_A: 0, PAKET_B: 0, PAKET_C: 0 };
    for (const s of activeStudents) {
      if (s.programCode in counts) {
        counts[s.programCode] += 1;
      }
    }
    const maxVal = Math.max(1, counts.PAKET_A, counts.PAKET_B, counts.PAKET_C);
    return { counts, maxVal };
  }, [activeStudents]);

  // Lesson plans & journals stats
  const pendingLessonPlans = useMemo(
    () => lessonPlans.filter((p) => p.status === 'SUBMITTED' || p.status === 'DRAFT' || p.status === 'REVISION'),
    [lessonPlans]
  );
  const submittedForReviewPlans = useMemo(
    () => lessonPlans.filter((p) => p.status === 'SUBMITTED'),
    [lessonPlans]
  );
  const submittedJournals = useMemo(
    () => journals.filter((j) => j.status === 'SUBMITTED' || j.status === 'APPROVED'),
    [journals]
  );
  const submittedForReviewJournals = useMemo(
    () => journals.filter((j) => j.status === 'SUBMITTED'),
    [journals]
  );

  // Upcoming calendar events
  const upcomingEvents = useMemo(() => {
    const todayStr = getLocalDateString();
    return calendarEvents
      .filter((e) => e.status === 'ACTIVE' && e.endDate >= todayStr)
      .sort((a, b) => a.startDate.localeCompare(b.startDate))
      .slice(0, 5);
  }, [calendarEvents]);

  const subjectMap = useMemo(() => new Map(subjects.map((s) => [s.id, s.name])), [subjects]);
  const groupMap = useMemo(() => new Map(groups.map((g) => [g.id, g.name])), [groups]);

  // Attendance trend by month (from real records)
  const monthlyAttendanceTrend = useMemo(() => {
    const byMonth = new Map<string, { present: number; total: number }>();
    for (const rec of attendanceRecords) {
      if (!rec.requireAttendance || rec.status === 'DRAFT' || !rec.date) continue;
      const monthKey = rec.date.slice(0, 7);
      const curr = byMonth.get(monthKey) || { present: 0, total: 0 };
      for (const r of rec.records || []) {
        curr.total += 1;
        if (r.status === 'PRESENT') curr.present += 1;
      }
      byMonth.set(monthKey, curr);
    }
    return Array.from(byMonth.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .slice(-6)
      .map(([month, val]) => ({
        month,
        pct: val.total > 0 ? Math.round((val.present / val.total) * 100) : 0,
      }));
  }, [attendanceRecords]);

  return (
    <div>
      <PageHeader
        title={`Selamat Datang, ${userProfile?.fullName || 'Pengguna'}`}
        description={`${ROLE_LABELS[role]} · ${
          activeYear ? `Tahun Pelajaran ${activeYear.name}` : 'Tahun Pelajaran belum diatur'
        }${activeSemester ? ` · Semester ${activeSemester.name}` : ''}`}
        actions={
          <div className="flex items-center gap-2">
            {(role === 'TEACHER' || role === 'LEARNING_TUTOR') && (
              <>
                <button
                  type="button"
                  onClick={() => onNavigate('journals')}
                  className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-[#1D4ED8] to-[#0D9488] px-4 py-2 text-xs font-semibold text-white shadow-sm hover:opacity-95 whitespace-nowrap"
                >
                  <NotebookPen className="h-3.5 w-3.5" />
                  Isi Jurnal Mengajar
                </button>
                <button
                  type="button"
                  onClick={() => onNavigate('attendance')}
                  className="inline-flex items-center gap-2 rounded-xl border border-teal-200 bg-teal-50/70 px-4 py-2 text-xs font-semibold text-teal-800 hover:bg-teal-100/70 whitespace-nowrap"
                >
                  <ClipboardCheck className="h-3.5 w-3.5" />
                  Catat Presensi
                </button>
              </>
            )}
            {(role === 'HEAD_OF_INSTITUTION' || role === 'SUPER_ADMIN') && (
              <>
                <button
                  type="button"
                  onClick={() => onNavigate('head-dashboard')}
                  className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-[#1D4ED8] to-[#0D9488] px-4 py-2 text-xs font-semibold text-white shadow-sm hover:opacity-95 whitespace-nowrap"
                >
                  <Layers className="h-3.5 w-3.5" />
                  Dasbor Kepala SKB
                </button>
                <button
                  type="button"
                  onClick={() => onNavigate('reports')}
                  className="inline-flex items-center gap-2 rounded-xl border border-indigo-200 bg-indigo-50/70 px-4 py-2 text-xs font-semibold text-indigo-800 hover:bg-indigo-100/70 whitespace-nowrap"
                >
                  <FileText className="h-3.5 w-3.5" />
                  Rapor & Laporan
                </button>
              </>
            )}
            {role === 'ACADEMIC_ADMIN' && (
              <>
                <button
                  type="button"
                  onClick={() => onNavigate('students')}
                  className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-[#1D4ED8] to-[#0D9488] px-4 py-2 text-xs font-semibold text-white shadow-sm hover:opacity-95 whitespace-nowrap"
                >
                  <GraduationCap className="h-3.5 w-3.5" />
                  Kelola Siswa
                </button>
                <button
                  type="button"
                  onClick={() => onNavigate('academics')}
                  className="inline-flex items-center gap-2 rounded-xl border border-indigo-200 bg-indigo-50/70 px-4 py-2 text-xs font-semibold text-indigo-800 hover:bg-indigo-100/70 whitespace-nowrap"
                >
                  <Layers className="h-3.5 w-3.5" />
                  Struktur Akademik
                </button>
              </>
            )}
          </div>
        }
      />

      {/* Primary KPI Strip */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-5">
        <StatCard
          label="Peserta Didik Aktif"
          value={activeStudents.length}
          subtext={`Total tercatat: ${students.length} siswa`}
          icon={<GraduationCap className="h-4 w-4" />}
          accent="blue"
        />
        <StatCard
          label="Pendidik & Pamong"
          value={activeEducators.length}
          subtext="Akun pendidik aktif"
          icon={<Users className="h-4 w-4" />}
          accent="teal"
        />
        <StatCard
          label="Rombongan Belajar"
          value={activeGroups.length}
          subtext="Paket A, B, dan C"
          icon={<Layers className="h-4 w-4" />}
          accent="indigo"
        />
        <StatCard
          label="Tingkat Kehadiran"
          value={attendanceStats.totalValid > 0 ? `${attendanceStats.pct}%` : 'Belum ada'}
          subtext={
            attendanceStats.totalValid > 0
              ? `${attendanceStats.totalPresent} dari ${attendanceStats.totalValid} presensi valid`
              : 'Belum ada data presensi'
          }
          icon={<ClipboardCheck className="h-4 w-4" />}
          accent="emerald"
        />
        <StatCard
          label="Jurnal & RPP"
          value={`${submittedJournals.length} / ${lessonPlans.length}`}
          subtext={`${pendingLessonPlans.length} RPP belum disetujui · ${assessments.length} asesmen`}
          icon={<BookOpen className="h-4 w-4" />}
          accent="amber"
        />
      </div>

      {/* Charts & Analytical Summary */}
      <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Student Distribution by Program */}
        <div className="rounded-2xl border border-slate-200/90 bg-white/95 p-6 shadow-sm shadow-slate-900/[0.03] lg:col-span-6">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="font-display text-sm font-bold text-slate-900">
                Distribusi Peserta Didik per Program
              </h2>
              <p className="mt-0.5 text-xs text-slate-500">
                Data peserta didik aktif berdasarkan program kesetaraan
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('students')}
              className="text-xs font-semibold text-[#2563EB] hover:underline whitespace-nowrap"
            >
              Kelola Siswa
            </button>
          </div>

          <div className="mt-6 space-y-4">
            {(['PAKET_A', 'PAKET_B', 'PAKET_C'] as const).map((code) => {
              const count = programCounts.counts[code];
              const widthPct = activeStudents.length > 0 ? Math.round((count / programCounts.maxVal) * 100) : 0;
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
                    <span className="font-mono font-semibold text-slate-900 tabular-nums">{count} siswa</span>
                  </div>
                  <div className="mt-1.5 h-3 w-full overflow-hidden rounded-full bg-slate-100">
                    <div
                      className={`h-full rounded-full transition-all duration-300 ${barColor}`}
                      style={{ width: `${widthPct}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Attendance Trend & Academic Activity */}
        <div className="rounded-2xl border border-slate-200/90 bg-white/95 p-6 shadow-sm shadow-slate-900/[0.03] lg:col-span-6">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="font-display text-sm font-bold text-slate-900">
                Tren Persentase Kehadiran Bulanan
              </h2>
              <p className="mt-0.5 text-xs text-slate-500">
                Dihitung otomatis dari rekap presensi yang wajib hadir
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('attendance')}
              className="text-xs font-semibold text-[#0D9488] hover:underline whitespace-nowrap"
            >
              Lihat Rekap
            </button>
          </div>

          {monthlyAttendanceTrend.length === 0 ? (
            <div className="mt-6 flex h-36 items-center justify-center rounded-xl border border-dashed border-slate-200 bg-slate-50/70 text-xs text-slate-500">
              Belum ada catatan presensi untuk ditampilkan pada grafik tren.
            </div>
          ) : (
            <div className="mt-6 flex h-36 items-end gap-4 border-b border-slate-200 pb-2">
              {monthlyAttendanceTrend.map((pt) => (
                <div key={pt.month} className="flex flex-1 flex-col items-center gap-1.5">
                  <span className="font-mono text-[11px] font-semibold text-teal-700 tabular-nums">
                    {pt.pct}%
                  </span>
                  <div className="flex w-full max-w-[42px] items-end rounded-t-lg bg-teal-50/80 h-24">
                    <div
                      className="w-full rounded-t-lg bg-gradient-to-t from-[#0D9488] to-[#2DD4BF] transition-all"
                      style={{ height: `${Math.max(4, pt.pct)}%` }}
                    />
                  </div>
                  <span className="font-mono text-[10px] text-slate-500">{pt.month}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Operational Sections: Today Schedule, Approvals, Upcoming Calendar */}
      <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Today's Schedule */}
        <div className="rounded-xl border border-slate-200 bg-white p-6 lg:col-span-5">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">
                Jadwal Mengajar Hari Ini {todayName ? `(${todayName})` : '(Hari Minggu)'}
              </h2>
              <p className="mt-0.5 text-xs text-slate-500">Kegiatan belajar terjadwal hari ini</p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('schedules')}
              className="text-xs font-medium text-[#2563EB] hover:underline whitespace-nowrap"
            >
              Semua Jadwal
            </button>
          </div>

          <div className="mt-4 divide-y divide-slate-100">
            {todaySchedules.length === 0 ? (
              <p className="py-8 text-center text-xs text-slate-500">
                Tidak ada jadwal mengajar aktif untuk hari ini.
              </p>
            ) : (
              todaySchedules.slice(0, 6).map((sch) => (
                <div key={sch.id} className="flex items-start justify-between gap-3 py-3">
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-slate-900 truncate">
                      {subjectMap.get(sch.subjectId) || sch.subjectId}
                    </p>
                    <p className="mt-0.5 text-xs text-slate-500 truncate">
                      {groupMap.get(sch.groupId) || sch.groupId} · {sch.teacherName} ·{' '}
                      {LEARNING_MODE_LABELS[sch.learningMode]}
                    </p>
                  </div>
                  <span className="font-mono text-xs font-medium text-[#17365D] tabular-nums shrink-0">
                    {sch.startTime}–{sch.endTime}
                  </span>
                </div>
              ))
            )}
          </div>
        </div>

        {/* Administrative Tasks & Review Queue */}
        <div className="rounded-xl border border-slate-200 bg-white p-6 lg:col-span-4">
          <h2 className="text-sm font-semibold text-slate-900">Ringkasan Tugas & Persetujuan</h2>
          <p className="mt-0.5 text-xs text-slate-500">Status alur kerja dokumen pembelajaran</p>

          <div className="mt-4 space-y-3">
            <button
              type="button"
              onClick={() => onNavigate('lesson-plans')}
              className="flex w-full items-center justify-between rounded-lg border border-slate-200 p-3 text-left hover:bg-slate-50"
            >
              <div className="flex items-center gap-2.5">
                <FileText className="h-4 w-4 text-[#17365D]" />
                <div>
                  <p className="text-xs font-semibold text-slate-900">RPP / Modul Ajar</p>
                  <p className="text-[11px] text-slate-500">
                    {submittedForReviewPlans.length} menunggu persetujuan
                  </p>
                </div>
              </div>
              <StatusText
                status={submittedForReviewPlans.length > 0 ? 'SUBMITTED' : 'APPROVED'}
                label={`${lessonPlans.length} dok`}
              />
            </button>

            <button
              type="button"
              onClick={() => onNavigate('journals')}
              className="flex w-full items-center justify-between rounded-lg border border-slate-200 p-3 text-left hover:bg-slate-50"
            >
              <div className="flex items-center gap-2.5">
                <NotebookPen className="h-4 w-4 text-[#0D9488]" />
                <div>
                  <p className="text-xs font-semibold text-slate-900">Jurnal Mengajar</p>
                  <p className="text-[11px] text-slate-500">
                    {submittedForReviewJournals.length} menunggu tinjauan
                  </p>
                </div>
              </div>
              <StatusText
                status={submittedForReviewJournals.length > 0 ? 'SUBMITTED' : 'ACTIVE'}
                label={`${journals.length} entri`}
              />
            </button>

            <button
              type="button"
              onClick={() => onNavigate('assessments')}
              className="flex w-full items-center justify-between rounded-lg border border-slate-200 p-3 text-left hover:bg-slate-50"
            >
              <div className="flex items-center gap-2.5">
                <Award className="h-4 w-4 text-[#2563EB]" />
                <div>
                  <p className="text-xs font-semibold text-slate-900">Asesmen & Penilaian</p>
                  <p className="text-[11px] text-slate-500">Diagnostik, Formatif, Sumatif</p>
                </div>
              </div>
              <span className="font-mono text-xs font-semibold text-slate-700 tabular-nums">
                {assessments.length} instrumen
              </span>
            </button>
          </div>
        </div>

        {/* Upcoming Academic Calendar */}
        <div className="rounded-xl border border-slate-200 bg-white p-6 lg:col-span-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-900">Agenda Mendatang</h2>
            <button
              type="button"
              onClick={() => onNavigate('calendar')}
              className="text-xs font-medium text-[#2563EB] hover:underline whitespace-nowrap"
            >
              Kalender
            </button>
          </div>
          <div className="mt-4 space-y-3">
            {upcomingEvents.length === 0 ? (
              <div className="flex flex-col items-center py-6 text-center text-xs text-slate-500">
                <CalendarDays className="mb-2 h-5 w-5 text-slate-400" />
                Belum ada agenda kalender mendatang.
              </div>
            ) : (
              upcomingEvents.map((ev) => (
                <div key={ev.id} className="border-b border-slate-100 pb-2.5 last:border-0 last:pb-0">
                  <p className="text-xs font-semibold text-slate-900">{ev.title}</p>
                  <p className="mt-0.5 text-[11px] text-slate-500">
                    {ev.startDate} · {CALENDAR_CATEGORY_LABELS[ev.category]}
                  </p>
                </div>
              ))
            )}
          </div>
        </div>
      </div>

      {/* Recent Lesson Plans Table (for quick monitoring) */}
      <div className="mt-6 rounded-xl border border-slate-200 bg-white">
        <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">Aktivitas Perencanaan Pembelajaran Terbaru</h2>
            <p className="mt-0.5 text-xs text-slate-500">Pemantauan status RPP / Modul Ajar lintas rombel</p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('lesson-plans')}
            className="text-xs font-medium text-[#2563EB] hover:underline"
          >
            Buka Modul RPP
          </button>
        </div>
        {lessonPlans.length === 0 ? (
          <div className="px-6 py-8 text-center text-xs text-slate-500">
            Belum ada RPP / Modul Ajar yang tercatat di database.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 bg-slate-50 text-slate-600">
                <tr>
                  <th className="px-6 py-3 font-semibold">Topik</th>
                  <th className="px-4 py-3 font-semibold">Program / Fase</th>
                  <th className="px-4 py-3 font-semibold">Pendidik</th>
                  <th className="px-4 py-3 font-semibold">Mode</th>
                  <th className="px-6 py-3 font-semibold">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {lessonPlans.slice(0, 5).map((plan) => (
                  <tr key={plan.id} className="hover:bg-slate-50">
                    <td className="px-6 py-3 font-medium text-slate-900">{plan.topic}</td>
                    <td className="px-4 py-3 text-slate-600">
                      {plan.programCode.replace('_', ' ')} · Fase {plan.phaseCode}
                    </td>
                    <td className="px-4 py-3 text-slate-600">{plan.teacherName}</td>
                    <td className="px-4 py-3 text-slate-600">{LEARNING_MODE_LABELS[plan.learningMode]}</td>
                    <td className="px-6 py-3">
                      <StatusText status={plan.status} label={WORKFLOW_STATUS_LABELS[plan.status]} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
