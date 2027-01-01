import {
  analyzeDownloadRisk,
  detectPlatform,
  isValidHttpUrl,
  matchesDomainPattern,
  normalizeHostname,
  type AiChatRequest,
  type AiChatResponse,
  type ShieldSettings,
  type ThreatVerdict,
} from '@shieldvn/shared';
import { addActivityLog, putThreatDomains } from '../storage/db.js';
import { getSettings, incrementUsageMinute, isTempBypassed, setPendingAiTask, updateSettings } from '../storage/settings.js';
import { isFocusScheduleActive } from './dnrManager.js';
import { evaluateUrl, unshortenUrl } from './threatEngine.js';

export const ICON_URL = () => chrome.runtime.getURL('icons/icon-128.png');

export async function notify(title: string, message: string): Promise<void> {
  try {
    await chrome.notifications.create(`svn-${Date.now()}`, {
      type: 'basic',
      iconUrl: ICON_URL(),
      title,
      message,
    });
  } catch (err) {
    console.warn('[ShieldVN Notify]', err);
  }
}

export function buildWarningUrl(verdict: ThreatVerdict, reasonOverride?: string): string {
  const params = new URLSearchParams({
    url: verdict.url,
    host: verdict.hostname,
    score: String(verdict.score),
    layer: verdict.layer,
    reason: reasonOverride ?? verdict.reasons.join(' | '),
  });
  return chrome.runtime.getURL(`warning.html?${params.toString()}`);
}

export async function handleBeforeNavigate(details: chrome.webNavigation.WebNavigationParentedCallbackDetails): Promise<void> {
  if (details.frameId !== 0 || !isValidHttpUrl(details.url)) return;
  const settings = await getSettings();
  if (!settings.enabled) return;

  const host = normalizeHostname(details.url);
  if (!host || (await isTempBypassed(host))) return;

  // Focus Mode check
  if (isFocusScheduleActive(settings.focusSchedule) && settings.focusSchedule.domains.some((d) => matchesDomainPattern(host, d))) {
    const verdict: ThreatVerdict = {
      url: details.url,
      hostname: host,
      score: 60,
      level: 'suspicious',
      layer: 'custom_block',
      reasons: [`Đang trong khung giờ Tập trung (${settings.focusSchedule.startHHMM}–${settings.focusSchedule.endHHMM})`],
      checkedAt: Date.now(),
    };
    await addActivityLog({ platform: detectPlatform(host), action: 'focus_block', level: 'suspicious', target: host, detail: verdict.reasons[0]! });
    await chrome.tabs.update(details.tabId, { url: buildWarningUrl(verdict) });
    return;
  }

  // Threat Engine + Custom Blacklist
  const verdict = await evaluateUrl(details.url);
  if (verdict.level === 'malicious') {
    await addActivityLog({
      platform: detectPlatform(host),
      action: 'blocked',
      level: 'malicious',
      target: host,
      detail: verdict.reasons[0] ?? 'Phát hiện trang độc hại/lừa đảo',
      layer: verdict.layer,
    });
    await chrome.action.setBadgeText({ tabId: details.tabId, text: '!' });
    await chrome.action.setBadgeBackgroundColor({ tabId: details.tabId, color: '#ef4444' });
    await chrome.tabs.update(details.tabId, { url: buildWarningUrl(verdict) });
  } else if (verdict.level === 'suspicious') {
    await chrome.action.setBadgeText({ tabId: details.tabId, text: '?' });
    await chrome.action.setBadgeBackgroundColor({ tabId: details.tabId, color: '#f59e0b' });
  } else {
    await chrome.action.setBadgeText({ tabId: details.tabId, text: '' });
  }
}

