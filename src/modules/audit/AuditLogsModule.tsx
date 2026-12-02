import React, { useEffect, useMemo, useState } from 'react';
import { Download, FileSpreadsheet, RefreshCw, Search, ShieldCheck } from 'lucide-react';
import { EmptyState, LoadingRows, PageHeader } from '../../components/UI';
import { useAuth } from '../../contexts/AuthContext';
import { useToast } from '../../contexts/ToastContext';
import { exportExcelWorkbook, exportOfficialPdf } from '../../services/documentExportService';
import { fetchAuditLogs } from '../../services/firestoreService';
import { ROLE_LABELS, type AuditLog } from '../../types';

const ACTION_LABELS: Record<AuditLog['action'], string> = {
  LOGIN: 'Masuk / Aktivasi',
  CREATE: 'Tambah Data',
  UPDATE: 'Perubahan Data',
  ARCHIVE: 'Arsip / Nonaktif',
  SUBMIT: 'Pengajuan Dokumen',
  APPROVE: 'Persetujuan',
  RETURN: 'Pengembalian Revisi',
  EXPORT: 'Ekspor Dokumen',
  AI_GENERATE: 'Generasi AI',
};

function formatAuditTime(createdAt: unknown): string {
  if (!createdAt) return '-';
  if (typeof createdAt === 'string') {
    const parsed = new Date(createdAt);
    return Number.isNaN(parsed.getTime()) ? '-' : parsed.toLocaleString('id-ID');
  }
  const secs = (createdAt as { seconds?: number })?.seconds;
  if (typeof secs === 'number') {
    return new Date(secs * 1000).toLocaleString('id-ID');
  }
  const iso = (createdAt as { iso?: string })?.iso;
  if (typeof iso === 'string') {
    const parsed = new Date(iso);
    return Number.isNaN(parsed.getTime()) ? '-' : parsed.toLocaleString('id-ID');
  }
  return '-';
}

