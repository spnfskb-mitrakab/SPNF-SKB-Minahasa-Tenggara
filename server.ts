import 'dotenv/config';
import express, { type Request, type Response, type NextFunction } from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI, Type } from '@google/genai';
import {
  batchCreatePresetsByAdmin,
  bootstrapInitialSystem,
  changeOwnPasswordByUser,
  createAccountByAdmin,
  createCollectionDocument,
  deleteCollectionDocument,
  getCollectionDocument,
  getPublicInstitutionBranding,
  isBootstrapNeeded,
  listAllUsers,
  listCollectionDocuments,
  loginWithUsernamePassword,
  resetPasswordByAdmin,
  updateCollectionDocument,
  updateOwnProfileByUser,
  updateUserByAdmin,
  verifySessionToken,
  type ServerUserProfile,
  type ServerUserRole,
} from './server/dbStore';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const getGeminiClient = () => {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY belum dikonfigurasi pada server.');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
};

interface AuthenticatedRequest extends Request {
  user?: ServerUserProfile;
}

// In-memory sliding window rate limiter for AI endpoints (max 30 req / 15 min per uid)
const rateBuckets = new Map<string, number[]>();
const RATE_WINDOW_MS = 15 * 60 * 1000;
const RATE_MAX_REQUESTS = 30;

function aiRateLimiter(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  const uid = req.user?.uid || req.ip || 'anon';
  const now = Date.now();
  const timestamps = (rateBuckets.get(uid) || []).filter((t) => now - t < RATE_WINDOW_MS);
  if (timestamps.length >= RATE_MAX_REQUESTS) {
    res.status(429).json({
      error: 'Batas permintaan AI tercapai (maksimal 30 permintaan per 15 menit). Silakan coba lagi beberapa saat.',
    });
    return;
  }
  timestamps.push(now);
  rateBuckets.set(uid, timestamps);
  next();
}

function requireAuth(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  const authHeader = req.headers.authorization || '';
  if (!authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Autentikasi diperlukan. Token tidak ditemukan.' });
    return;
  }
  const token = authHeader.slice(7).trim();
  if (!token) {
    res.status(401).json({ error: 'Token autentikasi tidak valid.' });
    return;
  }
  const user = verifySessionToken(token);
  if (!user) {
    res.status(401).json({ error: 'Sesi autentikasi tidak valid atau telah kedaluwarsa.' });
    return;
  }
  req.user = user;
  next();
}

function requireRole(...roles: ServerUserRole[]) {
  return (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    if (!req.user) {
      res.status(401).json({ error: 'Autentikasi diperlukan.' });
      return;
    }
    if (!roles.includes(req.user.role)) {
      res.status(403).json({ error: 'Peran Anda tidak memiliki izin untuk aksi ini.' });
      return;
    }
    next();
  };
}

function sendRouteError(res: Response, err: unknown, fallbackMessage: string) {
  const statusCode =
    typeof err === 'object' && err !== null && 'statusCode' in err
      ? Number((err as { statusCode: unknown }).statusCode) || 400
      : 400;
  const message = err instanceof Error ? err.message : fallbackMessage;
  res.status(statusCode).json({ error: message || fallbackMessage });
}

function safeStr(val: unknown, maxLen = 4000): string {
  if (typeof val !== 'string') return '';
  return val.trim().slice(0, maxLen);
}

