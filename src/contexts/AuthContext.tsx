import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import {
  normalizeUsername,
  type InstitutionProfile,
  type UserAccount,
  type UserRole,
} from '../types';
import { fetchDocument, notifyCollectionUpdated } from '../services/firestoreService';
import { getSessionToken, setSessionToken } from '../services/sessionToken';

export type AuthAccessState = 'LOADING' | 'UNAUTHENTICATED' | 'UNREGISTERED' | 'INACTIVE' | 'READY';

export interface ActivateInitialAccountsInput {
  superAdminUsername: string;
  superAdminName: string;
  superAdminPassword: string;
  includeInstitutionalPresets: boolean;
  presetAccounts: Array<{
    username: string;
    fullName: string;
    role: UserRole;
    employmentStatus: string;
    password: string;
  }>;
}

export interface ActivateInitialAccountsResult {
  createdPresets: string[];
  failedPresets: Array<{ username: string; errorMessage: string }>;
}

export interface UpdateOwnProfileInput {
  fullName: string;
  nip: string;
  employmentStatus: string;
  contactEmail: string;
  phone: string;
  bio: string;
}

export interface PublicInstitutionBranding {
  name: string;
  city: string;
  documentHeaderNote: string;
  logoDataUrl: string;
}

interface AuthContextValue {
  userProfile: UserAccount | null;
  institution: InstitutionProfile | null;
  publicInstitution: PublicInstitutionBranding | null;
  accessState: AuthAccessState;
  authError: string | null;
  signingIn: boolean;
  bootstrapNeeded: boolean;
  signInWithUsernamePassword: (usernameOrEmail: string, password: string) => Promise<boolean>;
  activateInitialAccounts: (input: ActivateInitialAccountsInput) => Promise<ActivateInitialAccountsResult>;
  updateOwnProfile: (input: UpdateOwnProfileInput) => Promise<void>;
  changeOwnPassword: (currentPassword: string, newPassword: string) => Promise<void>;
  signOut: () => Promise<void>;
  refreshProfile: () => Promise<void>;
  refreshInstitution: () => Promise<void>;
  hasRole: (...roles: UserRole[]) => boolean;
}

