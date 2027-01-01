import type { FbCollectionKind, FbCollectionResult, FbIdResult, IgUserItem, SocialItem, SocialSessions, VideoExtractResult } from '@shieldvn/shared';
import { getSettings } from '../storage/settings.js';
import { syncApiSessionHeaders } from './dnrManager.js';
import {
  computeIgComparison,
  extractFbEntityFromHtml,
  extractFbIdFromUrl,
  extractFbSessionFromHtml,
  extractIgSessionFromHtml,
  extractIgVideoFromApiJson,
  extractRelayCollection,
  extractRelayJsonBlocks,
  extractVideoMediaFromHtml,
  parseFbJsonChunks,
  parseIgFriendshipUsers,
  shortcodeToIgMediaId,
  type FbSessionTokens,
  type IgSessionTokens,
} from './socialParsers.js';

const IG_APP_ID = '936619743392459';
const SESSION_CACHE_KEY = 'shieldvn_social_tokens_cache';
const LEARNED_DOC_IDS_KEY = 'shieldvn_learned_doc_ids';
const LEARNED_VARS_KEY = 'shieldvn_learned_query_vars';

const FB_COLLECTION_URLS: Record<FbCollectionKind, string> = {
  friends: 'https://www.facebook.com/friends/list',
  requests: 'https://www.facebook.com/friends/requests',
  sent_requests: 'https://www.facebook.com/friends/requests',
  liked_pages: 'https://www.facebook.com/pages/?category=liked',
  joined_groups: 'https://www.facebook.com/groups/joins/',
  managed_groups: 'https://www.facebook.com/groups/joins/',
  saved_items: 'https://www.facebook.com/saved/',
  block_list: 'https://www.facebook.com/settings/?tab=blocking',
  my_posts: 'https://www.facebook.com/me',
  comments: '',
  pending_posts: '',
};

const PAGINATION_OPS_BY_KIND: Partial<Record<FbCollectionKind, string[]>> = {
  friends: ['FriendingCometAllFriendsPaginationQuery', 'ProfileCometAppCollectionListRendererPaginationQuery'],
  requests: ['FriendingCometFriendRequestsPaginationQuery', 'FriendingCometRequestsPaginationQuery'],
  sent_requests: ['FriendingCometOutgoingRequestsDialogQuery', 'FriendingCometOutgoingRequestsPaginationQuery'],
  liked_pages: ['PagesCometLikedPagesPaginationQuery', 'ProfileCometAppCollectionListRendererPaginationQuery'],
  joined_groups: ['GroupsCometAllJoinedGroupsSectionPaginationQuery', 'GroupsCometJoinsPaginationQuery'],
  saved_items: ['CometSaveDashboardItemsPaginationQuery'],
  comments: ['CommentsListComponentsPaginationQuery', 'CometUFICommentsProviderPaginationQuery'],
};

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function readSessionCache(): Promise<{ fb?: FbSessionTokens; ig?: IgSessionTokens; ts?: number }> {
  try {
    const data = await chrome.storage.session.get(SESSION_CACHE_KEY);
    const val = data[SESSION_CACHE_KEY] as { fb?: FbSessionTokens; ig?: IgSessionTokens; ts?: number } | undefined;
    if (val && Date.now() - (val.ts ?? 0) < 5 * 60_000) return val;
  } catch {
    // ignore storage.session errors
  }
  return {};
}

async function writeSessionCache(patch: { fb?: FbSessionTokens; ig?: IgSessionTokens }): Promise<void> {
  try {
    const cur = await readSessionCache();
    await chrome.storage.session.set({ [SESSION_CACHE_KEY]: { ...cur, ...patch, ts: Date.now() } });
  } catch {
    // ignore
  }
}

