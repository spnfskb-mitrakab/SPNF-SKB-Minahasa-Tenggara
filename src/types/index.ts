export type UserRole =
  | 'SUPER_ADMIN'
  | 'HEAD_OF_INSTITUTION'
  | 'ACADEMIC_ADMIN'
  | 'LEARNING_TUTOR'
  | 'TEACHER';

export type ProgramCode = 'PAKET_A' | 'PAKET_B' | 'PAKET_C';
export type PhaseCode = 'A' | 'B' | 'C' | 'D' | 'E' | 'F';
export type LearningMode = 'TATAP_MUKA' | 'TUTORIAL' | 'MANDIRI';
export type DocumentWorkflowStatus = 'DRAFT' | 'SUBMITTED' | 'REVISION' | 'APPROVED' | 'ARCHIVED';
export type AttendanceStatus = 'PRESENT' | 'SICK' | 'PERMISSION' | 'ABSENT' | 'OTHER';
export type AssessmentCategory = 'DIAGNOSTIC' | 'FORMATIVE' | 'SUMMATIVE' | 'END_OF_SEMESTER';
export type ScoringType = 'NUMERIC' | 'RUBRIC' | 'DESCRIPTIVE';
export type QuestionType = 'MULTIPLE_CHOICE' | 'SHORT_ANSWER' | 'ESSAY' | 'PRACTICE';
export type QuestionDifficulty = 'EASY' | 'MEDIUM' | 'HARD';
export type DayOfWeek = 'Senin' | 'Selasa' | 'Rabu' | 'Kamis' | 'Jumat' | 'Sabtu';
export type CalendarCategory =
  | 'AWAL_SEMESTER'
  | 'PEMBELAJARAN'
  | 'ASESMEN'
  | 'LIBUR_SEKOLAH'
  | 'LIBUR_NASIONAL'
  | 'KEGIATAN_LEMBAGA'
  | 'UJIAN'
  | 'PEMBAGIAN_RAPOR'
  | 'LAINNYA';

export type ModuleKey =
  | 'dashboard'
  | 'institution'
  | 'users'
  | 'students'
  | 'academics'
  | 'curriculum'
  | 'schedules'
  | 'calendar'
  | 'lesson-plans'
  | 'journals'
  | 'attendance'
  | 'assessments'
  | 'reports'
  | 'head-dashboard'
  | 'ai-assistant'
  | 'audit-logs'
  | 'profile';

export const BOOTSTRAP_SUPER_ADMIN_EMAIL = 'spnfskbmitra25@gmail.com';
export const INTERNAL_AUTH_DOMAIN = 'simpel.skbmitra.id';

export function normalizeUsername(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9._-]/g, '');
}

export function usernameToAuthEmail(usernameOrEmail: string): string {
  const trimmed = usernameOrEmail.trim().toLowerCase();
  if (trimmed.includes('@')) return trimmed;
  return `${normalizeUsername(trimmed)}@${INTERNAL_AUTH_DOMAIN}`;
}

export interface InstitutionalAccountPreset {
  key: string;
  username: string;
  fullName: string;
  role: UserRole;
  employmentStatus: string;
  scopeDescription: string;
}