const SYSTEM_BASE_INSTRUCTION = `Anda adalah Asisten Administrasi Pendidikan resmi untuk SPNF SKB Minahasa Tenggara (SIMPEL SKB MITRA).
Aturan Wajib:
1. Gunakan Bahasa Indonesia formal, baku, santun, dan sesuai kaidah administrasi pendidikan Indonesia.
2. Sesuaikan dengan jenjang kesetaraan (Paket A / B / C) dan Fase (A–F) yang diberikan.
3. JANGAN PERNAH mengarang nomor peraturan resmi, Capaian Pembelajaran (CP) resmi, nilai peserta didik, atau data kehadiran.
4. Gunakan HANYA data kurikulum, CP/TP/ATP, skor asesmen, dan catatan yang diberikan oleh pengguna/sistem.
5. Jika informasi penting belum lengkap atau tidak tersedia, nyatakan secara jujur dan minta pengguna melengkapinya.
6. Seluruh keluaran AI berstatus DRAF dan memerlukan peninjauan serta persetujuan pendidik/pamong belajar sebelum disahkan.
7. Jangan meminta atau memproses data pribadi sensitif siswa yang tidak relevan (alamat rumah, nomor telepon, nama orang tua).`;

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '2mb' }));
  app.use('/api', (_req: Request, res: Response, next: NextFunction) => {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
    res.setHeader('Pragma', 'no-cache');
    next();
  });
  app.use((err: unknown, _req: Request, res: Response, next: (e?: unknown) => void) => {
    if (err instanceof SyntaxError && 'body' in (err as object)) {
      res.status(400).json({ error: 'Format payload JSON tidak valid.' });
      return;
    }
    next(err);
  });

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({ ok: true, service: 'simpel-skb-mitra' });
  });

  // ============================================================
  // Native Server-Side Username & Password Auth + User Endpoints
  // ============================================================

  app.get('/api/auth/status', (_req: Request, res: Response) => {
    try {
      res.json({
        bootstrapNeeded: isBootstrapNeeded(),
        publicInstitution: getPublicInstitutionBranding(),
      });
    } catch (err) {
      sendRouteError(res, err, 'Gagal memeriksa status aktivasi sistem.');
    }
  });

  app.post('/api/auth/bootstrap', (req: Request, res: Response) => {
    try {
      const result = bootstrapInitialSystem({
        superAdminUsername: safeStr(req.body?.superAdminUsername, 40),
        superAdminName: safeStr(req.body?.superAdminName, 150),
        superAdminPassword: String(req.body?.superAdminPassword || ''),
        includeInstitutionalPresets: Boolean(req.body?.includeInstitutionalPresets),
        presetAccounts: Array.isArray(req.body?.presetAccounts) ? req.body.presetAccounts : [],
      });
      res.status(201).json(result);
    } catch (err) {
      sendRouteError(res, err, 'Gagal mengaktifkan akun awal lembaga.');
    }
  });

  app.post('/api/auth/login', (req: Request, res: Response) => {
    try {
      const username = safeStr(req.body?.username, 120);
      const password = typeof req.body?.password === 'string' ? req.body.password : '';
      if (!username || !password) {
        res.status(400).json({ error: 'Username dan kata sandi wajib diisi.' });
        return;
      }
      const result = loginWithUsernamePassword(username, password);
      res.json(result);
    } catch (err) {
      sendRouteError(res, err, 'Gagal memverifikasi username dan kata sandi.');
    }
  });

  app.get('/api/auth/me', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    res.json({ user: req.user });
  });

  app.put('/api/auth/profile', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    try {
      const updated = updateOwnProfileByUser(req.user!.uid, {
        fullName: safeStr(req.body?.fullName, 150),
        nip: typeof req.body?.nip === 'string' ? req.body.nip : undefined,
        employmentStatus: typeof req.body?.employmentStatus === 'string' ? req.body.employmentStatus : undefined,
        contactEmail: typeof req.body?.contactEmail === 'string' ? req.body.contactEmail : undefined,
        phone: typeof req.body?.phone === 'string' ? req.body.phone : undefined,
        bio: typeof req.body?.bio === 'string' ? req.body.bio : undefined,
      });
      res.json({ user: updated });
    } catch (err) {
      sendRouteError(res, err, 'Gagal memperbarui profil pribadi.');
    }
  });

  app.put('/api/auth/password', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    try {
      const currentPassword = typeof req.body?.currentPassword === 'string' ? req.body.currentPassword : '';
      const newPassword = typeof req.body?.newPassword === 'string' ? req.body.newPassword : '';
      changeOwnPasswordByUser(req.user!.uid, currentPassword, newPassword);
      res.json({ ok: true });
    } catch (err) {
      sendRouteError(res, err, 'Gagal memperbarui kata sandi.');
    }
  });

  app.get(
    '/api/auth/users',
    requireAuth,
    requireRole('SUPER_ADMIN', 'HEAD_OF_INSTITUTION', 'ACADEMIC_ADMIN'),
    (_req: AuthenticatedRequest, res: Response) => {
      try {
        res.json({ users: listAllUsers() });
      } catch (err) {
        sendRouteError(res, err, 'Gagal memuat daftar pengguna.');
      }
    }
  );

  app.post('/api/auth/users', requireAuth, requireRole('SUPER_ADMIN'), (req: AuthenticatedRequest, res: Response) => {
    try {
      const created = createAccountByAdmin(
        {
          username: safeStr(req.body?.username, 40),
          password: typeof req.body?.password === 'string' ? req.body.password : '',
          fullName: safeStr(req.body?.fullName, 150),
          role: req.body?.role,
          nip: safeStr(req.body?.nip, 64),
          employmentStatus: safeStr(req.body?.employmentStatus, 80),
          contactEmail: safeStr(req.body?.contactEmail, 160),
          phone: safeStr(req.body?.phone, 40),
          assignedSubjects: Array.isArray(req.body?.assignedSubjects) ? req.body.assignedSubjects : [],
          assignedGroups: Array.isArray(req.body?.assignedGroups) ? req.body.assignedGroups : [],
          active: req.body?.active !== false,
        },
        req.user!
      );
      res.status(201).json({ user: created });
    } catch (err) {
      sendRouteError(res, err, 'Gagal membuat akun pengguna.');
    }
  });

  app.post(
    '/api/auth/bootstrap-presets',
    requireAuth,
    requireRole('SUPER_ADMIN'),
    (req: AuthenticatedRequest, res: Response) => {
      try {
        const items = Array.isArray(req.body?.items) ? req.body.items : [];
        const result = batchCreatePresetsByAdmin(items, req.user!);
        res.json(result);
      } catch (err) {
        sendRouteError(res, err, 'Gagal membuat akun standar lembaga.');
      }
    }
  );

  app.put('/api/auth/users/:uid', requireAuth, requireRole('SUPER_ADMIN'), (req: AuthenticatedRequest, res: Response) => {
    try {
      const updated = updateUserByAdmin(req.params.uid, req.body || {}, req.user!);
      res.json({ user: updated });
    } catch (err) {
      sendRouteError(res, err, 'Gagal memperbarui data pengguna.');
    }
  });

  app.put(
    '/api/auth/users/:uid/password',
    requireAuth,
    requireRole('SUPER_ADMIN'),
    (req: AuthenticatedRequest, res: Response) => {
      try {
        const newPassword = typeof req.body?.newPassword === 'string' ? req.body.newPassword : '';
        resetPasswordByAdmin(req.params.uid, newPassword, req.user!);
        res.json({ ok: true });
      } catch (err) {
        sendRouteError(res, err, 'Gagal mengatur ulang kata sandi pengguna.');
      }
    }
  );

  // ============================================================
  // Server-Side RBAC Document CRUD Endpoints
  // ============================================================

  app.get('/api/db/:collection', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    try {
      const items = listCollectionDocuments(req.params.collection, req.user!);
      res.json({ items });
    } catch (err) {
      sendRouteError(res, err, 'Gagal membaca data koleksi.');
    }
  });

  app.get('/api/db/:collection/:id', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    try {
      const item = getCollectionDocument(req.params.collection, req.params.id, req.user!);
      res.json({ item });
    } catch (err) {
      sendRouteError(res, err, 'Gagal membaca dokumen.');
    }
  });

  app.post('/api/db/:collection', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    try {
      const requestedId = typeof req.body?.id === 'string' ? req.body.id : undefined;
      const body = req.body?.data && typeof req.body.data === 'object' ? req.body.data : req.body;
      const item = createCollectionDocument(req.params.collection, requestedId, body || {}, req.user!);
      res.status(201).json({ item });
    } catch (err) {
      sendRouteError(res, err, 'Gagal menyimpan dokumen baru.');
    }
  });

  app.patch('/api/db/:collection/:id', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    try {
      const updates = req.body?.data && typeof req.body.data === 'object' ? req.body.data : req.body;
      const item = updateCollectionDocument(req.params.collection, req.params.id, updates || {}, req.user!);
      res.json({ item });
    } catch (err) {
      sendRouteError(res, err, 'Gagal memperbarui dokumen.');
    }
  });

  app.delete('/api/db/:collection/:id', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    try {
      deleteCollectionDocument(req.params.collection, req.params.id, req.user!);
      res.json({ ok: true });
    } catch (err) {
      sendRouteError(res, err, 'Gagal menghapus dokumen.');
    }
  });

  // 1. AI Generate Lesson Plan (RPP / Modul Ajar)
  app.post('/api/ai/lesson-plan', requireAuth, aiRateLimiter, async (req: AuthenticatedRequest, res: Response) => {
    try {
      const institutionName = safeStr(req.body?.institutionName, 150);
      const academicYear = safeStr(req.body?.academicYear, 40);
      const semester = safeStr(req.body?.semester, 30);
      const program = safeStr(req.body?.program, 40);
      const phase = safeStr(req.body?.phase, 10);
      const subjectName = safeStr(req.body?.subjectName, 150);
      const topic = safeStr(req.body?.topic, 250);
      const durationMinutes = Number(req.body?.durationMinutes || 90);
      const learningMode = safeStr(req.body?.learningMode, 30);
      const cp = safeStr(req.body?.cp, 4000);
      const tp = safeStr(req.body?.tp, 4000);
      const atp = safeStr(req.body?.atp, 4000);
      const materialsRef = safeStr(req.body?.materials, 4000);
      const assessmentRef = safeStr(req.body?.assessmentRef, 2000);
      const studentCharacteristics = safeStr(req.body?.studentCharacteristics, 1000);

      if (!program || !phase || !subjectName || !topic) {
        res.status(400).json({ error: 'Program, Fase, Mata Pelajaran, dan Topik wajib diisi.' });
        return;
      }

      if (!cp) {
        res.status(400).json({
          error: 'Capaian Pembelajaran (CP) resmi belum tersedia. Sesuai kebijakan kurikulum, harap masukkan atau pilih referensi CP resmi terlebih dahulu sebelum membuat draf RPP dengan AI.',
          missingField: 'cp',
        });
        return;
      }

      const ai = getGeminiClient();
      const prompt = `Susun draf Rencana Pembelajaran / Modul Ajar terstruktur untuk ${institutionName || 'SPNF SKB Minahasa Tenggara'} berdasarkan data dan referensi kurikulum resmi berikut (JANGAN mengarang CP resmi di luar yang disediakan):
- Tahun Pelajaran & Semester: ${academicYear || '-'} / ${semester || '-'}
- Program: ${program}
- Fase: ${phase}
- Mata Pelajaran: ${subjectName}
- Topik/Materi Pokok: ${topic}
- Alokasi Waktu: ${durationMinutes} menit
- Mode Pembelajaran: ${learningMode}
- Capaian Pembelajaran (CP) Resmi yang Disediakan: ${cp}
- Tujuan Pembelajaran (TP): ${tp || '(Belum disediakan secara rinci — turunkan secara logis dari CP yang disediakan di atas dan tandai agar ditinjau pendidik)'}
- Alur Tujuan Pembelajaran (ATP) Referensi: ${atp || '(Belum disediakan — susun alur bertahap yang selaras dengan TP dan topik di atas)'}
- Materi Pokok Referensi: ${materialsRef || '(Kembangkan ringkasan materi sesuai topik dan CP)'}
- Referensi Asesmen Kurikulum: ${assessmentRef || '(Susun strategi asesmen diagnostik, formatif, dan sumatif yang selaras)'}
- Karakteristik Peserta Didik: ${studentCharacteristics || 'Peserta didik pendidikan kesetaraan dengan latar belakang beragam'}

Pastikan kegiatan pembelajaran mendukung prinsip Pembelajaran Mendalam (Deep Learning):
1. Berkesadaran (Mindful Learning)
2. Bermakna (Meaningful Learning)
3. Menggembirakan (Joyful Learning)
4. Pengembangan Holistik & Diferensiasi.`;

      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: prompt,
        config: {
          systemInstruction: SYSTEM_BASE_INSTRUCTION,
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              atp: { type: Type.STRING, description: 'Alur Tujuan Pembelajaran (pertahankan referensi ATP jika ada, atau susun alur bertahap dari CP/TP yang diberikan).' },
              objectives: { type: Type.STRING, description: 'Tujuan pembelajaran terukur berdasarkan CP/TP yang diberikan.' },
              materials: { type: Type.STRING, description: 'Ringkasan materi pembelajaran inti.' },
              methods: { type: Type.STRING, description: 'Metode dan pendekatan pembelajaran sesuai mode.' },
              activities: { type: Type.STRING, description: 'Langkah kegiatan pendahuluan, inti, dan penutup.' },
              resources: { type: Type.STRING, description: 'Sumber belajar yang disarankan.' },
              media: { type: Type.STRING, description: 'Media dan alat bantu belajar.' },
              assessmentStrategy: { type: Type.STRING, description: 'Strategi asesmen awal, proses (formatif), dan akhir (sumatif).' },
              differentiation: { type: Type.STRING, description: 'Strategi diferensiasi konten, proses, atau produk bagi warga belajar.' },
              deepLearningMindful: { type: Type.STRING, description: 'Penerapan prinsip berkesadaran (mindful learning).' },
              deepLearningMeaningful: { type: Type.STRING, description: 'Penerapan prinsip bermakna (meaningful learning).' },
              deepLearningJoyful: { type: Type.STRING, description: 'Penerapan prinsip menggembirakan (joyful learning).' },
              reflection: { type: Type.STRING, description: 'Panduan pertanyaan refleksi pendidik dan peserta didik.' },
              followUp: { type: Type.STRING, description: 'Rencana tindak lanjut pengayaan atau pendampingan.' },
            },
            required: [
              'atp',
              'objectives',
              'materials',
              'methods',
              'activities',
              'resources',
              'media',
              'assessmentStrategy',
              'differentiation',
              'deepLearningMindful',
              'deepLearningMeaningful',
              'deepLearningJoyful',
              'reflection',
              'followUp',
            ],
          },
        },
      });

      const parsed = JSON.parse((response.text || '{}').trim());
      res.json({ draft: parsed });
    } catch (err) {
      console.error('Gemini lesson-plan error:', err);
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Gagal menghasilkan draf RPP melalui layanan AI.',
      });
    }
  });

  // 2. AI Teaching Journal Formatter
  app.post('/api/ai/journal-draft', requireAuth, aiRateLimiter, async (req: AuthenticatedRequest, res: Response) => {
    try {
      const program = safeStr(req.body?.program, 60);
      const subjectName = safeStr(req.body?.subjectName, 150);
      const topic = safeStr(req.body?.topic, 250);
      const rawNotes = safeStr(req.body?.rawNotes, 3000);
      const obstaclesNotes = safeStr(req.body?.obstaclesNotes, 1500);

      if (!rawNotes) {
        res.status(400).json({ error: 'Catatan singkat kegiatan wajib diisi agar AI dapat menyusun bahasa administrasi.' });
        return;
      }

      const ai = getGeminiClient();
      const prompt = `Ubah catatan singkat kegiatan mengajar berikut menjadi redaksi Jurnal Mengajar Harian yang rapi, formal, dan administratif dalam Bahasa Indonesia.
PENTING: Pertahankan makna asli catatan pendidik. JANGAN menambah atau mengarang kegiatan yang tidak tertulis di catatan.
- Program: ${program || '-'}
- Mata Pelajaran: ${subjectName || '-'}
- Topik: ${topic || '-'}
- Catatan Kegiatan Pendidik: ${rawNotes}
- Catatan Kendala/Hambatan: ${obstaclesNotes || 'Tidak ada catatan kendala khusus.'}`;

      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: prompt,
        config: {
          systemInstruction: SYSTEM_BASE_INSTRUCTION,
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              activities: { type: Type.STRING, description: 'Uraian kegiatan terlaksana dengan bahasa administrasi formal sesuai catatan.' },
              outcomes: { type: Type.STRING, description: 'Capaian pembelajaran dari kegiatan yang tercatat.' },
              obstacles: { type: Type.STRING, description: 'Rumusan hambatan/kendala pembelajaran.' },
              followUp: { type: Type.STRING, description: 'Saran tindak lanjut praktis.' },
              reflection: { type: Type.STRING, description: 'Kalimat refleksi profesional pendidik.' },
            },
            required: ['activities', 'outcomes', 'obstacles', 'followUp', 'reflection'],
          },
        },
      });

      const parsed = JSON.parse((response.text || '{}').trim());
      res.json({ draft: parsed });
    } catch (err) {
      console.error('Gemini journal-draft error:', err);
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Gagal menyusun draf jurnal mengajar.',
      });
    }
  });

  // 3. AI Assessment Questions, Answer Key & Rubric Generator
  app.post('/api/ai/assessment', requireAuth, aiRateLimiter, async (req: AuthenticatedRequest, res: Response) => {
    try {
      const program = safeStr(req.body?.program, 60);
      const phase = safeStr(req.body?.phase, 10);
      const subjectName = safeStr(req.body?.subjectName, 150);
      const category = safeStr(req.body?.category, 60);
      const learningObjectives = safeStr(req.body?.learningObjectives, 2500);
      const topic = safeStr(req.body?.topic, 250);
      const cp = safeStr(req.body?.cp, 3000);
      const tp = safeStr(req.body?.tp, 3000);
      const questionCount = Math.max(1, Math.min(15, Number(req.body?.questionCount || 5)));
      const questionType = safeStr(req.body?.questionType, 40) || 'ESSAY';
      const difficulty = safeStr(req.body?.difficulty, 20) || 'MEDIUM';

      if (!learningObjectives && !topic && !tp) {
        res.status(400).json({ error: 'Tujuan Pembelajaran atau Topik Asesmen wajib diisi.' });
        return;
      }

      const ai = getGeminiClient();
      const prompt = `Buat draf instrumen asesmen, kunci jawaban, rubrik penskoran, dan daftar butir soal terstruktur untuk pendidikan kesetaraan SPNF SKB Minahasa Tenggara:
- Program & Fase: ${program} Fase ${phase}
- Mata Pelajaran: ${subjectName}
- Kategori Asesmen: ${category}
- Topik: ${topic || '-'}
- Jumlah Butir Soal Diminta: ${questionCount} butir
- Tipe Soal Utama: ${questionType}
- Tingkat Kesulitan: ${difficulty}
- CP Referensi (jika ada): ${cp || '(Tidak dilampirkan)'}
- TP Referensi (jika ada): ${tp || '(Tidak dilampirkan)'}
- Tujuan Pembelajaran yang Diukur: ${learningObjectives || tp || 'Mengacu pada topik di atas; harap ditinjau pendidik.'}

Pastikan setiap soal dilengkapi kunci jawaban yang akurat dan rubrik penskoran dengan bobot/skor maksimal per butir.`;

      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: prompt,
        config: {
          systemInstruction: SYSTEM_BASE_INSTRUCTION,
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              instrument: { type: Type.STRING, description: 'Naskah utuh instrumen / butir soal atau tugas asesmen terstruktur siap pakai.' },
              answerKey: { type: Type.STRING, description: 'Kunci jawaban lengkap beserta pembahasan singkat per butir soal.' },
              rubric: { type: Type.STRING, description: 'Rubrik penilaian dengan kriteria ketercapaian dan skala penskoran yang jelas.' },
              structuredQuestions: {
                type: Type.ARRAY,
                description: 'Daftar butir soal terstruktur agar dapat disimpan langsung ke Bank Soal.',
                items: {
                  type: Type.OBJECT,
                  properties: {
                    questionType: { type: Type.STRING, description: 'Salah satu dari MULTIPLE_CHOICE, SHORT_ANSWER, ESSAY, PRACTICE.' },
                    difficulty: { type: Type.STRING, description: 'Salah satu dari EASY, MEDIUM, HARD.' },
                    topic: { type: Type.STRING, description: 'Topik ringkas butir soal.' },
                    questionText: { type: Type.STRING, description: 'Teks pertanyaan/tugas butir soal.' },
                    options: {
                      type: Type.ARRAY,
                      items: { type: Type.STRING },
                      description: 'Opsi jawaban (isi A-D jika pilihan ganda, kosongkan [] jika bukan pilihan ganda).',
                    },
                    answerKey: { type: Type.STRING, description: 'Kunci jawaban spesifik butir ini.' },
                    rubric: { type: Type.STRING, description: 'Pedoman penskoran spesifik butir ini.' },
                    maxScore: { type: Type.NUMBER, description: 'Skor maksimal butir ini.' },
                  },
                  required: ['questionType', 'difficulty', 'topic', 'questionText', 'options', 'answerKey', 'rubric', 'maxScore'],
                },
              },
            },
            required: ['instrument', 'answerKey', 'rubric', 'structuredQuestions'],
          },
        },
      });

      const parsed = JSON.parse((response.text || '{}').trim());
      res.json({ draft: parsed });
    } catch (err) {
      console.error('Gemini assessment error:', err);
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Gagal membuat draf instrumen asesmen.',
      });
    }
  });

  // 3b. AI Learning Outcomes Analysis, Remedial, Enrichment & Individual Competency Descriptions
  app.post('/api/ai/assessment-analysis', requireAuth, aiRateLimiter, async (req: AuthenticatedRequest, res: Response) => {
    try {
      const program = safeStr(req.body?.program, 60);
      const phase = safeStr(req.body?.phase, 10);
      const subjectName = safeStr(req.body?.subjectName, 150);
      const topic = safeStr(req.body?.topic, 250);
      const learningObjectives = safeStr(req.body?.learningObjectives, 2000);
      const passingGrade = Number(req.body?.passingGrade || 70);
      const rawScores = Array.isArray(req.body?.anonymizedScores) ? req.body.anonymizedScores.slice(0, 80) : [];

      if (rawScores.length === 0) {
        res.status(400).json({
          error: 'Belum ada nilai asesmen nyata yang diinput. AI hanya dapat menganalisis data nilai yang benar-benar tercatat.',
        });
        return;
      }

      // Strictly strip PII — only anonymized label + numerical/rubric/achieved metrics
      const sanitized = rawScores.map((s: Record<string, unknown>, idx: number) => ({
        label: safeStr(s.label, 40) || `Peserta Didik #${idx + 1}`,
        numericScore: typeof s.numericScore === 'number' ? s.numericScore : null,
        rubricLevel: safeStr(s.rubricLevel, 80),
        achieved: typeof s.achieved === 'boolean' ? s.achieved : null,
        descriptiveNote: safeStr(s.descriptiveNote, 300),
      }));

      const ai = getGeminiClient();
      const prompt = `Analisis hasil asesmen nyata peserta didik pendidikan kesetaraan SPNF SKB Minahasa Tenggara berikut (data telah dianonimkan tanpa PII).
Aturan keras: Gunakan HANYA skor dan status ketercapaian nyata di bawah ini. JANGAN PERNAH mengarang skor atau peserta didik baru.

- Program & Fase: ${program} Fase ${phase}
- Mata Pelajaran: ${subjectName}
- Topik / Fokus Asesmen: ${topic || '-'}
- Tujuan Pembelajaran: ${learningObjectives || '-'}
- KKTP (Nilai Minimal Ketuntasan): ${passingGrade}
- Data Nilai Teranonimisasi: ${JSON.stringify(sanitized)}

Berikan:
1. Analisis menyeluruh capaian hasil belajar berdasarkan distribusi nilai nyata.
2. Rekomendasi kegiatan remedial konkret bagi peserta didik di bawah KKTP (atau sebutkan jika seluruh peserta didik telah tuntas).
3. Rekomendasi kegiatan pengayaan kontekstual bagi peserta didik yang telah tuntas/melampaui KKTP.
4. Deskripsi capaian kompetensi per label peserta didik (memetakan 1-ke-1 ke setiap label di atas).`;

      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: prompt,
        config: {
          systemInstruction: SYSTEM_BASE_INSTRUCTION,
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              outcomeAnalysis: { type: Type.STRING, description: 'Analisis mendalam capaian hasil belajar kelompok berdasarkan data nilai nyata.' },
              masteryRateNote: { type: Type.STRING, description: 'Ringkasan tingkat ketuntasan dan pola capaian terhadap KKTP.' },
              remedialRecommendations: { type: Type.STRING, description: 'Strategi dan langkah kegiatan remedial yang relevan.' },
              enrichmentRecommendations: { type: Type.STRING, description: 'Strategi dan langkah kegiatan pengayaan kontekstual.' },
              studentDescriptions: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    label: { type: Type.STRING, description: 'Label peserta didik teranonimisasi persis seperti input.' },
                    competencyDescription: { type: Type.STRING, description: 'Deskripsi capaian kompetensi singkat untuk peserta didik tersebut.' },
                  },
                  required: ['label', 'competencyDescription'],
                },
              },
            },
            required: ['outcomeAnalysis', 'masteryRateNote', 'remedialRecommendations', 'enrichmentRecommendations', 'studentDescriptions'],
          },
        },
      });

      const parsed = JSON.parse((response.text || '{}').trim());
      res.json({ analysis: parsed });
    } catch (err) {
      console.error('Gemini assessment-analysis error:', err);
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Gagal menganalisis hasil belajar melalui Gemini AI.',
      });
    }
  });

  // 4. AI Student Competency Description (strictly grounded in real scores & attendance)
  app.post('/api/ai/competency-summary', requireAuth, aiRateLimiter, async (req: AuthenticatedRequest, res: Response) => {
    try {
      const program = safeStr(req.body?.program, 60);
      const phase = safeStr(req.body?.phase, 10);
      const subjectSummaries = Array.isArray(req.body?.subjectSummaries) ? req.body.subjectSummaries.slice(0, 30) : [];
      const attendanceText = safeStr(req.body?.attendanceText, 400);
      const teacherNotes = safeStr(req.body?.teacherNotes, 1500);

      if (subjectSummaries.length === 0) {
        res.status(400).json({
          error: 'Data nilai asesmen nyata belum tersedia untuk menyusun deskripsi kompetensi. Harap input skor asesmen terlebih dahulu.',
        });
        return;
      }

      // Strip any PII fields before sending to Gemini
      const sanitizedSummaries = subjectSummaries.map((item: Record<string, unknown>) => ({
        subject: safeStr(item.subjectName, 120),
        formativeAvg: typeof item.formativeAvg === 'number' ? item.formativeAvg : null,
        summativeAvg: typeof item.summativeAvg === 'number' ? item.summativeAvg : null,
        endOfSemesterAvg: typeof item.endOfSemesterAvg === 'number' ? item.endOfSemesterAvg : null,
        finalScore: typeof item.finalScore === 'number' ? item.finalScore : null,
        achieved: typeof item.achieved === 'boolean' ? item.achieved : null,
        note: safeStr(item.note, 300),
      }));

      const ai = getGeminiClient();
      const prompt = `Susun ringkasan narasi deskripsi capaian kompetensi dan rekomendasi tindak lanjut untuk rapor peserta didik (tanpa menyebut nama pribadi atau identitas sensitif):
- Program & Fase: ${program} Fase ${phase}
- Rekap Presensi: ${attendanceText || 'Tidak tersedia'}
- Catatan Pendidik: ${teacherNotes || 'Tidak ada catatan tambahan'}
- Data Hasil Asesmen Nyata: ${JSON.stringify(sanitizedSummaries)}

Gunakan HANYA angka dan fakta dari data di atas. JANGAN mengarang nilai atau prestasi tambahan.`;

      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: prompt,
        config: {
          systemInstruction: SYSTEM_BASE_INSTRUCTION,
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              competencyDescription: { type: Type.STRING, description: 'Deskripsi narasi capaian kompetensi berdasarkan data nyata.' },
              followUpRecommendation: { type: Type.STRING, description: 'Rekomendasi pendampingan atau pengayaan belajar.' },
            },
            required: ['competencyDescription', 'followUpRecommendation'],
          },
        },
      });

      const parsed = JSON.parse((response.text || '{}').trim());
      res.json({ draft: parsed });
    } catch (err) {
      console.error('Gemini competency-summary error:', err);
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Gagal menghasilkan deskripsi kompetensi.',
      });
    }
  });

  // 5. General Educational Administration AI Assistant (supports all 10 capabilities with real context)
  app.post('/api/ai/assistant', requireAuth, aiRateLimiter, async (req: AuthenticatedRequest, res: Response) => {
    try {
      const taskType = safeStr(req.body?.taskType, 100);
      const program = safeStr(req.body?.program, 60);
      const phase = safeStr(req.body?.phase, 20);
      const contextData = safeStr(req.body?.contextData, 8000);
      const instruction = safeStr(req.body?.instruction, 2500);

      if (!instruction) {
        res.status(400).json({ error: 'Instruksi atau pertanyaan asisten wajib diisi.' });
        return;
      }

      const ai = getGeminiClient();
      const prompt = `Tugas Administrasi Pendidikan: ${taskType || 'Konsultasi Umum'}
Program & Fase: ${program || '-'} ${phase && phase !== 'ALL' ? `Fase ${phase}` : ''}
Konteks Data Nyata Terverifikasi dari Database Lembaga (JANGAN mengarang angka atau fakta di luar data berikut):
${contextData || '(Tidak ada lampiran data tambahan — jika data nyata tidak tersedia, nyatakan dengan jujur dan beri kerangka siap isi tanpa angka fiktif)'}

Permintaan Pengguna:
${instruction}`;

      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: prompt,
        config: {
          systemInstruction: SYSTEM_BASE_INSTRUCTION,
        },
      });

      res.json({ text: response.text || '' });
    } catch (err) {
      console.error('Gemini assistant error:', err);
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Gagal memproses permintaan asisten AI.',
      });
    }
  });

  // 6. AI Monthly / Semester Institutional Academic Report Generator (strictly grounded in real Firestore records)
  app.post('/api/ai/institutional-report', requireAuth, aiRateLimiter, async (req: AuthenticatedRequest, res: Response) => {
    try {
      const institutionName = safeStr(req.body?.institutionName, 150) || 'SPNF SKB Minahasa Tenggara';
      const periodScope = req.body?.periodScope === 'MONTHLY' ? 'MONTHLY' : 'SEMESTER';
      const periodLabel = safeStr(req.body?.periodLabel, 100);
      const filterSummary = safeStr(req.body?.filterSummary, 400);
      const additionalNotes = safeStr(req.body?.additionalNotes, 1500);
      const stats = req.body?.stats;

      if (!periodLabel || !stats || typeof stats !== 'object') {
        res.status(400).json({ error: 'Label periode dan statistik nyata lembaga wajib tersedia untuk menyusun laporan.' });
        return;
      }

      const safeStats = JSON.stringify(stats).slice(0, 9000);
      const scopeLabel = periodScope === 'MONTHLY' ? 'Laporan Pembelajaran Bulanan' : 'Laporan Akademik Semester';

      const ai = getGeminiClient();
      const prompt = `Susun draf resmi ${scopeLabel} untuk ${institutionName} pada periode "${periodLabel}".
Cakupan Filter Aktif: ${filterSummary || 'Seluruh Program & Rombel'}
Catatan Pimpinan / Konteks Tambahan: ${additionalNotes || 'Tidak ada catatan tambahan.'}

ATURAN MUTLAK KEAKURATAN DATA:
1. Gunakan HANYA angka, persentase, jumlah pendidik, jumlah siswa, statistik kehadiran, progres RPP/jurnal, data asesmen, dan perbandingan rombel dari data JSON terverifikasi di bawah ini.
2. JANGAN PERNAH mengarang statistik, menaikkan angka capaian, menambahkan prestasi fiktif, atau mengisi nilai rata-rata jika tertulis null / "Belum ada".
3. Jika suatu indikator bernilai 0 atau null, jelaskan secara objektif bahwa pencatatan pada indikator tersebut belum terisi pada periode/filter ini.
4. Seluruh teks berstatus DRAF untuk ditinjau dan disunting Kepala SPNF SKB sebelum disahkan.

Data Statistik Nyata Lembaga (Terverifikasi dari Firestore):
${safeStats}`;

      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: prompt,
        config: {
          systemInstruction: SYSTEM_BASE_INSTRUCTION,
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              title: { type: Type.STRING, description: 'Judul resmi laporan bulanan atau semester.' },
              executiveSummary: { type: Type.STRING, description: 'Ringkasan eksekutif kondisi lembaga berbasis angka nyata.' },
              learningActivitiesSummary: { type: Type.STRING, description: 'Ringkasan aktivitas belajar, RPP, dan jurnal mengajar.' },
              attendanceAndParticipationAnalysis: { type: Type.STRING, description: 'Analisis kehadiran peserta didik berdasarkan statistik presensi nyata.' },
              assessmentAndAchievementAnalysis: { type: Type.STRING, description: 'Analisis pelaksanaan asesmen, skor, dan ketuntasan nyata.' },
              teacherMonitoringNotes: { type: Type.STRING, description: 'Catatan pemantauan kinerja dan aktivitas pendidik/pamong belajar.' },
              groupComparisonInsights: { type: Type.STRING, description: 'Perbandingan antar rombongan belajar sesuai data nyata.' },
              recommendationsAndActionPlan: { type: Type.STRING, description: 'Rekomendasi intervensi pembelajaran dan tindak lanjut kelembagaan.' },
              fullEditableDraft: { type: Type.STRING, description: 'Naskah laporan utuh terstruktur rapi siap disunting sebelum pengesahan final.' },
            },
            required: [
              'title',
              'executiveSummary',
              'learningActivitiesSummary',
              'attendanceAndParticipationAnalysis',
              'assessmentAndAchievementAnalysis',
              'teacherMonitoringNotes',
              'groupComparisonInsights',
              'recommendationsAndActionPlan',
              'fullEditableDraft',
            ],
          },
        },
      });

      const parsed = JSON.parse((response.text || '{}').trim());
      res.json({ draft: parsed });
    } catch (err) {
      console.error('Gemini institutional-report error:', err);
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Gagal menyusun draf laporan institusional melalui Gemini AI.',
      });
    }
  });

  app.all('/api/*', (_req: Request, res: Response) => {
    res.status(404).json({ error: 'Endpoint API tidak ditemukan.' });
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  const port = Number(process.env.PORT || 3000);
  app.listen(port, '0.0.0.0', () => {
    console.log(`SIMPEL SKB MITRA server listening on port ${port}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
