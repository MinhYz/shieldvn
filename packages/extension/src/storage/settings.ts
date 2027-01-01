import { DEFAULT_SETTINGS, type ShieldSettings, type SocialSnapshot, type UsageStats } from '@shieldvn/shared';

const SETTINGS_KEY = 'shieldvn_settings';
const BYPASS_KEY = 'shieldvn_temp_bypass';
const USAGE_KEY = 'shieldvn_usage_stats';
const SNAPSHOTS_KEY = 'shieldvn_snapshots';
const PENDING_AI_KEY = 'shieldvn_pending_ai';

export function todayKey(): string {
  return new Date().toISOString().slice(0, 10);
}

export async function getSettings(): Promise<ShieldSettings> {
  const data = await chrome.storage.local.get(SETTINGS_KEY);
  const raw = (data[SETTINGS_KEY] ?? {}) as Partial<ShieldSettings>;
  return {
    ...DEFAULT_SETTINGS,
    ...raw,
    facebook: { ...DEFAULT_SETTINGS.facebook, ...(raw.facebook ?? {}) },
    zalo: { ...DEFAULT_SETTINGS.zalo, ...(raw.zalo ?? {}) },
    instagram: { ...DEFAULT_SETTINGS.instagram, ...(raw.instagram ?? {}) },
    pinLock: { ...DEFAULT_SETTINGS.pinLock, ...(raw.pinLock ?? {}) },
    eyeCare: { ...DEFAULT_SETTINGS.eyeCare, ...(raw.eyeCare ?? {}) },
    focusSchedule: { ...DEFAULT_SETTINGS.focusSchedule, ...(raw.focusSchedule ?? {}) },
    rateLimiter: { ...DEFAULT_SETTINGS.rateLimiter, ...(raw.rateLimiter ?? {}) },
    platformRules: raw.platformRules?.version ? raw.platformRules : DEFAULT_SETTINGS.platformRules,
    usageLimitsMinutes: { ...DEFAULT_SETTINGS.usageLimitsMinutes, ...(raw.usageLimitsMinutes ?? {}) },
  };
}

export async function updateSettings(patch: Partial<ShieldSettings>): Promise<ShieldSettings> {
  const current = await getSettings();
  const next: ShieldSettings = {
    ...current,
    ...patch,
    facebook: { ...current.facebook, ...(patch.facebook ?? {}) },
    zalo: { ...current.zalo, ...(patch.zalo ?? {}) },
    instagram: { ...current.instagram, ...(patch.instagram ?? {}) },
    pinLock: { ...current.pinLock, ...(patch.pinLock ?? {}) },
    eyeCare: { ...current.eyeCare, ...(patch.eyeCare ?? {}) },
    focusSchedule: { ...current.focusSchedule, ...(patch.focusSchedule ?? {}) },
    rateLimiter: { ...current.rateLimiter, ...(patch.rateLimiter ?? {}) },
    usageLimitsMinutes: { ...current.usageLimitsMinutes, ...(patch.usageLimitsMinutes ?? {}) },
  };
  await chrome.storage.local.set({ [SETTINGS_KEY]: next });
  return next;
}

export async function getTempBypassMap(): Promise<Record<string, number>> {
  const data = await chrome.storage.local.get(BYPASS_KEY);
  const map = (data[BYPASS_KEY] ?? {}) as Record<string, number>;
  const now = Date.now();
  const active: Record<string, number> = {};
  for (const [h, exp] of Object.entries(map)) {
    if (exp > now) active[h] = exp;
  }
  return active;
}

export async function addTempBypass(hostname: string, minutes = 15): Promise<void> {
  const map = await getTempBypassMap();
  map[hostname.toLowerCase().replace(/^www\./, '')] = Date.now() + minutes * 60_000;
  await chrome.storage.local.set({ [BYPASS_KEY]: map });
}

export async function isTempBypassed(hostname: string): Promise<boolean> {
  const map = await getTempBypassMap();
  const key = hostname.toLowerCase().replace(/^www\./, '');
  return (map[key] ?? 0) > Date.now();
}

export async function getUsageStats(): Promise<UsageStats> {
  const data = await chrome.storage.local.get(USAGE_KEY);
  const today = todayKey();
  const raw = data[USAGE_KEY] as UsageStats | undefined;
  if (!raw || raw.date !== today) {
    return { date: today, minutes: {} };
  }
  return raw;
}

export async function incrementUsageMinute(siteKey: string): Promise<UsageStats> {
  const stats = await getUsageStats();
  stats.minutes[siteKey] = (stats.minutes[siteKey] ?? 0) + 1;
  await chrome.storage.local.set({ [USAGE_KEY]: stats });
  return stats;
}

export async function getSnapshots(): Promise<SocialSnapshot[]> {
  const data = await chrome.storage.local.get(SNAPSHOTS_KEY);
  return (data[SNAPSHOTS_KEY] ?? []) as SocialSnapshot[];
}

export async function saveSnapshot(snapshot: SocialSnapshot): Promise<SocialSnapshot[]> {
  const list = await getSnapshots();
  const next = [snapshot, ...list].slice(0, 60);
  await chrome.storage.local.set({ [SNAPSHOTS_KEY]: next });
  return next;
}

export async function clearSnapshots(
  platform?: SocialSnapshot['platform'],
  kind?: SocialSnapshot['kind'],
): Promise<SocialSnapshot[]> {
  const list = await getSnapshots();
  const next = platform
    ? list.filter((s) => !(s.platform === platform && (!kind || s.kind === kind)))
    : [];
  await chrome.storage.local.set({ [SNAPSHOTS_KEY]: next });
  return next;
}

export async function setPendingAiTask(task: { task: string; text: string; ts: number }): Promise<void> {
  await chrome.storage.local.set({ [PENDING_AI_KEY]: task });
}

export async function consumePendingAiTask(): Promise<{ task: string; text: string; ts: number } | null> {
  const data = await chrome.storage.local.get(PENDING_AI_KEY);
  const item = data[PENDING_AI_KEY] as { task: string; text: string; ts: number } | undefined;
  if (!item) return null;
  await chrome.storage.local.remove(PENDING_AI_KEY);
  return item;
}
