import jsQR from 'jsqr';
import {
  analyzeMessageScamText,
  detectPlatform,
  isOfficialWhitelisted,
  matchesDomainPattern,
  normalizeHostname,
  unwrapRedirectUrl,
  verifyPin,
  type QuickReply,
  type ShieldSettings,
  type ThreatVerdict,
} from '@shieldvn/shared';
import { showConfirmModal, showFloatingMenu, showPinLockOverlay, showToast, showTopBanner } from './shadowHost.js';

const RICKROLL_IDS = ['dQw4w9WgXcQ', 'oHg5SJYRHA0', 'iik25wqIuFo'];
const scannedLinks = new WeakSet<HTMLAnchorElement>();

export function buildCssSelector(el: Element): string {
  if (el.id) return `#${CSS.escape(el.id)}`;
  const tag = el.tagName.toLowerCase();
  const cls = Array.from(el.classList).slice(0, 2).filter((c) => /^[a-zA-Z_-][a-zA-Z0-9_-]*$/.test(c));
  return cls.length > 0 ? `${tag}.${cls.join('.')}` : tag;
}

export async function sendBg<T = unknown>(msg: Record<string, unknown>): Promise<T> {
  return (await chrome.runtime.sendMessage(msg)) as T;
}

// 1. In-chat / feed link scanner + redirect unwrap + safety badges + click guard
export function startLinkScanner(settings: ShieldSettings): void {
  if (!settings.enabled || !settings.scanInChatLinks) return;
  const platform = detectPlatform(location.href);

  const scanBatch = async () => {
    const anchors = Array.from(document.querySelectorAll<HTMLAnchorElement>('a[href^="http"]')).filter((a) => !scannedLinks.has(a));
    if (anchors.length === 0) return;

    const candidates = anchors.slice(0, 40);
    const urlsToCheck: string[] = [];
    const mapped = new Map<HTMLAnchorElement, string>();

    for (const a of candidates) {
      scannedLinks.add(a);
      const unwrapped = unwrapRedirectUrl(a.href);
      const host = normalizeHostname(unwrapped);
      if (!host || host === normalizeHostname(location.href)) continue;
      if (settings.antiRickRoll && RICKROLL_IDS.some((id) => unwrapped.includes(id))) {
        attachBadge(a, {
          url: unwrapped,
          hostname: host,
          score: 70,
          level: 'suspicious',
          layer: 'heuristic',
          reasons: ['Cảnh báo Anti Rick-Roll: liên kết dẫn đến video troll kinh điển!'],
          checkedAt: Date.now(),
        }, platform);
        continue;
      }
      mapped.set(a, unwrapped);
      urlsToCheck.push(unwrapped);
    }

    if (urlsToCheck.length === 0) return;
    const unique = Array.from(new Set(urlsToCheck));
    const verdicts = await sendBg<Record<string, ThreatVerdict>>({ type: 'CHECK_URLS_BATCH', urls: unique }).catch(() => null);
    if (!verdicts) return;

    requestAnimationFrame(() => {
      for (const [a, url] of mapped.entries()) {
        const v = verdicts[url];
        if (!v) continue;
        if (platform !== 'web' || v.level !== 'safe') {
          attachBadge(a, v, platform);
        }
      }
    });
  };

  const attachBadge = (a: HTMLAnchorElement, v: ThreatVerdict, plat: string) => {
    if (a.dataset.svnBadged) return;
    a.dataset.svnBadged = '1';
    const badge = document.createElement('span');
    badge.textContent = v.level === 'malicious' ? ' 🔴' : v.level === 'suspicious' ? ' 🟡' : ' 🟢';
    badge.title = v.reasons.length > 0 ? `ShieldVN (${v.score}/100): ${v.reasons.join(' • ')}` : `ShieldVN: An toàn (${v.hostname})`;
    badge.style.cssText = 'font-size:11px;cursor:help;user-select:none;';
    a.appendChild(badge);

    if (v.level !== 'safe') {
      a.addEventListener(
        'click',
        (ev) => {
          ev.preventDefault();
          ev.stopPropagation();
          showConfirmModal({
            title: v.level === 'malicious' ? '🚨 ShieldVN chặn liên kết nguy hiểm' : '⚠️ ShieldVN cảnh báo liên kết',
            lines: [
              `Đích đến: ${v.url}`,
              `Điểm rủi ro: ${v.score}/100 (${v.layer})`,
              ...(v.reasons.length > 0 ? v.reasons : ['Nên kiểm tra kỹ trước khi truy cập.']),
            ],
            onConfirm: () => {
              if (/^https?:\/\//i.test(v.url)) window.open(v.url, '_blank', 'noopener,noreferrer');
            },
            onReport: () => {
              void sendBg({
                type: 'SUBMIT_REPORT',
                url: v.url,
                platform: plat,
                category: v.category ?? 'phishing',
                note: 'Báo cáo từ link badge trong trang',
              }).then(() => showToast('Đã gửi báo cáo liên kết đáng ngờ!'));
            },
          });
        },
        true,
      );
    }
  };

  let timer: number | undefined;
  const schedule = () => {
    clearTimeout(timer);
    timer = window.setTimeout(() => void scanBatch(), 450);
  };
  schedule();
  const obs = new MutationObserver(schedule);
  obs.observe(document.body, { childList: true, subtree: true });
}

// 2. Fake Login Page Detector
export function runFakeLoginDetector(settings: ShieldSettings): void {
  if (!settings.enabled || !settings.fakeLoginDetector) return;
  const host = normalizeHostname(location.href);
  if (isOfficialWhitelisted(host)) return;

  const hasPassword = document.querySelector('input[type="password"]');
  if (!hasPassword) return;
  const text = (document.body?.innerText ?? '').toLowerCase();
  const checks: Array<[string, RegExp]> = [
    ['Facebook', /facebook|meta\s+checkpoint|đăng\s*nhập\s*facebook/],
    ['Zalo', /đăng\s*nhập\s*zalo|zalo\s*web|quét\s*mã\s*qr\s*zalo/],
    ['Instagram', /instagram|đăng\s*nhập\s*instagram/],
    ['Ngân hàng / VNeID', /vietcombank|vcb\s*digibank|techcombank|mbbank|vneid|dinh\s*danh\s*muc\s*2/],
  ];
  for (const [brand, re] of checks) {
    if (re.test(text)) {
      showTopBanner(
        `🚨 CẢNH BÁO GIẢ MẠO: Trang "${host}" có form mật khẩu giống ${brand} nhưng KHÔNG phải tên miền chính chủ!`,
        'Báo cáo lừa đảo',
        () => {
          void sendBg({ type: 'SUBMIT_REPORT', url: location.href, platform: 'web', category: 'fake_login', note: `Nghi giả mạo trang đăng nhập ${brand}` });
          showToast('Đã báo cáo trang đăng nhập giả mạo!');
        },
      );
      void sendBg({
        type: 'LOG_EVENT',
        entry: { platform: 'web', action: 'fake_login', level: 'malicious', target: host, detail: `Phát hiện form mật khẩu nghi giả ${brand}` },
      });
      break;
    }
  }
}

// 3. Clickjacking guard (detect transparent overlay iframes)
export function runClickjackingGuard(settings: ShieldSettings): void {
  if (!settings.enabled || !settings.clickjackingGuard) return;
  const iframes = document.querySelectorAll<HTMLIFrameElement>('iframe');
  for (const f of iframes) {
    const style = getComputedStyle(f);
    const rect = f.getBoundingClientRect();
    const opacity = parseFloat(style.opacity || '1');
    if (opacity < 0.15 && rect.width > 200 && rect.height > 150 && (style.position === 'fixed' || style.position === 'absolute')) {
      f.style.pointerEvents = 'none';
      showToast('ShieldVN đã vô hiệu hóa khung ẩn nghi ngờ Clickjacking.', 'warn');
    }
  }
}

// 4. Clipboard hijack & secret token leak + Anti-Self-XSS guard
export function startClipboardAndXssGuard(settings: ShieldSettings): void {
  if (!settings.enabled) return;
  const host = normalizeHostname(location.href);
  if (settings.clipboardGuard) {
    document.addEventListener(
      'paste',
      (ev) => {
        if (isOfficialWhitelisted(host)) return;
        const pasted = ev.clipboardData?.getData('text') ?? '';
        if (/(?:c_user=\d+|xs=[^;]{10,}|zpw_sek=|sessionid=[^;]{10,}|AIza[0-9A-Za-z_-]{30,}|sk-[a-zA-Z0-9]{20,})/i.test(pasted)) {
          showToast('⚠️ ShieldVN: Bạn vừa dán chuỗi có vẻ là Cookie/Token/API Key vào trang ngoài!', 'danger', 7000);
          void sendBg({
            type: 'LOG_EVENT',
            entry: { platform: detectPlatform(location.href), action: 'clipboard_warn', level: 'malicious', target: host, detail: 'Cảnh báo dán cookie/token nhạy cảm' },
          });
        }
      },
      true,
    );
  }
  if (settings.antiSelfXss && !isOfficialWhitelisted(host)) {
    const txt = (document.body?.innerText ?? '').toLowerCase();
    if (/f12.*console|dán\s*mã\s*vào\s*console|paste\s*this\s*into\s*(devtools|console)/i.test(txt)) {
      showTopBanner('⚠️ CẢNH BÁO SELF-XSS: Trang này có nội dung dụ dán mã vào Console trình duyệt — có thể làm mất tài khoản!');
    }
  }
}

async function loadImageViaCanvas(srcUrl: string): Promise<HTMLCanvasElement> {
  const tryLoad = (url: string, withCors: boolean) =>
    new Promise<HTMLImageElement>((resolve, reject) => {
      const img = new Image();
      if (withCors) img.crossOrigin = 'anonymous';
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error('Không tải được ảnh'));
      img.src = url;
    });

  let img: HTMLImageElement;
  try {
    img = await tryLoad(srcUrl, true);
  } catch {
    const fetched = await sendBg<{ ok: boolean; dataUrl?: string; error?: string }>({ type: 'FETCH_IMAGE_DATA_URL', url: srcUrl });
    if (!fetched?.ok || !fetched.dataUrl) throw new Error(fetched?.error || 'CORS hoặc lỗi tải ảnh');
    img = await tryLoad(fetched.dataUrl, false);
  }
  const canvas = document.createElement('canvas');
  canvas.width = img.naturalWidth;
  canvas.height = img.naturalHeight;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas unavailable');
  ctx.drawImage(img, 0, 0);
  return canvas;
}