export async function getFbTokens(force = false): Promise<FbSessionTokens> {
  if (!force) {
    const cached = await readSessionCache();
    if (cached.fb?.loggedIn) return cached.fb;
  }
  await syncApiSessionHeaders();
  try {
    const res = await fetch('https://www.facebook.com/', {
      credentials: 'include',
      headers: { Accept: 'text/html,application/xhtml+xml' },
      signal: AbortSignal.timeout(12_000),
    });
    const html = await res.text();
    const tokens = extractFbSessionFromHtml(html);
    if (!tokens.loggedIn) {
      return { ...tokens, error: 'Chưa phát hiện phiên đăng nhập Facebook (hãy đăng nhập facebook.com trên trình duyệt này).' };
    }
    await writeSessionCache({ fb: tokens });
    return tokens;
  } catch (err) {
    return {
      loggedIn: false,
      uid: '',
      fbDtsg: '',
      lsd: '',
      jazoest: '',
      name: '',
      avatar: '',
      error: err instanceof Error ? err.message : String(err),
    };
  }
}

export async function getIgTokens(force = false): Promise<IgSessionTokens> {
  if (!force) {
    const cached = await readSessionCache();
    if (cached.ig?.loggedIn) return cached.ig;
  }
  await syncApiSessionHeaders();
  try {
    const res = await fetch('https://www.instagram.com/', {
      credentials: 'include',
      headers: { Accept: 'text/html,application/xhtml+xml' },
      signal: AbortSignal.timeout(12_000),
    });
    const html = await res.text();
    const tokens = extractIgSessionFromHtml(html);
    if (!tokens.loggedIn) {
      return { ...tokens, error: 'Chưa phát hiện phiên đăng nhập Instagram (hãy đăng nhập instagram.com trên trình duyệt này).' };
    }
    await writeSessionCache({ ig: tokens });
    return tokens;
  } catch (err) {
    return {
      loggedIn: false,
      userId: '',
      csrfToken: '',
      username: '',
      fullName: '',
      avatar: '',
      error: err instanceof Error ? err.message : String(err),
    };
  }
}

export async function getSocialSessions(force = false): Promise<SocialSessions> {
  const [fb, ig] = await Promise.all([getFbTokens(force), getIgTokens(force)]);
  return {
    facebook: { loggedIn: fb.loggedIn, uid: fb.uid, name: fb.name, avatar: fb.avatar, hasDtsg: Boolean(fb.fbDtsg), error: fb.error },
    instagram: { loggedIn: ig.loggedIn, userId: ig.userId, username: ig.username, fullName: ig.fullName, avatar: ig.avatar, error: ig.error },
  };
}

export async function resolveFacebookIds(rawInputs: string[]): Promise<FbIdResult[]> {
  await syncApiSessionHeaders();
  const clean = rawInputs.map((s) => s.trim()).filter(Boolean).slice(0, 50);
  const results: FbIdResult[] = [];

  for (let i = 0; i < clean.length; i++) {
    const raw = clean[i]!;
    if (i > 0) await sleep(220);

    // Already a pure numeric ID
    if (/^\d{6,20}$/.test(raw)) {
      results.push({ ok: true, inputUrl: raw, finalUrl: `https://www.facebook.com/${raw}`, id: raw, entityType: 'unknown', name: raw, avatar: '' });
      continue;
    }

    const url = /^https?:\/\//i.test(raw) ? raw : `https://www.facebook.com/${raw.replace(/^@|^\/+/, '')}`;
    let parsedHost = '';
    try { parsedHost = new URL(url).hostname.toLowerCase(); } catch { parsedHost = ''; }
    if (!parsedHost.endsWith('facebook.com') && parsedHost !== 'fb.com' && !parsedHost.endsWith('.fb.com') && parsedHost !== 'fb.watch') {
      results.push({ ok: false, inputUrl: raw, finalUrl: url, id: '', entityType: 'unknown', name: raw, avatar: '', error: 'URL không thuộc Facebook' });
      continue;
    }

    const fast = extractFbIdFromUrl(url);
    try {
      const res = await fetch(url, {
        credentials: 'include',
        redirect: 'follow',
        headers: { Accept: 'text/html,application/xhtml+xml' },
        signal: AbortSignal.timeout(10_000),
      });
      const html = await res.text();
      const entity = extractFbEntityFromHtml(html, raw, res.url || url);
      if (!entity.ok && fast.id) {
        results.push({ ...entity, ok: true, id: fast.id, entityType: fast.entityType, error: undefined });
      } else {
        results.push(entity);
      }
    } catch (err) {
      if (fast.id) {
        results.push({ ok: true, inputUrl: raw, finalUrl: url, id: fast.id, entityType: fast.entityType, name: raw, avatar: '' });
      } else {
        results.push({
          ok: false,
          inputUrl: raw,
          finalUrl: url,
          id: '',
          entityType: 'unknown',
          name: raw,
          avatar: '',
          error: err instanceof Error ? err.message : 'Lỗi tải trang FB',
        });
      }
    }
  }
  return results;
}

