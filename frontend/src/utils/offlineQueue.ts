import { CreateCitizenRequestPayload, CitizenRequestCreationResponse } from '../api/citizen';

export type OfflineSubmissionStatus =
  | 'DRAFT'
  | 'PENDING_SUBMISSION'
  | 'RETRYING'
  | 'SUBMISSION_FAILED'
  | 'SUBMITTED';

export interface PendingSubmissionRecord {
  id: string;
  clientSubmissionId: string;
  ownerKey?: string;
  payload: CreateCitizenRequestPayload;
  status: OfflineSubmissionStatus;
  retryCount: number;
  lastError?: string | null;
  referenceId?: string | null;
  trackingToken?: string | null;
  result?: CitizenRequestCreationResponse | null;
  attachmentMeta?: { name: string; size: number; type: string } | null;
  createdAt: string;
  updatedAt: string;
}

export interface LocalDraftRecord {
  id: string;
  ownerKey?: string;
  title: string;
  category: string;
  categoryId?: string;
  subcategory?: string;
  state: string;
  district: string;
  blockTaluka: string;
  gramPanchayat: string;
  villageLocality: string;
  description: string;
  reasonForNeed: string;
  estimatedPeopleAffected: string;
  latitude: string;
  longitude: string;
  answersJson?: string;
  attachmentMeta?: { name: string; size: number; type: string } | null;
  draftStatus: OfflineSubmissionStatus;
  clientSubmissionId: string;
  lastSavedAt: string;
}

const DB_NAME = 'nirikshan_offline_db';
const DB_VERSION = 1;
const STORE_PENDING = 'pending_submissions';
const STORE_DRAFTS = 'citizen_drafts';
const LS_PENDING_KEY = 'nirikshan_pending_submissions_v1';
const LS_DRAFTS_KEY = 'nirikshan_local_drafts_v1';

function openDb(): Promise<IDBDatabase | null> {
  if (typeof window === 'undefined' || !('indexedDB' in window)) {
    return Promise.resolve(null);
  }
  return new Promise((resolve) => {
    try {
      const req = window.indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_PENDING)) {
          db.createObjectStore(STORE_PENDING, { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains(STORE_DRAFTS)) {
          db.createObjectStore(STORE_DRAFTS, { keyPath: 'id' });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function readAllFromStore<T>(storeName: string, lsKey: string): Promise<T[]> {
  const db = await openDb();
  if (!db) {
    try {
      return JSON.parse(localStorage.getItem(lsKey) || '[]') as T[];
    } catch {
      return [];
    }
  }
  return new Promise((resolve) => {
    const tx = db.transaction(storeName, 'readonly');
    const req = tx.objectStore(storeName).getAll();
    req.onsuccess = () => resolve((req.result || []) as T[]);
    req.onerror = () => resolve([]);
  });
}

async function putInStore<T extends { id: string }>(storeName: string, lsKey: string, item: T): Promise<void> {
  const db = await openDb();
  if (!db) {
    const items = await readAllFromStore<T>(storeName, lsKey);
    const idx = items.findIndex((i) => i.id === item.id);
    if (idx >= 0) items[idx] = item;
    else items.unshift(item);
    localStorage.setItem(lsKey, JSON.stringify(items));
    return;
  }
  return new Promise((resolve) => {
    const tx = db.transaction(storeName, 'readwrite');
    tx.objectStore(storeName).put(item);
    tx.oncomplete = () => resolve();
    tx.onerror = () => resolve();
  });
}

async function deleteFromStore<T extends { id: string }>(storeName: string, lsKey: string, id: string): Promise<void> {
  const db = await openDb();
  if (!db) {
    const items = (await readAllFromStore<T>(storeName, lsKey)).filter((i) => i.id !== id);
    localStorage.setItem(lsKey, JSON.stringify(items));
    return;
  }
  return new Promise((resolve) => {
    const tx = db.transaction(storeName, 'readwrite');
    tx.objectStore(storeName).delete(id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => resolve();
  });
}

export function generateClientSubmissionId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `sub-${crypto.randomUUID()}`;
  }
  return `sub-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

export async function listPendingSubmissions(): Promise<PendingSubmissionRecord[]> {
  const items = await readAllFromStore<PendingSubmissionRecord>(STORE_PENDING, LS_PENDING_KEY);
  return items.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

export async function savePendingSubmission(record: PendingSubmissionRecord): Promise<void> {
  await putInStore(STORE_PENDING, LS_PENDING_KEY, record);
}

export async function removePendingSubmission(id: string): Promise<void> {
  await deleteFromStore<PendingSubmissionRecord>(STORE_PENDING, LS_PENDING_KEY, id);
}

export async function listLocalDrafts(): Promise<LocalDraftRecord[]> {
  const items = await readAllFromStore<LocalDraftRecord>(STORE_DRAFTS, LS_DRAFTS_KEY);
  return items.sort((a, b) => b.lastSavedAt.localeCompare(a.lastSavedAt));
}

export async function saveLocalDraft(draft: LocalDraftRecord): Promise<void> {
  await putInStore(STORE_DRAFTS, LS_DRAFTS_KEY, draft);
}

export async function deleteLocalDraft(id: string): Promise<void> {
  await deleteFromStore<LocalDraftRecord>(STORE_DRAFTS, LS_DRAFTS_KEY, id);
}
