import type { FbCollectionKind, PlatformId, ShieldSettings, SocialItem, VideoExtractResult } from '@shieldvn/shared';
import {
  extractFbSessionFromHtml,
  extractIgVideoFromApiJson,
  extractRelayCollection,
  extractRelayJsonBlocks,
  extractVideoMediaFromHtml,
  parseFbJsonChunks,
} from '../../background/socialParsers.js';
import { showToast } from './shadowHost.js';

function setStyleTag(id: string, css: string): void {
  let el = document.getElementById(id) as HTMLStyleElement | null;
  if (!css) {
    el?.remove();
    return;
  }
  if (!el) {
    el = document.createElement('style');
    el.id = id;
    document.head.appendChild(el);
  }
  el.textContent = css;
}

export function applyPlatformStyles(platform: PlatformId, settings: ShieldSettings): void {
  const parts: string[] = [];

  if (settings.enabled && platform === 'facebook') {
    if (settings.facebook.bossKeyBlur) {
      parts.push(`
        [role="main"] img, [role="navigation"] span, [aria-label*="Chats"] span, [aria-label*="Đoạn chat"] span,
        [data-pagelet*="ChatTab"] div { filter: blur(6px) !important; transition: filter .15s; }
        [role="main"] img:hover, [role="navigation"] span:hover, [aria-label*="Chats"] span:hover,
        [aria-label*="Đoạn chat"] span:hover { filter: none !important; }
      `);
    }
    if (settings.facebook.hideReels) {
      parts.push('a[href*="/reel/"], [aria-label*="Reels"], [data-pagelet*="Reels"] { display: none !important; }');
    }
    if (settings.facebook.hidePymk) {
      parts.push('[aria-label*="People You May Know"], [aria-label*="Những người bạn có thể biết"] { display: none !important; }');
    }
    // Hide Sponsored / Suggested feed cards via lightweight text inspection
    if (settings.facebook.hideSponsored || settings.facebook.hideSuggested) {
      hideFbFeedCards(settings.facebook.hideSponsored, settings.facebook.hideSuggested);
    }
  }

  if (settings.enabled && platform === 'zalo') {
    if (settings.zalo.bossKeyBlur) {
      parts.push(`
        .conv-item, .chat-message, .msg-item, #messageViewContainer img, .conv-dbname, .conv-message {
          filter: blur(7px) !important; transition: filter .15s;
        }
        .conv-item:hover, .chat-message:hover, .msg-item:hover, #messageViewContainer img:hover {
          filter: none !important;
        }
      `);
    }
  }

  if (settings.enabled && platform === 'instagram') {
    if (settings.instagram.bossKeyBlur) {
      parts.push(`
        main img, main video, [role="dialog"] img, [aria-label*="Direct"] span {
          filter: blur(7px) !important; transition: filter .15s;
        }
        main img:hover, main video:hover, [aria-label*="Direct"] span:hover { filter: none !important; }
      `);
    }
    if (settings.instagram.removeImageOverlay) {
      parts.push('._aagw { display: none !important; pointer-events: none !important; }');
    }
    if (settings.instagram.hideReels) {
      parts.push('a[href="/reels/"], a[href*="/reel/"] { display: none !important; }');
    }
  }

  setStyleTag('shieldvn-platform-style', parts.join('\n'));
}

let fbObsStarted = false;
function hideFbFeedCards(hideSponsored: boolean, hideSuggested: boolean): void {
  if (fbObsStarted) return;
  fbObsStarted = true;
  let timer: number | undefined;
  const sweep = () => {
    const articles = document.querySelectorAll<HTMLElement>('[role="feed"] [role="article"]');
    for (const art of articles) {
      if (art.dataset.svnChecked) continue;
      art.dataset.svnChecked = '1';
      const txt = art.innerText.slice(0, 320);
      if (hideSponsored && /\b(Sponsored|Được tài trợ)\b/.test(txt)) {
        art.style.display = 'none';
      } else if (hideSuggested && /\b(Suggested for you|Gợi ý cho bạn)\b/.test(txt)) {
        art.style.display = 'none';
      }
    }
  };
  sweep();
  new MutationObserver(() => {
    clearTimeout(timer);
    timer = window.setTimeout(sweep, 600);
  }).observe(document.body, { childList: true, subtree: true });
}