const AuthContext = createContext<AuthContextValue>({
  userProfile: null,
  institution: null,
  publicInstitution: null,
  accessState: 'LOADING',
  authError: null,
  signingIn: false,
  bootstrapNeeded: false,
  signInWithUsernamePassword: async () => false,
  activateInitialAccounts: async () => ({ createdPresets: [], failedPresets: [] }),
  updateOwnProfile: async () => {},
  changeOwnPassword: async () => {},
  signOut: async () => {},
  refreshProfile: async () => {},
  refreshInstitution: async () => {},
  hasRole: () => false,
});

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [userProfile, setUserProfile] = useState<UserAccount | null>(null);
  const [institution, setInstitution] = useState<InstitutionProfile | null>(null);
  const [publicInstitution, setPublicInstitution] = useState<PublicInstitutionBranding | null>(null);
  const [accessState, setAccessState] = useState<AuthAccessState>('LOADING');
  const [authError, setAuthError] = useState<string | null>(null);
  const [signingIn, setSigningIn] = useState(false);
  const [bootstrapNeeded, setBootstrapNeeded] = useState(false);

  const checkBootstrapStatus = useCallback(async () => {
    try {
      const res = await fetch('/api/auth/status', { cache: 'no-store' });
      const data = await res.json().catch(() => ({}));
      setBootstrapNeeded(Boolean(data?.bootstrapNeeded));
      if (data?.publicInstitution) {
        setPublicInstitution(data.publicInstitution as PublicInstitutionBranding);
      }
    } catch {
      setBootstrapNeeded(false);
    }
  }, []);

  const loadInstitution = useCallback(async () => {
    try {
      const inst = await fetchDocument<InstitutionProfile>('institution', 'main');
      setInstitution(inst);
      if (inst) {
        setPublicInstitution({
          name: inst.name || 'SPNF SKB Minahasa Tenggara',
          city: inst.city || '',
          documentHeaderNote: inst.documentHeaderNote || '',
          logoDataUrl: inst.logoDataUrl || '',
        });
      }
    } catch {
      // non-fatal if not initialized yet
    }
  }, []);

  useEffect(() => {
    let active = true;
    const init = async () => {
      await checkBootstrapStatus();
      if (active) {
        setAccessState('UNAUTHENTICATED');
      }
    };
    void init();
    return () => {
      active = false;
    };
  }, [checkBootstrapStatus]);

  const signInWithUsernamePassword = async (usernameOrEmail: string, password: string): Promise<boolean> => {
    if (signingIn) return false;
    const cleanInput = normalizeUsername(usernameOrEmail);
    if (!cleanInput || !password) {
      setAuthError('Username dan kata sandi wajib diisi.');
      return false;
    }

    setAuthError(null);
    setSigningIn(true);
    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: cleanInput, password }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        if (res.status === 403) {
          setAccessState('INACTIVE');
        }
        setAuthError(data?.error || 'Username atau kata sandi tidak sesuai.');
        return false;
      }

      setSessionToken(data.token);
      setUserProfile(data.user as UserAccount);
      setBootstrapNeeded(false);
      await loadInstitution();
      setAccessState('READY');
      return true;
    } catch {
      setAuthError('Gagal terhubung ke server autentikasi. Periksa koneksi lalu coba lagi.');
      return false;
    } finally {
      setSigningIn(false);
    }
  };

  const activateInitialAccounts = async (
    input: ActivateInitialAccountsInput
  ): Promise<ActivateInitialAccountsResult> => {
    const cleanUsername = normalizeUsername(input.superAdminUsername);
    const cleanName = input.superAdminName.trim();
    if (cleanUsername.length < 3) {
      throw new Error('Username Super Admin minimal 3 karakter.');
    }
    if (cleanName.length < 2) {
      throw new Error('Nama lengkap Super Admin minimal 2 karakter.');
    }
    if (!input.superAdminPassword || input.superAdminPassword.length < 6) {
      throw new Error('Kata sandi Super Admin minimal 6 karakter.');
    }

    setAuthError(null);
    setSigningIn(true);
    try {
      const res = await fetch('/api/auth/bootstrap', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          superAdminUsername: cleanUsername,
          superAdminName: cleanName,
          superAdminPassword: input.superAdminPassword,
          includeInstitutionalPresets: input.includeInstitutionalPresets,
          presetAccounts: input.presetAccounts,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data?.error || 'Gagal mengaktifkan akun awal lembaga.');
      }

      setSessionToken(data.token);
      setUserProfile(data.user as UserAccount);
      setBootstrapNeeded(false);
      await loadInstitution();
      setAccessState('READY');

      return {
        createdPresets: Array.isArray(data.createdPresets) ? data.createdPresets : [],
        failedPresets: Array.isArray(data.failedPresets) ? data.failedPresets : [],
      };
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Gagal mengaktifkan akun awal lembaga.';
      setAuthError(msg);
      throw new Error(msg);
    } finally {
      setSigningIn(false);
    }
  };

  const updateOwnProfile = async (input: UpdateOwnProfileInput): Promise<void> => {
    const token = getSessionToken();
    if (!token || !userProfile) {
      throw new Error('Sesi pengguna tidak ditemukan.');
    }
    const cleanName = input.fullName.trim();
    if (cleanName.length < 2) {
      throw new Error('Nama lengkap minimal 2 karakter.');
    }

    const res = await fetch('/api/auth/profile', {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        fullName: cleanName.slice(0, 150),
        nip: input.nip.trim().slice(0, 64),
        employmentStatus: input.employmentStatus.trim().slice(0, 80),
        contactEmail: input.contactEmail.trim().slice(0, 160),
        phone: input.phone.trim().slice(0, 40),
        bio: input.bio.trim().slice(0, 400),
      }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(data?.error || 'Gagal memperbarui profil pribadi.');
    }

    setUserProfile(data.user as UserAccount);
    notifyCollectionUpdated('users');
    notifyCollectionUpdated('staff_directory');
  };

  const changeOwnPassword = async (currentPassword: string, newPassword: string): Promise<void> => {
    const token = getSessionToken();
    if (!token || !userProfile) {
      throw new Error('Sesi pengguna tidak valid.');
    }
    if (!currentPassword) {
      throw new Error('Kata sandi saat ini wajib diisi.');
    }
    if (!newPassword || newPassword.length < 6) {
      throw new Error('Kata sandi baru minimal 6 karakter.');
    }

    const res = await fetch('/api/auth/password', {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ currentPassword, newPassword }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(data?.error || 'Gagal memperbarui kata sandi.');
    }
  };

  const signOut = async () => {
    setSessionToken(null);
    setAuthError(null);
    setUserProfile(null);
    setInstitution(null);
    setAccessState('UNAUTHENTICATED');
    void checkBootstrapStatus();
  };

  const refreshProfile = async () => {
    const token = getSessionToken();
    if (!token) return;
    try {
      const res = await fetch('/api/auth/me', {
        cache: 'no-store',
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) {
        await signOut();
        return;
      }
      const data = await res.json().catch(() => ({}));
      if (data?.user) {
        setUserProfile(data.user as UserAccount);
      }
    } catch {
      // ignore transient network errors
    }
  };

  const hasRole = useCallback(
    (...roles: UserRole[]) => {
      if (!userProfile) return false;
      return roles.includes(userProfile.role);
    },
    [userProfile]
  );

  return (
    <AuthContext.Provider
      value={{
        userProfile,
        institution,
        publicInstitution,
        accessState,
        authError,
        signingIn,
        bootstrapNeeded,
        signInWithUsernamePassword,
        activateInitialAccounts,
        updateOwnProfile,
        changeOwnPassword,
        signOut,
        refreshProfile,
        refreshInstitution: loadInstitution,
        hasRole,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  return useContext(AuthContext);
}
