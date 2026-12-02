import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DATA_DIR = path.resolve(__dirname, '..', 'data');
const DB_PATH = path.join(DATA_DIR, 'simpel_skb.db');

if (!fs.existsSync(DATA_DIR)) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
}

const db = new DatabaseSync(DB_PATH);
db.exec('PRAGMA journal_mode = WAL;');
db.exec(`
  CREATE TABLE IF NOT EXISTS auth_users (
    uid TEXT PRIMARY KEY,
    username TEXT UNIQUE NOT NULL,
    password_hash TEXT NOT NULL,
    email TEXT NOT NULL,
    contact_email TEXT NOT NULL DEFAULT '',
    full_name TEXT NOT NULL,
    role TEXT NOT NULL,
    nip TEXT NOT NULL DEFAULT '',
    employment_status TEXT NOT NULL DEFAULT '',
    phone TEXT NOT NULL DEFAULT '',
    bio TEXT NOT NULL DEFAULT '',
    active INTEGER NOT NULL DEFAULT 1,
    assigned_subjects TEXT NOT NULL DEFAULT '[]',
    assigned_groups TEXT NOT NULL DEFAULT '[]',
    status TEXT NOT NULL DEFAULT 'ACTIVE',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    created_by TEXT NOT NULL,
    updated_by TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS documents (
    collection TEXT NOT NULL,
    id TEXT NOT NULL,
    data TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    PRIMARY KEY (collection, id)
  );

  CREATE INDEX IF NOT EXISTS idx_documents_collection ON documents (collection);

  CREATE TABLE IF NOT EXISTS system_meta (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL
  );
`);

export type ServerUserRole =
  | 'SUPER_ADMIN'
  | 'HEAD_OF_INSTITUTION'
  | 'ACADEMIC_ADMIN'
  | 'LEARNING_TUTOR'
  | 'TEACHER';

export interface ServerUserProfile {
  id: string;
  uid: string;
  username: string;
  email: string;
  contactEmail: string;
  fullName: string;
  role: ServerUserRole;
  nip: string;
  employmentStatus: string;
  phone: string;
  bio: string;
  active: boolean;
  assignedSubjects: string[];
  assignedGroups: string[];
  status: 'ACTIVE' | 'INACTIVE';
  createdAt: { seconds: number; iso: string };
  updatedAt: { seconds: number; iso: string };
  createdBy: string;
  updatedBy: string;
}

const VALID_ROLES: ServerUserRole[] = [
  'SUPER_ADMIN',
  'HEAD_OF_INSTITUTION',
  'ACADEMIC_ADMIN',
  'LEARNING_TUTOR',
  'TEACHER',
];

const INTERNAL_AUTH_DOMAIN = 'simpel.skbmitra.id';

const ALLOWED_COLLECTIONS = new Set([
  'institution',
  'users',
  'staff_directory',
  'academic_years',
  'semesters',
  'programs',
  'phases',
  'subjects',
  'learning_groups',
  'students',
  'teaching_assignments',
  'schedules',
  'academic_calendar',
  'curriculum_references',
  'lesson_plans',
  'teaching_journals',
  'attendance',
  'assessments',
  'question_bank',
  'assessment_scores',
  'reports',
  'notifications',
  'audit_logs',
  'ai_generations',
  'grading_policies',
]);

// Ephemeral fallback signing key per process if SESSION_SECRET is unset (never hardcoded, not in .env.example)
const SESSION_SECRET = process.env.SESSION_SECRET || crypto.randomBytes(32).toString('hex');
const TOKEN_TTL_MS = 24 * 60 * 60 * 1000;

export function makeTimestampObj(date = new Date()): { seconds: number; iso: string } {
  return {
    seconds: Math.floor(date.getTime() / 1000),
    iso: date.toISOString(),
  };
}

function parseTimestamp(iso: string): { seconds: number; iso: string } {
  const ms = Date.parse(iso);
  return {
    seconds: Number.isFinite(ms) ? Math.floor(ms / 1000) : Math.floor(Date.now() / 1000),
    iso,
  };
}

export function normalizeUsername(raw: string): string {
  const base = raw.trim().toLowerCase().split('@')[0] || '';
  return base.replace(/[^a-z0-9._-]/g, '');
}

