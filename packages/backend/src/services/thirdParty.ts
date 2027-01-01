import type { DatabaseSync } from 'node:sqlite';

interface CacheRow {
  payload: string;
  expires_at: number;
}

export function getCache<T>(db: DatabaseSync, key: string): T | null {
  const row = db.prepare('SELECT payload, expires_at FROM api_cache WHERE cache_key = ?').get(key) as CacheRow | undefined;
  if (!row || row.expires_at < Date.now()) {
    if (row) db.prepare('DELETE FROM api_cache WHERE cache_key = ?').run(key);
    return null;
  }
  try {
    return JSON.parse(row.payload) as T;
  } catch {
    return null;
  }
}

export function setCache(db: DatabaseSync, key: string, payload: unknown, ttlMs: number): void {
  db.prepare(`
    INSERT INTO api_cache (cache_key, payload, expires_at)
    VALUES (?, ?, ?)
    ON CONFLICT(cache_key) DO UPDATE SET payload = excluded.payload, expires_at = excluded.expires_at
  `).run(key, JSON.stringify(payload), Date.now() + ttlMs);
}

export async function checkVirusTotalDomain(
  db: DatabaseSync,
  domain: string,
  apiKey: string,
): Promise<{ malicious: number; suspicious: number } | null> {
  if (!apiKey) return null;
  const cacheKey = `vt:${domain}`;
  const cached = getCache<{ malicious: number; suspicious: number }>(db, cacheKey);
  if (cached) return cached;

  try {
    const res = await fetch(`https://www.virustotal.com/api/v3/domains/${encodeURIComponent(domain)}`, {
      headers: { 'x-apikey': apiKey },
      signal: AbortSignal.timeout(8_000),
    });
    if (!res.ok) return null;
    const data = (await res.json()) as { data?: { attributes?: { last_analysis_stats?: { malicious?: number; suspicious?: number } } } };
    const stats = data.data?.attributes?.last_analysis_stats;
    const result = { malicious: stats?.malicious ?? 0, suspicious: stats?.suspicious ?? 0 };
    setCache(db, cacheKey, result, 6 * 3600_000);
    return result;
  } catch {
    return null;
  }
}

export async function checkGoogleSafeBrowsing(
  db: DatabaseSync,
  url: string,
  apiKey: string,
): Promise<{ flagged: boolean; threatType?: string } | null> {
  if (!apiKey) return null;
  const cacheKey = `gsb:${url}`;
  const cached = getCache<{ flagged: boolean; threatType?: string }>(db, cacheKey);
  if (cached) return cached;

  try {
    const res = await fetch(`https://safebrowsing.googleapis.com/v4/threatMatches:find?key=${encodeURIComponent(apiKey)}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        client: { clientId: 'shieldvn', clientVersion: '1.0.0' },
        threatInfo: {
          threatTypes: ['MALWARE', 'SOCIAL_ENGINEERING', 'UNWANTED_SOFTWARE'],
          platformTypes: ['ANY_PLATFORM'],
          threatEntryTypes: ['URL'],
          threatEntries: [{ url }],
        },
      }),
      signal: AbortSignal.timeout(8_000),
    });
    if (!res.ok) return null;
    const data = (await res.json()) as { matches?: Array<{ threatType?: string }> };
    const first = data.matches?.[0];
    const result = first ? { flagged: true, threatType: first.threatType } : { flagged: false };
    setCache(db, cacheKey, result, 6 * 3600_000);
    return result;
  } catch {
    return null;
  }
}