export async function handleDownloadCreated(item: chrome.downloads.DownloadItem): Promise<void> {
  const settings = await getSettings();
  if (!settings.enabled || !settings.downloadGuard) return;
  let inferredName = item.filename;
  if (!inferredName && item.url) {
    try { inferredName = decodeURIComponent(new URL(item.url).pathname.split('/').pop() ?? ''); } catch { inferredName = item.url; }
  }
  const risk = analyzeDownloadRisk(inferredName || item.url, item.referrer || item.url);
  if (risk.level === 'safe') return;

  await addActivityLog({
    platform: detectPlatform(item.referrer || item.url),
    action: 'download_blocked',
    level: risk.level,
    target: inferredName || item.url,
    detail: risk.reasons.join(' | '),
  });

  if (risk.shouldPause) {
    try {
      await chrome.downloads.pause(item.id);
    } catch {
      // download may already have completed
    }
    await notify('ShieldVN chặn tải xuống nguy hiểm!', `${(inferredName || 'Tệp lạ').split(/[\\/]/).pop()} đã bị tạm dừng: ${risk.reasons[0] ?? 'Rủi ro cao'}`);
  } else {
    await notify('ShieldVN cảnh báo tệp tải xuống', risk.reasons[0] ?? 'Hãy kiểm tra kỹ trước khi mở tệp.');
  }
}

export async function registerContextMenus(): Promise<void> {
  await chrome.contextMenus.removeAll();
  const menus: chrome.contextMenus.CreateProperties[] = [
    { id: 'svn-scan-link', title: 'ShieldVN: Quét bảo mật liên kết', contexts: ['link'] },
    { id: 'svn-scan-qr', title: 'ShieldVN: Quét mã QR an toàn trong ảnh', contexts: ['image'] },
    { id: 'svn-save-png', title: 'ShieldVN: Lưu ảnh dạng PNG', contexts: ['image'] },
    { id: 'svn-save-jpg', title: 'ShieldVN: Lưu ảnh dạng JPEG', contexts: ['image'] },
    { id: 'svn-save-webp', title: 'ShieldVN: Lưu ảnh dạng WebP', contexts: ['image'] },
    { id: 'svn-ai-scam', title: 'ShieldVN AI: Kiểm tra dấu hiệu lừa đảo', contexts: ['selection'] },
    { id: 'svn-ai-summarize', title: 'ShieldVN AI: Tóm tắt / Dịch đoạn này', contexts: ['selection'] },
    { id: 'svn-toggle-block', title: 'ShieldVN: Chặn / Bỏ chặn domain này', contexts: ['page'] },
    { id: 'svn-blur-picker', title: 'ShieldVN: Chọn vùng làm mờ (Blur Element)', contexts: ['page'] },
    { id: 'svn-fb-shares', title: 'ShieldVN: Xem ai đã chia sẻ bài viết FB', contexts: ['page', 'link'], documentUrlPatterns: ['*://*.facebook.com/*'] },
  ];
  for (const m of menus) chrome.contextMenus.create(m);
}

