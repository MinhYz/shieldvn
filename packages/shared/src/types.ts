export type PlatformId = 'facebook' | 'zalo' | 'instagram' | 'web';

export type ThreatCategory =
  | 'phishing'
  | 'scam_vn'
  | 'malware'
  | 'fake_login'
  | 'crypto_drainer'
  | 'shortener'
  | 'custom_block';

export type RiskLevel = 'safe' | 'suspicious' | 'malicious';

export type VerdictLayer =
  | 'whitelist'
  | 'custom_block'
  | 'local_feed'
  | 'heuristic'
  | 'backend'
  | 'virustotal'
  | 'safebrowsing'
  | 'clean';

export interface ThreatVerdict {
  url: string;
  hostname: string;
  score: number; // 0..100
  level: RiskLevel;
  layer: VerdictLayer;
  category?: ThreatCategory;
  impersonatedBrand?: string;
  isShortener?: boolean;
  reasons: string[];
  checkedAt: number;
  reportCount?: number;
}

export interface PlatformRulesConfig {
  version: string;
  updatedAt: string;
  facebook: {
    seenPatterns: string[];
    typingPatterns: string[];
    storySeenPatterns: string[];
    wsReceiptMarkers: string[];
    graphqlDocIds: Record<string, string>;
  };
  zalo: {
    seenPatterns: string[];
    typingPatterns: string[];
    wsSeenMarkers: string[];
    wsTypingMarkers: string[];
  };
  instagram: {
    seenPatterns: string[];
    typingPatterns: string[];
    storySeenPatterns: string[];
    wsReceiptMarkers?: string[];
  };
}

export const DEFAULT_PLATFORM_RULES: PlatformRulesConfig = {
  version: '2026.12.2',
  updatedAt: '2026-12-31T00:00:00Z',
  facebook: {
    seenPatterns: [
      'change_read_status',
      'MarkFolderSeen',
      'LSPlatformGraphQLLightspeedRequestQuery.*read',
      'mark_read',
      'markThreadAsRead',
      'delivery_receipt',
      'read_receipt',
    ],
    typingPatterns: ['typ\\.php', 'send_typing', 'typing_indicator', 'LSPlatform.*typing', 'typing_notification'],
    storySeenPatterns: [
      'StoriesUpdateSeenStateMutation',
      'StoriesReaderUpdateSeenStateMutation',
      'stories_update_seen_state',
      'storiesUpdateSeenState',
      'DirectStorySeenMutation',
      'story_seen',
      'stories/seen',
      'story_view',
      'StoriesCardSeen',
      'BucketSeen',
    ],
    wsReceiptMarkers: ['mark_read', 'last_read_watermark', '"typing":1', '"st":1,"sid"', 'typing_activity', 'markThreadAsRead'],
    graphqlDocIds: {},
  },
  zalo: {
    seenPatterns: ['/api/message/seen', 'sendSeen', 'cmd=seen', 'seen_msg'],
    typingPatterns: ['/api/message/typing', 'sendTyping', 'cmd=typing', 'typing_event'],
    wsSeenMarkers: ['"cmd":501', '"subCmd":1', '"type":"seen"', 'delivered_seen'],
    wsTypingMarkers: ['"cmd":502', '"type":"typing"', 'typing_start'],
  },
  instagram: {
    seenPatterns: [
      '/direct_v2/threads/.*/items/.*/seen',
      '/api/v1/direct_v2/.*seen',
      'mark_thread_seen',
      'useIGDMarkThreadAsReadValidationMutation',
      'MarkThreadAsRead',
    ],
    typingPatterns: ['/direct_v2/.*typing', 'activity_indicator', 'indicate_activity', 'typing_activity'],
    storySeenPatterns: [
      '/api/v1/stories/reel/seen',
      'PolarisStoriesV3SeenMutation',
      'usePolarisStoriesV3SeenMutation',
      'StoriesV3Seen',
      'viewSeenAt',
      'reel/seen',
      'story_view',
    ],
    wsReceiptMarkers: ['typing_activity', 'mark_read', 'indicate_activity'],
  },
};

export interface AiProviderConfig {
  provider: 'gemini' | 'openai' | 'claude' | 'ollama';
  apiKey: string;
  model: string;
  baseUrl?: string;
}

