import {
  collection,
  doc,
  getDoc,
  getDocs,
  setDoc,
  updateDoc,
  deleteDoc,
  onSnapshot,
  query,
  orderBy,
  limit,
  where,
  serverTimestamp,
  type QueryConstraint,
  type Unsubscribe,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../config/firebase';
import type {
  AcademicYear,
  AppNotification,
  AuditLog,
  InstitutionProfile,
  Phase,
  Program,
  Semester,
  UserAccount,
  UserRole,
} from '../types';

export function cleanPayload<T extends Record<string, unknown>>(obj: T): Record<string, unknown> {
  const result: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(obj)) {
    if (value !== undefined) {
      result[key] = value;
    }
  }
  return result;
}

export function generateId(collectionName: string): string {
  return doc(collection(db, collectionName)).id;
}

export function subscribeCollection<T>(
  collectionName: string,
  onData: (items: T[]) => void,
  constraints: QueryConstraint[] = []
): Unsubscribe {
  const ref = collection(db, collectionName);
  const q = constraints.length > 0 ? query(ref, ...constraints) : ref;
  return onSnapshot(
    q,
    (snapshot) => {
      const items = snapshot.docs.map((d) => ({
        id: d.id,
        ...d.data(),
      })) as T[];
      onData(items);
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, collectionName);
    }
  );
}

export async function fetchCollection<T>(
  collectionName: string,
  constraints: QueryConstraint[] = []
): Promise<T[]> {
  try {
    const ref = collection(db, collectionName);
    const q = constraints.length > 0 ? query(ref, ...constraints) : ref;
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ id: d.id, ...d.data() })) as T[];
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, collectionName);
  }
}

export async function fetchDocument<T>(collectionName: string, docId: string): Promise<T | null> {
  try {
    const ref = doc(db, collectionName, docId);
    const snap = await getDoc(ref);
    if (!snap.exists()) return null;
    return { id: snap.id, ...snap.data() } as T;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, `${collectionName}/${docId}`);
  }
}

