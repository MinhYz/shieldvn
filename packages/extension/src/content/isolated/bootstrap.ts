import { DEFAULT_SETTINGS, detectPlatform, type ShieldSettings } from '@shieldvn/shared';

const SETTINGS_KEY = 'shieldvn_settings';
const COUNTS_KEY = 'shieldvn_privacy_counts';
const platform = detectPlatform(location.href);

function mergeSettings(raw?: Partial<ShieldSettings>): ShieldSettings {
  return {
    ...DEFAULT_SETTINGS,
    ...(raw ?? {}),
    facebook: { ...DEFAULT_SETTINGS.facebook, ...(raw?.facebook ?? {}) },
    zalo: { ...DEFAULT_SETTINGS.zalo, ...(raw?.zalo ?? {}) },
    instagram: { ...DEFAULT_SETTINGS.instagram, ...(raw?.instagram ?? {}) },
    platformRules: raw?.platformRules?.version ? raw.platformRules : DEFAULT_SETTINGS.platformRules,
  };
}

function push(s: ShieldSettings): void {
  const payload = {
    enabled: s.enabled,
    platform,
    debugInspector: s.debugInspector,
    facebook: {
      blockSeen: s.facebook.blockSeen,
      blockTyping: s.facebook.blockTyping,
      blockStorySeen: s.facebook.blockStorySeen,
      preventAutoReload: s.facebook.preventAutoReload,
    },
    zalo: { blockSeen: s.zalo.blockSeen, blockTyping: s.zalo.blockTyping },
    instagram: {
      blockSeen: s.instagram.blockSeen,
      blockTyping: s.instagram.blockTyping,
      blockStorySeen: s.instagram.blockStorySeen,
    },
    rules: s.platformRules,
  };
  document.documentElement.dataset.shieldvnConfig = JSON.stringify(payload);
  window.dispatchEvent(new CustomEvent('shieldvn:config', { detail: payload }));
}

// Read straight from chrome.storage.local at document_start so MAIN world gets config without SW wake delay.
void chrome.storage.local.get(SETTINGS_KEY).then((data) => {
  push(mergeSettings(data[SETTINGS_KEY] as Partial<ShieldSettings> | undefined));
});

chrome.storage.onChanged.addListener((changes, area) => {
  if (area === 'local' && changes[SETTINGS_KEY]?.newValue) {
    push(mergeSettings(changes[SETTINGS_KEY].newValue as Partial<ShieldSettings>));
  }
});

// Track blocked Story/Seen/Typing signals for live Popup proof.
let pendingKinds: string[] = [];
let flushTimer: number | undefined;
window.addEventListener('shieldvn:privacy-blocked', (e) => {
  const kind = (e as CustomEvent<{ kind?: string }>).detail?.kind;
  if (!kind) return;
  pendingKinds.push(kind);
  clearTimeout(flushTimer);
  flushTimer = window.setTimeout(() => {
    const batch = pendingKinds;
    pendingKinds = [];
    void chrome.storage.local.get(COUNTS_KEY).then((data) => {
      const counts: Record<string, number> = { total: 0, ...((data[COUNTS_KEY] as Record<string, number>) ?? {}) };
      for (const k of batch) {
        counts.total = (counts.total ?? 0) + 1;
        counts[k] = (counts[k] ?? 0) + 1;
      }
      return chrome.storage.local.set({ [COUNTS_KEY]: counts });
    });
  }, 400);
});

const DOC_IDS_KEY = 'shieldvn_learned_doc_ids';
const VARS_KEY = 'shieldvn_learned_query_vars';
let pendingDocIds: Record<string, string> = {};
let pendingVars: Record<string, Record<string, unknown>> = {};
let docFlushTimer: number | undefined;
window.addEventListener('shieldvn:learned-docid', (e) => {
  const detail = (e as CustomEvent<{ name?: string; docId?: string; variables?: unknown }>).detail;
  if (!detail?.name || !detail.docId || !/^\d{10,}$/.test(detail.docId)) return;
  pendingDocIds[detail.name] = detail.docId;
  if (detail.variables && typeof detail.variables === 'object' && !Array.isArray(detail.variables)) {
    pendingVars[detail.name] = detail.variables as Record<string, unknown>;
  }
  clearTimeout(docFlushTimer);
  docFlushTimer = window.setTimeout(() => {
    const docBatch = pendingDocIds;
    const varBatch = pendingVars;
    pendingDocIds = {};
    pendingVars = {};
    void chrome.storage.local.get([DOC_IDS_KEY, VARS_KEY]).then((data) => {
      const existingDocs = (data[DOC_IDS_KEY] as Record<string, string>) ?? {};
      const existingVars = (data[VARS_KEY] as Record<string, Record<string, unknown>>) ?? {};
      const mergedVars = { ...existingVars, ...varBatch };
      const keys = Object.keys(mergedVars);
      const cappedVars: Record<string, Record<string, unknown>> = {};
      for (const k of keys.slice(-40)) cappedVars[k] = mergedVars[k]!;
      return chrome.storage.local.set({
        [DOC_IDS_KEY]: { ...existingDocs, ...docBatch },
        [VARS_KEY]: cappedVars,
      });
    });
  }, 600);
});