export const INSTITUTIONAL_ACCOUNT_PRESETS: InstitutionalAccountPreset[] = [
  {
    key: 'super_admin',
    username: 'superadmin',
    fullName: 'Super Administrator SKB',
    role: 'SUPER_ADMIN',
    employmentStatus: 'Administrator Sistem',
    scopeDescription: 'Akses penuh manajemen akun, peran RBAC, profil lembaga, akademik, laporan, dan log audit.',
  },
  {
    key: 'kepala_skb',
    username: 'kepalaskb',
    fullName: 'Kepala SPNF SKB Minahasa Tenggara',
    role: 'HEAD_OF_INSTITUTION',
    employmentStatus: 'Kepala Satuan Pendidikan',
    scopeDescription: 'Dasbor Kepala SKB, pemantauan kinerja, persetujuan RPP/Jurnal/Presensi/Rapor, dan laporan lembaga.',
  },
  {
    key: 'pamong_1',
    username: 'pamong1',
    fullName: 'Pamong Belajar 1 (Paket A)',
    role: 'LEARNING_TUTOR',
    employmentStatus: 'Pamong Belajar',
    scopeDescription: 'Pengelolaan RPP/Modul Ajar, Jurnal Mengajar, Presensi, Asesmen, Rapor, dan Asisten AI.',
  },
  {
    key: 'pamong_2',
    username: 'pamong2',
    fullName: 'Pamong Belajar 2 (Paket B)',
    role: 'LEARNING_TUTOR',
    employmentStatus: 'Pamong Belajar',
    scopeDescription: 'Pengelolaan RPP/Modul Ajar, Jurnal Mengajar, Presensi, Asesmen, Rapor, dan Asisten AI.',
  },
  {
    key: 'pamong_3',
    username: 'pamong3',
    fullName: 'Pamong Belajar 3 (Paket C)',
    role: 'LEARNING_TUTOR',
    employmentStatus: 'Pamong Belajar',
    scopeDescription: 'Pengelolaan RPP/Modul Ajar, Jurnal Mengajar, Presensi, Asesmen, Rapor, dan Asisten AI.',
  },
  {
    key: 'pamong_4',
    username: 'pamong4',
    fullName: 'Pamong Belajar 4 (Vokasi & Pemberdayaan)',
    role: 'LEARNING_TUTOR',
    employmentStatus: 'Pamong Belajar',
    scopeDescription: 'Pengelolaan RPP/Modul Ajar, Jurnal Mengajar, Presensi, Asesmen, Rapor, dan Asisten AI.',
  },
  {
    key: 'guru_1',
    username: 'guru1',
    fullName: 'Guru / Tutor 1 (Mata Pelajaran Umum)',
    role: 'TEACHER',
    employmentStatus: 'Guru / Tutor',
    scopeDescription: 'Penyusunan RPP, Jurnal Mengajar harian, Presensi siswa, input asesmen/nilai, dan Rapor.',
  },
  {
    key: 'guru_2',
    username: 'guru2',
    fullName: 'Guru / Tutor 2 (Keterampilan & Muatan Lokal)',
    role: 'TEACHER',
    employmentStatus: 'Guru / Tutor',
    scopeDescription: 'Penyusunan RPP, Jurnal Mengajar harian, Presensi siswa, input asesmen/nilai, dan Rapor.',
  },
];

export const ROLE_LABELS: Record<UserRole, string> = {
  SUPER_ADMIN: 'Super Administrator',
  HEAD_OF_INSTITUTION: 'Kepala SPNF SKB',
  ACADEMIC_ADMIN: 'Admin Akademik',
  LEARNING_TUTOR: 'Pamong Belajar',
  TEACHER: 'Pendidik / Guru',
};

export const PROGRAM_LABELS: Record<ProgramCode, string> = {
  PAKET_A: 'Paket A (Setara SD/MI)',
  PAKET_B: 'Paket B (Setara SMP/MTs)',
  PAKET_C: 'Paket C (Setara SMA/MA)',
};

export const PROGRAM_PHASES: Record<ProgramCode, PhaseCode[]> = {
  PAKET_A: ['A', 'B', 'C'],
  PAKET_B: ['D'],
  PAKET_C: ['E', 'F'],
};

export const PHASE_DESCRIPTIONS: Record<PhaseCode, string> = {
  A: 'Fase A (Kelas I–II Paket A)',
  B: 'Fase B (Kelas III–IV Paket A)',
  C: 'Fase C (Kelas V–VI Paket A)',
  D: 'Fase D (Kelas VII–IX Paket B)',
  E: 'Fase E (Kelas X Paket C)',
  F: 'Fase F (Kelas XI–XII Paket C)',
};

export const LEARNING_MODE_LABELS: Record<LearningMode, string> = {
  TATAP_MUKA: 'Tatap Muka',
  TUTORIAL: 'Tutorial',
  MANDIRI: 'Belajar Mandiri',
};

export const ATTENDANCE_STATUS_LABELS: Record<AttendanceStatus, string> = {
  PRESENT: 'Hadir',
  SICK: 'Sakit',
  PERMISSION: 'Izin',
  ABSENT: 'Alpa',
  OTHER: 'Lainnya',
};

