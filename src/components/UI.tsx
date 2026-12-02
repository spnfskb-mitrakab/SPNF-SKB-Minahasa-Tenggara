import React, { useEffect } from 'react';
import { AlertCircle, CheckCircle2, Clock, FileText, X, XCircle } from 'lucide-react';

export type StatAccent = 'blue' | 'teal' | 'indigo' | 'amber' | 'rose' | 'violet' | 'emerald';

const STAT_ACCENT_STYLES: Record<
  StatAccent,
  { bar: string; iconBg: string; cardTint: string; valueColor: string }
> = {
  blue: {
    bar: 'from-blue-600 to-sky-400',
    iconBg: 'from-blue-600 to-sky-500',
    cardTint: 'border-blue-100/90 hover:border-blue-300/80',
    valueColor: 'text-slate-900',
  },
  teal: {
    bar: 'from-teal-600 to-emerald-400',
    iconBg: 'from-teal-600 to-emerald-500',
    cardTint: 'border-teal-100/90 hover:border-teal-300/80',
    valueColor: 'text-slate-900',
  },
  indigo: {
    bar: 'from-indigo-600 to-blue-500',
    iconBg: 'from-indigo-600 to-violet-500',
    cardTint: 'border-indigo-100/90 hover:border-indigo-300/80',
    valueColor: 'text-slate-900',
  },
  amber: {
    bar: 'from-amber-500 to-orange-400',
    iconBg: 'from-amber-500 to-orange-500',
    cardTint: 'border-amber-100/90 hover:border-amber-300/80',
    valueColor: 'text-slate-900',
  },
  rose: {
    bar: 'from-rose-600 to-pink-500',
    iconBg: 'from-rose-600 to-pink-500',
    cardTint: 'border-rose-100/90 hover:border-rose-300/80',
    valueColor: 'text-slate-900',
  },
  violet: {
    bar: 'from-violet-600 to-fuchsia-500',
    iconBg: 'from-violet-600 to-purple-500',
    cardTint: 'border-violet-100/90 hover:border-violet-300/80',
    valueColor: 'text-slate-900',
  },
  emerald: {
    bar: 'from-emerald-600 to-teal-400',
    iconBg: 'from-emerald-600 to-green-500',
    cardTint: 'border-emerald-100/90 hover:border-emerald-300/80',
    valueColor: 'text-slate-900',
  },
};

