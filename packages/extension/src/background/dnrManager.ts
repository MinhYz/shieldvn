import type { FocusSchedule, ShieldSettings } from '@shieldvn/shared';
import { normalizeHostname } from '@shieldvn/shared';

export function isFocusScheduleActive(schedule: FocusSchedule, now = new Date()): boolean {
  if (!schedule.enabled) return false;
  if (!schedule.days.includes(now.getDay())) return false;
  const hh = String(now.getHours()).padStart(2, '0');
  const mm = String(now.getMinutes()).padStart(2, '0');
  const cur = `${hh}:${mm}`;
  if (schedule.startHHMM <= schedule.endHHMM) {
    return cur >= schedule.startHHMM && cur <= schedule.endHHMM;
  }
  // Overnight window (e.g. 22:00 - 06:00)
  return cur >= schedule.startHHMM || cur <= schedule.endHHMM;
}

export function buildDynamicDnrRules(settings: ShieldSettings, focusActive: boolean): chrome.declarativeNetRequest.Rule[] {
  if (!settings.enabled) return [];
  const rules: chrome.declarativeNetRequest.Rule[] = [];
  let nextId = 1000;

  for (const raw of settings.whitelist) {
    const clean = normalizeHostname(raw);
    if (!clean) continue;
    rules.push({
      id: nextId++,
      priority: 10,
      action: { type: 'allow' as chrome.declarativeNetRequest.RuleActionType },
      condition: { requestDomains: [clean], resourceTypes: ['main_frame' as chrome.declarativeNetRequest.ResourceType] },
    });
  }

  const blockSet = new Set<string>();
  for (const d of settings.customBlacklist) {
    const clean = normalizeHostname(d.replace(/^\*\./, ''));
    if (clean) blockSet.add(clean);
  }
  if (focusActive) {
    for (const d of settings.focusSchedule.domains) {
      const clean = normalizeHostname(d.replace(/^\*\./, ''));
      if (clean) blockSet.add(clean);
    }
  }

  for (const domain of Array.from(blockSet).slice(0, 5000)) {
    rules.push({
      id: nextId++,
      priority: 5,
      action: { type: 'block' as chrome.declarativeNetRequest.RuleActionType },
      condition: { requestDomains: [domain], resourceTypes: ['main_frame' as chrome.declarativeNetRequest.ResourceType] },
    });
  }

  return rules;
}

export async function syncApiSessionHeaders(): Promise<void> {
  try {
    const extId = chrome.runtime?.id;
    if (!extId) return;
    await chrome.declarativeNetRequest.updateSessionRules({
      removeRuleIds: [90001, 90002],
      addRules: [
        {
          id: 90001,
          priority: 1,
          action: {
            type: 'modifyHeaders' as chrome.declarativeNetRequest.RuleActionType,
            requestHeaders: [
              { header: 'Origin', operation: 'set' as chrome.declarativeNetRequest.HeaderOperation, value: 'https://www.facebook.com' },
              { header: 'Referer', operation: 'set' as chrome.declarativeNetRequest.HeaderOperation, value: 'https://www.facebook.com/' },
            ],
          },
          condition: {
            initiatorDomains: [extId],
            requestDomains: ['facebook.com'],
            resourceTypes: ['xmlhttprequest' as chrome.declarativeNetRequest.ResourceType, 'other' as chrome.declarativeNetRequest.ResourceType],
          },
        },
        {
          id: 90002,
          priority: 1,
          action: {
            type: 'modifyHeaders' as chrome.declarativeNetRequest.RuleActionType,
            requestHeaders: [
              { header: 'Origin', operation: 'set' as chrome.declarativeNetRequest.HeaderOperation, value: 'https://www.instagram.com' },
              { header: 'Referer', operation: 'set' as chrome.declarativeNetRequest.HeaderOperation, value: 'https://www.instagram.com/' },
            ],
          },
          condition: {
            initiatorDomains: [extId],
            requestDomains: ['instagram.com'],
            resourceTypes: ['xmlhttprequest' as chrome.declarativeNetRequest.ResourceType, 'other' as chrome.declarativeNetRequest.ResourceType],
          },
        },
      ],
    });
  } catch (err) {
    console.warn('[ShieldVN DNR] session headers failed:', err);
  }
}

export async function syncDnrRules(settings: ShieldSettings): Promise<void> {
  try {
    const enableRulesetIds: string[] = [];
    const disableRulesetIds: string[] = [];

    const pair: Array<[string, boolean]> = [
      ['ruleset_trackers', settings.enabled && settings.blockTrackers],
      ['ruleset_url_clean', settings.enabled && settings.cleanUrlParams],
      ['ruleset_privacy_headers', settings.enabled && settings.privacyHeaders],
    ];
    for (const [id, on] of pair) {
      if (on) enableRulesetIds.push(id);
      else disableRulesetIds.push(id);
    }
    await chrome.declarativeNetRequest.updateEnabledRulesets({ enableRulesetIds, disableRulesetIds });

    const existing = await chrome.declarativeNetRequest.getDynamicRules();
    const removeRuleIds = existing.map((r) => r.id);
    // Keep main_frame navigation blocking handled by webNavigation so user sees warning.html instead of browser error.
    const allowOnly = buildDynamicDnrRules(settings, false).filter((r) => r.action.type === 'allow');
    await chrome.declarativeNetRequest.updateDynamicRules({ removeRuleIds, addRules: allowOnly });
    await syncApiSessionHeaders();
  } catch (err) {
    console.warn('[ShieldVN DNR] sync failed:', err);
  }
}