// Extract visible snapshot / export data from active social tab for Power Suite
export function extractSocialExport(platform: PlatformId, action: string): unknown {
  if (platform === 'facebook' && action === 'get_fb_id') {
    const html = document.documentElement.innerHTML;
    const userId = html.match(/"USER_ID":"(\d+)"/)?.[1] ?? '';
    const profileId = html.match(/"userID":"(\d+)"/)?.[1] ?? html.match(/fb:\/\/profile\/(\d+)/)?.[1] ?? '';
    const groupId = html.match(/fb:\/\/group\/(\d+)/)?.[1] ?? location.pathname.match(/\/groups\/(\d+)/)?.[1] ?? '';
    const pageId = html.match(/"pageID":"(\d+)"/)?.[1] ?? '';
    return { ok: true, userId, profileId, groupId, pageId, url: location.href };
  }

  if (platform === 'facebook' && action === 'scan_comments') {
    const nodes = document.querySelectorAll<HTMLElement>('[role="article"]');
    const comments: Array<{ author: string; text: string; phones: string[] }> = [];
    for (const n of Array.from(nodes).slice(0, 300)) {
      const text = (n.innerText ?? '').trim();
      if (text.length < 4) continue;
      const author = n.querySelector('a')?.textContent?.trim() ?? 'Unknown';
      const phones = text.match(/(?:0|\+84)[35789]\d{8}\b/g) ?? [];
      comments.push({ author, text: text.slice(0, 400), phones });
    }
    return { ok: true, count: comments.length, comments };
  }

  if (platform === 'facebook' && action === 'snapshot_visible') {
    const links = Array.from(document.querySelectorAll<HTMLAnchorElement>('a[href*="facebook.com/"]'));
    const seen = new Set<string>();
    const items: Array<{ id: string; name: string; extra?: string }> = [];
    for (const a of links) {
      const name = (a.textContent ?? '').trim();
      if (name.length < 2 || name.length > 80) continue;
      const m = a.href.match(/(?:profile\.php\?id=(\d+)|facebook\.com\/([a-zA-Z0-9.]+)\/?$)/);
      const id = m?.[1] ?? m?.[2] ?? '';
      if (!id || seen.has(id) || ['friends', 'groups', 'watch', 'marketplace', 'reels', 'gaming', 'messages'].includes(id)) continue;
      seen.add(id);
      items.push({ id, name, extra: a.href });
    }
    return { ok: true, items: items.slice(0, 500) };
  }

  if (platform === 'zalo' && action === 'export_chat') {
    const nodes = document.querySelectorAll<HTMLElement>('.chat-message, .msg-item, [data-id*="msg"]');
    const messages = Array.from(nodes).slice(-500).map((n) => (n.innerText ?? '').trim()).filter(Boolean);
    return { ok: true, exportedAt: new Date().toISOString(), count: messages.length, messages };
  }

  if (platform === 'zalo' && action === 'snapshot_visible') {
    const items = Array.from(document.querySelectorAll<HTMLElement>('.conv-item, [data-id*="conv"]'))
      .map((el, i) => ({ id: el.dataset.id ?? `z-${i}-${(el.textContent ?? '').slice(0, 20)}`, name: (el.querySelector('.conv-dbname')?.textContent ?? el.textContent ?? '').trim().slice(0, 60) }))
      .filter((x) => x.name.length > 0);
    return { ok: true, items: items.slice(0, 300) };
  }

  if (platform === 'instagram' && action === 'snapshot_visible') {
    const items: Array<{ id: string; name: string; extra?: string }> = [];
    const seen = new Set<string>();
    for (const a of Array.from(document.querySelectorAll<HTMLAnchorElement>('a[href^="/"]'))) {
      const m = a.getAttribute('href')?.match(/^\/([a-zA-Z0-9._]{2,30})\/$/);
      const handle = m?.[1];
      if (!handle || seen.has(handle) || ['explore', 'reels', 'direct', 'accounts', 'stories', 'p'].includes(handle)) continue;
      seen.add(handle);
      items.push({ id: handle, name: handle, extra: `https://www.instagram.com/${handle}/` });
    }
    return { ok: true, items: items.slice(0, 500) };
  }

  if (platform === 'facebook' && action === 'extract_saved_items') {
    const items: Array<{ title: string; url: string }> = [];
    const seen = new Set<string>();
    for (const a of Array.from(document.querySelectorAll<HTMLAnchorElement>('a[href^="http"]'))) {
      if (a.href.includes('/saved') || a.href.includes('/settings')) continue;
      const title = (a.innerText ?? '').trim().replace(/\s+/g, ' ').slice(0, 120);
      if (title.length < 4 || seen.has(a.href)) continue;
      seen.add(a.href);
      items.push({ title, url: a.href });
    }
    return { ok: true, count: items.length, items: items.slice(0, 300) };
  }

  if (action === 'list_media') {
    const media: Array<{ kind: 'image' | 'video'; src: string }> = [];
    const seen = new Set<string>();
    for (const v of Array.from(document.querySelectorAll<HTMLVideoElement>('video'))) {
      const src = v.currentSrc || v.src;
      if (src && !src.startsWith('blob:') && !seen.has(src)) { seen.add(src); media.push({ kind: 'video', src }); }
    }
    for (const img of Array.from(document.querySelectorAll<HTMLImageElement>('img'))) {
      if (img.naturalWidth < 300 || img.naturalHeight < 200) continue;
      const src = img.currentSrc || img.src;
      if (src && !seen.has(src)) { seen.add(src); media.push({ kind: 'image', src }); }
    }
    return { ok: true, items: media.slice(0, 60) };
  }

  showToast('Tác vụ không khớp với nền tảng hiện tại.', 'warn');
  return { ok: false, error: `Unsupported action ${action} on ${platform}` };
}

