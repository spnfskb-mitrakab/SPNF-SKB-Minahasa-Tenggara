import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  Mail,
  Phone,
  Save,
  ShieldCheck,
  User,
} from 'lucide-react';
import { PageHeader, StatusText } from '../../components/UI';
import { useAuth } from '../../contexts/AuthContext';
import { useToast } from '../../contexts/ToastContext';
import {
  ROLE_LABELS,
  type LearningGroup,
  type Subject,
  type UserRole,
} from '../../types';

const ROLE_CAPABILITIES: Record<UserRole, string[]> = {
  SUPER_ADMIN: [
    'Manajemen seluruh akun pengguna, peran akses (RBAC), dan pembuatan akun username/password',
    'Pengaturan profil resmi & logo SPNF SKB Minahasa Tenggara',
    'Pengelolaan penuh struktur akademik, kurikulum, jadwal, pembelajaran, asesmen, dan log audit',
    'Persetujuan dokumen RPP, Jurnal Mengajar, Koreksi Presensi, Rapor, dan Laporan Lembaga',
  ],
  HEAD_OF_INSTITUTION: [
    'Dasbor Kepala SPNF SKB dan analisis kinerja lembaga secara menyeluruh',
    'Peninjauan, persetujuan (APPROVED), dan pengembalian revisi (REVISION) RPP, Jurnal Mengajar, dan Rapor',
    'Persetujuan permintaan koreksi presensi resmi dan penyusunan Laporan Bulanan/Semester',
    'Pemantauan log audit aktivitas sistem dan pemanfaatan Asisten AI Pendidikan',
  ],
  ACADEMIC_ADMIN: [
    'Pengelolaan tahun pelajaran, semester, program Paket A/B/C, fase, mata pelajaran, rombel, dan peserta didik',
    'Penyusunan jadwal mengajar beserta deteksi konflik guru/ruangan/rombel dan kalender akademik',
    'Impor & pembaruan versi referensi kurikulum (CP/TP/ATP/SKK) serta kebijakan penilaian',
    'Dukungan penyusunan dokumen pembelajaran dan laporan akademik',
  ],
  LEARNING_TUTOR: [
    'Pengelolaan data peserta didik kesetaraan Paket A, B, dan C serta referensi kurikulum',
    'Penyusunan dan pengajuan RPP / Modul Ajar (termasuk draf Asisten AI Pendidikan)',
    'Pencatatan Jurnal Mengajar harian, Presensi siswa (beserta pengajuan koreksi), dan Bank Soal',
    'Input asesmen diagnostik/formatif/sumatif/akhir semester serta penyusunan Rapor peserta didik',
  ],
  TEACHER: [
    'Akses daftar peserta didik, jadwal mengajar, referensi kurikulum, dan kalender akademik',
    'Penyusunan dan pengajuan RPP / Modul Ajar serta Jurnal Mengajar harian',
    'Pencatatan Presensi siswa per sesi tatap muka, tutorial, dan belajar mandiri',
    'Input skor asesmen, rubrik, umpan balik kompetensi, dan penyusunan Rapor mata pelajaran',
  ],
};