export async function createDocument(
  collectionName: string,
  data: Record<string, unknown>,
  uid: string,
  customId?: string
): Promise<string> {
  const id = customId || generateId(collectionName);
  const path = `${collectionName}/${id}`;
  try {
    const payload = cleanPayload({
      ...data,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
      createdBy: uid,
      updatedBy: uid,
    });
    await setDoc(doc(db, collectionName, id), payload);
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateDocument(
  collectionName: string,
  docId: string,
  data: Record<string, unknown>,
  uid: string
): Promise<void> {
  const path = `${collectionName}/${docId}`;
  try {
    const payload = cleanPayload({
      ...data,
      updatedAt: serverTimestamp(),
      updatedBy: uid,
    });
    delete payload.id;
    delete payload.createdAt;
    delete payload.createdBy;
    await updateDoc(doc(db, collectionName, docId), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function removeDocument(collectionName: string, docId: string): Promise<void> {
  const path = `${collectionName}/${docId}`;
  try {
    await deleteDoc(doc(db, collectionName, docId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function logAudit(params: {
  userId: string;
  userEmail: string;
  userRole: UserRole;
  action: AuditLog['action'];
  recordType: string;
  recordId: string;
  summary: string;
}): Promise<void> {
  const id = generateId('audit_logs');
  try {
    await setDoc(doc(db, 'audit_logs', id), {
      userId: params.userId,
      userEmail: params.userEmail.slice(0, 160),
      userRole: params.userRole,
      action: params.action,
      recordType: params.recordType.slice(0, 80),
      recordId: params.recordId.slice(0, 128),
      summary: params.summary.slice(0, 400),
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    console.error('Audit log error:', error);
  }
}

export async function createNotification(params: {
  targetUid?: string;
  targetRole?: string;
  title: string;
  message: string;
  type: AppNotification['type'];
  linkModule?: string;
  createdBy: string;
}): Promise<void> {
  const id = generateId('notifications');
  try {
    await setDoc(doc(db, 'notifications', id), {
      targetUid: params.targetUid || '',
      targetRole: params.targetRole || 'ALL',
      title: params.title.slice(0, 160),
      message: params.message.slice(0, 500),
      type: params.type,
      linkModule: params.linkModule || 'dashboard',
      read: false,
      status: 'ACTIVE',
      createdAt: serverTimestamp(),
      createdBy: params.createdBy,
    });
  } catch (error) {
    console.error('Notification error:', error);
  }
}

export async function markNotificationRead(notifId: string): Promise<void> {
  try {
    await updateDoc(doc(db, 'notifications', notifId), { read: true });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `notifications/${notifId}`);
  }
}

export function subscribeUserNotifications(
  uid: string,
  onData: (items: AppNotification[]) => void
): Unsubscribe {
  const q = query(
    collection(db, 'notifications'),
    where('targetUid', 'in', [uid, '']),
    limit(50)
  );
  return onSnapshot(
    q,
    (snap) => {
      const items = snap.docs.map((d) => ({ id: d.id, ...d.data() })) as AppNotification[];
      items.sort((a, b) => {
        const ta = (a.createdAt as { seconds?: number } | undefined)?.seconds || 0;
        const tb = (b.createdAt as { seconds?: number } | undefined)?.seconds || 0;
        return tb - ta;
      });
      onData(items);
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, 'notifications');
    }
  );
}

export async function syncStaffDirectory(user: UserAccount): Promise<void> {
  try {
    await setDoc(doc(db, 'staff_directory', user.uid), {
      uid: user.uid,
      fullName: user.fullName,
      role: user.role,
      active: user.active,
      assignedSubjects: user.assignedSubjects || [],
      assignedGroups: user.assignedGroups || [],
      status: user.status,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `staff_directory/${user.uid}`);
  }
}

/**
 * Ensures baseline institutional profile and structural Paket A/B/C & Phase A-F records exist
 * when Super Admin or Academic Admin initializes the system for the first time.
 * Does NOT fabricate students, grades, or official CP/TP.
 */
export async function ensureBaseInstitutionStructure(uid: string, role: UserRole): Promise<void> {
  if (role !== 'SUPER_ADMIN' && role !== 'ACADEMIC_ADMIN') return;

  try {
    if (role === 'SUPER_ADMIN') {
      const instRef = doc(db, 'institution', 'main');
      const instSnap = await getDoc(instRef);
      if (!instSnap.exists()) {
        const defaultInst: Omit<InstitutionProfile, 'id'> = {
          name: 'SPNF SKB Minahasa Tenggara',
          address: 'Kabupaten Minahasa Tenggara, Provinsi Sulawesi Utara',
          npsn: '',
          headName: '',
          headNip: '',
          email: 'spnfskbmitra25@gmail.com',
          phone: '',
          logoDataUrl: '',
          city: 'Ratahan, Minahasa Tenggara',
          signaturePlace: 'Ratahan',
          documentHeaderNote: 'Satuan Pendidikan Nonformal Sanggar Kegiatan Belajar',
          status: 'ACTIVE',
        };
        await createDocument('institution', defaultInst as Record<string, unknown>, uid, 'main');
      }
    }

    const existingPrograms = await fetchCollection<Program>('programs');
    if (existingPrograms.length === 0) {
      const programs: Array<Omit<Program, 'id'>> = [
        { code: 'PAKET_A', name: 'Paket A', description: 'Pendidikan Kesetaraan Setara SD/MI', status: 'ACTIVE' },
        { code: 'PAKET_B', name: 'Paket B', description: 'Pendidikan Kesetaraan Setara SMP/MTs', status: 'ACTIVE' },
        { code: 'PAKET_C', name: 'Paket C', description: 'Pendidikan Kesetaraan Setara SMA/MA', status: 'ACTIVE' },
      ];
      for (const prog of programs) {
        await createDocument('programs', prog as Record<string, unknown>, uid, prog.code);
      }
    }

    const existingPhases = await fetchCollection<Phase>('phases');
    if (existingPhases.length === 0) {
      const phases: Array<Omit<Phase, 'id'>> = [
        { programCode: 'PAKET_A', code: 'A', name: 'Fase A', gradeEquivalent: 'Setara Kelas I–II SD', status: 'ACTIVE' },
        { programCode: 'PAKET_A', code: 'B', name: 'Fase B', gradeEquivalent: 'Setara Kelas III–IV SD', status: 'ACTIVE' },
        { programCode: 'PAKET_A', code: 'C', name: 'Fase C', gradeEquivalent: 'Setara Kelas V–VI SD', status: 'ACTIVE' },
        { programCode: 'PAKET_B', code: 'D', name: 'Fase D', gradeEquivalent: 'Setara Kelas VII–IX SMP', status: 'ACTIVE' },
        { programCode: 'PAKET_C', code: 'E', name: 'Fase E', gradeEquivalent: 'Setara Kelas X SMA', status: 'ACTIVE' },
        { programCode: 'PAKET_C', code: 'F', name: 'Fase F', gradeEquivalent: 'Setara Kelas XI–XII SMA', status: 'ACTIVE' },
      ];
      for (const ph of phases) {
        await createDocument('phases', ph as Record<string, unknown>, uid, `PHASE_${ph.code}`);
      }
    }

    const existingYears = await fetchCollection<AcademicYear>('academic_years');
    if (existingYears.length === 0) {
      const yearId = await createDocument(
        'academic_years',
        {
          name: '2026/2027',
          startDate: '2026-07-13',
          endDate: '2027-06-18',
          isActive: true,
          status: 'ACTIVE',
        },
        uid,
        'TA_2026_2027'
      );
      const semesters: Array<Omit<Semester, 'id'>> = [
        { academicYearId: yearId, name: 'Ganjil', isActive: true, status: 'ACTIVE' },
        { academicYearId: yearId, name: 'Genap', isActive: false, status: 'ACTIVE' },
      ];
      for (const sem of semesters) {
        await createDocument('semesters', sem as Record<string, unknown>, uid, `${yearId}_${sem.name.toUpperCase()}`);
      }
    }
  } catch (err) {
    console.error('Bootstrap institutional structure notice:', err);
  }
}

export async function fetchAuditLogs(maxCount = 200): Promise<AuditLog[]> {
  return fetchCollection<AuditLog>('audit_logs', [orderBy('createdAt', 'desc'), limit(maxCount)]);
}