let gqlListenerStarted = false;
let capturedPath = '';
const capturedGqlPayloads: Array<{ platform: string; name: string; docId: string; text: string }> = [];

export function startGqlCaptureListener(): void {
  if (gqlListenerStarted) return;
  gqlListenerStarted = true;
  capturedPath = location.pathname;
  window.addEventListener('shieldvn:gql-response', (e) => {
    const d = (e as CustomEvent<{ platform: string; name: string; docId: string; text: string }>).detail;
    if (!d?.text) return;
    if (location.pathname !== capturedPath) {
      capturedPath = location.pathname;
      capturedGqlPayloads.length = 0;
    }
    capturedGqlPayloads.push(d);
    if (capturedGqlPayloads.length > 40) capturedGqlPayloads.shift();
  });
  window.dispatchEvent(new CustomEvent('shieldvn:flush-gql-buffer'));
}

export function extractVideoFromActiveTab(): VideoExtractResult {
  const host = location.hostname.toLowerCase();
  const isFb = host === 'facebook.com' || host.endsWith('.facebook.com') || host === 'fb.com';
  const isIg = host === 'instagram.com' || host.endsWith('.instagram.com');
  if (!isFb && !isIg) {
    return {
      ok: false,
      platform: 'unknown',
      sourceUrl: location.href,
      title: document.title,
      thumbnail: '',
      variants: [],
      error: 'Tab hiện tại không phải Facebook hoặc Instagram.',
    };
  }

  // First check captured Instagram /api/v1/media/ payloads
  if (isIg) {
    for (let i = capturedGqlPayloads.length - 1; i >= 0; i--) {
      const p = capturedGqlPayloads[i]!;
      if (p.name.includes('/api/v1/media/')) {
        for (const chunk of parseFbJsonChunks(p.text)) {
          const res = extractIgVideoFromApiJson(chunk, location.href);
          if (res.ok) return res;
        }
      }
    }
  }

  const extraScripts = capturedGqlPayloads
    .flatMap((p) => parseFbJsonChunks(p.text))
    .map((chunk) => `<script type="application/json">${JSON.stringify(chunk).replace(/<\/script/gi, '<\\/script')}</script>`)
    .join('\n');
  const html = `${extraScripts}\n${document.documentElement.innerHTML}`;
  return extractVideoMediaFromHtml(html, location.href, isFb ? 'facebook' : 'instagram');
}

const EXCLUDE_SECTION_RE = /people you may know|những người bạn có thể biết|suggested|gợi ý|sponsored|được tài trợ|chats|đoạn chat|người liên hệ/i;
const NAV_SLUGS = new Set([
  'friends', 'groups', 'watch', 'marketplace', 'reels', 'gaming', 'messages',
  'pages', 'saved', 'settings', 'notifications', 'stories', 'bookmarks', 'events',
  'memories', 'feeds', 'help', 'privacy', 'policies', 'profile.php',
]);

function matchesExpectedFbRoute(kind: string): boolean {
  const path = location.pathname.toLowerCase();
  const search = location.search.toLowerCase();
  if (kind === 'friends') return path.includes('/friends') || search.includes('sk=friends');
  if (kind === 'requests' || kind === 'sent_requests') return path.includes('/friends/requests');
  if (kind === 'liked_pages') return path.includes('/pages') || search.includes('sk=likes');
  if (kind === 'joined_groups' || kind === 'managed_groups') return path.includes('/groups');
  if (kind === 'saved_items') return path.includes('/saved');
  if (kind === 'block_list') return path.includes('/settings') || path.includes('/privacy/blocking');
  return true;
}

