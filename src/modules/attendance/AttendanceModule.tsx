import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  BookOpen,
  CalendarDays,
  CheckCheck,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  Download,
  FileEdit,
  FileSpreadsheet,
  History,
  Lock,
  Printer,
  RotateCcw,
  Save,
  Search,
  Send,
  ShieldAlert,
  UserCheck,
  Users,
} from 'lucide-react';
import { EmptyState, Modal, PageHeader, StatCard, StatusText } from '../../components/UI';
import { useAuth } from '../../contexts/AuthContext';
import { useToast } from '../../contexts/ToastContext';
import { exportExcelWorkbook, exportOfficialPdf } from '../../services/documentExportService';
import {
  createDocument,
  createNotification,
  logAudit,
  updateDocument,
} from '../../services/firestoreService';
import {
  ATTENDANCE_STATUS_LABELS,
  LEARNING_MODE_LABELS,
  PROGRAM_LABELS,
  type AcademicCalendarEvent,
  type AcademicYear,
  type AttendanceAuditEntry,
  type AttendanceRecord,
  type AttendanceStatus,
  type DayOfWeek,
  type LearningGroup,
  type LearningMode,
  type ProgramCode,
  type Schedule,
  type Semester,
  type Student,
  type StudentAttendanceItem,
  type Subject,
  type TeachingAssignment,
} from '../../types';

type TabKey = 'daily' | 'sessions' | 'group-recap' | 'student-report';

const ATTENDANCE_SESSION_STATUS_LABELS: Record<AttendanceRecord['status'], string> = {
  DRAFT: 'Draf',
  SUBMITTED: 'Diajukan',
  REVISION: 'Perlu Revisi',
  APPROVED: 'Disetujui & Terkunci',
  FINAL: 'Tercatat (Final)',
};

const CORRECTION_STATUS_LABELS: Record<NonNullable<AttendanceRecord['correctionStatus']>, string> = {
  NONE: 'Tidak Ada',
  PENDING: 'Menunggu Persetujuan Koreksi',
  APPROVED: 'Koreksi Disetujui',
  REJECTED: 'Koreksi Ditolak',
};

function sanitizeDocId(raw: string): string {
  return raw.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 120);
}

function getIndonesianDay(dateStr: string): DayOfWeek | 'Minggu' | null {
  if (!dateStr) return null;
  const parts = dateStr.split('-').map(Number);
  if (parts.length !== 3 || parts.some((n) => Number.isNaN(n))) return null;
  const dt = new Date(parts[0], parts[1] - 1, parts[2]);
  const map: Record<number, DayOfWeek | 'Minggu'> = {
    0: 'Minggu',
    1: 'Senin',
    2: 'Selasa',
    3: 'Rabu',
    4: 'Kamis',
    5: 'Jumat',
    6: 'Sabtu',
  };
  return map[dt.getDay()] ?? null;
}

function formatDateId(dateStr: string): string {
  if (!dateStr) return '-';
  const parts = dateStr.split('-').map(Number);
  if (parts.length !== 3 || parts.some((n) => Number.isNaN(n))) return dateStr;
  return new Date(parts[0], parts[1] - 1, parts[2]).toLocaleDateString('id-ID', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });
}

function formatMonthId(monthStr: string): string {
  if (!monthStr || !monthStr.includes('-')) return monthStr || '-';
  const [y, m] = monthStr.split('-').map(Number);
  if (!y || !m) return monthStr;
  return new Date(y, m - 1, 1).toLocaleDateString('id-ID', {
    month: 'long',
    year: 'numeric',
  });
}

function calcPercentage(present: number, validTotal: number): number {
  if (validTotal <= 0) return 0;
  return Math.round((present / validTotal) * 1000) / 10;
}

function isOfficialCountableSession(rec: AttendanceRecord): boolean {
  return Boolean(rec.requireAttendance) && rec.status !== 'DRAFT';
}

function summarizeCounts(records: StudentAttendanceItem[]) {
  let present = 0;
  let sick = 0;
  let permission = 0;
  let absent = 0;
  let other = 0;
  for (const r of records) {
    if (r.status === 'PRESENT') present += 1;
    else if (r.status === 'SICK') sick += 1;
    else if (r.status === 'PERMISSION') permission += 1;
    else if (r.status === 'ABSENT') absent += 1;
    else other += 1;
  }
  return { present, sick, permission, absent, other, total: records.length };
}

