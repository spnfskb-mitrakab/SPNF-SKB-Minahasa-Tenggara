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
];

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
        return (
          <div key={section}>
            {!collapsed && (
              <p className="mb-1.5 px-3 text-[11px] font-semibold tracking-wide text-slate-400">
                {section}
              </p>
            )}
            <div className="space-y-0.5">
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
                    className={`flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left text-sm font-medium transition-colors whitespace-nowrap ${
                      active
                        ? 'bg-[#17365D] text-white'
                        : 'text-slate-700 hover:bg-slate-100 hover:text-slate-900'
                    }`}
                  >
                    <Icon className={`h-4 w-4 shrink-0 ${active ? 'text-white' : 'text-slate-500'}`} />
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
    <div className="flex min-h-screen bg-[#F5F7FB] text-slate-900">
      {/* Desktop Sidebar */}
      <aside
        className={`no-print hidden lg:flex lg:flex-col lg:border-r lg:border-slate-200 lg:bg-white transition-all duration-200 shrink-0 ${
          sidebarCollapsed ? 'lg:w-[74px]' : 'lg:w-[264px]'
        }`}
      >
        <div className="flex h-16 items-center justify-between border-b border-slate-200 bg-[#17365D] px-4 text-white">
          {!sidebarCollapsed && (
            <div className="flex items-center gap-2.5 min-w-0">
              {institution?.logoDataUrl ? (
                <img
                  src={institution.logoDataUrl}
                  alt="Logo Lembaga"
                  className="h-8 w-8 rounded bg-white object-contain p-0.5 shrink-0"
                  referrerPolicy="no-referrer"
                />
              ) : (
                <div className="flex h-8 w-8 items-center justify-center rounded bg-white/15 font-display text-xs font-bold text-white shrink-0">
                  SKB
                </div>
              )}
              <div className="min-w-0">
                <p className="truncate font-display text-sm font-bold tracking-tight">SIMPEL SKB MITRA</p>
                <p className="truncate text-[11px] text-slate-200">SPNF SKB Minahasa Tenggara</p>
              </div>
            </div>
          )}
          <button
            type="button"
            onClick={() => setSidebarCollapsed((c) => !c)}
            aria-label={sidebarCollapsed ? 'Perluas menu samping' : 'Ciutkan menu samping'}
            className="rounded-lg p-1.5 text-slate-200 hover:bg-white/10 hover:text-white shrink-0"
          >
            {sidebarCollapsed ? <ChevronRight className="h-4 w-4" /> : <ChevronLeft className="h-4 w-4" />}
          </button>
        </div>

        {renderNavLinks(sidebarCollapsed)}

        {!sidebarCollapsed && (
          <div className="border-t border-slate-200 p-3.5 text-xs text-slate-500">
            <p className="font-medium text-slate-700 truncate">{institution?.name || 'SPNF SKB Minahasa Tenggara'}</p>
            <p className="mt-0.5 truncate">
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
            className="fixed inset-0 bg-slate-900/50"
            onClick={() => setMobileMenuOpen(false)}
          />
          <aside className="relative flex w-72 max-w-[85vw] flex-col bg-white shadow-xl">
            <div className="flex h-16 items-center justify-between border-b border-slate-200 bg-[#17365D] px-4 text-white">
              <div className="min-w-0">
                <p className="truncate font-display text-sm font-bold">SIMPEL SKB MITRA</p>
                <p className="truncate text-[11px] text-slate-200">SPNF SKB Minahasa Tenggara</p>
              </div>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                aria-label="Tutup menu"
                className="rounded-lg p-1.5 text-white hover:bg-white/10"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            {renderNavLinks(false)}
            <div className="border-t border-slate-200 bg-slate-50 p-4">
              <div className="mb-3 min-w-0">
                <p className="truncate text-xs font-semibold text-slate-900">{userProfile?.fullName}</p>
                <p className="truncate text-[11px] text-slate-500">{ROLE_LABELS[role]}</p>
                <p className="mt-1 truncate text-[11px] text-slate-500">
                  {activeYear ? `TA ${activeYear.name}` : 'Tahun Ajaran belum diatur'}
                  {activeSemester ? ` · Sem. ${activeSemester.name}` : ''}
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  void signOut();
                }}
                className="inline-flex w-full items-center justify-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100"
              >
                <LogOut className="h-3.5 w-3.5" />
                Keluar dari Aplikasi
              </button>
            </div>
          </aside>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Top Navigation Bar */}
        <header className="no-print sticky top-0 z-30 flex h-16 items-center justify-between gap-4 border-b border-slate-200 bg-white px-4 sm:px-6">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Buka navigasi"
              className="rounded-lg p-2 text-slate-600 hover:bg-slate-100 lg:hidden"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div className="flex items-center gap-2 text-sm min-w-0">
              <span className="hidden sm:inline text-slate-400 truncate">SIMPEL SKB MITRA</span>
              <span className="hidden sm:inline text-slate-300">/</span>
              <span className="font-medium text-slate-800 truncate">
                {currentNavItem?.label || 'Beranda'}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            {activeYear && (
              <div className="hidden md:flex items-center gap-1.5 text-xs text-slate-500 whitespace-nowrap">
                <FileSpreadsheet className="h-3.5 w-3.5 text-slate-400" />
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
                className="relative rounded-lg border border-slate-200 bg-white p-2 text-slate-600 hover:bg-slate-50 hover:text-slate-900"
              >
                <Bell className="h-4 w-4" />
                {unreadCount > 0 && (
                  <span className="absolute -right-1 -top-1 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-[#2563EB] px-1 text-[10px] font-semibold text-white tabular-nums">
                    {unreadCount}
                  </span>
                )}
              </button>

              {notifOpen && (
                <div className="absolute right-0 mt-2 w-[calc(100vw-2rem)] sm:w-80 rounded-xl border border-slate-200 bg-white shadow-lg z-40">
                  <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3">
                    <p className="text-xs font-semibold text-slate-900">Pusat Notifikasi</p>
                    <span className="text-xs text-slate-500 tabular-nums">{unreadCount} belum dibaca</span>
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
                            n.read ? 'bg-white' : 'bg-blue-50/40'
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
              <div className="hidden sm:block text-right min-w-0">
                <p className="max-w-[160px] truncate text-xs font-semibold text-slate-900">
                  {userProfile?.fullName}
                </p>
                <p className="max-w-[160px] truncate text-[11px] text-slate-500">
                  {ROLE_LABELS[role]}
                </p>
              </div>
              <button
                type="button"
                onClick={() => void signOut()}
                title="Keluar dari aplikasi"
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
              >
                <LogOut className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Keluar</span>
              </button>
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