function findScrollableContainer(kind: string): HTMLElement | null {
  const isScrollable = (el: HTMLElement) => {
    const cs = getComputedStyle(el);
    return (cs.overflowY === 'auto' || cs.overflowY === 'scroll') && el.scrollHeight > el.clientHeight + 40;
  };

  if (kind === 'sent_requests' || kind === 'block_list') {
    const dialog = document.querySelector<HTMLElement>('[role="dialog"]');
    if (dialog) {
      const inner = Array.from(dialog.querySelectorAll<HTMLElement>('div')).filter(isScrollable);
      inner.sort((a, b) => b.scrollHeight - a.scrollHeight);
      if (inner[0]) return inner[0];
    }
  }

  const roots = Array.from(document.querySelectorAll<HTMLElement>('[role="main"], [role="navigation"]'));
  const candidates: HTMLElement[] = [];
  for (const r of roots) {
    if (isScrollable(r)) candidates.push(r);
    for (const d of Array.from(r.querySelectorAll<HTMLElement>('div'))) {
      if (isScrollable(d)) candidates.push(d);
    }
  }
  candidates.sort((a, b) => b.scrollHeight - a.scrollHeight);
  return candidates[0] ?? (document.scrollingElement as HTMLElement | null);
}

function isInsideExcludedSection(el: Element): boolean {
  let cur: Element | null = el;
  for (let i = 0; i < 8 && cur; i++) {
    const label = cur.getAttribute('aria-label') ?? '';
    if (label && EXCLUDE_SECTION_RE.test(label)) return true;
    const h = cur.querySelector(':scope > h1, :scope > h2, :scope > h3, :scope > [role="heading"]');
    if (h?.textContent && EXCLUDE_SECTION_RE.test(h.textContent)) return true;
    cur = cur.parentElement;
  }
  return false;
}

function collectScopedDomFallback(kind: string, selfUid: string): SocialItem[] {
  const seen = new Set<string>();
  const items: SocialItem[] = [];
  const phoneRe = /(?:0|\+84)[35789]\d{8}\b/g;
  const emailRe = /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g;

  const dialog = (kind === 'sent_requests' || kind === 'block_list') ? document.querySelector<HTMLElement>('[role="dialog"]') : null;
  const scope: ParentNode = dialog ?? findScrollableContainer(kind) ?? document.querySelector('[role="main"]') ?? document.body;

  if (kind === 'comments' || kind === 'my_posts' || kind === 'pending_posts') {
    let idx = 0;
    for (const n of Array.from(scope.querySelectorAll<HTMLElement>('[role="article"]')).slice(0, 400)) {
      if (isInsideExcludedSection(n)) continue;
      const text = (n.innerText ?? '').trim();
      if (text.length < 4) continue;
      const authorLink = n.querySelector<HTMLAnchorElement>('a[href^="http"]');
      const author = authorLink?.textContent?.trim() || `Item #${++idx}`;
      const url = authorLink?.href || location.href;
      const id = url.match(/comment_id=(\d+)/)?.[1] ?? url.match(/\/posts\/(\d+)/)?.[1] ?? `${kind}-${idx}-${author.slice(0, 12)}`;
      if (seen.has(id)) continue;
      seen.add(id);
      const avatar = n.querySelector<HTMLImageElement>('img')?.getAttribute('src') ?? '';
      items.push({
        id,
        name: kind === 'comments' ? author : text.slice(0, 100),
        subtitle: text.slice(0, 500),
        url,
        avatar,
        phones: Array.from(new Set(text.match(phoneRe) ?? [])),
        emails: Array.from(new Set(text.match(emailRe) ?? [])),
      });
    }
    return items;
  }

  for (const a of Array.from(scope.querySelectorAll<HTMLAnchorElement>('a[href^="http"]'))) {
    if (isInsideExcludedSection(a)) continue;
    const href = a.href;
    if (!href.includes('facebook.com')) continue;
    const isGroup = href.includes('/groups/');
    const isProfile = /profile\.php\?id=\d+/.test(href) || /facebook\.com\/[a-zA-Z0-9.]{3,}\/?(?:\?.*)?$/.test(href);
    if ((kind === 'joined_groups' || kind === 'managed_groups') && !isGroup) continue;
    if ((kind === 'friends' || kind === 'requests' || kind === 'sent_requests' || kind === 'block_list') && !isProfile) continue;
    if (kind === 'saved_items' && (href.includes('/saved') || href.includes('/settings'))) continue;

    const card = a.closest<HTMLElement>('[role="listitem"], [role="article"], [data-visualcompletion="ignore-dynamic"] > div') ?? a.parentElement?.parentElement ?? null;
    if (card && isInsideExcludedSection(card)) continue;
    const cardText = card?.innerText ?? '';
    if (kind === 'requests' && !/(confirm|xác nhận)/i.test(cardText)) continue;
    if (kind === 'sent_requests' && !/(cancel|hủy yêu cầu|thu hồi)/i.test(cardText)) continue;
    if (kind === 'block_list' && !/(unblock|bỏ chặn)/i.test(cardText)) continue;

    const name = (a.textContent ?? '').trim().replace(/\s+/g, ' ').slice(0, 100);
    if (name.length < 2) continue;

    const groupId = href.match(/\/groups\/(\d{6,20})/)?.[1];
    const uid = href.match(/[?&]id=(\d{6,20})/)?.[1] ?? href.match(/facebook\.com\/([a-zA-Z0-9.]{3,})\/?/)?.[1];
    const id = (kind === 'joined_groups' || kind === 'managed_groups' ? groupId : uid) ?? '';
    if (!id || seen.has(id) || (selfUid && id === selfUid) || NAV_SLUGS.has(id.toLowerCase())) continue;
    seen.add(id);

    const avatar = card?.querySelector<HTMLImageElement>('img')?.src ?? '';
    items.push({ id, name, url: href, avatar });
    if (items.length >= 400) break;
  }

  return items;
}

