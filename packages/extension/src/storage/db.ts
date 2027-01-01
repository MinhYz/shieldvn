import type { ActivityLogEntry, ThreatVerdict } from '@shieldvn/shared';

const DB_NAME = 'shieldvn_db';
const DB_VERSION = 1;
const STORE_THREATS = 'threatDomains';
const STORE_LOGS = 'activityLogs';
const STORE_CACHE = 'verdictCache';
const MAX_LOGS = 2000;

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_THREATS)) {
        db.createObjectStore(STORE_THREATS, { keyPath: 'domain' });
      }
      if (!db.objectStoreNames.contains(STORE_LOGS)) {
        const logs = db.createObjectStore(STORE_LOGS, { keyPath: 'id' });
        logs.createIndex('ts', 'ts', { unique: false });
      }
      if (!db.objectStoreNames.contains(STORE_CACHE)) {
        db.createObjectStore(STORE_CACHE, { keyPath: 'key' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export interface LocalThreatRecord {
  domain: string;
  category: string;
  severity: number;
  source: string;
  updatedAt: number;
}

export async function putThreatDomains(items: LocalThreatRecord[]): Promise<void> {
  if (items.length === 0) return;
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_THREATS, 'readwrite');
    const store = tx.objectStore(STORE_THREATS);
    for (const item of items) store.put(item);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  db.close();
}

export async function getThreatDomain(domain: string): Promise<LocalThreatRecord | null> {
  const db = await openDb();
  const result = await new Promise<LocalThreatRecord | null>((resolve, reject) => {
    const tx = db.transaction(STORE_THREATS, 'readonly');
    const req = tx.objectStore(STORE_THREATS).get(domain);
    req.onsuccess = () => resolve((req.result as LocalThreatRecord | undefined) ?? null);
    req.onerror = () => reject(req.error);
  });
  db.close();
  return result;
}

export async function countThreatDomains(): Promise<number> {
  const db = await openDb();
  const count = await new Promise<number>((resolve, reject) => {
    const tx = db.transaction(STORE_THREATS, 'readonly');
    const req = tx.objectStore(STORE_THREATS).count();
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  db.close();
  return count;
}

export async function addActivityLog(entry: Omit<ActivityLogEntry, 'id' | 'ts'>): Promise<ActivityLogEntry> {
  const full: ActivityLogEntry = {
    ...entry,
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    ts: Date.now(),
  };
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_LOGS, 'readwrite');
    const store = tx.objectStore(STORE_LOGS);
    store.put(full);
    const countReq = store.count();
    countReq.onsuccess = () => {
      const excess = countReq.result - MAX_LOGS;
      if (excess > 0) {
        let deleted = 0;
        const idx = store.index('ts');
        const cur = idx.openCursor();
        cur.onsuccess = () => {
          const c = cur.result;
          if (c && deleted < excess) {
            c.delete();
            deleted++;
            c.continue();
          }
        };
      }
    };
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  db.close();
  return full;
}

export async function getActivityLogs(limit = 200): Promise<ActivityLogEntry[]> {
  const db = await openDb();
  const rows = await new Promise<ActivityLogEntry[]>((resolve, reject) => {
    const tx = db.transaction(STORE_LOGS, 'readonly');
    const idx = tx.objectStore(STORE_LOGS).index('ts');
    const req = idx.openCursor(null, 'prev');
    const out: ActivityLogEntry[] = [];
    req.onsuccess = () => {
      const cur = req.result;
      if (cur && out.length < limit) {
        out.push(cur.value as ActivityLogEntry);
        cur.continue();
      } else {
        resolve(out);
      }
    };
    req.onerror = () => reject(req.error);
  });
  db.close();
  return rows;
}

export async function clearActivityLogs(): Promise<void> {
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_LOGS, 'readwrite');
    tx.objectStore(STORE_LOGS).clear();
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  db.close();
}

interface CacheRecord {
  key: string;
  verdict: ThreatVerdict;
  expiresAt: number;
}

export async function getCachedVerdict(key: string): Promise<ThreatVerdict | null> {
  const db = await openDb();
  const row = await new Promise<CacheRecord | null>((resolve, reject) => {
    const tx = db.transaction(STORE_CACHE, 'readonly');
    const req = tx.objectStore(STORE_CACHE).get(key);
    req.onsuccess = () => resolve((req.result as CacheRecord | undefined) ?? null);
    req.onerror = () => reject(req.error);
  });
  db.close();
  if (!row || row.expiresAt < Date.now()) return null;
  return row.verdict;
}

export async function setCachedVerdict(key: string, verdict: ThreatVerdict, ttlMs = 6 * 3600_000): Promise<void> {
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_CACHE, 'readwrite');
    tx.objectStore(STORE_CACHE).put({ key, verdict, expiresAt: Date.now() + ttlMs });
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  db.close();
}
