import { createHash, randomUUID, timingSafeEqual } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import { Hono } from 'hono';
import { cors } from 'hono/cors';
import { z } from 'zod';
import {
  analyzeUrlHeuristics,
  isOfficialWhitelisted,
  normalizeHostname,
  normalizeUrl,
  sha256Hex,
  type RiskLevel,
  type ThreatVerdict,
} from '@shieldvn/shared';
import type { ThreatRow } from './db.js';
import { syncAllFeeds } from './services/feeds.js';
import { checkGoogleSafeBrowsing, checkVirusTotalDomain } from './services/thirdParty.js';

export interface AppConfig {
  adminApiKey: string;
  rateLimitPerMinute?: number;
  vtApiKey?: string;
  gsbApiKey?: string;
  consensusThreshold?: number;
  fetchFn?: typeof fetch;
}

const CheckBodySchema = z.object({
  domains: z.array(z.string().min(1).max(255)).max(100).default([]),
  hashPrefixes: z.array(z.string().regex(/^[0-9a-f]{6,64}$/i)).max(100).default([]),
  deep: z.boolean().optional(),
});

const ReportBodySchema = z.object({
  url: z.string().min(4).max(2048),
  platform: z.enum(['facebook', 'zalo', 'instagram', 'web']).default('web'),
  category: z.enum(['phishing', 'scam_vn', 'malware', 'fake_login', 'crypto_drainer', 'shortener', 'custom_block']).default('phishing'),
  note: z.string().max(500).default(''),
});

const AdminReportPatchSchema = z.object({
  action: z.enum(['approve', 'reject']),
});

const PlatformRulesSchema = z.object({
  version: z.string().min(1).max(40),
  updatedAt: z.string().min(1).max(40),
  facebook: z.object({
    seenPatterns: z.array(z.string().max(200)).max(50),
    typingPatterns: z.array(z.string().max(200)).max(50),
    storySeenPatterns: z.array(z.string().max(200)).max(50),
    wsReceiptMarkers: z.array(z.string().max(200)).max(50),
    graphqlDocIds: z.record(z.string().max(80), z.string().max(80)),
  }),
  zalo: z.object({
    seenPatterns: z.array(z.string().max(200)).max(50),
    typingPatterns: z.array(z.string().max(200)).max(50),
    wsSeenMarkers: z.array(z.string().max(200)).max(50),
    wsTypingMarkers: z.array(z.string().max(200)).max(50),
  }),
  instagram: z.object({
    seenPatterns: z.array(z.string().max(200)).max(50),
    typingPatterns: z.array(z.string().max(200)).max(50),
    storySeenPatterns: z.array(z.string().max(200)).max(50),
    wsReceiptMarkers: z.array(z.string().max(200)).max(50).optional(),
  }),
});

