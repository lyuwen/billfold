import { DB_NAME, DB_STORE } from '../constants';
import type { ArchiveRecord } from '../types';

function requestToPromise<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('本机存储读取失败'));
  });
}

function transactionDone(transaction: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    transaction.oncomplete = () => resolve();
    transaction.onerror = () => reject(transaction.error ?? new Error('本机存储写入失败'));
    transaction.onabort = () => reject(transaction.error ?? new Error('本机存储写入被中止'));
  });
}

let databasePromise: Promise<IDBDatabase | null> | null = null;

function openDatabase(): Promise<IDBDatabase | null> {
  if (databasePromise) return databasePromise;
  if (typeof indexedDB === 'undefined') {
    databasePromise = Promise.resolve(null);
    return databasePromise;
  }
  databasePromise = new Promise<IDBDatabase | null>((resolve) => {
    let request: IDBOpenDBRequest;
    try {
      request = indexedDB.open(DB_NAME, 1);
    } catch {
      resolve(null);
      return;
    }
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(DB_STORE)) {
        const store = db.createObjectStore(DB_STORE, { keyPath: 'id' });
        store.createIndex('createdAt', 'createdAt');
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => resolve(null);
    request.onblocked = () => resolve(null);
  });
  return databasePromise;
}

function looksLikeRecord(value: unknown): value is ArchiveRecord {
  if (!value || typeof value !== 'object') return false;
  const candidate = value as Partial<ArchiveRecord>;
  return (
    typeof candidate.id === 'string' &&
    typeof candidate.campus === 'string' &&
    typeof candidate.company === 'string' &&
    typeof candidate.product === 'string' &&
    typeof candidate.createdAt === 'number' &&
    typeof candidate.updatedAt === 'number' &&
    (candidate.platform === 'provincial' ||
      candidate.platform === 'non-provincial' ||
      candidate.platform === '') &&
    Array.isArray(candidate.attachments)
  );
}

export interface LoadRecordsResult {
  records: ArchiveRecord[];
  available: boolean;
}

export async function loadRecords(): Promise<LoadRecordsResult> {
  const db = await openDatabase();
  if (!db) return { records: [], available: false };
  try {
    const transaction = db.transaction(DB_STORE, 'readonly');
    const request = transaction.objectStore(DB_STORE).getAll();
    const values = await requestToPromise(request);
    await transactionDone(transaction);
    const records = values.filter(looksLikeRecord);
    return { records, available: true };
  } catch {
    return { records: [], available: false };
  }
}

export async function putRecord(record: ArchiveRecord): Promise<void> {
  const db = await openDatabase();
  if (!db) throw new Error('当前浏览器不可用本机存储');
  const transaction = db.transaction(DB_STORE, 'readwrite');
  transaction.objectStore(DB_STORE).put(record);
  await transactionDone(transaction);
}

export async function deleteRecord(id: string): Promise<void> {
  const db = await openDatabase();
  if (!db) throw new Error('当前浏览器不可用本机存储');
  const transaction = db.transaction(DB_STORE, 'readwrite');
  transaction.objectStore(DB_STORE).delete(id);
  await transactionDone(transaction);
}
