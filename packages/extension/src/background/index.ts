import { detectPlatform, normalizeHostname, type ExtensionMessage } from '@shieldvn/shared';
import { addActivityLog, clearActivityLogs, getActivityLogs } from '../storage/db.js';
import { addTempBypass, getSettings, setPendingAiTask, updateSettings } from '../storage/settings.js';
import { syncDnrRules } from './dnrManager.js';
import {
  handleBeforeNavigate,
  handleContextMenuClick,
  handleDownloadCreated,
  notify,
  registerContextMenus,
  runAiRequest,
  runUsageTick,
  syncBackendData,
} from './services.js';
import {
  extractSocialVideo,
  fetchFbCollection,
  fetchIgFollowData,
  getSocialSessions,
  resolveFacebookIds,
  runFbGraphqlMutation,
  unfollowIgUser,
} from './socialApi.js';
import { evaluateUrl, unshortenUrl } from './threatEngine.js';

// Top-level MV3 listeners (no global mutable state relied upon across SW sleeps)
chrome.runtime.onInstalled.addListener(() => {
  void (async () => {
    const settings = await getSettings();
    await syncDnrRules(settings);
    await registerContextMenus();
    await chrome.alarms.create('shieldvn-usage-tick', { periodInMinutes: 1 });
    await chrome.alarms.create('shieldvn-feed-sync', { periodInMinutes: 360 });
  })();
});

chrome.runtime.onStartup.addListener(() => {
  void (async () => {
    const settings = await getSettings();
    await syncDnrRules(settings);
    await registerContextMenus();
  })();
});

chrome.webNavigation.onBeforeNavigate.addListener((details) => {
  void handleBeforeNavigate(details);
});

chrome.downloads.onCreated.addListener((item) => {
  void handleDownloadCreated(item);
});

chrome.contextMenus.onClicked.addListener((info, tab) => {
  void handleContextMenuClick(info, tab);
});

chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name === 'shieldvn-usage-tick') void runUsageTick();
  else if (alarm.name === 'shieldvn-feed-sync') void syncBackendData();
});

chrome.commands.onCommand.addListener((command) => {
  void (async () => {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (!tab?.id) return;
    if (command === 'toggle-boss-key') {
      const s = await getSettings();
      const platform = detectPlatform(tab.url || '');
      if (platform === 'facebook') await updateSettings({ facebook: { ...s.facebook, bossKeyBlur: !s.facebook.bossKeyBlur } });
      else if (platform === 'zalo') await updateSettings({ zalo: { ...s.zalo, bossKeyBlur: !s.zalo.bossKeyBlur } });
      else if (platform === 'instagram') await updateSettings({ instagram: { ...s.instagram, bossKeyBlur: !s.instagram.bossKeyBlur } });
      try { await chrome.tabs.sendMessage(tab.id, { type: 'BOSS_KEY_REFRESH' }); } catch { /* ignore */ }
    } else if (command === 'lock-social-tab') {
      try { await chrome.tabs.sendMessage(tab.id, { type: 'TRIGGER_LOCK' }); } catch { /* ignore */ }
    }
  })();
});

