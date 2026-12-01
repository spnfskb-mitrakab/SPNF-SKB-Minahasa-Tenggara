import React, { useEffect, useMemo, useState } from 'react';
import { Edit3, Plus, Search, Trash2, UserCheck, UserPlus, UserX } from 'lucide-react';
import { EmptyState, LoadingRows, Modal, PageHeader, StatusText } from '../../components/UI';
import { useAuth } from '../../contexts/AuthContext';
import { useToast } from '../../contexts/ToastContext';
import {
  createDocument,
  logAudit,
  removeDocument,
  subscribeCollection,
  syncStaffDirectory,
  updateDocument,
} from '../../services/firestoreService';
import {
  ROLE_LABELS,
  type LearningGroup,
  type Subject,
  type UserAccount,
  type UserInvite,
  type UserRole,
} from '../../types';

export function UsersModule({
  subjects,
  groups,
}: {
  subjects: Subject[];
  groups: LearningGroup[];
}) {
  const { userProfile } = useAuth();
  const { showToast } = useToast();
  const isSuperAdmin = userProfile?.role === 'SUPER_ADMIN';

  const [users, setUsers] = useState<UserAccount[]>([]);
  const [invites, setInvites] = useState<UserInvite[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState<string>('ALL');

  const [inviteModalOpen, setInviteModalOpen] = useState(false);
  const [editUser, setEditUser] = useState<UserAccount | null>(null);

  const [inviteForm, setInviteForm] = useState({
    email: '',
    fullName: '',
    role: 'TEACHER' as UserRole,
    nip: '',
    employmentStatus: 'Pamong Belajar / Pendidik',
    assignedSubjects: [] as string[],
    assignedGroups: [] as string[],
    active: true,
  });

  useEffect(() => {
    const unsubUsers = subscribeCollection<UserAccount>('users', (list) => {
      setUsers(list);
      setLoading(false);
    });
    let unsubInvites = () => {};
    if (isSuperAdmin) {
      unsubInvites = subscribeCollection<UserInvite>('user_invites', setInvites);
    }
    return () => {
      unsubUsers();
      unsubInvites();
    };
  }, [isSuperAdmin]);

  const filteredUsers = useMemo(() => {
    return users.filter((u) => {
      const matchSearch =
        !search ||
        u.fullName.toLowerCase().includes(search.toLowerCase()) ||
        u.email.toLowerCase().includes(search.toLowerCase()) ||
        (u.nip || '').toLowerCase().includes(search.toLowerCase());
      const matchRole = roleFilter === 'ALL' || u.role === roleFilter;
      return matchSearch && matchRole;
    });
  }, [users, search, roleFilter]);

  const handleCreateInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isSuperAdmin || !userProfile) return;
    const normalizedEmail = inviteForm.email.trim().toLowerCase();
    const trimmedName = inviteForm.fullName.trim();
    if (!normalizedEmail || trimmedName.length < 2) {
      showToast('Email dan nama lengkap (minimal 2 karakter) wajib diisi', 'error');
      return;
    }

    const existingUser = users.find((u) => u.email.toLowerCase() === normalizedEmail);
    if (existingUser) {
      showToast(
        'Email sudah terdaftar sebagai akun aktif',
        'warning',
        'Gunakan tombol Ubah pada tabel pengguna untuk memperbarui peran atau status akun.'
      );
      return;
    }

    const existingInvite = invites.find(
      (inv) => inv.id === normalizedEmail || inv.email.toLowerCase() === normalizedEmail
    );

    const invitePayload = {
      email: normalizedEmail,
      fullName: trimmedName,
      role: inviteForm.role,
      nip: inviteForm.nip.trim(),
      employmentStatus: inviteForm.employmentStatus.trim(),
      assignedSubjects: inviteForm.assignedSubjects,
      assignedGroups: inviteForm.assignedGroups,
      active: inviteForm.active,
      claimed: false,
      status: 'PENDING' as const,
    };

    try {
      if (existingInvite) {
        await updateDocument('user_invites', normalizedEmail, invitePayload, userProfile.uid);
      } else {
        await createDocument('user_invites', invitePayload, userProfile.uid, normalizedEmail);
      }
      await logAudit({
        userId: userProfile.uid,
        userEmail: userProfile.email,
        userRole: userProfile.role,
        action: existingInvite ? 'UPDATE' : 'CREATE',
        recordType: 'user_invites',
        recordId: normalizedEmail,
        summary: `${existingInvite ? 'Memperbarui' : 'Mendaftarkan'} undangan akun ${trimmedName} (${inviteForm.role})`,
      });
      showToast(
        existingInvite ? 'Undangan pengguna diperbarui' : 'Pengguna berhasil didaftarkan',
        'success',
        'Pengguna dapat langsung masuk menggunakan akun Google-nya.'
      );
      setInviteModalOpen(false);
      setInviteForm({
        email: '',
        fullName: '',
        role: 'TEACHER',
        nip: '',
        employmentStatus: 'Pamong Belajar / Pendidik',
        assignedSubjects: [],
        assignedGroups: [],
        active: true,
      });
    } catch (err) {
      showToast('Gagal mendaftarkan pengguna', 'error', err instanceof Error ? err.message : undefined);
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
      const updatedFields = {
        fullName: editUser.fullName.trim(),
        role: editUser.role,
        nip: editUser.nip || '',
        employmentStatus: editUser.employmentStatus || '',
        active: editUser.active,
        status: editUser.active ? 'ACTIVE' : 'INACTIVE',
        assignedSubjects: editUser.assignedSubjects || [],
        assignedGroups: editUser.assignedGroups || [],
      };
      await updateDocument('users', editUser.uid, updatedFields, userProfile.uid);
      await syncStaffDirectory({ ...editUser, ...updatedFields, status: editUser.active ? 'ACTIVE' : 'INACTIVE' });
      await logAudit({
        userId: userProfile.uid,
        userEmail: userProfile.email,
        userRole: userProfile.role,
        action: 'UPDATE',
        recordType: 'users',
        recordId: editUser.uid,
        summary: `Memperbarui akun ${editUser.fullName} (${editUser.role})`,
      });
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
      await updateDocument(
        'users',
        u.uid,
        { active: nextActive, status: nextActive ? 'ACTIVE' : 'INACTIVE' },
        userProfile.uid
      );
      await syncStaffDirectory({ ...u, active: nextActive, status: nextActive ? 'ACTIVE' : 'INACTIVE' });
      await logAudit({
        userId: userProfile.uid,
        userEmail: userProfile.email,
        userRole: userProfile.role,
        action: 'UPDATE',
        recordType: 'users',
        recordId: u.uid,
        summary: `${nextActive ? 'Mengaktifkan' : 'Menonaktifkan'} akun ${u.fullName}`,
      });
      showToast(`Akun ${nextActive ? 'diaktifkan' : 'dinonaktifkan'}`, 'success');
    } catch (err) {
      showToast('Gagal mengubah status akun', 'error', err instanceof Error ? err.message : undefined);
    }
  };

  const handleDeleteInvite = async (inviteEmail: string) => {
    if (!isSuperAdmin || !userProfile) return;
    try {
      await removeDocument('user_invites', inviteEmail);
      showToast('Undangan akun dihapus', 'info');
    } catch (err) {
      showToast('Gagal menghapus undangan', 'error', err instanceof Error ? err.message : undefined);
    }
  };

  return (
    <div>
      <PageHeader
        title="Manajemen Pengguna & Peran (RBAC)"
        description="Pengaturan akun individu, peran akses sistem, NIP, status kepegawaian, dan penugasan rombel/mapel."
        actions={
          isSuperAdmin && (
            <button
              type="button"
              onClick={() => setInviteModalOpen(true)}
              className="inline-flex items-center gap-2 rounded-lg bg-[#17365D] px-4 py-2 text-xs font-semibold text-white hover:bg-[#1e4677] whitespace-nowrap"
            >
              <UserPlus className="h-4 w-4" />
              Daftarkan Pengguna Baru
            </button>
          )
        }
      />

      {/* Search & Filter Bar */}
      <div className="mb-4 flex flex-col gap-3 rounded-xl border border-slate-200 bg-white p-4 sm:flex-row sm:items-center">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Cari nama, email, atau NIP..."
            className="w-full rounded-lg border border-slate-300 py-2 pl-9 pr-3 text-sm focus:border-[#2563EB] focus:outline-none"
          />
        </div>
        <select
          value={roleFilter}
          onChange={(e) => setRoleFilter(e.target.value)}
          className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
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
          description="Daftarkan akun pendidik, pamong belajar, admin akademik, atau kepala lembaga agar mereka dapat masuk."
          action={
            isSuperAdmin && (
              <button
                type="button"
                onClick={() => setInviteModalOpen(true)}
                className="inline-flex items-center gap-2 rounded-lg bg-[#17365D] px-4 py-2 text-xs font-semibold text-white"
              >
                <Plus className="h-4 w-4" />
                Daftarkan Pengguna
              </button>
            )
          }
        />
      ) : (
        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 bg-slate-50 text-slate-600">
                <tr>
                  <th className="px-5 py-3 font-semibold">Nama & Email</th>
                  <th className="px-4 py-3 font-semibold">Peran Sistem</th>
                  <th className="px-4 py-3 font-semibold">NIP / Status Kepegawaian</th>
                  <th className="px-4 py-3 font-semibold">Status Akun</th>
                  {isSuperAdmin && <th className="px-5 py-3 text-right font-semibold">Aksi</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredUsers.map((u) => (
                  <tr key={u.uid} className="hover:bg-slate-50">
                    <td className="px-5 py-3.5">
                      <p className="font-semibold text-slate-900">{u.fullName}</p>
                      <p className="font-mono text-[11px] text-slate-500">{u.email}</p>
                    </td>
                    <td className="px-4 py-3.5 font-medium text-slate-700">{ROLE_LABELS[u.role]}</td>
                    <td className="px-4 py-3.5 text-slate-600">
                      <span className="font-mono">{u.nip || '-'}</span>
                      {u.employmentStatus && <span className="block text-[11px] text-slate-500">{u.employmentStatus}</span>}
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
                            className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100"
                          >
                            <Edit3 className="h-3.5 w-3.5" />
                          </button>
                          {u.uid !== userProfile?.uid && (
                            <button
                              type="button"
                              onClick={() => void handleToggleActive(u)}
                              title={u.active ? 'Nonaktifkan Akun' : 'Aktifkan Akun'}
                              className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100"
                            >
                              {u.active ? <UserX className="h-3.5 w-3.5 text-red-600" /> : <UserCheck className="h-3.5 w-3.5 text-emerald-600" />}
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

      {/* Pending Invites (Super Admin only) */}
      {isSuperAdmin && invites.length > 0 && (
        <div className="mt-6 rounded-xl border border-slate-200 bg-white">
          <div className="border-b border-slate-200 px-5 py-3.5">
            <h3 className="text-sm font-semibold text-slate-900">Daftar Pra-Registrasi Akun (Undangan Google Login)</h3>
            <p className="text-xs text-slate-500">Akun yang sudah didaftarkan dan menunggu pengguna masuk dengan Google</p>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 bg-slate-50 text-slate-600">
                <tr>
                  <th className="px-5 py-2.5 font-semibold">Email Google</th>
                  <th className="px-4 py-2.5 font-semibold">Nama Lengkap</th>
                  <th className="px-4 py-2.5 font-semibold">Peran</th>
                  <th className="px-4 py-2.5 font-semibold">Status</th>
                  <th className="px-5 py-2.5 text-right font-semibold">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {invites.map((inv) => (
                  <tr key={inv.id}>
                    <td className="px-5 py-3 font-mono text-slate-800">{inv.email}</td>
                    <td className="px-4 py-3 text-slate-700">{inv.fullName}</td>
                    <td className="px-4 py-3 text-slate-600">{ROLE_LABELS[inv.role]}</td>
                    <td className="px-4 py-3">
                      <StatusText
                        status={inv.status}
                        label={inv.status === 'CLAIMED' ? 'Sudah Aktif' : inv.status === 'PENDING' ? 'Menunggu Login' : 'Dicabut'}
                      />
                    </td>
                    <td className="px-5 py-3 text-right">
                      <button
                        type="button"
                        onClick={() => void handleDeleteInvite(inv.email)}
                        className="rounded-lg p-1.5 text-red-600 hover:bg-red-50"
                        title="Hapus undangan"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Modal Register / Invite User */}
      <Modal
        open={inviteModalOpen}
        onClose={() => setInviteModalOpen(false)}
        title="Daftarkan Pengguna Baru"
        subtitle="Pengguna akan otomatis memperoleh peran yang ditetapkan saat login menggunakan akun Google-nya."
      >
        <form onSubmit={handleCreateInvite} className="space-y-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-slate-700">Alamat Email Google *</label>
              <input
                type="email"
                required
                value={inviteForm.email}
                onChange={(e) => setInviteForm({ ...inviteForm, email: e.target.value })}
                placeholder="nama@gmail.com"
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700">Nama Lengkap *</label>
              <input
                type="text"
                required
                value={inviteForm.fullName}
                onChange={(e) => setInviteForm({ ...inviteForm, fullName: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700">Peran Sistem *</label>
              <select
                value={inviteForm.role}
                onChange={(e) => setInviteForm({ ...inviteForm, role: e.target.value as UserRole })}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              >
                {Object.entries(ROLE_LABELS).map(([k, lbl]) => (
                  <option key={k} value={k}>
                    {lbl}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700">NIP / Nomor Induk Pegawai</label>
              <input
                type="text"
                value={inviteForm.nip}
                onChange={(e) => setInviteForm({ ...inviteForm, nip: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700">Status Kepegawaian</label>
              <input
                type="text"
                value={inviteForm.employmentStatus}
                onChange={(e) => setInviteForm({ ...inviteForm, employmentStatus: e.target.value })}
                placeholder="PNS / PPPK / Honorer / Tutor"
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
          </div>

          <div className="flex justify-end gap-2.5 pt-2">
            <button
              type="button"
              onClick={() => setInviteModalOpen(false)}
              className="rounded-lg border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              Batal
            </button>
            <button
              type="submit"
              className="rounded-lg bg-[#17365D] px-4 py-2 text-sm font-semibold text-white hover:bg-[#1e4677]"
            >
              Simpan Pendaftaran
            </button>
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
                <label className="block text-xs font-medium text-slate-700">Nama Lengkap</label>
                <input
                  type="text"
                  required
                  value={editUser.fullName}
                  onChange={(e) => setEditUser({ ...editUser, fullName: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700">Peran Sistem</label>
                <select
                  value={editUser.role}
                  onChange={(e) => setEditUser({ ...editUser, role: e.target.value as UserRole })}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                >
                  {Object.entries(ROLE_LABELS).map(([k, lbl]) => (
                    <option key={k} value={k}>
                      {lbl}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700">NIP</label>
                <input
                  type="text"
                  value={editUser.nip || ''}
                  onChange={(e) => setEditUser({ ...editUser, nip: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700">Status Kepegawaian</label>
                <input
                  type="text"
                  value={editUser.employmentStatus || ''}
                  onChange={(e) => setEditUser({ ...editUser, employmentStatus: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
            </div>

            {groups.length > 0 && (
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">Rombel Ditugaskan</label>
                <div className="flex flex-wrap gap-2 max-h-32 overflow-y-auto rounded-lg border border-slate-200 p-2.5">
                  {groups.filter((g) => g.status === 'ACTIVE').map((g) => {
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
                              assignedGroups: e.target.checked ? [...curr, g.id] : curr.filter((x) => x !== g.id),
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
                <label className="block text-xs font-medium text-slate-700 mb-1.5">Mata Pelajaran Diampu</label>
                <div className="flex flex-wrap gap-2 max-h-32 overflow-y-auto rounded-lg border border-slate-200 p-2.5">
                  {subjects.filter((s) => s.status === 'ACTIVE').map((s) => {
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
                              assignedSubjects: e.target.checked ? [...curr, s.id] : curr.filter((x) => x !== s.id),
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
                className="rounded-lg border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
              >
                Batal
              </button>
              <button
                type="submit"
                className="rounded-lg bg-[#17365D] px-4 py-2 text-sm font-semibold text-white hover:bg-[#1e4677]"
              >
                Simpan Perubahan
              </button>
            </div>
          </form>
        )}
      </Modal>
    </div>
  );
}