export function isValidId(id: string): boolean {
  return typeof id === 'string' && id.length >= 1 && id.length <= 128 && /^[a-zA-Z0-9_-]+$/.test(id);
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `scrypt:${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 3 || parts[0] !== 'scrypt') return false;
  const [, salt, hashHex] = parts;
  const derived = crypto.scryptSync(password, salt, 64);
  const expected = Buffer.from(hashHex, 'hex');
  if (derived.length !== expected.length) return false;
  return crypto.timingSafeEqual(derived, expected);
}

interface TokenPayload {
  uid: string;
  username: string;
  role: ServerUserRole;
  exp: number;
}

export function issueSessionToken(user: { uid: string; username: string; role: ServerUserRole }): string {
  const payload: TokenPayload = {
    uid: user.uid,
    username: user.username,
    role: user.role,
    exp: Date.now() + TOKEN_TTL_MS,
  };
  const body = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const sig = crypto.createHmac('sha256', SESSION_SECRET).update(body).digest('base64url');
  return `${body}.${sig}`;
}

export function verifySessionToken(token: string): ServerUserProfile | null {
  try {
    const [body, sig] = token.split('.');
    if (!body || !sig) return null;
    const expectedSig = crypto.createHmac('sha256', SESSION_SECRET).update(body).digest('base64url');
    const a = Buffer.from(sig);
    const b = Buffer.from(expectedSig);
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
    const parsed = JSON.parse(Buffer.from(body, 'base64url').toString('utf8')) as TokenPayload;
    if (!parsed.uid || !parsed.exp || parsed.exp < Date.now()) return null;
    const user = getUserByUid(parsed.uid);
    if (!user || !user.active || user.status !== 'ACTIVE') return null;
    return user;
  } catch {
    return null;
  }
}

interface AuthUserRow {
  uid: string;
  username: string;
  password_hash: string;
  email: string;
  contact_email: string;
  full_name: string;
  role: ServerUserRole;
  nip: string;
  employment_status: string;
  phone: string;
  bio: string;
  active: number;
  assigned_subjects: string;
  assigned_groups: string;
  status: 'ACTIVE' | 'INACTIVE';
  created_at: string;
  updated_at: string;
  created_by: string;
  updated_by: string;
}

function rowToUserProfile(row: AuthUserRow): ServerUserProfile {
  let assignedSubjects: string[] = [];
  let assignedGroups: string[] = [];
  try {
    assignedSubjects = JSON.parse(row.assigned_subjects || '[]');
  } catch {
    assignedSubjects = [];
  }
  try {
    assignedGroups = JSON.parse(row.assigned_groups || '[]');
  } catch {
    assignedGroups = [];
  }
  return {
    id: row.uid,
    uid: row.uid,
    username: row.username,
    email: row.email,
    contactEmail: row.contact_email || '',
    fullName: row.full_name,
    role: row.role,
    nip: row.nip || '',
    employmentStatus: row.employment_status || '',
    phone: row.phone || '',
    bio: row.bio || '',
    active: Boolean(row.active),
    assignedSubjects: Array.isArray(assignedSubjects) ? assignedSubjects : [],
    assignedGroups: Array.isArray(assignedGroups) ? assignedGroups : [],
    status: row.status === 'INACTIVE' ? 'INACTIVE' : 'ACTIVE',
    createdAt: parseTimestamp(row.created_at),
    updatedAt: parseTimestamp(row.updated_at),
    createdBy: row.created_by,
    updatedBy: row.updated_by,
  };
}

function syncUserIntoDocuments(user: ServerUserProfile): void {
  const nowIso = new Date().toISOString();
  db.prepare(
    `INSERT OR REPLACE INTO documents (collection, id, data, updated_at) VALUES (?, ?, ?, ?)`
  ).run('users', user.uid, JSON.stringify(user), nowIso);

  const staffEntry = {
    id: user.uid,
    uid: user.uid,
    fullName: user.fullName,
    role: user.role,
    active: user.active,
    assignedSubjects: user.assignedSubjects,
    assignedGroups: user.assignedGroups,
    status: user.status,
    updatedAt: makeTimestampObj(),
  };
  db.prepare(
    `INSERT OR REPLACE INTO documents (collection, id, data, updated_at) VALUES (?, ?, ?, ?)`
  ).run('staff_directory', user.uid, JSON.stringify(staffEntry), nowIso);
}

function writeServerAudit(params: {
  userId: string;
  userEmail: string;
  userRole: ServerUserRole;
  action: 'LOGIN' | 'CREATE' | 'UPDATE' | 'ARCHIVE' | 'SUBMIT' | 'APPROVE' | 'RETURN' | 'EXPORT' | 'AI_GENERATE';
  recordType: string;
  recordId: string;
  summary: string;
}): void {
  const id = crypto.randomUUID().replace(/-/g, '').slice(0, 20);
  const ts = makeTimestampObj();
  const payload = {
    id,
    userId: params.userId,
    userEmail: params.userEmail.slice(0, 160),
    userRole: params.userRole,
    action: params.action,
    recordType: params.recordType.slice(0, 80),
    recordId: params.recordId.slice(0, 128),
    summary: params.summary.slice(0, 400),
    createdAt: ts,
  };
  db.prepare(
    `INSERT INTO documents (collection, id, data, updated_at) VALUES (?, ?, ?, ?)`
  ).run('audit_logs', id, JSON.stringify(payload), ts.iso);
}

function seedBaseInstitutionStructure(actorUid: string): void {
  const ts = makeTimestampObj();
  const putIfMissing = (collection: string, id: string, body: Record<string, unknown>) => {
    const existing = db.prepare(`SELECT 1 FROM documents WHERE collection = ? AND id = ?`).get(collection, id);
    if (!existing) {
      db.prepare(`INSERT INTO documents (collection, id, data, updated_at) VALUES (?, ?, ?, ?)`).run(
        collection,
        id,
        JSON.stringify({
          id,
          ...body,
          createdAt: ts,
          updatedAt: ts,
          createdBy: actorUid,
          updatedBy: actorUid,
        }),
        ts.iso
      );
    }
  };

  putIfMissing('institution', 'main', {
    name: 'SPNF SKB Minahasa Tenggara',
    address: 'Kabupaten Minahasa Tenggara, Provinsi Sulawesi Utara',
    npsn: '',
    headName: '',
    headNip: '',
    email: 'spnfskbmitra25@gmail.com',
    phone: '',
    logoDataUrl: '',
    city: 'Ratahan, Minahasa Tenggara',
    signaturePlace: 'Ratahan',
    documentHeaderNote: 'Satuan Pendidikan Nonformal Sanggar Kegiatan Belajar',
    status: 'ACTIVE',
  });

  const progCount = db.prepare(`SELECT COUNT(*) AS cnt FROM documents WHERE collection = 'programs'`).get() as {
    cnt: number;
  };
  if (progCount.cnt === 0) {
    putIfMissing('programs', 'PAKET_A', {
      code: 'PAKET_A',
      name: 'Paket A',
      description: 'Pendidikan Kesetaraan Setara SD/MI',
      status: 'ACTIVE',
    });
    putIfMissing('programs', 'PAKET_B', {
      code: 'PAKET_B',
      name: 'Paket B',
      description: 'Pendidikan Kesetaraan Setara SMP/MTs',
      status: 'ACTIVE',
    });
    putIfMissing('programs', 'PAKET_C', {
      code: 'PAKET_C',
      name: 'Paket C',
      description: 'Pendidikan Kesetaraan Setara SMA/MA',
      status: 'ACTIVE',
    });
  }

  const phaseCount = db.prepare(`SELECT COUNT(*) AS cnt FROM documents WHERE collection = 'phases'`).get() as {
    cnt: number;
  };
  if (phaseCount.cnt === 0) {
    const phases = [
      { programCode: 'PAKET_A', code: 'A', name: 'Fase A', gradeEquivalent: 'Setara Kelas I–II SD' },
      { programCode: 'PAKET_A', code: 'B', name: 'Fase B', gradeEquivalent: 'Setara Kelas III–IV SD' },
      { programCode: 'PAKET_A', code: 'C', name: 'Fase C', gradeEquivalent: 'Setara Kelas V–VI SD' },
      { programCode: 'PAKET_B', code: 'D', name: 'Fase D', gradeEquivalent: 'Setara Kelas VII–IX SMP' },
      { programCode: 'PAKET_C', code: 'E', name: 'Fase E', gradeEquivalent: 'Setara Kelas X SMA' },
      { programCode: 'PAKET_C', code: 'F', name: 'Fase F', gradeEquivalent: 'Setara Kelas XI–XII SMA' },
    ];
    for (const ph of phases) {
      putIfMissing('phases', `PHASE_${ph.code}`, { ...ph, status: 'ACTIVE' });
    }
  }

  const yearCount = db.prepare(`SELECT COUNT(*) AS cnt FROM documents WHERE collection = 'academic_years'`).get() as {
    cnt: number;
  };
  if (yearCount.cnt === 0) {
    const yearId = 'TA_2026_2027';
    putIfMissing('academic_years', yearId, {
      name: '2026/2027',
      startDate: '2026-07-13',
      endDate: '2027-06-18',
      isActive: true,
      status: 'ACTIVE',
    });
    putIfMissing('semesters', `${yearId}_GANJIL`, {
      academicYearId: yearId,
      name: 'Ganjil',
      isActive: true,
      status: 'ACTIVE',
    });
    putIfMissing('semesters', `${yearId}_GENAP`, {
      academicYearId: yearId,
      name: 'Genap',
      isActive: false,
      status: 'ACTIVE',
    });
  }
}

export function isBootstrapNeeded(): boolean {
  const meta = db.prepare(`SELECT value FROM system_meta WHERE key = 'bootstrap_initialized'`).get() as
    | { value: string }
    | undefined;
  if (meta?.value === '1') return false;
  const countRow = db.prepare(`SELECT COUNT(*) AS cnt FROM auth_users`).get() as { cnt: number };
  return countRow.cnt === 0;
}

export interface PublicInstitutionBranding {
  name: string;
  city: string;
  documentHeaderNote: string;
  logoDataUrl: string;
}

export function getPublicInstitutionBranding(): PublicInstitutionBranding {
  const fallback: PublicInstitutionBranding = {
    name: 'SPNF SKB Minahasa Tenggara',
    city: 'Ratahan, Minahasa Tenggara',
    documentHeaderNote: 'Satuan Pendidikan Nonformal Sanggar Kegiatan Belajar',
    logoDataUrl: '',
  };
  const row = db
    .prepare(`SELECT data FROM documents WHERE collection = 'institution' AND id = 'main'`)
    .get() as { data: string } | undefined;
  if (!row) return fallback;
  try {
    const parsed = JSON.parse(row.data) as Record<string, unknown>;
    return {
      name: typeof parsed.name === 'string' && parsed.name.trim() ? parsed.name.trim() : fallback.name,
      city: typeof parsed.city === 'string' ? parsed.city : fallback.city,
      documentHeaderNote:
        typeof parsed.documentHeaderNote === 'string'
          ? parsed.documentHeaderNote
          : fallback.documentHeaderNote,
      logoDataUrl: typeof parsed.logoDataUrl === 'string' ? parsed.logoDataUrl : '',
    };
  } catch {
    return fallback;
  }
}

export function getUserByUid(uid: string): ServerUserProfile | null {
  const row = db.prepare(`SELECT * FROM auth_users WHERE uid = ?`).get(uid) as AuthUserRow | undefined;
  return row ? rowToUserProfile(row) : null;
}

export function getUserByUsername(username: string): AuthUserRow | null {
  const clean = normalizeUsername(username);
  if (!clean) return null;
  const row = db.prepare(`SELECT * FROM auth_users WHERE username = ?`).get(clean) as AuthUserRow | undefined;
  return row || null;
}

export function listAllUsers(): ServerUserProfile[] {
  const rows = db.prepare(`SELECT * FROM auth_users ORDER BY created_at ASC`).all() as unknown as AuthUserRow[];
  return rows.map(rowToUserProfile);
}

function insertAuthUser(params: {
  username: string;
  password: string;
  fullName: string;
  role: ServerUserRole;
  nip?: string;
  employmentStatus?: string;
  contactEmail?: string;
  phone?: string;
  assignedSubjects?: string[];
  assignedGroups?: string[];
  active?: boolean;
  actorUid?: string;
}): ServerUserProfile {
  const cleanUsername = normalizeUsername(params.username);
  if (cleanUsername.length < 3 || cleanUsername.length > 32) {
    throw new Error('Username harus 3–32 karakter (huruf kecil, angka, titik, strip, atau garis bawah).');
  }
  if (!params.password || params.password.length < 6) {
    throw new Error(`Kata sandi untuk @${cleanUsername} minimal 6 karakter.`);
  }
  const cleanName = (params.fullName || '').trim();
  if (cleanName.length < 2) {
    throw new Error('Nama lengkap minimal 2 karakter.');
  }
  if (!VALID_ROLES.includes(params.role)) {
    throw new Error('Peran pengguna tidak valid.');
  }
  const existing = getUserByUsername(cleanUsername);
  if (existing) {
    throw new Error(`Username "${cleanUsername}" sudah digunakan.`);
  }

  const uid = `usr_${cleanUsername}_${crypto.randomBytes(4).toString('hex')}`;
  const nowIso = new Date().toISOString();
  const actor = params.actorUid || uid;
  const activeFlag = params.active !== false ? 1 : 0;
  const status: 'ACTIVE' | 'INACTIVE' = activeFlag ? 'ACTIVE' : 'INACTIVE';
  const email = `${cleanUsername}@${INTERNAL_AUTH_DOMAIN}`;
  const passwordHash = hashPassword(params.password);

  db.prepare(
    `INSERT INTO auth_users (
      uid, username, password_hash, email, contact_email, full_name, role, nip,
      employment_status, phone, bio, active, assigned_subjects, assigned_groups,
      status, created_at, updated_at, created_by, updated_by
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    uid,
    cleanUsername,
    passwordHash,
    email,
    (params.contactEmail || '').trim().slice(0, 160),
    cleanName.slice(0, 150),
    params.role,
    (params.nip || '').trim().slice(0, 64),
    (params.employmentStatus || '').trim().slice(0, 80),
    (params.phone || '').trim().slice(0, 40),
    '',
    activeFlag,
    JSON.stringify(params.assignedSubjects || []),
    JSON.stringify(params.assignedGroups || []),
    status,
    nowIso,
    nowIso,
    actor,
    actor
  );

  const profile = getUserByUid(uid)!;
  syncUserIntoDocuments(profile);
  return profile;
}