export function ProfileModule({
  groups,
  subjects,
}: {
  groups: LearningGroup[];
  subjects: Subject[];
}) {
  const { userProfile, updateOwnProfile, changeOwnPassword } = useAuth();
  const { showToast } = useToast();

  const [fullName, setFullName] = useState('');
  const [nip, setNip] = useState('');
  const [employmentStatus, setEmploymentStatus] = useState('');
  const [contactEmail, setContactEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [bio, setBio] = useState('');
  const [savingProfile, setSavingProfile] = useState(false);

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPasswords, setShowPasswords] = useState(false);
  const [savingPassword, setSavingPassword] = useState(false);

  useEffect(() => {
    if (!userProfile) return;
    setFullName(userProfile.fullName || '');
    setNip(userProfile.nip || '');
    setEmploymentStatus(userProfile.employmentStatus || '');
    setContactEmail(userProfile.contactEmail || '');
    setPhone(userProfile.phone || '');
    setBio(userProfile.bio || '');
  }, [userProfile]);

  if (!userProfile) return null;

  const isPasswordAccount = true;
  const role = userProfile.role;
  const assignedGroupNames = groups
    .filter((g) => (userProfile.assignedGroups || []).includes(g.id))
    .map((g) => g.name);
  const assignedSubjectNames = subjects
    .filter((s) => (userProfile.assignedSubjects || []).includes(s.id))
    .map((s) => `${s.name} (${s.programCode.replace('_', ' ')})`);

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (fullName.trim().length < 2) {
      showToast('Nama lengkap minimal 2 karakter', 'error');
      return;
    }
    setSavingProfile(true);
    try {
      await updateOwnProfile({
        fullName,
        nip,
        employmentStatus,
        contactEmail,
        phone,
        bio,
      });
      showToast('Profil pribadi berhasil diperbarui', 'success');
    } catch (err) {
      showToast(
        'Gagal memperbarui profil',
        'error',
        err instanceof Error ? err.message : undefined
      );
    } finally {
      setSavingProfile(false);
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentPassword) {
      showToast('Masukkan kata sandi saat ini', 'error');
      return;
    }
    if (newPassword.length < 6) {
      showToast('Kata sandi baru minimal 6 karakter', 'error');
      return;
    }
    if (newPassword !== confirmPassword) {
      showToast('Konfirmasi kata sandi baru tidak cocok', 'error');
      return;
    }
    setSavingPassword(true);
    try {
      await changeOwnPassword(currentPassword, newPassword);
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      showToast('Kata sandi akun berhasil diperbarui', 'success');
    } catch (err) {
      showToast(
        'Gagal mengubah kata sandi',
        'error',
        err instanceof Error ? err.message : undefined
      );
    } finally {
      setSavingPassword(false);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Profil Saya & Pengaturan Akun"
        description="Perbarui identitas pribadi, informasi kepegawaian, kontak, dan kata sandi akun Anda."
      />

      <div className="grid gap-6 lg:grid-cols-12">
        {/* Left Profile Edit Form */}
        <div className="space-y-6 lg:col-span-7">
          <form
            onSubmit={handleSaveProfile}
            className="overflow-hidden rounded-2xl border border-slate-200/90 bg-white shadow-sm"
          >
            <div className="h-1 w-full bg-gradient-to-r from-[#2563EB] via-[#0D9488] to-[#F59E0B]" />
            <div className="border-b border-slate-200 px-6 py-4">
              <h2 className="font-display text-base font-bold text-slate-900">
                Informasi Identitas & Kepegawaian
              </h2>
              <p className="mt-0.5 text-xs text-slate-500">
                Nama lengkap dan jabatan Anda akan tampil pada RPP, Jurnal Mengajar, Presensi, dan dokumen resmi.
              </p>
            </div>

            <div className="space-y-4 p-6">
              <div className="grid grid-cols-1 gap-4 rounded-xl border border-blue-100 bg-gradient-to-r from-blue-50/70 to-teal-50/60 p-4 sm:grid-cols-2">
                <div>
                  <p className="text-[11px] font-semibold text-slate-500">Username / ID Masuk</p>
                  <p className="mt-0.5 font-mono text-sm font-bold text-slate-900">
                    {userProfile.username ? `@${userProfile.username}` : userProfile.email}
                  </p>
                </div>
                <div>
                  <p className="text-[11px] font-semibold text-slate-500">Peran Akses Sistem</p>
                  <div className="mt-0.5 flex items-center gap-2">
                    <span className="text-sm font-bold text-[#1D4ED8]">{ROLE_LABELS[role]}</span>
                    <StatusText status={userProfile.active ? 'ACTIVE' : 'INACTIVE'} label={userProfile.active ? 'Aktif' : 'Nonaktif'} />
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-slate-700">Nama Lengkap & Gelar *</label>
                  <div className="relative mt-1">
                    <User className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                    <input
                      type="text"
                      required
                      minLength={2}
                      maxLength={150}
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      placeholder="Masukkan nama lengkap beserta gelar"
                      className="w-full rounded-xl border border-slate-300 py-2.5 pl-9 pr-3 text-sm focus:border-[#2563EB] focus:outline-none"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700">NIP / NUPTK</label>
                  <input
                    type="text"
                    maxLength={64}
                    value={nip}
                    onChange={(e) => setNip(e.target.value)}
                    placeholder="Opsional"
                    className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2.5 font-mono text-sm focus:border-[#2563EB] focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700">Status Kepegawaian / Jabatan</label>
                  <input
                    type="text"
                    maxLength={80}
                    value={employmentStatus}
                    onChange={(e) => setEmploymentStatus(e.target.value)}
                    placeholder="Contoh: Pamong Belajar Ahli Muda"
                    className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm focus:border-[#2563EB] focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700">Email Kontak Pribadi</label>
                  <div className="relative mt-1">
                    <Mail className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                    <input
                      type="email"
                      maxLength={160}
                      value={contactEmail}
                      onChange={(e) => setContactEmail(e.target.value)}
                      placeholder="nama@email.com"
                      className="w-full rounded-xl border border-slate-300 py-2.5 pl-9 pr-3 text-sm focus:border-[#2563EB] focus:outline-none"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700">Nomor Telepon / WhatsApp</label>
                  <div className="relative mt-1">
                    <Phone className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                    <input
                      type="text"
                      maxLength={40}
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      placeholder="08xxxxxxxxxx"
                      className="w-full rounded-xl border border-slate-300 py-2.5 pl-9 pr-3 text-sm focus:border-[#2563EB] focus:outline-none"
                    />
                  </div>
                </div>

                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-slate-700">Catatan / Bidang Keahlian</label>
                  <textarea
                    rows={3}
                    maxLength={400}
                    value={bio}
                    onChange={(e) => setBio(e.target.value)}
                    placeholder="Contoh: Pamong Belajar Koordinator Program Paket C & Keterampilan Vokasi"
                    className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-[#2563EB] focus:outline-none"
                  />
                </div>
              </div>

              <div className="flex justify-end pt-2">
                <button
                  type="submit"
                  disabled={savingProfile}
                  className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-[#1D4ED8] to-[#0D9488] px-5 py-2.5 text-sm font-semibold text-white shadow-sm hover:opacity-95 disabled:opacity-60"
                >
                  <Save className="h-4 w-4" />
                  <span>{savingProfile ? 'Menyimpan...' : 'Simpan Perubahan Profil'}</span>
                </button>
              </div>
            </div>
          </form>
        </div>

        {/* Right Security & Role Scope Panel */}
        <div className="space-y-6 lg:col-span-5">
          {/* Password Change Form */}
          <div className="overflow-hidden rounded-2xl border border-slate-200/90 bg-white shadow-sm">
            <div className="border-b border-slate-200 px-6 py-4">
              <div className="flex items-center gap-2">
                <KeyRound className="h-4 w-4 text-amber-600" />
                <h2 className="font-display text-base font-bold text-slate-900">Keamanan & Kata Sandi</h2>
              </div>
              <p className="mt-0.5 text-xs text-slate-500">
                Ubah kata sandi akun Anda secara berkala untuk menjaga keamanan data pembelajaran.
              </p>
            </div>

            {isPasswordAccount ? (
              <form onSubmit={handleChangePassword} className="space-y-3.5 p-6">
                <div>
                  <label className="block text-xs font-semibold text-slate-700">Kata Sandi Saat Ini *</label>
                  <div className="relative mt-1">
                    <Lock className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                    <input
                      type={showPasswords ? 'text' : 'password'}
                      required
                      value={currentPassword}
                      onChange={(e) => setCurrentPassword(e.target.value)}
                      className="w-full rounded-xl border border-slate-300 py-2 pl-9 pr-10 text-sm focus:border-[#2563EB] focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPasswords((s) => !s)}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
                    >
                      {showPasswords ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700">Kata Sandi Baru (min. 6 karakter) *</label>
                  <input
                    type={showPasswords ? 'text' : 'password'}
                    required
                    minLength={6}
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-[#2563EB] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700">Konfirmasi Kata Sandi Baru *</label>
                  <input
                    type={showPasswords ? 'text' : 'password'}
                    required
                    minLength={6}
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-[#2563EB] focus:outline-none"
                  />
                </div>
                <button
                  type="submit"
                  disabled={savingPassword}
                  className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-60"
                >
                  <KeyRound className="h-4 w-4" />
                  <span>{savingPassword ? 'Memperbarui Sandi...' : 'Perbarui Kata Sandi'}</span>
                </button>
              </form>
            ) : (
              <div className="p-6 text-xs leading-relaxed text-slate-600">
                Akun ini terhubung melalui autentikasi Google (<span className="font-mono">{userProfile.email}</span>).
                Pengelolaan kata sandi dilakukan langsung melalui keamanan akun Google Anda.
              </div>
            )}
          </div>

          {/* Role & Assignment Overview */}
          <div className="rounded-2xl border border-slate-200/90 bg-white p-6 shadow-sm">
            <div className="flex items-center gap-2">
              <ShieldCheck className="h-4 w-4 text-teal-600" />
              <h2 className="font-display text-base font-bold text-slate-900">
                Hak Akses Peran ({ROLE_LABELS[role]})
              </h2>
            </div>
            <ul className="mt-3 space-y-2">
              {ROLE_CAPABILITIES[role].map((cap, idx) => (
                <li key={idx} className="flex items-start gap-2 text-xs leading-relaxed text-slate-600">
                  <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600" />
                  <span>{cap}</span>
                </li>
              ))}
            </ul>

            {(assignedGroupNames.length > 0 || assignedSubjectNames.length > 0) && (
              <div className="mt-4 border-t border-slate-200 pt-4 text-xs">
                {assignedGroupNames.length > 0 && (
                  <div className="mb-2">
                    <p className="font-semibold text-slate-700">Rombel Ditugaskan:</p>
                    <p className="mt-0.5 text-slate-600">{assignedGroupNames.join(', ')}</p>
                  </div>
                )}
                {assignedSubjectNames.length > 0 && (
                  <div>
                    <p className="font-semibold text-slate-700">Mata Pelajaran Diampu:</p>
                    <p className="mt-0.5 text-slate-600">{assignedSubjectNames.join(', ')}</p>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