export interface QuickReply {
  id: string;
  shortcut: string; // e.g. "/stk"
  title: string;
  body: string;
}

export interface FocusSchedule {
  enabled: boolean;
  days: number[]; // 0=Sun..6=Sat
  startHHMM: string;
  endHHMM: string;
  domains: string[];
}

export interface UsageStats {
  date: string; // YYYY-MM-DD
  minutes: Record<string, number>; // key: facebook | zalo | instagram | tiktok | youtube
}

export interface SocialSnapshot {
  id: string;
  platform: 'facebook' | 'zalo' | 'instagram';
  kind: 'friends' | 'followers' | 'following' | 'contacts';
  takenAt: number;
  complete?: boolean;
  items: Array<{ id: string; name: string; extra?: string }>;
}

export interface SnapshotDiff {
  added: Array<{ id: string; name: string; extra?: string }>;
  removed: Array<{ id: string; name: string; extra?: string }>;
  unchangedCount: number;
}

export interface ExtensionProfile {
  id: string;
  name: string;
  domains: string[];
  enableIds: string[];
  disableIds: string[];
}

export interface BlurRule {
  domain: string;
  selectors: string[];
}

export interface ActivityLogEntry {
  id: string;
  ts: number;
  platform: PlatformId;
  action: 'blocked' | 'warned' | 'download_blocked' | 'qr_scan' | 'clipboard_warn' | 'fake_login' | 'focus_block' | 'reported';
  level: RiskLevel;
  target: string;
  detail: string;
  layer?: VerdictLayer;
}

export interface CommunityReport {
  id: string;
  urlNormalized: string;
  domain: string;
  platform: PlatformId;
  category: ThreatCategory;
  note: string;
  status: 'pending' | 'approved' | 'rejected';
  createdAt: number;
}

export interface ShieldSettings {
  enabled: boolean;
  language: 'vi' | 'en';
  theme: 'dark' | 'light';

  // Threat Engine
  antiPhishing: boolean;
  heuristics: boolean;
  fakeLoginDetector: boolean;
  clickjackingGuard: boolean;
  downloadGuard: boolean;
  qrAutoScan: boolean;
  clipboardGuard: boolean;
  antiSelfXss: boolean;
  antiRickRoll: boolean;
  scanInChatLinks: boolean;
  blockTrackers: boolean;
  cleanUrlParams: boolean;
  privacyHeaders: boolean;

  // Backend & BYOK APIs
  backendUrl: string;
  backendEnabled: boolean;
  virusTotalApiKey: string;
  safeBrowsingApiKey: string;
  aiProviders: AiProviderConfig[];
  aiSystemPrompt: string;
  debugInspector: boolean;

  // Social Privacy
  facebook: {
    blockSeen: boolean;
    blockTyping: boolean;
    blockStorySeen: boolean;
    hideSponsored: boolean;
    hideSuggested: boolean;
    hideReels: boolean;
    hidePymk: boolean;
    preventAutoReload: boolean;
    bossKeyBlur: boolean;
  };
  zalo: {
    blockSeen: boolean;
    blockTyping: boolean;
    inChatScamAlert: boolean;
    bossKeyBlur: boolean;
  };
  instagram: {
    blockSeen: boolean;
    blockTyping: boolean;
    blockStorySeen: boolean;
    removeImageOverlay: boolean;
    hideSponsored: boolean;
    hideReels: boolean;
    bossKeyBlur: boolean;
  };

  // Security Lock
  pinLock: {
    enabled: boolean;
    hash: string;
    salt: string;
    idleMinutes: number;
    platforms: Array<'facebook' | 'zalo' | 'instagram'>;
  };

  // Lists & Helpers
  customBlacklist: string[];
  whitelist: string[];
  unlockRightClick: boolean;
  unlockRightClickSkipDomains: string[];
  eyeCare: { enabled: boolean; warmth: number; remind202020: boolean };
  jsonPrettifier: boolean;
  usageLimitsMinutes: Record<string, number>;
  focusSchedule: FocusSchedule;
  quickReplies: QuickReply[];
  blurRules: BlurRule[];
  extensionProfiles: ExtensionProfile[];
  pinnedExtensionIds: string[];
  securityChecklistDone: string[];
  rateLimiter: { minDelayMs: number; maxDelayMs: number; dailyLimit: number };
  platformRules: PlatformRulesConfig;
  lastFeedSyncAt: number;
}