export function AuditLogsModule() {
  const { userProfile, institution } = useAuth();
  const { showToast } = useToast();
  const canView = userProfile?.role === 'SUPER_ADMIN' || userProfile?.role === 'HEAD_OF_INSTITUTION';

  const [logs, setLogs] = useState<AuditLog[]>([]);
  const [loading, setLoading] = useState(true);
  const [actionFilter, setActionFilter] = useState('ALL');
  const [search, setSearch] = useState('');

  const loadLogs = async () => {
    if (!canView) {
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const data = await fetchAuditLogs(300);
      setLogs(data);
    } catch (err) {
      showToast('Gagal memuat log audit', 'error', err instanceof Error ? err.message : undefined);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadLogs();
  }, [canView]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return logs.filter((l) => {
      if (actionFilter !== 'ALL' && l.action !== actionFilter) return false;
      if (!q) return true;
      return (
        l.userEmail?.toLowerCase().includes(q) ||
        l.recordType.toLowerCase().includes(q) ||
        l.summary?.toLowerCase().includes(q)
      );
    });
  }, [logs, actionFilter, search]);

  if (!canView) {
    return (
      <EmptyState
        title="Akses Terbatas"
        description="Log Audit Keamanan hanya dapat diakses oleh Super Administrator dan Kepala SPNF SKB Minahasa Tenggara."
        icon={<ShieldCheck className="h-6 w-6" />}
      />
    );
  }

  const handleExportExcel = () => {
    exportExcelWorkbook('Log_Audit_SIMPEL_SKB_MITRA', [
      {
        name: 'Log Audit',
        rows: filtered.map((l, i) => ({
          No: i + 1,
          Waktu: formatAuditTime(l.createdAt),
          Pengguna: l.userEmail,
          Peran: ROLE_LABELS[l.userRole] || l.userRole,
          Aksi: ACTION_LABELS[l.action] || l.action,
          Modul: l.recordType,
          Ringkasan: l.summary,
        })),
      },
    ]);
  };

  const handleExportPdf = async () => {
    await exportOfficialPdf(institution, {
      filename: 'Log_Audit_Keamanan_SIMPEL_SKB_MITRA',
      title: 'Laporan Log Audit Aktivitas Sistem',
      subtitle: 'Catatan Keamanan & Akuntabilitas SIMPEL SKB MITRA (Append-Only)',
      orientation: 'landscape',
      table: {
        headers: ['Waktu', 'Pengguna', 'Peran', 'Aksi', 'Modul', 'Ringkasan Aktivitas'],
        rows: filtered.slice(0, 120).map((l) => [
          formatAuditTime(l.createdAt),
          l.userEmail || l.userId,
          ROLE_LABELS[l.userRole] || l.userRole,
          ACTION_LABELS[l.action] || l.action,
          l.recordType,
          l.summary || '-',
        ]),
      },
    });
  };

  return (
    <div>
      <PageHeader
        title="Log Audit Aktivitas Sistem"
        description="Rekam jejak seluruh perubahan data penting, persetujuan dokumen, ekspor, dan penggunaan asisten AI (tidak dapat dihapus atau diubah)."
        actions={
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => void loadLogs()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Muat Ulang
            </button>
            <button
              type="button"
              onClick={handleExportExcel}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              <FileSpreadsheet className="h-3.5 w-3.5 text-emerald-700" />
              Ekspor Excel
            </button>
            <button
              type="button"
              onClick={() => void handleExportPdf()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              <Download className="h-3.5 w-3.5 text-red-600" />
              Ekspor PDF
            </button>
          </div>
        }
      />

      <div className="mb-4 flex flex-wrap gap-3 rounded-xl border border-slate-200 bg-white p-4">
        <div className="relative flex-1 min-w-[220px]">
          <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Cari email pengguna, modul, atau ringkasan aktivitas..."
            className="w-full rounded-lg border border-slate-300 py-2 pl-9 pr-3 text-xs"
          />
        </div>
        <select
          value={actionFilter}
          onChange={(e) => setActionFilter(e.target.value)}
          className="rounded-lg border border-slate-300 px-3 py-2 text-xs"
        >
          <option value="ALL">Semua Jenis Aksi</option>
          {Object.entries(ACTION_LABELS).map(([k, lbl]) => (
            <option key={k} value={k}>{lbl}</option>
          ))}
        </select>
      </div>

      {loading ? (
        <LoadingRows count={6} />
      ) : filtered.length === 0 ? (
        <EmptyState
          title="Belum ada catatan audit"
          description="Aktivitas pengguna akan tercatat secara otomatis pada log audit ini."
          icon={<ShieldCheck className="h-6 w-6" />}
        />
      ) : (
        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 bg-slate-50 text-slate-600">
                <tr>
                  <th className="px-5 py-3 font-semibold">Waktu</th>
                  <th className="px-4 py-3 font-semibold">Pengguna & Peran</th>
                  <th className="px-4 py-3 font-semibold">Aksi</th>
                  <th className="px-4 py-3 font-semibold">Modul</th>
                  <th className="px-5 py-3 font-semibold">Ringkasan Aktivitas</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map((l) => (
                  <tr key={l.id} className="hover:bg-slate-50">
                    <td className="px-5 py-3 font-mono text-[11px] text-slate-500 whitespace-nowrap tabular-nums">
                      {formatAuditTime(l.createdAt)}
                    </td>
                    <td className="px-4 py-3">
                      <p className="font-medium text-slate-900">{l.userEmail || l.userId}</p>
                      <p className="text-[11px] text-slate-500">{ROLE_LABELS[l.userRole] || l.userRole}</p>
                    </td>
                    <td className="px-4 py-3 font-medium text-[#17365D] whitespace-nowrap">
                      {ACTION_LABELS[l.action] || l.action}
                    </td>
                    <td className="px-4 py-3 font-mono text-[11px] text-slate-600">{l.recordType}</td>
                    <td className="px-5 py-3 text-slate-700">{l.summary || '-'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
