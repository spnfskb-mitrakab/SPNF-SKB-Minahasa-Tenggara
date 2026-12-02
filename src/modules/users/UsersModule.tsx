import React, { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  Edit3,
  Eye,
  EyeOff,
  KeyRound,
  Plus,
  Search,
  Sparkles,
  UserCheck,
  UserPlus,
  UserX,
} from 'lucide-react';
import { EmptyState, LoadingRows, Modal, PageHeader, StatusText } from '../../components/UI';
import { useAuth } from '../../contexts/AuthContext';
import { useToast } from '../../contexts/ToastContext';
import { notifyCollectionUpdated, subscribeCollection } from '../../services/firestoreService';
import { getSessionToken } from '../../services/sessionToken';
import {
  INSTITUTIONAL_ACCOUNT_PRESETS,
  normalizeUsername,
  ROLE_LABELS,
  type LearningGroup,
  type Subject,
  type UserAccount,
  type UserRole,
} from '../../types';

export function UsersModule({
  subjects,
  groups,
}: {
  subjects: Subject[];
  groups: LearningGroup[];
}) {
  const { userProfile, refreshProfile } = useAuth();
  const { showToast } = useToast();
  const isSuperAdmin = userProfile?.role === 'SUPER_ADMIN';

  const [users, setUsers] = useState<UserAccount[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState<string>('ALL');

  const [createModalOpen, setCreateModalOpen] = useState(false);
  const [presetModalOpen, setPresetModalOpen] = useState(false);
  const [editUser, setEditUser] = useState<UserAccount | null>(null);
  const [resetPwdUser, setResetPwdUser] = useState<UserAccount | null>(null);
  const [resetNewPwd, setResetNewPwd] = useState('');
  const [showResetPwd, setShowResetPwd] = useState(false);
  const [resettingPwd, setResettingPwd] = useState(false);

  const [showCreatePwd, setShowCreatePwd] = useState(false);
  const [creating, setCreating] = useState(false);
  const [createForm, setCreateForm] = useState({
    username: '',
    password: '',
    fullName: '',
    role: 'TEACHER' as UserRole,
    nip: '',
    employmentStatus: 'Guru / Tutor',
    contactEmail: '',
    phone: '',
    assignedSubjects: [] as string[],
    assignedGroups: [] as string[],
    active: true,
  });

  // Batch preset wizard state
  const [sharedPresetPassword, setSharedPresetPassword] = useState('');
  const [customPresetPasswords, setCustomPresetPasswords] = useState<Record<string, string>>({});
  const [showPresetPwd, setShowPresetPwd] = useState(false);
  const [provisioningBatch, setProvisioningBatch] = useState(false);

  useEffect(() => {
    const unsubUsers = subscribeCollection<UserAccount>('users', (list) => {
      setUsers(list);
      setLoading(false);
    });
    return () => {
      unsubUsers();
    };
  }, []);

  const existingUsernames = useMemo(() => {
    const set = new Set<string>();
    for (const u of users) {
      if (u.username) set.add(u.username.toLowerCase());
      const prefix = u.email.split('@')[0]?.toLowerCase();
      if (prefix) set.add(prefix);
    }
    return set;
  }, [users]);

  const missingPresets = useMemo(
    () => INSTITUTIONAL_ACCOUNT_PRESETS.filter((p) => !existingUsernames.has(p.username.toLowerCase())),
    [existingUsernames]
  );

  const filteredUsers = useMemo(() => {
    return users.filter((u) => {
      const q = search.toLowerCase();
      const matchSearch =
        !search ||
        u.fullName.toLowerCase().includes(q) ||
        (u.username || '').toLowerCase().includes(q) ||
        u.email.toLowerCase().includes(q) ||
        (u.nip || '').toLowerCase().includes(q);
      const matchRole = roleFilter === 'ALL' || u.role === roleFilter;
      return matchSearch && matchRole;
    });
  }, [users, search, roleFilter]);

  const callAdminUserApi = async <T,>(url: string, method: string, body?: unknown): Promise<T> => {
    const token = getSessionToken();
    if (!token) throw new Error('Sesi autentikasi tidak ditemukan.');
    const res = await fetch(url, {
      method,
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(data?.error || `Operasi gagal (${res.status})`);
    }
    return data as T;
  };

  const handleCreateAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isSuperAdmin || !userProfile) return;

    const cleanUsername = normalizeUsername(createForm.username);
    if (cleanUsername.length < 3) {
      showToast('Username minimal 3 karakter (huruf kecil, angka, titik, atau garis bawah)', 'error');
      return;
    }
    if (existingUsernames.has(cleanUsername)) {
      showToast('Username sudah terdaftar', 'warning', 'Gunakan username lain yang belum dipakai.');
      return;
    }
    if (createForm.password.length < 6) {
      showToast('Kata sandi minimal 6 karakter', 'error');
      return;
    }
    if (createForm.fullName.trim().length < 2) {
      showToast('Nama lengkap minimal 2 karakter', 'error');
      return;
    }

    setCreating(true);
    try {
      const res = await callAdminUserApi<{ user: UserAccount }>('/api/auth/users', 'POST', {
        username: cleanUsername,
        password: createForm.password,
        fullName: createForm.fullName,
        role: createForm.role,
        nip: createForm.nip,
        employmentStatus: createForm.employmentStatus,
        contactEmail: createForm.contactEmail,
        phone: createForm.phone,
        assignedSubjects: createForm.assignedSubjects,
        assignedGroups: createForm.assignedGroups,
        active: createForm.active,
      });

      notifyCollectionUpdated('users');
      notifyCollectionUpdated('staff_directory');

      showToast(
        `Akun @${res.user.username} berhasil dibuat`,
        'success',
        `Pengguna kini dapat masuk menggunakan username "${res.user.username}" dan kata sandinya.`
      );
      setCreateModalOpen(false);
      setCreateForm({
        username: '',
        password: '',
        fullName: '',
        role: 'TEACHER',
        nip: '',
        employmentStatus: 'Guru / Tutor',
        contactEmail: '',
        phone: '',
        assignedSubjects: [],
        assignedGroups: [],
        active: true,
      });
    } catch (err) {
      showToast('Gagal membuat akun pengguna', 'error', err instanceof Error ? err.message : undefined);
    } finally {
      setCreating(false);
    }
  };

  const handleProvisionPresets = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isSuperAdmin || !userProfile || missingPresets.length === 0) return;

    const batchItems: Array<{
      username: string;
      fullName: string;
      role: UserRole;
      employmentStatus: string;
      password: string;
    }> = [];

    for (const preset of missingPresets) {
      const pwd = (customPresetPasswords[preset.username] || sharedPresetPassword).trim();
      if (pwd.length < 6) {
        showToast(
          `Kata sandi untuk @${preset.username} minimal 6 karakter`,
          'error',
          'Isi Kata Sandi Awal Bersama atau masukkan sandi masing-masing.'
        );
        return;
      }
      batchItems.push({
        username: preset.username,
        fullName: preset.fullName,
        role: preset.role,
        employmentStatus: preset.employmentStatus,
        password: pwd,
      });
    }

    setProvisioningBatch(true);
    try {
      const res = await callAdminUserApi<{
        created: string[];
        failed: Array<{ username: string; errorMessage: string }>;
      }>('/api/auth/bootstrap-presets', 'POST', { items: batchItems });

      notifyCollectionUpdated('users');
      notifyCollectionUpdated('staff_directory');

      if (res.created.length > 0) {
        showToast(
          `${res.created.length} akun lembaga berhasil dibuat`,
          res.failed.length > 0 ? 'warning' : 'success',
          res.failed.length > 0
            ? res.failed.map((f) => `@${f.username}: ${f.errorMessage}`).join(' | ')
            : 'Seluruh akun siap dipakai masuk dengan username & password.'
        );
        if (res.failed.length === 0) {
          setPresetModalOpen(false);
          setSharedPresetPassword('');
          setCustomPresetPasswords({});
        }
      } else if (res.failed.length > 0) {
        showToast('Gagal membuat akun lembaga', 'error', res.failed[0].errorMessage);
      }
    } catch (err) {
      showToast('Gagal membuat akun lembaga', 'error', err instanceof Error ? err.message : undefined);
    } finally {
      setProvisioningBatch(false);
    }
  };

  const handleSaveUserEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isSuperAdmin || !userProfile || !editUser) return;
    if (editUser.fullName.trim().length < 2) {
      showToast('Nama lengkap minimal 2 karakter', 'error');
      return;
    }
    try {
      await callAdminUserApi(`/api/auth/users/${encodeURIComponent(editUser.uid)}`, 'PUT', {
        fullName: editUser.fullName.trim(),
        role: editUser.role,
        nip: editUser.nip || '',
        employmentStatus: editUser.employmentStatus || '',
        contactEmail: (editUser.contactEmail || '').trim(),
        phone: (editUser.phone || '').trim(),
        bio: (editUser.bio || '').trim(),
        active: editUser.active,
        assignedSubjects: editUser.assignedSubjects || [],
        assignedGroups: editUser.assignedGroups || [],
      });

      notifyCollectionUpdated('users');
      notifyCollectionUpdated('staff_directory');
      if (editUser.uid === userProfile.uid) {
        await refreshProfile();
      }
      showToast('Data pengguna diperbarui', 'success');
      setEditUser(null);
    } catch (err) {
      showToast('Gagal memperbarui pengguna', 'error', err instanceof Error ? err.message : undefined);
    }
  };

  const handleToggleActive = async (u: UserAccount) => {
    if (!isSuperAdmin || !userProfile) return;
    const nextActive = !u.active;
    try {
      await callAdminUserApi(`/api/auth/users/${encodeURIComponent(u.uid)}`, 'PUT', {
        active: nextActive,
      });
      notifyCollectionUpdated('users');
      notifyCollectionUpdated('staff_directory');
      showToast(`Akun ${nextActive ? 'diaktifkan' : 'dinonaktifkan'}`, 'success');
    } catch (err) {
      showToast('Gagal mengubah status akun', 'error', err instanceof Error ? err.message : undefined);
    }
  };

  const handleResetUserPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isSuperAdmin || !resetPwdUser) return;
    if (resetNewPwd.length < 6) {
      showToast('Kata sandi baru minimal 6 karakter', 'error');
      return;
    }
    setResettingPwd(true);
    try {
      await callAdminUserApi(
        `/api/auth/users/${encodeURIComponent(resetPwdUser.uid)}/password`,
        'PUT',
        { newPassword: resetNewPwd }
      );
      showToast(`Kata sandi @${resetPwdUser.username || resetPwdUser.fullName} berhasil diatur ulang`, 'success');
      setResetPwdUser(null);
      setResetNewPwd('');
    } catch (err) {
      showToast('Gagal mengatur ulang kata sandi', 'error', err instanceof Error ? err.message : undefined);
    } finally {
      setResettingPwd(false);
    }
  };

  return (
    <div>
      <PageHeader
        title="Manajemen Pengguna & Peran (RBAC)"
        description="Pengaturan akun username & kata sandi, peran akses lembaga, NIP, dan penugasan rombel/mata pelajaran."
        actions={
          isSuperAdmin && (
            <div className="flex flex-wrap items-center gap-2">
              {missingPresets.length > 0 && (
                <button
                  type="button"
                  onClick={() => setPresetModalOpen(true)}
                  className="inline-flex items-center gap-2 rounded-xl border border-teal-200 bg-teal-50 px-4 py-2 text-xs font-semibold text-teal-800 hover:bg-teal-100 whitespace-nowrap"
                >
                  <Sparkles className="h-4 w-4 text-teal-600" />
                  Buat {missingPresets.length} Akun Standar Lembaga
                </button>
              )}
              <button
                type="button"
                onClick={() => setCreateModalOpen(true)}
                className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-[#1D4ED8] to-[#0D9488] px-4 py-2 text-xs font-semibold text-white shadow-sm hover:opacity-95 whitespace-nowrap"
              >
                <UserPlus className="h-4 w-4" />
                Buat Akun Pengguna
              </button>
            </div>
          )
        }
      />

      {/* Institutional 8-Account Overview Banner */}
      {isSuperAdmin && (
        <div className="mb-5 rounded-2xl border border-blue-100 bg-gradient-to-r from-white via-blue-50/40 to-teal-50/40 p-4 shadow-sm">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <p className="font-display text-xs font-bold text-slate-900">
                Kelengkapan 8 Akun Standar Lembaga (Super Admin, Kepala SKB, 4 Pamong Belajar, 2 Guru/Tutor)
              </p>
              <p className="text-[11px] text-slate-600">
                Setiap pengguna dapat mengedit profil dan mengubah kata sandinya sendiri melalui menu <strong>Profil Saya</strong>.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setPresetModalOpen(true)}
              className="shrink-0 rounded-xl border border-blue-200 bg-white px-3 py-1.5 text-xs font-semibold text-blue-700 hover:bg-blue-50"
            >
              Lihat Daftar 8 Akun
            </button>
          </div>
          <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-8">
            {INSTITUTIONAL_ACCOUNT_PRESETS.map((preset) => {
              const exists = existingUsernames.has(preset.username.toLowerCase());
              return (
                <div
                  key={preset.key}
                  className={`rounded-xl border px-2.5 py-2 text-[11px] ${
                    exists
                      ? 'border-emerald-200 bg-emerald-50/70 text-emerald-900'
                      : 'border-amber-200 bg-amber-50/70 text-amber-900'
                  }`}
                >
                  <div className="flex items-center justify-between gap-1">
                    <span className="truncate font-mono font-bold">@{preset.username}</span>
                    {exists ? (
                      <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-600" />
                    ) : (
                      <KeyRound className="h-3.5 w-3.5 shrink-0 text-amber-600" />
                    )}
                  </div>
                  <p className="mt-0.5 truncate text-[10px] opacity-80">{ROLE_LABELS[preset.role]}</p>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Search & Filter Bar */}
      <div className="mb-4 flex flex-col gap-3 rounded-2xl border border-slate-200 bg-white p-4 sm:flex-row sm:items-center">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Cari nama, username, email, atau NIP..."
            className="w-full rounded-xl border border-slate-300 py-2 pl-9 pr-3 text-sm focus:border-[#2563EB] focus:outline-none"
          />
        </div>
        <select
          value={roleFilter}
          onChange={(e) => setRoleFilter(e.target.value)}
          className="rounded-xl border border-slate-300 px-3 py-2 text-sm"
        >
          <option value="ALL">Semua Peran</option>
          {Object.entries(ROLE_LABELS).map(([key, label]) => (
            <option key={key} value={key}>
              {label}
            </option>
          ))}
        </select>
      </div>

      {/* Active Accounts Table */}
      {loading ? (
        <LoadingRows />
      ) : filteredUsers.length === 0 ? (
        <EmptyState
          title="Belum ada pengguna ditemukan"
          description="Buat akun untuk Kepala SPNF SKB, Pamong Belajar, Guru / Tutor, atau Admin Akademik."
          action={
            isSuperAdmin && (
              <button
                type="button"
                onClick={() => setCreateModalOpen(true)}
                className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-[#1D4ED8] to-[#0D9488] px-4 py-2 text-xs font-semibold text-white"
              >
                <Plus className="h-4 w-4" />
                Buat Akun Pengguna
              </button>
            )
          }
        />
      ) : (
        <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 bg-slate-50 text-slate-600">
                <tr>
                  <th className="px-5 py-3 font-semibold">Nama & Username</th>
                  <th className="px-4 py-3 font-semibold">Peran Sistem</th>
                  <th className="px-4 py-3 font-semibold">NIP / Jabatan</th>
                  <th className="px-4 py-3 font-semibold">Status Akun</th>
                  {isSuperAdmin && <th className="px-5 py-3 text-right font-semibold">Aksi</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredUsers.map((u) => (
                  <tr key={u.uid} className="hover:bg-slate-50/80">
                    <td className="px-5 py-3.5">
                      <p className="font-semibold text-slate-900">{u.fullName}</p>
                      <p className="font-mono text-[11px] text-blue-700">
                        {u.username ? `@${u.username}` : u.email}
                      </p>
                    </td>
                    <td className="px-4 py-3.5 font-medium text-slate-700">{ROLE_LABELS[u.role]}</td>
                    <td className="px-4 py-3.5 text-slate-600">
                      <span className="font-mono">{u.nip || '-'}</span>
                      {u.employmentStatus && (
                        <span className="block text-[11px] text-slate-500">{u.employmentStatus}</span>
                      )}
                    </td>
                    <td className="px-4 py-3.5">
                      <StatusText status={u.active ? 'ACTIVE' : 'INACTIVE'} label={u.active ? 'Aktif' : 'Nonaktif'} />
                    </td>
                    {isSuperAdmin && (
                      <td className="px-5 py-3.5 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => setEditUser(u)}
                            title="Ubah data pengguna"
                            className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100"
                          >
                            <Edit3 className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setResetPwdUser(u);
                              setResetNewPwd('');
                            }}
                            title="Atur ulang kata sandi"
                            className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-amber-700 hover:bg-amber-50"
                          >
                            <KeyRound className="h-3.5 w-3.5" />
                          </button>
                          {u.uid !== userProfile?.uid && (
                            <button
                              type="button"
                              onClick={() => void handleToggleActive(u)}
                              title={u.active ? 'Nonaktifkan Akun' : 'Aktifkan Akun'}
                              className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100"
                            >
                              {u.active ? (
                                <UserX className="h-3.5 w-3.5 text-red-600" />
                              ) : (
                                <UserCheck className="h-3.5 w-3.5 text-emerald-600" />
                              )}
                            </button>
                          )}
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

      {/* Modal Create Username & Password Account */}
      <Modal
        open={createModalOpen}
        onClose={() => setCreateModalOpen(false)}
        title="Buat Akun Pengguna Baru"
        subtitle="Pengguna baru akan langsung dapat masuk menggunakan username dan kata sandi yang dibuat di sini."
      >
        <form onSubmit={handleCreateAccount} className="space-y-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-semibold text-slate-700">Username *</label>
              <input
                type="text"
                required
                minLength={3}
                maxLength={32}
                value={createForm.username}
                onChange={(e) => setCreateForm({ ...createForm, username: e.target.value })}
                placeholder="Contoh: pamong5 atau guru3"
                className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 font-mono text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700">Kata Sandi Awal (min. 6 karakter) *</label>
              <div className="relative mt-1">
                <input
                  type={showCreatePwd ? 'text' : 'password'}
                  required
                  minLength={6}
                  value={createForm.password}
                  onChange={(e) => setCreateForm({ ...createForm, password: e.target.value })}
                  placeholder="Minimal 6 karakter"
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 pr-9 text-sm"
                />
                <button
                  type="button"
                  onClick={() => setShowCreatePwd((s) => !s)}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
                >
                  {showCreatePwd ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700">Nama Lengkap *</label>
              <input
                type="text"
                required
                minLength={2}
                value={createForm.fullName}
                onChange={(e) => setCreateForm({ ...createForm, fullName: e.target.value })}
                className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700">Peran Sistem *</label>
              <select
                value={createForm.role}
                onChange={(e) => setCreateForm({ ...createForm, role: e.target.value as UserRole })}
                className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
              >
                {Object.entries(ROLE_LABELS).map(([k, lbl]) => (
                  <option key={k} value={k}>
                    {lbl}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700">NIP / Nomor Induk Pegawai</label>
              <input
                type="text"
                value={createForm.nip}
                onChange={(e) => setCreateForm({ ...createForm, nip: e.target.value })}
                className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 font-mono text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700">Status Kepegawaian</label>
              <input
                type="text"
                value={createForm.employmentStatus}
                onChange={(e) => setCreateForm({ ...createForm, employmentStatus: e.target.value })}
                placeholder="Pamong Belajar / Guru / Kepala SKB"
                className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
          </div>

          <div className="flex justify-end gap-2.5 pt-2">
            <button
              type="button"
              onClick={() => setCreateModalOpen(false)}
              className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={creating}
              className="rounded-xl bg-gradient-to-r from-[#1D4ED8] to-[#0D9488] px-4 py-2 text-sm font-semibold text-white hover:opacity-95 disabled:opacity-60"
            >
              {creating ? 'Membuat Akun...' : 'Buat Akun Sekarang'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Modal 8 Institutional Preset Accounts */}
      <Modal
        open={presetModalOpen}
        onClose={() => setPresetModalOpen(false)}
        title="Struktur & Aktivasi 8 Akun Standar Lembaga"
        subtitle="Super Admin (1), Kepala SPNF SKB (1), Pamong Belajar (4), dan Guru / Tutor (2)."
        size="xl"
      >
        <form onSubmit={handleProvisionPresets} className="space-y-4">
          {missingPresets.length > 0 && (
            <div className="rounded-xl border border-blue-100 bg-blue-50/70 p-4">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
                <div className="flex-1">
                  <label className="block text-xs font-semibold text-slate-800">
                    Kata Sandi Awal Bersama (untuk {missingPresets.length} akun yang belum dibuat)
                  </label>
                  <div className="relative mt-1">
                    <input
                      type={showPresetPwd ? 'text' : 'password'}
                      value={sharedPresetPassword}
                      onChange={(e) => setSharedPresetPassword(e.target.value)}
                      placeholder="Minimal 6 karakter (dapat diubah masing-masing pengguna di Profil Saya)"
                      className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 pr-9 text-sm"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPresetPwd((s) => !s)}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
                    >
                      {showPresetPwd ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                </div>
              </div>
            </div>
          )}

          <div className="divide-y divide-slate-200 rounded-xl border border-slate-200 bg-white">
            {INSTITUTIONAL_ACCOUNT_PRESETS.map((preset) => {
              const exists = existingUsernames.has(preset.username.toLowerCase());
              return (
                <div
                  key={preset.key}
                  className="flex flex-col gap-2 p-3.5 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-xs font-bold text-blue-700">@{preset.username}</span>
                      <span className="text-xs font-semibold text-slate-900">{preset.fullName}</span>
                      <span className="text-[11px] font-medium text-teal-700">· {ROLE_LABELS[preset.role]}</span>
                    </div>
                    <p className="mt-0.5 text-[11px] text-slate-500">{preset.scopeDescription}</p>
                  </div>
                  {exists ? (
                    <StatusText status="ACTIVE" label="Sudah Aktif" />
                  ) : (
                    <input
                      type={showPresetPwd ? 'text' : 'password'}
                      value={customPresetPasswords[preset.username] ?? ''}
                      onChange={(e) =>
                        setCustomPresetPasswords((prev) => ({
                          ...prev,
                          [preset.username]: e.target.value,
                        }))
                      }
                      placeholder="Ikuti sandi bersama"
                      className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-xs sm:w-44"
                    />
                  )}
                </div>
              );
            })}
          </div>

          <div className="flex justify-end gap-2.5 pt-2">
            <button
              type="button"
              onClick={() => setPresetModalOpen(false)}
              className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              Tutup
            </button>
            {missingPresets.length > 0 && (
              <button
                type="submit"
                disabled={provisioningBatch}
                className="rounded-xl bg-gradient-to-r from-[#1D4ED8] to-[#0D9488] px-4 py-2 text-sm font-semibold text-white hover:opacity-95 disabled:opacity-60"
              >
                {provisioningBatch
                  ? 'Membuat Akun...'
                  : `Buat ${missingPresets.length} Akun Belum Aktif`}
              </button>
            )}
          </div>
        </form>
      </Modal>

      {/* Modal Edit Active User */}
      <Modal
        open={Boolean(editUser)}
        onClose={() => setEditUser(null)}
        title="Ubah Data & Hak Akses Pengguna"
      >
        {editUser && (
          <form onSubmit={handleSaveUserEdit} className="space-y-4">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label className="block text-xs font-semibold text-slate-700">Nama Lengkap</label>
                <input
                  type="text"
                  required
                  value={editUser.fullName}
                  onChange={(e) => setEditUser({ ...editUser, fullName: e.target.value })}
                  className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700">Peran Sistem</label>
                <select
                  value={editUser.role}
                  onChange={(e) => setEditUser({ ...editUser, role: e.target.value as UserRole })}
                  className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                >
                  {Object.entries(ROLE_LABELS).map(([k, lbl]) => (
                    <option key={k} value={k}>
                      {lbl}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700">NIP</label>
                <input
                  type="text"
                  value={editUser.nip || ''}
                  onChange={(e) => setEditUser({ ...editUser, nip: e.target.value })}
                  className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 font-mono text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700">Status Kepegawaian</label>
                <input
                  type="text"
                  value={editUser.employmentStatus || ''}
                  onChange={(e) => setEditUser({ ...editUser, employmentStatus: e.target.value })}
                  className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700">Email Kontak</label>
                <input
                  type="email"
                  value={editUser.contactEmail || ''}
                  onChange={(e) => setEditUser({ ...editUser, contactEmail: e.target.value })}
                  className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700">Nomor Telepon</label>
                <input
                  type="text"
                  value={editUser.phone || ''}
                  onChange={(e) => setEditUser({ ...editUser, phone: e.target.value })}
                  className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
            </div>

            {groups.length > 0 && (
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-slate-700">Rombel Ditugaskan</label>
                <div className="flex max-h-32 flex-wrap gap-2 overflow-y-auto rounded-xl border border-slate-200 p-2.5">
                  {groups
                    .filter((g) => g.status === 'ACTIVE')
                    .map((g) => {
                      const checked = (editUser.assignedGroups || []).includes(g.id);
                      return (
                        <label key={g.id} className="inline-flex items-center gap-1.5 text-xs text-slate-700">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={(e) => {
                              const curr = editUser.assignedGroups || [];
                              setEditUser({
                                ...editUser,
                                assignedGroups: e.target.checked
                                  ? [...curr, g.id]
                                  : curr.filter((x) => x !== g.id),
                              });
                            }}
                          />
                          {g.name}
                        </label>
                      );
                    })}
                </div>
              </div>
            )}

            {subjects.length > 0 && (
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-slate-700">Mata Pelajaran Diampu</label>
                <div className="flex max-h-32 flex-wrap gap-2 overflow-y-auto rounded-xl border border-slate-200 p-2.5">
                  {subjects
                    .filter((s) => s.status === 'ACTIVE')
                    .map((s) => {
                      const checked = (editUser.assignedSubjects || []).includes(s.id);
                      return (
                        <label key={s.id} className="inline-flex items-center gap-1.5 text-xs text-slate-700">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={(e) => {
                              const curr = editUser.assignedSubjects || [];
                              setEditUser({
                                ...editUser,
                                assignedSubjects: e.target.checked
                                  ? [...curr, s.id]
                                  : curr.filter((x) => x !== s.id),
                              });
                            }}
                          />
                          {s.name} ({s.programCode.replace('_', ' ')})
                        </label>
                      );
                    })}
                </div>
              </div>
            )}

            <div className="flex justify-end gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => setEditUser(null)}
                className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
              >
                Batal
              </button>
              <button
                type="submit"
                className="rounded-xl bg-gradient-to-r from-[#1D4ED8] to-[#0D9488] px-4 py-2 text-sm font-semibold text-white hover:opacity-95"
              >
                Simpan Perubahan
              </button>
            </div>
          </form>
        )}
      </Modal>

      {/* Modal Admin Password Reset */}
      <Modal
        open={Boolean(resetPwdUser)}
        onClose={() => setResetPwdUser(null)}
        title="Atur Ulang Kata Sandi Pengguna"
        subtitle={resetPwdUser ? `Akun: @${resetPwdUser.username || resetPwdUser.email} (${resetPwdUser.fullName})` : ''}
      >
        {resetPwdUser && (
          <form onSubmit={handleResetUserPassword} className="space-y-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700">Kata Sandi Baru (min. 6 karakter) *</label>
              <div className="relative mt-1">
                <input
                  type={showResetPwd ? 'text' : 'password'}
                  required
                  minLength={6}
                  value={resetNewPwd}
                  onChange={(e) => setResetNewPwd(e.target.value)}
                  placeholder="Masukkan kata sandi baru"
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 pr-9 text-sm"
                />
                <button
                  type="button"
                  onClick={() => setShowResetPwd((s) => !s)}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
                >
                  {showResetPwd ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>
            <div className="flex justify-end gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => setResetPwdUser(null)}
                className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={resettingPwd}
                className="rounded-xl bg-amber-600 px-4 py-2 text-sm font-semibold text-white hover:bg-amber-700 disabled:opacity-60"
              >
                {resettingPwd ? 'Menyimpan...' : 'Simpan Kata Sandi Baru'}
              </button>
            </div>
          </form>
        )}
      </Modal>
    </div>
  );
}
