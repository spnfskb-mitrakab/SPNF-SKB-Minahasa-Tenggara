import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { onAuthStateChanged, signInWithPopup, signOut as fbSignOut, type User } from 'firebase/auth';
import { doc, getDoc, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import { auth, db, googleProvider, handleFirestoreError, OperationType } from '../config/firebase';
import {
  BOOTSTRAP_SUPER_ADMIN_EMAIL,
  type InstitutionProfile,
  type UserAccount,
  type UserInvite,
  type UserRole,
} from '../types';
import {
  ensureBaseInstitutionStructure,
  fetchDocument,
  logAudit,
  syncStaffDirectory,
} from '../services/firestoreService';

export type AuthAccessState = 'LOADING' | 'UNAUTHENTICATED' | 'UNREGISTERED' | 'INACTIVE' | 'READY';

interface AuthContextValue {
  firebaseUser: User | null;
  userProfile: UserAccount | null;
  institution: InstitutionProfile | null;
  accessState: AuthAccessState;
  authError: string | null;
  signInWithGoogle: () => Promise<void>;
  signOut: () => Promise<void>;
  refreshProfile: () => Promise<void>;
  refreshInstitution: () => Promise<void>;
  hasRole: (...roles: UserRole[]) => boolean;
}

const AuthContext = createContext<AuthContextValue>({
  firebaseUser: null,
  userProfile: null,
  institution: null,
  accessState: 'LOADING',
  authError: null,
  signInWithGoogle: async () => {},
  signOut: async () => {},
  refreshProfile: async () => {},
  refreshInstitution: async () => {},
  hasRole: () => false,
});

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [userProfile, setUserProfile] = useState<UserAccount | null>(null);
  const [institution, setInstitution] = useState<InstitutionProfile | null>(null);
  const [accessState, setAccessState] = useState<AuthAccessState>('LOADING');
  const [authError, setAuthError] = useState<string | null>(null);
  const justSignedInRef = useRef(false);

  const loadInstitution = useCallback(async () => {
    try {
      const inst = await fetchDocument<InstitutionProfile>('institution', 'main');
      setInstitution(inst);
    } catch {
      // non-fatal if not initialized yet
    }
  }, []);

  const resolveUserProfile = useCallback(
    async (fbUser: User) => {
      setAuthError(null);
      const email = (fbUser.email || '').trim().toLowerCase();
      if (!email || !fbUser.emailVerified) {
        setAuthError('Akun Google harus memiliki alamat email yang terverifikasi.');
        setAccessState('UNREGISTERED');
        return;
      }

      const userRef = doc(db, 'users', fbUser.uid);
      let userSnap;
      try {
        userSnap = await getDoc(userRef);
      } catch (err) {
        handleFirestoreError(err, OperationType.GET, `users/${fbUser.uid}`);
      }

      if (userSnap.exists()) {
        const profile = { id: userSnap.id, ...userSnap.data() } as UserAccount;
        if (!profile.active || profile.status === 'INACTIVE') {
          justSignedInRef.current = false;
          setUserProfile(profile);
          setAccessState('INACTIVE');
          return;
        }
        setUserProfile(profile);
        await syncStaffDirectory(profile);
        await ensureBaseInstitutionStructure(fbUser.uid, profile.role);
        await loadInstitution();
        if (justSignedInRef.current) {
          justSignedInRef.current = false;
          await logAudit({
            userId: fbUser.uid,
            userEmail: email,
            userRole: profile.role,
            action: 'LOGIN',
            recordType: 'users',
            recordId: fbUser.uid,
            summary: `Masuk ke sistem (${profile.role})`,
          });
        }
        setAccessState('READY');
        return;
      }

      // If bootstrapped Super Admin signs in for the first time
      if (email === BOOTSTRAP_SUPER_ADMIN_EMAIL) {
        const newProfile: Omit<UserAccount, 'id'> = {
          uid: fbUser.uid,
          email,
          fullName: fbUser.displayName || 'Super Administrator SKB',
          role: 'SUPER_ADMIN',
          nip: '',
          employmentStatus: 'Administrator Sistem',
          active: true,
          assignedSubjects: [],
          assignedGroups: [],
          status: 'ACTIVE',
        };
        try {
          await setDoc(userRef, {
            ...newProfile,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
            createdBy: fbUser.uid,
            updatedBy: fbUser.uid,
          });
        } catch (err) {
          handleFirestoreError(err, OperationType.CREATE, `users/${fbUser.uid}`);
        }
        const saved = { id: fbUser.uid, ...newProfile } as UserAccount;
        await syncStaffDirectory(saved);
        await ensureBaseInstitutionStructure(fbUser.uid, 'SUPER_ADMIN');
        await loadInstitution();
        await logAudit({
          userId: fbUser.uid,
          userEmail: email,
          userRole: 'SUPER_ADMIN',
          action: 'LOGIN',
          recordType: 'users',
          recordId: fbUser.uid,
          summary: 'Aktivasi awal akun Super Administrator SIMPEL SKB MITRA',
        });
        setUserProfile(saved);
        setAccessState('READY');
        return;
      }

      // Check pre-registered user invite by email
      const inviteRef = doc(db, 'user_invites', email);
      let inviteSnap;
      try {
        inviteSnap = await getDoc(inviteRef);
      } catch {
        inviteSnap = null;
      }

      if (inviteSnap && inviteSnap.exists()) {
        const invite = inviteSnap.data() as UserInvite;
        if (invite.status === 'PENDING' && invite.active) {
          const newProfile: Omit<UserAccount, 'id'> = {
            uid: fbUser.uid,
            email,
            fullName: invite.fullName || fbUser.displayName || email,
            role: invite.role,
            nip: invite.nip || '',
            employmentStatus: invite.employmentStatus || '',
            active: invite.active,
            assignedSubjects: invite.assignedSubjects || [],
            assignedGroups: invite.assignedGroups || [],
            status: invite.active ? 'ACTIVE' : 'INACTIVE',
          };
          try {
            await setDoc(userRef, {
              ...newProfile,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
              createdBy: fbUser.uid,
              updatedBy: fbUser.uid,
            });
            await updateDoc(inviteRef, {
              claimed: true,
              status: 'CLAIMED',
              updatedAt: serverTimestamp(),
              updatedBy: fbUser.uid,
            });
          } catch (err) {
            handleFirestoreError(err, OperationType.CREATE, `users/${fbUser.uid}`);
          }
          const saved = { id: fbUser.uid, ...newProfile } as UserAccount;
          await syncStaffDirectory(saved);
          await ensureBaseInstitutionStructure(fbUser.uid, saved.role);
          await loadInstitution();
          await logAudit({
            userId: fbUser.uid,
            userEmail: email,
            userRole: saved.role,
            action: 'LOGIN',
            recordType: 'users',
            recordId: fbUser.uid,
            summary: `Klaim akun terundang (${saved.role})`,
          });
          setUserProfile(saved);
          setAccessState('READY');
          return;
        }
      }

      // Not registered / not invited
      justSignedInRef.current = false;
      setUserProfile(null);
      setAccessState('UNREGISTERED');
    },
    [loadInstitution]
  );

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (fbUser) => {
      setFirebaseUser(fbUser);
      if (!fbUser) {
        justSignedInRef.current = false;
        setUserProfile(null);
        setInstitution(null);
        setAccessState('UNAUTHENTICATED');
        return;
      }
      setAccessState('LOADING');
      try {
        await resolveUserProfile(fbUser);
      } catch (err) {
        justSignedInRef.current = false;
        setAuthError(err instanceof Error ? err.message : 'Gagal memuat profil pengguna.');
        setAccessState('UNAUTHENTICATED');
      }
    });
    return () => unsub();
  }, [resolveUserProfile]);

  const signInWithGoogle = async () => {
    setAuthError(null);
    justSignedInRef.current = true;
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      justSignedInRef.current = false;
      const msg = err instanceof Error ? err.message : 'Gagal masuk dengan Google.';
      if (!msg.includes('popup-closed-by-user')) {
        setAuthError(msg);
      }
    }
  };

  const signOut = async () => {
    await fbSignOut(auth);
    setUserProfile(null);
    setAccessState('UNAUTHENTICATED');
  };

  const refreshProfile = async () => {
    if (firebaseUser) {
      await resolveUserProfile(firebaseUser);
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
        firebaseUser,
        userProfile,
        institution,
        accessState,
        authError,
        signInWithGoogle,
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