export function PageHeader({
  title,
  description,
  actions,
}: {
  title: string;
  description?: string;
  actions?: React.ReactNode;
}) {
  return (
    <div className="mb-6 flex flex-col gap-3 rounded-2xl border border-slate-200/80 bg-white/85 px-6 py-5 shadow-sm shadow-slate-900/[0.03] backdrop-blur-sm sm:flex-row sm:items-center sm:justify-between">
      <div className="min-w-0">
        <h1 className="font-display text-xl font-bold tracking-tight text-slate-900 sm:text-2xl">{title}</h1>
        {description && <p className="mt-1 text-sm text-slate-600">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2.5 shrink-0">{actions}</div>}
    </div>
  );
}

export function StatCard({
  label,
  value,
  subtext,
  icon,
  accent = 'blue',
}: {
  label: string;
  value: string | number;
  subtext?: string;
  icon?: React.ReactNode;
  accent?: StatAccent;
}) {
  const theme = STAT_ACCENT_STYLES[accent];
  return (
    <div
      className={`group relative overflow-hidden rounded-2xl border bg-white/95 p-5 shadow-sm shadow-slate-900/[0.03] transition-all duration-200 hover:-translate-y-0.5 hover:shadow-md ${theme.cardTint}`}
    >
      <div className={`absolute inset-x-0 top-0 h-1 bg-gradient-to-r ${theme.bar}`} />
      <div className="flex items-start justify-between gap-3">
        <p className="text-xs font-semibold text-slate-500">{label}</p>
        {icon && (
          <div
            className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br text-white shadow-sm ${theme.iconBg}`}
          >
            {icon}
          </div>
        )}
      </div>
      <p className={`mt-2.5 font-display text-2xl font-bold tracking-tight tabular-nums ${theme.valueColor}`}>
        {value}
      </p>
      {subtext && <p className="mt-1 text-xs text-slate-500">{subtext}</p>}
    </div>
  );
}

export function StatusText({
  status,
  label,
}: {
  status: string;
  label?: string;
}) {
  const norm = status.toUpperCase();
  if (norm === 'APPROVED' || norm === 'ACTIVE' || norm === 'PRESENT' || norm === 'FINAL' || norm === 'CLAIMED') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700 whitespace-nowrap">
        <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-600" />
        <span>{label || status}</span>
      </span>
    );
  }
  if (norm === 'SUBMITTED' || norm === 'PENDING') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-blue-700 whitespace-nowrap">
        <Clock className="h-3.5 w-3.5 shrink-0 text-blue-600" />
        <span>{label || status}</span>
      </span>
    );
  }
  if (norm === 'REVISION' || norm === 'SICK' || norm === 'PERMISSION') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-700 whitespace-nowrap">
        <AlertCircle className="h-3.5 w-3.5 shrink-0 text-amber-600" />
        <span>{label || status}</span>
      </span>
    );
  }
  if (norm === 'ABSENT' || norm === 'INACTIVE' || norm === 'REVOKED') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-rose-700 whitespace-nowrap">
        <XCircle className="h-3.5 w-3.5 shrink-0 text-rose-600" />
        <span>{label || status}</span>
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 whitespace-nowrap">
      <FileText className="h-3.5 w-3.5 shrink-0 text-slate-500" />
      <span>{label || status}</span>
    </span>
  );
}

export function EmptyState({
  title,
  description,
  action,
  icon,
}: {
  title: string;
  description: string;
  action?: React.ReactNode;
  icon?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-blue-200 bg-gradient-to-br from-white via-blue-50/30 to-teal-50/30 px-6 py-12 text-center">
      {icon && (
        <div className="mb-3 rounded-xl bg-gradient-to-br from-blue-100 to-teal-100 p-3 text-[#1D4ED8] shadow-sm">
          {icon}
        </div>
      )}
      <h3 className="font-display text-sm font-semibold text-slate-900">{title}</h3>
      <p className="mt-1 max-w-md text-xs leading-relaxed text-slate-500">{description}</p>
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function Modal({
  open,
  onClose,
  title,
  subtitle,
  children,
  size = 'lg',
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  children: React.ReactNode;
  size?: 'md' | 'lg' | 'xl' | '2xl';
}) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  const widthClass =
    size === 'md'
      ? 'max-w-md'
      : size === 'lg'
      ? 'max-w-2xl'
      : size === 'xl'
      ? 'max-w-4xl'
      : 'max-w-6xl';

  return (
    <div className="no-print fixed inset-0 z-50 flex items-center justify-center bg-slate-900/55 p-4 backdrop-blur-sm">
      <div
        role="dialog"
        aria-modal="true"
        className={`flex max-h-[90dvh] w-full flex-col overflow-hidden rounded-2xl border border-slate-200/90 bg-white shadow-2xl ${widthClass}`}
      >
        <div className="h-1 w-full bg-gradient-to-r from-[#2563EB] via-[#0D9488] to-[#F59E0B] shrink-0" />
        <div className="flex items-start justify-between gap-4 border-b border-slate-200 px-6 py-4">
          <div className="min-w-0">
            <h2 className="font-display text-base font-bold text-slate-900">{title}</h2>
            {subtitle && <p className="mt-0.5 text-xs text-slate-500">{subtitle}</p>}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup dialog"
            className="rounded-lg p-1.5 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700"
          >
            <X className="h-5 w-5" />
          </button>
        </div>
        <div className="flex-1 overflow-y-auto overscroll-contain px-6 py-5">{children}</div>
      </div>
    </div>
  );
}

export function ConfirmDialog({
  open,
  title,
  message,
  confirmLabel = 'Ya, Lanjutkan',
  cancelLabel = 'Batal',
  danger = false,
  onConfirm,
  onCancel,
}: {
  open: boolean;
  title: string;
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
  danger?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  return (
    <Modal open={open} onClose={onCancel} title={title} size="md">
      <p className="text-sm leading-relaxed text-slate-600">{message}</p>
      <div className="mt-6 flex justify-end gap-2.5">
        <button
          type="button"
          onClick={onCancel}
          className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
        >
          {cancelLabel}
        </button>
        <button
          type="button"
          onClick={onConfirm}
          className={`rounded-xl px-4 py-2 text-sm font-semibold text-white shadow-sm whitespace-nowrap ${
            danger
              ? 'bg-gradient-to-r from-rose-600 to-red-600 hover:opacity-95'
              : 'bg-gradient-to-r from-[#1D4ED8] to-[#0D9488] hover:opacity-95'
          }`}
        >
          {confirmLabel}
        </button>
      </div>
    </Modal>
  );
}

export function LoadingRows({ count = 4 }: { count?: number }) {
  return (
    <div className="space-y-3 rounded-2xl border border-slate-200/90 bg-white p-5">
      {Array.from({ length: count }).map((_, idx) => (
        <div key={idx} className="h-10 animate-pulse rounded-xl bg-gradient-to-r from-slate-100 via-blue-50/50 to-slate-100" />
      ))}
    </div>
  );
}