export const DEFAULT_SETTINGS: ShieldSettings = {
  enabled: true,
  language: 'vi',
  theme: 'dark',
  antiPhishing: true,
  heuristics: true,
  fakeLoginDetector: true,
  clickjackingGuard: true,
  downloadGuard: true,
  qrAutoScan: false,
  clipboardGuard: true,
  antiSelfXss: true,
  antiRickRoll: true,
  scanInChatLinks: true,
  blockTrackers: true,
  cleanUrlParams: true,
  privacyHeaders: true,
  backendUrl: 'http://127.0.0.1:8787',
  backendEnabled: false,
  virusTotalApiKey: '',
  safeBrowsingApiKey: '',
  aiProviders: [
    { provider: 'gemini', apiKey: '', model: 'gemini-2.5-flash' },
    { provider: 'openai', apiKey: '', model: 'gpt-4o-mini' },
    { provider: 'claude', apiKey: '', model: 'claude-3-5-haiku-latest' },
    { provider: 'ollama', apiKey: '', model: 'llama3.2', baseUrl: 'http://127.0.0.1:11434' },
  ],
  aiSystemPrompt: 'Bạn là chuyên gia an ninh mạng Việt Nam của ShieldVN. Trả lời ngắn gọn, dễ hiểu, thực tế.',
  debugInspector: false,
  facebook: {
    blockSeen: false,
    blockTyping: false,
    blockStorySeen: false,
    hideSponsored: true,
    hideSuggested: false,
    hideReels: false,
    hidePymk: false,
    preventAutoReload: true,
    bossKeyBlur: false,
  },
  zalo: {
    blockSeen: false,
    blockTyping: false,
    inChatScamAlert: true,
    bossKeyBlur: false,
  },
  instagram: {
    blockSeen: false,
    blockTyping: false,
    blockStorySeen: false,
    removeImageOverlay: true,
    hideSponsored: true,
    hideReels: false,
    bossKeyBlur: false,
  },
  pinLock: {
    enabled: false,
    hash: '',
    salt: '',
    idleMinutes: 5,
    platforms: ['facebook', 'zalo', 'instagram'],
  },
  customBlacklist: [],
  whitelist: [],
  unlockRightClick: false,
  unlockRightClickSkipDomains: ['docs.google.com', 'sheets.google.com', 'figma.com'],
  eyeCare: { enabled: false, warmth: 20, remind202020: false },
  jsonPrettifier: true,
  usageLimitsMinutes: { facebook: 0, zalo: 0, instagram: 0, tiktok: 0, youtube: 0 },
  focusSchedule: {
    enabled: false,
    days: [1, 2, 3, 4, 5],
    startHHMM: '09:00',
    endHHMM: '11:30',
    domains: ['facebook.com', 'instagram.com', 'tiktok.com'],
  },
  quickReplies: [
    { id: 'qr1', shortcut: '/stk', title: 'Số tài khoản', body: 'Ngân hàng: [Tên NH]\nSTK: [Số TK]\nChủ TK: [Họ tên]' },
    { id: 'qr2', shortcut: '/dc', title: 'Địa chỉ', body: 'Địa chỉ nhận hàng: [Số nhà, đường, quận/huyện, tỉnh/TP]' },
  ],
  blurRules: [],
  extensionProfiles: [],
  pinnedExtensionIds: [],
  securityChecklistDone: [],
  rateLimiter: { minDelayMs: 2000, maxDelayMs: 5000, dailyLimit: 50 },
  platformRules: DEFAULT_PLATFORM_RULES,
  lastFeedSyncAt: 0,
};

export interface AiChatRequest {
  task: 'scam_check' | 'summarize' | 'translate' | 'reply' | 'group_mod' | 'chat';
  text: string;
  context?: string;
}

export interface AiChatResponse {
  ok: boolean;
  provider?: string;
  model?: string;
  text?: string;
  error?: string;
}

export type FbCollectionKind =
  | 'friends'
  | 'requests'
  | 'sent_requests'
  | 'liked_pages'
  | 'joined_groups'
  | 'managed_groups'
  | 'saved_items'
  | 'block_list'
  | 'my_posts'
  | 'comments'
  | 'pending_posts';

