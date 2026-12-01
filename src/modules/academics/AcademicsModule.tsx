import React, { useMemo, useState } from 'react';
import { Archive, CheckCircle2, Edit3, Layers, Plus, RotateCcw, Search } from 'lucide-react';
import { EmptyState, Modal, PageHeader, StatusText } from '../../components/UI';
import { useAuth } from '../../contexts/AuthContext';
import { useToast } from '../../contexts/ToastContext';
import {
  createDocument,
  createNotification,
  logAudit,
  updateDocument,
} from '../../services/firestoreService';
import {
  LEARNING_MODE_LABELS,
  PHASE_DESCRIPTIONS,
  PROGRAM_LABELS,
  PROGRAM_PHASES,
  type AcademicYear,
  type LearningGroup,
  type LearningMode,
  type Phase,
  type PhaseCode,
  type Program,
  type ProgramCode,
  type Semester,
  type StaffDirectoryEntry,
  type Subject,
  type TeachingAssignment,
} from '../../types';

type AcademicTab = 'years' | 'groups' | 'subjects' | 'assignments' | 'programs';

export function AcademicsModule({
  academicYears,
  semesters,
  programs,
  phases,
  groups,
  subjects,
  assignments,
  staff,
}: {
  academicYears: AcademicYear[];
  semesters: Semester[];
  programs: Program[];
  phases: Phase[];
  groups: LearningGroup[];
  subjects: Subject[];
  assignments: TeachingAssignment[];
  staff: StaffDirectoryEntry[];
}) {
  const { userProfile } = useAuth();
  const { showToast } = useToast();
  const canManage = userProfile?.role === 'SUPER_ADMIN' || userProfile?.role === 'ACADEMIC_ADMIN';

  const [tab, setTab] = useState<AcademicTab>('years');
  const [showArchived, setShowArchived] = useState(false);

  // Filters per tab
  const [semYearFilter, setSemYearFilter] = useState('ALL');
  const [groupSearch, setGroupSearch] = useState('');
  const [groupProgFilter, setGroupProgFilter] = useState('ALL');
  const [groupYearFilter, setGroupYearFilter] = useState('ALL');

  const [subjectSearch, setSubjectSearch] = useState('');
  const [subjectProgFilter, setSubjectProgFilter] = useState('ALL');
  const [subjectCatFilter, setSubjectCatFilter] = useState('ALL');

  const [assignSearch, setAssignSearch] = useState('');
  const [assignYearFilter, setAssignYearFilter] = useState('ALL');
  const [assignProgFilter, setAssignProgFilter] = useState('ALL');
  const [assignTeacherFilter, setAssignTeacherFilter] = useState('ALL');

  // Modals & editing state
  const [yearModal, setYearModal] = useState(false);
  const [editingYearId, setEditingYearId] = useState<string | null>(null);
  const [yearForm, setYearForm] = useState({ name: '', startDate: '', endDate: '', isActive: true });

  const [semModal, setSemModal] = useState(false);
  const [semForm, setSemForm] = useState({
    academicYearId: academicYears.find((y) => y.isActive)?.id || academicYears[0]?.id || '',
    name: 'Ganjil' as 'Ganjil' | 'Genap',
    isActive: false,
  });

  const [groupModal, setGroupModal] = useState(false);
  const [editingGroupId, setEditingGroupId] = useState<string | null>(null);
  const [groupForm, setGroupForm] = useState({
    name: '',
    programCode: 'PAKET_C' as ProgramCode,
    phaseCode: 'E' as PhaseCode,
    academicYearId: academicYears.find((y) => y.isActive)?.id || academicYears[0]?.id || '',
    tutorId: '',
    capacity: 25,
    room: '',
  });

  const [subjectModal, setSubjectModal] = useState(false);
  const [editingSubjectId, setEditingSubjectId] = useState<string | null>(null);
  const [subjectForm, setSubjectForm] = useState({
    code: '',
    name: '',
    programCode: 'PAKET_C' as ProgramCode,
    phaseCode: 'E' as PhaseCode,
    category: 'Umum' as Subject['category'],
    skk: 2,
  });

  const [assignModal, setAssignModal] = useState(false);
  const [editingAssignId, setEditingAssignId] = useState<string | null>(null);
  const [assignForm, setAssignForm] = useState({
    academicYearId: academicYears.find((y) => y.isActive)?.id || academicYears[0]?.id || '',
    semesterId: semesters.find((s) => s.isActive)?.id || semesters[0]?.id || '',
    programCode: 'PAKET_C' as ProgramCode,
    phaseCode: 'E' as PhaseCode,
    groupId: '',
    subjectId: '',
    teacherId: '',
    skk: 2,
    learningMode: 'TATAP_MUKA' as LearningMode,
  });

  const [programModal, setProgramModal] = useState(false);
  const [programForm, setProgramForm] = useState({
    code: 'PAKET_A' as ProgramCode,
    name: '',
    description: '',
    status: 'ACTIVE' as 'ACTIVE' | 'ARCHIVED',
  });

  const [phaseModal, setPhaseModal] = useState(false);
  const [phaseForm, setPhaseForm] = useState({
    programCode: 'PAKET_A' as ProgramCode,
    code: 'A' as PhaseCode,
    name: '',
    gradeEquivalent: '',
    status: 'ACTIVE' as 'ACTIVE' | 'ARCHIVED',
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

  const visibleYears = useMemo(
    () => academicYears.filter((y) => (showArchived ? true : y.status !== 'ARCHIVED')),
    [academicYears, showArchived]
  );

  const visibleSemesters = useMemo(
    () =>
      semesters.filter((s) => {
        if (!showArchived && s.status === 'ARCHIVED') return false;
        if (semYearFilter !== 'ALL' && s.academicYearId !== semYearFilter) return false;
        return true;
      }),
    [semesters, showArchived, semYearFilter]
  );

  const visibleGroups = useMemo(
    () =>
      groups.filter((g) => {
        if (!showArchived && g.status !== 'ACTIVE') return false;
        if (groupProgFilter !== 'ALL' && g.programCode !== groupProgFilter) return false;
        if (groupYearFilter !== 'ALL' && g.academicYearId !== groupYearFilter) return false;
        const q = groupSearch.trim().toLowerCase();
        if (
          q &&
          !g.name.toLowerCase().includes(q) &&
          !(g.tutorName || '').toLowerCase().includes(q) &&
          !(g.room || '').toLowerCase().includes(q)
        ) {
          return false;
        }
        return true;
      }),
    [groups, showArchived, groupProgFilter, groupYearFilter, groupSearch]
  );

  const visibleSubjects = useMemo(
    () =>
      subjects.filter((s) => {
        if (!showArchived && s.status !== 'ACTIVE') return false;
        if (subjectProgFilter !== 'ALL' && s.programCode !== subjectProgFilter) return false;
        if (subjectCatFilter !== 'ALL' && s.category !== subjectCatFilter) return false;
        const q = subjectSearch.trim().toLowerCase();
        if (q && !s.name.toLowerCase().includes(q) && !s.code.toLowerCase().includes(q)) return false;
        return true;
      }),
    [subjects, showArchived, subjectProgFilter, subjectCatFilter, subjectSearch]
  );

  const visibleAssignments = useMemo(
    () =>
      assignments.filter((a) => {
        if (!showArchived && a.status !== 'ACTIVE') return false;
        if (assignYearFilter !== 'ALL' && a.academicYearId !== assignYearFilter) return false;
        if (assignProgFilter !== 'ALL' && a.programCode !== assignProgFilter) return false;
        if (assignTeacherFilter !== 'ALL' && a.teacherId !== assignTeacherFilter) return false;
        const q = assignSearch.trim().toLowerCase();
        if (q) {
          const subName = (subjectMap.get(a.subjectId) || a.subjectId).toLowerCase();
          const grpName = (groupMap.get(a.groupId) || a.groupId).toLowerCase();
          if (
            !a.teacherName.toLowerCase().includes(q) &&
            !subName.includes(q) &&
            !grpName.includes(q)
          ) {
            return false;
          }
        }
        return true;
      }),
    [
      assignments,
      showArchived,
      assignYearFilter,
      assignProgFilter,
      assignTeacherFilter,
      assignSearch,
      subjectMap,
      groupMap,
    ]
  );

  const openAddYear = () => {
    setEditingYearId(null);
    setYearForm({ name: '', startDate: '', endDate: '', isActive: academicYears.length === 0 });
    setYearModal(true);
  };

  const openEditYear = (y: AcademicYear) => {
    setEditingYearId(y.id);
    setYearForm({
      name: y.name,
      startDate: y.startDate || '',
      endDate: y.endDate || '',
      isActive: Boolean(y.isActive),
    });
    setYearModal(true);
  };

  const handleSaveYear = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canManage || !userProfile) return;
    const trimmedName = yearForm.name.trim();
    if (trimmedName.length < 4) {
      showToast('Nama Tahun Pelajaran minimal 4 karakter (mis. 2026/2027)', 'error');
      return;
    }
    const duplicateYear = academicYears.some(
      (y) =>
        y.status !== 'ARCHIVED' &&
        y.id !== editingYearId &&
        y.name.trim().toLowerCase() === trimmedName.toLowerCase()
    );
    if (duplicateYear) {
      showToast(`Tahun Pelajaran "${trimmedName}" sudah terdaftar`, 'error');
      return;
    }
    if (yearForm.startDate && yearForm.endDate && yearForm.endDate < yearForm.startDate) {
      showToast('Tanggal selesai tidak boleh lebih awal dari tanggal mulai', 'error');
      return;
    }
    try {
      if (yearForm.isActive) {
        for (const y of academicYears.filter((ay) => ay.isActive && ay.id !== editingYearId)) {
          await updateDocument('academic_years', y.id, { isActive: false }, userProfile.uid);
        }
      }
      if (editingYearId) {
        await updateDocument(
          'academic_years',
          editingYearId,
          {
            name: trimmedName,
            startDate: yearForm.startDate,
            endDate: yearForm.endDate,
            isActive: yearForm.isActive,
            status: 'ACTIVE',
          },
          userProfile.uid
        );
        await logAudit({
          userId: userProfile.uid,
          userEmail: userProfile.email,
          userRole: userProfile.role,
          action: 'UPDATE',
          recordType: 'academic_years',
          recordId: editingYearId,
          summary: `Memperbarui Tahun Pelajaran ${trimmedName}`,
        });
        showToast('Tahun pelajaran diperbarui', 'success');
      } else {
        const yearId = await createDocument(
          'academic_years',
          {
            name: trimmedName,
            startDate: yearForm.startDate,
            endDate: yearForm.endDate,
            isActive: yearForm.isActive,
            status: 'ACTIVE',
          },
          userProfile.uid
        );
        await createDocument(
          'semesters',
          { academicYearId: yearId, name: 'Ganjil', isActive: yearForm.isActive, status: 'ACTIVE' },
          userProfile.uid
        );
        await createDocument(
          'semesters',
          { academicYearId: yearId, name: 'Genap', isActive: false, status: 'ACTIVE' },
          userProfile.uid
        );
        await logAudit({
          userId: userProfile.uid,
          userEmail: userProfile.email,
          userRole: userProfile.role,
          action: 'CREATE',
          recordType: 'academic_years',
          recordId: yearId,
          summary: `Menambahkan Tahun Pelajaran ${trimmedName}`,
        });
        showToast('Tahun pelajaran dan semester berhasil ditambahkan', 'success');
      }
      setYearModal(false);
      setEditingYearId(null);
      setYearForm({ name: '', startDate: '', endDate: '', isActive: false });
    } catch (err) {
      showToast('Gagal menyimpan tahun pelajaran', 'error', err instanceof Error ? err.message : undefined);
    }
  };

  const handleActivateYear = async (year: AcademicYear) => {
    if (!canManage || !userProfile) return;
    try {
      for (const y of academicYears) {
        if (y.id === year.id) {
          await updateDocument('academic_years', y.id, { isActive: true }, userProfile.uid);
        } else if (y.isActive) {
          await updateDocument('academic_years', y.id, { isActive: false }, userProfile.uid);
        }
      }
      const relatedSems = semesters.filter((s) => s.academicYearId === year.id && s.status !== 'ARCHIVED');
      if (relatedSems.length > 0 && !relatedSems.some((s) => s.isActive)) {
        for (const s of semesters) {
          if (s.id === relatedSems[0].id || s.isActive) {
            await updateDocument(
              'semesters',
              s.id,
              { isActive: s.id === relatedSems[0].id },
              userProfile.uid
            );
          }
        }
      }
      await logAudit({
        userId: userProfile.uid,
        userEmail: userProfile.email,
        userRole: userProfile.role,
        action: 'UPDATE',
        recordType: 'academic_years',
        recordId: year.id,
        summary: `Mengaktifkan Tahun Pelajaran ${year.name}`,
      });
      showToast(`Tahun Pelajaran ${year.name} diaktifkan`, 'success');
    } catch (err) {
      showToast('Gagal mengaktifkan tahun pelajaran', 'error', err instanceof Error ? err.message : undefined);
    }
  };

  const openAddSemester = () => {
    setSemForm({
      academicYearId: academicYears.find((y) => y.isActive)?.id || academicYears[0]?.id || '',
      name: 'Ganjil',
      isActive: false,
    });
    setSemModal(true);
  };

  const handleSaveSemester = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canManage || !userProfile) return;
    if (!semForm.academicYearId) {
      showToast('Pilih Tahun Pelajaran terlebih dahulu', 'error');
      return;
    }
    const duplicate = semesters.find(
      (s) =>
        s.academicYearId === semForm.academicYearId &&
        s.name === semForm.name &&
        s.status !== 'ARCHIVED'
    );
    if (duplicate) {
      showToast(`Semester ${semForm.name} untuk Tahun Pelajaran tersebut sudah ada`, 'error');
      return;
    }
    try {
      if (semForm.isActive) {
        for (const s of semesters.filter((x) => x.isActive)) {
          await updateDocument('semesters', s.id, { isActive: false }, userProfile.uid);
        }
      }
      const id = await createDocument(
        'semesters',
        {
          academicYearId: semForm.academicYearId,
          name: semForm.name,
          isActive: semForm.isActive,
          status: 'ACTIVE',
        },
        userProfile.uid
      );
      await logAudit({
        userId: userProfile.uid,
        userEmail: userProfile.email,
        userRole: userProfile.role,
        action: 'CREATE',
        recordType: 'semesters',
        recordId: id,
        summary: `Menambah Semester ${semForm.name} (${yearMap.get(semForm.academicYearId) || ''})`,
      });
      showToast('Semester berhasil ditambahkan', 'success');
      setSemModal(false);
    } catch (err) {
      showToast('Gagal menyimpan semester', 'error', err instanceof Error ? err.message : undefined);
    }
  };

  const handleActivateSemester = async (sem: Semester) => {
    if (!canManage || !userProfile) return;
    if (sem.status === 'ARCHIVED') {
      showToast('Pulihkan semester terlebih dahulu sebelum mengaktifkannya', 'warning');
      return;
    }
    try {
      for (const s of semesters) {
        if (s.id === sem.id) {
          await updateDocument('semesters', s.id, { isActive: true }, userProfile.uid);
        } else if (s.isActive) {
          await updateDocument('semesters', s.id, { isActive: false }, userProfile.uid);
        }
      }
      await logAudit({
        userId: userProfile.uid,
        userEmail: userProfile.email,
        userRole: userProfile.role,
        action: 'UPDATE',
        recordType: 'semesters',
        recordId: sem.id,
        summary: `Mengaktifkan Semester ${sem.name} (${yearMap.get(sem.academicYearId) || ''})`,
      });
      showToast(`Semester ${sem.name} diaktifkan`, 'success');
    } catch (err) {
      showToast('Gagal mengaktifkan semester', 'error', err instanceof Error ? err.message : undefined);
    }
  };

  const openAddGroup = () => {
    setEditingGroupId(null);
    setGroupForm({
      name: '',
      programCode: 'PAKET_C',
      phaseCode: 'E',
      academicYearId: academicYears.find((y) => y.isActive)?.id || academicYears[0]?.id || '',
      tutorId: '',
      capacity: 25,
      room: '',
    });
    setGroupModal(true);
  };

  const openEditGroup = (g: LearningGroup) => {
    setEditingGroupId(g.id);
    setGroupForm({
      name: g.name,
      programCode: g.programCode,
      phaseCode: g.phaseCode,
      academicYearId: g.academicYearId,
      tutorId: g.tutorId || '',
      capacity: g.capacity || 25,
      room: g.room || '',
    });
    setGroupModal(true);
  };

  const handleSaveGroup = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canManage || !userProfile) return;
    const trimmedName = groupForm.name.trim();
    if (trimmedName.length < 2) {
      showToast('Nama rombongan belajar minimal 2 karakter', 'error');
      return;
    }
    const cap = Number(groupForm.capacity);
    if (Number.isNaN(cap) || cap < 0 || cap > 500) {
      showToast('Kapasitas rombel harus antara 0 hingga 500', 'error');
      return;
    }
    const ayId = groupForm.academicYearId || academicYears[0]?.id || '';
    if (!ayId) {
      showToast('Tahun Pelajaran belum tersedia', 'error');
      return;
    }
    const duplicateGroup = groups.some(
      (g) =>
        g.status === 'ACTIVE' &&
        g.id !== editingGroupId &&
        g.academicYearId === ayId &&
        g.programCode === groupForm.programCode &&
        g.name.trim().toLowerCase() === trimmedName.toLowerCase()
    );
    if (duplicateGroup) {
      showToast(`Rombel "${trimmedName}" sudah terdaftar pada program dan tahun pelajaran ini`, 'error');
      return;
    }
    const tutor = activeStaff.find((s) => s.uid === groupForm.tutorId);
    const payload = {
      name: trimmedName,
      programCode: groupForm.programCode,
      phaseCode: groupForm.phaseCode,
      academicYearId: ayId,
      tutorId: tutor?.uid || '',
      tutorName: tutor?.fullName || '',
      capacity: cap || 25,
      room: groupForm.room.trim(),
      status: 'ACTIVE',
    };
    try {
      if (editingGroupId) {
        await updateDocument('learning_groups', editingGroupId, payload, userProfile.uid);
        await logAudit({
          userId: userProfile.uid,
          userEmail: userProfile.email,
          userRole: userProfile.role,
          action: 'UPDATE',
          recordType: 'learning_groups',
          recordId: editingGroupId,
          summary: `Memperbarui Rombel ${trimmedName}`,
        });
        showToast('Rombongan belajar diperbarui', 'success');
      } else {
        const id = await createDocument('learning_groups', payload, userProfile.uid);
        await logAudit({
          userId: userProfile.uid,
          userEmail: userProfile.email,
          userRole: userProfile.role,
          action: 'CREATE',
          recordType: 'learning_groups',
          recordId: id,
          summary: `Menambahkan Rombel ${trimmedName}`,
        });
        showToast('Rombongan belajar berhasil ditambahkan', 'success');
      }
      setGroupModal(false);
      setEditingGroupId(null);
    } catch (err) {
      showToast('Gagal menyimpan rombel', 'error', err instanceof Error ? err.message : undefined);
    }
  };

  const openAddSubject = () => {
    setEditingSubjectId(null);
    setSubjectForm({
      code: '',
      name: '',
      programCode: 'PAKET_C',
      phaseCode: 'E',
      category: 'Umum',
      skk: 2,
    });
    setSubjectModal(true);
  };

  const openEditSubject = (s: Subject) => {
    setEditingSubjectId(s.id);
    setSubjectForm({
      code: s.code,
      name: s.name,
      programCode: s.programCode,
      phaseCode: s.phaseCode,
      category: s.category,
      skk: s.skk,
    });
    setSubjectModal(true);
  };

  const handleSaveSubject = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canManage || !userProfile) return;
    const trimmedCode = subjectForm.code.trim().toUpperCase();
    const trimmedName = subjectForm.name.trim();
    const skkVal = Number(subjectForm.skk);
    if (!trimmedCode || trimmedName.length < 2) {
      showToast('Kode dan Nama Mata Pelajaran (minimal 2 karakter) wajib diisi', 'error');
      return;
    }
    if (Number.isNaN(skkVal) || skkVal < 0 || skkVal > 100) {
      showToast('Alokasi SKK harus antara 0 hingga 100', 'error');
      return;
    }
    const duplicateCode = subjects.find(
      (s) =>
        s.status === 'ACTIVE' &&
        s.id !== editingSubjectId &&
        s.code.trim().toUpperCase() === trimmedCode &&
        s.programCode === subjectForm.programCode
    );
    if (duplicateCode) {
      showToast(`Kode mapel ${trimmedCode} sudah terdaftar pada program tersebut`, 'error');
      return;
    }
    const payload = {
      code: trimmedCode,
      name: trimmedName,
      programCode: subjectForm.programCode,
      phaseCode: subjectForm.phaseCode,
      category: subjectForm.category,
      skk: skkVal || 0,
      status: 'ACTIVE',
    };
    try {
      if (editingSubjectId) {
        await updateDocument('subjects', editingSubjectId, payload, userProfile.uid);
        await logAudit({
          userId: userProfile.uid,
          userEmail: userProfile.email,
          userRole: userProfile.role,
          action: 'UPDATE',
          recordType: 'subjects',
          recordId: editingSubjectId,
          summary: `Memperbarui mata pelajaran ${trimmedName}`,
        });
        showToast('Mata pelajaran diperbarui', 'success');
      } else {
        const id = await createDocument('subjects', payload, userProfile.uid);
        await logAudit({
          userId: userProfile.uid,
          userEmail: userProfile.email,
          userRole: userProfile.role,
          action: 'CREATE',
          recordType: 'subjects',
          recordId: id,
          summary: `Menambahkan mata pelajaran ${trimmedName}`,
        });
        showToast('Mata pelajaran berhasil ditambahkan', 'success');
      }
      setSubjectModal(false);
      setEditingSubjectId(null);
      setSubjectForm({
        code: '',
        name: '',
        programCode: 'PAKET_C',
        phaseCode: 'E',
        category: 'Umum',
        skk: 2,
      });
    } catch (err) {
      showToast('Gagal menyimpan mata pelajaran', 'error', err instanceof Error ? err.message : undefined);
    }
  };

  const openAddAssignment = () => {
    setEditingAssignId(null);
    setAssignForm({
      academicYearId: academicYears.find((y) => y.isActive)?.id || academicYears[0]?.id || '',
      semesterId: semesters.find((s) => s.isActive)?.id || semesters[0]?.id || '',
      programCode: 'PAKET_C',
      phaseCode: 'E',
      groupId: '',
      subjectId: '',
      teacherId: '',
      skk: 2,
      learningMode: 'TATAP_MUKA',
    });
    setAssignModal(true);
  };

  const openEditAssignment = (a: TeachingAssignment) => {
    setEditingAssignId(a.id);
    setAssignForm({
      academicYearId: a.academicYearId,
      semesterId: a.semesterId,
      programCode: a.programCode,
      phaseCode: a.phaseCode,
      groupId: a.groupId,
      subjectId: a.subjectId,
      teacherId: a.teacherId,
      skk: a.skk,
      learningMode: a.learningMode,
    });
    setAssignModal(true);
  };

  const handleSaveAssignment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canManage || !userProfile) return;
    const ayId = assignForm.academicYearId || academicYears[0]?.id || '';
    const semId = assignForm.semesterId || semesters[0]?.id || '';
    const teacher = activeStaff.find((s) => s.uid === assignForm.teacherId);
    if (!ayId || !semId || !assignForm.groupId || !assignForm.subjectId || !teacher) {
      showToast('Lengkapi seluruh pilihan penugasan mengajar', 'error');
      return;
    }
    const duplicateAssign = assignments.find(
      (a) =>
        a.status === 'ACTIVE' &&
        a.id !== editingAssignId &&
        a.academicYearId === ayId &&
        a.semesterId === semId &&
        a.groupId === assignForm.groupId &&
        a.subjectId === assignForm.subjectId &&
        a.teacherId === teacher.uid
    );
    if (duplicateAssign) {
      showToast('Penugasan mengajar yang sama sudah tercatat pada periode ini', 'error');
      return;
    }
    const payload = {
      academicYearId: ayId,
      semesterId: semId,
      programCode: assignForm.programCode,
      phaseCode: assignForm.phaseCode,
      groupId: assignForm.groupId,
      subjectId: assignForm.subjectId,
      teacherId: teacher.uid,
      teacherName: teacher.fullName,
      skk: Number(assignForm.skk) || 0,
      learningMode: assignForm.learningMode,
      status: 'ACTIVE',
    };
    try {
      if (editingAssignId) {
        await updateDocument('teaching_assignments', editingAssignId, payload, userProfile.uid);
        await logAudit({
          userId: userProfile.uid,
          userEmail: userProfile.email,
          userRole: userProfile.role,
          action: 'UPDATE',
          recordType: 'teaching_assignments',
          recordId: editingAssignId,
          summary: `Memperbarui penugasan ${teacher.fullName} pada ${subjectMap.get(assignForm.subjectId) || assignForm.subjectId}`,
        });
        showToast('Penugasan mengajar diperbarui', 'success');
      } else {
        const id = await createDocument('teaching_assignments', payload, userProfile.uid);
        await createNotification({
          targetUid: teacher.uid,
          targetRole: teacher.role,
          title: 'Penugasan Mengajar Baru',
          message: `Anda ditugaskan mengampu ${subjectMap.get(assignForm.subjectId) || 'Mata Pelajaran'} pada ${groupMap.get(assignForm.groupId) || 'Rombel'}.`,
          type: 'INFO',
          linkModule: 'schedules',
          createdBy: userProfile.uid,
        });
        await logAudit({
          userId: userProfile.uid,
          userEmail: userProfile.email,
          userRole: userProfile.role,
          action: 'CREATE',
          recordType: 'teaching_assignments',
          recordId: id,
          summary: `Penugasan ${teacher.fullName} pada ${subjectMap.get(assignForm.subjectId) || assignForm.subjectId}`,
        });
        showToast('Penugasan mengajar disimpan', 'success');
      }
      setAssignModal(false);
      setEditingAssignId(null);
    } catch (err) {
      showToast('Gagal menyimpan penugasan', 'error', err instanceof Error ? err.message : undefined);
    }
  };

  const openEditProgram = (code: ProgramCode) => {
    const existing = programs.find((p) => p.code === code);
    setProgramForm({
      code,
      name: existing?.name || code.replace('_', ' '),
      description: existing?.description || PROGRAM_LABELS[code],
      status: existing?.status || 'ACTIVE',
    });
    setProgramModal(true);
  };

  const handleSaveProgram = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canManage || !userProfile) return;
    const trimmedName = programForm.name.trim();
    if (trimmedName.length < 2) {
      showToast('Nama program minimal 2 karakter', 'error');
      return;
    }
    const existing = programs.find((p) => p.code === programForm.code);
    const payload = {
      code: programForm.code,
      name: trimmedName,
      description: programForm.description.trim(),
      status: programForm.status,
    };
    try {
      const targetId = existing?.id || programForm.code;
      if (existing) {
        await updateDocument('programs', existing.id, payload, userProfile.uid);
      } else {
        await createDocument('programs', payload, userProfile.uid, targetId);
      }
      await logAudit({
        userId: userProfile.uid,
        userEmail: userProfile.email,
        userRole: userProfile.role,
        action: existing ? 'UPDATE' : 'CREATE',
        recordType: 'programs',
        recordId: targetId,
        summary: `Memperbarui Program ${trimmedName} (${programForm.code})`,
      });
      showToast('Konfigurasi program berhasil disimpan', 'success');
      setProgramModal(false);
    } catch (err) {
      showToast('Gagal menyimpan program', 'error', err instanceof Error ? err.message : undefined);
    }
  };

  const openEditPhase = (programCode: ProgramCode, phCode: PhaseCode) => {
    const existing = phases.find((p) => p.code === phCode);
    setPhaseForm({
      programCode,
      code: phCode,
      name: existing?.name || `Fase ${phCode}`,
      gradeEquivalent: existing?.gradeEquivalent || PHASE_DESCRIPTIONS[phCode],
      status: existing?.status || 'ACTIVE',
    });
    setPhaseModal(true);
  };

  const handleSavePhase = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canManage || !userProfile) return;
    const trimmedName = phaseForm.name.trim();
    if (trimmedName.length < 2) {
      showToast('Nama fase minimal 2 karakter', 'error');
      return;
    }
    const existing = phases.find((p) => p.code === phaseForm.code);
    const payload = {
      programCode: phaseForm.programCode,
      code: phaseForm.code,
      name: trimmedName,
      gradeEquivalent: phaseForm.gradeEquivalent.trim(),
      status: phaseForm.status,
    };
    try {
      const targetId = existing?.id || `PHASE_${phaseForm.code}`;
      if (existing) {
        await updateDocument('phases', existing.id, payload, userProfile.uid);
      } else {
        await createDocument('phases', payload, userProfile.uid, targetId);
      }
      await logAudit({
        userId: userProfile.uid,
        userEmail: userProfile.email,
        userRole: userProfile.role,
        action: existing ? 'UPDATE' : 'CREATE',
        recordType: 'phases',
        recordId: targetId,
        summary: `Memperbarui ${trimmedName} (${phaseForm.programCode.replace('_', ' ')})`,
      });
      showToast('Konfigurasi fase berhasil disimpan', 'success');
      setPhaseModal(false);
    } catch (err) {
      showToast('Gagal menyimpan fase', 'error', err instanceof Error ? err.message : undefined);
    }
  };

  const toggleArchiveItem = async (
    col: string,
    id: string,
    label: string,
    currentStatus: string,
    isActivePeriod = false
  ) => {
    if (!canManage || !userProfile) return;
    if (isActivePeriod && currentStatus !== 'ARCHIVED') {
      showToast('Periode yang sedang aktif tidak dapat diarsipkan', 'warning');
      return;
    }
    const nextStatus = currentStatus === 'ARCHIVED' ? 'ACTIVE' : 'ARCHIVED';
    try {
      await updateDocument(col, id, { status: nextStatus }, userProfile.uid);
      await logAudit({
        userId: userProfile.uid,
        userEmail: userProfile.email,
        userRole: userProfile.role,
        action: nextStatus === 'ARCHIVED' ? 'ARCHIVE' : 'UPDATE',
        recordType: col,
        recordId: id,
        summary: `${nextStatus === 'ARCHIVED' ? 'Mengarsipkan' : 'Memulihkan'} ${label}`,
      });
      showToast(`${label} ${nextStatus === 'ARCHIVED' ? 'diarsipkan' : 'diaktifkan kembali'}`, 'info');
    } catch (err) {
      showToast('Gagal mengubah status data', 'error', err instanceof Error ? err.message : undefined);
    }
  };

  return (
    <div>
      <PageHeader
        title="Struktur Akademik Lembaga"
        description="Konfigurasi Tahun Pelajaran, Semester, Program Paket A/B/C, Fase A–F, Rombongan Belajar, Mata Pelajaran, dan Penugasan."
      />

      {/* Segmented Tabs + Archive Toggle */}
      <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap gap-1 rounded-xl border border-slate-200 bg-slate-100 p-1">
          {[
            { id: 'years', label: 'Tahun Pelajaran & Semester' },
            { id: 'groups', label: 'Rombongan Belajar' },
            { id: 'subjects', label: 'Mata Pelajaran' },
            { id: 'assignments', label: 'Penugasan Mengajar' },
            { id: 'programs', label: 'Program & Fase' },
          ].map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id as AcademicTab)}
              className={`rounded-lg px-3.5 py-2 text-xs font-semibold transition-colors whitespace-nowrap ${
                tab === t.id ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
        {tab !== 'programs' && (
          <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-600 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={showArchived}
              onChange={(e) => setShowArchived(e.target.checked)}
              className="rounded border-slate-300"
            />
            Tampilkan data diarsipkan
          </label>
        )}
      </div>

      {/* TAB 1: Years & Semesters */}
      {tab === 'years' && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <div className="rounded-xl border border-slate-200 bg-white p-6 lg:col-span-7">
            <div className="mb-4 flex items-center justify-between gap-2">
              <h2 className="text-sm font-semibold text-slate-900">Daftar Tahun Pelajaran</h2>
              {canManage && (
                <button
                  type="button"
                  onClick={openAddYear}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#17365D] px-3 py-1.5 text-xs font-semibold text-white"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Tambah Tahun
                </button>
              )}
            </div>
            <div className="divide-y divide-slate-100">
              {visibleYears.length === 0 ? (
                <p className="py-6 text-center text-xs text-slate-500">Belum ada tahun pelajaran.</p>
              ) : (
                visibleYears.map((y) => (
                  <div key={y.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                    <div>
                      <div className="flex items-center gap-2">
                        <p className="text-sm font-semibold text-slate-900">Tahun Pelajaran {y.name}</p>
                        {y.status === 'ARCHIVED' && <StatusText status="ARCHIVED" label="Arsip" />}
                      </div>
                      <p className="text-xs text-slate-500 font-mono">
                        {y.startDate || '-'} s.d. {y.endDate || '-'}
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5">
                      {y.isActive ? (
                        <StatusText status="ACTIVE" label="Aktif" />
                      ) : (
                        canManage &&
                        y.status !== 'ARCHIVED' && (
                          <button
                            type="button"
                            onClick={() => void handleActivateYear(y)}
                            className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                          >
                            Aktifkan
                          </button>
                        )
                      )}
                      {canManage && (
                        <>
                          <button
                            type="button"
                            onClick={() => openEditYear(y)}
                            title="Ubah Tahun Pelajaran"
                            className="rounded-lg border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-100"
                          >
                            <Edit3 className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              void toggleArchiveItem(
                                'academic_years',
                                y.id,
                                `Tahun Pelajaran ${y.name}`,
                                y.status,
                                y.isActive
                              )
                            }
                            title={y.status === 'ARCHIVED' ? 'Pulihkan Tahun Pelajaran' : 'Arsipkan Tahun Pelajaran'}
                            className="rounded-lg border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-100"
                          >
                            {y.status === 'ARCHIVED' ? (
                              <RotateCcw className="h-3.5 w-3.5 text-emerald-700" />
                            ) : (
                              <Archive className="h-3.5 w-3.5" />
                            )}
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-6 lg:col-span-5">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-semibold text-slate-900">Manajemen Semester</h2>
              <div className="flex items-center gap-2">
                <select
                  value={semYearFilter}
                  onChange={(e) => setSemYearFilter(e.target.value)}
                  className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
                >
                  <option value="ALL">Semua TA</option>
                  {academicYears.map((y) => (
                    <option key={y.id} value={y.id}>
                      TA {y.name}
                    </option>
                  ))}
                </select>
                {canManage && (
                  <button
                    type="button"
                    onClick={openAddSemester}
                    className="inline-flex items-center gap-1 rounded-lg bg-[#17365D] px-2.5 py-1.5 text-xs font-semibold text-white"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Tambah
                  </button>
                )}
              </div>
            </div>
            <div className="divide-y divide-slate-100">
              {visibleSemesters.length === 0 ? (
                <p className="py-6 text-center text-xs text-slate-500">Belum ada semester pada filter ini.</p>
              ) : (
                visibleSemesters.map((s) => (
                  <div key={s.id} className="flex items-center justify-between gap-3 py-3">
                    <div>
                      <div className="flex items-center gap-2">
                        <p className="text-sm font-semibold text-slate-900">Semester {s.name}</p>
                        {s.status === 'ARCHIVED' && <StatusText status="ARCHIVED" label="Arsip" />}
                      </div>
                      <p className="text-xs text-slate-500">TA {yearMap.get(s.academicYearId) || '-'}</p>
                    </div>
                    <div className="flex items-center gap-1.5">
                      {s.isActive ? (
                        <StatusText status="ACTIVE" label="Aktif" />
                      ) : (
                        canManage &&
                        s.status !== 'ARCHIVED' && (
                          <button
                            type="button"
                            onClick={() => void handleActivateSemester(s)}
                            className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                          >
                            Aktifkan
                          </button>
                        )
                      )}
                      {canManage && (
                        <button
                          type="button"
                          onClick={() =>
                            void toggleArchiveItem(
                              'semesters',
                              s.id,
                              `Semester ${s.name}`,
                              s.status,
                              s.isActive
                            )
                          }
                          title={s.status === 'ARCHIVED' ? 'Pulihkan Semester' : 'Arsipkan Semester'}
                          className="rounded-lg border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-100"
                        >
                          {s.status === 'ARCHIVED' ? (
                            <RotateCcw className="h-3.5 w-3.5 text-emerald-700" />
                          ) : (
                            <Archive className="h-3.5 w-3.5" />
                          )}
                        </button>
                      )}
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: Learning Groups */}
      {tab === 'groups' && (
        <div>
          <div className="mb-4 flex flex-col gap-3 rounded-xl border border-slate-200 bg-white p-4 lg:flex-row lg:items-center lg:justify-between">
            <div className="grid flex-1 grid-cols-1 gap-2 sm:grid-cols-3">
              <div className="relative">
                <Search className="absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  value={groupSearch}
                  onChange={(e) => setGroupSearch(e.target.value)}
                  placeholder="Cari rombel, pamong, ruang..."
                  className="w-full rounded-lg border border-slate-300 py-1.5 pl-8 pr-3 text-xs"
                />
              </div>
              <select
                value={groupProgFilter}
                onChange={(e) => setGroupProgFilter(e.target.value)}
                className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs"
              >
                <option value="ALL">Semua Program</option>
                <option value="PAKET_A">Paket A</option>
                <option value="PAKET_B">Paket B</option>
                <option value="PAKET_C">Paket C</option>
              </select>
              <select
                value={groupYearFilter}
                onChange={(e) => setGroupYearFilter(e.target.value)}
                className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs"
              >
                <option value="ALL">Semua Tahun Pelajaran</option>
                {academicYears.map((y) => (
                  <option key={y.id} value={y.id}>
                    TA {y.name}
                  </option>
                ))}
              </select>
            </div>
            {canManage && (
              <button
                type="button"
                onClick={openAddGroup}
                className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#17365D] px-4 py-2 text-xs font-semibold text-white"
              >
                <Plus className="h-4 w-4" />
                Tambah Rombel
              </button>
            )}
          </div>
          {visibleGroups.length === 0 ? (
            <EmptyState
              title="Tidak ada rombongan belajar ditemukan"
              description="Buat rombongan belajar / pokjar atau sesuaikan filter pencarian Anda."
              icon={<Layers className="h-6 w-6" />}
            />
          ) : (
            <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-slate-200 bg-slate-50 text-slate-600">
                    <tr>
                      <th className="px-5 py-3 font-semibold">Nama Rombel</th>
                      <th className="px-4 py-3 font-semibold">Program & Fase</th>
                      <th className="px-4 py-3 font-semibold">Tahun Pelajaran</th>
                      <th className="px-4 py-3 font-semibold">Wali / Pamong</th>
                      <th className="px-4 py-3 font-semibold">Ruang / Kapasitas</th>
                      {showArchived && <th className="px-4 py-3 font-semibold">Status</th>}
                      {canManage && <th className="px-5 py-3 text-right font-semibold">Aksi</th>}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {visibleGroups.map((g) => (
                      <tr key={g.id} className="hover:bg-slate-50">
                        <td className="px-5 py-3 font-semibold text-slate-900">{g.name}</td>
                        <td className="px-4 py-3 text-slate-700">
                          {g.programCode.replace('_', ' ')} · Fase {g.phaseCode}
                        </td>
                        <td className="px-4 py-3 text-slate-600">{yearMap.get(g.academicYearId) || '-'}</td>
                        <td className="px-4 py-3 text-slate-600">{g.tutorName || '-'}</td>
                        <td className="px-4 py-3 text-slate-600 tabular-nums">
                          {g.room || '-'} · Maks {g.capacity || 25}
                        </td>
                        {showArchived && (
                          <td className="px-4 py-3">
                            <StatusText status={g.status} label={g.status === 'ACTIVE' ? 'Aktif' : 'Arsip'} />
                          </td>
                        )}
                        {canManage && (
                          <td className="px-5 py-3 text-right">
                            <div className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => openEditGroup(g)}
                                className="rounded-lg border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-100"
                                title="Ubah rombel"
                              >
                                <Edit3 className="h-3.5 w-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => void toggleArchiveItem('learning_groups', g.id, g.name, g.status)}
                                className="rounded-lg border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-100"
                                title={g.status === 'ARCHIVED' ? 'Pulihkan rombel' : 'Arsipkan rombel'}
                              >
                                {g.status === 'ARCHIVED' ? (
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
        </div>
      )}

      {/* TAB 3: Subjects */}
      {tab === 'subjects' && (
        <div>
          <div className="mb-4 flex flex-col gap-3 rounded-xl border border-slate-200 bg-white p-4 lg:flex-row lg:items-center lg:justify-between">
            <div className="grid flex-1 grid-cols-1 gap-2 sm:grid-cols-3">
              <div className="relative">
                <Search className="absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  value={subjectSearch}
                  onChange={(e) => setSubjectSearch(e.target.value)}
                  placeholder="Cari kode atau nama mapel..."
                  className="w-full rounded-lg border border-slate-300 py-1.5 pl-8 pr-3 text-xs"
                />
              </div>
              <select
                value={subjectProgFilter}
                onChange={(e) => setSubjectProgFilter(e.target.value)}
                className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs"
              >
                <option value="ALL">Semua Program</option>
                <option value="PAKET_A">Paket A</option>
                <option value="PAKET_B">Paket B</option>
                <option value="PAKET_C">Paket C</option>
              </select>
              <select
                value={subjectCatFilter}
                onChange={(e) => setSubjectCatFilter(e.target.value)}
                className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs"
              >
                <option value="ALL">Semua Kelompok Muatan</option>
                <option value="Umum">Kelompok Umum</option>
                <option value="Pemberdayaan">Pemberdayaan</option>
                <option value="Keterampilan">Keterampilan / Vokasi</option>
                <option value="Muatan Lokal">Muatan Lokal</option>
              </select>
            </div>
            {canManage && (
              <button
                type="button"
                onClick={openAddSubject}
                className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#17365D] px-4 py-2 text-xs font-semibold text-white"
              >
                <Plus className="h-4 w-4" />
                Tambah Mata Pelajaran
              </button>
            )}
          </div>
          {visibleSubjects.length === 0 ? (
            <EmptyState
              title="Tidak ada mata pelajaran ditemukan"
              description="Tambahkan mata pelajaran sesuai struktur kelompok Umum, Pemberdayaan, Keterampilan, atau Muatan Lokal."
            />
          ) : (
            <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-slate-200 bg-slate-50 text-slate-600">
                    <tr>
                      <th className="px-5 py-3 font-semibold">Kode</th>
                      <th className="px-4 py-3 font-semibold">Nama Mata Pelajaran</th>
                      <th className="px-4 py-3 font-semibold">Program & Fase</th>
                      <th className="px-4 py-3 font-semibold">Kelompok Muatan</th>
                      <th className="px-4 py-3 font-semibold">SKK</th>
                      {showArchived && <th className="px-4 py-3 font-semibold">Status</th>}
                      {canManage && <th className="px-5 py-3 text-right font-semibold">Aksi</th>}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {visibleSubjects.map((s) => (
                      <tr key={s.id} className="hover:bg-slate-50">
                        <td className="px-5 py-3 font-mono font-semibold text-slate-800">{s.code}</td>
                        <td className="px-4 py-3 font-medium text-slate-900">{s.name}</td>
                        <td className="px-4 py-3 text-slate-600">
                          {s.programCode.replace('_', ' ')} · Fase {s.phaseCode}
                        </td>
                        <td className="px-4 py-3 text-slate-600">{s.category}</td>
                        <td className="px-4 py-3 font-mono tabular-nums text-slate-800">{s.skk} SKK</td>
                        {showArchived && (
                          <td className="px-4 py-3">
                            <StatusText status={s.status} label={s.status === 'ACTIVE' ? 'Aktif' : 'Arsip'} />
                          </td>
                        )}
                        {canManage && (
                          <td className="px-5 py-3 text-right">
                            <div className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => openEditSubject(s)}
                                className="rounded-lg border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-100"
                                title="Ubah mata pelajaran"
                              >
                                <Edit3 className="h-3.5 w-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => void toggleArchiveItem('subjects', s.id, s.name, s.status)}
                                className="rounded-lg border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-100"
                                title={s.status === 'ARCHIVED' ? 'Pulihkan mapel' : 'Arsipkan mapel'}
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
        </div>
      )}

      {/* TAB 4: Teaching Assignments */}
      {tab === 'assignments' && (
        <div>
          <div className="mb-4 flex flex-col gap-3 rounded-xl border border-slate-200 bg-white p-4 lg:flex-row lg:items-center lg:justify-between">
            <div className="grid flex-1 grid-cols-1 gap-2 sm:grid-cols-4">
              <div className="relative">
                <Search className="absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  value={assignSearch}
                  onChange={(e) => setAssignSearch(e.target.value)}
                  placeholder="Cari pendidik, mapel, rombel..."
                  className="w-full rounded-lg border border-slate-300 py-1.5 pl-8 pr-3 text-xs"
                />
              </div>
              <select
                value={assignYearFilter}
                onChange={(e) => setAssignYearFilter(e.target.value)}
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
                value={assignProgFilter}
                onChange={(e) => setAssignProgFilter(e.target.value)}
                className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs"
              >
                <option value="ALL">Semua Program</option>
                <option value="PAKET_A">Paket A</option>
                <option value="PAKET_B">Paket B</option>
                <option value="PAKET_C">Paket C</option>
              </select>
              <select
                value={assignTeacherFilter}
                onChange={(e) => setAssignTeacherFilter(e.target.value)}
                className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs"
              >
                <option value="ALL">Semua Pendidik</option>
                {activeStaff.map((s) => (
                  <option key={s.uid} value={s.uid}>
                    {s.fullName}
                  </option>
                ))}
              </select>
            </div>
            {canManage && (
              <button
                type="button"
                onClick={openAddAssignment}
                className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#17365D] px-4 py-2 text-xs font-semibold text-white"
              >
                <Plus className="h-4 w-4" />
                Tambah Penugasan Mengajar
              </button>
            )}
          </div>
          {visibleAssignments.length === 0 ? (
            <EmptyState
              title="Tidak ada penugasan mengajar ditemukan"
              description="Tetapkan guru atau pamong belajar untuk setiap mata pelajaran dan rombongan belajar."
            />
          ) : (
            <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-slate-200 bg-slate-50 text-slate-600">
                    <tr>
                      <th className="px-5 py-3 font-semibold">Pendidik / Pamong</th>
                      <th className="px-4 py-3 font-semibold">Mata Pelajaran</th>
                      <th className="px-4 py-3 font-semibold">Rombel</th>
                      <th className="px-4 py-3 font-semibold">Moda & SKK</th>
                      <th className="px-4 py-3 font-semibold">Periode</th>
                      {showArchived && <th className="px-4 py-3 font-semibold">Status</th>}
                      {canManage && <th className="px-5 py-3 text-right font-semibold">Aksi</th>}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {visibleAssignments.map((a) => (
                      <tr key={a.id} className="hover:bg-slate-50">
                        <td className="px-5 py-3 font-semibold text-slate-900">{a.teacherName}</td>
                        <td className="px-4 py-3 text-slate-800">{subjectMap.get(a.subjectId) || a.subjectId}</td>
                        <td className="px-4 py-3 text-slate-600">
                          {groupMap.get(a.groupId) || a.groupId} ({a.programCode.replace('_', ' ')} · Fase {a.phaseCode})
                        </td>
                        <td className="px-4 py-3 text-slate-600">
                          {LEARNING_MODE_LABELS[a.learningMode]} · {a.skk} SKK
                        </td>
                        <td className="px-4 py-3 text-slate-500">
                          {yearMap.get(a.academicYearId) || '-'} / {semMap.get(a.semesterId) || '-'}
                        </td>
                        {showArchived && (
                          <td className="px-4 py-3">
                            <StatusText status={a.status} label={a.status === 'ACTIVE' ? 'Aktif' : 'Arsip'} />
                          </td>
                        )}
                        {canManage && (
                          <td className="px-5 py-3 text-right">
                            <div className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => openEditAssignment(a)}
                                className="rounded-lg border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-100"
                                title="Ubah penugasan"
                              >
                                <Edit3 className="h-3.5 w-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  void toggleArchiveItem('teaching_assignments', a.id, 'Penugasan', a.status)
                                }
                                className="rounded-lg border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-100"
                                title={a.status === 'ARCHIVED' ? 'Pulihkan penugasan' : 'Arsipkan penugasan'}
                              >
                                {a.status === 'ARCHIVED' ? (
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
        </div>
      )}

      {/* TAB 5: Programs & Phases */}
      {tab === 'programs' && (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          {(['PAKET_A', 'PAKET_B', 'PAKET_C'] as ProgramCode[]).map((code) => {
            const prog = programs.find((p) => p.code === code);
            const progPhases = phases.filter((ph) => ph.programCode === code);
            const progStatus = prog?.status || 'ACTIVE';
            return (
              <div key={code} className="rounded-xl border border-slate-200 bg-white p-5">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-2">
                      <h3 className="font-display text-base font-semibold text-slate-900">
                        {prog?.name || code.replace('_', ' ')}
                      </h3>
                      <StatusText
                        status={progStatus}
                        label={progStatus === 'ACTIVE' ? 'Aktif' : 'Nonaktif'}
                      />
                    </div>
                    <p className="mt-1 text-xs text-slate-600">{prog?.description || PROGRAM_LABELS[code]}</p>
                  </div>
                  <div className="flex items-center gap-1">
                    {progStatus === 'ACTIVE' && <CheckCircle2 className="h-4 w-4 text-emerald-600" />}
                    {canManage && (
                      <button
                        type="button"
                        onClick={() => openEditProgram(code)}
                        title="Ubah deskripsi & status program"
                        className="rounded-lg border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-100"
                      >
                        <Edit3 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                </div>
                <div className="mt-4 space-y-2 border-t border-slate-100 pt-3">
                  <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">
                    Struktur Fase Pendidikan
                  </p>
                  {PROGRAM_PHASES[code].map((phCode) => {
                    const found = progPhases.find((p) => p.code === phCode);
                    const phStatus = found?.status || 'ACTIVE';
                    return (
                      <div
                        key={phCode}
                        className="flex items-center justify-between gap-2 rounded-lg border border-slate-100 bg-slate-50/70 px-3 py-2 text-xs"
                      >
                        <div>
                          <div className="flex items-center gap-2">
                            <span className="font-semibold text-slate-800">{found?.name || `Fase ${phCode}`}</span>
                            {phStatus === 'ARCHIVED' && <StatusText status="ARCHIVED" label="Arsip" />}
                          </div>
                          <p className="text-[11px] text-slate-500">
                            {found?.gradeEquivalent || PHASE_DESCRIPTIONS[phCode]}
                          </p>
                        </div>
                        {canManage && (
                          <button
                            type="button"
                            onClick={() => openEditPhase(code, phCode)}
                            title={`Ubah Fase ${phCode}`}
                            className="rounded-lg border border-slate-200 bg-white p-1 text-slate-600 hover:bg-slate-100"
                          >
                            <Edit3 className="h-3 w-3" />
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Modal Add / Edit Year */}
      <Modal
        open={yearModal}
        onClose={() => {
          setYearModal(false);
          setEditingYearId(null);
        }}
        title={editingYearId ? 'Ubah Tahun Pelajaran' : 'Tambah Tahun Pelajaran'}
      >
        <form onSubmit={handleSaveYear} className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-slate-700">Tahun Pelajaran *</label>
            <input
              type="text"
              required
              placeholder="Contoh: 2026/2027"
              value={yearForm.name}
              onChange={(e) => setYearForm({ ...yearForm, name: e.target.value })}
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700">Tanggal Mulai</label>
              <input
                type="date"
                value={yearForm.startDate}
                onChange={(e) => setYearForm({ ...yearForm, startDate: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700">Tanggal Selesai</label>
              <input
                type="date"
                value={yearForm.endDate}
                onChange={(e) => setYearForm({ ...yearForm, endDate: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
          </div>
          <label className="inline-flex items-center gap-2 text-xs text-slate-700">
            <input
              type="checkbox"
              checked={yearForm.isActive}
              onChange={(e) => setYearForm({ ...yearForm, isActive: e.target.checked })}
            />
            Tetapkan sebagai Tahun Pelajaran aktif
          </label>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => {
                setYearModal(false);
                setEditingYearId(null);
              }}
              className="rounded-lg border border-slate-200 px-4 py-2 text-sm"
            >
              Batal
            </button>
            <button type="submit" className="rounded-lg bg-[#17365D] px-4 py-2 text-sm font-semibold text-white">
              {editingYearId ? 'Simpan Perubahan' : 'Simpan'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Modal Add Semester */}
      <Modal
        open={semModal}
        onClose={() => setSemModal(false)}
        title="Tambah Semester"
      >
        <form onSubmit={handleSaveSemester} className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-slate-700">Tahun Pelajaran *</label>
            <select
              required
              value={semForm.academicYearId}
              onChange={(e) => setSemForm({ ...semForm, academicYearId: e.target.value })}
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            >
              <option value="">-- Pilih Tahun Pelajaran --</option>
              {academicYears
                .filter((y) => y.status !== 'ARCHIVED')
                .map((y) => (
                  <option key={y.id} value={y.id}>
                    Tahun Pelajaran {y.name}
                  </option>
                ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700">Semester *</label>
            <select
              value={semForm.name}
              onChange={(e) => setSemForm({ ...semForm, name: e.target.value as 'Ganjil' | 'Genap' })}
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            >
              <option value="Ganjil">Ganjil</option>
              <option value="Genap">Genap</option>
            </select>
          </div>
          <label className="inline-flex items-center gap-2 text-xs text-slate-700">
            <input
              type="checkbox"
              checked={semForm.isActive}
              onChange={(e) => setSemForm({ ...semForm, isActive: e.target.checked })}
            />
            Tetapkan sebagai Semester aktif
          </label>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setSemModal(false)}
              className="rounded-lg border border-slate-200 px-4 py-2 text-sm"
            >
              Batal
            </button>
            <button type="submit" className="rounded-lg bg-[#17365D] px-4 py-2 text-sm font-semibold text-white">
              Simpan Semester
            </button>
          </div>
        </form>
      </Modal>

      {/* Modal Add / Edit Group */}
      <Modal
        open={groupModal}
        onClose={() => {
          setGroupModal(false);
          setEditingGroupId(null);
        }}
        title={editingGroupId ? 'Ubah Rombongan Belajar' : 'Tambah Rombongan Belajar'}
      >
        <form onSubmit={handleSaveGroup} className="space-y-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-slate-700">Nama Rombel / Pokjar *</label>
              <input
                type="text"
                required
                placeholder="Contoh: Paket C Kelas X - Pokjar Ratahan"
                value={groupForm.name}
                onChange={(e) => setGroupForm({ ...groupForm, name: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700">Program *</label>
              <select
                value={groupForm.programCode}
                onChange={(e) => {
                  const prog = e.target.value as ProgramCode;
                  setGroupForm({ ...groupForm, programCode: prog, phaseCode: PROGRAM_PHASES[prog][0] });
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
                value={groupForm.phaseCode}
                onChange={(e) => setGroupForm({ ...groupForm, phaseCode: e.target.value as PhaseCode })}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              >
                {PROGRAM_PHASES[groupForm.programCode].map((ph) => (
                  <option key={ph} value={ph}>
                    Fase {ph}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700">Tahun Pelajaran *</label>
              <select
                value={groupForm.academicYearId}
                onChange={(e) => setGroupForm({ ...groupForm, academicYearId: e.target.value })}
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
              <label className="block text-xs font-medium text-slate-700">Wali Rombel / Pamong</label>
              <select
                value={groupForm.tutorId}
                onChange={(e) => setGroupForm({ ...groupForm, tutorId: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              >
                <option value="">-- Pilih Pamong/Pendidik --</option>
                {activeStaff.map((s) => (
                  <option key={s.uid} value={s.uid}>
                    {s.fullName}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700">Ruang / Lokasi Belajar</label>
              <input
                type="text"
                value={groupForm.room}
                onChange={(e) => setGroupForm({ ...groupForm, room: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700">Kapasitas Maksimal</label>
              <input
                type="number"
                min={0}
                max={500}
                value={groupForm.capacity}
                onChange={(e) => setGroupForm({ ...groupForm, capacity: Number(e.target.value) })}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setGroupModal(false)}
              className="rounded-lg border border-slate-200 px-4 py-2 text-sm"
            >
              Batal
            </button>
            <button type="submit" className="rounded-lg bg-[#17365D] px-4 py-2 text-sm font-semibold text-white">
              Simpan Rombel
            </button>
          </div>
        </form>
      </Modal>

      {/* Modal Add / Edit Subject */}
      <Modal
        open={subjectModal}
        onClose={() => {
          setSubjectModal(false);
          setEditingSubjectId(null);
        }}
        title={editingSubjectId ? 'Ubah Mata Pelajaran' : 'Tambah Mata Pelajaran'}
      >
        <form onSubmit={handleSaveSubject} className="space-y-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-medium text-slate-700">Kode Mapel *</label>
              <input
                type="text"
                required
                placeholder="Contoh: BIN-C-E"
                value={subjectForm.code}
                onChange={(e) => setSubjectForm({ ...subjectForm, code: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700">Nama Mata Pelajaran *</label>
              <input
                type="text"
                required
                placeholder="Contoh: Bahasa Indonesia"
                value={subjectForm.name}
                onChange={(e) => setSubjectForm({ ...subjectForm, name: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700">Program *</label>
              <select
                value={subjectForm.programCode}
                onChange={(e) => {
                  const prog = e.target.value as ProgramCode;
                  setSubjectForm({ ...subjectForm, programCode: prog, phaseCode: PROGRAM_PHASES[prog][0] });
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
                value={subjectForm.phaseCode}
                onChange={(e) => setSubjectForm({ ...subjectForm, phaseCode: e.target.value as PhaseCode })}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              >
                {PROGRAM_PHASES[subjectForm.programCode].map((ph) => (
                  <option key={ph} value={ph}>
                    Fase {ph}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700">Kelompok Muatan *</label>
              <select
                value={subjectForm.category}
                onChange={(e) =>
                  setSubjectForm({ ...subjectForm, category: e.target.value as Subject['category'] })
                }
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              >
                <option value="Umum">Kelompok Umum</option>
                <option value="Pemberdayaan">Pemberdayaan</option>
                <option value="Keterampilan">Keterampilan / Vokasi</option>
                <option value="Muatan Lokal">Muatan Lokal</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700">Alokasi SKK</label>
              <input
                type="number"
                min={0}
                max={100}
                value={subjectForm.skk}
                onChange={(e) => setSubjectForm({ ...subjectForm, skk: Number(e.target.value) })}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm"
              />
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setSubjectModal(false)}
              className="rounded-lg border border-slate-200 px-4 py-2 text-sm"
            >
              Batal
            </button>
            <button type="submit" className="rounded-lg bg-[#17365D] px-4 py-2 text-sm font-semibold text-white">
              Simpan Mapel
            </button>
          </div>
        </form>
      </Modal>

      {/* Modal Add / Edit Teaching Assignment */}
      <Modal
        open={assignModal}
        onClose={() => {
          setAssignModal(false);
          setEditingAssignId(null);
        }}
        title={editingAssignId ? 'Ubah Penugasan Mengajar' : 'Tambah Penugasan Mengajar'}
      >
        <form onSubmit={handleSaveAssignment} className="space-y-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-medium text-slate-700">Tahun Pelajaran *</label>
              <select
                value={assignForm.academicYearId}
                onChange={(e) => {
                  const nextYearId = e.target.value;
                  const matchingSems = semesters.filter(
                    (s) => s.status !== 'ARCHIVED' && s.academicYearId === nextYearId
                  );
                  const nextSemId =
                    matchingSems.find((s) => s.isActive)?.id || matchingSems[0]?.id || '';
                  setAssignForm({ ...assignForm, academicYearId: nextYearId, semesterId: nextSemId });
                }}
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
              <label className="block text-xs font-medium text-slate-700">Semester *</label>
              <select
                value={assignForm.semesterId}
                onChange={(e) => setAssignForm({ ...assignForm, semesterId: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              >
                {semesters
                  .filter(
                    (s) =>
                      s.status !== 'ARCHIVED' &&
                      (!assignForm.academicYearId || s.academicYearId === assignForm.academicYearId)
                  )
                  .map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name} ({yearMap.get(s.academicYearId) || ''})
                    </option>
                  ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700">Rombongan Belajar *</label>
              <select
                required
                value={assignForm.groupId}
                onChange={(e) => {
                  const grp = groups.find((g) => g.id === e.target.value);
                  setAssignForm({
                    ...assignForm,
                    groupId: e.target.value,
                    programCode: grp?.programCode || assignForm.programCode,
                    phaseCode: grp?.phaseCode || assignForm.phaseCode,
                  });
                }}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              >
                <option value="">-- Pilih Rombel --</option>
                {groups
                  .filter((g) => g.status === 'ACTIVE')
                  .map((g) => (
                    <option key={g.id} value={g.id}>
                      {g.name} ({g.programCode.replace('_', ' ')} Fase {g.phaseCode})
                    </option>
                  ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700">Mata Pelajaran *</label>
              <select
                required
                value={assignForm.subjectId}
                onChange={(e) => {
                  const sub = subjects.find((s) => s.id === e.target.value);
                  setAssignForm({
                    ...assignForm,
                    subjectId: e.target.value,
                    skk: sub?.skk ?? assignForm.skk,
                  });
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
            <div>
              <label className="block text-xs font-medium text-slate-700">Pendidik / Pamong *</label>
              <select
                required
                value={assignForm.teacherId}
                onChange={(e) => setAssignForm({ ...assignForm, teacherId: e.target.value })}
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
              <label className="block text-xs font-medium text-slate-700">Moda Pembelajaran *</label>
              <select
                value={assignForm.learningMode}
                onChange={(e) => setAssignForm({ ...assignForm, learningMode: e.target.value as LearningMode })}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              >
                {Object.entries(LEARNING_MODE_LABELS).map(([k, lbl]) => (
                  <option key={k} value={k}>
                    {lbl}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setAssignModal(false)}
              className="rounded-lg border border-slate-200 px-4 py-2 text-sm"
            >
              Batal
            </button>
            <button type="submit" className="rounded-lg bg-[#17365D] px-4 py-2 text-sm font-semibold text-white">
              Simpan Penugasan
            </button>
          </div>
        </form>
      </Modal>

      {/* Modal Edit Program (Paket A / B / C) */}
      <Modal
        open={programModal}
        onClose={() => setProgramModal(false)}
        title={`Konfigurasi Program ${programForm.code.replace('_', ' ')}`}
      >
        <form onSubmit={handleSaveProgram} className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-slate-700">Nama Program *</label>
            <input
              type="text"
              required
              value={programForm.name}
              onChange={(e) => setProgramForm({ ...programForm, name: e.target.value })}
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700">Deskripsi Program Kesetaraan</label>
            <textarea
              rows={3}
              value={programForm.description}
              onChange={(e) => setProgramForm({ ...programForm, description: e.target.value })}
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700">Status Penyelenggaraan</label>
            <select
              value={programForm.status}
              onChange={(e) => setProgramForm({ ...programForm, status: e.target.value as 'ACTIVE' | 'ARCHIVED' })}
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            >
              <option value="ACTIVE">Aktif Diselenggarakan</option>
              <option value="ARCHIVED">Nonaktif / Arsip</option>
            </select>
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setProgramModal(false)}
              className="rounded-lg border border-slate-200 px-4 py-2 text-sm"
            >
              Batal
            </button>
            <button type="submit" className="rounded-lg bg-[#17365D] px-4 py-2 text-sm font-semibold text-white">
              Simpan Program
            </button>
          </div>
        </form>
      </Modal>

      {/* Modal Edit Phase (Fase A - F) */}
      <Modal
        open={phaseModal}
        onClose={() => setPhaseModal(false)}
        title={`Konfigurasi Fase ${phaseForm.code} (${phaseForm.programCode.replace('_', ' ')})`}
      >
        <form onSubmit={handleSavePhase} className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-slate-700">Nama Fase *</label>
            <input
              type="text"
              required
              value={phaseForm.name}
              onChange={(e) => setPhaseForm({ ...phaseForm, name: e.target.value })}
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700">Kesetaraan Tingkatan / Kelas</label>
            <input
              type="text"
              placeholder="Contoh: Setara Kelas X SMA"
              value={phaseForm.gradeEquivalent}
              onChange={(e) => setPhaseForm({ ...phaseForm, gradeEquivalent: e.target.value })}
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700">Status Fase</label>
            <select
              value={phaseForm.status}
              onChange={(e) => setPhaseForm({ ...phaseForm, status: e.target.value as 'ACTIVE' | 'ARCHIVED' })}
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            >
              <option value="ACTIVE">Aktif</option>
              <option value="ARCHIVED">Arsip</option>
            </select>
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setPhaseModal(false)}
              className="rounded-lg border border-slate-200 px-4 py-2 text-sm"
            >
              Batal
            </button>
            <button type="submit" className="rounded-lg bg-[#17365D] px-4 py-2 text-sm font-semibold text-white">
              Simpan Fase
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
