import { getSessionToken } from './sessionToken';
import type {
  AppNotification,
  AuditLog,
  UserAccount,
  UserRole,
} from '../types';

type Unsubscribe = () => void;

const collectionListeners = new Map<string, Set<() => void>>();

export function notifyCollectionUpdated(collectionName: string): void {
  const listeners = collectionListeners.get(collectionName);
  if (!listeners) return;
  for (const fn of listeners) {
    fn();
  }
}

async function apiRequest<T>(url: string, options: RequestInit = {}): Promise<T> {
  const token = getSessionToken();
  if (!token) {
    throw new Error('Sesi login belum aktif. Silakan masuk terlebih dahulu.');
  }

  const res = await fetch(url, {
    cache: 'no-store',
    ...options,
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
      ...(options.headers || {}),
    },
  });

  const payload = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(payload?.error || `Permintaan gagal (${res.status})`);
  }
  return payload as T;
}

export function cleanPayload<T extends Record<string, unknown>>(obj: T): Record<string, unknown> {
  const result: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(obj)) {
    if (value !== undefined) {
      result[key] = value;
    }
  }
  return result;
}

export function generateId(_collectionName?: string): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID().replace(/-/g, '').slice(0, 20);
  }
  return `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`;
}

export function subscribeCollection<T>(
  collectionName: string,
  onData: (items: T[]) => void
): Unsubscribe {
  let active = true;

  const load = async () => {
    if (!active || !getSessionToken()) return;
    try {
      const data = await apiRequest<{ items: T[] }>(`/api/db/${encodeURIComponent(collectionName)}`);
      if (active) {
        onData(Array.isArray(data.items) ? data.items : []);
      }
    } catch (err) {
      console.error(`Error loading ${collectionName}:`, err);
    }
  };

  let set = collectionListeners.get(collectionName);
  if (!set) {
    set = new Set();
    collectionListeners.set(collectionName, set);
  }
  const trigger = () => {
    void load();
  };
  set.add(trigger);

  void load();
  const intervalId = window.setInterval(trigger, 15000);

  return () => {
    active = false;
    window.clearInterval(intervalId);
    const currentSet = collectionListeners.get(collectionName);
    if (currentSet) {
      currentSet.delete(trigger);
      if (currentSet.size === 0) {
        collectionListeners.delete(collectionName);
      }
    }
  };
}

export async function fetchCollection<T>(collectionName: string): Promise<T[]> {
  const data = await apiRequest<{ items: T[] }>(`/api/db/${encodeURIComponent(collectionName)}`);
  return Array.isArray(data.items) ? data.items : [];
}

export async function fetchDocument<T>(collectionName: string, docId: string): Promise<T | null> {
  const data = await apiRequest<{ item: T | null }>(
    `/api/db/${encodeURIComponent(collectionName)}/${encodeURIComponent(docId)}`
  );
  return data.item || null;
}

export async function createDocument(
  collectionName: string,
  data: Record<string, unknown>,
  _uid: string,
  customId?: string
): Promise<string> {
  const id = customId || generateId(collectionName);
  const payload = cleanPayload(data);
  const res = await apiRequest<{ item: { id: string } }>(`/api/db/${encodeURIComponent(collectionName)}`, {
    method: 'POST',
    body: JSON.stringify({ id, data: payload }),
  });
  notifyCollectionUpdated(collectionName);
  return res.item?.id || id;
}

export async function updateDocument(
  collectionName: string,
  docId: string,
  data: Record<string, unknown>,
  _uid: string
): Promise<void> {
  const payload = cleanPayload(data);
  delete payload.id;
  delete payload.createdAt;
  delete payload.createdBy;
  await apiRequest(`/api/db/${encodeURIComponent(collectionName)}/${encodeURIComponent(docId)}`, {
    method: 'PATCH',
    body: JSON.stringify({ data: payload }),
  });
  notifyCollectionUpdated(collectionName);
}

export async function removeDocument(collectionName: string, docId: string): Promise<void> {
  await apiRequest(`/api/db/${encodeURIComponent(collectionName)}/${encodeURIComponent(docId)}`, {
    method: 'DELETE',
  });
  notifyCollectionUpdated(collectionName);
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
  try {
    await createDocument(
      'audit_logs',
      {
        userId: params.userId,
        userEmail: params.userEmail.slice(0, 160),
        userRole: params.userRole,
        action: params.action,
        recordType: params.recordType.slice(0, 80),
        recordId: params.recordId.slice(0, 128),
        summary: params.summary.slice(0, 400),
      },
      params.userId
    );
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
  try {
    await createDocument(
      'notifications',
      {
        targetUid: params.targetUid || '',
        targetRole: params.targetRole || 'ALL',
        title: params.title.slice(0, 160),
        message: params.message.slice(0, 500),
        type: params.type,
        linkModule: params.linkModule || 'dashboard',
        read: false,
        status: 'ACTIVE',
      },
      params.createdBy
    );
  } catch (error) {
    console.error('Notification error:', error);
  }
}

export async function markNotificationRead(notifId: string): Promise<void> {
  await apiRequest(`/api/db/notifications/${encodeURIComponent(notifId)}`, {
    method: 'PATCH',
    body: JSON.stringify({ data: { read: true } }),
  });
  notifyCollectionUpdated('notifications');
}

export function subscribeUserNotifications(
  _uid: string,
  onData: (items: AppNotification[]) => void
): Unsubscribe {
  return subscribeCollection<AppNotification>('notifications', onData);
}

export async function syncStaffDirectory(user: UserAccount): Promise<void> {
  notifyCollectionUpdated('staff_directory');
  void user;
}

export async function ensureBaseInstitutionStructure(_uid: string, _role: UserRole): Promise<void> {
  // Handled atomically on server during initial system bootstrap.
}

export async function fetchAuditLogs(maxCount = 200): Promise<AuditLog[]> {
  const logs = await fetchCollection<AuditLog>('audit_logs');
  return logs.slice(0, maxCount);
}
