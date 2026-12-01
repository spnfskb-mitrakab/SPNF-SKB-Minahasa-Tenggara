import React, { useEffect, useState } from 'react';
import { Building2, ImagePlus, Save, Trash2 } from 'lucide-react';
import { PageHeader } from '../../components/UI';
import { useAuth } from '../../contexts/AuthContext';
import { useToast } from '../../contexts/ToastContext';
import { createDocument, logAudit, updateDocument } from '../../services/firestoreService';
import type { InstitutionProfile } from '../../types';

export function InstitutionModule() {
  const { userProfile, institution, refreshInstitution } = useAuth();
  const { showToast } = useToast();
  const canEdit = userProfile?.role === 'SUPER_ADMIN';

  const [form, setForm] = useState({
    name: 'SPNF SKB Minahasa Tenggara',
    address: '',
    npsn: '',
    headName: '',
    headNip: '',
    email: '',
    phone: '',
    logoDataUrl: '',
    city: 'Ratahan, Minahasa Tenggara',
    signaturePlace: 'Ratahan',
    documentHeaderNote: 'Satuan Pendidikan Nonformal Sanggar Kegiatan Belajar',
  });
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (institution) {
      setForm({
        name: institution.name || 'SPNF SKB Minahasa Tenggara',
        address: institution.address || '',
        npsn: institution.npsn || '',
        headName: institution.headName || '',
        headNip: institution.headNip || '',
        email: institution.email || '',
        phone: institution.phone || '',
        logoDataUrl: institution.logoDataUrl || '',
        city: institution.city || 'Ratahan, Minahasa Tenggara',
        signaturePlace: institution.signaturePlace || 'Ratahan',
        documentHeaderNote: institution.documentHeaderNote || '',
      });
    }
  }, [institution]);

  const handleLogoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const allowedTypes = ['image/png', 'image/jpeg', 'image/webp'];
    if (!allowedTypes.includes(file.type)) {
      showToast('Format file tidak didukung', 'error', 'Gunakan gambar PNG, JPG, atau WEBP.');
      return;
    }
    if (file.size > 2 * 1024 * 1024) {
      showToast('Ukuran file terlalu besar', 'error', 'Maksimal ukuran file unggahan adalah 2 MB.');
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement('canvas');
        const maxDim = 256;
        let { width, height } = img;
        if (width > maxDim || height > maxDim) {
          if (width > height) {
            height = Math.round((height * maxDim) / width);
            width = maxDim;
          } else {
            width = Math.round((width * maxDim) / height);
            height = maxDim;
          }
        }
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) return;
        ctx.drawImage(img, 0, 0, width, height);
        const compressed = canvas.toDataURL('image/png');
        if (compressed.length > 340000) {
          showToast('Logo terlalu kompleks', 'error', 'Pilih gambar logo yang lebih sederhana.');
          return;
        }
        setForm((prev) => ({ ...prev, logoDataUrl: compressed }));
        showToast('Logo siap disimpan', 'info', 'Klik Simpan Profil Lembaga untuk menerapkan.');
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canEdit || !userProfile) return;
    if (!form.name.trim()) {
      showToast('Nama lembaga wajib diisi', 'error');
      return;
    }

    setSaving(true);
    try {
      const payload: Omit<InstitutionProfile, 'id'> = {
        ...form,
        name: form.name.trim(),
        status: 'ACTIVE',
      };
      if (institution?.id) {
        await updateDocument('institution', institution.id, payload as Record<string, unknown>, userProfile.uid);
      } else {
        await createDocument('institution', payload as Record<string, unknown>, userProfile.uid, 'main');
      }
      await logAudit({
        userId: userProfile.uid,
        userEmail: userProfile.email,
        userRole: userProfile.role,
        action: 'UPDATE',
        recordType: 'institution',
        recordId: 'main',
        summary: `Memperbarui profil lembaga ${form.name}`,
      });
      await refreshInstitution();
      showToast('Profil lembaga berhasil disimpan', 'success');
    } catch (err) {
      showToast('Gagal menyimpan profil lembaga', 'error', err instanceof Error ? err.message : undefined);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div>
      <PageHeader
        title="Profil & Pengaturan Lembaga"
        description="Identitas resmi SPNF SKB Minahasa Tenggara, logo lembaga, dan konfigurasi kop dokumen."
      />

      <form onSubmit={handleSubmit} className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Logo Upload Panel */}
        <div className="rounded-xl border border-slate-200 bg-white p-6 lg:col-span-4">
          <h2 className="text-sm font-semibold text-slate-900">Logo Resmi Lembaga</h2>
          <p className="mt-1 text-xs text-slate-500">
            Unggah logo resmi SPNF SKB Minahasa Tenggara untuk kop surat PDF dan Word (.docx).
          </p>

          <div className="mt-5 flex flex-col items-center justify-center rounded-xl border border-dashed border-slate-300 bg-slate-50 p-6">
            {form.logoDataUrl ? (
              <img
                src={form.logoDataUrl}
                alt="Logo SPNF SKB Minahasa Tenggara"
                className="h-28 w-28 object-contain"
                referrerPolicy="no-referrer"
              />
            ) : (
              <div className="flex h-28 w-28 flex-col items-center justify-center rounded-lg bg-white text-slate-400 border border-slate-200">
                <Building2 className="h-8 w-8" />
                <span className="mt-1 text-[11px]">Belum ada logo</span>
              </div>
            )}

            {canEdit && (
              <div className="mt-4 flex flex-wrap justify-center gap-2">
                <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-[#17365D] px-3.5 py-2 text-xs font-medium text-white hover:bg-[#1e4677]">
                  <ImagePlus className="h-3.5 w-3.5" />
                  <span>Unggah Logo</span>
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    onChange={handleLogoUpload}
                    className="hidden"
                  />
                </label>
                {form.logoDataUrl && (
                  <button
                    type="button"
                    onClick={() => setForm((p) => ({ ...p, logoDataUrl: '' }))}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-red-600 hover:bg-red-50"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    Hapus
                  </button>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Institutional Details */}
        <div className="rounded-xl border border-slate-200 bg-white p-6 lg:col-span-8">
          <h2 className="text-sm font-semibold text-slate-900">Identitas & Pengaturan Dokumen Resmi</h2>
          <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-slate-700">Nama Lembaga *</label>
              <input
                type="text"
                required
                disabled={!canEdit}
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3.5 py-2 text-sm disabled:bg-slate-50"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700">NPSN</label>
              <input
                type="text"
                disabled={!canEdit}
                value={form.npsn}
                onChange={(e) => setForm({ ...form, npsn: e.target.value })}
                placeholder="Contoh: P999..."
                className="mt-1 w-full rounded-lg border border-slate-300 px-3.5 py-2 font-mono text-sm disabled:bg-slate-50"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700">Email Resmi Lembaga</label>
              <input
                type="email"
                disabled={!canEdit}
                value={form.email}
                onChange={(e) => setForm({ ...form, email: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3.5 py-2 text-sm disabled:bg-slate-50"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700">Nama Kepala SPNF SKB</label>
              <input
                type="text"
                disabled={!canEdit}
                value={form.headName}
                onChange={(e) => setForm({ ...form, headName: e.target.value })}
                placeholder="Nama lengkap beserta gelar"
                className="mt-1 w-full rounded-lg border border-slate-300 px-3.5 py-2 text-sm disabled:bg-slate-50"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700">NIP Kepala Lembaga</label>
              <input
                type="text"
                disabled={!canEdit}
                value={form.headNip}
                onChange={(e) => setForm({ ...form, headNip: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3.5 py-2 font-mono text-sm disabled:bg-slate-50"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700">Nomor Telepon</label>
              <input
                type="text"
                disabled={!canEdit}
                value={form.phone}
                onChange={(e) => setForm({ ...form, phone: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3.5 py-2 text-sm disabled:bg-slate-50"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700">Tempat Penandatanganan Dokumen</label>
              <input
                type="text"
                disabled={!canEdit}
                value={form.signaturePlace}
                onChange={(e) => setForm({ ...form, signaturePlace: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3.5 py-2 text-sm disabled:bg-slate-50"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-slate-700">Alamat Lengkap Lembaga</label>
              <textarea
                rows={2}
                disabled={!canEdit}
                value={form.address}
                onChange={(e) => setForm({ ...form, address: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3.5 py-2 text-sm disabled:bg-slate-50"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-slate-700">Keterangan Sub-Kop Dokumen Resmi</label>
              <input
                type="text"
                disabled={!canEdit}
                value={form.documentHeaderNote}
                onChange={(e) => setForm({ ...form, documentHeaderNote: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3.5 py-2 text-sm disabled:bg-slate-50"
              />
            </div>
          </div>

          {canEdit ? (
            <div className="mt-6 flex justify-end">
              <button
                type="submit"
                disabled={saving}
                className="inline-flex items-center gap-2 rounded-lg bg-[#17365D] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#1e4677] disabled:opacity-60"
              >
                <Save className="h-4 w-4" />
                {saving ? 'Menyimpan...' : 'Simpan Profil Lembaga'}
              </button>
            </div>
          ) : (
            <p className="mt-4 text-xs text-slate-500">
              Hanya Super Administrator yang dapat mengubah profil resmi lembaga.
            </p>
          )}
        </div>
      </form>
    </div>
  );
}