export interface SocialItem {
  id: string;
  name: string;
  url?: string;
  avatar?: string;
  subtitle?: string;
  extra?: string;
  phones?: string[];
  emails?: string[];
  createdAt?: string;
}

export interface FbIdResult {
  ok: boolean;
  inputUrl: string;
  finalUrl: string;
  id: string;
  entityType: 'profile' | 'page' | 'group' | 'post' | 'video' | 'unknown';
  name: string;
  avatar: string;
  error?: string;
}

export interface IgUserItem {
  id: string;
  username: string;
  fullName: string;
  avatar: string;
  isVerified: boolean;
  isPrivate: boolean;
}

export interface SocialSessions {
  facebook: { loggedIn: boolean; uid: string; name: string; avatar: string; hasDtsg: boolean; error?: string };
  instagram: { loggedIn: boolean; userId: string; username: string; fullName: string; avatar: string; error?: string };
}

export interface VideoVariant {
  quality: string;
  label: string;
  url: string;
  width?: number;
  height?: number;
  mime?: string;
  hasAudio?: boolean;
}

export interface VideoExtractResult {
  ok: boolean;
  platform: 'facebook' | 'instagram' | 'unknown';
  sourceUrl: string;
  title: string;
  thumbnail: string;
  author?: string;
  durationSec?: number;
  variants: VideoVariant[];
  error?: string;
}

export interface FbCollectionResult {
  ok: boolean;
  items: SocialItem[];
  totalCount: number | null;
  hasMore: boolean;
  endCursor: string | null;
  matchedConnections: string[];
  learnedDocIds: number;
  source: string;
  needsTabSync?: boolean;
  hint?: string;
  error?: string;
}

export type ExtensionMessage =
  | { type: 'CHECK_URL'; url: string; deep?: boolean }
  | { type: 'CHECK_URLS_BATCH'; urls: string[] }
  | { type: 'UNSHORTEN_URL'; url: string }
  | { type: 'GET_SETTINGS' }
  | { type: 'UPDATE_SETTINGS'; patch: Partial<ShieldSettings> }
  | { type: 'ADD_TEMP_BYPASS'; hostname: string; minutes?: number }
  | { type: 'ADD_WHITELIST'; hostname: string }
  | { type: 'TOGGLE_BLOCK_DOMAIN'; hostname: string }
  | { type: 'SUBMIT_REPORT'; url: string; platform: PlatformId; category: ThreatCategory; note: string }
  | { type: 'GET_LOGS'; limit?: number }
  | { type: 'CLEAR_LOGS' }
  | { type: 'LOG_EVENT'; entry: Omit<ActivityLogEntry, 'id' | 'ts'> }
  | { type: 'SYNC_NOW' }
  | { type: 'AI_REQUEST'; payload: AiChatRequest }
  | { type: 'OPEN_SIDE_PANEL_WITH_TASK'; task: AiChatRequest['task']; text: string }
  | { type: 'TOGGLE_BOSS_KEY' }
  | { type: 'TRIGGER_LOCK' }
  | { type: 'CONVERT_SAVE_IMAGE'; dataUrl: string; filename: string }
  | { type: 'FETCH_IMAGE_DATA_URL'; url: string }
  | { type: 'DEBUG_EVENT'; platform: PlatformId; event: string; detail: string }
  | { type: 'START_BLUR_PICKER' }
  | { type: 'SOCIAL_GET_SESSIONS'; force?: boolean }
  | { type: 'FB_RESOLVE_IDS'; urls: string[] }
  | { type: 'FB_FETCH_COLLECTION'; kind: FbCollectionKind; postUrl?: string; groupId?: string; maxPages?: number }
  | { type: 'FB_RUN_MUTATION'; operation: string; variables: Record<string, unknown> }
  | { type: 'IG_FETCH_FOLLOW_DATA'; maxPages?: number }
  | { type: 'IG_UNFOLLOW_USER'; userId: string }
  | { type: 'SOCIAL_EXTRACT_VIDEO'; url: string }
  | { type: 'DOWNLOAD_MEDIA_URL'; url: string; filename: string };