async function saveLearnedDocIds(docIds: Record<string, string>): Promise<void> {
  if (Object.keys(docIds).length === 0) return;
  const data = await chrome.storage.local.get(LEARNED_DOC_IDS_KEY);
  const existing = (data[LEARNED_DOC_IDS_KEY] as Record<string, string>) ?? {};
  await chrome.storage.local.set({ [LEARNED_DOC_IDS_KEY]: { ...existing, ...docIds } });
}

async function callFbGraphql(
  tokens: FbSessionTokens,
  operation: string,
  docId: string,
  variables: Record<string, unknown>,
): Promise<{ ok: boolean; status: number; chunks: unknown[]; text: string; error?: string; needsDocId?: boolean }> {
  const form = new URLSearchParams({
    av: tokens.uid,
    __user: tokens.uid,
    __a: '1',
    fb_dtsg: tokens.fbDtsg,
    jazoest: tokens.jazoest,
    lsd: tokens.lsd,
    fb_api_caller_class: 'RelayModern',
    fb_api_req_friendly_name: operation,
    variables: JSON.stringify(variables),
    doc_id: docId,
  });

  const res = await fetch('https://www.facebook.com/api/graphql/', {
    method: 'POST',
    credentials: 'include',
    headers: {
      'content-type': 'application/x-www-form-urlencoded',
      'x-fb-friendly-name': operation,
      'x-fb-lsd': tokens.lsd,
    },
    body: form.toString(),
    signal: AbortSignal.timeout(12_000),
  });
  const text = await res.text();
  if (res.status === 429 || /checkpoint|temporarily blocked/i.test(text.slice(0, 4000))) {
    return { ok: false, status: 429, chunks: [], text, error: 'Phát hiện giới hạn tốc độ / checkpoint từ Facebook — đã dừng để bảo vệ nick.' };
  }
  if (!res.ok) return { ok: false, status: res.status, chunks: [], text, error: `HTTP ${res.status}` };
  const chunks = parseFbJsonChunks(text);
  for (const ch of chunks) {
    if (ch && typeof ch === 'object') {
      const errs = (ch as { errors?: Array<{ message?: string }> }).errors;
      if (Array.isArray(errs) && errs.length > 0 && !(ch as { data?: unknown }).data) {
        const msg = errs[0]?.message ?? 'GraphQL error';
        return { ok: false, status: 200, chunks, text, needsDocId: /not found|persisted/i.test(msg), error: msg };
      }
    }
  }
  return { ok: true, status: 200, chunks, text };
}

function getFallbackCollectionUrl(kind: FbCollectionKind, uid: string): string {
  if (kind === 'friends') return `https://www.facebook.com/profile.php?id=${uid}&sk=friends_all`;
  if (kind === 'liked_pages') return `https://www.facebook.com/profile.php?id=${uid}&sk=likes`;
  if (kind === 'block_list') return 'https://www.facebook.com/privacy/blocking/';
  return '';
}

function mergeItems(target: SocialItem[], seen: Set<string>, incoming: SocialItem[]): number {
  let added = 0;
  for (const it of incoming) {
    if (seen.has(it.id)) continue;
    seen.add(it.id);
    target.push(it);
    added++;
  }
  return added;
}

