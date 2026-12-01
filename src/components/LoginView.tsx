import React from 'react';
import { AlertCircle, BookOpen, CheckCircle2, LogIn, LogOut, ShieldAlert } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';

export function LoginView() {
  const { accessState, authError, firebaseUser, signInWithGoogle, signOut, refreshProfile } = useAuth();

  if (accessState === 'LOADING') {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#F5F7FB] p-6">
        <div className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-8 text-center">
          <div className="mx-auto h-8 w-8 animate-spin rounded-full border-2 border-[#17365D] border-t-transparent" />
          <p className="mt-4 text-sm font-medium text-slate-700">Memverifikasi sesi pengguna...</p>
        </div>
      </div>
    );
  }

  if (accessState === 'UNREGISTERED' || accessState === 'INACTIVE') {
    const isInactive = accessState === 'INACTIVE';
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#F5F7FB] p-6">
        <div className="w-full max-w-lg rounded-xl border border-slate-200 bg-white p-8">
          <div className="flex items-center gap-3 text-amber-700">
            <ShieldAlert className="h-6 w-6 shrink-0" />
            <h1 className="text-lg font-semibold text-slate-900">
              {isInactive ? 'Akun Pengguna Dinonaktifkan' : 'Akun Belum Terdaftar di Lembaga'}
            </h1>
          </div>
          <p className="mt-3 text-sm leading-relaxed text-slate-600">
            {isInactive
              ? 'Akun Anda saat ini berstatus nonaktif. Silakan hubungi Super Administrator SPNF SKB Minahasa Tenggara untuk pengaktifan kembali.'
              : 'Email Google Anda berhasil diautentikasi, namun belum didaftarkan oleh Super Administrator pada sistem SIMPEL SKB MITRA.'}
          </p>
          <div className="mt-4 rounded-lg border border-slate-200 bg-slate-50 px-4 py-3 text-xs text-slate-700">
            <span className="text-slate-500">Email terautentikasi: </span>
            <span className="font-mono font-medium">{firebaseUser?.email}</span>
          </div>
          {!isInactive && (
            <p className="mt-3 text-xs text-slate-500">
              Minta Super Administrator menambahkan email Anda pada menu <strong>Pengguna & Peran</strong>, lalu klik tombol periksa ulang di bawah ini.
            </p>
          )}
          <div className="mt-6 flex flex-wrap gap-3">
            {!isInactive && (
              <button
                type="button"
                onClick={() => void refreshProfile()}
                className="inline-flex items-center gap-2 rounded-lg bg-[#17365D] px-4 py-2.5 text-sm font-medium text-white hover:bg-[#1e4677]"
              >
                Periksa Status Akses
              </button>
            )}
            <button
              type="button"
              onClick={() => void signOut()}
              className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-4 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              <LogOut className="h-4 w-4" />
              Keluar Akun
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="grid min-h-screen lg:grid-cols-12 bg-[#F5F7FB]">
      {/* Left Institutional Panel */}
      <div className="flex flex-col justify-between bg-[#17365D] p-8 text-white lg:col-span-6 lg:p-14">
        <div>
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-white/15 font-display text-sm font-bold text-white">
              SKB
            </div>
            <div>
              <p className="font-display text-base font-bold tracking-tight">SIMPEL SKB MITRA</p>
              <p className="text-xs text-slate-200">SPNF SKB Minahasa Tenggara</p>
            </div>
          </div>

          <h1 className="mt-12 max-w-xl font-display text-3xl font-bold leading-tight tracking-tight sm:text-4xl">
            Sistem Informasi Manajemen Pembelajaran
          </h1>
          <p className="mt-4 max-w-lg text-sm leading-relaxed text-slate-200 sm:text-base">
            Platform terpadu pengelolaan akademik, perencanaan pembelajaran mendalam, jurnal mengajar harian, presensi peserta didik, asesmen, rapor kesetaraan Paket A, B, dan C, serta pelaporan kelembagaan SPNF SKB Minahasa Tenggara.
          </p>
        </div>

        <div className="mt-12 grid gap-3 border-t border-white/15 pt-8 sm:grid-cols-2">
          <div className="flex items-start gap-2.5">
            <BookOpen className="mt-0.5 h-4 w-4 shrink-0 text-teal-300" />
            <div>
              <p className="text-xs font-semibold text-white">Kurikulum Fleksibel</p>
              <p className="mt-0.5 text-xs text-slate-300">Mendukung Paket A, B, C serta moda tatap muka, tutorial, dan mandiri.</p>
            </div>
          </div>
          <div className="flex items-start gap-2.5">
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-teal-300" />
            <div>
              <p className="text-xs font-semibold text-white">Dokumen Resmi A4</p>
              <p className="mt-0.5 text-xs text-slate-300">Ekspor langsung format Word (.docx), Excel (.xlsx), dan PDF.</p>
            </div>
          </div>
        </div>
      </div>

      {/* Right Sign-In Panel */}
      <div className="flex items-center justify-center p-6 sm:p-10 lg:col-span-6">
        <div className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-8 shadow-sm">
          <h2 className="font-display text-xl font-semibold text-slate-900">Masuk ke Sistem</h2>
          <p className="mt-1.5 text-sm text-slate-600">
            Gunakan akun Google resmi yang telah terdaftar di SPNF SKB Minahasa Tenggara.
          </p>

          {authError && (
            <div className="mt-5 flex items-start gap-2.5 rounded-lg border border-red-200 bg-red-50 p-3.5 text-xs text-red-700">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{authError}</span>
            </div>
          )}

          <button
            type="button"
            onClick={() => void signInWithGoogle()}
            className="mt-6 flex w-full items-center justify-center gap-3 rounded-lg bg-[#17365D] px-5 py-3 text-sm font-semibold text-white transition-colors hover:bg-[#1e4677]"
          >
            <LogIn className="h-4 w-4" />
            <span>Masuk dengan Akun Google</span>
          </button>

          <div className="mt-6 border-t border-slate-100 pt-5 text-xs leading-relaxed text-slate-500">
            <p className="font-medium text-slate-700">Hak Akses Berbasis Peran:</p>
            <p className="mt-1">
              Kepala SPNF SKB · Admin Akademik · Pamong Belajar · Pendidik / Guru · Super Administrator
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