export async function deepCollectSocialItems(
  kind: string,
  maxScrolls = 20,
): Promise<{
  ok: boolean;
  items: SocialItem[];
  totalCount: number | null;
  hasMore: boolean;
  matchedConnections: string[];
  source: string;
  error?: string;
}> {
  if (!matchesExpectedFbRoute(kind)) {
    return {
      ok: false,
      items: [],
      totalCount: null,
      hasMore: false,
      matchedConnections: [],
      source: 'route_mismatch',
      error: 'Tab Facebook đang mở không đúng trang cho mục này. Hãy mở đúng trang hoặc bấm "Mở & Quét đầy đủ (Auto Tab)".',
    };
  }

  // Open Sent Requests dialog automatically on /friends/requests if not open yet
  if (kind === 'sent_requests' && !document.querySelector('[role="dialog"]')) {
    const btn = Array.from(document.querySelectorAll<HTMLElement>('[role="main"] [role="button"], [role="navigation"] [role="button"], [role="main"] button, [role="navigation"] button, [role="main"] span, [role="navigation"] span')).find(
      (el) => /view sent requests|xem lời mời đã gửi/i.test((el.textContent ?? '').trim()) && (el.textContent ?? '').trim().length < 40,
    );
    if (btn) {
      btn.click();
      await new Promise((r) => setTimeout(r, 1400));
    }
  }

  const scroller = findScrollableContainer(kind);
  const steps = Math.min(30, Math.max(0, maxScrolls));
  let lastHeight = scroller?.scrollHeight ?? 0;
  let lastCaptured = capturedGqlPayloads.length;
  let stagnant = 0;

  for (let i = 0; i < steps; i++) {
    if (scroller) {
      if (scroller === document.scrollingElement || scroller === document.documentElement || scroller === document.body) {
        window.scrollTo(0, scroller.scrollHeight);
      } else {
        scroller.scrollTop = scroller.scrollHeight;
      }
    }
    await new Promise((r) => setTimeout(r, 750));
    const curHeight = scroller?.scrollHeight ?? 0;
    const curCaptured = capturedGqlPayloads.length;
    if (curHeight === lastHeight && curCaptured === lastCaptured) {
      stagnant++;
      if (stagnant >= 2) break;
    } else {
      stagnant = 0;
      lastHeight = curHeight;
      lastCaptured = curCaptured;
    }
  }

  await new Promise((r) => setTimeout(r, 250));

  const html = document.documentElement.innerHTML;
  const selfUid = extractFbSessionFromHtml(html).uid;
  const roots: unknown[] = [...extractRelayJsonBlocks(html)];
  for (const p of capturedGqlPayloads) {
    roots.push(...parseFbJsonChunks(p.text));
  }

  const relay = extractRelayCollection(roots, kind as FbCollectionKind, { selfUid });
  if (relay.matchedConnections.length > 0 || relay.items.length > 0) {
    return {
      ok: true,
      items: relay.items,
      totalCount: relay.totalCount,
      hasMore: relay.hasNextPage,
      matchedConnections: relay.matchedConnections,
      source: capturedGqlPayloads.length > 0 ? 'active_tab_relay_live' : 'active_tab_relay_ssr',
    };
  }

  const fallback = collectScopedDomFallback(kind, selfUid);
  return {
    ok: true,
    items: fallback,
    totalCount: null,
    hasMore: false,
    matchedConnections: [],
    source: 'active_tab_scoped_dom',
  };
}