chrome.runtime.onMessage.addListener((message: ExtensionMessage, sender, sendResponse) => {
  (async () => {
    try {
      switch (message.type) {
        case 'CHECK_URL':
          sendResponse(await evaluateUrl(message.url, { deep: message.deep }));
          return;
        case 'CHECK_URLS_BATCH': {
          const urls = message.urls.slice(0, 60);
          const entries = await Promise.all(urls.map(async (u) => [u, await evaluateUrl(u)] as const));
          sendResponse(Object.fromEntries(entries));
          return;
        }
        case 'UNSHORTEN_URL':
          sendResponse({ url: await unshortenUrl(message.url) });
          return;
        case 'GET_SETTINGS':
          sendResponse(await getSettings());
          return;
        case 'UPDATE_SETTINGS': {
          const next = await updateSettings(message.patch);
          await syncDnrRules(next);
          sendResponse(next);
          return;
        }
        case 'ADD_TEMP_BYPASS':
          await addTempBypass(message.hostname, message.minutes ?? 15);
          sendResponse({ ok: true });
          return;
        case 'ADD_WHITELIST': {
          const host = normalizeHostname(message.hostname);
          const s = await getSettings();
          if (host && !s.whitelist.includes(host)) {
            const next = await updateSettings({ whitelist: [...s.whitelist, host] });
            await syncDnrRules(next);
          }
          sendResponse({ ok: true });
          return;
        }
        case 'TOGGLE_BLOCK_DOMAIN': {
          const host = normalizeHostname(message.hostname);
          const s = await getSettings();
          const exists = s.customBlacklist.includes(host);
          const list = exists ? s.customBlacklist.filter((d) => d !== host) : [...s.customBlacklist, host];
          await updateSettings({ customBlacklist: list });
          sendResponse({ ok: true, blocked: !exists });
          return;
        }
        case 'SUBMIT_REPORT': {
          const s = await getSettings();
          await addActivityLog({
            platform: message.platform,
            action: 'reported',
            level: 'suspicious',
            target: message.url,
            detail: message.note || message.category,
          });
          if (s.backendEnabled && s.backendUrl) {
            const base = s.backendUrl.replace(/\/+$/, '');
            const res = await fetch(`${base}/api/v1/reports`, {
              method: 'POST',
              headers: { 'content-type': 'application/json' },
              body: JSON.stringify({
                url: message.url,
                platform: message.platform,
                category: message.category,
                note: message.note,
              }),
              signal: AbortSignal.timeout(8_000),
            });
            const data = await res.json().catch(() => ({}));
            sendResponse({ ok: res.ok, remote: data });
            return;
          }
          sendResponse({ ok: true, localOnly: true });
          return;
        }
        case 'GET_LOGS':
          sendResponse(await getActivityLogs(message.limit ?? 200));
          return;
        case 'CLEAR_LOGS':
          await clearActivityLogs();
          sendResponse({ ok: true });
          return;
        case 'LOG_EVENT':
          sendResponse(await addActivityLog(message.entry));
          return;
        case 'SYNC_NOW':
          sendResponse(await syncBackendData());
          return;
        case 'AI_REQUEST':
          sendResponse(await runAiRequest(message.payload));
          return;
        case 'OPEN_SIDE_PANEL_WITH_TASK': {
          const openPromise = sender.tab?.windowId !== undefined ? chrome.sidePanel.open({ windowId: sender.tab.windowId }) : undefined;
          await setPendingAiTask({ task: message.task, text: message.text, ts: Date.now() });
          if (openPromise) await openPromise;
          else {
            const win = await chrome.windows.getLastFocused();
            if (win.id !== undefined) await chrome.sidePanel.open({ windowId: win.id });
          }
          sendResponse({ ok: true });
          return;
        }
        case 'FETCH_IMAGE_DATA_URL': {
          const raw = message.url ?? '';
          let parsed: URL;
          try {
            parsed = new URL(raw);
          } catch {
            sendResponse({ ok: false, error: 'URL ảnh không hợp lệ' });
            return;
          }
          if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
            sendResponse({ ok: false, error: 'Giao thức không được phép' });
            return;
          }
          if (/^(localhost|127\.|0\.0\.0\.0|\[::1\]|10\.|192\.168\.|169\.254\.)/i.test(parsed.hostname)) {
            sendResponse({ ok: false, error: 'Không cho phép tải ảnh từ địa chỉ nội bộ' });
            return;
          }
          const res = await fetch(parsed.toString(), { signal: AbortSignal.timeout(10_000) });
          if (!res.ok) throw new Error(`HTTP ${res.status}`);
          const mime = res.headers.get('content-type')?.split(';')[0]?.trim().toLowerCase() ?? '';
          if (!mime.startsWith('image/')) throw new Error('Phản hồi không phải tệp ảnh');
          const buf = new Uint8Array(await res.arrayBuffer());
          if (buf.byteLength > 8 * 1024 * 1024) throw new Error('Ảnh vượt quá 8MB');
          let bin = '';
          for (let i = 0; i < buf.length; i += 0x8000) {
            bin += String.fromCharCode(...buf.subarray(i, i + 0x8000));
          }
          sendResponse({ ok: true, dataUrl: `data:${mime};base64,${btoa(bin)}` });
          return;
        }
        case 'CONVERT_SAVE_IMAGE':
          await chrome.downloads.download({ url: message.dataUrl, filename: message.filename, saveAs: true });
          await notify('ShieldVN Lưu ảnh', `Đã tải xuống ${message.filename}`);
          sendResponse({ ok: true });
          return;
        case 'DEBUG_EVENT': {
          const { shieldvn_debug_events = [] } = (await chrome.storage.local.get('shieldvn_debug_events')) as {
            shieldvn_debug_events?: Array<{ ts: number; platform: string; event: string; detail: string }>;
          };
          const next = [{ ts: Date.now(), platform: message.platform, event: message.event, detail: message.detail }, ...shieldvn_debug_events].slice(0, 100);
          await chrome.storage.local.set({ shieldvn_debug_events: next });
          sendResponse({ ok: true });
          return;
        }
        case 'SOCIAL_GET_SESSIONS':
          sendResponse(await getSocialSessions(Boolean(message.force)));
          return;
        case 'FB_RESOLVE_IDS':
          sendResponse(await resolveFacebookIds(message.urls));
          return;
        case 'FB_FETCH_COLLECTION':
          sendResponse(await fetchFbCollection(message.kind, { postUrl: message.postUrl, groupId: message.groupId, maxPages: message.maxPages }));
          return;
        case 'FB_RUN_MUTATION':
          sendResponse(await runFbGraphqlMutation(message.operation, message.variables));
          return;
        case 'IG_FETCH_FOLLOW_DATA':
          sendResponse(await fetchIgFollowData(message.maxPages ?? 12));
          return;
        case 'IG_UNFOLLOW_USER':
          sendResponse(await unfollowIgUser(message.userId));
          return;
        case 'SOCIAL_EXTRACT_VIDEO':
          sendResponse(await extractSocialVideo(message.url));
          return;
        case 'DOWNLOAD_MEDIA_URL': {
          let parsed: URL;
          try {
            parsed = new URL(message.url);
          } catch {
            sendResponse({ ok: false, error: 'URL tải xuống không hợp lệ.' });
            return;
          }
          const h = parsed.hostname.toLowerCase();
          const allowedHost =
            h.endsWith('.fbcdn.net') ||
            h.endsWith('.cdninstagram.com') ||
            h === 'facebook.com' ||
            h.endsWith('.facebook.com') ||
            h === 'instagram.com' ||
            h.endsWith('.instagram.com');
          if (parsed.protocol !== 'https:' || !allowedHost) {
            sendResponse({ ok: false, error: 'Chỉ cho phép tải media HTTPS từ máy chủ Meta (fbcdn/cdninstagram/facebook/instagram).' });
            return;
          }
          const stripped = (message.filename || '')
            .replace(/[/\\:*?"<>|]+/g, '_')
            .replace(/^\.+/, '')
            .slice(0, 100)
            .trim();
          const safeName = stripped && /\.(mp4|webm|mov|jpg|jpeg|png|webp)$/i.test(stripped)
            ? stripped
            : `shieldvn-video-${Date.now()}.mp4`;
          await chrome.downloads.download({ url: parsed.toString(), filename: safeName, saveAs: true });
          sendResponse({ ok: true, filename: safeName });
          return;
        }
        default:
          sendResponse({ ok: false, error: 'Unknown message type' });
      }
    } catch (err) {
      sendResponse({ ok: false, error: err instanceof Error ? err.message : String(err) });
    }
  })();
  return true;
});
