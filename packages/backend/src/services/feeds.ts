import type { DatabaseSync } from 'node:sqlite';
import { isOfficialWhitelisted, normalizeHostname, sha256Hex } from '@shieldvn/shared';

export interface FeedSourceRow {
  id: string;
  name: string;
  url: string;
  format: string;
  enabled: number;
}

export function parseFeedText(text: string, format: string): string[] {
  const out = new Set<string>();
  const lines = text.split(/\r?\n/);
  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#') || line.startsWith('!')) continue;
    let candidate = line;
    if (format === 'hosts') {
      const parts = line.split(/\s+/);
      if (parts.length < 2) continue;
      candidate = parts[1] ?? '';
    }
    const host = normalizeHostname(candidate);
    if (!host || !host.includes('.') || host === 'localhost') continue;
    if (isOfficialWhitelisted(host)) continue;
    out.add(host);
  }
  return Array.from(out);
}

export async function syncFeedSource(
  db: DatabaseSync,
  source: FeedSourceRow,
  fetchFn: typeof fetch = fetch,
): Promise<{ id: string; count: number; error?: string }> {
  const now = Date.now();
  try {
    const res = await fetchFn(source.url, { signal: AbortSignal.timeout(15_000) });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const body = await res.text();
    const domains = parseFeedText(body, source.format).slice(0, 50_000);
    const hashes = await Promise.all(domains.map((d) => sha256Hex(d)));

    const upsert = db.prepare(`
      INSERT INTO threat_domains (domain, domain_hash, category, severity, source, verified, first_seen, updated_at)
      VALUES (?, ?, 'phishing', 85, ?, 1, ?, ?)
      ON CONFLICT(domain) DO UPDATE SET updated_at = excluded.updated_at, verified = 1
    `);

    db.exec('BEGIN');
    try {
      for (let i = 0; i < domains.length; i++) {
        upsert.run(domains[i]!, hashes[i]!, source.id, now, now);
      }
      db.exec('COMMIT');
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }

    db.prepare('UPDATE feed_sources SET last_sync_at = ?, last_count = ?, last_error = NULL WHERE id = ?')
      .run(now, domains.length, source.id);
    return { id: source.id, count: domains.length };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    db.prepare('UPDATE feed_sources SET last_sync_at = ?, last_error = ? WHERE id = ?')
      .run(now, msg, source.id);
    return { id: source.id, count: 0, error: msg };
  }
}

export async function syncAllFeeds(db: DatabaseSync, fetchFn: typeof fetch = fetch) {
  const sources = db.prepare('SELECT id, name, url, format, enabled FROM feed_sources WHERE enabled = 1').all() as unknown as FeedSourceRow[];
  const results = [];
  for (const s of sources) {
    results.push(await syncFeedSource(db, s, fetchFn));
  }
  return results;
}
