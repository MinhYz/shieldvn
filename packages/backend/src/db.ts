import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { DEFAULT_PLATFORM_RULES, normalizeHostname, sha256Hex } from '@shieldvn/shared';

export interface ThreatRow {
  domain: string;
  domain_hash: string;
  category: string;
  severity: number;
  source: string;
  verified: number;
  first_seen: number;
  updated_at: number;
}

export async function createDatabase(dbPath = './data/shieldvn.sqlite'): Promise<DatabaseSync> {
  if (dbPath !== ':memory:') {
    mkdirSync(dirname(dbPath), { recursive: true });
  }
  const db = new DatabaseSync(dbPath);
  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA foreign_keys = ON;

    CREATE TABLE IF NOT EXISTS threat_domains (
      domain TEXT PRIMARY KEY,
      domain_hash TEXT NOT NULL,
      category TEXT NOT NULL,
      severity INTEGER NOT NULL DEFAULT 80,
      source TEXT NOT NULL,
      verified INTEGER NOT NULL DEFAULT 1,
      first_seen INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_threat_updated ON threat_domains(updated_at);
    CREATE INDEX IF NOT EXISTS idx_threat_hash ON threat_domains(domain_hash);

    CREATE TABLE IF NOT EXISTS community_reports (
      id TEXT PRIMARY KEY,
      url_normalized TEXT NOT NULL,
      domain TEXT NOT NULL,
      platform TEXT NOT NULL,
      category TEXT NOT NULL,
      note TEXT NOT NULL DEFAULT '',
      reporter_fingerprint TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending',
      created_at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_reports_domain ON community_reports(domain);
    CREATE UNIQUE INDEX IF NOT EXISTS idx_reports_dedup ON community_reports(domain, reporter_fingerprint);

    CREATE TABLE IF NOT EXISTS feed_sources (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      url TEXT NOT NULL,
      format TEXT NOT NULL,
      enabled INTEGER NOT NULL DEFAULT 1,
      last_sync_at INTEGER NOT NULL DEFAULT 0,
      last_count INTEGER NOT NULL DEFAULT 0,
      last_error TEXT
    );

    CREATE TABLE IF NOT EXISTS api_cache (
      cache_key TEXT PRIMARY KEY,
      payload TEXT NOT NULL,
      expires_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS platform_rules (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      json TEXT NOT NULL,
      updated_at INTEGER NOT NULL
    );
  `);

  const now = Date.now();
  const seedFeed = db.prepare(`
    INSERT OR IGNORE INTO feed_sources (id, name, url, format, enabled)
    VALUES (?, ?, ?, ?, ?)
  `);
  seedFeed.run('urlhaus', 'URLHaus Hostfile', 'https://urlhaus.abuse.ch/downloads/hostfile/', 'hosts', 1);
  seedFeed.run('openphish', 'OpenPhish Community', 'https://openphish.com/feed.txt', 'urls', 1);
  seedFeed.run('phishing_db', 'Phishing.Database Active Domains', 'https://raw.githubusercontent.com/Phishing-Database/Phishing.Database/master/phishing-domains-ACTIVE.txt', 'domains', 1);

  const seedDomain = db.prepare(`
    INSERT OR IGNORE INTO threat_domains (domain, domain_hash, category, severity, source, verified, first_seen, updated_at)
    VALUES (?, ?, ?, ?, 'builtin_seed', 1, ?, ?)
  `);
  const starterThreats: Array<[string, string, number]> = [
    ['facebook-checkpoint-verify.example', 'phishing', 95],
    ['vneid-dinhdanh-muc2.example', 'scam_vn', 95],
    ['zalo-xacminh-baomat.example', 'phishing', 95],
    ['vietcombank-digibank-login.example', 'scam_vn', 95],
    ['shopee-ctv-nhiemvu.example', 'scam_vn', 90],
  ];
  for (const [d, cat, sev] of starterThreats) {
    const clean = normalizeHostname(d);
    seedDomain.run(clean, await sha256Hex(clean), cat, sev, now, now);
  }

  db.prepare(`
    INSERT OR IGNORE INTO platform_rules (id, json, updated_at)
    VALUES (1, ?, ?)
  `).run(JSON.stringify(DEFAULT_PLATFORM_RULES), now);

  return db;
}