function timingSafeMatch(provided: string, expected: string): boolean {
  if (!provided || !expected) return false;
  const a = Buffer.from(provided);
  const b = Buffer.from(expected);
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

export function createApp(db: DatabaseSync, config: AppConfig) {
  const app = new Hono();
  const limitPerMin = config.rateLimitPerMinute ?? 120;
  const consensusThreshold = config.consensusThreshold ?? 3;
  const buckets = new Map<string, number[]>();

  app.use('*', cors({ origin: '*', allowMethods: ['GET', 'POST', 'PATCH', 'PUT', 'OPTIONS'], allowHeaders: ['Content-Type', 'X-Admin-Key'] }));
  app.use('*', async (c, next) => {
    await next();
    c.header('X-Content-Type-Options', 'nosniff');
    c.header('X-Frame-Options', 'DENY');
  });

  // shortcut: in-memory sliding window per IP, move to Redis if running multiple replicas
  app.use('/api/*', async (c, next) => {
    const ip = c.req.header('x-forwarded-for')?.split(',')[0]?.trim() ?? 'local';
    const now = Date.now();
    const hits = (buckets.get(ip) ?? []).filter((t) => now - t < 60_000);
    if (hits.length >= limitPerMin) {
      return c.json({ error: 'Rate limit exceeded' }, 429);
    }
    hits.push(now);
    buckets.set(ip, hits);
    if (buckets.size > 5000) buckets.clear();
    await next();
  });

  app.use('/api/v1/admin/*', async (c, next) => {
    const key = c.req.header('x-admin-key') ?? '';
    if (!timingSafeMatch(key, config.adminApiKey)) {
      return c.json({ error: 'Unauthorized' }, 401);
    }
    await next();
  });

  app.get('/health', (c) => {
    const row = db.prepare('SELECT COUNT(*) as count FROM threat_domains WHERE verified = 1').get() as { count: number };
    return c.json({ ok: true, service: 'shieldvn-backend', verifiedDomains: row.count, ts: Date.now() });
  });

  app.post('/api/v1/check', async (c) => {
    const parsed = CheckBodySchema.safeParse(await c.req.json().catch(() => null));
    if (!parsed.success) return c.json({ error: 'Invalid request body', details: parsed.error.flatten() }, 400);

    const { domains, hashPrefixes, deep } = parsed.data;
    const now = Date.now();
    const results: Record<string, ThreatVerdict> = {};

    const findDomain = db.prepare('SELECT * FROM threat_domains WHERE domain = ? AND verified = 1');
    const countReports = db.prepare("SELECT COUNT(DISTINCT reporter_fingerprint) as cnt FROM community_reports WHERE domain = ? AND status != 'rejected'");

    for (const raw of domains) {
      const host = normalizeHostname(raw);
      if (!host) continue;
      if (isOfficialWhitelisted(host)) {
        results[host] = { url: `https://${host}`, hostname: host, score: 0, level: 'safe', layer: 'whitelist', reasons: ['Tên miền chính chủ'], checkedAt: now };
        continue;
      }

      const row = findDomain.get(host) as ThreatRow | undefined;
      const reportRow = countReports.get(host) as { cnt: number };
      if (row) {
        results[host] = {
          url: `https://${host}`,
          hostname: host,
          score: row.severity,
          level: 'malicious',
          layer: 'backend',
          category: row.category as ThreatVerdict['category'],
          reasons: [`Có trong cơ sở dữ liệu mối đe dọa ShieldVN (${row.source})`],
          checkedAt: now,
          reportCount: reportRow.cnt,
        };
        continue;
      }

      const h = analyzeUrlHeuristics(`https://${host}`);
      let score = h.score;
      const reasons = [...h.reasons];
      let layer: ThreatVerdict['layer'] = h.score >= 30 ? 'heuristic' : 'clean';

      if (reportRow.cnt >= consensusThreshold) {
        score = Math.max(score, 55);
        reasons.push(`${reportRow.cnt} người dùng cộng đồng đã báo cáo nghi vấn lừa đảo`);
        layer = 'backend';
      }

      if (deep && score >= 25) {
        const vt = config.vtApiKey ? await checkVirusTotalDomain(db, host, config.vtApiKey) : null;
        if (vt && vt.malicious > 0) {
          score = Math.max(score, 90);
          reasons.push(`VirusTotal: ${vt.malicious} engine đánh dấu độc hại`);
          layer = 'virustotal';
        }
        const gsb = config.gsbApiKey ? await checkGoogleSafeBrowsing(db, `https://${host}`, config.gsbApiKey) : null;
        if (gsb?.flagged) {
          score = Math.max(score, 95);
          reasons.push(`Google Safe Browsing: ${gsb.threatType ?? 'MALICIOUS'}`);
          layer = 'safebrowsing';
        }
      }

      const level: RiskLevel = score >= 65 ? 'malicious' : score >= 30 ? 'suspicious' : 'safe';
      results[host] = {
        url: `https://${host}`,
        hostname: host,
        score: Math.min(100, score),
        level,
        layer,
        category: h.category,
        impersonatedBrand: h.impersonatedBrand,
        isShortener: h.isShortener,
        reasons,
        checkedAt: now,
        reportCount: reportRow.cnt,
      };
    }

    const prefixMatches: Record<string, Array<{ domain_hash: string; category: string; severity: number }>> = {};
    if (hashPrefixes.length > 0) {
      const findPrefix = db.prepare('SELECT domain_hash, category, severity FROM threat_domains WHERE verified = 1 AND domain_hash LIKE ? LIMIT 50');
      for (const prefix of hashPrefixes) {
        const clean = prefix.toLowerCase();
        const rows = findPrefix.all(`${clean}%`) as Array<{ domain_hash: string; category: string; severity: number }>;
        if (rows.length > 0) prefixMatches[clean] = rows;
      }
    }

    return c.json({ results, prefixMatches, checkedAt: now });
  });

  app.get('/api/v1/feeds/delta', (c) => {
    const since = Number(c.req.query('since') ?? '0');
    const limit = Math.min(5000, Math.max(1, Number(c.req.query('limit') ?? '1000')));
    if (!Number.isFinite(since) || since < 0) return c.json({ error: 'Invalid since parameter' }, 400);

    const rows = db.prepare(`
      SELECT domain, category, severity, source, updated_at
      FROM threat_domains
      WHERE verified = 1 AND updated_at > ?
      ORDER BY updated_at ASC
      LIMIT ?
    `).all(since, limit) as Array<{ domain: string; category: string; severity: number; source: string; updated_at: number }>;

    const nextSince = rows.length > 0 ? rows[rows.length - 1]!.updated_at : since;
    return c.json({ items: rows, nextSince, hasMore: rows.length === limit });
  });

  app.get('/api/v1/rules/platforms', (c) => {
    const row = db.prepare('SELECT json, updated_at FROM platform_rules WHERE id = 1').get() as { json: string; updated_at: number } | undefined;
    if (!row) return c.json({ error: 'Rules not found' }, 404);
    return c.json(JSON.parse(row.json));
  });

  app.post('/api/v1/reports', async (c) => {
    const parsed = ReportBodySchema.safeParse(await c.req.json().catch(() => null));
    if (!parsed.success) return c.json({ error: 'Invalid report payload', details: parsed.error.flatten() }, 400);

    const normalized = normalizeUrl(parsed.data.url);
    const domain = normalizeHostname(normalized);
    if (!domain || !domain.includes('.')) return c.json({ error: 'Invalid URL domain' }, 400);
    if (isOfficialWhitelisted(domain)) {
      return c.json({ error: 'Tên miền chính chủ được bảo vệ, không thể báo cáo tự động' }, 400);
    }

    const ip = c.req.header('x-forwarded-for')?.split(',')[0]?.trim() ?? 'local';
    const reporterKey = c.req.header('x-reporter-id')?.trim() || ip;
    const fp = createHash('sha256').update(reporterKey).digest('hex').slice(0, 24);
    const id = randomUUID();
    const now = Date.now();

    try {
      db.prepare(`
        INSERT INTO community_reports (id, url_normalized, domain, platform, category, note, reporter_fingerprint, status, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, 'pending', ?)
      `).run(id, normalized, domain, parsed.data.platform, parsed.data.category, parsed.data.note, fp, now);
    } catch {
      return c.json({ ok: true, duplicate: true, domain, message: 'Bạn đã báo cáo tên miền này trước đó' });
    }

    const cnt = (db.prepare("SELECT COUNT(DISTINCT reporter_fingerprint) as cnt FROM community_reports WHERE domain = ? AND status != 'rejected'").get(domain) as { cnt: number }).cnt;
    return c.json({ ok: true, id, domain, reportCount: cnt, promotedToSuspicious: cnt >= consensusThreshold }, 201);
  });

  app.get('/api/v1/reports/stats', (c) => {
    const total = (db.prepare('SELECT COUNT(*) as c FROM community_reports').get() as { c: number }).c;
    const pending = (db.prepare("SELECT COUNT(*) as c FROM community_reports WHERE status = 'pending'").get() as { c: number }).c;
    const approved = (db.prepare("SELECT COUNT(*) as c FROM community_reports WHERE status = 'approved'").get() as { c: number }).c;
    const domains = (db.prepare('SELECT COUNT(*) as c FROM threat_domains WHERE verified = 1').get() as { c: number }).c;
    return c.json({ total, pending, approved, verifiedDomains: domains });
  });

  app.get('/api/v1/admin/reports', (c) => {
    const rawStatus = c.req.query('status') ?? 'pending';
    const status = ['pending', 'approved', 'rejected'].includes(rawStatus) ? rawStatus : 'pending';
    const rows = db.prepare(`
      SELECT id, url_normalized, domain, platform, category, note, status, created_at
      FROM community_reports
      WHERE status = ?
      ORDER BY created_at DESC
      LIMIT 200
    `).all(status);
    return c.json({ items: rows });
  });

  app.patch('/api/v1/admin/reports/:id', async (c) => {
    const parsed = AdminReportPatchSchema.safeParse(await c.req.json().catch(() => null));
    if (!parsed.success) return c.json({ error: 'Invalid action' }, 400);

    const id = c.req.param('id');
    const report = db.prepare('SELECT * FROM community_reports WHERE id = ?').get(id) as
      | { id: string; domain: string; category: string }
      | undefined;
    if (!report) return c.json({ error: 'Report not found' }, 404);

    if (parsed.data.action === 'reject') {
      db.prepare("UPDATE community_reports SET status = 'rejected' WHERE id = ?").run(id);
      return c.json({ ok: true, id, status: 'rejected' });
    }

    if (isOfficialWhitelisted(report.domain)) {
      return c.json({ error: 'Cannot approve official whitelisted domain' }, 400);
    }

    const now = Date.now();
    const hash = await sha256Hex(report.domain);
    db.exec('BEGIN');
    try {
      db.prepare("UPDATE community_reports SET status = 'approved' WHERE domain = ? AND status = 'pending'").run(report.domain);
      db.prepare(`
        INSERT INTO threat_domains (domain, domain_hash, category, severity, source, verified, first_seen, updated_at)
        VALUES (?, ?, ?, 90, 'community_verified', 1, ?, ?)
        ON CONFLICT(domain) DO UPDATE SET verified = 1, severity = MAX(severity, 90), updated_at = excluded.updated_at
      `).run(report.domain, hash, report.category, now, now);
      db.exec('COMMIT');
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }

    return c.json({ ok: true, id, domain: report.domain, status: 'approved' });
  });

  app.post('/api/v1/admin/feeds/sync', async (c) => {
    const results = await syncAllFeeds(db, config.fetchFn ?? fetch);
    return c.json({ ok: true, results });
  });

  app.put('/api/v1/admin/rules/platforms', async (c) => {
    const parsed = PlatformRulesSchema.safeParse(await c.req.json().catch(() => null));
    if (!parsed.success) return c.json({ error: 'Invalid rules JSON', details: parsed.error.flatten() }, 400);
    db.prepare('UPDATE platform_rules SET json = ?, updated_at = ? WHERE id = 1')
      .run(JSON.stringify(parsed.data), Date.now());
    return c.json({ ok: true, version: parsed.data.version });
  });

  return app;
}