export async function handleContextMenuClick(info: chrome.contextMenus.OnClickData, tab?: chrome.tabs.Tab): Promise<void> {
  if (info.menuItemId === 'svn-scan-link' && info.linkUrl) {
    const target = await unshortenUrl(info.linkUrl);
    const verdict = await evaluateUrl(target, { deep: true });
    await notify(
      `ShieldVN: ${verdict.level === 'safe' ? 'An toàn' : verdict.level === 'suspicious' ? 'Cảnh báo' : 'NGUY HIỂM'} (${verdict.score}/100)`,
      `${verdict.hostname}${verdict.reasons[0] ? ` — ${verdict.reasons[0]}` : ''}`,
    );
    return;
  }

  if (info.menuItemId === 'svn-scan-qr' && info.srcUrl && tab?.id) {
    try {
      await chrome.tabs.sendMessage(tab.id, { type: 'SCAN_QR_IMAGE', srcUrl: info.srcUrl });
    } catch {
      await notify('ShieldVN QR', 'Không thể quét ảnh trên trang này.');
    }
    return;
  }

  if (
    (info.menuItemId === 'svn-save-png' || info.menuItemId === 'svn-save-jpg' || info.menuItemId === 'svn-save-webp') &&
    info.srcUrl &&
    tab?.id
  ) {
    const format = info.menuItemId === 'svn-save-png' ? 'png' : info.menuItemId === 'svn-save-jpg' ? 'jpeg' : 'webp';
    try {
      await chrome.tabs.sendMessage(tab.id, { type: 'CONVERT_IMAGE', srcUrl: info.srcUrl, format });
    } catch {
      await notify('ShieldVN Lưu ảnh', 'Không thể chuyển đổi ảnh trên trang này (CORS hoặc tab hệ thống).');
    }
    return;
  }

  if ((info.menuItemId === 'svn-ai-scam' || info.menuItemId === 'svn-ai-summarize') && info.selectionText && tab?.windowId) {
    const task = info.menuItemId === 'svn-ai-scam' ? 'scam_check' : 'summarize';
    // Trigger sidePanel.open synchronously in the user gesture turn before awaiting storage write.
    const openPromise = chrome.sidePanel.open({ windowId: tab.windowId });
    await setPendingAiTask({ task, text: info.selectionText, ts: Date.now() });
    try {
      await openPromise;
    } catch {
      await notify('ShieldVN AI', 'Mở Side Panel ShieldVN từ Popup để xem kết quả.');
    }
    return;
  }

  if (info.menuItemId === 'svn-toggle-block' && tab?.url) {
    const host = normalizeHostname(tab.url);
    if (!host) return;
    const settings = await getSettings();
    const exists = settings.customBlacklist.includes(host);
    const next = exists ? settings.customBlacklist.filter((d) => d !== host) : [...settings.customBlacklist, host];
    await updateSettings({ customBlacklist: next });
    await notify('ShieldVN Blocker', exists ? `Đã bỏ chặn ${host}` : `Đã thêm ${host} vào danh sách chặn`);
    return;
  }

  if (info.menuItemId === 'svn-blur-picker' && tab?.id) {
    try {
      await chrome.tabs.sendMessage(tab.id, { type: 'START_BLUR_PICKER' });
    } catch {
      await notify('ShieldVN Blur', 'Không thể chạy trên trang hệ thống này.');
    }
    return;
  }

  if (info.menuItemId === 'svn-fb-shares' && tab?.url) {
    const raw = info.linkUrl || tab.url;
    const m = raw.match(/(?:story_fbid=|\/posts\/|\/videos\/|\/permalink\/)(\d{8,})/);
    if (m?.[1]) {
      await chrome.tabs.create({ url: `https://www.facebook.com/shares/view/?id=${m[1]}` });
    } else {
      await notify('ShieldVN FB', 'Không tìm thấy ID bài viết từ liên kết này.');
    }
  }
}

export async function runUsageTick(): Promise<void> {
  const settings = await getSettings();
  if (!settings.enabled) return;
  const [tab] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
  if (!tab?.url || !isValidHttpUrl(tab.url)) return;

  const host = normalizeHostname(tab.url);
  let siteKey = '';
  if (host.includes('facebook.com') || host.includes('messenger.com')) siteKey = 'facebook';
  else if (host.includes('zalo.me')) siteKey = 'zalo';
  else if (host.includes('instagram.com')) siteKey = 'instagram';
  else if (host.includes('tiktok.com')) siteKey = 'tiktok';
  else if (host.includes('youtube.com')) siteKey = 'youtube';

  if (siteKey) {
    const stats = await incrementUsageMinute(siteKey);
    const limit = settings.usageLimitsMinutes[siteKey] ?? 0;
    const used = stats.minutes[siteKey] ?? 0;
    if (limit > 0 && used > limit && tab.id) {
      const verdict: ThreatVerdict = {
        url: tab.url,
        hostname: host,
        score: 50,
        level: 'suspicious',
        layer: 'custom_block',
        reasons: [`Đã vượt hạn mức sử dụng ${siteKey} hôm nay (${used}/${limit} phút)`],
        checkedAt: Date.now(),
      };
      await chrome.tabs.update(tab.id, { url: buildWarningUrl(verdict) });
    }
  }

  // Domain-based Extension Profiles (only if optional permission granted)
  if (settings.extensionProfiles.length > 0) {
    const hasPerm = await chrome.permissions.contains({ permissions: ['management'] });
    if (hasPerm) {
      for (const profile of settings.extensionProfiles) {
        if (profile.domains.some((d) => matchesDomainPattern(host, d))) {
          for (const id of profile.enableIds) {
            try { await chrome.management.setEnabled(id, true); } catch { /* ignore */ }
          }
          for (const id of profile.disableIds) {
            if (id !== chrome.runtime.id) {
              try { await chrome.management.setEnabled(id, false); } catch { /* ignore */ }
            }
          }
          break;
        }
      }
    }
  }
}