export async function fetchFbCollection(
  kind: FbCollectionKind,
  opts?: { postUrl?: string; groupId?: string; maxPages?: number },
): Promise<FbCollectionResult> {
  const tokens = await getFbTokens();
  if (!tokens.loggedIn) {
    return {
      ok: false,
      items: [],
      totalCount: null,
      hasMore: false,
      endCursor: null,
      matchedConnections: [],
      learnedDocIds: 0,
      source: 'direct',
      error: tokens.error,
    };
  }

  let url = kind === 'my_posts' ? `https://www.facebook.com/profile.php?id=${tokens.uid}` : FB_COLLECTION_URLS[kind];
  if (kind === 'comments') {
    if (!opts?.postUrl || !/^https?:\/\/.*(facebook\.com|fb\.com|fb\.watch)/i.test(opts.postUrl)) {
      return {
        ok: false,
        items: [],
        totalCount: null,
        hasMore: false,
        endCursor: null,
        matchedConnections: [],
        learnedDocIds: 0,
        source: 'direct',
        error: 'Vui lòng nhập URL bài viết Facebook hợp lệ.',
      };
    }
    url = opts.postUrl;
  } else if (kind === 'pending_posts') {
    if (!opts?.groupId || !/^\d+$/.test(opts.groupId)) {
      return {
        ok: false,
        items: [],
        totalCount: null,
        hasMore: false,
        endCursor: null,
        matchedConnections: [],
        learnedDocIds: 0,
        source: 'direct',
        error: 'Cần Group ID số để tải bài chờ duyệt.',
      };
    }
    url = `https://www.facebook.com/groups/${opts.groupId}/pending_posts`;
  }

  try {
    const fetchPage = async (targetUrl: string) => {
      const res = await fetch(targetUrl, {
        credentials: 'include',
        redirect: 'follow',
        headers: { Accept: 'text/html,application/xhtml+xml' },
        signal: AbortSignal.timeout(15_000),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const html = await res.text();
      return extractRelayCollection(extractRelayJsonBlocks(html), kind, { selfUid: tokens.uid });
    };

    const items: SocialItem[] = [];
    const seen = new Set<string>();
    const matched = new Set<string>();
    const allDocIds: Record<string, string> = {};
    let totalCount: number | null = null;
    let hasNextPage = false;
    let endCursor: string | null = null;
    let source = 'direct_html_relay';

    const mergeResult = (r: ReturnType<typeof extractRelayCollection>) => {
      mergeItems(items, seen, r.items);
      for (const k of r.matchedConnections) matched.add(k);
      Object.assign(allDocIds, r.docIds);
      if (r.totalCount !== null) totalCount = totalCount === null ? r.totalCount : Math.max(totalCount, r.totalCount);
      hasNextPage = r.hasNextPage;
      endCursor = r.endCursor;
    };

    const first = await fetchPage(url);
    mergeResult(first);

    // Fallback SSR URL probe if primary route did not expose the expected Relay connection
    if (matched.size === 0) {
      const fbUrl = getFallbackCollectionUrl(kind, tokens.uid);
      if (fbUrl) {
        const second = await fetchPage(fbUrl);
        mergeResult(second);
        if (second.matchedConnections.length > 0) source = 'direct_html_relay_fallback';
      }
    }

    await saveLearnedDocIds(allDocIds);

    // Load learned/configured doc_ids & sample variables for pagination or dynamic dialogs (e.g. sent_requests)
    const settings = await getSettings();
    const store = await chrome.storage.local.get([LEARNED_DOC_IDS_KEY, LEARNED_VARS_KEY]);
    const learnedDocIds = { ...((store[LEARNED_DOC_IDS_KEY] as Record<string, string>) ?? {}), ...allDocIds };
    const learnedVars = (store[LEARNED_VARS_KEY] as Record<string, Record<string, unknown>>) ?? {};
    const opCandidates = PAGINATION_OPS_BY_KIND[kind] ?? [];
    const matchedOp = opCandidates.find((op) => Boolean(settings.platformRules.facebook.graphqlDocIds[op] || learnedDocIds[op]));
    const paginationDocId = matchedOp
      ? settings.platformRules.facebook.graphqlDocIds[matchedOp] || learnedDocIds[matchedOp] || ''
      : '';

    const maxPages = Math.min(50, Math.max(1, opts?.maxPages ?? 30));

    // Special direct GraphQL query for sent_requests modal when doc_id was already learned
    if (kind === 'sent_requests' && matched.size === 0 && matchedOp && paginationDocId) {
      const baseVars = learnedVars[matchedOp] ? { ...learnedVars[matchedOp] } : { scale: 1 };
      const gql = await callFbGraphql(tokens, matchedOp, paginationDocId, baseVars);
      if (gql.ok) {
        const parsed = extractRelayCollection(gql.chunks, kind, { selfUid: tokens.uid });
        mergeResult(parsed);
        source = 'direct_graphql';
      }
    } else if (hasNextPage && endCursor && matchedOp && paginationDocId) {
      // Auto-paginate up to maxPages using learned/configured doc_id & variable template
      const templateVars = learnedVars[matchedOp] ?? {};
      let page = 0;
      let cursor: string | null = endCursor;
      while (hasNextPage && cursor && page < maxPages) {
        page++;
        await sleep(500);
        const vars: Record<string, unknown> = { ...templateVars };
        if ('after' in vars) vars.after = cursor;
        else vars.cursor = cursor;
        const gql = await callFbGraphql(tokens, matchedOp, paginationDocId, vars);
        if (!gql.ok) break;
        const parsed = extractRelayCollection(gql.chunks, kind, { selfUid: tokens.uid });
        const added = mergeItems(items, seen, parsed.items);
        for (const k of parsed.matchedConnections) matched.add(k);
        if (parsed.totalCount !== null) totalCount = totalCount === null ? parsed.totalCount : Math.max(totalCount, parsed.totalCount);
        source = 'direct_graphql_paginated';
        if (!parsed.hasNextPage || !parsed.endCursor || parsed.endCursor === cursor || added === 0) {
          hasNextPage = false;
          endCursor = null;
          break;
        }
        cursor = parsed.endCursor;
        endCursor = cursor;
        hasNextPage = true;
      }
    }

    const hasMore = Boolean(hasNextPage && endCursor);
    const needsTabSync = matched.size === 0 || hasMore;
    let hint: string | undefined;
    if (kind === 'sent_requests' && matched.size === 0) {
      hint = 'Lời mời đã gửi nằm trong hộp thoại động trên Facebook — bấm "Mở & Quét đầy đủ (Auto Tab)" để lấy chính xác 100%.';
    } else if (matched.size === 0) {
      hint = 'Trang SSR chưa trả về kết nối Relay khớp — bấm "Mở & Quét đầy đủ (Auto Tab)" để bắt trực tiếp dữ liệu từ Facebook.';
    } else if (hasMore) {
      hint = `Còn dữ liệu chưa tải hết (${items.length}${totalCount !== null ? `/${totalCount}` : ''}). Bấm "Mở & Quét đầy đủ (Auto Tab)" để cuộn lấy toàn bộ.`;
    }

    return {
      ok: true,
      items,
      totalCount,
      hasMore,
      endCursor,
      matchedConnections: Array.from(matched),
      learnedDocIds: Object.keys(allDocIds).length,
      source,
      needsTabSync,
      hint,
    };
  } catch (err) {
    return {
      ok: false,
      items: [],
      totalCount: null,
      hasMore: false,
      endCursor: null,
      matchedConnections: [],
      learnedDocIds: 0,
      source: 'direct',
      error: err instanceof Error ? err.message : String(err),
    };
  }
}

export async function runFbGraphqlMutation(
  operation: string,
  variables: Record<string, unknown>,
): Promise<{ ok: boolean; status: number; data?: unknown; needsDocId?: boolean; error?: string }> {
  const tokens = await getFbTokens();
  if (!tokens.loggedIn) return { ok: false, status: 401, error: tokens.error };

  const settings = await getSettings();
  const learnedData = await chrome.storage.local.get(LEARNED_DOC_IDS_KEY);
  const learned = (learnedData[LEARNED_DOC_IDS_KEY] as Record<string, string>) ?? {};
  const docId = settings.platformRules.facebook.graphqlDocIds[operation] || learned[operation] || '';

  if (!docId) {
    return {
      ok: false,
      status: 0,
      needsDocId: true,
      error: `Chưa có doc_id cho "${operation}". Hãy thực hiện thao tác đó 1 lần trên facebook.com để ShieldVN tự học doc_id, hoặc nhập tay trong Zalo & Privacy → Platform Rules JSON.`,
    };
  }

  try {
    const res = await callFbGraphql(tokens, operation, docId, variables);
    if (!res.ok) {
      return { ok: false, status: res.status, needsDocId: res.needsDocId, error: res.error };
    }
    return { ok: true, status: 200, data: res.chunks.length === 1 ? res.chunks[0] : res.chunks };
  } catch (err) {
    return { ok: false, status: 0, error: err instanceof Error ? err.message : String(err) };
  }
}

export async function extractSocialVideo(rawUrl: string): Promise<VideoExtractResult> {
  const url = rawUrl.trim();
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return { ok: false, platform: 'unknown', sourceUrl: url, title: '', thumbnail: '', variants: [], error: 'URL không hợp lệ.' };
  }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    return { ok: false, platform: 'unknown', sourceUrl: url, title: '', thumbnail: '', variants: [], error: 'Chỉ hỗ trợ URL http/https.' };
  }

  const host = parsed.hostname.toLowerCase();
  const isFb = host === 'facebook.com' || host.endsWith('.facebook.com') || host === 'fb.com' || host.endsWith('.fb.com') || host === 'fb.watch';
  const isIg = host === 'instagram.com' || host.endsWith('.instagram.com');
  if (!isFb && !isIg) {
    return { ok: false, platform: 'unknown', sourceUrl: url, title: '', thumbnail: '', variants: [], error: 'Chỉ hỗ trợ liên kết Facebook hoặc Instagram.' };
  }

  await syncApiSessionHeaders();

  if (isIg) {
    const mediaId = shortcodeToIgMediaId(url);
    if (mediaId) {
      const tokens = await getIgTokens();
      if (tokens.loggedIn) {
        try {
          const apiRes = await fetch(`https://www.instagram.com/api/v1/media/${mediaId}/info/`, {
            credentials: 'include',
            headers: {
              'x-ig-app-id': IG_APP_ID,
              'x-csrftoken': tokens.csrfToken,
              'x-requested-with': 'XMLHttpRequest',
            },
            signal: AbortSignal.timeout(12_000),
          });
          if (apiRes.ok) {
            const extracted = extractIgVideoFromApiJson(await apiRes.json(), url);
            if (extracted.ok) return extracted;
          }
        } catch {
          // fall through to HTML extraction
        }
      }
    }
    try {
      const res = await fetch(url, {
        credentials: 'include',
        redirect: 'follow',
        headers: { Accept: 'text/html,application/xhtml+xml' },
        signal: AbortSignal.timeout(15_000),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return extractVideoMediaFromHtml(await res.text(), res.url || url, 'instagram');
    } catch (err) {
      return {
        ok: false,
        platform: 'instagram',
        sourceUrl: url,
        title: 'Instagram Video',
        thumbnail: '',
        variants: [],
        error: err instanceof Error ? err.message : String(err),
      };
    }
  }

  try {
    const res = await fetch(url, {
      credentials: 'include',
      redirect: 'follow',
      headers: { Accept: 'text/html,application/xhtml+xml' },
      signal: AbortSignal.timeout(15_000),
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return extractVideoMediaFromHtml(await res.text(), res.url || url, 'facebook');
  } catch (err) {
    return {
      ok: false,
      platform: 'facebook',
      sourceUrl: url,
      title: 'Facebook Video',
      thumbnail: '',
      variants: [],
      error: err instanceof Error ? err.message : String(err),
    };
  }
}

export async function fetchIgFollowData(maxPages = 12): Promise<{
  ok: boolean;
  user?: { id: string; username: string; avatar: string };
  followers: IgUserItem[];
  following: IgUserItem[];
  notFollowingBack: IgUserItem[];
  mutual: IgUserItem[];
  fans: IgUserItem[];
  partial: boolean;
  error?: string;
}> {
  const tokens = await getIgTokens();
  if (!tokens.loggedIn) {
    return { ok: false, followers: [], following: [], notFollowingBack: [], mutual: [], fans: [], partial: false, error: tokens.error };
  }

  let partial = false;
  const fetchList = async (kind: 'followers' | 'following'): Promise<IgUserItem[]> => {
    const out: IgUserItem[] = [];
    const seen = new Set<string>();
    let maxId: string | null = null;
    for (let page = 0; page < maxPages; page++) {
      if (page > 0) await sleep(1100);
      const q = new URLSearchParams({ count: '50' });
      if (maxId) q.set('max_id', maxId);
      const res = await fetch(`https://www.instagram.com/api/v1/friendships/${tokens.userId}/${kind}/?${q.toString()}`, {
        credentials: 'include',
        headers: {
          'x-ig-app-id': IG_APP_ID,
          'x-csrftoken': tokens.csrfToken,
          'x-requested-with': 'XMLHttpRequest',
        },
        signal: AbortSignal.timeout(12_000),
      });
      if (res.status === 429 || res.status === 401 || res.status === 403) {
        partial = true;
        break;
      }
      if (!res.ok) {
        partial = true;
        break;
      }
      const json = (await res.json()) as unknown;
      const parsed = parseIgFriendshipUsers(json);
      for (const u of parsed.users) {
        if (!seen.has(u.id)) {
          seen.add(u.id);
          out.push(u);
        }
      }
      if (!parsed.nextMaxId) break;
      maxId = parsed.nextMaxId;
      if (page === maxPages - 1) partial = true;
    }
    return out;
  };

  try {
    const following = await fetchList('following');
    const followers = await fetchList('followers');
    const cmp = computeIgComparison(followers, following);
    return {
      ok: true,
      user: { id: tokens.userId, username: tokens.username, avatar: tokens.avatar },
      followers,
      following,
      ...cmp,
      partial,
    };
  } catch (err) {
    return {
      ok: false,
      followers: [],
      following: [],
      notFollowingBack: [],
      mutual: [],
      fans: [],
      partial: true,
      error: err instanceof Error ? err.message : String(err),
    };
  }
}

export async function unfollowIgUser(targetUserId: string): Promise<{ ok: boolean; status: number; error?: string }> {
  const tokens = await getIgTokens();
  if (!tokens.loggedIn) return { ok: false, status: 401, error: tokens.error };
  if (!/^\d+$/.test(targetUserId)) return { ok: false, status: 400, error: 'User ID không hợp lệ' };
  try {
    const res = await fetch(`https://www.instagram.com/api/v1/friendships/destroy/${targetUserId}/`, {
      method: 'POST',
      credentials: 'include',
      headers: {
        'content-type': 'application/x-www-form-urlencoded',
        'x-ig-app-id': IG_APP_ID,
        'x-csrftoken': tokens.csrfToken,
        'x-requested-with': 'XMLHttpRequest',
      },
      body: `user_id=${encodeURIComponent(targetUserId)}`,
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) return { ok: false, status: res.status, error: `HTTP ${res.status}` };
    return { ok: true, status: 200 };
  } catch (err) {
    return { ok: false, status: 0, error: err instanceof Error ? err.message : String(err) };
  }
}