// 5. Safe QR Image Scanner
export async function scanQrFromImageUrl(srcUrl: string): Promise<void> {
  try {
    const canvas = await loadImageViaCanvas(srcUrl);
    const ctx = canvas.getContext('2d')!;
    const data = ctx.getImageData(0, 0, canvas.width, canvas.height);
    const qr = jsQR(data.data, data.width, data.height);
    if (!qr?.data) {
      showToast('Không phát hiện mã QR trong ảnh này.', 'warn');
      return;
    }
    const val = qr.data.trim();
    if (/^https?:\/\//i.test(val)) {
      const verdict = await sendBg<ThreatVerdict>({ type: 'CHECK_URL', url: val, deep: true });
      await sendBg({
        type: 'LOG_EVENT',
        entry: { platform: detectPlatform(location.href), action: 'qr_scan', level: verdict.level, target: val, detail: `QR score ${verdict.score}/100` },
      });
      showConfirmModal({
        title: verdict.level === 'safe' ? '✅ Mã QR An Toàn' : '🚨 Mã QR Có Rủi Ro!',
        lines: [`Nội dung QR: ${val}`, `Đánh giá: ${verdict.score}/100 (${verdict.layer})`, ...verdict.reasons],
        confirmLabel: 'Mở liên kết',
        onConfirm: () => {
          if (/^https?:\/\//i.test(val)) window.open(val, '_blank', 'noopener,noreferrer');
        },
      });
    } else {
      showToast(`Nội dung QR: ${val.slice(0, 120)}`, 'safe', 7000);
    }
  } catch (err) {
    showToast(`Không thể quét QR (${err instanceof Error ? err.message : 'lỗi tải ảnh'}).`, 'warn');
  }
}

// 6. Convert & Save Image As PNG/JPEG/WebP
export async function convertAndSaveImage(srcUrl: string, format: 'png' | 'jpeg' | 'webp'): Promise<void> {
  try {
    const canvas = await loadImageViaCanvas(srcUrl);
    const dataUrl = canvas.toDataURL(`image/${format}`, 0.92);
    await sendBg({ type: 'CONVERT_SAVE_IMAGE', dataUrl, filename: `shieldvn-image-${Date.now()}.${format === 'jpeg' ? 'jpg' : format}` });
    showToast(`Đã chuyển đổi sang ${format.toUpperCase()}!`);
  } catch (err) {
    showToast(`Lỗi lưu ảnh: ${err instanceof Error ? err.message : 'CORS'}`, 'warn');
  }
}

// 7. Blur Element Picker + persisted domain rules
export function applySavedBlurRules(settings: ShieldSettings): void {
  const host = normalizeHostname(location.href);
  const styleId = 'shieldvn-blur-style';
  const rule = settings.blurRules.find((r) => matchesDomainPattern(host, r.domain));
  if (!settings.enabled || !rule || rule.selectors.length === 0) {
    document.getElementById(styleId)?.remove();
    return;
  }
  let st = document.getElementById(styleId) as HTMLStyleElement | null;
  if (!st) {
    st = document.createElement('style');
    st.id = styleId;
    document.head.appendChild(st);
  }
  st.textContent = `${rule.selectors.join(', ')} { filter: blur(10px) !important; transition: filter .15s; }`;
}

export function startBlurPicker(): void {
  showToast('Click vào phần tử muốn làm mờ (nhấn ESC để thoát).', 'safe', 5000);
  let lastEl: HTMLElement | null = null;
  const clearOutline = () => {
    if (lastEl) lastEl.style.outline = '';
    lastEl = null;
  };
  const onMove = (e: MouseEvent) => {
    clearOutline();
    const target = e.target as HTMLElement | null;
    if (target && target.id !== 'shieldvn-shadow-host') {
      lastEl = target;
      target.style.outline = '2px dashed #10b981';
    }
  };
  const onKey = (e: KeyboardEvent) => {
    if (e.key === 'Escape') cleanup();
  };
  const onClick = (e: MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    const target = e.target as HTMLElement | null;
    cleanup();
    if (!target || target.id === 'shieldvn-shadow-host') return;
    target.style.filter = 'blur(10px)';
    const sel = buildCssSelector(target);
    const host = normalizeHostname(location.href);
    void sendBg<ShieldSettings>({ type: 'GET_SETTINGS' }).then((s) => {
      const existing = s.blurRules.find((r) => r.domain === host);
      const nextRules = existing
        ? s.blurRules.map((r) => (r.domain === host ? { ...r, selectors: Array.from(new Set([...r.selectors, sel])) } : r))
        : [...s.blurRules, { domain: host, selectors: [sel] }];
      void sendBg({ type: 'UPDATE_SETTINGS', patch: { blurRules: nextRules } });
    });
    showToast(`Đã làm mờ "${sel}" trên ${host}`);
  };
  const cleanup = () => {
    clearOutline();
    document.removeEventListener('mousemove', onMove, true);
    document.removeEventListener('click', onClick, true);
    document.removeEventListener('keydown', onKey, true);
  };
  document.addEventListener('mousemove', onMove, true);
  document.addEventListener('click', onClick, true);
  document.addEventListener('keydown', onKey, true);
}

// 8. Quick Replies slash menu across Zalo Web, Messenger, IG DM
export function startQuickReplies(quickReplies: QuickReply[]): void {
  if (quickReplies.length === 0) return;
  let closeMenu: (() => void) | null = null;
  document.addEventListener('input', (e) => {
    const target = e.target as HTMLElement | null;
    if (!target) return;
    const isInput = target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement;
    const isEditable = target.isContentEditable;
    if (!isInput && !isEditable) return;
    const val = isInput ? target.value : target.innerText;
    const m = val.match(/(\/[a-zA-Z0-9_-]*)$/);
    if (!m?.[1]) {
      closeMenu?.();
      closeMenu = null;
      return;
    }
    const query = m[1].toLowerCase();
    const matches = quickReplies.filter((r) => r.shortcut.toLowerCase().startsWith(query));
    if (matches.length === 0) {
      closeMenu?.();
      closeMenu = null;
      return;
    }
    const rect = target.getBoundingClientRect();
    closeMenu = showFloatingMenu(
      rect.left,
      Math.max(10, rect.top - 120),
      matches.map((r) => ({
        label: `${r.shortcut} — ${r.title}`,
        onSelect: () => {
          if (isInput) {
            target.value = val.slice(0, val.length - query.length) + r.body;
            target.dispatchEvent(new Event('input', { bubbles: true }));
          } else {
            document.execCommand('delete', false);
            document.execCommand('insertText', false, r.body);
          }
          closeMenu = null;
        },
      })),
    );
  });
}

// 9. Eye Care, Unlock Right-Click, JSON Prettifier
let unlockRightClickActive = false;
let unlockListenersBound = false;

export function applyBrowserHelpers(settings: ShieldSettings): void {
  // Eye Care warm filter
  const eyeId = 'shieldvn-eyecare';
  document.getElementById(eyeId)?.remove();
  if (settings.enabled && settings.eyeCare.enabled && settings.eyeCare.warmth > 0) {
    const overlay = document.createElement('div');
    overlay.id = eyeId;
    const alpha = Math.min(0.45, (settings.eyeCare.warmth / 100) * 0.45);
    overlay.style.cssText = `position:fixed;inset:0;pointer-events:none;z-index:2147483645;background:rgba(255,165,60,${alpha});mix-blend-mode:multiply;`;
    document.documentElement.appendChild(overlay);
  }

  // Unlock Right-Click & Copy (live toggleable)
  const host = normalizeHostname(location.href);
  unlockRightClickActive = settings.enabled && settings.unlockRightClick && !settings.unlockRightClickSkipDomains.some((d) => matchesDomainPattern(host, d));
  if (unlockRightClickActive && !unlockListenersBound) {
    unlockListenersBound = true;
    const allow = (e: Event) => {
      if (unlockRightClickActive) e.stopPropagation();
    };
    ['contextmenu', 'copy', 'cut', 'selectstart'].forEach((ev) => document.addEventListener(ev, allow, true));
  }

  // JSON Prettifier
  if (settings.enabled && settings.jsonPrettifier && document.contentType === 'application/json') {
    const pre = document.querySelector('pre');
    if (pre && !pre.dataset.svnPretty) {
      pre.dataset.svnPretty = '1';
      try {
        const parsed = JSON.parse(pre.textContent ?? '');
        pre.textContent = JSON.stringify(parsed, null, 2);
        pre.style.cssText = 'background:#0f172a;color:#34d399;padding:20px;font-size:13px;line-height:1.5;margin:0;min-height:100vh;white-space:pre-wrap;';
      } catch {
        // invalid JSON
      }
    }
  }
}

// 10. Social Tab PIN Lock
export function triggerPinLock(settings: ShieldSettings): void {
  if (!settings.pinLock.enabled || !settings.pinLock.hash) return;
  showPinLockOverlay((pin) => verifyPin(pin, settings.pinLock.salt, settings.pinLock.hash));
}

export function startInChatScamWatcher(settings: ShieldSettings): void {
  if (!settings.enabled || !settings.zalo.inChatScamAlert) return;
  const warned = new WeakSet<Element>();
  let timer: number | undefined;
  const run = () => {
    const bubbles = document.querySelectorAll('div, span');
    let checked = 0;
    for (const el of bubbles) {
      if (checked > 120) break;
      if (warned.has(el) || el.children.length > 1) continue;
      const text = (el.textContent ?? '').trim();
      if (text.length < 25 || text.length > 600) continue;
      checked++;
      const res = analyzeMessageScamText(text);
      if (res.level !== 'safe') {
        warned.add(el);
        const tag = document.createElement('button');
        tag.type = 'button';
        tag.textContent = `⚠ Nghi lừa đảo (${res.score}%) — Hỏi AI`;
        tag.style.cssText = 'display:inline-block;margin-left:6px;padding:2px 6px;font-size:11px;border-radius:4px;border:1px solid #ef4444;background:#450a0a;color:#fecaca;cursor:pointer;';
        tag.addEventListener('click', (e) => {
          e.stopPropagation();
          void sendBg({ type: 'OPEN_SIDE_PANEL_WITH_TASK', task: 'scam_check', text });
        });
        el.appendChild(tag);
      }
    }
  };
  const obs = new MutationObserver(() => {
    clearTimeout(timer);
    timer = window.setTimeout(run, 800);
  });
  obs.observe(document.body, { childList: true, subtree: true });
}