export async function syncBackendData(): Promise<{ ok: boolean; syncedDomains: number; error?: string }> {
  const settings = await getSettings();
  if (!settings.backendEnabled || !settings.backendUrl) {
    return { ok: false, syncedDomains: 0, error: 'Backend chưa được bật trong cài đặt.' };
  }
  const base = settings.backendUrl.replace(/\/+$/, '');
  try {
    let since = settings.lastFeedSyncAt || 0;
    let total = 0;
    for (let page = 0; page < 5; page++) {
      const res = await fetch(`${base}/api/v1/feeds/delta?since=${since}&limit=1000`, { signal: AbortSignal.timeout(10_000) });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = (await res.json()) as {
        items: Array<{ domain: string; category: string; severity: number; source: string; updated_at: number }>;
        nextSince: number;
        hasMore: boolean;
      };
      await putThreatDomains(
        data.items.map((x) => ({
          domain: x.domain,
          category: x.category,
          severity: x.severity,
          source: x.source,
          updatedAt: x.updated_at,
        })),
      );
      total += data.items.length;
      since = data.nextSince;
      if (!data.hasMore) break;
    }

    const rulesRes = await fetch(`${base}/api/v1/rules/platforms`, { signal: AbortSignal.timeout(6_000) });
    const patch: Partial<ShieldSettings> = { lastFeedSyncAt: since };
    if (rulesRes.ok) {
      patch.platformRules = (await rulesRes.json()) as ShieldSettings['platformRules'];
    }
    await updateSettings(patch);
    return { ok: true, syncedDomains: total };
  } catch (err) {
    return { ok: false, syncedDomains: 0, error: err instanceof Error ? err.message : String(err) };
  }
}

const TASK_PROMPTS: Record<AiChatRequest['task'], string> = {
  scam_check: 'Phân tích đoạn tin nhắn/link sau có dấu hiệu lừa đảo (giả công an/VNeID, việc nhẹ lương cao, chiếm OTP, vay nóng, mượn tiền gấp) không. Nêu mức rủi ro (Thấp/Trung bình/Cao), dấu hiệu cụ thể, và khuyến nghị ngắn gọn:',
  summarize: 'Tóm tắt súc tích các ý chính bằng tiếng Việt:',
  translate: 'Dịch tự nhiên sang tiếng Việt (hoặc sang tiếng Anh nếu nội dung đã là tiếng Việt):',
  reply: 'Gợi ý 3 cách trả lời ngắn gọn (Lịch sự / Thân thiện / Từ chối khéo) cho tin nhắn sau:',
  group_mod: 'Đánh giá bài đăng Group Facebook này có phải spam/lừa đảo/vi phạm không. Trả về: Quyết định (Duyệt/Từ chối/Xem lại) + lý do ngắn:',
  chat: '',
};