export const CALENDAR_CATEGORY_LABELS: Record<CalendarCategory, string> = {
  AWAL_SEMESTER: 'Hari Pertama Semester',
  PEMBELAJARAN: 'Kegiatan Pembelajaran',
  ASESMEN: 'Kegiatan Asesmen',
  LIBUR_SEKOLAH: 'Libur Pendidikan',
  LIBUR_NASIONAL: 'Hari Libur Nasional',
  KEGIATAN_LEMBAGA: 'Kegiatan Lembaga',
  UJIAN: 'Ujian / Evaluasi',
  PEMBAGIAN_RAPOR: 'Pembagian Rapor',
  LAINNYA: 'Agenda Lainnya',
};

export const WORKFLOW_STATUS_LABELS: Record<DocumentWorkflowStatus, string> = {
  DRAFT: 'Draf',
  SUBMITTED: 'Diajukan',
  REVISION: 'Perlu Revisi',
  APPROVED: 'Disetujui',
  ARCHIVED: 'Diarsipkan',
};

export interface BaseEntity {
  id: string;
  createdAt?: unknown;
  updatedAt?: unknown;
  createdBy?: string;
  updatedBy?: string;
}

export interface InstitutionProfile extends BaseEntity {
  name: string;
  address: string;
  npsn: string;
  headName: string;
  headNip: string;
  email: string;
  phone: string;
  logoDataUrl: string;
  city: string;
  signaturePlace: string;
  documentHeaderNote: string;
  status: 'ACTIVE';
}

export interface UserAccount extends BaseEntity {
  uid: string;
  username?: string;
  email: string;
  contactEmail?: string;
  fullName: string;
  role: UserRole;
  nip: string;
  employmentStatus: string;
  phone?: string;
  bio?: string;
  active: boolean;
  assignedSubjects: string[];
  assignedGroups: string[];
  status: 'ACTIVE' | 'INACTIVE';
}

export interface StaffDirectoryEntry {
  id: string;
  uid: string;
  fullName: string;
  role: UserRole;
  active: boolean;
  assignedSubjects: string[];
  assignedGroups: string[];
  status: 'ACTIVE' | 'INACTIVE';
  updatedAt?: unknown;
}

export interface UserInvite extends BaseEntity {
  email: string;
  fullName: string;
  role: UserRole;
  nip: string;
  employmentStatus: string;
  assignedSubjects: string[];
  assignedGroups: string[];
  active: boolean;
  claimed: boolean;
  status: 'PENDING' | 'CLAIMED' | 'REVOKED';
}

export interface AcademicYear extends BaseEntity {
  name: string;
  startDate: string;
  endDate: string;
  isActive: boolean;
  status: 'ACTIVE' | 'ARCHIVED';
}

export interface Semester extends BaseEntity {
  academicYearId: string;
  name: 'Ganjil' | 'Genap';
  isActive: boolean;
  status: 'ACTIVE' | 'ARCHIVED';
}

export interface Program extends BaseEntity {
  code: ProgramCode;
  name: string;
  description: string;
  status: 'ACTIVE' | 'ARCHIVED';
}

export interface Phase extends BaseEntity {
  programCode: ProgramCode;
  code: PhaseCode;
  name: string;
  gradeEquivalent: string;
  status: 'ACTIVE' | 'ARCHIVED';
}

export interface Subject extends BaseEntity {
  code: string;
  name: string;
  programCode: ProgramCode;
  phaseCode: PhaseCode;
  category: 'Umum' | 'Pemberdayaan' | 'Keterampilan' | 'Muatan Lokal';
  skk: number;
  status: 'ACTIVE' | 'ARCHIVED';
}

export interface LearningGroup extends BaseEntity {
  name: string;
  programCode: ProgramCode;
  phaseCode: PhaseCode;
  academicYearId: string;
  tutorId: string;
  tutorName: string;
  capacity: number;
  room: string;
  status: 'ACTIVE' | 'ARCHIVED';
}

export interface Student extends BaseEntity {
  nis: string;
  nisn: string;
  fullName: string;
  gender: 'L' | 'P';
  birthPlace: string;
  birthDate: string;
  address: string;
  parentName: string;
  phone: string;
  programCode: ProgramCode;
  phaseCode: PhaseCode;
  groupId: string;
  enrollmentYear: string;
  status: 'ACTIVE' | 'GRADUATED' | 'ARCHIVED';
}

