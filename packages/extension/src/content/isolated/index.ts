import { detectPlatform, type ShieldSettings } from '@shieldvn/shared';
import {
  applyBrowserHelpers,
  applySavedBlurRules,
  convertAndSaveImage,
  runClickjackingGuard,
  runFakeLoginDetector,
  scanQrFromImageUrl,
  sendBg,
  startBlurPicker,
  startClipboardAndXssGuard,
  startInChatScamWatcher,
  startLinkScanner,
  startQuickReplies,
  triggerPinLock,
} from './features.js';
import {
  applyPlatformStyles,
  deepCollectSocialItems,
  extractSocialExport,
  extractVideoFromActiveTab,
  startGqlCaptureListener,
} from './platforms.js';

const platform = detectPlatform(location.href);

function pushConfigToMainWorld(s: ShieldSettings): void {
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

async function boot(): Promise<void> {
  if (platform === 'facebook' || platform === 'instagram') {
    startGqlCaptureListener();
  }

  let settings: ShieldSettings;
  try {
    settings = await sendBg<ShieldSettings>({ type: 'GET_SETTINGS' });
  } catch {
    return;
  }

  pushConfigToMainWorld(settings);
  applyPlatformStyles(platform, settings);
  applySavedBlurRules(settings);
  applyBrowserHelpers(settings);

  if (!settings.enabled) return;

  startLinkScanner(settings);
  runFakeLoginDetector(settings);
  runClickjackingGuard(settings);
  startClipboardAndXssGuard(settings);

  if (platform === 'facebook' || platform === 'zalo' || platform === 'instagram') {
    startQuickReplies(settings.quickReplies);
    if (platform === 'zalo') startInChatScamWatcher(settings);

    // Idle auto-lock if PIN lock enabled for this platform
    if (settings.pinLock.enabled && settings.pinLock.hash && settings.pinLock.platforms.includes(platform)) {
      let idleTimer: number | undefined;
      const resetIdle = () => {
        clearTimeout(idleTimer);
        idleTimer = window.setTimeout(() => triggerPinLock(settings), Math.max(1, settings.pinLock.idleMinutes) * 60_000);
      };
      ['mousemove', 'keydown', 'click'].forEach((ev) => window.addEventListener(ev, resetIdle, { passive: true }));
      resetIdle();
    }
  }

  // Forward MAIN world debug events to background when Debug Inspector is enabled
  window.addEventListener('shieldvn:debug', (e) => {
    const detail = (e as CustomEvent<{ platform: string; event: string; detail: string }>).detail;
    if (detail) {
      void sendBg({ type: 'DEBUG_EVENT', platform: detail.platform, event: detail.event, detail: detail.detail });
    }
  });

  // Live settings updates
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === 'local' && changes.shieldvn_settings?.newValue) {
      settings = changes.shieldvn_settings.newValue as ShieldSettings;
      pushConfigToMainWorld(settings);
      applyPlatformStyles(platform, settings);
      applySavedBlurRules(settings);
      applyBrowserHelpers(settings);
    }
  });

  chrome.runtime.onMessage.addListener((msg: { type: string; srcUrl?: string; format?: 'png' | 'jpeg' | 'webp'; action?: string; maxScrolls?: number }, _sender, sendResponse) => {
    if (msg.type === 'START_BLUR_PICKER') {
      startBlurPicker();
      sendResponse({ ok: true });
      return true;
    }
    if (msg.type === 'TRIGGER_LOCK') {
      triggerPinLock(settings);
      sendResponse({ ok: true });
      return true;
    }
    if (msg.type === 'BOSS_KEY_REFRESH') {
      void sendBg<ShieldSettings>({ type: 'GET_SETTINGS' }).then((s) => applyPlatformStyles(platform, s));
      sendResponse({ ok: true });
      return true;
    }
    if (msg.type === 'SCAN_QR_IMAGE' && msg.srcUrl) {
      void scanQrFromImageUrl(msg.srcUrl);
      sendResponse({ ok: true });
      return true;
    }
    if (msg.type === 'CONVERT_IMAGE' && msg.srcUrl && msg.format) {
      void convertAndSaveImage(msg.srcUrl, msg.format);
      sendResponse({ ok: true });
      return true;
    }
    if (msg.type === 'POWER_EXTRACT' && msg.action) {
      sendResponse(extractSocialExport(platform, msg.action));
      return true;
    }
    if (msg.type === 'POWER_DEEP_COLLECT' && msg.action) {
      void deepCollectSocialItems(msg.action, msg.maxScrolls ?? 20).then(sendResponse);
      return true;
    }
    if (msg.type === 'POWER_EXTRACT_VIDEO') {
      sendResponse(extractVideoFromActiveTab());
      return true;
    }
    if (msg.type === 'GET_PAGE_TEXT') {
      sendResponse({ text: (document.body?.innerText ?? '').slice(0, 6000), title: document.title, url: location.href });
      return true;
    }
    return false;
  });
}

void boot();