export async function runAiRequest(req: AiChatRequest): Promise<AiChatResponse> {
  const settings = await getSettings();
  const configured = settings.aiProviders.filter((p) => p.provider === 'ollama' || p.apiKey.trim().length > 0);
  if (configured.length === 0) {
    return { ok: false, error: 'Chưa cấu hình API Key AI (Gemini / OpenAI / Claude) hoặc Ollama trong Dashboard.' };
  }
  const userPrompt = [TASK_PROMPTS[req.task], req.context ? `Ngữ cảnh: ${req.context}` : '', req.text].filter(Boolean).join('\n\n');
  let lastError = 'Không thể gọi nhà cung cấp AI nào.';

  for (const cfg of configured) {
    try {
      if (cfg.provider === 'gemini') {
        const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(cfg.model)}:generateContent?key=${encodeURIComponent(cfg.apiKey)}`;
        const res = await fetch(url, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({
            system_instruction: { parts: [{ text: settings.aiSystemPrompt }] },
            contents: [{ parts: [{ text: userPrompt }] }],
          }),
          signal: AbortSignal.timeout(25_000),
        });
        if (!res.ok) throw new Error(`Gemini HTTP ${res.status}`);
        const json = (await res.json()) as { candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }> };
        const text = json.candidates?.[0]?.content?.parts?.[0]?.text;
        if (text) return { ok: true, provider: 'gemini', model: cfg.model, text };
      } else if (cfg.provider === 'openai') {
        const base = (cfg.baseUrl || 'https://api.openai.com/v1').replace(/\/+$/, '');
        const res = await fetch(`${base}/chat/completions`, {
          method: 'POST',
          headers: { 'content-type': 'application/json', Authorization: `Bearer ${cfg.apiKey}` },
          body: JSON.stringify({
            model: cfg.model,
            messages: [
              { role: 'system', content: settings.aiSystemPrompt },
              { role: 'user', content: userPrompt },
            ],
          }),
          signal: AbortSignal.timeout(25_000),
        });
        if (!res.ok) throw new Error(`OpenAI HTTP ${res.status}`);
        const json = (await res.json()) as { choices?: Array<{ message?: { content?: string } }> };
        const text = json.choices?.[0]?.message?.content;
        if (text) return { ok: true, provider: 'openai', model: cfg.model, text };
      } else if (cfg.provider === 'claude') {
        const res = await fetch('https://api.anthropic.com/v1/messages', {
          method: 'POST',
          headers: {
            'content-type': 'application/json',
            'x-api-key': cfg.apiKey,
            'anthropic-version': '2023-06-01',
            'anthropic-dangerous-direct-browser-access': 'true',
          },
          body: JSON.stringify({
            model: cfg.model,
            max_tokens: 1024,
            system: settings.aiSystemPrompt,
            messages: [{ role: 'user', content: userPrompt }],
          }),
          signal: AbortSignal.timeout(25_000),
        });
        if (!res.ok) throw new Error(`Claude HTTP ${res.status}`);
        const json = (await res.json()) as { content?: Array<{ text?: string }> };
        const text = json.content?.[0]?.text;
        if (text) return { ok: true, provider: 'claude', model: cfg.model, text };
      } else if (cfg.provider === 'ollama') {
        const base = (cfg.baseUrl || 'http://127.0.0.1:11434').replace(/\/+$/, '');
        const res = await fetch(`${base}/api/generate`, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ model: cfg.model, system: settings.aiSystemPrompt, prompt: userPrompt, stream: false }),
          signal: AbortSignal.timeout(25_000),
        });
        if (!res.ok) throw new Error(`Ollama HTTP ${res.status}`);
        const json = (await res.json()) as { response?: string };
        if (json.response) return { ok: true, provider: 'ollama', model: cfg.model, text: json.response };
      }
    } catch (err) {
      lastError = err instanceof Error ? err.message : String(err);
    }
  }
  return { ok: false, error: lastError };
}