export interface TeachingAssignment extends BaseEntity {
  academicYearId: string;
  semesterId: string;
  programCode: ProgramCode;
  phaseCode: PhaseCode;
  groupId: string;
  subjectId: string;
  teacherId: string;
  teacherName: string;
  skk: number;
  learningMode: LearningMode;
  status: 'ACTIVE' | 'ARCHIVED';
}

export interface Schedule extends BaseEntity {
  academicYearId: string;
  semesterId: string;
  programCode: ProgramCode;
  groupId: string;
  subjectId: string;
  teacherId: string;
  teacherName: string;
  dayOfWeek: DayOfWeek;
  startTime: string;
  endTime: string;
  location: string;
  learningMode: LearningMode;
  notes: string;
  status: 'ACTIVE' | 'ARCHIVED';
}

export interface AcademicCalendarEvent extends BaseEntity {
  academicYearId: string;
  semesterId: string;
  title: string;
  category: CalendarCategory;
  startDate: string;
  endDate: string;
  description: string;
  reminderEnabled: boolean;
  status: 'ACTIVE' | 'ARCHIVED';
}

export interface CurriculumReference extends BaseEntity {
  curriculumName: string;
  version: string;
  regulationRef: string;
  effectiveDate: string;
  academicYearId: string;
  programCode: ProgramCode;
  phaseCode: PhaseCode;
  subjectId: string;
  subjectName: string;
  learningMode: LearningMode;
  skk: number;
  cp: string;
  tp: string;
  atp: string;
  materials: string;
  assessmentRef: string;
  empowermentContent: string;
  vocationalContent: string;
  localContent: string;
  status: 'ACTIVE' | 'ARCHIVED';
}

export interface LessonPlan extends BaseEntity {
  academicYearId: string;
  semesterId: string;
  programCode: ProgramCode;
  phaseCode: PhaseCode;
  groupId: string;
  subjectId: string;
  teacherId: string;
  teacherName: string;
  topic: string;
  durationMinutes: number;
  learningMode: LearningMode;
  cp: string;
  tp: string;
  atp: string;
  materials: string;
  objectives: string;
  methods: string;
  activities: string;
  resources: string;
  media: string;
  assessmentStrategy: string;
  differentiation: string;
  deepLearningMindful: string;
  deepLearningMeaningful: string;
  deepLearningJoyful: string;
  reflection: string;
  followUp: string;
  aiGenerated: boolean;
  reviewNote: string;
  reviewedBy: string;
  status: DocumentWorkflowStatus;
}

export interface TeachingJournal extends BaseEntity {
  date: string;
  academicYearId: string;
  semesterId: string;
  programCode: ProgramCode;
  groupId: string;
  subjectId: string;
  scheduleId: string;
  teacherId: string;
  teacherName: string;
  topic: string;
  objectives: string;
  activities: string;
  attendanceSummary: string;
  outcomes: string;
  obstacles: string;
  followUp: string;
  reflection: string;
  attachmentNote: string;
  aiAssisted: boolean;
  reviewNote: string;
  reviewedBy: string;
  status: 'DRAFT' | 'SUBMITTED' | 'REVISION' | 'APPROVED';
}

export interface StudentAttendanceItem {
  studentId: string;
  studentName: string;
  status: AttendanceStatus;
  note: string;
}

export interface AttendanceAuditEntry {
  editedAt: string;
  editedBy: string;
  editedByName: string;
  summary: string;
  actionType?: string;
  reason?: string;
}

export interface AttendanceRecord extends BaseEntity {
  date: string;
  academicYearId: string;
  semesterId: string;
  programCode?: ProgramCode;
  groupId: string;
  subjectId: string;
  scheduleId?: string;
  teacherId: string;
  teacherName?: string;
  learningMode: LearningMode;
  requireAttendance: boolean;
  sessionNote?: string;
  records: StudentAttendanceItem[];
  history: AttendanceAuditEntry[];
  status: 'DRAFT' | 'SUBMITTED' | 'REVISION' | 'APPROVED' | 'FINAL';
  approvedBy?: string;
  approvedByName?: string;
  reviewNote?: string;
  correctionStatus?: 'NONE' | 'PENDING' | 'APPROVED' | 'REJECTED';
  correctionReason?: string;
  correctionRequestedBy?: string;
  correctionRequestedByName?: string;
  correctionRequestedAt?: string;
  correctionReviewedBy?: string;
  correctionReviewedByName?: string;
  correctionReviewNote?: string;
  proposedRecords?: StudentAttendanceItem[];
}

