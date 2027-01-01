import type { PlatformRulesConfig } from '@shieldvn/shared';

export interface MainWorldConfig {
  enabled: boolean;
  platform: 'facebook' | 'zalo' | 'instagram' | 'web';
  debugInspector: boolean;
  facebook: { blockSeen: boolean; blockTyping: boolean; blockStorySeen: boolean; preventAutoReload: boolean };
  zalo: { blockSeen: boolean; blockTyping: boolean };
  instagram: { blockSeen: boolean; blockTyping: boolean; blockStorySeen: boolean };
  rules: PlatformRulesConfig;
}

export type PrivacyBlockKind =
  | 'fb_seen'
  | 'fb_typing'
  | 'fb_story_seen'
  | 'zalo_seen'
  | 'zalo_typing'
  | 'ig_seen'
  | 'ig_typing'
  | 'ig_story_seen';

const POTENTIAL_PRIVACY_RE = /Stories(?:Reader)?UpdateSeenState|stories_update_seen_state|PolarisStoriesV3Seen|viewSeenAt|story_seen|story_view|reel\/seen|change_read_status|MarkFolderSeen|markThreadAsRead|mark_thread_seen|sendSeen|sendTyping|typ\.php|typing_indicator|activity_indicator/i;

export function matchesAny(haystack: string, patterns: string[]): boolean {
  if (!haystack) return false;
  for (const pat of patterns) {
    if (!pat) continue;
    try {
      if (new RegExp(pat, 'i').test(haystack)) return true;
    } catch {
      if (haystack.toLowerCase().includes(pat.toLowerCase())) return true;
    }
  }
  return false;
}

export function looksLikePotentialPrivacyCall(url: string, bodyText: string): boolean {
  return POTENTIAL_PRIVACY_RE.test(`${url}\n${bodyText}`);
}

export function matchHttpPrivacyBlock(cfg: MainWorldConfig | null, url: string, bodyText: string): PrivacyBlockKind | null {
  if (!cfg?.enabled || !cfg.rules) return null;
  const hay = `${url}\n${bodyText}`;
  if (cfg.platform === 'facebook') {
    if (cfg.facebook.blockStorySeen && matchesAny(hay, cfg.rules.facebook?.storySeenPatterns ?? [])) return 'fb_story_seen';
    if (cfg.facebook.blockSeen && matchesAny(hay, cfg.rules.facebook?.seenPatterns ?? [])) return 'fb_seen';
    if (cfg.facebook.blockTyping && matchesAny(hay, cfg.rules.facebook?.typingPatterns ?? [])) return 'fb_typing';
  } else if (cfg.platform === 'zalo') {
    if (cfg.zalo.blockSeen && matchesAny(hay, cfg.rules.zalo?.seenPatterns ?? [])) return 'zalo_seen';
    if (cfg.zalo.blockTyping && matchesAny(hay, cfg.rules.zalo?.typingPatterns ?? [])) return 'zalo_typing';
  } else if (cfg.platform === 'instagram') {
    if (cfg.instagram.blockStorySeen && matchesAny(hay, cfg.rules.instagram?.storySeenPatterns ?? [])) return 'ig_story_seen';
    if (cfg.instagram.blockSeen && matchesAny(hay, cfg.rules.instagram?.seenPatterns ?? [])) return 'ig_seen';
    if (cfg.instagram.blockTyping && matchesAny(hay, cfg.rules.instagram?.typingPatterns ?? [])) return 'ig_typing';
  }
  return null;
}

export function matchWsPrivacyBlock(cfg: MainWorldConfig | null, wsUrl: string, payloadText: string): PrivacyBlockKind | null {
  if (!cfg?.enabled || !cfg.rules || !payloadText) return null;
  if (cfg.platform === 'facebook') {
    if ((cfg.facebook.blockSeen || cfg.facebook.blockTyping) && matchesAny(payloadText, cfg.rules.facebook?.wsReceiptMarkers ?? [])) {
      return /typing/i.test(payloadText) ? 'fb_typing' : 'fb_seen';
    }
  } else if (cfg.platform === 'zalo') {
    if (cfg.zalo.blockSeen && matchesAny(payloadText, cfg.rules.zalo?.wsSeenMarkers ?? [])) return 'zalo_seen';
    if (cfg.zalo.blockTyping && matchesAny(payloadText, cfg.rules.zalo?.wsTypingMarkers ?? [])) return 'zalo_typing';
  } else if (cfg.platform === 'instagram') {
    const isIgGateway = !wsUrl || /gateway\.instagram\.com|edge-chat\.instagram\.com|instagram\.com/i.test(wsUrl);
    if (isIgGateway && (cfg.instagram.blockSeen || cfg.instagram.blockTyping)) {
      const markers = cfg.rules.instagram?.wsReceiptMarkers ?? ['typing_activity', 'mark_read', 'indicate_activity'];
      if (matchesAny(payloadText, markers)) {
        return /typing|activity/i.test(payloadText) ? 'ig_typing' : 'ig_seen';
      }
    }
  }
  return null;
}
