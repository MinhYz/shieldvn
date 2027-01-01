import { describe, expect, it } from 'vitest';
import {
  analyzeDownloadRisk,
  analyzeMessageScamText,
  analyzeUrlHeuristics,
  detectPlatform,
  diffSnapshots,
  hashPin,
  isOfficialWhitelisted,
  matchesDomainPattern,
  normalizeHostname,
  SafetyRateLimiter,
  sha1HexUpper,
  stripTrackingParams,
  unwrapRedirectUrl,
  verifyPin,
} from './index.js';

describe('@shieldvn/shared url utilities', () => {
  it('normalizes hostnames and detects platforms', () => {
    expect(normalizeHostname('https://WWW.Facebook.COM:443/abc?x=1')).toBe('facebook.com');
    expect(detectPlatform('https://www.messenger.com/t/123')).toBe('facebook');
    expect(detectPlatform('https://chat.zalo.me')).toBe('zalo');
    expect(detectPlatform('https://www.instagram.com/direct/inbox/')).toBe('instagram');
    expect(detectPlatform('https://example.com')).toBe('web');
  });

  it('unwraps nested Facebook/Instagram/Google redirects', () => {
    const inner = encodeURIComponent('https://scam.xyz/login?fbclid=abc123&utm_source=fb');
    const wrapped = `https://l.facebook.com/l.php?u=${inner}`;
    expect(unwrapRedirectUrl(wrapped)).toBe('https://scam.xyz/login?fbclid=abc123&utm_source=fb');
    expect(stripTrackingParams(unwrapRedirectUrl(wrapped))).toBe('https://scam.xyz/login');
  });

  it('matches wildcard and exact domain patterns', () => {
    expect(matchesDomainPattern('a.b.scam.xyz', '*.scam.xyz')).toBe(true);
    expect(matchesDomainPattern('scam.xyz', '*.scam.xyz')).toBe(true);
    expect(matchesDomainPattern('notscam.xyz', '*.scam.xyz')).toBe(false);
  });
});

describe('@shieldvn/shared heuristics', () => {
  it('keeps official domains completely safe', () => {
    expect(isOfficialWhitelisted('https://www.facebook.com/login')).toBe(true);
    expect(isOfficialWhitelisted('https://vcbdigibank.vietcombank.com.vn')).toBe(true);
    expect(analyzeUrlHeuristics('https://chat.zalo.me').level).toBe('safe');
    expect(analyzeUrlHeuristics('https://vneid.gov.vn').score).toBe(0);
  });

  it('catches typosquatting, punycode, IP literal, and @ trick', () => {
    const vcb = analyzeUrlHeuristics('https://vletcombank-verify.xyz/dang-nhap');
    expect(vcb.level).toBe('malicious');
    expect(vcb.score).toBeGreaterThanOrEqual(65);

    const typo = analyzeUrlHeuristics('https://faceb00k.com/checkpoint');
    expect(typo.level).not.toBe('safe');
    expect(typo.impersonatedBrand).toBe('Facebook');

    const puny = analyzeUrlHeuristics('https://xn--80ak6aa92e.com/login');
    expect(puny.score).toBeGreaterThanOrEqual(45);

    const ip = analyzeUrlHeuristics('http://185.10.20.30/verify-account');
    expect(ip.score).toBeGreaterThanOrEqual(45);

    const at = analyzeUrlHeuristics('https://facebook.com@evil.xyz/login');
    expect(at.level).toBe('malicious');
  });

  it('flags URL shorteners as suspicious', () => {
    const short = analyzeUrlHeuristics('https://bit.ly/3abcDEF');
    expect(short.isShortener).toBe(true);
    expect(short.level).toBe('suspicious');
  });
});

describe('@shieldvn/shared download, scamText, snapshot, crypto, rateLimit', () => {
  it('detects double extension and APK downloads', () => {
    expect(analyzeDownloadRisk('BaoGia.pdf.exe', 'https://example.xyz/f').shouldPause).toBe(true);
    expect(analyzeDownloadRisk('VNeID_update.apk', 'https://chat.zalo.me/file').shouldPause).toBe(true);
    expect(analyzeDownloadRisk('report.pdf', 'https://github.com/org/repo/report.pdf').level).toBe('safe');
  });

  it('scores Vietnamese scam messages accurately', () => {
    const scam = analyzeMessageScamText('Cơ quan công an yêu cầu bạn định danh VNeID mức 2 và cài file .apk để xác minh');
    expect(scam.level).toBe('malicious');
    expect(scam.matches.length).toBeGreaterThanOrEqual(2);
    expect(analyzeMessageScamText('Chiều nay đi cafe nhé bạn').level).toBe('safe');
  });

  it('diffs snapshots for unfriend/unfollower tracking', () => {
    const diff = diffSnapshots(
      { id: '1', platform: 'facebook', kind: 'friends', takenAt: 1, items: [{ id: 'a', name: 'An' }, { id: 'b', name: 'Binh' }] },
      { id: '2', platform: 'facebook', kind: 'friends', takenAt: 2, items: [{ id: 'b', name: 'Binh' }, { id: 'c', name: 'Chi' }] },
    );
    expect(diff.added.map((x) => x.id)).toEqual(['c']);
    expect(diff.removed.map((x) => x.id)).toEqual(['a']);
    expect(diff.unchangedCount).toBe(1);
  });

  it('hashes and verifies PIN with PBKDF2 and computes SHA-1 upper hex', async () => {
    const { hash, salt } = await hashPin('123456');
    expect(await verifyPin('123456', salt, hash)).toBe(true);
    expect(await verifyPin('654321', salt, hash)).toBe(false);
    expect(await sha1HexUpper('password')).toBe('5BAA61E4C9B93F3F0682250B6CF8331B7EE68FD8');
  });

  it('aborts SafetyRateLimiter on daily limit or HTTP 429', async () => {
    const rl = new SafetyRateLimiter({ minDelayMs: 0, maxDelayMs: 0, dailyLimit: 2, sleep: async () => {} });
    expect(await rl.waitNext()).toBe(true);
    expect(await rl.waitNext()).toBe(true);
    expect(await rl.waitNext()).toBe(false);
    expect(rl.isAborted).toBe(true);

    const rl2 = new SafetyRateLimiter({ minDelayMs: 0, maxDelayMs: 0, dailyLimit: 10, sleep: async () => {} });
    rl2.reportHttpStatus(429);
    expect(await rl2.waitNext()).toBe(false);
  });
});
