import type { PlatformId } from './types.js';

const TRACKING_PARAM_PREFIXES = ['utm_', 'hsa_', 'pk_', 'mtm_', 'mc_'];
const TRACKING_PARAMS = new Set([
  'fbclid',
  'igshid',
  'igsh',
  'gclid',
  'gclsrc',
  'dclid',
  'msclkid',
  'ttclid',
  'twclid',
  'yclid',
  'si',
  'spm',
  'ref_src',
  'ref_url',
  '_hsenc',
  '_hsmi',
  'vero_id',
  'rb_clickid',
]);

export const URL_SHORTENERS = new Set([
  'bit.ly',
  'tinyurl.com',
  't.co',
  'goo.gl',
  'ow.ly',
  'is.gd',
  'buff.ly',
  'tiny.cc',
  'cutt.ly',
  'rb.gy',
  's.id',
  'v.gd',
  'rebrand.ly',
  'shorturl.at',
  'linktr.ee',
  'by.com.vn',
  'bom.so',
  'rutgon.me',
  'zalo.me',
]);

const REDIRECT_HOSTS: Record<string, string[]> = {
  'l.facebook.com': ['u'],
  'lm.facebook.com': ['u'],
  'l.messenger.com': ['u'],
  'l.instagram.com': ['u'],
  'out.reddit.com': ['url'],
  'www.google.com': ['q', 'url'],
  'google.com': ['q', 'url'],
};

export function normalizeHostname(input: string): string {
  const raw = input.trim().toLowerCase();
  if (!raw) return '';
  try {
    const withProto = raw.includes('://') ? raw : `https://${raw}`;
    const host = new URL(withProto).hostname.toLowerCase();
    return host.replace(/\.+$/, '').replace(/^www\./, '');
  } catch {
    const stripped = raw.split('/')[0]?.split('?')[0]?.split('#')[0] ?? '';
    return stripped.replace(/:\d+$/, '').replace(/\.+$/, '').replace(/^www\./, '');
  }
}

export function detectPlatform(urlOrHost: string): PlatformId {
  const host = normalizeHostname(urlOrHost);
  if (host === 'facebook.com' || host.endsWith('.facebook.com') || host === 'messenger.com' || host.endsWith('.messenger.com') || host === 'fb.com') {
    return 'facebook';
  }
  if (host === 'chat.zalo.me' || host === 'zalo.me' || host.endsWith('.zalo.me')) {
    return 'zalo';
  }
  if (host === 'instagram.com' || host.endsWith('.instagram.com')) {
    return 'instagram';
  }
  return 'web';
}

export function unwrapRedirectUrl(rawUrl: string, maxDepth = 4): string {
  let current = rawUrl.trim();
  for (let i = 0; i < maxDepth; i++) {
    let parsed: URL;
    try {
      parsed = new URL(current);
    } catch {
      break;
    }
    const host = parsed.hostname.toLowerCase();
    const params = REDIRECT_HOSTS[host];
    let target: string | null = null;
    if (params) {
      if (host.includes('google.com') && parsed.pathname !== '/url') break;
      for (const p of params) {
        const val = parsed.searchParams.get(p);
        if (val && /^https?:\/\//i.test(val)) {
          target = val;
          break;
        }
      }
    } else if (host.endsWith('.zalo.me') || host === 'zalo.me') {
      const val = parsed.searchParams.get('url') ?? parsed.searchParams.get('target');
      if (val && /^https?:\/\//i.test(val)) target = val;
    }
    if (!target || target === current) break;
    current = target;
  }
  return current;
}

export function stripTrackingParams(rawUrl: string): string {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return rawUrl;
  }
  const toDelete: string[] = [];
  for (const key of parsed.searchParams.keys()) {
    const lower = key.toLowerCase();
    if (TRACKING_PARAMS.has(lower) || TRACKING_PARAM_PREFIXES.some((p) => lower.startsWith(p))) {
      toDelete.push(key);
    }
  }
  for (const key of toDelete) parsed.searchParams.delete(key);
  return parsed.toString();
}

export function normalizeUrl(rawUrl: string): string {
  const trimmed = rawUrl.trim();
  const withProto = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  return stripTrackingParams(unwrapRedirectUrl(withProto));
}

export function isUrlShortener(urlOrHost: string): boolean {
  const host = normalizeHostname(urlOrHost);
  return URL_SHORTENERS.has(host);
}

export function matchesDomainPattern(hostname: string, pattern: string): boolean {
  const host = normalizeHostname(hostname);
  const pat = pattern.trim().toLowerCase().replace(/^www\./, '').replace(/\.+$/, '');
  if (!host || !pat) return false;
  if (pat.startsWith('*.')) {
    const base = pat.slice(2);
    return host === base || host.endsWith(`.${base}`);
  }
  return host === pat || host.endsWith(`.${pat}`);
}

export async function sha256Hex(text: string): Promise<string> {
  const data = new TextEncoder().encode(text);
  const digest = await crypto.subtle.digest('SHA-256', data);
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
}

export function isValidHttpUrl(rawUrl: string): boolean {
  try {
    const u = new URL(rawUrl);
    return u.protocol === 'http:' || u.protocol === 'https:';
  } catch {
    return false;
  }
}
