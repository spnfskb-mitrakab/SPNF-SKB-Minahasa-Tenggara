import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  Award,
  BookOpen,
  ClipboardCheck,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  LogOut,
  ShieldAlert,
  User,
  UserCheck,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';
import { INSTITUTIONAL_ACCOUNT_PRESETS, ROLE_LABELS, type UserRole } from '../types';

export function LoginView() {
  const {
    accessState,
    authError,
    signingIn,
    bootstrapNeeded,
    publicInstitution,
    institution,
    signInWithUsernamePassword,
    activateInitialAccounts,
    signOut,
    refreshProfile,
  } = useAuth();
  const { showToast } = useToast();
  const brandingLogo = institution?.logoDataUrl || publicInstitution?.logoDataUrl || '';
  const brandingName = institution?.name || publicInstitution?.name || 'SPNF SKB Kabupaten Minahasa Tenggara';

  const [mode, setMode] = useState<'login' | 'bootstrap'>('login');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  // First-run institutional activation state (visible only while bootstrapNeeded is true)
  const [superUsername, setSuperUsername] = useState('superadmin');
  const [superName, setSuperName] = useState('Super Administrator SKB');
  const [superPassword, setSuperPassword] = useState('');
  const [superPasswordConfirm, setSuperPasswordConfirm] = useState('');
  const [includeAllPresets, setIncludeAllPresets] = useState(true);
  const [sharedPresetPassword, setSharedPresetPassword] = useState('');
  const [customPresetPasswords, setCustomPresetPasswords] = useState<Record<string, string>>({});
  const [showBootstrapPwd, setShowBootstrapPwd] = useState(false);
  const [bootstrapError, setBootstrapError] = useState<string | null>(null);
  const [activating, setActivating] = useState(false);

  useEffect(() => {
    if (bootstrapNeeded) {
      setMode('bootstrap');
    } else {
      setMode('login');
    }
  }, [bootstrapNeeded]);

  const nonSuperPresets = INSTITUTIONAL_ACCOUNT_PRESETS.filter((p) => p.role !== 'SUPER_ADMIN');

  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await signInWithUsernamePassword(username, password);
  };

  const handleBootstrapSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBootstrapError(null);
    if (superPassword.length < 6) {
      setBootstrapError('Kata sandi Super Admin minimal 6 karakter.');
      return;
    }
    if (superPassword !== superPasswordConfirm) {
      setBootstrapError('Konfirmasi kata sandi Super Admin tidak cocok.');
      return;
    }

    const preparedPresets: Array<{
      username: string;
      fullName: string;
      role: UserRole;
      employmentStatus: string;
      password: string;
    }> = [];

    if (includeAllPresets) {
      for (const preset of nonSuperPresets) {
        const pwd = (customPresetPasswords[preset.username] || sharedPresetPassword).trim();
        if (pwd.length < 6) {
          setBootstrapError(
            `Kata sandi awal untuk akun "${preset.username}" (${preset.fullName}) minimal 6 karakter, atau isi Kata Sandi Awal Bersama.`
          );
          return;
        }
        preparedPresets.push({
          username: preset.username,
          fullName: preset.fullName,
          role: preset.role,
          employmentStatus: preset.employmentStatus,
          password: pwd,
        });
      }
    }

    setActivating(true);
    try {
      const result = await activateInitialAccounts({
        superAdminUsername: superUsername,
        superAdminName: superName,
        superAdminPassword: superPassword,
        includeInstitutionalPresets: includeAllPresets,
        presetAccounts: preparedPresets,
      });

      if (result.createdPresets.length > 0) {
        showToast(
          `Super Admin & ${result.createdPresets.length} akun lembaga berhasil dibuat`,
          result.failedPresets.length > 0 ? 'warning' : 'success',
          result.failedPresets.length > 0
            ? `Sebagian gagal: ${result.failedPresets.map((f) => `${f.username} (${f.errorMessage})`).join(', ')}`
            : 'Seluruh 8 akun siap digunakan untuk masuk.'
        );
      } else {
        showToast('Akun Super Admin berhasil diaktifkan', 'success');
      }
    } catch (err) {
      setBootstrapError(err instanceof Error ? err.message : 'Gagal mengaktifkan akun awal.');
    } finally {
      setActivating(false);
    }
  };

  if (accessState === 'LOADING') {
    return (
      <div className="flex min-h-screen items-center justify-center p-6">
        <div className="w-full max-w-md overflow-hidden rounded-2xl border border-slate-200/80 bg-white/95 p-8 text-center shadow-lg shadow-blue-900/5 backdrop-blur-sm">
          <div className="mx-auto h-10 w-10 animate-spin rounded-full border-[3px] border-[#1D4ED8] border-t-[#0D9488]" />
          <p className="mt-4 font-display text-sm font-semibold text-slate-800">
            Memverifikasi sistem autentikasi...
          </p>
          <p className="mt-1 text-xs text-slate-500">Menghubungkan ke server & data lembaga SIMPEL SKB MITRA</p>
        </div>
      </div>
    );
  }

  if (accessState === 'UNREGISTERED' || accessState === 'INACTIVE') {
    const isInactive = accessState === 'INACTIVE';
    return (
      <div className="flex min-h-screen items-center justify-center p-6">
        <div className="w-full max-w-lg overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-xl shadow-slate-900/5">
          <div className="h-1.5 w-full bg-gradient-to-r from-amber-500 via-rose-500 to-indigo-600" />
          <div className="p-8">
            <div className="flex items-center gap-3">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-amber-500 to-orange-600 text-white shadow-sm">
                <ShieldAlert className="h-5 w-5" />
              </div>
              <div>
                <h1 className="font-display text-lg font-bold text-slate-900">
                  {isInactive ? 'Akun Pengguna Dinonaktifkan' : 'Profil Akun Belum Terdaftar'}
                </h1>
                <p className="text-xs text-slate-500">SIMPEL SKB MITRA · SPNF SKB Minahasa Tenggara</p>
              </div>
            </div>

            <p className="mt-4 text-sm leading-relaxed text-slate-600">
              {isInactive
                ? 'Akun Anda saat ini berstatus nonaktif. Hubungi Super Administrator SPNF SKB Minahasa Tenggara, atau keluar untuk masuk menggunakan akun lain.'
                : authError || 'Pastikan akun Anda terdaftar aktif oleh Super Administrator.'}
            </p>

            <div className="mt-6 flex flex-wrap gap-2.5">
              {!isInactive && (
                <button
                  type="button"
                  onClick={() => void refreshProfile()}
                  className="inline-flex items-center gap-2 rounded-xl border border-blue-200 bg-blue-50 px-4 py-2.5 text-sm font-semibold text-blue-700 hover:bg-blue-100"
                >
                  Periksa Ulang
                </button>
              )}
              <button
                type="button"
                onClick={() => void signOut()}
                className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-[#1D4ED8] to-[#0D9488] px-4 py-2.5 text-sm font-semibold text-white shadow-sm hover:opacity-95"
              >
                <LogOut className="h-4 w-4" />
                Kembali ke Halaman Login
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="grid min-h-screen lg:grid-cols-12">
      {/* Left Institutional Showcase Panel */}
      <div className="relative flex flex-col justify-center overflow-hidden bg-gradient-to-br from-[#0F2747] via-[#1D4ED8] to-[#0D9488] p-8 text-white lg:col-span-5 lg:p-12">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -right-24 -top-24 h-80 w-80 rounded-full bg-teal-400/20 blur-3xl"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -bottom-24 -left-20 h-72 w-72 rounded-full bg-amber-400/15 blur-3xl"
        />

        <div className="relative z-10">
          <div className="flex items-center gap-3.5">
            {brandingLogo ? (
              <img
                src={brandingLogo}
                alt={`Logo ${brandingName}`}
                className="h-14 w-14 shrink-0 rounded-xl bg-white object-contain p-1 shadow-md"
                referrerPolicy="no-referrer"
              />
            ) : (
              <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-amber-400 to-orange-500 font-display text-base font-extrabold text-slate-950 shadow-md">
                SKB
              </div>
            )}
            <div className="min-w-0">
              <p className="font-display text-lg font-bold tracking-tight text-white">SIMPEL SKB MITRA</p>
              <p className="truncate text-xs font-medium text-teal-100">{brandingName}</p>
            </div>
          </div>

          <h1 className="mt-8 font-display text-2xl font-bold leading-tight tracking-tight text-white sm:text-3xl">
            Sistem Informasi Manajemen Pembelajaran Modern & Terpadu
          </h1>
          <p className="mt-3 text-sm leading-relaxed text-blue-100">
            Masuk langsung menggunakan akun lembaga (username & kata sandi) sesuai peran Anda untuk mengelola
            pembelajaran kesetaraan Paket A, Paket B, dan Paket C.
          </p>

          <div className="mt-7 grid gap-3 sm:grid-cols-2">
            <div className="rounded-xl border border-white/15 bg-white/10 p-3.5 backdrop-blur-sm">
              <div className="flex items-center gap-2">
                <BookOpen className="h-4 w-4 text-emerald-300" />
                <p className="text-xs font-semibold text-white">Kurikulum & Modul Ajar</p>
              </div>
              <p className="mt-1.5 text-[11px] leading-relaxed text-blue-100">
                CP/TP/ATP, RPP Deep Learning, dan Jurnal Harian.
              </p>
            </div>
            <div className="rounded-xl border border-white/15 bg-white/10 p-3.5 backdrop-blur-sm">
              <div className="flex items-center gap-2">
                <ClipboardCheck className="h-4 w-4 text-amber-300" />
                <p className="text-xs font-semibold text-white">Presensi & Rapor A4</p>
              </div>
              <p className="mt-1.5 text-[11px] leading-relaxed text-blue-100">
                Presensi, Asesmen, Bank Soal, serta ekspor DOCX/XLSX/PDF.
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* Right Login / Bootstrap Panel */}
      <div className="flex items-center justify-center p-6 sm:p-10 lg:col-span-7">
        <div className="w-full max-w-xl overflow-hidden rounded-2xl border border-slate-200/90 bg-white/95 shadow-xl shadow-blue-950/5 backdrop-blur-sm">
          <div className="h-1.5 w-full bg-gradient-to-r from-[#2563EB] via-[#0D9488] to-[#F59E0B]" />
          <div className="p-7 sm:p-8">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="flex items-center gap-2 text-xs font-semibold text-[#1D4ED8]">
                  <Award className="h-4 w-4" />
                  <span>Portal Autentikasi Akun Lembaga</span>
                </div>
                <h2 className="mt-1 font-display text-2xl font-bold tracking-tight text-slate-900">
                  {mode === 'login' ? 'Masuk ke SIMPEL SKB MITRA' : 'Aktivasi Awal 8 Akun Lembaga'}
                </h2>
              </div>

              {bootstrapNeeded && (
                <div className="inline-flex rounded-xl border border-slate-200 bg-slate-100 p-1 text-xs font-semibold">
                  <button
                    type="button"
                    onClick={() => setMode('login')}
                    className={`rounded-lg px-3 py-1.5 transition-colors ${
                      mode === 'login' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Masuk
                  </button>
                  <button
                    type="button"
                    onClick={() => setMode('bootstrap')}
                    className={`rounded-lg px-3 py-1.5 transition-colors ${
                      mode === 'bootstrap'
                        ? 'bg-gradient-to-r from-[#1D4ED8] to-[#0D9488] text-white shadow-sm'
                        : 'text-blue-700 hover:text-blue-900'
                    }`}
                  >
                    Aktivasi Awal
                  </button>
                </div>
              )}
            </div>

            {bootstrapNeeded && mode === 'login' && (
              <div className="mt-4 flex flex-col gap-2 rounded-xl border border-amber-200 bg-gradient-to-r from-amber-50 to-orange-50/70 p-3.5 text-xs text-amber-900 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <p className="font-semibold">Belum ada akun username yang diaktifkan?</p>
                  <p className="mt-0.5 text-amber-800">
                    Aktifkan Super Admin beserta 7 akun Kepala SKB, Pamong Belajar, & Guru sekarang.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setMode('bootstrap')}
                  className="shrink-0 rounded-lg bg-amber-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-amber-700"
                >
                  Buat 8 Akun Sekarang
                </button>
              </div>
            )}

            {(authError || bootstrapError) && (
              <div className="mt-5 flex items-start gap-2.5 rounded-xl border border-red-200 bg-red-50 p-3.5 text-xs leading-relaxed text-red-700">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" />
                <p>{mode === 'bootstrap' && bootstrapError ? bootstrapError : authError}</p>
              </div>
            )}

            {mode === 'login' ? (
              <form onSubmit={handleLoginSubmit} className="mt-6 space-y-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700">Username</label>
                  <div className="relative mt-1.5">
                    <User className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                    <input
                      type="text"
                      required
                      autoComplete="username"
                      value={username}
                      onChange={(e) => setUsername(e.target.value)}
                      placeholder="Masukkan username akun Anda"
                      className="w-full rounded-xl border border-slate-300 bg-white py-3 pl-10 pr-4 text-sm text-slate-900 transition-colors focus:border-[#2563EB] focus:outline-none"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700">Kata Sandi</label>
                  <div className="relative mt-1.5">
                    <Lock className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                    <input
                      type={showPassword ? 'text' : 'password'}
                      required
                      autoComplete="current-password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Masukkan kata sandi akun Anda"
                      className="w-full rounded-xl border border-slate-300 bg-white py-3 pl-10 pr-11 text-sm text-slate-900 transition-colors focus:border-[#2563EB] focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((s) => !s)}
                      aria-label={showPassword ? 'Sembunyikan kata sandi' : 'Lihat kata sandi'}
                      className="absolute right-3 top-1/2 -translate-y-1/2 rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                    >
                      {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={signingIn}
                  className="flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#1D4ED8] via-[#2563EB] to-[#0D9488] px-5 py-3.5 text-sm font-semibold text-white shadow-md shadow-blue-600/20 transition-all hover:opacity-95 active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {signingIn ? (
                    <div className="h-4 w-4 animate-spin rounded-full border-2 border-white border-t-transparent" />
                  ) : (
                    <KeyRound className="h-4 w-4" />
                  )}
                  <span>{signingIn ? 'Memverifikasi Akun...' : 'Masuk dengan Username & Password'}</span>
                </button>
              </form>
            ) : (
              <form onSubmit={handleBootstrapSubmit} className="mt-5 space-y-4">
                <div className="rounded-xl border border-blue-100 bg-blue-50/70 p-3.5 text-xs text-slate-700">
                  <p className="font-semibold text-blue-900">Aktivasi Sekali Pakai (Pengaturan Awal)</p>
                  <p className="mt-0.5 leading-relaxed">
                    Tentukan kata sandi untuk akun <strong>Super Admin</strong>, dan langsung aktifkan 7 akun Kepala
                    SPNF SKB, Pamong Belajar, serta Guru/Tutor. Setiap pengguna dapat mengedit profil dan mengubah kata
                    sandinya melalui menu <strong>Profil Saya</strong>.
                  </p>
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700">Username Super Admin *</label>
                    <input
                      type="text"
                      required
                      value={superUsername}
                      onChange={(e) => setSuperUsername(e.target.value)}
                      className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 font-mono text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700">Nama Lengkap Super Admin *</label>
                    <input
                      type="text"
                      required
                      value={superName}
                      onChange={(e) => setSuperName(e.target.value)}
                      className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700">Kata Sandi Super Admin *</label>
                    <div className="relative mt-1">
                      <input
                        type={showBootstrapPwd ? 'text' : 'password'}
                        required
                        minLength={6}
                        value={superPassword}
                        onChange={(e) => setSuperPassword(e.target.value)}
                        placeholder="Minimal 6 karakter"
                        className="w-full rounded-xl border border-slate-300 px-3 py-2 pr-9 text-sm"
                      />
                      <button
                        type="button"
                        onClick={() => setShowBootstrapPwd((s) => !s)}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
                      >
                        {showBootstrapPwd ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                      </button>
                    </div>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700">Konfirmasi Kata Sandi *</label>
                    <input
                      type={showBootstrapPwd ? 'text' : 'password'}
                      required
                      minLength={6}
                      value={superPasswordConfirm}
                      onChange={(e) => setSuperPasswordConfirm(e.target.value)}
                      placeholder="Ulangi kata sandi"
                      className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                    />
                  </div>
                </div>

                <label className="flex cursor-pointer items-start gap-2.5 rounded-xl border border-teal-200 bg-teal-50/60 p-3 text-xs text-slate-800">
                  <input
                    type="checkbox"
                    checked={includeAllPresets}
                    onChange={(e) => setIncludeAllPresets(e.target.checked)}
                    className="mt-0.5 rounded border-slate-300 text-teal-600"
                  />
                  <span>
                    <strong className="block text-teal-900">
                      Sekaligus buat 7 akun lembaga (Kepala SPNF SKB, 4 Pamong Belajar, 2 Guru/Tutor)
                    </strong>
                    Setiap akun akan aktif dengan peran dan hak aksesnya masing-masing.
                  </span>
                </label>

                {includeAllPresets && (
                  <div className="space-y-2.5 rounded-xl border border-slate-200 bg-slate-50/70 p-3.5">
                    <div>
                      <label className="block text-xs font-semibold text-slate-700">
                        Kata Sandi Awal Bersama (untuk 7 akun di bawah, min. 6 karakter)
                      </label>
                      <input
                        type={showBootstrapPwd ? 'text' : 'password'}
                        value={sharedPresetPassword}
                        onChange={(e) => setSharedPresetPassword(e.target.value)}
                        placeholder="Isi satu kata sandi awal atau atur masing-masing di bawah"
                        className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
                      />
                    </div>
                    <div className="max-h-44 space-y-1.5 overflow-y-auto pr-1">
                      {nonSuperPresets.map((preset) => (
                        <div
                          key={preset.key}
                          className="flex flex-col gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 sm:flex-row sm:items-center sm:justify-between"
                        >
                          <div className="min-w-0">
                            <p className="truncate text-xs font-semibold text-slate-900">
                              <span className="font-mono text-blue-700">@{preset.username}</span> · {preset.fullName}
                            </p>
                            <p className="text-[11px] text-slate-500">{ROLE_LABELS[preset.role]}</p>
                          </div>
                          <input
                            type={showBootstrapPwd ? 'text' : 'password'}
                            value={customPresetPasswords[preset.username] ?? ''}
                            onChange={(e) =>
                              setCustomPresetPasswords((prev) => ({
                                ...prev,
                                [preset.username]: e.target.value,
                              }))
                            }
                            placeholder="Ikuti sandi bersama"
                            className="w-full rounded-lg border border-slate-200 px-2.5 py-1 text-xs sm:w-40"
                          />
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                <button
                  type="submit"
                  disabled={activating || signingIn}
                  className="flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#0D9488] to-[#1D4ED8] px-5 py-3 text-sm font-semibold text-white shadow-md transition-all hover:opacity-95 disabled:opacity-60"
                >
                  {activating ? (
                    <div className="h-4 w-4 animate-spin rounded-full border-2 border-white border-t-transparent" />
                  ) : (
                    <UserCheck className="h-4 w-4" />
                  )}
                  <span>
                    {activating
                      ? 'Membuat Akun Lembaga...'
                      : includeAllPresets
                      ? 'Aktifkan 8 Akun Lembaga & Masuk'
                      : 'Aktifkan Super Admin & Masuk'}
                  </span>
                </button>
              </form>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
