import React, { useEffect, useState } from 'react';
import {
  Award,
  BarChart3,
  Bell,
  BookOpen,
  Building2,
  CalendarDays,
  CalendarRange,
  CheckCheck,
  ChevronLeft,
  ChevronRight,
  ClipboardCheck,
  FileSpreadsheet,
  FileText,
  GraduationCap,
  Layers,
  LayoutDashboard,
  LogOut,
  Menu,
  NotebookPen,
  ShieldCheck,
  Sparkles,
  UserCog,
  Users,
  X,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import {
  markNotificationRead,
  subscribeUserNotifications,
} from '../services/firestoreService';
import {
  ROLE_LABELS,
  type AcademicYear,
  type AppNotification,
  type ModuleKey,
  type Semester,
  type UserRole,
} from '../types';

interface NavItem {
  key: ModuleKey;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  roles: UserRole[];
  section: string;
}

const SECTION_THEMES: Record<string, { iconBox: string; activeBg: string; labelColor: string }> = {
  Utama: {
    iconBox: 'bg-blue-50 text-blue-600',
    activeBg: 'bg-gradient-to-r from-[#1D4ED8] to-[#0284C7] text-white shadow-sm shadow-blue-600/20',
    labelColor: 'text-blue-600',
  },
  'Master Data': {
    iconBox: 'bg-teal-50 text-teal-600',
    activeBg: 'bg-gradient-to-r from-[#0D9488] to-[#10B981] text-white shadow-sm shadow-teal-600/20',
    labelColor: 'text-teal-700',
  },
  Akademik: {
    iconBox: 'bg-indigo-50 text-indigo-600',
    activeBg: 'bg-gradient-to-r from-[#4F46E5] to-[#2563EB] text-white shadow-sm shadow-indigo-600/20',
    labelColor: 'text-indigo-600',
  },
  Pembelajaran: {
    iconBox: 'bg-amber-50 text-amber-600',
    activeBg: 'bg-gradient-to-r from-[#D97706] to-[#EA580C] text-white shadow-sm shadow-amber-600/20',
    labelColor: 'text-amber-700',
  },
  Evaluasi: {
    iconBox: 'bg-rose-50 text-rose-600',
    activeBg: 'bg-gradient-to-r from-[#E11D48] to-[#DB2777] text-white shadow-sm shadow-rose-600/20',
    labelColor: 'text-rose-600',
  },
  'Alat Bantu': {
    iconBox: 'bg-violet-50 text-violet-600',
    activeBg: 'bg-gradient-to-r from-[#7C3AED] to-[#9333EA] text-white shadow-sm shadow-violet-600/20',
    labelColor: 'text-violet-600',
  },
  Keamanan: {
    iconBox: 'bg-cyan-50 text-cyan-700',
    activeBg: 'bg-gradient-to-r from-[#0891B2] to-[#0284C7] text-white shadow-sm shadow-cyan-600/20',
    labelColor: 'text-cyan-700',
  },
  Akun: {
    iconBox: 'bg-sky-50 text-sky-700',
    activeBg: 'bg-gradient-to-r from-[#0284C7] to-[#2563EB] text-white shadow-sm shadow-sky-600/20',
    labelColor: 'text-sky-700',
  },
};

const NAV_ITEMS: NavItem[] = [
  {
    key: 'dashboard',
    label: 'Beranda',
    icon: LayoutDashboard,
    roles: ['SUPER_ADMIN', 'HEAD_OF_INSTITUTION', 'ACADEMIC_ADMIN', 'LEARNING_TUTOR', 'TEACHER'],
    section: 'Utama',
  },
  {
    key: 'head-dashboard',
    label: 'Dasbor Kepala SKB',
    icon: BarChart3,
    roles: ['SUPER_ADMIN', 'HEAD_OF_INSTITUTION'],
    section: 'Utama',
  },
  {
    key: 'institution',
    label: 'Profil Lembaga',
    icon: Building2,
    roles: ['SUPER_ADMIN', 'HEAD_OF_INSTITUTION', 'ACADEMIC_ADMIN'],
    section: 'Master Data',
  },
  {
    key: 'users',
    label: 'Pengguna & Peran',
    icon: Users,
    roles: ['SUPER_ADMIN', 'HEAD_OF_INSTITUTION', 'ACADEMIC_ADMIN'],
    section: 'Master Data',
  },
  {
    key: 'students',
    label: 'Peserta Didik',
    icon: GraduationCap,
    roles: ['SUPER_ADMIN', 'HEAD_OF_INSTITUTION', 'ACADEMIC_ADMIN', 'LEARNING_TUTOR', 'TEACHER'],
    section: 'Master Data',
  },
  {
    key: 'academics',
    label: 'Struktur Akademik',
    icon: Layers,
    roles: ['SUPER_ADMIN', 'HEAD_OF_INSTITUTION', 'ACADEMIC_ADMIN'],
    section: 'Akademik',
  },
  {
    key: 'curriculum',
    label: 'Kurikulum',
    icon: BookOpen,
    roles: ['SUPER_ADMIN', 'HEAD_OF_INSTITUTION', 'ACADEMIC_ADMIN', 'LEARNING_TUTOR', 'TEACHER'],
    section: 'Akademik',
  },
  {
    key: 'schedules',
    label: 'Jadwal Mengajar',
    icon: CalendarRange,
    roles: ['SUPER_ADMIN', 'HEAD_OF_INSTITUTION', 'ACADEMIC_ADMIN', 'LEARNING_TUTOR', 'TEACHER'],
    section: 'Akademik',
  },
  {
    key: 'calendar',
    label: 'Kalender Akademik',
    icon: CalendarDays,
    roles: ['SUPER_ADMIN', 'HEAD_OF_INSTITUTION', 'ACADEMIC_ADMIN', 'LEARNING_TUTOR', 'TEACHER'],
    section: 'Akademik',
  },
  {
    key: 'lesson-plans',
    label: 'RPP / Modul Ajar',
    icon: FileText,
    roles: ['SUPER_ADMIN', 'HEAD_OF_INSTITUTION', 'ACADEMIC_ADMIN', 'LEARNING_TUTOR', 'TEACHER'],
    section: 'Pembelajaran',
  },
  {
    key: 'journals',
    label: 'Jurnal Mengajar',
    icon: NotebookPen,
    roles: ['SUPER_ADMIN', 'HEAD_OF_INSTITUTION', 'ACADEMIC_ADMIN', 'LEARNING_TUTOR', 'TEACHER'],
    section: 'Pembelajaran',
  },
  {
    key: 'attendance',
    label: 'Presensi Siswa',
    icon: ClipboardCheck,
    roles: ['SUPER_ADMIN', 'HEAD_OF_INSTITUTION', 'ACADEMIC_ADMIN', 'LEARNING_TUTOR', 'TEACHER'],
    section: 'Pembelajaran',
  },
  {
    key: 'assessments',
    label: 'Asesmen & Nilai',
    icon: Award,
    roles: ['SUPER_ADMIN', 'HEAD_OF_INSTITUTION', 'ACADEMIC_ADMIN', 'LEARNING_TUTOR', 'TEACHER'],
    section: 'Evaluasi',
  },
  {
    key: 'reports',
    label: 'Rapor & Laporan',
    icon: BarChart3,
    roles: ['SUPER_ADMIN', 'HEAD_OF_INSTITUTION', 'ACADEMIC_ADMIN', 'LEARNING_TUTOR', 'TEACHER'],
    section: 'Evaluasi',
  },
  {
    key: 'ai-assistant',
    label: 'Asisten AI Pendidikan',
    icon: Sparkles,
    roles: ['SUPER_ADMIN', 'HEAD_OF_INSTITUTION', 'ACADEMIC_ADMIN', 'LEARNING_TUTOR', 'TEACHER'],
    section: 'Alat Bantu',
  },
  {
    key: 'audit-logs',
    label: 'Log Audit',
    icon: ShieldCheck,
    roles: ['SUPER_ADMIN', 'HEAD_OF_INSTITUTION'],
    section: 'Keamanan',
  },
  {
    key: 'profile',
    label: 'Profil Saya',
    icon: UserCog,
    roles: ['SUPER_ADMIN', 'HEAD_OF_INSTITUTION', 'ACADEMIC_ADMIN', 'LEARNING_TUTOR', 'TEACHER'],
    section: 'Akun',
  },
];

function getInitials(name?: string): string {
  const parts = (name || 'SK').trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'SK';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
}

export function LayoutShell({
  activeModule,
  onSelectModule,
  activeYear,
  activeSemester,
  children,
}: {
  activeModule: ModuleKey;
  onSelectModule: (m: ModuleKey) => void;
  activeYear: AcademicYear | null;
  activeSemester: Semester | null;
  children: React.ReactNode;
}) {
  const { userProfile, institution, signOut } = useAuth();
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [notifications, setNotifications] = useState<AppNotification[]>([]);

  useEffect(() => {
    if (!userProfile?.uid) return;
    const unsub = subscribeUserNotifications(userProfile.uid, setNotifications);
    return () => unsub();
  }, [userProfile?.uid]);

  const role = userProfile?.role || 'TEACHER';
  const visibleItems = NAV_ITEMS.filter((item) => item.roles.includes(role));
  const sections = Array.from(new Set(visibleItems.map((i) => i.section)));
  const currentNavItem = NAV_ITEMS.find((i) => i.key === activeModule);

  const relevantNotifications = notifications.filter(
    (n) => !n.targetRole || n.targetRole === 'ALL' || n.targetRole === role || n.targetUid === userProfile?.uid
  );
  const unreadCount = relevantNotifications.filter((n) => !n.read).length;

  const handleMarkRead = async (n: AppNotification) => {
    if (!n.read) {
      await markNotificationRead(n.id);
    }
    if (n.linkModule) {
      onSelectModule(n.linkModule as ModuleKey);
      setNotifOpen(false);
    }
  };

  const renderNavLinks = (collapsed: boolean) => (
    <nav className="flex-1 space-y-5 overflow-y-auto px-3 py-4">
      {sections.map((section) => {
        const items = visibleItems.filter((i) => i.section === section);
        const theme = SECTION_THEMES[section] || SECTION_THEMES.Utama;
        return (
          <div key={section}>
            {!collapsed && (
              <p className={`mb-1.5 px-3 text-[11px] font-bold tracking-wide ${theme.labelColor}`}>
                {section}
              </p>
            )}
            <div className="space-y-1">
              {items.map((item) => {
                const Icon = item.icon;
                const active = item.key === activeModule;
                return (
                  <button
                    key={item.key}
                    type="button"
                    onClick={() => {
                      onSelectModule(item.key);
                      setMobileMenuOpen(false);
                    }}
                    title={collapsed ? item.label : undefined}
                    className={`group flex w-full items-center gap-3 rounded-xl px-2.5 py-2 text-left text-sm font-medium transition-all duration-150 whitespace-nowrap ${
                      active
                        ? theme.activeBg
                        : 'text-slate-700 hover:bg-slate-100/90 hover:text-slate-950'
                    }`}
                  >
                    <span
                      className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg transition-colors ${
                        active ? 'bg-white/20 text-white' : theme.iconBox
                      }`}
                    >
                      <Icon className="h-4 w-4" />
                    </span>
                    {!collapsed && <span className="truncate">{item.label}</span>}
                  </button>
                );
              })}
            </div>
          </div>
        );
      })}
    </nav>
  );

  return (
    <div className="flex min-h-screen text-slate-900">
      {/* Desktop Sidebar */}
      <aside
        className={`no-print hidden lg:flex lg:flex-col lg:border-r lg:border-slate-200/80 lg:bg-white/90 lg:backdrop-blur-md transition-all duration-200 shrink-0 ${
          sidebarCollapsed ? 'lg:w-[76px]' : 'lg:w-[272px]'
        }`}
      >
        <div className="flex h-16 items-center justify-between bg-gradient-to-r from-[#0F2747] via-[#1D4ED8] to-[#0D9488] px-4 text-white shadow-sm">
          {!sidebarCollapsed && (
            <div className="flex items-center gap-2.5 min-w-0">
              {institution?.logoDataUrl ? (
                <img
                  src={institution.logoDataUrl}
                  alt="Logo Lembaga"
                  className="h-9 w-9 rounded-lg bg-white object-contain p-0.5 shadow-sm shrink-0"
                  referrerPolicy="no-referrer"
                />
              ) : (
                <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-gradient-to-br from-amber-400 to-orange-500 font-display text-xs font-extrabold text-slate-950 shadow-sm shrink-0">
                  SKB
                </div>
              )}
              <div className="min-w-0">
                <p className="truncate font-display text-sm font-bold tracking-tight text-white">
                  SIMPEL SKB MITRA
                </p>
                <p className="truncate text-[11px] text-teal-100">SPNF SKB Minahasa Tenggara</p>
              </div>
            </div>
          )}
          <button
            type="button"
            onClick={() => setSidebarCollapsed((c) => !c)}
            aria-label={sidebarCollapsed ? 'Perluas menu samping' : 'Ciutkan menu samping'}
            className="rounded-lg p-1.5 text-blue-100 transition-colors hover:bg-white/15 hover:text-white shrink-0"
          >
            {sidebarCollapsed ? <ChevronRight className="h-4 w-4" /> : <ChevronLeft className="h-4 w-4" />}
          </button>
        </div>

        {renderNavLinks(sidebarCollapsed)}

        {!sidebarCollapsed && (
          <div className="m-3 rounded-xl border border-blue-100 bg-gradient-to-br from-blue-50/80 to-teal-50/70 p-3.5 text-xs text-slate-600">
            <p className="font-semibold text-slate-800 truncate">
              {institution?.name || 'SPNF SKB Minahasa Tenggara'}
            </p>
            <p className="mt-0.5 truncate text-slate-600">
              {activeYear ? `TA ${activeYear.name}` : 'Tahun Ajaran belum diatur'}
              {activeSemester ? ` · Sem. ${activeSemester.name}` : ''}
            </p>
          </div>
        )}
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="no-print fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-slate-900/50 backdrop-blur-[1px]"
            onClick={() => setMobileMenuOpen(false)}
          />
          <aside className="relative flex w-72 max-w-[85vw] flex-col bg-white shadow-2xl">
            <div className="flex h-16 items-center justify-between bg-gradient-to-r from-[#0F2747] via-[#1D4ED8] to-[#0D9488] px-4 text-white">
              <div className="flex min-w-0 items-center gap-2.5">
                {institution?.logoDataUrl ? (
                  <img
                    src={institution.logoDataUrl}
                    alt="Logo Lembaga"
                    className="h-9 w-9 shrink-0 rounded-lg bg-white object-contain p-0.5 shadow-sm"
                    referrerPolicy="no-referrer"
                  />
                ) : (
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-gradient-to-br from-amber-400 to-orange-500 font-display text-xs font-extrabold text-slate-950 shadow-sm">
                    SKB
                  </div>
                )}
                <div className="min-w-0">
                  <p className="truncate font-display text-sm font-bold">SIMPEL SKB MITRA</p>
                  <p className="truncate text-[11px] text-teal-100">
                    {institution?.name || 'SPNF SKB Minahasa Tenggara'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                aria-label="Tutup menu"
                className="rounded-lg p-1.5 text-white hover:bg-white/15 shrink-0"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            {renderNavLinks(false)}
            <div className="border-t border-slate-200 bg-gradient-to-br from-slate-50 to-blue-50/40 p-4">
              <div className="mb-3 flex items-center gap-2.5 min-w-0">
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-[#1D4ED8] to-[#0D9488] text-xs font-bold text-white">
                  {getInitials(userProfile?.fullName)}
                </div>
                <div className="min-w-0">
                  <p className="truncate text-xs font-semibold text-slate-900">{userProfile?.fullName}</p>
                  <p className="truncate text-[11px] text-slate-500">{ROLE_LABELS[role]}</p>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => {
                    onSelectModule('profile');
                    setMobileMenuOpen(false);
                  }}
                  className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-blue-200 bg-blue-50 px-3 py-2 text-xs font-semibold text-blue-700 hover:bg-blue-100"
                >
                  <UserCog className="h-3.5 w-3.5" />
                  Edit Profil
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMobileMenuOpen(false);
                    void signOut();
                  }}
                  className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-rose-50 hover:border-rose-200 hover:text-rose-700"
                >
                  <LogOut className="h-3.5 w-3.5" />
                  Keluar
                </button>
              </div>
            </div>
          </aside>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Top Navigation Bar */}
        <header className="no-print sticky top-0 z-30 border-b border-slate-200/80 bg-white/85 backdrop-blur-md">
          <div className="h-0.5 w-full bg-gradient-to-r from-[#2563EB] via-[#0D9488] to-[#F59E0B]" />
          <div className="flex h-[62px] items-center justify-between gap-4 px-4 sm:px-6">
            <div className="flex items-center gap-3 min-w-0">
              <button
                type="button"
                onClick={() => setMobileMenuOpen(true)}
                aria-label="Buka navigasi"
                className="rounded-xl p-2 text-slate-600 hover:bg-blue-50 hover:text-blue-700 lg:hidden"
              >
                <Menu className="h-5 w-5" />
              </button>
              <div className="flex items-center gap-2 text-sm min-w-0">
                <span className="hidden sm:inline font-medium text-slate-400 truncate">SIMPEL SKB MITRA</span>
                <span className="hidden sm:inline text-slate-300">/</span>
                <span className="font-display font-semibold text-slate-900 truncate">
                  {currentNavItem?.label || 'Beranda'}
                </span>
              </div>
            </div>

            <div className="flex items-center gap-3 shrink-0">
              {activeYear && (
                <div className="hidden md:flex items-center gap-1.5 text-xs font-medium text-slate-600 whitespace-nowrap">
                  <FileSpreadsheet className="h-3.5 w-3.5 text-teal-600" />
                  <span>TA {activeYear.name}</span>
                  {activeSemester && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span>Semester {activeSemester.name}</span>
                    </>
                  )}
                </div>
              )}

              {/* Notification Bell */}
              <div className="relative">
                <button
                  type="button"
                  onClick={() => setNotifOpen((o) => !o)}
                  aria-label="Notifikasi"
                  className="relative rounded-xl border border-slate-200 bg-white p-2 text-slate-600 transition-colors hover:border-blue-200 hover:bg-blue-50/50 hover:text-blue-700"
                >
                  <Bell className="h-4 w-4" />
                  {unreadCount > 0 && (
                    <span className="absolute -right-1 -top-1 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-gradient-to-r from-rose-500 to-orange-500 px-1 text-[10px] font-bold text-white shadow-sm tabular-nums">
                      {unreadCount}
                    </span>
                  )}
                </button>

                {notifOpen && (
                  <div className="absolute right-0 mt-2 w-[calc(100vw-2rem)] sm:w-80 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xl z-40">
                    <div className="flex items-center justify-between border-b border-slate-200 bg-gradient-to-r from-blue-50/70 to-teal-50/70 px-4 py-3">
                      <p className="font-display text-xs font-bold text-slate-900">Pusat Notifikasi</p>
                      <span className="text-xs font-medium text-blue-700 tabular-nums">
                        {unreadCount} belum dibaca
                      </span>
                    </div>
                    <div className="max-h-80 divide-y divide-slate-100 overflow-y-auto">
                      {relevantNotifications.length === 0 ? (
                        <div className="px-4 py-8 text-center text-xs text-slate-500">
                          Belum ada notifikasi terbaru.
                        </div>
                      ) : (
                        relevantNotifications.slice(0, 15).map((n) => (
                          <button
                            key={n.id}
                            type="button"
                            onClick={() => void handleMarkRead(n)}
                            className={`flex w-full items-start gap-2.5 px-4 py-3 text-left transition-colors hover:bg-slate-50 ${
                              n.read ? 'bg-white' : 'bg-blue-50/45'
                            }`}
                          >
                            <CheckCheck
                              className={`mt-0.5 h-4 w-4 shrink-0 ${
                                n.read ? 'text-slate-300' : 'text-[#2563EB]'
                              }`}
                            />
                            <div className="min-w-0 flex-1">
                              <p className="text-xs font-semibold text-slate-900">{n.title}</p>
                              <p className="mt-0.5 text-xs text-slate-600 line-clamp-2">{n.message}</p>
                            </div>
                          </button>
                        ))
                      )}
                    </div>
                  </div>
                )}
              </div>

              {/* User Profile */}
              <div className="flex items-center gap-2.5 border-l border-slate-200 pl-3">
                <button
                  type="button"
                  onClick={() => onSelectModule('profile')}
                  title="Edit Profil & Kata Sandi"
                  className="group flex items-center gap-2.5 rounded-xl px-2 py-1 text-left transition-colors hover:bg-blue-50/70"
                >
                  <div className="hidden h-8 w-8 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-[#1D4ED8] to-[#0D9488] font-display text-xs font-bold text-white shadow-sm sm:flex">
                    {getInitials(userProfile?.fullName)}
                  </div>
                  <div className="hidden sm:block text-left min-w-0">
                    <p className="max-w-[150px] truncate text-xs font-semibold text-slate-900 group-hover:text-blue-700">
                      {userProfile?.fullName}
                    </p>
                    <p className="max-w-[150px] truncate text-[11px] text-slate-500">
                      {userProfile?.username ? `@${userProfile.username} · ` : ''}
                      {ROLE_LABELS[role]}
                    </p>
                  </div>
                </button>
                <button
                  type="button"
                  onClick={() => void signOut()}
                  title="Keluar dari aplikasi"
                  className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 transition-colors hover:border-rose-200 hover:bg-rose-50 hover:text-rose-700 whitespace-nowrap"
                >
                  <LogOut className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">Keluar</span>
                </button>
              </div>
            </div>
          </div>
        </header>

        {/* Main Workspace */}
        <main className="flex-1 p-4 sm:p-6 lg:p-8">
          <div className="mx-auto max-w-[1360px]">{children}</div>
        </main>
      </div>
    </div>
  );
}
