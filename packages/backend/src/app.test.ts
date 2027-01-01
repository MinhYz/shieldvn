import { describe, expect, it } from 'vitest';
import { createApp } from './app.js';
import { createDatabase } from './db.js';
import { parseFeedText } from './services/feeds.js';

const ADMIN_KEY = 'test-admin-secret-key';

describe('@shieldvn/backend API', () => {
  it('handles health, check, delta feed, and rules endpoints', async () => {
    const db = await createDatabase(':memory:');
    const app = createApp(db, { adminApiKey: ADMIN_KEY });

    const health = await app.request('/health');
    expect(health.status).toBe(200);
    const hJson = (await health.json()) as { ok: boolean; verifiedDomains: number };
    expect(hJson.ok).toBe(true);
    expect(hJson.verifiedDomains).toBeGreaterThanOrEqual(5);

    const check = await app.request('/api/v1/check', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        domains: ['facebook.com', 'vneid-dinhdanh-muc2.example', 'vletcombank-login.xyz'],
      }),
    });
    expect(check.status).toBe(200);
    const cJson = (await check.json()) as { results: Record<string, { level: string; layer: string }> };
    expect(cJson.results['facebook.com']?.level).toBe('safe');
    expect(cJson.results['vneid-dinhdanh-muc2.example']?.level).toBe('malicious');
    expect(cJson.results['vletcombank-login.xyz']?.level).toBe('malicious');

    const delta = await app.request('/api/v1/feeds/delta?since=0&limit=2');
    const dJson = (await delta.json()) as { items: unknown[]; hasMore: boolean; nextSince: number };
    expect(dJson.items.length).toBe(2);
    expect(dJson.hasMore).toBe(true);

    const rules = await app.request('/api/v1/rules/platforms');
    expect(rules.status).toBe(200);
    const rJson = (await rules.json()) as { version: string };
    expect(rJson.version).toBeTruthy();
  });

  it('enforces consensus, protects whitelist, requires admin auth, and promotes approved reports', async () => {
    const db = await createDatabase(':memory:');
    const app = createApp(db, { adminApiKey: ADMIN_KEY, consensusThreshold: 2 });

    // Whitelist cannot be reported
    const blocked = await app.request('/api/v1/reports', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ url: 'https://vietcombank.com.vn', platform: 'zalo', category: 'scam_vn' }),
    });
    expect(blocked.status).toBe(400);

    // Two distinct reporters reach consensus
    const r1 = await app.request('/api/v1/reports', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-reporter-id': 'u1' },
      body: JSON.stringify({ url: 'https://lua-dao-moi.net/qua', platform: 'zalo', category: 'scam_vn', note: 'Scam' }),
    });
    expect(r1.status).toBe(201);
    const r1j = (await r1.json()) as { id: string; promotedToSuspicious: boolean };
    expect(r1j.promotedToSuspicious).toBe(false);

    const r2 = await app.request('/api/v1/reports', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-reporter-id': 'u2' },
      body: JSON.stringify({ url: 'https://lua-dao-moi.net/qua', platform: 'facebook', category: 'scam_vn' }),
    });
    expect(((await r2.json()) as { promotedToSuspicious: boolean }).promotedToSuspicious).toBe(true);

    // Admin auth enforced
    const unauth = await app.request('/api/v1/admin/reports');
    expect(unauth.status).toBe(401);

    // Approve report -> check returns malicious
    const patch = await app.request(`/api/v1/admin/reports/${r1j.id}`, {
      method: 'PATCH',
      headers: { 'content-type': 'application/json', 'x-admin-key': ADMIN_KEY },
      body: JSON.stringify({ action: 'approve' }),
    });
    expect(patch.status).toBe(200);

    const verify = await app.request('/api/v1/check', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ domains: ['lua-dao-moi.net'] }),
    });
    const vj = (await verify.json()) as { results: Record<string, { level: string; layer: string }> };
    expect(vj.results['lua-dao-moi.net']?.level).toBe('malicious');
    expect(vj.results['lua-dao-moi.net']?.layer).toBe('backend');
  });

  it('enforces sliding window rate limit and filters whitelisted domains in feed parser', async () => {
    const db = await createDatabase(':memory:');
    const app = createApp(db, { adminApiKey: ADMIN_KEY, rateLimitPerMinute: 2 });

    expect((await app.request('/api/v1/reports/stats')).status).toBe(200);
    expect((await app.request('/api/v1/reports/stats')).status).toBe(200);
    expect((await app.request('/api/v1/reports/stats')).status).toBe(429);

    const parsed = parseFeedText('# comment\n127.0.0.1 facebook.com\n127.0.0.1 bad-phish.xyz\n', 'hosts');
    expect(parsed).toEqual(['bad-phish.xyz']);
  });
});
