import {
  analyzeUrlHeuristics,
  isOfficialWhitelisted,
  isUrlShortener,
  isValidHttpUrl,
  matchesDomainPattern,
  normalizeHostname,
  unwrapRedirectUrl,
  type ThreatVerdict,
} from '@shieldvn/shared';
import { getCachedVerdict, getThreatDomain, setCachedVerdict } from '../storage/db.js';
import { getSettings } from '../storage/settings.js';

export async function unshortenUrl(rawUrl: string): Promise<string> {
  const unwrapped = unwrapRedirectUrl(rawUrl);
  if (!isValidHttpUrl(unwrapped)) return unwrapped;
  if (!isUrlShortener(unwrapped)) return unwrapped;
  try {
    const res = await fetch(unwrapped, {
      method: 'HEAD',
      redirect: 'follow',
      signal: AbortSignal.timeout(6_000),
    });
    if (res.url && isValidHttpUrl(res.url)) return unwrapRedirectUrl(res.url);
  } catch {
    try {
      const res = await fetch(unwrapped, {
        method: 'GET',
        redirect: 'manual',
        signal: AbortSignal.timeout(5_000),
      });
      const loc = res.headers.get('location');
      if (loc && isValidHttpUrl(loc)) return unwrapRedirectUrl(loc);
    } catch {
      // ignore network errors
    }
  }
  return unwrapped;
}

async function checkVirusTotal(domain: string, apiKey: string): Promise<{ malicious: number; suspicious: number } | null> {
  if (!apiKey) return null;
  try {
    const res = await fetch(`https://www.virustotal.com/api/v3/domains/${encodeURIComponent(domain)}`, {
      headers: { 'x-apikey': apiKey },
      signal: AbortSignal.timeout(8_000),
    });
    if (!res.ok) return null;
    const json = (await res.json()) as {
      data?: { attributes?: { last_analysis_stats?: { malicious?: number; suspicious?: number } } };
    };
    const stats = json.data?.attributes?.last_analysis_stats;
    return { malicious: stats?.malicious ?? 0, suspicious: stats?.suspicious ?? 0 };
  } catch {
    return null;
  }
}

async function checkSafeBrowsing(url: string, apiKey: string): Promise<{ flagged: boolean; threatType?: string } | null> {
  if (!apiKey) return null;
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
    return first ? { flagged: true, threatType: first.threatType } : { flagged: false };
  } catch {
    return null;
  }
}

export async function evaluateUrl(rawUrl: string, opts?: { deep?: boolean }): Promise<ThreatVerdict> {
  const settings = await getSettings();
  const unwrapped = unwrapRedirectUrl(rawUrl);
  const host = normalizeHostname(unwrapped);
  const now = Date.now();

  if (!host || !isValidHttpUrl(unwrapped)) {
    return { url: rawUrl, hostname: host, score: 0, level: 'safe', layer: 'clean', reasons: [], checkedAt: now };
  }

  // Layer 1a: Whitelist (user + official)
  if (settings.whitelist.some((p) => matchesDomainPattern(host, p)) || isOfficialWhitelisted(host)) {
    return {
      url: unwrapped,
      hostname: host,
      score: 0,
      level: 'safe',
      layer: 'whitelist',
      reasons: ['Tên miền chính chủ / trong Whitelist'],
      checkedAt: now,
    };
  }

  // Layer 1b: Custom user blacklist
  if (settings.customBlacklist.some((p) => matchesDomainPattern(host, p))) {
    return {
      url: unwrapped,
      hostname: host,
      score: 100,
      level: 'malicious',
      layer: 'custom_block',
      category: 'custom_block',
      reasons: ['Thuộc danh sách chặn cá nhân (Custom Blacklist)'],
      checkedAt: now,
    };
  }

  if (!settings.antiPhishing) {
    return { url: unwrapped, hostname: host, score: 0, level: 'safe', layer: 'clean', reasons: [], checkedAt: now };
  }

  // Layer 1c: Local IndexedDB threat feed
  const local = await getThreatDomain(host);
  if (local) {
    return {
      url: unwrapped,
      hostname: host,
      score: local.severity,
      level: 'malicious',
      layer: 'local_feed',
      category: local.category as ThreatVerdict['category'],
      reasons: [`Có trong danh sách đen ShieldVN (${local.source})`],
      checkedAt: now,
    };
  }

  // Layer 2: Client heuristic engine
  const h = settings.heuristics
    ? analyzeUrlHeuristics(unwrapped)
    : { score: 0, level: 'safe' as const, reasons: [] as string[], isShortener: isUrlShortener(host) };

  let verdict: ThreatVerdict = {
    url: unwrapped,
    hostname: host,
    score: h.score,
    level: h.level,
    layer: h.score >= 30 ? 'heuristic' : 'clean',
    category: h.category,
    impersonatedBrand: h.impersonatedBrand,
    isShortener: h.isShortener,
    reasons: [...h.reasons],
    checkedAt: now,
  };

  const cacheKey = opts?.deep ? `deep:${host}` : `host:${host}`;
  if (!opts?.deep) {
    const cached = await getCachedVerdict(cacheKey);
    if (cached && cached.score >= verdict.score) return cached;
  }

  // Layer 3: Dedicated Backend API (hostname only — never leaks tokens/query params)
  if (settings.backendEnabled && settings.backendUrl && (opts?.deep || verdict.score >= 15)) {
    try {
      const base = settings.backendUrl.replace(/\/+$/, '');
      const res = await fetch(`${base}/api/v1/check`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ domains: [host], deep: Boolean(opts?.deep) }),
        signal: AbortSignal.timeout(4_000),
      });
      if (res.ok) {
        const data = (await res.json()) as { results?: Record<string, ThreatVerdict> };
        const remote = data.results?.[host];
        if (remote && remote.score > verdict.score) {
          verdict = { ...remote, url: unwrapped, reasons: Array.from(new Set([...verdict.reasons, ...remote.reasons])) };
        }
      }
    } catch {
      // Backend optional offline tolerance
    }
  }

  // Layer 4: 3rd-party BYOK APIs (VirusTotal / Google Safe Browsing)
  if (opts?.deep || verdict.score >= 30) {
    if (settings.virusTotalApiKey) {
      const vt = await checkVirusTotal(host, settings.virusTotalApiKey);
      if (vt && vt.malicious > 0) {
        verdict.score = Math.max(verdict.score, 92);
        verdict.level = 'malicious';
        verdict.layer = 'virustotal';
        verdict.reasons.push(`VirusTotal: ${vt.malicious} engine báo độc hại`);
      } else if (vt && vt.suspicious > 0) {
        verdict.score = Math.max(verdict.score, 55);
        verdict.level = verdict.score >= 65 ? 'malicious' : 'suspicious';
        verdict.reasons.push(`VirusTotal: ${vt.suspicious} engine nghi ngờ`);
      }
    }
    if (settings.safeBrowsingApiKey) {
      const gsb = await checkSafeBrowsing(unwrapped, settings.safeBrowsingApiKey);
      if (gsb?.flagged) {
        verdict.score = Math.max(verdict.score, 95);
        verdict.level = 'malicious';
        verdict.layer = 'safebrowsing';
        verdict.reasons.push(`Google Safe Browsing: ${gsb.threatType ?? 'THREAT'}`);
      }
    }
  }

  if (verdict.layer !== 'clean' || opts?.deep) {
    await setCachedVerdict(cacheKey, verdict, 6 * 3600_000);
  }
  return verdict;
}