export function bootstrapInitialSystem(input: {
  superAdminUsername: string;
  superAdminName: string;
  superAdminPassword: string;
  includeInstitutionalPresets: boolean;
  presetAccounts: Array<{
    username: string;
    fullName: string;
    role: ServerUserRole;
    employmentStatus: string;
    password: string;
  }>;
}): {
  token: string;
  user: ServerUserProfile;
  createdPresets: string[];
  failedPresets: Array<{ username: string; errorMessage: string }>;
} {
  if (!isBootstrapNeeded()) {
    throw Object.assign(new Error('Aktivasi awal sudah pernah dilakukan. Silakan masuk dengan username & kata sandi.'), {
      statusCode: 409,
    });
  }

  db.exec('BEGIN IMMEDIATE');
  try {
    if (!isBootstrapNeeded()) {
      throw Object.assign(new Error('Aktivasi awal sudah dikunci.'), { statusCode: 409 });
    }

    const superUser = insertAuthUser({
      username: input.superAdminUsername,
      password: input.superAdminPassword,
      fullName: input.superAdminName,
      role: 'SUPER_ADMIN',
      employmentStatus: 'Administrator Sistem',
      active: true,
    });

    const createdPresets: string[] = [];
    const failedPresets: Array<{ username: string; errorMessage: string }> = [];

    if (input.includeInstitutionalPresets && Array.isArray(input.presetAccounts)) {
      for (const preset of input.presetAccounts) {
        if (preset.role === 'SUPER_ADMIN') continue;
        try {
          const created = insertAuthUser({
            username: preset.username,
            password: preset.password,
            fullName: preset.fullName,
            role: preset.role,
            employmentStatus: preset.employmentStatus,
            active: true,
            actorUid: superUser.uid,
          });
          createdPresets.push(created.username);
        } catch (err) {
          failedPresets.push({
            username: preset.username,
            errorMessage: err instanceof Error ? err.message : 'Gagal dibuat',
          });
        }
      }
    }

    db.prepare(`INSERT INTO system_meta (key, value) VALUES ('bootstrap_initialized', '1')`).run();
    seedBaseInstitutionStructure(superUser.uid);

    writeServerAudit({
      userId: superUser.uid,
      userEmail: superUser.email,
      userRole: 'SUPER_ADMIN',
      action: 'LOGIN',
      recordType: 'users',
      recordId: superUser.uid,
      summary: `Aktivasi awal akun Super Admin (@${superUser.username}) & ${createdPresets.length} akun lembaga`,
    });

    db.exec('COMMIT');

    const token = issueSessionToken({
      uid: superUser.uid,
      username: superUser.username,
      role: superUser.role,
    });

    return {
      token,
      user: superUser,
      createdPresets,
      failedPresets,
    };
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}

export function loginWithUsernamePassword(usernameInput: string, password: string): {
  token: string;
  user: ServerUserProfile;
} {
  const row = getUserByUsername(usernameInput);
  if (!row || !verifyPassword(password, row.password_hash)) {
    throw Object.assign(new Error('Username atau kata sandi tidak sesuai.'), { statusCode: 401 });
  }
  if (!row.active || row.status !== 'ACTIVE') {
    throw Object.assign(new Error('Akun pengguna ini sedang dinonaktifkan oleh Super Administrator.'), {
      statusCode: 403,
    });
  }
  const user = rowToUserProfile(row);
  writeServerAudit({
    userId: user.uid,
    userEmail: user.email,
    userRole: user.role,
    action: 'LOGIN',
    recordType: 'users',
    recordId: user.uid,
    summary: `Masuk ke sistem sebagai @${user.username} (${user.role})`,
  });
  const token = issueSessionToken({
    uid: user.uid,
    username: user.username,
    role: user.role,
  });
  return { token, user };
}

export function createAccountByAdmin(
  input: {
    username: string;
    password: string;
    fullName: string;
    role: ServerUserRole;
    nip?: string;
    employmentStatus?: string;
    contactEmail?: string;
    phone?: string;
    assignedSubjects?: string[];
    assignedGroups?: string[];
    active?: boolean;
  },
  actor: ServerUserProfile
): ServerUserProfile {
  const created = insertAuthUser({
    ...input,
    actorUid: actor.uid,
  });
  writeServerAudit({
    userId: actor.uid,
    userEmail: actor.email,
    userRole: actor.role,
    action: 'CREATE',
    recordType: 'users',
    recordId: created.uid,
    summary: `Membuat akun @${created.username} (${created.fullName} · ${created.role})`,
  });
  return created;
}

export function batchCreatePresetsByAdmin(
  items: Array<{
    username: string;
    password: string;
    fullName: string;
    role: ServerUserRole;
    employmentStatus?: string;
  }>,
  actor: ServerUserProfile
): { created: string[]; failed: Array<{ username: string; errorMessage: string }> } {
  const created: string[] = [];
  const failed: Array<{ username: string; errorMessage: string }> = [];
  for (const item of items) {
    try {
      const acc = createAccountByAdmin(item, actor);
      created.push(acc.username);
    } catch (err) {
      failed.push({
        username: item.username,
        errorMessage: err instanceof Error ? err.message : 'Gagal membuat akun',
      });
    }
  }
  return { created, failed };
}

export function updateOwnProfileByUser(
  uid: string,
  updates: {
    fullName: string;
    nip?: string;
    employmentStatus?: string;
    contactEmail?: string;
    phone?: string;
    bio?: string;
  }
): ServerUserProfile {
  const current = getUserByUid(uid);
  if (!current) {
    throw Object.assign(new Error('Profil pengguna tidak ditemukan.'), { statusCode: 404 });
  }
  const cleanName = (updates.fullName || '').trim();
  if (cleanName.length < 2) {
    throw Object.assign(new Error('Nama lengkap minimal 2 karakter.'), { statusCode: 400 });
  }
  const nowIso = new Date().toISOString();
  db.prepare(
    `UPDATE auth_users SET
      full_name = ?, nip = ?, employment_status = ?, contact_email = ?, phone = ?, bio = ?,
      updated_at = ?, updated_by = ?
     WHERE uid = ?`
  ).run(
    cleanName.slice(0, 150),
    (updates.nip ?? current.nip).trim().slice(0, 64),
    (updates.employmentStatus ?? current.employmentStatus).trim().slice(0, 80),
    (updates.contactEmail ?? current.contactEmail).trim().slice(0, 160),
    (updates.phone ?? current.phone).trim().slice(0, 40),
    (updates.bio ?? current.bio).trim().slice(0, 400),
    nowIso,
    uid,
    uid
  );

  const next = getUserByUid(uid)!;
  syncUserIntoDocuments(next);
  writeServerAudit({
    userId: uid,
    userEmail: next.email,
    userRole: next.role,
    action: 'UPDATE',
    recordType: 'users',
    recordId: uid,
    summary: `Memperbarui profil pribadi (${next.fullName})`,
  });
  return next;
}

export function changeOwnPasswordByUser(uid: string, currentPassword: string, newPassword: string): void {
  const row = db.prepare(`SELECT * FROM auth_users WHERE uid = ?`).get(uid) as AuthUserRow | undefined;
  if (!row) {
    throw Object.assign(new Error('Akun tidak ditemukan.'), { statusCode: 404 });
  }
  if (!verifyPassword(currentPassword, row.password_hash)) {
    throw Object.assign(new Error('Kata sandi saat ini tidak sesuai.'), { statusCode: 400 });
  }
  if (!newPassword || newPassword.length < 6) {
    throw Object.assign(new Error('Kata sandi baru minimal 6 karakter.'), { statusCode: 400 });
  }
  const nextHash = hashPassword(newPassword);
  const nowIso = new Date().toISOString();
  db.prepare(`UPDATE auth_users SET password_hash = ?, updated_at = ?, updated_by = ? WHERE uid = ?`).run(
    nextHash,
    nowIso,
    uid,
    uid
  );
  writeServerAudit({
    userId: uid,
    userEmail: row.email,
    userRole: row.role,
    action: 'UPDATE',
    recordType: 'users',
    recordId: uid,
    summary: `Mengubah kata sandi akun @${row.username}`,
  });
}

export function updateUserByAdmin(
  targetUid: string,
  updates: Partial<{
    fullName: string;
    role: ServerUserRole;
    nip: string;
    employmentStatus: string;
    contactEmail: string;
    phone: string;
    bio: string;
    assignedSubjects: string[];
    assignedGroups: string[];
    active: boolean;
  }>,
  actor: ServerUserProfile
): ServerUserProfile {
  const current = getUserByUid(targetUid);
  if (!current) {
    throw Object.assign(new Error('Pengguna tidak ditemukan.'), { statusCode: 404 });
  }
  const nextFullName = (updates.fullName ?? current.fullName).trim();
  if (nextFullName.length < 2) {
    throw Object.assign(new Error('Nama lengkap minimal 2 karakter.'), { statusCode: 400 });
  }
  const nextRole = updates.role && VALID_ROLES.includes(updates.role) ? updates.role : current.role;
  const nextActive = typeof updates.active === 'boolean' ? updates.active : current.active;
  const nextStatus: 'ACTIVE' | 'INACTIVE' = nextActive ? 'ACTIVE' : 'INACTIVE';
  const nowIso = new Date().toISOString();

  db.prepare(
    `UPDATE auth_users SET
      full_name = ?, role = ?, nip = ?, employment_status = ?, contact_email = ?, phone = ?, bio = ?,
      assigned_subjects = ?, assigned_groups = ?, active = ?, status = ?, updated_at = ?, updated_by = ?
     WHERE uid = ?`
  ).run(
    nextFullName.slice(0, 150),
    nextRole,
    (updates.nip ?? current.nip).trim().slice(0, 64),
    (updates.employmentStatus ?? current.employmentStatus).trim().slice(0, 80),
    (updates.contactEmail ?? current.contactEmail).trim().slice(0, 160),
    (updates.phone ?? current.phone).trim().slice(0, 40),
    (updates.bio ?? current.bio).trim().slice(0, 400),
    JSON.stringify(updates.assignedSubjects ?? current.assignedSubjects),
    JSON.stringify(updates.assignedGroups ?? current.assignedGroups),
    nextActive ? 1 : 0,
    nextStatus,
    nowIso,
    actor.uid,
    targetUid
  );

  const next = getUserByUid(targetUid)!;
  syncUserIntoDocuments(next);
  writeServerAudit({
    userId: actor.uid,
    userEmail: actor.email,
    userRole: actor.role,
    action: 'UPDATE',
    recordType: 'users',
    recordId: targetUid,
    summary: `Memperbarui akun @${next.username} (${next.role}, ${nextStatus})`,
  });
  return next;
}

export function resetPasswordByAdmin(
  targetUid: string,
  newPassword: string,
  actor: ServerUserProfile
): void {
  const row = db.prepare(`SELECT * FROM auth_users WHERE uid = ?`).get(targetUid) as AuthUserRow | undefined;
  if (!row) {
    throw Object.assign(new Error('Pengguna tidak ditemukan.'), { statusCode: 404 });
  }
  if (!newPassword || newPassword.length < 6) {
    throw Object.assign(new Error('Kata sandi baru minimal 6 karakter.'), { statusCode: 400 });
  }
  const nowIso = new Date().toISOString();
  db.prepare(`UPDATE auth_users SET password_hash = ?, updated_at = ?, updated_by = ? WHERE uid = ?`).run(
    hashPassword(newPassword),
    nowIso,
    actor.uid,
    targetUid
  );
  writeServerAudit({
    userId: actor.uid,
    userEmail: actor.email,
    userRole: actor.role,
    action: 'UPDATE',
    recordType: 'users',
    recordId: targetUid,
    summary: `Mengatur ulang kata sandi akun @${row.username}`,
  });
}

// ============================================================
// Server-Side RBAC Document Repository
// ============================================================

const ACADEMIC_COLLECTIONS = new Set([
  'academic_years',
  'semesters',
  'programs',
  'phases',
  'subjects',
  'learning_groups',
  'students',
  'teaching_assignments',
  'schedules',
  'academic_calendar',
  'curriculum_references',
  'grading_policies',
]);

const LEARNING_COLLECTIONS = new Set([
  'lesson_plans',
  'teaching_journals',
  'attendance',
  'assessments',
  'question_bank',
  'assessment_scores',
  'reports',
]);

function canReadCollection(collection: string, actor: ServerUserProfile): boolean {
  if (!ALLOWED_COLLECTIONS.has(collection)) return false;
  if (collection === 'audit_logs') {
    return actor.role === 'SUPER_ADMIN' || actor.role === 'HEAD_OF_INSTITUTION';
  }
  if (collection === 'users') {
    return (
      actor.role === 'SUPER_ADMIN' ||
      actor.role === 'HEAD_OF_INSTITUTION' ||
      actor.role === 'ACADEMIC_ADMIN'
    );
  }
  return actor.active;
}

export function listCollectionDocuments(collection: string, actor: ServerUserProfile): Record<string, unknown>[] {
  if (!canReadCollection(collection, actor)) {
    throw Object.assign(new Error('Akses ditolak untuk membaca koleksi ini.'), { statusCode: 403 });
  }
  if (collection === 'users') {
    return listAllUsers() as unknown as Record<string, unknown>[];
  }
  const rows = db
    .prepare(`SELECT data FROM documents WHERE collection = ?`)
    .all(collection) as Array<{ data: string }>;
  const parsed = rows.map((r) => JSON.parse(r.data) as Record<string, unknown>);

  if (collection === 'notifications') {
    return parsed
      .filter(
        (n) =>
          actor.role === 'SUPER_ADMIN' ||
          actor.role === 'HEAD_OF_INSTITUTION' ||
          n.targetUid === actor.uid ||
          n.targetUid === '' ||
          n.createdBy === actor.uid
      )
      .sort((a, b) => {
        const sa = (a.createdAt as { seconds?: number } | undefined)?.seconds || 0;
        const sb = (b.createdAt as { seconds?: number } | undefined)?.seconds || 0;
        return sb - sa;
      })
      .slice(0, 50);
  }

  if (collection === 'ai_generations') {
    return parsed.filter((g) => g.userId === actor.uid || actor.role === 'SUPER_ADMIN');
  }

  if (collection === 'audit_logs') {
    return parsed
      .sort((a, b) => {
        const sa = (a.createdAt as { seconds?: number } | undefined)?.seconds || 0;
        const sb = (b.createdAt as { seconds?: number } | undefined)?.seconds || 0;
        return sb - sa;
      })
      .slice(0, 200);
  }

  return parsed;
}

export function getCollectionDocument(
  collection: string,
  id: string,
  actor: ServerUserProfile
): Record<string, unknown> | null {
  if (!ALLOWED_COLLECTIONS.has(collection) || !isValidId(id)) {
    throw Object.assign(new Error('Parameter koleksi atau ID tidak valid.'), { statusCode: 400 });
  }
  if (collection === 'users') {
    if (actor.uid !== id && !canReadCollection('users', actor)) {
      throw Object.assign(new Error('Akses ditolak.'), { statusCode: 403 });
    }
    return getUserByUid(id) as unknown as Record<string, unknown> | null;
  }
  if (!canReadCollection(collection, actor)) {
    throw Object.assign(new Error('Akses ditolak.'), { statusCode: 403 });
  }
  const row = db.prepare(`SELECT data FROM documents WHERE collection = ? AND id = ?`).get(collection, id) as
    | { data: string }
    | undefined;
  return row ? (JSON.parse(row.data) as Record<string, unknown>) : null;
}

export function createCollectionDocument(
  collection: string,
  requestedId: string | undefined,
  body: Record<string, unknown>,
  actor: ServerUserProfile
): Record<string, unknown> {
  if (!ALLOWED_COLLECTIONS.has(collection) || collection === 'users') {
    throw Object.assign(new Error('Operasi pembuatan tidak diizinkan pada koleksi ini.'), { statusCode: 403 });
  }

  const id = requestedId && isValidId(requestedId) ? requestedId : crypto.randomUUID().replace(/-/g, '').slice(0, 20);
  const role = actor.role;

  if (collection === 'institution' && role !== 'SUPER_ADMIN') {
    throw Object.assign(new Error('Hanya Super Administrator yang dapat mengubah profil lembaga.'), { statusCode: 403 });
  }
  if (collection === 'staff_directory' && role !== 'SUPER_ADMIN' && id !== actor.uid) {
    throw Object.assign(new Error('Anda tidak memiliki izin membuat entri direktori staf pengguna lain.'), {
      statusCode: 403,
    });
  }
  if (ACADEMIC_COLLECTIONS.has(collection) && role !== 'SUPER_ADMIN' && role !== 'ACADEMIC_ADMIN') {
    throw Object.assign(new Error('Hanya Super Admin atau Admin Akademik yang dapat mengelola data akademik.'), {
      statusCode: 403,
    });
  }
  if (LEARNING_COLLECTIONS.has(collection)) {
    const canEdu = ['SUPER_ADMIN', 'ACADEMIC_ADMIN', 'LEARNING_TUTOR', 'TEACHER'].includes(role);
    const isHeadInstReport = role === 'HEAD_OF_INSTITUTION' && collection === 'reports' && body.type === 'INSTITUTIONAL';
    if (!canEdu && !isHeadInstReport) {
      throw Object.assign(new Error('Peran Anda tidak memiliki izin membuat dokumen pembelajaran ini.'), {
        statusCode: 403,
      });
    }
  }

  const ts = makeTimestampObj();
  const docObj: Record<string, unknown> = {
    ...body,
    id,
    createdAt: ts,
    updatedAt: ts,
    createdBy: actor.uid,
    updatedBy: actor.uid,
  };

  if (collection === 'audit_logs') {
    docObj.userId = actor.uid;
    docObj.userRole = actor.role;
  }
  if (collection === 'ai_generations') {
    docObj.userId = actor.uid;
    docObj.userRole = actor.role;
  }

  db.prepare(`INSERT OR REPLACE INTO documents (collection, id, data, updated_at) VALUES (?, ?, ?, ?)`).run(
    collection,
    id,
    JSON.stringify(docObj),
    ts.iso
  );
  return docObj;
}

export function updateCollectionDocument(
  collection: string,
  id: string,
  updates: Record<string, unknown>,
  actor: ServerUserProfile
): Record<string, unknown> {
  if (!ALLOWED_COLLECTIONS.has(collection) || !isValidId(id)) {
    throw Object.assign(new Error('Koleksi atau ID tidak valid.'), { statusCode: 400 });
  }
  if (collection === 'audit_logs' || collection === 'ai_generations') {
    throw Object.assign(new Error('Catatan audit dan riwayat AI tidak dapat diubah.'), { statusCode: 403 });
  }
  if (collection === 'users') {
    if (actor.role !== 'SUPER_ADMIN') {
      throw Object.assign(new Error('Gunakan endpoint profil untuk memperbarui data pribadi.'), { statusCode: 403 });
    }
    return updateUserByAdmin(id, updates as Record<string, never>, actor) as unknown as Record<string, unknown>;
  }

  const row = db.prepare(`SELECT data FROM documents WHERE collection = ? AND id = ?`).get(collection, id) as
    | { data: string }
    | undefined;
  if (!row) {
    throw Object.assign(new Error('Dokumen tidak ditemukan.'), { statusCode: 404 });
  }
  const existing = JSON.parse(row.data) as Record<string, unknown>;
  const role = actor.role;

  if (collection === 'institution' && role !== 'SUPER_ADMIN') {
    throw Object.assign(new Error('Hanya Super Administrator yang dapat mengubah profil lembaga.'), { statusCode: 403 });
  }
  if (collection === 'staff_directory' && role !== 'SUPER_ADMIN' && id !== actor.uid) {
    throw Object.assign(new Error('Anda tidak memiliki izin mengubah direktori staf pengguna lain.'), {
      statusCode: 403,
    });
  }
  if (ACADEMIC_COLLECTIONS.has(collection) && role !== 'SUPER_ADMIN' && role !== 'ACADEMIC_ADMIN') {
    throw Object.assign(new Error('Hanya Super Admin atau Admin Akademik yang dapat mengubah data akademik.'), {
      statusCode: 403,
    });
  }
  if (LEARNING_COLLECTIONS.has(collection)) {
    const isSuper = role === 'SUPER_ADMIN';
    const isHead = role === 'HEAD_OF_INSTITUTION';
    const isAdmin = role === 'ACADEMIC_ADMIN';
    const isOwner = existing.teacherId === actor.uid || existing.createdBy === actor.uid;
    const isEducator = ['LEARNING_TUTOR', 'TEACHER'].includes(role);

    if (!isSuper) {
      if (collection === 'assessments' || collection === 'question_bank' || collection === 'assessment_scores') {
        if (!isAdmin && !(isEducator && isOwner)) {
          throw Object.assign(new Error('Anda tidak memiliki izin mengubah asesmen atau nilai ini.'), {
            statusCode: 403,
          });
        }
      } else if (collection === 'attendance' && existing.status === 'APPROVED') {
        const isPendingCorrectionRequest =
          (isEducator || isHead || isAdmin) &&
          updates.correctionStatus === 'PENDING' &&
          !('records' in updates) &&
          (!updates.status || updates.status === 'APPROVED');
        const isHeadReviewingCorrection = isHead && (updates.correctionStatus === 'APPROVED' || updates.correctionStatus === 'REJECTED');
        if (!isPendingCorrectionRequest && !isHeadReviewingCorrection) {
          throw Object.assign(
            new Error('Presensi yang sudah disetujui tidak dapat ditimpa langsung. Ajukan koreksi resmi ke Kepala SKB.'),
            { statusCode: 403 }
          );
        }
      } else {
        // lesson_plans, teaching_journals, non-approved attendance, reports
        if (!isHead && !isAdmin && !(isEducator && isOwner)) {
          throw Object.assign(new Error('Anda tidak memiliki izin mengubah dokumen milik pengguna lain.'), {
            statusCode: 403,
          });
        }
      }
    }
  }
  if (collection === 'notifications') {
    const allowedTarget =
      existing.targetUid === actor.uid || existing.targetUid === '' || role === 'SUPER_ADMIN';
    if (!allowedTarget) {
      throw Object.assign(new Error('Akses notifikasi ditolak.'), { statusCode: 403 });
    }
  }

  const ts = makeTimestampObj();
  const nextDoc: Record<string, unknown> = {
    ...existing,
    ...updates,
    id,
    createdAt: existing.createdAt,
    createdBy: existing.createdBy,
    updatedAt: ts,
    updatedBy: actor.uid,
  };

  db.prepare(`UPDATE documents SET data = ?, updated_at = ? WHERE collection = ? AND id = ?`).run(
    JSON.stringify(nextDoc),
    ts.iso,
    collection,
    id
  );
  return nextDoc;
}

export function deleteCollectionDocument(collection: string, id: string, actor: ServerUserProfile): void {
  if (!ALLOWED_COLLECTIONS.has(collection) || !isValidId(id)) {
    throw Object.assign(new Error('Parameter tidak valid.'), { statusCode: 400 });
  }
  if (collection !== 'notifications' || actor.role !== 'SUPER_ADMIN') {
    throw Object.assign(new Error('Penghapusan permanen tidak diizinkan; gunakan arsip status.'), { statusCode: 403 });
  }
  db.prepare(`DELETE FROM documents WHERE collection = ? AND id = ?`).run(collection, id);
}

export function generateServerDocId(): string {
  return crypto.randomUUID().replace(/-/g, '').slice(0, 20);
}