export function AttendanceModule({
  attendanceRecords,
  students,
  groups,
  subjects,
  academicYears,
  semesters,
  schedules = [],
  assignments = [],
  calendarEvents = [],
}: {
  attendanceRecords: AttendanceRecord[];
  students: Student[];
  groups: LearningGroup[];
  subjects: Subject[];
  academicYears: AcademicYear[];
  semesters: Semester[];
  schedules?: Schedule[];
  assignments?: TeachingAssignment[];
  calendarEvents?: AcademicCalendarEvent[];
}) {
  const { userProfile, institution } = useAuth();
  const { showToast } = useToast();
  const role = userProfile?.role || 'TEACHER';

  const canRecord = ['SUPER_ADMIN', 'ACADEMIC_ADMIN', 'LEARNING_TUTOR', 'TEACHER'].includes(role);
  const canApprove = ['SUPER_ADMIN', 'HEAD_OF_INSTITUTION'].includes(role);
  const canRequestCorrection = [
    'SUPER_ADMIN',
    'HEAD_OF_INSTITUTION',
    'ACADEMIC_ADMIN',
    'LEARNING_TUTOR',
    'TEACHER',
  ].includes(role);

  const defaultYearId = useMemo(
    () => academicYears.find((y) => y.isActive)?.id || academicYears[0]?.id || '',
    [academicYears]
  );
  const defaultSemId = useMemo(() => {
    const active = semesters.find((s) => s.isActive && (!defaultYearId || s.academicYearId === defaultYearId));
    return active?.id || semesters.find((s) => s.academicYearId === defaultYearId)?.id || semesters[0]?.id || '';
  }, [semesters, defaultYearId]);

  const [tab, setTab] = useState<TabKey>('daily');
  const [printMode, setPrintMode] = useState<'daily' | 'group-recap' | 'student-report'>('daily');

  // Primary shared academic context selectors
  const [selectedYearId, setSelectedYearId] = useState(defaultYearId);
  const [selectedSemId, setSelectedSemId] = useState(defaultSemId);
  const [selectedDate, setSelectedDate] = useState(new Date().toISOString().slice(0, 10));
  const [selectedProgram, setSelectedProgram] = useState<'ALL' | ProgramCode>('ALL');
  const [selectedGroupId, setSelectedGroupId] = useState('');
  const [selectedSubjectId, setSelectedSubjectId] = useState('');
  const [selectedScheduleId, setSelectedScheduleId] = useState('');

  // Daily session state
  const [learningMode, setLearningMode] = useState<LearningMode>('TATAP_MUKA');
  const [requireAttendance, setRequireAttendance] = useState(true);
  const [sessionNote, setSessionNote] = useState('');
  const [items, setItems] = useState<StudentAttendanceItem[]>([]);
  const [saving, setSaving] = useState(false);

  // Bulk selection state
  const [selectedStudentIds, setSelectedStudentIds] = useState<string[]>([]);
  const [bulkStatus, setBulkStatus] = useState<AttendanceStatus>('PRESENT');
  const [bulkNote, setBulkNote] = useState('');

  // Modals: History, Review/Approval, Correction Request, Correction Review
  const [historyRecord, setHistoryRecord] = useState<AttendanceRecord | null>(null);
  const [reviewRecord, setReviewRecord] = useState<AttendanceRecord | null>(null);
  const [reviewDecision, setReviewDecision] = useState<'APPROVED' | 'REVISION'>('APPROVED');
  const [reviewNote, setReviewNote] = useState('');

  const [correctionRecord, setCorrectionRecord] = useState<AttendanceRecord | null>(null);
  const [correctionItems, setCorrectionItems] = useState<StudentAttendanceItem[]>([]);
  const [correctionReason, setCorrectionReason] = useState('');

  const [correctionReviewRecord, setCorrectionReviewRecord] = useState<AttendanceRecord | null>(null);
  const [correctionReviewNote, setCorrectionReviewNote] = useState('');

  // Tab 2 (Sessions) filters
  const [sessionFilterStatus, setSessionFilterStatus] = useState<string>('ALL');
  const [sessionOnlyPendingCorrection, setSessionOnlyPendingCorrection] = useState(false);
  const [sessionSearch, setSessionSearch] = useState('');

  // Tab 3 & 4 (Recaps & Reports) filters
  const [recapScope, setRecapScope] = useState<'monthly' | 'semester'>('monthly');
  const [recapMonth, setRecapMonth] = useState(new Date().toISOString().slice(0, 7));
  const [recapSubjectId, setRecapSubjectId] = useState<string>('ALL');
  const [selectedStudentReportId, setSelectedStudentReportId] = useState<string>('');

  // Sync default year & semester once data arrives
  useEffect(() => {
    if (!selectedYearId && defaultYearId) setSelectedYearId(defaultYearId);
  }, [selectedYearId, defaultYearId]);

  useEffect(() => {
    const yearSemesters = semesters.filter((s) => !selectedYearId || s.academicYearId === selectedYearId);
    if (yearSemesters.length > 0 && !yearSemesters.some((s) => s.id === selectedSemId)) {
      const active = yearSemesters.find((s) => s.isActive) || yearSemesters[0];
      if (active) setSelectedSemId(active.id);
    }
  }, [selectedYearId, semesters, selectedSemId]);

  // Lookup maps
  const yearMap = useMemo(() => new Map(academicYears.map((y) => [y.id, y])), [academicYears]);
  const semMap = useMemo(() => new Map(semesters.map((s) => [s.id, s])), [semesters]);
  const groupMap = useMemo(() => new Map(groups.map((g) => [g.id, g])), [groups]);
  const subjectMap = useMemo(() => new Map(subjects.map((s) => [s.id, s])), [subjects]);
  const scheduleMap = useMemo(() => new Map(schedules.map((s) => [s.id, s])), [schedules]);

  // Filtered groups & subjects by academic context
  const filteredGroups = useMemo(() => {
    return groups
      .filter((g) => {
        if (g.status !== 'ACTIVE') return false;
        if (selectedYearId && g.academicYearId !== selectedYearId) return false;
        if (selectedProgram !== 'ALL' && g.programCode !== selectedProgram) return false;
        return true;
      })
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [groups, selectedYearId, selectedProgram]);

  useEffect(() => {
    if (filteredGroups.length > 0 && !filteredGroups.some((g) => g.id === selectedGroupId)) {
      setSelectedGroupId(filteredGroups[0].id);
    } else if (filteredGroups.length === 0 && selectedGroupId) {
      setSelectedGroupId('');
    }
  }, [filteredGroups, selectedGroupId]);

  const currentGroup = useMemo(() => groupMap.get(selectedGroupId) || null, [groupMap, selectedGroupId]);

  const filteredSubjects = useMemo(() => {
    const activeSubs = subjects.filter((s) => s.status === 'ACTIVE');
    const progTarget = selectedProgram !== 'ALL' ? selectedProgram : currentGroup?.programCode;
    const phaseTarget = currentGroup?.phaseCode;

    const strictMatches = activeSubs.filter((s) => {
      if (progTarget && s.programCode !== progTarget) return false;
      if (phaseTarget && s.phaseCode !== phaseTarget) return false;
      return true;
    });
    if (strictMatches.length > 0) return strictMatches.sort((a, b) => a.name.localeCompare(b.name));

    const progMatches = progTarget ? activeSubs.filter((s) => s.programCode === progTarget) : activeSubs;
    return (progMatches.length > 0 ? progMatches : activeSubs).sort((a, b) => a.name.localeCompare(b.name));
  }, [subjects, selectedProgram, currentGroup]);

  useEffect(() => {
    if (filteredSubjects.length > 0 && !filteredSubjects.some((s) => s.id === selectedSubjectId)) {
      setSelectedSubjectId(filteredSubjects[0].id);
    } else if (filteredSubjects.length === 0 && selectedSubjectId) {
      setSelectedSubjectId('');
    }
  }, [filteredSubjects, selectedSubjectId]);

  // Day-of-week & holiday calendar check
  const selectedDayName = useMemo(() => getIndonesianDay(selectedDate), [selectedDate]);

  const holidayEventsOnDate = useMemo(() => {
    if (!selectedDate) return [];
    return calendarEvents.filter(
      (ev) =>
        ev.status === 'ACTIVE' &&
        (ev.category === 'LIBUR_NASIONAL' || ev.category === 'LIBUR_SEKOLAH') &&
        ev.startDate <= selectedDate &&
        ev.endDate >= selectedDate
    );
  }, [calendarEvents, selectedDate]);

  // Schedules for the selected year, semester, and day of week
  const daySchedules = useMemo(() => {
    if (!selectedDayName || selectedDayName === 'Minggu') return [];
    return schedules
      .filter((sch) => {
        if (sch.status !== 'ACTIVE') return false;
        if (selectedYearId && sch.academicYearId !== selectedYearId) return false;
        if (selectedSemId && sch.semesterId !== selectedSemId) return false;
        if (sch.dayOfWeek !== selectedDayName) return false;
        if (selectedProgram !== 'ALL' && sch.programCode !== selectedProgram) return false;
        return true;
      })
      .sort((a, b) => a.startTime.localeCompare(b.startTime));
  }, [schedules, selectedDayName, selectedYearId, selectedSemId, selectedProgram]);

  // Matched schedule / teaching assignment for currently selected group & subject
  const matchedSchedule = useMemo(() => {
    if (!selectedGroupId || !selectedSubjectId) return null;
    const onSelectedDay = daySchedules.find(
      (s) => s.groupId === selectedGroupId && s.subjectId === selectedSubjectId
    );
    if (onSelectedDay) return onSelectedDay;
    return (
      schedules.find(
        (s) =>
          s.status === 'ACTIVE' &&
          (!selectedYearId || s.academicYearId === selectedYearId) &&
          (!selectedSemId || s.semesterId === selectedSemId) &&
          s.groupId === selectedGroupId &&
          s.subjectId === selectedSubjectId
      ) || null
    );
  }, [daySchedules, schedules, selectedYearId, selectedSemId, selectedGroupId, selectedSubjectId]);

  const matchedAssignment = useMemo(() => {
    if (!selectedGroupId || !selectedSubjectId) return null;
    return (
      assignments.find(
        (a) =>
          a.status === 'ACTIVE' &&
          (!selectedYearId || a.academicYearId === selectedYearId) &&
          (!selectedSemId || a.semesterId === selectedSemId) &&
          a.groupId === selectedGroupId &&
          a.subjectId === selectedSubjectId
      ) || null
    );
  }, [assignments, selectedYearId, selectedSemId, selectedGroupId, selectedSubjectId]);

  // Deterministic ID & duplicate detection
  const deterministicId = useMemo(
    () =>
      sanitizeDocId(
        `${selectedYearId}_${selectedSemesterSafe(selectedSemId)}_${selectedDate}_${selectedGroupId}_${selectedSubjectId}`
      ),
    [selectedYearId, selectedSemId, selectedDate, selectedGroupId, selectedSubjectId]
  );

  function selectedSemesterSafe(sem: string) {
    return sem || 'SEM';
  }

  const legacyDeterministicId = useMemo(
    () => sanitizeDocId(`${selectedDate}_${selectedGroupId}_${selectedSubjectId}`),
    [selectedDate, selectedGroupId, selectedSubjectId]
  );

  const existingRecord = useMemo(() => {
    if (!selectedDate || !selectedGroupId || !selectedSubjectId) return undefined;
    return attendanceRecords.find(
      (rec) =>
        rec.id === deterministicId ||
        rec.id === legacyDeterministicId ||
        (rec.date === selectedDate &&
          rec.groupId === selectedGroupId &&
          rec.subjectId === selectedSubjectId &&
          (!selectedYearId || rec.academicYearId === selectedYearId) &&
          (!selectedSemId || rec.semesterId === selectedSemId))
    );
  }, [
    attendanceRecords,
    deterministicId,
    legacyDeterministicId,
    selectedDate,
    selectedGroupId,
    selectedSubjectId,
    selectedYearId,
    selectedSemId,
  ]);

  const enrolledStudents = useMemo(
    () =>
      students
        .filter((s) => s.status === 'ACTIVE' && s.groupId === selectedGroupId)
        .sort((a, b) => a.fullName.localeCompare(b.fullName)),
    [students, selectedGroupId]
  );

  // Sync student list + schedule learning mode + existing record into daily editor
  useEffect(() => {
    setSelectedStudentIds([]);
    if (existingRecord) {
      setLearningMode(existingRecord.learningMode);
      setRequireAttendance(existingRecord.requireAttendance);
      setSessionNote(existingRecord.sessionNote || '');
      setSelectedScheduleId(existingRecord.scheduleId || matchedSchedule?.id || '');
      const mapExisting = new Map(existingRecord.records.map((r) => [r.studentId, r]));
      const merged: StudentAttendanceItem[] = enrolledStudents.map((st) => {
        const prev = mapExisting.get(st.id);
        return (
          prev || {
            studentId: st.id,
            studentName: st.fullName,
            status: 'PRESENT',
            note: '',
          }
        );
      });
      setItems(merged);
    } else {
      const autoMode: LearningMode =
        matchedSchedule?.learningMode || matchedAssignment?.learningMode || 'TATAP_MUKA';
      setLearningMode(autoMode);
      setRequireAttendance(autoMode !== 'MANDIRI');
      setSelectedScheduleId(matchedSchedule?.id || '');
      setSessionNote('');
      setItems(
        enrolledStudents.map((st) => ({
          studentId: st.id,
          studentName: st.fullName,
          status: 'PRESENT',
          note: '',
        }))
      );
    }
  }, [existingRecord, enrolledStudents, matchedSchedule, matchedAssignment]);

  // Lock rules in UI
  const isApprovedLocked = existingRecord?.status === 'APPROVED';
  const isSubmittedWaitingReview = existingRecord?.status === 'SUBMITTED' && role !== 'SUPER_ADMIN';
  const canEditDailyForm = canRecord && !isApprovedLocked && !isSubmittedWaitingReview;

  const dailySummary = useMemo(() => summarizeCounts(items), [items]);

  const handleSelectScheduleCard = (sch: Schedule) => {
    setSelectedProgram(sch.programCode);
    setSelectedGroupId(sch.groupId);
    setSelectedSubjectId(sch.subjectId);
    setSelectedScheduleId(sch.id);
    setLearningMode(sch.learningMode);
    setRequireAttendance(sch.learningMode !== 'MANDIRI');
  };

  const handleMarkAllPresent = () => {
    if (!canEditDailyForm) return;
    setItems((prev) => prev.map((it) => ({ ...it, status: 'PRESENT' })));
    showToast('Seluruh peserta didik ditandai Hadir', 'info');
  };

  const toggleStudentSelection = (studentId: string) => {
    setSelectedStudentIds((prev) =>
      prev.includes(studentId) ? prev.filter((id) => id !== studentId) : [...prev, studentId]
    );
  };

  const toggleSelectAllStudents = () => {
    if (selectedStudentIds.length === items.length) {
      setSelectedStudentIds([]);
    } else {
      setSelectedStudentIds(items.map((i) => i.studentId));
    }
  };

  const handleApplyBulk = () => {
    if (!canEditDailyForm || selectedStudentIds.length === 0) return;
    const selectedSet = new Set(selectedStudentIds);
    const trimmedBulkNote = bulkNote.trim().slice(0, 200);
    setItems((prev) =>
      prev.map((row) =>
        selectedSet.has(row.studentId)
          ? {
              ...row,
              status: bulkStatus,
              note: trimmedBulkNote ? trimmedBulkNote : row.note,
            }
          : row
      )
    );
    showToast(
      `${selectedStudentIds.length} peserta didik diubah ke status ${ATTENDANCE_STATUS_LABELS[bulkStatus]}`,
      'success'
    );
    setSelectedStudentIds([]);
    setBulkNote('');
  };

  const handleSaveDaily = async (targetStatus: 'DRAFT' | 'SUBMITTED') => {
    if (!canRecord || !userProfile) return;
    if (isApprovedLocked) {
      showToast(
        'Presensi yang telah disetujui tidak dapat ditimpa langsung. Gunakan pengajuan koreksi.',
        'error'
      );
      return;
    }
    if (!selectedYearId || !selectedSemId || !selectedDate || !selectedGroupId || !selectedSubjectId) {
      showToast('Lengkapi Tahun Pelajaran, Semester, Tanggal, Rombel, dan Mata Pelajaran.', 'error');
      return;
    }
    if (items.length === 0) {
      showToast('Tidak ada peserta didik aktif di rombel ini.', 'error');
      return;
    }

    setSaving(true);
    try {
      const grp = groupMap.get(selectedGroupId);
      const sub = subjectMap.get(selectedSubjectId);
      const programCodeToSave: ProgramCode =
        grp?.programCode || (selectedProgram !== 'ALL' ? selectedProgram : 'PAKET_C');

      const sanitizedItems = items.slice(0, 200).map((it) => ({
        studentId: it.studentId,
        studentName: it.studentName.slice(0, 150),
        status: it.status,
        note: (it.note || '').trim().slice(0, 200),
      }));

      const counts = summarizeCounts(sanitizedItems);
      const statusLabel = targetStatus === 'DRAFT' ? 'Draf' : 'Diajukan';
      const newAudit: AttendanceAuditEntry = {
        editedAt: new Date().toISOString(),
        editedBy: userProfile.uid,
        editedByName: userProfile.fullName.slice(0, 150),
        actionType: existingRecord ? (targetStatus === 'SUBMITTED' ? 'SUBMIT' : 'UPDATE') : 'CREATE',
        summary: `[${statusLabel}] H:${counts.present} S:${counts.sick} I:${counts.permission} A:${counts.absent} L:${counts.other} · ${LEARNING_MODE_LABELS[learningMode]}`,
      };

      const payload: Record<string, unknown> = {
        date: selectedDate.slice(0, 20),
        academicYearId: selectedYearId,
        semesterId: selectedSemId,
        programCode: programCodeToSave,
        groupId: selectedGroupId,
        subjectId: selectedSubjectId,
        scheduleId: (selectedScheduleId || matchedSchedule?.id || '').slice(0, 128),
        teacherId: existingRecord?.teacherId || userProfile.uid,
        teacherName: (existingRecord?.teacherName || userProfile.fullName).slice(0, 150),
        learningMode,
        requireAttendance,
        sessionNote: sessionNote.trim().slice(0, 500),
        records: sanitizedItems,
        history: [...(existingRecord?.history || []), newAudit].slice(-100),
        status: targetStatus,
        correctionStatus: 'NONE',
      };

      if (existingRecord) {
        await updateDocument('attendance', existingRecord.id, payload, userProfile.uid);
        await logAudit({
          userId: userProfile.uid,
          userEmail: userProfile.email,
          userRole: userProfile.role,
          action: targetStatus === 'SUBMITTED' ? 'SUBMIT' : 'UPDATE',
          recordType: 'attendance',
          recordId: existingRecord.id,
          summary: `${targetStatus === 'SUBMITTED' ? 'Mengajukan' : 'Memperbarui'} presensi ${grp?.name || ''} - ${sub?.name || ''} (${selectedDate}): ${newAudit.summary}`,
        });
        showToast(
          targetStatus === 'SUBMITTED'
            ? 'Presensi berhasil diajukan untuk pengesahan Kepala SPNF SKB'
            : 'Draf presensi berhasil diperbarui',
          'success'
        );
      } else {
        await createDocument('attendance', payload, userProfile.uid, deterministicId);
        await logAudit({
          userId: userProfile.uid,
          userEmail: userProfile.email,
          userRole: userProfile.role,
          action: targetStatus === 'SUBMITTED' ? 'SUBMIT' : 'CREATE',
          recordType: 'attendance',
          recordId: deterministicId,
          summary: `Mencatat presensi ${grp?.name || ''} - ${sub?.name || ''} (${selectedDate}): ${newAudit.summary}`,
        });
        showToast(
          targetStatus === 'SUBMITTED'
            ? 'Presensi berhasil disimpan & diajukan untuk pengesahan'
            : 'Draf presensi berhasil disimpan',
          'success'
        );
      }

      if (targetStatus === 'SUBMITTED') {
        await createNotification({
          targetRole: 'HEAD_OF_INSTITUTION',
          title: 'Pengajuan Pengesahan Presensi',
          message: `${userProfile.fullName} mengajukan presensi ${grp?.name || ''} · ${sub?.name || ''} (${selectedDate}).`,
          type: 'INFO',
          linkModule: 'attendance',
          createdBy: userProfile.uid,
        });
      }
    } catch (err) {
      showToast('Gagal menyimpan presensi', 'error', err instanceof Error ? err.message : undefined);
    } finally {
      setSaving(false);
    }
  };

  // Review / Approval for SUBMITTED / FINAL / REVISION records
  const openReviewModal = (rec: AttendanceRecord, decision: 'APPROVED' | 'REVISION') => {
    setReviewRecord(rec);
    setReviewDecision(decision);
    setReviewNote('');
  };

  const handleSubmitReview = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canApprove || !userProfile || !reviewRecord) return;
    if (reviewDecision === 'REVISION' && reviewNote.trim().length < 3) {
      showToast('Tuliskan alasan pengembalian revisi untuk pendidik.', 'error');
      return;
    }

    setSaving(true);
    try {
      const grp = groupMap.get(reviewRecord.groupId);
      const sub = subjectMap.get(reviewRecord.subjectId);
      const auditEntry: AttendanceAuditEntry = {
        editedAt: new Date().toISOString(),
        editedBy: userProfile.uid,
        editedByName: userProfile.fullName.slice(0, 150),
        actionType: reviewDecision === 'APPROVED' ? 'APPROVE' : 'RETURN',
        reason: reviewNote.trim().slice(0, 300),
        summary:
          reviewDecision === 'APPROVED'
            ? `Presensi disetujui dan dikunci oleh ${userProfile.fullName}`
            : `Dikembalikan untuk revisi: ${reviewNote.trim().slice(0, 200)}`,
      };

      await updateDocument(
        'attendance',
        reviewRecord.id,
        {
          status: reviewDecision,
          approvedBy: userProfile.uid,
          approvedByName: userProfile.fullName.slice(0, 150),
          reviewNote: reviewNote.trim().slice(0, 1000),
          history: [...(reviewRecord.history || []), auditEntry].slice(-100),
        },
        userProfile.uid
      );

      await logAudit({
        userId: userProfile.uid,
        userEmail: userProfile.email,
        userRole: userProfile.role,
        action: reviewDecision === 'APPROVED' ? 'APPROVE' : 'RETURN',
        recordType: 'attendance',
        recordId: reviewRecord.id,
        summary: `${reviewDecision === 'APPROVED' ? 'Menyetujui & mengunci' : 'Mengembalikan revisi'} presensi ${grp?.name || ''} · ${sub?.name || ''} (${reviewRecord.date})`,
      });

      await createNotification({
        targetUid: reviewRecord.teacherId,
        title: reviewDecision === 'APPROVED' ? 'Presensi Disetujui & Dikunci' : 'Presensi Perlu Revisi',
        message:
          reviewDecision === 'APPROVED'
            ? `Presensi ${grp?.name || ''} · ${sub?.name || ''} (${reviewRecord.date}) telah disetujui.`
            : `Presensi ${grp?.name || ''} (${reviewRecord.date}) dikembalikan: ${reviewNote.trim()}`,
        type: reviewDecision === 'APPROVED' ? 'SUCCESS' : 'REVISION',
        linkModule: 'attendance',
        createdBy: userProfile.uid,
      });

      showToast(
        reviewDecision === 'APPROVED'
          ? 'Presensi disetujui dan resmi dikunci'
          : 'Presensi dikembalikan untuk revisi',
        'success'
      );
      setReviewRecord(null);
    } catch (err) {
      showToast('Gagal memproses tinjauan presensi', 'error', err instanceof Error ? err.message : undefined);
    } finally {
      setSaving(false);
    }
  };

  // Authorized Correction Workflow (Step 1: Request Correction on APPROVED record)
  const openCorrectionModal = (rec: AttendanceRecord) => {
    setCorrectionRecord(rec);
    const activeGroupStudents = students
      .filter((s) => s.status === 'ACTIVE' && s.groupId === rec.groupId)
      .sort((a, b) => a.fullName.localeCompare(b.fullName));
    const sourceMap = new Map(
      (rec.proposedRecords && rec.correctionStatus === 'PENDING' ? rec.proposedRecords : rec.records).map(
        (r) => [r.studentId, r]
      )
    );
    const baseItems: StudentAttendanceItem[] =
      activeGroupStudents.length > 0
        ? activeGroupStudents.map(
            (st) =>
              sourceMap.get(st.id) || {
                studentId: st.id,
                studentName: st.fullName,
                status: 'PRESENT',
                note: '',
              }
          )
        : rec.records.map((r) => ({ ...r }));

    setCorrectionItems(baseItems);
    setCorrectionReason(rec.correctionStatus === 'PENDING' ? rec.correctionReason || '' : '');
  };

  const correctionDiffCount = useMemo(() => {
    if (!correctionRecord) return 0;
    const origMap = new Map(correctionRecord.records.map((r) => [r.studentId, r]));
    let diff = 0;
    for (const prop of correctionItems) {
      const orig = origMap.get(prop.studentId);
      if (!orig || orig.status !== prop.status || (orig.note || '') !== (prop.note || '')) {
        diff += 1;
      }
    }
    return diff;
  }, [correctionRecord, correctionItems]);

  const handleSubmitCorrectionRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canRequestCorrection || !userProfile || !correctionRecord) return;
    if (correctionReason.trim().length < 5) {
      showToast('Alasan koreksi resmi minimal 5 karakter.', 'error');
      return;
    }
    if (correctionDiffCount === 0) {
      showToast('Belum ada perubahan status atau catatan peserta didik untuk dikoreksi.', 'error');
      return;
    }

    setSaving(true);
    try {
      const grp = groupMap.get(correctionRecord.groupId);
      const sub = subjectMap.get(correctionRecord.subjectId);
      const sanitizedProposed = correctionItems.slice(0, 200).map((it) => ({
        studentId: it.studentId,
        studentName: it.studentName.slice(0, 150),
        status: it.status,
        note: (it.note || '').trim().slice(0, 200),
      }));

      const auditEntry: AttendanceAuditEntry = {
        editedAt: new Date().toISOString(),
        editedBy: userProfile.uid,
        editedByName: userProfile.fullName.slice(0, 150),
        actionType: 'CORRECTION_REQUEST',
        reason: correctionReason.trim().slice(0, 300),
        summary: `Mengajukan koreksi resmi (${correctionDiffCount} siswa): ${correctionReason.trim().slice(0, 200)}`,
      };

      await updateDocument(
        'attendance',
        correctionRecord.id,
        {
          correctionStatus: 'PENDING',
          correctionReason: correctionReason.trim().slice(0, 1000),
          correctionRequestedBy: userProfile.uid,
          correctionRequestedByName: userProfile.fullName.slice(0, 150),
          correctionRequestedAt: new Date().toISOString(),
          proposedRecords: sanitizedProposed,
          history: [...(correctionRecord.history || []), auditEntry].slice(-100),
        },
        userProfile.uid
      );

      await logAudit({
        userId: userProfile.uid,
        userEmail: userProfile.email,
        userRole: userProfile.role,
        action: 'UPDATE',
        recordType: 'attendance_correction',
        recordId: correctionRecord.id,
        summary: `Mengajukan koreksi presensi disetujui ${grp?.name || ''} · ${sub?.name || ''} (${correctionRecord.date}): ${correctionDiffCount} siswa (${correctionReason.trim().slice(0, 150)})`,
      });

      await createNotification({
        targetRole: 'HEAD_OF_INSTITUTION',
        title: 'Pengajuan Koreksi Presensi Terkunci',
        message: `${userProfile.fullName} mengajukan koreksi presensi ${grp?.name || ''} (${correctionRecord.date}) untuk ${correctionDiffCount} siswa.`,
        type: 'WARNING',
        linkModule: 'attendance',
        createdBy: userProfile.uid,
      });

      showToast('Pengajuan koreksi dikirim dan menunggu persetujuan Kepala SPNF SKB', 'success');
      setCorrectionRecord(null);
    } catch (err) {
      showToast('Gagal mengajukan koreksi presensi', 'error', err instanceof Error ? err.message : undefined);
    } finally {
      setSaving(false);
    }
  };

  // Authorized Correction Workflow (Step 2: Approve or Reject Correction by Head / Super Admin)
  const openCorrectionReviewModal = (rec: AttendanceRecord) => {
    setCorrectionReviewRecord(rec);
    setCorrectionReviewNote('');
  };

  const handleDecisionCorrection = async (decision: 'APPROVED' | 'REJECTED') => {
    if (!canApprove || !userProfile || !correctionReviewRecord) return;
    if (decision === 'REJECTED' && correctionReviewNote.trim().length < 3) {
      showToast('Masukkan catatan alasan penolakan koreksi.', 'error');
      return;
    }

    setSaving(true);
    try {
      const grp = groupMap.get(correctionReviewRecord.groupId);
      const sub = subjectMap.get(correctionReviewRecord.subjectId);
      const origMap = new Map(correctionReviewRecord.records.map((r) => [r.studentId, r]));
      const changedLabels = (correctionReviewRecord.proposedRecords || [])
        .filter((prop) => {
          const orig = origMap.get(prop.studentId);
          return !orig || orig.status !== prop.status || (orig.note || '') !== (prop.note || '');
        })
        .map((prop) => {
          const orig = origMap.get(prop.studentId);
          return `${prop.studentName}: ${orig ? ATTENDANCE_STATUS_LABELS[orig.status] : '-'}→${ATTENDANCE_STATUS_LABELS[prop.status]}`;
        })
        .slice(0, 8)
        .join('; ');

      const auditEntry: AttendanceAuditEntry = {
        editedAt: new Date().toISOString(),
        editedBy: userProfile.uid,
        editedByName: userProfile.fullName.slice(0, 150),
        actionType: decision === 'APPROVED' ? 'CORRECTION_APPROVE' : 'CORRECTION_REJECT',
        reason: (correctionReviewNote.trim() || correctionReviewRecord.correctionReason || '').slice(0, 300),
        summary:
          decision === 'APPROVED'
            ? `Koreksi resmi disetujui & diterapkan (${changedLabels || 'perubahan catatan'})`
            : `Pengajuan koreksi ditolak: ${correctionReviewNote.trim().slice(0, 200)}`,
      };

      const updatePayload: Record<string, unknown> = {
        correctionStatus: decision,
        correctionReviewedBy: userProfile.uid,
        correctionReviewedByName: userProfile.fullName.slice(0, 150),
        correctionReviewNote: correctionReviewNote.trim().slice(0, 1000),
        proposedRecords: [],
        history: [...(correctionReviewRecord.history || []), auditEntry].slice(-100),
      };

      if (decision === 'APPROVED' && (correctionReviewRecord.proposedRecords || []).length > 0) {
        updatePayload.records = correctionReviewRecord.proposedRecords;
      }

      await updateDocument('attendance', correctionReviewRecord.id, updatePayload, userProfile.uid);

      await logAudit({
        userId: userProfile.uid,
        userEmail: userProfile.email,
        userRole: userProfile.role,
        action: decision === 'APPROVED' ? 'APPROVE' : 'RETURN',
        recordType: 'attendance_correction',
        recordId: correctionReviewRecord.id,
        summary: `${decision === 'APPROVED' ? 'Menyetujui & menerapkan' : 'Menolak'} koreksi presensi ${grp?.name || ''} · ${sub?.name || ''} (${correctionReviewRecord.date}): ${changedLabels || auditEntry.summary}`,
      });

      if (correctionReviewRecord.correctionRequestedBy) {
        await createNotification({
          targetUid: correctionReviewRecord.correctionRequestedBy,
          title: decision === 'APPROVED' ? 'Koreksi Presensi Disetujui' : 'Koreksi Presensi Ditolak',
          message:
            decision === 'APPROVED'
              ? `Koreksi presensi ${grp?.name || ''} (${correctionReviewRecord.date}) telah disetujui dan diterapkan.`
              : `Pengajuan koreksi presensi ${grp?.name || ''} (${correctionReviewRecord.date}) ditolak: ${correctionReviewNote.trim()}`,
          type: decision === 'APPROVED' ? 'SUCCESS' : 'REVISION',
          linkModule: 'attendance',
          createdBy: userProfile.uid,
        });
      }

      showToast(
        decision === 'APPROVED'
          ? 'Koreksi resmi disetujui & data presensi diperbarui'
          : 'Pengajuan koreksi ditolak (data asli tetap dipertahankan)',
        'success'
      );
      setCorrectionReviewRecord(null);
    } catch (err) {
      showToast('Gagal memproses persetujuan koreksi', 'error', err instanceof Error ? err.message : undefined);
    } finally {
      setSaving(false);
    }
  };

  // Tab 2: Filtered session list
  const pendingCorrectionCount = useMemo(
    () => attendanceRecords.filter((r) => r.correctionStatus === 'PENDING').length,
    [attendanceRecords]
  );

  const filteredSessions = useMemo(() => {
    const q = sessionSearch.trim().toLowerCase();
    return attendanceRecords
      .filter((rec) => {
        if (selectedYearId && rec.academicYearId !== selectedYearId) return false;
        if (selectedSemId && rec.semesterId !== selectedSemId) return false;
        const grp = groupMap.get(rec.groupId);
        const prog = rec.programCode || grp?.programCode;
        if (selectedProgram !== 'ALL' && prog !== selectedProgram) return false;
        if (sessionFilterStatus !== 'ALL' && rec.status !== sessionFilterStatus) return false;
        if (sessionOnlyPendingCorrection && rec.correctionStatus !== 'PENDING') return false;
        if (q) {
          const sub = subjectMap.get(rec.subjectId);
          const hay = `${rec.date} ${grp?.name || ''} ${sub?.name || ''} ${rec.teacherName || ''}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => b.date.localeCompare(a.date));
  }, [
    attendanceRecords,
    selectedYearId,
    selectedSemId,
    selectedProgram,
    sessionFilterStatus,
    sessionOnlyPendingCorrection,
    sessionSearch,
    groupMap,
    subjectMap,
  ]);

  const jumpToSessionInDaily = (rec: AttendanceRecord) => {
    setSelectedYearId(rec.academicYearId);
    setSelectedSemId(rec.semesterId);
    setSelectedDate(rec.date);
    const grp = groupMap.get(rec.groupId);
    setSelectedProgram(rec.programCode || grp?.programCode || 'ALL');
    setSelectedGroupId(rec.groupId);
    setSelectedSubjectId(rec.subjectId);
    setTab('daily');
  };

  // Tab 3: Group Attendance Recap (Monthly & Semester)
  const recapSessions = useMemo(() => {
    return attendanceRecords
      .filter((rec) => {
        if (selectedYearId && rec.academicYearId !== selectedYearId) return false;
        if (selectedSemId && rec.semesterId !== selectedSemId) return false;
        if (selectedGroupId && rec.groupId !== selectedGroupId) return false;
        if (recapSubjectId !== 'ALL' && rec.subjectId !== recapSubjectId) return false;
        if (recapScope === 'monthly' && !rec.date.startsWith(recapMonth)) return false;
        return true;
      })
      .sort((a, b) => a.date.localeCompare(b.date));
  }, [attendanceRecords, selectedYearId, selectedSemId, selectedGroupId, recapSubjectId, recapScope, recapMonth]);

  const countableRecapSessions = useMemo(
    () => recapSessions.filter(isOfficialCountableSession),
    [recapSessions]
  );

  const groupStudentRecap = useMemo(() => {
    return enrolledStudents.map((st) => {
      let present = 0;
      let sick = 0;
      let permission = 0;
      let absent = 0;
      let other = 0;
      let validTotal = 0;

      for (const rec of countableRecapSessions) {
        const found = rec.records.find((r) => r.studentId === st.id);
        if (!found) continue;
        validTotal += 1;
        if (found.status === 'PRESENT') present += 1;
        else if (found.status === 'SICK') sick += 1;
        else if (found.status === 'PERMISSION') permission += 1;
        else if (found.status === 'ABSENT') absent += 1;
        else other += 1;
      }

      const pct = calcPercentage(present, validTotal);
      return {
        student: st,
        present,
        sick,
        permission,
        absent,
        other,
        validTotal,
        pct,
      };
    });
  }, [enrolledStudents, countableRecapSessions]);

  const groupRecapKpis = useMemo(() => {
    let totalPresent = 0;
    let totalValid = 0;
    let totalAbsence = 0;
    let aboveThreshold = 0;
    let belowThreshold = 0;
    for (const row of groupStudentRecap) {
      totalPresent += row.present;
      totalValid += row.validTotal;
      totalAbsence += row.sick + row.permission + row.absent + row.other;
      if (row.validTotal > 0) {
        if (row.pct >= 75) aboveThreshold += 1;
        else belowThreshold += 1;
      }
    }
    return {
      avgPct: calcPercentage(totalPresent, totalValid),
      totalAbsence,
      aboveThreshold,
      belowThreshold,
      draftOrNonMandatory: recapSessions.length - countableRecapSessions.length,
    };
  }, [groupStudentRecap, recapSessions.length, countableRecapSessions.length]);

  // Tab 4: Individual Student Attendance Report
  useEffect(() => {
    if (enrolledStudents.length > 0 && !enrolledStudents.some((s) => s.id === selectedStudentReportId)) {
      setSelectedStudentReportId(enrolledStudents[0].id);
    } else if (enrolledStudents.length === 0 && selectedStudentReportId) {
      setSelectedStudentReportId('');
    }
  }, [enrolledStudents, selectedStudentReportId]);

  const selectedReportStudent = useMemo(
    () => students.find((s) => s.id === selectedStudentReportId) || null,
    [students, selectedStudentReportId]
  );

  const studentReportData = useMemo(() => {
    if (!selectedReportStudent) {
      return {
        sessions: [] as Array<{ session: AttendanceRecord; item: StudentAttendanceItem }>,
        bySubject: [] as Array<{
          subjectId: string;
          subjectName: string;
          present: number;
          sick: number;
          permission: number;
          absent: number;
          other: number;
          validTotal: number;
          pct: number;
        }>,
        totals: { present: 0, sick: 0, permission: 0, absent: 0, other: 0, validTotal: 0, pct: 0 },
      };
    }

    const matchingSessions = attendanceRecords
      .filter((rec) => {
        if (selectedYearId && rec.academicYearId !== selectedYearId) return false;
        if (selectedSemId && rec.semesterId !== selectedSemId) return false;
        if (recapScope === 'monthly' && !rec.date.startsWith(recapMonth)) return false;
        return rec.records.some((r) => r.studentId === selectedReportStudent.id);
      })
      .sort((a, b) => b.date.localeCompare(a.date));

    const sessionRows: Array<{ session: AttendanceRecord; item: StudentAttendanceItem }> = [];
    const subjectBuckets = new Map<
      string,
      { present: number; sick: number; permission: number; absent: number; other: number; validTotal: number }
    >();

    let present = 0;
    let sick = 0;
    let permission = 0;
    let absent = 0;
    let other = 0;
    let validTotal = 0;

    for (const rec of matchingSessions) {
      const item = rec.records.find((r) => r.studentId === selectedReportStudent.id);
      if (!item) continue;
      sessionRows.push({ session: rec, item });

      if (!isOfficialCountableSession(rec)) continue;

      validTotal += 1;
      const bucket = subjectBuckets.get(rec.subjectId) || {
        present: 0,
        sick: 0,
        permission: 0,
        absent: 0,
        other: 0,
        validTotal: 0,
      };
      bucket.validTotal += 1;

      if (item.status === 'PRESENT') {
        present += 1;
        bucket.present += 1;
      } else if (item.status === 'SICK') {
        sick += 1;
        bucket.sick += 1;
      } else if (item.status === 'PERMISSION') {
        permission += 1;
        bucket.permission += 1;
      } else if (item.status === 'ABSENT') {
        absent += 1;
        bucket.absent += 1;
      } else {
        other += 1;
        bucket.other += 1;
      }
      subjectBuckets.set(rec.subjectId, bucket);
    }

    const bySubject = Array.from(subjectBuckets.entries())
      .map(([subjectId, b]) => ({
        subjectId,
        subjectName: subjectMap.get(subjectId)?.name || subjectId,
        ...b,
        pct: calcPercentage(b.present, b.validTotal),
      }))
      .sort((a, b) => a.subjectName.localeCompare(b.subjectName));

    return {
      sessions: sessionRows,
      bySubject,
      totals: {
        present,
        sick,
        permission,
        absent,
        other,
        validTotal,
        pct: calcPercentage(present, validTotal),
      },
    };
  }, [
    selectedReportStudent,
    attendanceRecords,
    selectedYearId,
    selectedSemId,
    recapScope,
    recapMonth,
    subjectMap,
  ]);

  // Display names for labels & exports
  const yearName = yearMap.get(selectedYearId)?.name || '-';
  const semName = semMap.get(selectedSemId)?.name || '-';
  const groupName = currentGroup?.name || '-';
  const subjectName = subjectMap.get(selectedSubjectId)?.name || '-';
  const periodLabel = recapScope === 'monthly' ? `Bulan ${formatMonthId(recapMonth)}` : `Semester ${semName} (${yearName})`;

  // Export handlers (with Audit Log)
  const recordExportAudit = async (type: string, id: string, summary: string) => {
    if (!userProfile) return;
    await logAudit({
      userId: userProfile.uid,
      userEmail: userProfile.email,
      userRole: userProfile.role,
      action: 'EXPORT',
      recordType: type,
      recordId: id,
      summary,
    });
  };

  const handlePrint = async (mode: 'daily' | 'group-recap' | 'student-report') => {
    setPrintMode(mode);
    await recordExportAudit(
      'attendance_print',
      mode === 'daily' ? deterministicId : selectedGroupId || 'recap',
      `Mencetak laporan presensi (${mode})`
    );
    setTimeout(() => {
      window.print();
    }, 60);
  };

  const handleExportDailyExcel = async () => {
    exportExcelWorkbook(`Presensi_Harian_${selectedDate}_${groupName.replace(/\s+/g, '_')}`, [
      {
        name: 'Presensi Harian',
        rows: items.map((it, idx) => ({
          No: idx + 1,
          Tanggal: selectedDate,
          Rombel: groupName,
          'Mata Pelajaran': subjectName,
          Moda: LEARNING_MODE_LABELS[learningMode],
          'Nama Peserta Didik': it.studentName,
          Status: ATTENDANCE_STATUS_LABELS[it.status],
          Catatan: it.note || '',
        })),
      },
    ]);
    await recordExportAudit(
      'attendance',
      existingRecord?.id || deterministicId,
      `Ekspor Excel presensi harian ${groupName} · ${subjectName} (${selectedDate})`
    );
    showToast('File Excel presensi harian berhasil diunduh', 'success');
  };

  const handleExportDailyPdf = async () => {
    await exportOfficialPdf(institution, {
      filename: `Presensi_Harian_${selectedDate}_${groupName.replace(/\s+/g, '_')}`,
      title: 'Daftar Hadir Peserta Didik',
      subtitle: `${groupName} · ${subjectName}`,
      metadataPairs: [
        ['Tahun Pelajaran / Semester', `${yearName} / ${semName}`],
        ['Tanggal', formatDateId(selectedDate)],
        ['Moda Pembelajaran', `${LEARNING_MODE_LABELS[learningMode]} (${requireAttendance ? 'Wajib Hitung %' : 'Tidak Dihitung %'})`],
        ['Jadwal Terkait', matchedSchedule ? `${matchedSchedule.startTime}–${matchedSchedule.endTime} (${matchedSchedule.location || '-'})` : '-'],
        ['Status Dokumen', existingRecord ? ATTENDANCE_SESSION_STATUS_LABELS[existingRecord.status] : 'Belum Disimpan'],
        ['Ringkasan', `Hadir: ${dailySummary.present} · Sakit: ${dailySummary.sick} · Izin: ${dailySummary.permission} · Alpa: ${dailySummary.absent} · Lainnya: ${dailySummary.other}`],
      ],
      table: {
        headers: ['No', 'Nama Peserta Didik', 'Status Kehadiran', 'Catatan'],
        rows: items.map((it, i) => [i + 1, it.studentName, ATTENDANCE_STATUS_LABELS[it.status], it.note || '-']),
      },
      signatureLeftLabel: 'Kepala SPNF SKB Minahasa Tenggara',
      signatureRightLabel: 'Pamong Belajar / Pendidik',
      signatureRightName: existingRecord?.teacherName || userProfile?.fullName,
    });
    await recordExportAudit(
      'attendance',
      existingRecord?.id || deterministicId,
      `Ekspor PDF presensi harian ${groupName} · ${subjectName} (${selectedDate})`
    );
  };

  const handleExportGroupRecapExcel = async () => {
    const recapSubjectLabel =
      recapSubjectId === 'ALL' ? 'Semua Mata Pelajaran' : subjectMap.get(recapSubjectId)?.name || '-';
    exportExcelWorkbook(`Rekap_Presensi_${groupName.replace(/\s+/g, '_')}_${recapScope}`, [
      {
        name: 'Rekap Peserta Didik',
        rows: groupStudentRecap.map((r, i) => ({
          No: i + 1,
          NIS: r.student.nis,
          'Nama Peserta Didik': r.student.fullName,
          Rombel: groupName,
          Periode: periodLabel,
          'Mata Pelajaran': recapSubjectLabel,
          Hadir: r.present,
          Sakit: r.sick,
          Izin: r.permission,
          Alpa: r.absent,
          Lainnya: r.other,
          'Pertemuan Wajib Valid': r.validTotal,
          'Persentase Hadir (%)': r.pct,
        })),
      },
      {
        name: 'Daftar Sesi Pertemuan',
        rows: recapSessions.map((s, i) => {
          const c = summarizeCounts(s.records);
          return {
            No: i + 1,
            Tanggal: s.date,
            'Mata Pelajaran': subjectMap.get(s.subjectId)?.name || s.subjectId,
            Moda: LEARNING_MODE_LABELS[s.learningMode],
            'Wajib Hitung %': s.requireAttendance ? 'Ya' : 'Tidak',
            Hadir: c.present,
            Sakit: c.sick,
            Izin: c.permission,
            Alpa: c.absent,
            Lainnya: c.other,
            Status: ATTENDANCE_SESSION_STATUS_LABELS[s.status],
          };
        }),
      },
    ]);
    await recordExportAudit(
      'attendance_report',
      selectedGroupId || 'all',
      `Ekspor Excel laporan presensi rombel ${groupName} (${periodLabel})`
    );
    showToast('Laporan Excel rombel berhasil diunduh', 'success');
  };

  const handleExportGroupRecapPdf = async () => {
    const recapSubjectLabel =
      recapSubjectId === 'ALL' ? 'Semua Mata Pelajaran' : subjectMap.get(recapSubjectId)?.name || '-';
    await exportOfficialPdf(institution, {
      filename: `Laporan_Presensi_Rombel_${groupName.replace(/\s+/g, '_')}`,
      title: 'Laporan Rekapitulasi Kehadiran Rombongan Belajar',
      subtitle: `${groupName} · ${periodLabel}`,
      metadataPairs: [
        ['Tahun Pelajaran / Semester', `${yearName} / ${semName}`],
        ['Program / Fase', currentGroup ? `${PROGRAM_LABELS[currentGroup.programCode]} · Fase ${currentGroup.phaseCode}` : '-'],
        ['Mata Pelajaran', recapSubjectLabel],
        ['Sesi Wajib Hadir Valid', `${countableRecapSessions.length} sesi (Rata-rata kehadiran: ${groupRecapKpis.avgPct}%)`],
      ],
      table: {
        headers: ['No', 'NIS', 'Nama Lengkap', 'Hadir', 'Sakit', 'Izin', 'Alpa', 'Lain', 'Valid', 'Hadir (%)'],
        rows: groupStudentRecap.map((r, i) => [
          i + 1,
          r.student.nis,
          r.student.fullName,
          r.present,
          r.sick,
          r.permission,
          r.absent,
          r.other,
          r.validTotal,
          `${r.pct}%`,
        ]),
      },
      signatureLeftLabel: 'Kepala SPNF SKB Minahasa Tenggara',
      signatureRightLabel: 'Pamong Belajar / Wali Rombel',
      signatureRightName: currentGroup?.tutorName || userProfile?.fullName,
    });
    await recordExportAudit(
      'attendance_report',
      selectedGroupId || 'all',
      `Ekspor PDF laporan presensi rombel ${groupName} (${periodLabel})`
    );
  };

  const handleExportStudentExcel = async () => {
    if (!selectedReportStudent) return;
    exportExcelWorkbook(`Presensi_Siswa_${selectedReportStudent.fullName.replace(/\s+/g, '_')}`, [
      {
        name: 'Rekap Per Mapel',
        rows: studentReportData.bySubject.map((sub, i) => ({
          No: i + 1,
          'Nama Peserta Didik': selectedReportStudent.fullName,
          NIS: selectedReportStudent.nis,
          'Mata Pelajaran': sub.subjectName,
          Hadir: sub.present,
          Sakit: sub.sick,
          Izin: sub.permission,
          Alpa: sub.absent,
          Lainnya: sub.other,
          'Pertemuan Valid': sub.validTotal,
          'Persentase (%)': sub.pct,
        })),
      },
      {
        name: 'Riwayat Harian',
        rows: studentReportData.sessions.map(({ session, item }, i) => ({
          No: i + 1,
          Tanggal: session.date,
          'Mata Pelajaran': subjectMap.get(session.subjectId)?.name || session.subjectId,
          Moda: LEARNING_MODE_LABELS[session.learningMode],
          'Hitung %': session.requireAttendance ? 'Ya' : 'Tidak',
          Status: ATTENDANCE_STATUS_LABELS[item.status],
          Catatan: item.note || '-',
          'Status Sesi': ATTENDANCE_SESSION_STATUS_LABELS[session.status],
        })),
      },
    ]);
    await recordExportAudit(
      'attendance_student_report',
      selectedReportStudent.id,
      `Ekspor Excel laporan presensi individu ${selectedReportStudent.fullName} (${periodLabel})`
    );
    showToast('Laporan Excel individu siswa berhasil diunduh', 'success');
  };

  const handleExportStudentPdf = async () => {
    if (!selectedReportStudent) return;
    await exportOfficialPdf(institution, {
      filename: `Laporan_Presensi_Individu_${selectedReportStudent.fullName.replace(/\s+/g, '_')}`,
      title: 'Laporan Kehadiran Individu Peserta Didik',
      subtitle: `${selectedReportStudent.fullName} (NIS: ${selectedReportStudent.nis})`,
      metadataPairs: [
        ['Tahun Pelajaran / Semester', `${yearName} / ${semName}`],
        ['Periode Laporan', periodLabel],
        ['Program / Fase / Rombel', `${PROGRAM_LABELS[selectedReportStudent.programCode]} · Fase ${selectedReportStudent.phaseCode} · ${groupMap.get(selectedReportStudent.groupId)?.name || '-'}`],
        [
          'Ringkasan Kehadiran',
          `Hadir ${studentReportData.totals.present} / ${studentReportData.totals.validTotal} pertemuan wajib (${studentReportData.totals.pct}%) · Sakit: ${studentReportData.totals.sick}, Izin: ${studentReportData.totals.permission}, Alpa: ${studentReportData.totals.absent}`,
        ],
      ],
      table: {
        headers: ['Tanggal', 'Mata Pelajaran', 'Moda', 'Status', 'Catatan'],
        rows: studentReportData.sessions.map(({ session, item }) => [
          session.date,
          subjectMap.get(session.subjectId)?.name || session.subjectId,
          LEARNING_MODE_LABELS[session.learningMode],
          ATTENDANCE_STATUS_LABELS[item.status],
          item.note || '-',
        ]),
      },
      signatureLeftLabel: 'Kepala SPNF SKB Minahasa Tenggara',
      signatureRightLabel: 'Pamong Belajar / Wali Rombel',
      signatureRightName: groupMap.get(selectedReportStudent.groupId)?.tutorName || userProfile?.fullName,
    });
    await recordExportAudit(
      'attendance_student_report',
      selectedReportStudent.id,
      `Ekspor PDF laporan presensi individu ${selectedReportStudent.fullName} (${periodLabel})`
    );
  };

  return (
    <div>
      <div className="no-print">
        <PageHeader
          title="Presensi Peserta Didik"
          description="Pencatatan kehadiran terintegrasi jadwal & moda belajar, pencegahan duplikasi, penguncian persetujuan, dan alur koreksi resmi."
          actions={
            <div className="flex flex-wrap gap-2">
              {tab === 'daily' && items.length > 0 && (
                <>
                  <button
                    type="button"
                    onClick={() => void handlePrint('daily')}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
                  >
                    <Printer className="h-3.5 w-3.5" />
                    Cetak Lembar
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleExportDailyExcel()}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
                  >
                    <FileSpreadsheet className="h-3.5 w-3.5 text-emerald-700" />
                    Excel Harian
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleExportDailyPdf()}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
                  >
                    <Download className="h-3.5 w-3.5 text-red-600" />
                    PDF Harian
                  </button>
                </>
              )}
              {tab === 'group-recap' && (
                <>
                  <button
                    type="button"
                    onClick={() => void handlePrint('group-recap')}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
                  >
                    <Printer className="h-3.5 w-3.5" />
                    Cetak Laporan
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleExportGroupRecapExcel()}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
                  >
                    <FileSpreadsheet className="h-3.5 w-3.5 text-emerald-700" />
                    Ekspor Excel
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleExportGroupRecapPdf()}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
                  >
                    <Download className="h-3.5 w-3.5 text-red-600" />
                    Ekspor PDF
                  </button>
                </>
              )}
              {tab === 'student-report' && selectedReportStudent && (
                <>
                  <button
                    type="button"
                    onClick={() => void handlePrint('student-report')}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
                  >
                    <Printer className="h-3.5 w-3.5" />
                    Cetak Laporan
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleExportStudentExcel()}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
                  >
                    <FileSpreadsheet className="h-3.5 w-3.5 text-emerald-700" />
                    Ekspor Excel
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleExportStudentPdf()}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
                  >
                    <Download className="h-3.5 w-3.5 text-red-600" />
                    Ekspor PDF
                  </button>
                </>
              )}
            </div>
          }
        />

        {/* Navigation Tabs */}
        <div className="mb-5 flex flex-wrap gap-1 rounded-xl border border-slate-200 bg-slate-100 p-1 w-fit">
          <button
            type="button"
            onClick={() => setTab('daily')}
            className={`rounded-lg px-3.5 py-2 text-xs font-semibold transition-colors ${
              tab === 'daily' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Input Presensi Harian
          </button>
          <button
            type="button"
            onClick={() => setTab('sessions')}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold transition-colors ${
              tab === 'sessions' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Daftar Sesi & Persetujuan
            {pendingCorrectionCount > 0 && (
              <span className="rounded-full bg-amber-600 px-1.5 py-0.5 text-[10px] font-bold text-white">
                {pendingCorrectionCount}
              </span>
            )}
          </button>
          <button
            type="button"
            onClick={() => setTab('group-recap')}
            className={`rounded-lg px-3.5 py-2 text-xs font-semibold transition-colors ${
              tab === 'group-recap' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Rekap Bulanan & Semester (Rombel)
          </button>
          <button
            type="button"
            onClick={() => setTab('student-report')}
            className={`rounded-lg px-3.5 py-2 text-xs font-semibold transition-colors ${
              tab === 'student-report' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Laporan Individu Siswa
          </button>
        </div>

        {/* Unified Context Filters */}
        <div className="mb-5 rounded-xl border border-slate-200 bg-white p-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-6">
            <div>
              <label className="block text-[11px] font-medium text-slate-600">Tahun Pelajaran</label>
              <select
                value={selectedYearId}
                onChange={(e) => setSelectedYearId(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 px-2.5 py-2 text-xs"
              >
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
                value={selectedSemId}
                onChange={(e) => setSelectedSemId(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 px-2.5 py-2 text-xs"
              >
                {semesters
                  .filter((s) => !selectedYearId || s.academicYearId === selectedYearId)
                  .map((s) => (
                    <option key={s.id} value={s.id}>
                      Semester {s.name} {s.isActive ? '(Aktif)' : ''}
                    </option>
                  ))}
              </select>
            </div>

            {tab === 'daily' ? (
              <div>
                <label className="block text-[11px] font-medium text-slate-600">Tanggal</label>
                <input
                  type="date"
                  value={selectedDate}
                  onChange={(e) => setSelectedDate(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-2.5 py-2 text-xs"
                />
              </div>
            ) : tab === 'sessions' ? (
              <div>
                <label className="block text-[11px] font-medium text-slate-600">Status Sesi</label>
                <select
                  value={sessionFilterStatus}
                  onChange={(e) => setSessionFilterStatus(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-2.5 py-2 text-xs"
                >
                  <option value="ALL">Semua Status</option>
                  <option value="DRAFT">Draf</option>
                  <option value="SUBMITTED">Diajukan</option>
                  <option value="REVISION">Perlu Revisi</option>
                  <option value="APPROVED">Disetujui & Terkunci</option>
                  <option value="FINAL">Tercatat (Final)</option>
                </select>
              </div>
            ) : (
              <div>
                <label className="block text-[11px] font-medium text-slate-600">Periode Rekap</label>
                <div className="mt-1 flex gap-1.5">
                  <select
                    value={recapScope}
                    onChange={(e) => setRecapScope(e.target.value as 'monthly' | 'semester')}
                    className="rounded-lg border border-slate-300 px-2 py-2 text-xs"
                  >
                    <option value="monthly">Bulanan</option>
                    <option value="semester">Semester</option>
                  </select>
                  {recapScope === 'monthly' && (
                    <input
                      type="month"
                      value={recapMonth}
                      onChange={(e) => setRecapMonth(e.target.value)}
                      className="min-w-0 flex-1 rounded-lg border border-slate-300 px-2 py-2 text-xs"
                    />
                  )}
                </div>
              </div>
            )}

            <div>
              <label className="block text-[11px] font-medium text-slate-600">Program Pendidikan</label>
              <select
                value={selectedProgram}
                onChange={(e) => setSelectedProgram(e.target.value as 'ALL' | ProgramCode)}
                className="mt-1 w-full rounded-lg border border-slate-300 px-2.5 py-2 text-xs"
              >
                <option value="ALL">Semua Program</option>
                <option value="PAKET_A">Paket A</option>
                <option value="PAKET_B">Paket B</option>
                <option value="PAKET_C">Paket C</option>
              </select>
            </div>

            {tab !== 'sessions' ? (
              <div>
                <label className="block text-[11px] font-medium text-slate-600">Rombongan Belajar</label>
                <select
                  value={selectedGroupId}
                  onChange={(e) => setSelectedGroupId(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-2.5 py-2 text-xs"
                >
                  <option value="">-- Pilih Rombel --</option>
                  {filteredGroups.map((g) => (
                    <option key={g.id} value={g.id}>
                      {g.name} (Fase {g.phaseCode})
                    </option>
                  ))}
                </select>
              </div>
            ) : (
              <div>
                <label className="block text-[11px] font-medium text-slate-600">Cari Sesi</label>
                <div className="relative mt-1">
                  <Search className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-slate-400" />
                  <input
                    type="text"
                    value={sessionSearch}
                    onChange={(e) => setSessionSearch(e.target.value)}
                    placeholder="Tanggal, rombel, mapel..."
                    className="w-full rounded-lg border border-slate-300 pl-8 pr-2.5 py-2 text-xs"
                  />
                </div>
              </div>
            )}

            {tab === 'daily' && (
              <div>
                <label className="block text-[11px] font-medium text-slate-600">Mata Pelajaran</label>
                <select
                  value={selectedSubjectId}
                  onChange={(e) => setSelectedSubjectId(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-2.5 py-2 text-xs"
                >
                  <option value="">-- Pilih Mapel --</option>
                  {filteredSubjects.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
              </div>
            )}

            {tab === 'group-recap' && (
              <div>
                <label className="block text-[11px] font-medium text-slate-600">Filter Mata Pelajaran</label>
                <select
                  value={recapSubjectId}
                  onChange={(e) => setRecapSubjectId(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-2.5 py-2 text-xs"
                >
                  <option value="ALL">Semua Mata Pelajaran</option>
                  {filteredSubjects.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
              </div>
            )}

            {tab === 'student-report' && (
              <div>
                <label className="block text-[11px] font-medium text-slate-600">Peserta Didik</label>
                <select
                  value={selectedStudentReportId}
                  onChange={(e) => setSelectedStudentReportId(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-2.5 py-2 text-xs"
                >
                  <option value="">-- Pilih Siswa --</option>
                  {enrolledStudents.map((st) => (
                    <option key={st.id} value={st.id}>
                      {st.fullName} ({st.nis})
                    </option>
                  ))}
                </select>
              </div>
            )}

            {tab === 'sessions' && (
              <div className="flex items-end">
                <label className="inline-flex w-full cursor-pointer items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-medium text-slate-700">
                  <input
                    type="checkbox"
                    checked={sessionOnlyPendingCorrection}
                    onChange={(e) => setSessionOnlyPendingCorrection(e.target.checked)}
                  />
                  Hanya Antrean Koreksi ({pendingCorrectionCount})
                </label>
              </div>
            )}
          </div>
        </div>

        {/* ================= TAB 1: DAILY ATTENDANCE ================= */}
        {tab === 'daily' && (
          <div className="space-y-4">
            {/* Holiday Notice from Academic Calendar */}
            {holidayEventsOnDate.length > 0 && (
              <div className="flex items-start gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-900">
                <CalendarDays className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
                <div>
                  <p className="font-semibold">
                    Pemberitahuan Kalender Akademik ({formatDateId(selectedDate)})
                  </p>
                  <p className="mt-0.5 text-amber-800">
                    Tanggal ini tercatat sebagai hari libur:{' '}
                    {holidayEventsOnDate.map((e) => e.title).join(', ')}. Pastikan presensi hanya diisi jika ada
                    kegiatan pembelajaran khusus.
                  </p>
                </div>
              </div>
            )}

            {/* Schedule Quick-Picker Strip for Selected Date */}
            {daySchedules.length > 0 && (
              <div className="rounded-xl border border-slate-200 bg-white p-4">
                <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-xs font-semibold text-slate-900">
                    <Clock className="h-4 w-4 text-[#17365D]" />
                    <span>Jadwal Pembelajaran Hari {selectedDayName}</span>
                  </div>
                  <span className="text-[11px] text-slate-500">
                    Klik jadwal untuk otomatis mengisi Rombel, Mapel, dan Moda Belajar
                  </span>
                </div>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4">
                  {daySchedules.map((sch) => {
                    const isActive =
                      sch.groupId === selectedGroupId && sch.subjectId === selectedSubjectId;
                    const recExists = attendanceRecords.some(
                      (a) =>
                        a.date === selectedDate &&
                        a.groupId === sch.groupId &&
                        a.subjectId === sch.subjectId &&
                        a.academicYearId === sch.academicYearId &&
                        a.semesterId === sch.semesterId
                    );
                    return (
                      <button
                        key={sch.id}
                        type="button"
                        onClick={() => handleSelectScheduleCard(sch)}
                        className={`flex flex-col items-start rounded-lg border p-2.5 text-left transition-all ${
                          isActive
                            ? 'border-[#17365D] bg-[#17365D]/5 ring-1 ring-[#17365D]'
                            : 'border-slate-200 hover:border-slate-300 hover:bg-slate-50'
                        }`}
                      >
                        <div className="flex w-full items-center justify-between gap-2">
                          <span className="font-mono text-[11px] font-semibold text-[#17365D]">
                            {sch.startTime}–{sch.endTime}
                          </span>
                          <span
                            className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${
                              recExists
                                ? 'bg-emerald-100 text-emerald-800'
                                : 'bg-slate-100 text-slate-600'
                            }`}
                          >
                            {recExists ? 'Tercatat' : LEARNING_MODE_LABELS[sch.learningMode]}
                          </span>
                        </div>
                        <p className="mt-1 text-xs font-semibold text-slate-900 line-clamp-1">
                          {subjectMap.get(sch.subjectId)?.name || sch.subjectId}
                        </p>
                        <p className="mt-0.5 text-[11px] text-slate-500 line-clamp-1">
                          {groupMap.get(sch.groupId)?.name || sch.groupId} · {sch.teacherName}
                        </p>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Schedule Link, Learning Mode & Rule Bar */}
            {selectedGroupId && selectedSubjectId && (
              <div className="grid grid-cols-1 gap-3 rounded-xl border border-slate-200 bg-white p-4 md:grid-cols-3">
                <div className="text-xs">
                  <p className="text-[11px] font-medium text-slate-500">Keterkaitan Jadwal & Pengampu</p>
                  {matchedSchedule ? (
                    <div className="mt-1">
                      <p className="font-semibold text-slate-900">
                        {matchedSchedule.dayOfWeek}, {matchedSchedule.startTime}–{matchedSchedule.endTime}
                        {matchedSchedule.location ? ` · ${matchedSchedule.location}` : ''}
                      </p>
                      <p className="text-[11px] text-slate-500">
                        Pengampu: {matchedSchedule.teacherName}
                        {matchedSchedule.dayOfWeek !== selectedDayName
                          ? ` (Jadwal rutin hari ${matchedSchedule.dayOfWeek})`
                          : ' (Sesuai jadwal hari ini)'}
                      </p>
                    </div>
                  ) : matchedAssignment ? (
                    <div className="mt-1">
                      <p className="font-semibold text-slate-900">
                        Penugasan Mengajar ({LEARNING_MODE_LABELS[matchedAssignment.learningMode]})
                      </p>
                      <p className="text-[11px] text-slate-500">
                        Pengampu: {matchedAssignment.teacherName} · Belum ada slot jam di Jadwal
                      </p>
                    </div>
                  ) : (
                    <div className="mt-1">
                      <p className="font-medium text-amber-700">Sesi di luar jadwal reguler</p>
                      <p className="text-[11px] text-slate-500">
                        Moda pembelajaran dapat ditentukan manual di samping.
                      </p>
                    </div>
                  )}
                </div>

                <div>
                  <label className="block text-[11px] font-medium text-slate-500">
                    Moda Pembelajaran & Perhitungan %
                  </label>
                  <div className="mt-1 flex items-center gap-2">
                    <select
                      disabled={!canEditDailyForm}
                      value={learningMode}
                      onChange={(e) => {
                        const mode = e.target.value as LearningMode;
                        setLearningMode(mode);
                        setRequireAttendance(mode !== 'MANDIRI');
                      }}
                      className="flex-1 rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs disabled:bg-slate-100"
                    >
                      {Object.entries(LEARNING_MODE_LABELS).map(([k, lbl]) => (
                        <option key={k} value={k}>
                          {lbl}
                        </option>
                      ))}
                    </select>
                    <label className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-700 whitespace-nowrap">
                      <input
                        type="checkbox"
                        disabled={!canEditDailyForm}
                        checked={requireAttendance}
                        onChange={(e) => setRequireAttendance(e.target.checked)}
                      />
                      Wajib Hitung %
                    </label>
                  </div>
                </div>

                <div>
                  <label className="block text-[11px] font-medium text-slate-500">Catatan Pertemuan (Opsional)</label>
                  <input
                    type="text"
                    disabled={!canEditDailyForm}
                    maxLength={500}
                    value={sessionNote}
                    onChange={(e) => setSessionNote(e.target.value)}
                    placeholder="Contoh: Praktik keterampilan / pertemuan pengganti..."
                    className="mt-1 w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs disabled:bg-slate-100"
                  />
                </div>
              </div>
            )}

            {/* Status / Lock / Correction / Revision Banners */}
            {existingRecord && existingRecord.status === 'APPROVED' && (
              <div className="flex flex-col justify-between gap-3 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3.5 text-xs text-emerald-950 sm:flex-row sm:items-center">
                <div className="flex items-start gap-2.5">
                  <Lock className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700" />
                  <div>
                    <p className="font-semibold">
                      Presensi Disetujui & Terkunci ({existingRecord.approvedByName || 'Kepala SPNF SKB'})
                    </p>
                    <p className="mt-0.5 text-emerald-800">
                      Data presensi yang telah disahkan tidak dapat ditimpa langsung. Gunakan tombol{' '}
                      <strong>Ajukan Koreksi Resmi</strong> untuk mengusulkan perubahan yang tercatat di log audit.
                    </p>
                  </div>
                </div>
                {canRequestCorrection && (
                  <button
                    type="button"
                    onClick={() => openCorrectionModal(existingRecord)}
                    className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-emerald-700 bg-white px-3 py-1.5 text-xs font-semibold text-emerald-800 hover:bg-emerald-100"
                  >
                    <FileEdit className="h-3.5 w-3.5" />
                    Ajukan Koreksi Resmi
                  </button>
                )}
              </div>
            )}

            {existingRecord && existingRecord.correctionStatus === 'PENDING' && (
              <div className="flex flex-col justify-between gap-3 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3.5 text-xs text-amber-950 sm:flex-row sm:items-center">
                <div className="flex items-start gap-2.5">
                  <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
                  <div>
                    <p className="font-semibold">
                      Pengajuan Koreksi Menunggu Persetujuan ({existingRecord.correctionRequestedByName})
                    </p>
                    <p className="mt-0.5 text-amber-900">
                      Alasan: &ldquo;{existingRecord.correctionReason}&rdquo;
                    </p>
                  </div>
                </div>
                {canApprove && (
                  <button
                    type="button"
                    onClick={() => openCorrectionReviewModal(existingRecord)}
                    className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-amber-700 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-amber-800"
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    Tinjau Koreksi
                  </button>
                )}
              </div>
            )}

            {existingRecord && existingRecord.status === 'REVISION' && (
              <div className="flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-900">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
                <div>
                  <p className="font-semibold">Dikembalikan untuk Revisi</p>
                  <p className="mt-0.5">
                    Catatan Pimpinan: {existingRecord.reviewNote || 'Mohon periksa kembali data kehadiran.'}
                  </p>
                </div>
              </div>
            )}

            {existingRecord && existingRecord.status === 'SUBMITTED' && (
              <div className="flex flex-col justify-between gap-3 rounded-xl border border-blue-200 bg-blue-50 px-4 py-3 text-xs text-blue-950 sm:flex-row sm:items-center">
                <div className="flex items-start gap-2.5">
                  <Clock className="mt-0.5 h-4 w-4 shrink-0 text-blue-700" />
                  <div>
                    <p className="font-semibold">Diajukan untuk Pengesahan</p>
                    <p className="mt-0.5 text-blue-800">
                      Menunggu verifikasi Kepala SPNF SKB. Pengubahan langsung dikunci sementara selama tinjauan.
                    </p>
                  </div>
                </div>
                {canApprove && (
                  <div className="flex shrink-0 gap-2">
                    <button
                      type="button"
                      onClick={() => openReviewModal(existingRecord, 'REVISION')}
                      className="inline-flex items-center gap-1 rounded-lg border border-amber-300 bg-white px-3 py-1.5 text-xs font-semibold text-amber-800 hover:bg-amber-50"
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                      Revisi
                    </button>
                    <button
                      type="button"
                      onClick={() => openReviewModal(existingRecord, 'APPROVED')}
                      className="inline-flex items-center gap-1 rounded-lg bg-[#17365D] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#1e4677]"
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      Setujui & Kunci
                    </button>
                  </div>
                )}
              </div>
            )}

            {/* Main Daily Attendance Table Card */}
            {!selectedGroupId || !selectedSubjectId ? (
              <EmptyState
                title="Pilih Tahun, Semester, Rombel, dan Mata Pelajaran"
                description="Tentukan konteks pembelajaran di atas atau pilih salah satu jadwal hari ini untuk menampilkan daftar peserta didik."
                icon={<ClipboardCheck className="h-6 w-6" />}
              />
            ) : enrolledStudents.length === 0 ? (
              <EmptyState
                title="Belum ada peserta didik aktif di rombel ini"
                description="Pastikan peserta didik sudah ditempatkan pada rombongan belajar ini melalui menu Peserta Didik."
                icon={<Users className="h-6 w-6" />}
              />
            ) : (
              <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
                {/* Header & Summary Counts */}
                <div className="flex flex-col gap-3 border-b border-slate-200 px-5 py-4 lg:flex-row lg:items-center lg:justify-between">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-sm font-semibold text-slate-900">
                        {groupName} · {subjectName}
                      </h3>
                      <StatusText
                        status={existingRecord ? existingRecord.status : 'DRAFT'}
                        label={
                          existingRecord
                            ? ATTENDANCE_SESSION_STATUS_LABELS[existingRecord.status]
                            : 'Sesi Baru (Belum Disimpan)'
                        }
                      />
                    </div>
                    <div className="mt-1.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-600">
                      <span>Total: <strong>{dailySummary.total}</strong></span>
                      <span className="text-emerald-700">Hadir: <strong>{dailySummary.present}</strong></span>
                      <span className="text-amber-700">Sakit: <strong>{dailySummary.sick}</strong></span>
                      <span className="text-amber-700">Izin: <strong>{dailySummary.permission}</strong></span>
                      <span className="text-red-700">Alpa: <strong>{dailySummary.absent}</strong></span>
                      <span className="text-slate-600">Lainnya: <strong>{dailySummary.other}</strong></span>
                      <span className="font-mono font-semibold text-[#17365D]">
                        ({calcPercentage(dailySummary.present, dailySummary.total)}% Hadir)
                      </span>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {existingRecord && (existingRecord.history || []).length > 0 && (
                      <button
                        type="button"
                        onClick={() => setHistoryRecord(existingRecord)}
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                      >
                        <History className="h-3.5 w-3.5" />
                        Riwayat ({existingRecord.history.length})
                      </button>
                    )}

                    {canApprove && existingRecord && existingRecord.status === 'FINAL' && (
                      <button
                        type="button"
                        onClick={() => openReviewModal(existingRecord, 'APPROVED')}
                        className="inline-flex items-center gap-1 rounded-lg border border-emerald-600 bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-800 hover:bg-emerald-100"
                      >
                        <Lock className="h-3.5 w-3.5" />
                        Sahkan & Kunci
                      </button>
                    )}

                    {canEditDailyForm && (
                      <>
                        <button
                          type="button"
                          onClick={handleMarkAllPresent}
                          className="inline-flex items-center gap-1 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-800 hover:bg-emerald-100"
                        >
                          <CheckCheck className="h-3.5 w-3.5" />
                          Tandai Semua Hadir
                        </button>
                        <button
                          type="button"
                          disabled={saving}
                          onClick={() => void handleSaveDaily('DRAFT')}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-60"
                        >
                          <Save className="h-3.5 w-3.5" />
                          Simpan Draf
                        </button>
                        <button
                          type="button"
                          disabled={saving}
                          onClick={() => void handleSaveDaily('SUBMITTED')}
                          className="inline-flex items-center gap-1.5 rounded-lg bg-[#17365D] px-4 py-1.5 text-xs font-semibold text-white hover:bg-[#1e4677] disabled:opacity-60"
                        >
                          <Send className="h-3.5 w-3.5" />
                          {saving ? 'Menyimpan...' : 'Simpan & Ajukan'}
                        </button>
                      </>
                    )}
                  </div>
                </div>

                {/* Bulk Attendance Action Bar */}
                {canEditDailyForm && selectedStudentIds.length > 0 && (
                  <div className="flex flex-wrap items-center justify-between gap-3 border-b border-blue-200 bg-blue-50 px-5 py-2.5 text-xs">
                    <span className="font-semibold text-[#17365D]">
                      Presensi Massal: {selectedStudentIds.length} peserta didik dipilih
                    </span>
                    <div className="flex flex-wrap items-center gap-2">
                      <select
                        value={bulkStatus}
                        onChange={(e) => setBulkStatus(e.target.value as AttendanceStatus)}
                        className="rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium"
                      >
                        {(Object.keys(ATTENDANCE_STATUS_LABELS) as AttendanceStatus[]).map((st) => (
                          <option key={st} value={st}>
                            {ATTENDANCE_STATUS_LABELS[st]}
                          </option>
                        ))}
                      </select>
                      <input
                        type="text"
                        maxLength={200}
                        value={bulkNote}
                        onChange={(e) => setBulkNote(e.target.value)}
                        placeholder="Catatan massal (opsional)..."
                        className="w-48 rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs"
                      />
                      <button
                        type="button"
                        onClick={handleApplyBulk}
                        className="rounded-lg bg-[#2563EB] px-3 py-1 font-semibold text-white hover:bg-blue-700"
                      >
                        Terapkan ke Terpilih
                      </button>
                      <button
                        type="button"
                        onClick={() => setSelectedStudentIds([])}
                        className="rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-slate-700 hover:bg-slate-50"
                      >
                        Batal
                      </button>
                    </div>
                  </div>
                )}

                {/* Students Table */}
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-slate-200 bg-slate-50 text-slate-600">
                      <tr>
                        {canEditDailyForm && (
                          <th className="w-10 px-4 py-3">
                            <input
                              type="checkbox"
                              checked={items.length > 0 && selectedStudentIds.length === items.length}
                              onChange={toggleSelectAllStudents}
                              aria-label="Pilih semua peserta didik"
                            />
                          </th>
                        )}
                        <th className="w-12 px-4 py-3 font-semibold">No</th>
                        <th className="px-4 py-3 font-semibold">NIS</th>
                        <th className="px-4 py-3 font-semibold">Nama Peserta Didik</th>
                        <th className="px-4 py-3 font-semibold">Status Kehadiran</th>
                        <th className="px-5 py-3 font-semibold">Catatan Kehadiran</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {items.map((item, idx) => {
                        const studentObj = enrolledStudents.find((s) => s.id === item.studentId);
                        const isChecked = selectedStudentIds.includes(item.studentId);
                        return (
                          <tr key={item.studentId} className={isChecked ? 'bg-blue-50/50' : undefined}>
                            {canEditDailyForm && (
                              <td className="px-4 py-2.5">
                                <input
                                  type="checkbox"
                                  checked={isChecked}
                                  onChange={() => toggleStudentSelection(item.studentId)}
                                  aria-label={`Pilih ${item.studentName}`}
                                />
                              </td>
                            )}
                            <td className="px-4 py-2.5 font-mono text-slate-500 tabular-nums">{idx + 1}</td>
                            <td className="px-4 py-2.5 font-mono text-slate-500 tabular-nums">
                              {studentObj?.nis || '-'}
                            </td>
                            <td className="px-4 py-2.5 font-medium text-slate-900">{item.studentName}</td>
                            <td className="px-4 py-2.5">
                              <div className="flex flex-wrap gap-1.5">
                                {(Object.keys(ATTENDANCE_STATUS_LABELS) as AttendanceStatus[]).map((st) => {
                                  const selected = item.status === st;
                                  const activeStyle =
                                    st === 'PRESENT'
                                      ? 'border-emerald-600 bg-emerald-600 text-white'
                                      : st === 'SICK' || st === 'PERMISSION'
                                      ? 'border-amber-600 bg-amber-600 text-white'
                                      : st === 'ABSENT'
                                      ? 'border-red-600 bg-red-600 text-white'
                                      : 'border-[#17365D] bg-[#17365D] text-white';
                                  return (
                                    <button
                                      key={st}
                                      type="button"
                                      disabled={!canEditDailyForm}
                                      onClick={() =>
                                        setItems((prev) =>
                                          prev.map((row) =>
                                            row.studentId === item.studentId ? { ...row, status: st } : row
                                          )
                                        )
                                      }
                                      className={`rounded-md border px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                                        selected
                                          ? activeStyle
                                          : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                                      } disabled:cursor-not-allowed disabled:opacity-80`}
                                    >
                                      {ATTENDANCE_STATUS_LABELS[st]}
                                    </button>
                                  );
                                })}
                              </div>
                            </td>
                            <td className="px-5 py-2.5">
                              <input
                                type="text"
                                maxLength={200}
                                disabled={!canEditDailyForm}
                                value={item.note}
                                onChange={(e) =>
                                  setItems((prev) =>
                                    prev.map((row) =>
                                      row.studentId === item.studentId ? { ...row, note: e.target.value } : row
                                    )
                                  )
                                }
                                placeholder="Catatan sakit/izin/keterangan..."
                                className="w-full rounded-md border border-slate-200 px-2.5 py-1 text-xs disabled:bg-slate-50"
                              />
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

        {/* ================= TAB 2: SESSIONS & APPROVALS ================= */}
        {tab === 'sessions' && (
          <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-5 py-3.5">
              <div>
                <h3 className="text-sm font-semibold text-slate-900">
                  Daftar Sesi Presensi & Persetujuan ({filteredSessions.length})
                </h3>
                <p className="text-xs text-slate-500">
                  Pantau status pengesahan, kelola antrean koreksi, dan telusuri riwayat audit setiap sesi.
                </p>
              </div>
            </div>

            {filteredSessions.length === 0 ? (
              <div className="p-8 text-center text-xs text-slate-500">
                Belum ada catatan sesi presensi yang sesuai filter periode ini.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-slate-200 bg-slate-50 text-slate-600">
                    <tr>
                      <th className="px-5 py-3 font-semibold">Tanggal</th>
                      <th className="px-4 py-3 font-semibold">Rombel & Mapel</th>
                      <th className="px-4 py-3 font-semibold">Moda</th>
                      <th className="px-4 py-3 font-semibold">Ringkasan (H/S/I/A/L)</th>
                      <th className="px-4 py-3 font-semibold">Status & Koreksi</th>
                      <th className="px-5 py-3 text-right font-semibold">Aksi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredSessions.map((rec) => {
                      const grp = groupMap.get(rec.groupId);
                      const sub = subjectMap.get(rec.subjectId);
                      const counts = summarizeCounts(rec.records || []);
                      const pct = calcPercentage(counts.present, counts.total);
                      return (
                        <tr key={rec.id} className="hover:bg-slate-50/70">
                          <td className="px-5 py-3 font-mono text-slate-700 whitespace-nowrap">
                            {rec.date}
                          </td>
                          <td className="px-4 py-3">
                            <p className="font-semibold text-slate-900">{grp?.name || rec.groupId}</p>
                            <p className="text-[11px] text-slate-500">
                              {sub?.name || rec.subjectId} · {rec.teacherName || '-'}
                            </p>
                          </td>
                          <td className="px-4 py-3">
                            <p className="text-slate-700">{LEARNING_MODE_LABELS[rec.learningMode]}</p>
                            <p className="text-[10px] text-slate-400">
                              {rec.requireAttendance ? 'Wajib hitung %' : 'Tidak dihitung %'}
                            </p>
                          </td>
                          <td className="px-4 py-3 font-mono tabular-nums">
                            <span className="text-emerald-700 font-semibold">{counts.present}</span>/
                            <span className="text-amber-700">{counts.sick}</span>/
                            <span className="text-amber-700">{counts.permission}</span>/
                            <span className="text-red-600">{counts.absent}</span>/
                            <span>{counts.other}</span>
                            <span className="ml-1.5 text-slate-500">({pct}%)</span>
                          </td>
                          <td className="px-4 py-3">
                            <StatusText
                              status={rec.status}
                              label={ATTENDANCE_SESSION_STATUS_LABELS[rec.status]}
                            />
                            {rec.correctionStatus && rec.correctionStatus !== 'NONE' && (
                              <p
                                className={`mt-1 text-[10px] font-semibold ${
                                  rec.correctionStatus === 'PENDING'
                                    ? 'text-amber-700'
                                    : rec.correctionStatus === 'APPROVED'
                                    ? 'text-emerald-700'
                                    : 'text-red-700'
                                }`}
                              >
                                {CORRECTION_STATUS_LABELS[rec.correctionStatus]}
                              </p>
                            )}
                          </td>
                          <td className="px-5 py-3 text-right">
                            <div className="inline-flex flex-wrap justify-end gap-1.5">
                              <button
                                type="button"
                                onClick={() => jumpToSessionInDaily(rec)}
                                className="rounded border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50"
                              >
                                Buka
                              </button>
                              <button
                                type="button"
                                onClick={() => setHistoryRecord(rec)}
                                className="rounded border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium text-slate-600 hover:bg-slate-50"
                                title="Riwayat Audit"
                              >
                                <History className="h-3.5 w-3.5" />
                              </button>
                              {canApprove &&
                                (rec.status === 'SUBMITTED' ||
                                  rec.status === 'FINAL' ||
                                  rec.status === 'REVISION') && (
                                  <button
                                    type="button"
                                    onClick={() => openReviewModal(rec, 'APPROVED')}
                                    className="rounded bg-[#17365D] px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-[#1e4677]"
                                  >
                                    Sahkan
                                  </button>
                                )}
                              {rec.status === 'APPROVED' &&
                                rec.correctionStatus === 'PENDING' &&
                                canApprove && (
                                  <button
                                    type="button"
                                    onClick={() => openCorrectionReviewModal(rec)}
                                    className="rounded bg-amber-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-amber-700"
                                  >
                                    Tinjau Koreksi
                                  </button>
                                )}
                              {rec.status === 'APPROVED' &&
                                rec.correctionStatus !== 'PENDING' &&
                                canRequestCorrection && (
                                  <button
                                    type="button"
                                    onClick={() => openCorrectionModal(rec)}
                                    className="rounded border border-emerald-300 bg-emerald-50 px-2.5 py-1 text-[11px] font-semibold text-emerald-800 hover:bg-emerald-100"
                                  >
                                    Koreksi
                                  </button>
                                )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

        {/* ================= TAB 3: GROUP MONTHLY & SEMESTER RECAP ================= */}
        {tab === 'group-recap' && (
          <div className="space-y-4">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <StatCard
                label="Rata-rata Kehadiran Rombel"
                value={`${groupRecapKpis.avgPct}%`}
                subtext={`${countableRecapSessions.length} sesi wajib hadir valid`}
                icon={<UserCheck className="h-4 w-4" />}
              />
              <StatCard
                label="Peserta Didik ≥ 75%"
                value={groupRecapKpis.aboveThreshold}
                subtext={`Dari ${enrolledStudents.length} peserta didik aktif`}
                icon={<CheckCircle2 className="h-4 w-4" />}
              />
              <StatCard
                label="Perlu Perhatian (< 75%)"
                value={groupRecapKpis.belowThreshold}
                subtext="Kehadiran di bawah ambang 75%"
                icon={<AlertTriangle className="h-4 w-4" />}
              />
              <StatCard
                label="Total Ketidakhadiran"
                value={groupRecapKpis.totalAbsence}
                subtext={`${groupRecapKpis.draftOrNonMandatory} sesi draf/mandiri dikecualikan`}
                icon={<BookOpen className="h-4 w-4" />}
              />
            </div>

            <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
              <div className="border-b border-slate-200 px-5 py-3.5 text-xs text-slate-600">
                <span className="font-semibold text-slate-900">Laporan Kehadiran Rombel ({groupName})</span> ·{' '}
                {periodLabel}. Persentase dihitung akurat: (Hadir / Pertemuan Wajib Hadir Valid) × 100%. Sesi
                berstatus Draf dan moda Mandiri tanpa wajib hadir otomatis dikecualikan.
              </div>

              {groupStudentRecap.length === 0 ? (
                <div className="p-8 text-center text-xs text-slate-500">
                  Pilih rombongan belajar yang memiliki peserta didik aktif untuk melihat laporan rekapitulasi.
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-slate-200 bg-slate-50 text-slate-600">
                      <tr>
                        <th className="px-5 py-3 font-semibold w-12">No</th>
                        <th className="px-4 py-3 font-semibold">NIS</th>
                        <th className="px-4 py-3 font-semibold">Nama Peserta Didik</th>
                        <th className="px-3 py-3 text-right font-semibold">Hadir</th>
                        <th className="px-3 py-3 text-right font-semibold">Sakit</th>
                        <th className="px-3 py-3 text-right font-semibold">Izin</th>
                        <th className="px-3 py-3 text-right font-semibold">Alpa</th>
                        <th className="px-3 py-3 text-right font-semibold">Lainnya</th>
                        <th className="px-3 py-3 text-right font-semibold">Valid</th>
                        <th className="px-4 py-3 text-right font-semibold">Persentase</th>
                        <th className="px-5 py-3 text-right font-semibold">Detail</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {groupStudentRecap.map((r, i) => (
                        <tr key={r.student.id} className="hover:bg-slate-50/70">
                          <td className="px-5 py-3 font-mono text-slate-500 tabular-nums">{i + 1}</td>
                          <td className="px-4 py-3 font-mono text-slate-600 tabular-nums">{r.student.nis}</td>
                          <td className="px-4 py-3 font-medium text-slate-900">{r.student.fullName}</td>
                          <td className="px-3 py-3 text-right font-mono tabular-nums text-emerald-700 font-semibold">
                            {r.present}
                          </td>
                          <td className="px-3 py-3 text-right font-mono tabular-nums">{r.sick}</td>
                          <td className="px-3 py-3 text-right font-mono tabular-nums">{r.permission}</td>
                          <td className="px-3 py-3 text-right font-mono tabular-nums text-red-600">{r.absent}</td>
                          <td className="px-3 py-3 text-right font-mono tabular-nums text-slate-600">{r.other}</td>
                          <td className="px-3 py-3 text-right font-mono tabular-nums">{r.validTotal}</td>
                          <td className="px-4 py-3 text-right font-mono font-semibold tabular-nums">
                            <StatusText
                              status={r.validTotal === 0 ? 'DRAFT' : r.pct >= 75 ? 'APPROVED' : 'REVISION'}
                              label={`${r.pct}%`}
                            />
                          </td>
                          <td className="px-5 py-3 text-right">
                            <button
                              type="button"
                              onClick={() => {
                                setSelectedStudentReportId(r.student.id);
                                setTab('student-report');
                              }}
                              className="text-xs font-medium text-[#2563EB] hover:underline"
                            >
                              Laporan Siswa
                            </button>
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

        {/* ================= TAB 4: INDIVIDUAL STUDENT REPORT ================= */}
        {tab === 'student-report' && (
          <div className="space-y-4">
            {!selectedReportStudent ? (
              <EmptyState
                title="Pilih Peserta Didik"
                description="Tentukan Rombel dan Peserta Didik di bilah filter untuk melihat laporan kehadiran individu lengkap."
                icon={<UserCheck className="h-6 w-6" />}
              />
            ) : (
              <>
                <div className="rounded-xl border border-slate-200 bg-white p-5">
                  <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
                    <div>
                      <h3 className="text-base font-semibold text-slate-900">
                        {selectedReportStudent.fullName}
                      </h3>
                      <p className="mt-0.5 text-xs text-slate-500">
                        NIS: {selectedReportStudent.nis}
                        {selectedReportStudent.nisn ? ` · NISN: ${selectedReportStudent.nisn}` : ''} ·{' '}
                        {PROGRAM_LABELS[selectedReportStudent.programCode]} · Fase{' '}
                        {selectedReportStudent.phaseCode} ·{' '}
                        {groupMap.get(selectedReportStudent.groupId)?.name || '-'}
                      </p>
                      <p className="mt-1 text-xs font-medium text-[#17365D]">Periode: {periodLabel}</p>
                    </div>
                    <div className="flex flex-wrap gap-3 text-center">
                      <div className="rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2">
                        <p className="text-[10px] font-medium text-slate-500">Kehadiran</p>
                        <p className="font-mono text-lg font-bold text-[#17365D] tabular-nums">
                          {studentReportData.totals.pct}%
                        </p>
                      </div>
                      <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2">
                        <p className="text-[10px] font-medium text-emerald-700">Hadir</p>
                        <p className="font-mono text-lg font-bold text-emerald-800 tabular-nums">
                          {studentReportData.totals.present}
                        </p>
                      </div>
                      <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2">
                        <p className="text-[10px] font-medium text-amber-700">Sakit / Izin</p>
                        <p className="font-mono text-lg font-bold text-amber-800 tabular-nums">
                          {studentReportData.totals.sick + studentReportData.totals.permission}
                        </p>
                      </div>
                      <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2">
                        <p className="text-[10px] font-medium text-red-700">Alpa</p>
                        <p className="font-mono text-lg font-bold text-red-800 tabular-nums">
                          {studentReportData.totals.absent}
                        </p>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Per-Subject Breakdown */}
                <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
                  <div className="border-b border-slate-200 px-5 py-3.5">
                    <h4 className="text-xs font-semibold text-slate-900">
                      Rekap Kehadiran per Mata Pelajaran
                    </h4>
                  </div>
                  {studentReportData.bySubject.length === 0 ? (
                    <div className="p-6 text-center text-xs text-slate-500">
                      Belum ada pertemuan wajib hadir tercatat pada periode ini.
                    </div>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-xs">
                        <thead className="border-b border-slate-200 bg-slate-50 text-slate-600">
                          <tr>
                            <th className="px-5 py-2.5 font-semibold">Mata Pelajaran</th>
                            <th className="px-3 py-2.5 text-right font-semibold">Hadir</th>
                            <th className="px-3 py-2.5 text-right font-semibold">Sakit</th>
                            <th className="px-3 py-2.5 text-right font-semibold">Izin</th>
                            <th className="px-3 py-2.5 text-right font-semibold">Alpa</th>
                            <th className="px-3 py-2.5 text-right font-semibold">Lainnya</th>
                            <th className="px-3 py-2.5 text-right font-semibold">Valid</th>
                            <th className="px-5 py-2.5 text-right font-semibold">Persentase</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {studentReportData.bySubject.map((sub) => (
                            <tr key={sub.subjectId}>
                              <td className="px-5 py-2.5 font-medium text-slate-900">{sub.subjectName}</td>
                              <td className="px-3 py-2.5 text-right font-mono text-emerald-700 font-semibold">
                                {sub.present}
                              </td>
                              <td className="px-3 py-2.5 text-right font-mono">{sub.sick}</td>
                              <td className="px-3 py-2.5 text-right font-mono">{sub.permission}</td>
                              <td className="px-3 py-2.5 text-right font-mono text-red-600">{sub.absent}</td>
                              <td className="px-3 py-2.5 text-right font-mono">{sub.other}</td>
                              <td className="px-3 py-2.5 text-right font-mono">{sub.validTotal}</td>
                              <td className="px-5 py-2.5 text-right font-mono font-semibold">
                                <StatusText
                                  status={sub.pct >= 75 ? 'APPROVED' : 'REVISION'}
                                  label={`${sub.pct}%`}
                                />
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>

                {/* Chronological Session History */}
                <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
                  <div className="border-b border-slate-200 px-5 py-3.5">
                    <h4 className="text-xs font-semibold text-slate-900">
                      Riwayat Kehadiran Harian ({studentReportData.sessions.length} entri)
                    </h4>
                  </div>
                  {studentReportData.sessions.length === 0 ? (
                    <div className="p-6 text-center text-xs text-slate-500">
                      Belum ada riwayat presensi tercatat untuk peserta didik ini pada periode terpilih.
                    </div>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-xs">
                        <thead className="border-b border-slate-200 bg-slate-50 text-slate-600">
                          <tr>
                            <th className="px-5 py-2.5 font-semibold">Tanggal</th>
                            <th className="px-4 py-2.5 font-semibold">Mata Pelajaran</th>
                            <th className="px-4 py-2.5 font-semibold">Moda</th>
                            <th className="px-4 py-2.5 font-semibold">Status Siswa</th>
                            <th className="px-4 py-2.5 font-semibold">Catatan</th>
                            <th className="px-5 py-2.5 font-semibold">Status Sesi</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {studentReportData.sessions.map(({ session, item }) => (
                            <tr key={session.id}>
                              <td className="px-5 py-2.5 font-mono text-slate-600 whitespace-nowrap">
                                {session.date}
                              </td>
                              <td className="px-4 py-2.5 font-medium text-slate-900">
                                {subjectMap.get(session.subjectId)?.name || session.subjectId}
                              </td>
                              <td className="px-4 py-2.5 text-slate-600">
                                {LEARNING_MODE_LABELS[session.learningMode]}
                                {!session.requireAttendance && (
                                  <span className="ml-1 text-[10px] text-slate-400">(Non-wajib %)</span>
                                )}
                              </td>
                              <td className="px-4 py-2.5">
                                <StatusText
                                  status={item.status}
                                  label={ATTENDANCE_STATUS_LABELS[item.status]}
                                />
                              </td>
                              <td className="px-4 py-2.5 text-slate-600">{item.note || '-'}</td>
                              <td className="px-5 py-2.5">
                                <StatusText
                                  status={session.status}
                                  label={ATTENDANCE_SESSION_STATUS_LABELS[session.status]}
                                />
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              </>
            )}
          </div>
        )}
      </div>

      {/* ================= PRINT-ONLY INSTITUTIONAL REPORT ================= */}
      <div className="print-only hidden bg-white text-black text-xs">
        <div className="border-b-2 border-[#17365D] pb-3 mb-4 text-center">
          <p className="text-[11px] font-bold uppercase text-[#17365D]">
            PEMERINTAH KABUPATEN MINAHASA TENGGARA
          </p>
          <p className="text-base font-bold uppercase text-[#17365D]">
            {institution?.name || 'SPNF SKB MINAHASA TENGGARA'}
          </p>
          <p className="text-[10px] text-slate-600">
            {institution?.address || 'Kabupaten Minahasa Tenggara, Sulawesi Utara'}
            {institution?.npsn ? ` · NPSN ${institution.npsn}` : ''}
          </p>
        </div>

        {printMode === 'daily' && (
          <div>
            <h2 className="text-center text-sm font-bold uppercase mb-3">
              Daftar Hadir Harian Peserta Didik
            </h2>
            <div className="mb-3 grid grid-cols-2 gap-1 text-[11px]">
              <p>Rombel: <strong>{groupName}</strong></p>
              <p>Tanggal: <strong>{formatDateId(selectedDate)}</strong></p>
              <p>Mata Pelajaran: <strong>{subjectName}</strong></p>
              <p>Moda: <strong>{LEARNING_MODE_LABELS[learningMode]}</strong></p>
            </div>
            <table className="w-full border-collapse border border-slate-400 text-[11px]">
              <thead>
                <tr className="bg-slate-100">
                  <th className="border border-slate-400 px-2 py-1.5 text-left w-10">No</th>
                  <th className="border border-slate-400 px-2 py-1.5 text-left">Nama Peserta Didik</th>
                  <th className="border border-slate-400 px-2 py-1.5 text-left">Status</th>
                  <th className="border border-slate-400 px-2 py-1.5 text-left">Catatan</th>
                </tr>
              </thead>
              <tbody>
                {items.map((it, i) => (
                  <tr key={it.studentId}>
                    <td className="border border-slate-400 px-2 py-1">{i + 1}</td>
                    <td className="border border-slate-400 px-2 py-1">{it.studentName}</td>
                    <td className="border border-slate-400 px-2 py-1">{ATTENDANCE_STATUS_LABELS[it.status]}</td>
                    <td className="border border-slate-400 px-2 py-1">{it.note || '-'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {printMode === 'group-recap' && (
          <div>
            <h2 className="text-center text-sm font-bold uppercase mb-3">
              Rekapitulasi Kehadiran Rombongan Belajar
            </h2>
            <p className="text-center text-[11px] mb-3">
              {groupName} · {periodLabel} · Tahun Pelajaran {yearName} Semester {semName}
            </p>
            <table className="w-full border-collapse border border-slate-400 text-[11px]">
              <thead>
                <tr className="bg-slate-100">
                  <th className="border border-slate-400 px-2 py-1 text-left">No</th>
                  <th className="border border-slate-400 px-2 py-1 text-left">NIS</th>
                  <th className="border border-slate-400 px-2 py-1 text-left">Nama</th>
                  <th className="border border-slate-400 px-2 py-1 text-right">H</th>
                  <th className="border border-slate-400 px-2 py-1 text-right">S</th>
                  <th className="border border-slate-400 px-2 py-1 text-right">I</th>
                  <th className="border border-slate-400 px-2 py-1 text-right">A</th>
                  <th className="border border-slate-400 px-2 py-1 text-right">Valid</th>
                  <th className="border border-slate-400 px-2 py-1 text-right">%</th>
                </tr>
              </thead>
              <tbody>
                {groupStudentRecap.map((r, i) => (
                  <tr key={r.student.id}>
                    <td className="border border-slate-400 px-2 py-1">{i + 1}</td>
                    <td className="border border-slate-400 px-2 py-1">{r.student.nis}</td>
                    <td className="border border-slate-400 px-2 py-1">{r.student.fullName}</td>
                    <td className="border border-slate-400 px-2 py-1 text-right">{r.present}</td>
                    <td className="border border-slate-400 px-2 py-1 text-right">{r.sick}</td>
                    <td className="border border-slate-400 px-2 py-1 text-right">{r.permission}</td>
                    <td className="border border-slate-400 px-2 py-1 text-right">{r.absent}</td>
                    <td className="border border-slate-400 px-2 py-1 text-right">{r.validTotal}</td>
                    <td className="border border-slate-400 px-2 py-1 text-right">{r.pct}%</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {printMode === 'student-report' && selectedReportStudent && (
          <div>
            <h2 className="text-center text-sm font-bold uppercase mb-3">
              Laporan Kehadiran Individu Peserta Didik
            </h2>
            <p className="text-center text-[11px] mb-3">
              {selectedReportStudent.fullName} (NIS: {selectedReportStudent.nis}) · {periodLabel} · Persentase:{' '}
              {studentReportData.totals.pct}%
            </p>
            <table className="w-full border-collapse border border-slate-400 text-[11px]">
              <thead>
                <tr className="bg-slate-100">
                  <th className="border border-slate-400 px-2 py-1 text-left">Tanggal</th>
                  <th className="border border-slate-400 px-2 py-1 text-left">Mata Pelajaran</th>
                  <th className="border border-slate-400 px-2 py-1 text-left">Moda</th>
                  <th className="border border-slate-400 px-2 py-1 text-left">Status</th>
                  <th className="border border-slate-400 px-2 py-1 text-left">Catatan</th>
                </tr>
              </thead>
              <tbody>
                {studentReportData.sessions.map(({ session, item }) => (
                  <tr key={session.id}>
                    <td className="border border-slate-400 px-2 py-1">{session.date}</td>
                    <td className="border border-slate-400 px-2 py-1">
                      {subjectMap.get(session.subjectId)?.name || session.subjectId}
                    </td>
                    <td className="border border-slate-400 px-2 py-1">
                      {LEARNING_MODE_LABELS[session.learningMode]}
                    </td>
                    <td className="border border-slate-400 px-2 py-1">
                      {ATTENDANCE_STATUS_LABELS[item.status]}
                    </td>
                    <td className="border border-slate-400 px-2 py-1">{item.note || '-'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        <div className="mt-8 grid grid-cols-2 gap-8 text-[11px]">
          <div>
            <p>Mengetahui,</p>
            <p>Kepala SPNF SKB Minahasa Tenggara</p>
            <p className="mt-12 font-bold">{institution?.headName || '_______________________'}</p>
            {institution?.headNip && <p>NIP. {institution.headNip}</p>}
          </div>
          <div>
            <p>
              {institution?.signaturePlace || 'Ratahan'},{' '}
              {new Date().toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' })}
            </p>
            <p>Pamong Belajar / Pendidik</p>
            <p className="mt-12 font-bold">{userProfile?.fullName || '_______________________'}</p>
          </div>
        </div>
      </div>

      {/* ================= MODALS ================= */}

      {/* Audit History Modal */}
      <Modal
        open={Boolean(historyRecord)}
        onClose={() => setHistoryRecord(null)}
        title="Riwayat Perubahan & Audit Presensi"
        subtitle={
          historyRecord
            ? `${groupMap.get(historyRecord.groupId)?.name || ''} · ${subjectMap.get(historyRecord.subjectId)?.name || ''} (${historyRecord.date})`
            : undefined
        }
      >
        <div className="space-y-2.5 text-xs">
          {(historyRecord?.history || []).length === 0 ? (
            <p className="text-slate-500">Belum ada riwayat perubahan yang tercatat.</p>
          ) : (
            [...(historyRecord?.history || [])].reverse().map((h, i) => (
              <div key={i} className="rounded-lg border border-slate-200 p-3">
                <div className="flex items-center justify-between gap-2">
                  <p className="font-semibold text-slate-900">{h.editedByName}</p>
                  {h.actionType && (
                    <span className="rounded bg-slate-100 px-2 py-0.5 font-mono text-[10px] font-semibold text-slate-700">
                      {h.actionType}
                    </span>
                  )}
                </div>
                <p className="mt-1 text-slate-700">{h.summary}</p>
                {h.reason && <p className="mt-1 text-[11px] text-slate-500">Alasan: {h.reason}</p>}
                <p className="mt-1 font-mono text-[11px] text-slate-400">
                  {new Date(h.editedAt).toLocaleString('id-ID')}
                </p>
              </div>
            ))
          )}
        </div>
      </Modal>

      {/* Review / Approve Attendance Session Modal */}
      <Modal
        open={Boolean(reviewRecord)}
        onClose={() => setReviewRecord(null)}
        title={
          reviewDecision === 'APPROVED'
            ? 'Sahkan & Kunci Presensi Harian'
            : 'Kembalikan Presensi untuk Revisi'
        }
        subtitle={
          reviewRecord
            ? `${groupMap.get(reviewRecord.groupId)?.name || ''} · ${subjectMap.get(reviewRecord.subjectId)?.name || ''} (${reviewRecord.date})`
            : undefined
        }
        size="md"
      >
        <form onSubmit={(e) => void handleSubmitReview(e)} className="space-y-4 text-xs">
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => setReviewDecision('APPROVED')}
              className={`flex-1 rounded-lg border px-3 py-2 font-semibold ${
                reviewDecision === 'APPROVED'
                  ? 'border-emerald-600 bg-emerald-50 text-emerald-800'
                  : 'border-slate-200 text-slate-600'
              }`}
            >
              Setujui & Kunci
            </button>
            <button
              type="button"
              onClick={() => setReviewDecision('REVISION')}
              className={`flex-1 rounded-lg border px-3 py-2 font-semibold ${
                reviewDecision === 'REVISION'
                  ? 'border-amber-600 bg-amber-50 text-amber-800'
                  : 'border-slate-200 text-slate-600'
              }`}
            >
              Kembalikan Revisi
            </button>
          </div>

          <div>
            <label className="block font-medium text-slate-700">
              {reviewDecision === 'APPROVED' ? 'Catatan Pengesahan (Opsional)' : 'Alasan Pengembalian Revisi *'}
            </label>
            <textarea
              rows={3}
              required={reviewDecision === 'REVISION'}
              maxLength={1000}
              value={reviewNote}
              onChange={(e) => setReviewNote(e.target.value)}
              placeholder={
                reviewDecision === 'APPROVED'
                  ? 'Contoh: Presensi terverifikasi sesuai jadwal mengajar.'
                  : 'Jelaskan bagian presensi yang perlu diperbaiki pendidik...'
              }
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
            />
          </div>

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setReviewRecord(null)}
              className="rounded-lg border border-slate-200 px-4 py-2 font-medium text-slate-700 hover:bg-slate-50"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={saving}
              className={`rounded-lg px-4 py-2 font-semibold text-white disabled:opacity-60 ${
                reviewDecision === 'APPROVED'
                  ? 'bg-[#17365D] hover:bg-[#1e4677]'
                  : 'bg-amber-600 hover:bg-amber-700'
              }`}
            >
              {saving ? 'Memproses...' : reviewDecision === 'APPROVED' ? 'Setujui & Kunci' : 'Kirim Revisi'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Request Authorized Correction Modal (for APPROVED attendance) */}
      <Modal
        open={Boolean(correctionRecord)}
        onClose={() => setCorrectionRecord(null)}
        title="Pengajuan Koreksi Presensi Terkunci"
        subtitle={
          correctionRecord
            ? `${groupMap.get(correctionRecord.groupId)?.name || ''} · ${subjectMap.get(correctionRecord.subjectId)?.name || ''} (${correctionRecord.date})`
            : undefined
        }
        size="xl"
      >
        <form onSubmit={(e) => void handleSubmitCorrectionRequest(e)} className="space-y-4 text-xs">
          <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-amber-900">
            Data presensi asli tidak akan langsung berubah sampai Kepala SPNF SKB menyetujui pengajuan koreksi
            ini. Perubahan di bawah menandai usulan koreksi ({correctionDiffCount} siswa berubah).
          </div>

          <div>
            <label className="block font-semibold text-slate-800">Alasan Koreksi Resmi *</label>
            <textarea
              rows={2}
              required
              maxLength={1000}
              value={correctionReason}
              onChange={(e) => setCorrectionReason(e.target.value)}
              placeholder="Contoh: Peserta didik atas nama ... menyerahkan surat keterangan sakit susulan dari Puskesmas."
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
            />
          </div>

          <div className="max-h-80 overflow-y-auto rounded-lg border border-slate-200">
            <table className="w-full text-left text-xs">
              <thead className="sticky top-0 border-b border-slate-200 bg-slate-50 text-slate-600">
                <tr>
                  <th className="px-3 py-2 font-semibold">Nama Peserta Didik</th>
                  <th className="px-3 py-2 font-semibold">Status Terkunci</th>
                  <th className="px-3 py-2 font-semibold">Usulan Status Baru</th>
                  <th className="px-3 py-2 font-semibold">Usulan Catatan</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {correctionItems.map((item) => {
                  const orig = correctionRecord?.records.find((r) => r.studentId === item.studentId);
                  const changed =
                    !orig || orig.status !== item.status || (orig.note || '') !== (item.note || '');
                  return (
                    <tr key={item.studentId} className={changed ? 'bg-amber-50/70' : undefined}>
                      <td className="px-3 py-2 font-medium text-slate-900">{item.studentName}</td>
                      <td className="px-3 py-2 text-slate-600">
                        {orig ? ATTENDANCE_STATUS_LABELS[orig.status] : '-'}
                      </td>
                      <td className="px-3 py-2">
                        <select
                          value={item.status}
                          onChange={(e) =>
                            setCorrectionItems((prev) =>
                              prev.map((row) =>
                                row.studentId === item.studentId
                                  ? { ...row, status: e.target.value as AttendanceStatus }
                                  : row
                              )
                            )
                          }
                          className="rounded border border-slate-300 bg-white px-2 py-1 text-xs"
                        >
                          {(Object.keys(ATTENDANCE_STATUS_LABELS) as AttendanceStatus[]).map((st) => (
                            <option key={st} value={st}>
                              {ATTENDANCE_STATUS_LABELS[st]}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="px-3 py-2">
                        <input
                          type="text"
                          maxLength={200}
                          value={item.note}
                          onChange={(e) =>
                            setCorrectionItems((prev) =>
                              prev.map((row) =>
                                row.studentId === item.studentId ? { ...row, note: e.target.value } : row
                              )
                            )
                          }
                          placeholder="Catatan koreksi..."
                          className="w-full rounded border border-slate-300 bg-white px-2 py-1 text-xs"
                        />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setCorrectionRecord(null)}
              className="rounded-lg border border-slate-200 px-4 py-2 font-medium text-slate-700 hover:bg-slate-50"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={saving || correctionDiffCount === 0}
              className="rounded-lg bg-[#17365D] px-4 py-2 font-semibold text-white hover:bg-[#1e4677] disabled:opacity-60"
            >
              {saving ? 'Mengajukan...' : `Ajukan Koreksi (${correctionDiffCount} Perubahan)`}
            </button>
          </div>
        </form>
      </Modal>

      {/* Review & Approve/Reject Correction Request Modal */}
      <Modal
        open={Boolean(correctionReviewRecord)}
        onClose={() => setCorrectionReviewRecord(null)}
        title="Tinjauan Pengajuan Koreksi Presensi"
        subtitle={
          correctionReviewRecord
            ? `${groupMap.get(correctionReviewRecord.groupId)?.name || ''} · ${subjectMap.get(correctionReviewRecord.subjectId)?.name || ''} (${correctionReviewRecord.date})`
            : undefined
        }
        size="lg"
      >
        {correctionReviewRecord && (
          <div className="space-y-4 text-xs">
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
              <p className="font-semibold text-slate-900">
                Pengaju: {correctionReviewRecord.correctionRequestedByName || '-'}
              </p>
              <p className="mt-1 text-slate-700">
                Alasan: &ldquo;{correctionReviewRecord.correctionReason}&rdquo;
              </p>
            </div>

            <div className="overflow-x-auto rounded-lg border border-slate-200">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-200 bg-slate-50 text-slate-600">
                  <tr>
                    <th className="px-3 py-2 font-semibold">Nama Peserta Didik</th>
                    <th className="px-3 py-2 font-semibold">Data Disetujui (Saat Ini)</th>
                    <th className="px-3 py-2 font-semibold">Usulan Koreksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {(correctionReviewRecord.proposedRecords || [])
                    .filter((prop) => {
                      const orig = correctionReviewRecord.records.find(
                        (r) => r.studentId === prop.studentId
                      );
                      return !orig || orig.status !== prop.status || (orig.note || '') !== (prop.note || '');
                    })
                    .map((prop) => {
                      const orig = correctionReviewRecord.records.find(
                        (r) => r.studentId === prop.studentId
                      );
                      return (
                        <tr key={prop.studentId} className="bg-amber-50/40">
                          <td className="px-3 py-2 font-medium text-slate-900">{prop.studentName}</td>
                          <td className="px-3 py-2 text-slate-600">
                            {orig ? ATTENDANCE_STATUS_LABELS[orig.status] : '-'}
                            {orig?.note ? ` (${orig.note})` : ''}
                          </td>
                          <td className="px-3 py-2 font-semibold text-[#17365D]">
                            {ATTENDANCE_STATUS_LABELS[prop.status]}
                            {prop.note ? ` (${prop.note})` : ''}
                          </td>
                        </tr>
                      );
                    })}
                </tbody>
              </table>
            </div>

            <div>
              <label className="block font-medium text-slate-700">
                Catatan Keputusan Kepala SPNF SKB (Wajib jika menolak)
              </label>
              <textarea
                rows={2}
                maxLength={1000}
                value={correctionReviewNote}
                onChange={(e) => setCorrectionReviewNote(e.target.value)}
                placeholder="Catatan persetujuan atau alasan penolakan koreksi..."
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
              />
            </div>

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setCorrectionReviewRecord(null)}
                className="rounded-lg border border-slate-200 px-4 py-2 font-medium text-slate-700 hover:bg-slate-50"
              >
                Tutup
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={() => void handleDecisionCorrection('REJECTED')}
                className="rounded-lg border border-red-300 bg-red-50 px-4 py-2 font-semibold text-red-700 hover:bg-red-100 disabled:opacity-60"
              >
                Tolak Koreksi
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={() => void handleDecisionCorrection('APPROVED')}
                className="rounded-lg bg-[#17365D] px-4 py-2 font-semibold text-white hover:bg-[#1e4677] disabled:opacity-60"
              >
                {saving ? 'Menyimpan...' : 'Setujui & Terapkan Koreksi'}
              </button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