export interface AssessmentHistoryEntry {
  editedAt: string;
  editedBy: string;
  editedByName: string;
  actionType: string;
  summary: string;
}

export interface Assessment extends BaseEntity {
  name: string;
  academicYearId: string;
  semesterId: string;
  programCode: ProgramCode;
  phaseCode: PhaseCode;
  groupId: string;
  subjectId: string;
  teacherId: string;
  teacherName: string;
  date: string;
  category: AssessmentCategory;
  scoringType: ScoringType;
  learningObjectives: string;
  instrument: string;
  answerKey?: string;
  rubric: string;
  questionIds?: string[];
  history?: AssessmentHistoryEntry[];
  maxScore: number;
  countsTowardFinal: boolean;
  status: 'ACTIVE' | 'ARCHIVED';
}

export interface QuestionBankItem extends BaseEntity {
  academicYearId?: string;
  programCode: ProgramCode;
  phaseCode: PhaseCode;
  subjectId: string;
  category: AssessmentCategory;
  questionType: QuestionType;
  difficulty: QuestionDifficulty;
  topic: string;
  questionText: string;
  options?: string[];
  answerKey: string;
  rubric: string;
  maxScore: number;
  aiGenerated: boolean;
  teacherId: string;
  teacherName?: string;
  status: 'ACTIVE' | 'ARCHIVED';
}

export interface AssessmentScore extends BaseEntity {
  assessmentId: string;
  studentId: string;
  studentName: string;
  groupId: string;
  subjectId: string;
  teacherId: string;
  numericScore?: number;
  rubricLevel: string;
  descriptiveNote: string;
  competencyAchieved: boolean;
  feedback: string;
  history?: AssessmentHistoryEntry[];
  status: 'ACTIVE';
}

export interface ReportSubjectSummary {
  subjectId: string;
  subjectName: string;
  formativeAvg: number | null;
  summativeAvg: number | null;
  endOfSemesterAvg?: number | null;
  finalScore: number | null;
  achieved: boolean;
  competencyDesc: string;
}

export interface Report extends BaseEntity {
  type: 'STUDENT_RAPOR' | 'INSTITUTIONAL';
  academicYearId: string;
  semesterId: string;
  programCode: ProgramCode | 'ALL';
  phaseCode: PhaseCode | 'ALL';
  groupId: string;
  studentId: string;
  studentName: string;
  teacherId: string;
  subjectSummaries: ReportSubjectSummary[];
  attendanceSummary: string;
  teacherNotes: string;
  aiCompetencySummary: string;
  title?: string;
  periodScope?: 'MONTHLY' | 'SEMESTER';
  periodLabel?: string;
  filterSummary?: string;
  reportBody?: string;
  reviewNote: string;
  approvedBy: string;
  status: 'DRAFT' | 'SUBMITTED' | 'REVISION' | 'APPROVED';
}

export interface AppNotification extends BaseEntity {
  targetUid: string;
  targetRole: string;
  title: string;
  message: string;
  type: 'INFO' | 'WARNING' | 'SUCCESS' | 'REVISION';
  linkModule: string;
  read: boolean;
  status: 'ACTIVE';
}

export interface AuditLog {
  id: string;
  userId: string;
  userEmail: string;
  userRole: UserRole;
  action: 'LOGIN' | 'CREATE' | 'UPDATE' | 'ARCHIVE' | 'SUBMIT' | 'APPROVE' | 'RETURN' | 'EXPORT' | 'AI_GENERATE';
  recordType: string;
  recordId: string;
  summary: string;
  createdAt?: unknown;
}

export interface GradingPolicy extends BaseEntity {
  academicYearId: string;
  programCode: ProgramCode;
  includeDiagnosticInFinal: boolean;
  formativeWeight: number;
  summativeWeight: number;
  endOfSemesterWeight?: number;
  passingGrade: number;
  notes: string;
  status: 'ACTIVE';
}

export function getLocalDateString(date: Date = new Date()): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function getLocalMonthString(date: Date = new Date()): string {
  return getLocalDateString(date).slice(0, 7);
}

