import type { FbCollectionKind, FbIdResult, IgUserItem, SocialItem, VideoExtractResult, VideoVariant } from '@shieldvn/shared';

export interface FbSessionTokens {
  loggedIn: boolean;
  uid: string;
  fbDtsg: string;
  lsd: string;
  jazoest: string;
  name: string;
  avatar: string;
  error?: string;
}

export interface IgSessionTokens {
  loggedIn: boolean;
  userId: string;
  csrfToken: string;
  username: string;
  fullName: string;
  avatar: string;
  error?: string;
}

export function computeJazoest(fbDtsg: string): string {
  let sum = 0;
  for (let i = 0; i < fbDtsg.length; i++) sum += fbDtsg.charCodeAt(i);
  return `2${sum}`;
}

function unescapeHtml(s: string): string {
  return s
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#x27;|&#039;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/\\u0025/g, '%')
    .replace(/\\\//g, '/');
}

function decodeJsonUnicode(s: string): string {
  try {
    return JSON.parse(`"${s.replace(/"/g, '\\"')}"`) as string;
  } catch {
    return unescapeHtml(s);
  }
}

export function extractFbSessionFromHtml(html: string): FbSessionTokens {
  const uidMatch =
    html.match(/"USER_ID":"(\d{5,})"/) ??
    html.match(/"ACCOUNT_ID":"(\d{5,})"/) ??
    html.match(/"ACTOR_ID":"(\d{5,})"/) ??
    html.match(/"CurrentUserInitialData"[^}]*"USER_ID":"(\d{5,})"/);
  const uid = uidMatch?.[1] ?? '';

  const dtsgMatch =
    html.match(/"DTSGInitialData",\[\],\{"token":"([^"]+)"/) ??
    html.match(/"DTSGInitData",\[\],\{"token":"([^"]+)"/) ??
    html.match(/"async_get_token":"([^"]+)"/) ??
    html.match(/name="fb_dtsg"\s+value="([^"]+)"/);
  const fbDtsg = dtsgMatch?.[1] ?? '';

  const lsdMatch =
    html.match(/"LSD",\[\],\{"token":"([^"]+)"/) ??
    html.match(/name="lsd"\s+value="([^"]+)"/);
  const lsd = lsdMatch?.[1] ?? '';

  const nameMatch =
    html.match(/"NAME":"([^"]{1,100})","SHORT_NAME"/) ??
    html.match(/"CurrentUserInitialData"[^}]*"NAME":"([^"]{1,100})"/);
  const name = nameMatch?.[1] ? decodeJsonUnicode(nameMatch[1]) : '';

  const avatarMatch =
    html.match(/"profile_pic_uri":"(https:[^"]+)"/) ??
    html.match(/"profilePic":\{"uri":"(https:[^"]+)"/) ??
    html.match(/"profilePicture":\{"uri":"(https:[^"]+)"/);
  const avatar = avatarMatch?.[1] ? unescapeHtml(avatarMatch[1]) : '';

  const loggedIn = Boolean(uid && uid !== '0' && fbDtsg);
  return {
    loggedIn,
    uid: loggedIn ? uid : '',
    fbDtsg: loggedIn ? fbDtsg : '',
    lsd,
    jazoest: fbDtsg ? computeJazoest(fbDtsg) : '',
    name,
    avatar,
  };
}

export function extractFbIdFromUrl(rawUrl: string): { id: string; entityType: FbIdResult['entityType'] } {
  const s = rawUrl.trim();
  if (/^\d{6,20}$/.test(s)) return { id: s, entityType: 'unknown' };
  const profileQ = s.match(/[?&]id=(\d{6,20})/);
  if (profileQ?.[1]) return { id: profileQ[1], entityType: 'profile' };
  const grp = s.match(/\/groups\/(\d{6,20})/);
  if (grp?.[1]) return { id: grp[1], entityType: 'group' };
  const post = s.match(/(?:story_fbid=|\/posts\/|\/permalink\/)(\d{8,22})/);
  if (post?.[1]) return { id: post[1], entityType: 'post' };
  const vid = s.match(/(?:\/videos\/|\/reel\/|\/watch\/?\?v=)(\d{8,22})/);
  if (vid?.[1]) return { id: vid[1], entityType: 'video' };
  return { id: '', entityType: 'unknown' };
}

export function extractFbEntityFromHtml(html: string, inputUrl: string, finalUrl = inputUrl): FbIdResult {
  const urlHint = extractFbIdFromUrl(finalUrl);
  let id = urlHint.id;
  let entityType: FbIdResult['entityType'] = urlHint.entityType;

  const checks: Array<[RegExp, FbIdResult['entityType']]> = [
    [/fb:\/\/group\/(\d{6,20})/, 'group'],
    [/"groupID":"(\d{6,20})"/, 'group'],
    [/fb:\/\/page\/(\d{6,20})/, 'page'],
    [/"pageID":"(\d{6,20})"/, 'page'],
    [/"delegate_page":\{"id":"(\d{6,20})"/, 'page'],
    [/fb:\/\/profile\/(\d{6,20})/, 'profile'],
    [/"profile_owner":"(\d{6,20})"/, 'profile'],
    [/"userID":"(\d{6,20})"/, 'profile'],
    [/"entity_id":"(\d{6,20})"/, 'profile'],
    [/"story_fbid":"(\d{8,22})"/, 'post'],
  ];

  if (!id) {
    for (const [re, kind] of checks) {
      const m = html.match(re);
      if (m?.[1]) {
        id = m[1];
        entityType = kind;
        break;
      }
    }
  } else if (entityType === 'unknown') {
    for (const [re, kind] of checks) {
      if (re.test(html)) {
        entityType = kind;
        break;
      }
    }
  }

  const ogTitle =
    html.match(/<meta\s+property="og:title"\s+content="([^"]+)"/i)?.[1] ??
    html.match(/<title>([^<]+)<\/title>/i)?.[1] ??
    '';
  const name = unescapeHtml(ogTitle).replace(/\s*\|\s*Facebook\s*$/i, '').trim();

  const ogImg = html.match(/<meta\s+property="og:image"\s+content="([^"]+)"/i)?.[1] ?? '';
  const avatar = unescapeHtml(ogImg);

  return {
    ok: Boolean(id),
    inputUrl,
    finalUrl,
    id,
    entityType,
    name: name || inputUrl,
    avatar,
    error: id ? undefined : 'Không tìm thấy UID số (có thể trang riêng tư hoặc chưa đăng nhập FB)',
  };
}

export function extractRelayJsonBlocks(html: string): unknown[] {
  const blocks: unknown[] = [];
  const re = /<script[^>]*type="application\/json"[^>]*>([\s\S]*?)<\/script>/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(html)) !== null) {
    const raw = m[1]?.trim();
    if (!raw || raw.length < 2) continue;
    try {
      blocks.push(JSON.parse(raw));
    } catch {
      // skip non-JSON blocks
    }
  }
  return blocks;
}

const PHONE_RE = /(?:0|\+84)[35789]\d{8}\b/g;
const EMAIL_RE = /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g;

export function extractPhonesAndEmails(text: string): { phones: string[]; emails: string[] } {
  const phones = Array.from(new Set(text.match(PHONE_RE) ?? []));
  const emails = Array.from(new Set(text.match(EMAIL_RE) ?? []));
  return { phones, emails };
}

function getStr(obj: Record<string, unknown>, key: string): string {
  const v = obj[key];
  return typeof v === 'string' ? v : '';
}

function getNestedUri(obj: unknown): string {
  if (!obj || typeof obj !== 'object') return '';
  const rec = obj as Record<string, unknown>;
  if (typeof rec.uri === 'string') return rec.uri;
  if (rec.profile_picture && typeof rec.profile_picture === 'object') {
    const uri = (rec.profile_picture as Record<string, unknown>).uri;
    if (typeof uri === 'string') return uri;
  }
  if (rec.image && typeof rec.image === 'object') {
    const uri = (rec.image as Record<string, unknown>).uri;
    if (typeof uri === 'string') return uri;
  }
  return '';
}

export function parseFbJsonChunks(raw: string): unknown[] {
  const cleaned = raw.replace(/^\s*for\s*\(\s*;\s*;\s*\)\s*;\s*/, '').trim();
  if (!cleaned) return [];
  try {
    return [JSON.parse(cleaned)];
  } catch {
    const out: unknown[] = [];
    for (const line of cleaned.split(/\r?\n/)) {
      const t = line.trim();
      if (!t || (!t.startsWith('{') && !t.startsWith('['))) continue;
      try {
        out.push(JSON.parse(t));
      } catch {
        // skip malformed line in streamed NDJSON response
      }
    }
    return out;
  }
}

export interface RelayCollectionResult {
  items: SocialItem[];
  totalCount: number | null;
  hasNextPage: boolean;
  endCursor: string | null;
  matchedConnections: string[];
  docIds: Record<string, string>;
}

const GLOBAL_BLACKLIST_KEYS = new Set([
  'friending_possibilities',
  'people_you_may_know',
  'pymk',
  'friend_suggestions',
  'recommended_friends',
  'chat_sidebar',
  'chat_sidebar_contact_list',
  'buddylist',
  'buddy_list',
  'messenger_threads',
  'active_now',
  'all_participants',
  'message_threads',
  'notifications',
  'notification_list',
  'notif_stories',
  'jewel_notifications',
  'mutual_friends',
  'facepile',
  'facepile_users',
  'social_context_top_likers',
  'reactors',
  'likers',
  'search_typeahead',
  'recent_searches',
  'typeahead',
  'bookmarks',
  'shortcuts',
  'left_rail_bookmarks',
  'recommended_pages',
  'suggested_pages',
  'discover_pages',
  'pyml',
  'suggested_groups',
  'discover_groups',
  'recommended_groups',
  'related_groups',
  'groups_you_should_join',
  'sponsored_data',
  'ad_data',
]);

const EXTRA_BLACKLIST_BY_KIND: Partial<Record<FbCollectionKind, string[]>> = {
  friends: ['friend_requests', 'incoming_friend_requests', 'outgoing_friend_requests', 'blocked_users', 'blocking_list'],
  requests: ['all_friends', 'friends', 'friends_list', 'outgoing_friend_requests', 'sent_friend_requests', 'blocked_users'],
  sent_requests: ['all_friends', 'friends', 'friends_list', 'friend_requests', 'incoming_friend_requests', 'blocked_users'],
  block_list: ['all_friends', 'friends', 'friends_list', 'friend_requests', 'outgoing_friend_requests'],
  managed_groups: ['non_admin_groups', 'member_groups'],
};

const CONNECTION_KEYS_BY_KIND: Record<FbCollectionKind, Set<string>> = {
  friends: new Set(['all_friends', 'friends_list', 'all_friends_connection', 'friends', 'pageItems']),
  requests: new Set(['friend_requests', 'incoming_friend_requests', 'friending_requests', 'friend_requests_connection']),
  sent_requests: new Set(['outgoing_friend_requests', 'sent_friend_requests', 'outgoing_requests', 'pending_outgoing_requests']),
  liked_pages: new Set(['liked_pages', 'all_liked_pages', 'pages_you_like', 'liked_pages_connection', 'pageItems']),
  joined_groups: new Set(['non_admin_groups', 'admin_groups', 'all_joined_groups', 'joined_groups', 'tab_groups_list', 'groups_list', 'all_groups']),
  managed_groups: new Set(['admin_groups', 'managed_groups', 'viewer_admin_groups', 'admined_groups', 'tab_groups_list', 'all_groups']),
  block_list: new Set(['blocked_users', 'blocking_list', 'blocked_profiles', 'blocked_accounts', 'users_blocked', 'profile_blocking_list']),
  saved_items: new Set(['saved_items', 'all_saved_items', 'save_dashboard_items', 'saved_dashboard_items', 'collection_items']),
  my_posts: new Set(['timeline_list_feed_units', 'profile_timeline_feed_units', 'timeline_feed_units']),
  pending_posts: new Set(['group_pending_stories', 'pending_posts', 'pending_stories', 'group_pending_posts']),
  comments: new Set(['comments', 'comment_list_renderer', 'display_comments', 'toplevel_comments', 'feedback_comments']),
};

const EXPLICIT_ADMIN_GROUP_KEYS = new Set(['admin_groups', 'managed_groups', 'viewer_admin_groups', 'admined_groups']);
const VALID_NODE_ID_RE = /^(?:\d{5,}|[A-Za-z0-9_=:-]{6,})$/;

function isObj(v: unknown): v is Record<string, unknown> {
  return Boolean(v && typeof v === 'object' && !Array.isArray(v));
}

function getTextField(v: unknown): string {
  if (typeof v === 'string') return v;
  if (isObj(v) && typeof v.text === 'string') return v.text;
  return '';
}

function isConnectionObj(v: unknown): v is Record<string, unknown> {
  return isObj(v) && (Array.isArray(v.edges) || Array.isArray(v.nodes));
}

function ancestorLooksLikeFriendsCollection(ancestors: Array<Record<string, unknown>>): boolean {
  for (let i = ancestors.length - 1; i >= Math.max(0, ancestors.length - 4); i--) {
    const a = ancestors[i]!;
    const hint = `${getTextField(a.name)} ${getTextField(a.title)} ${getStr(a, 'url')} ${getStr(a, 'section_type')} ${getStr(a, 'collection_token')}`.toLowerCase();
    if (hint.includes('friend')) return true;
  }
  return false;
}

function extractConnectionEntries(conn: Record<string, unknown>): Record<string, unknown>[] {
  const out: Record<string, unknown>[] = [];
  if (Array.isArray(conn.edges)) {
    for (const edge of conn.edges) {
      if (isObj(edge) && isObj(edge.node)) out.push(edge.node);
    }
  }
  if (Array.isArray(conn.nodes)) {
    for (const n of conn.nodes) {
      if (isObj(n)) out.push(n);
    }
  }
  return out;
}

function extractStoryNode(raw: Record<string, unknown>, kind: 'my_posts' | 'pending_posts', selfUid: string): SocialItem | null {
  const cometSections = isObj(raw.comet_sections) ? raw.comet_sections : undefined;
  const contentSec = cometSections && isObj(cometSections.content) ? cometSections.content : undefined;
  const innerStory = contentSec && isObj(contentSec.story) ? contentSec.story : raw;

  const actors = Array.isArray(innerStory.actors)
    ? innerStory.actors
    : Array.isArray(raw.actors)
      ? raw.actors
      : [];
  const firstActor = actors[0];
  if (kind === 'my_posts' && selfUid && isObj(firstActor)) {
    const actorId = getStr(firstActor, 'id');
    if (actorId && actorId !== selfUid) return null;
  }

  const id = getStr(raw, 'id') || getStr(innerStory, 'id') || getStr(raw, 'post_id') || getStr(innerStory, 'post_id');
  if (!id || !VALID_NODE_ID_RE.test(id)) return null;

  const text = getTextField(innerStory.message) || getTextField(raw.message) || getTextField(raw.title) || getTextField(innerStory.title);
  const url = getStr(raw, 'url') || getStr(raw, 'permalink_url') || getStr(innerStory, 'url') || getStr(innerStory, 'permalink_url');
  if (!text && !url) return null;

  const ct = typeof raw.creation_time === 'number'
    ? raw.creation_time
    : typeof innerStory.creation_time === 'number'
      ? innerStory.creation_time
      : undefined;

  return {
    id,
    name: text ? text.slice(0, 120) : `Bài viết ${id}`,
    subtitle: text.slice(0, 400),
    url,
    avatar: getNestedUri(firstActor) || getNestedUri(raw),
    createdAt: ct !== undefined ? new Date(ct * 1000).toISOString() : undefined,
  };
}

function extractNodeItem(
  node: Record<string, unknown>,
  kind: FbCollectionKind,
  connKey: string,
  selfUid: string,
): SocialItem | null {
  const inner = isObj(node.node) ? node.node : null;
  const tn = getStr(node, '__typename');
  const innerTn = inner ? getStr(inner, '__typename') : '';

  if (kind === 'friends' || kind === 'requests' || kind === 'sent_requests' || kind === 'block_list') {
    const target = inner ?? node;
    const targetTn = inner ? innerTn : tn;
    if (connKey === 'pageItems' && kind === 'friends' && targetTn !== 'User' && targetTn !== 'Friend') return null;
    if (targetTn && targetTn !== 'User' && targetTn !== 'Friend' && targetTn !== 'Profile' && targetTn !== 'AppCollectionItem') return null;

    const id = getStr(target, 'id') || getStr(target, 'legacy_fbid') || (!inner ? getStr(node, 'id') : '');
    if (!id || !VALID_NODE_ID_RE.test(id)) return null;
    if (selfUid && id === selfUid) return null;

    const fStatus = getStr(target, 'friendship_status') || getStr(node, 'friendship_status');
    if (kind === 'friends' && fStatus && fStatus !== 'ARE_FRIENDS') return null;
    if (kind === 'requests' && fStatus && fStatus !== 'INCOMING_REQUEST') return null;
    if (kind === 'sent_requests' && fStatus && fStatus !== 'OUTGOING_REQUEST') return null;
    if (kind === 'block_list' && fStatus === 'ARE_FRIENDS') return null;

    const name =
      (inner ? getTextField(node.title) : '') ||
      getStr(target, 'name') ||
      getTextField(node.name) ||
      getTextField(node.title);
    if (!name || name.length < 2) return null;

    const url =
      getStr(node, 'url') ||
      getStr(target, 'url') ||
      getStr(target, 'profile_url') ||
      `https://www.facebook.com/${id}`;
    const avatar = getNestedUri(node.image) || getNestedUri(target) || getNestedUri(node);
    const subtitle = getTextField(node.subtitle_text) || getTextField(target.subtitle_text) || getStr(target, 'bio');

    return { id, name, url, avatar, subtitle };
  }

  if (kind === 'liked_pages') {
    const target = inner ?? node;
    const targetTn = inner ? innerTn : tn;
    if (connKey === 'pageItems' && targetTn !== 'Page') return null;
    if (targetTn && targetTn !== 'Page') return null;
    if (target.viewer_does_like === false || target.does_viewer_like === false) return null;
    if (node.viewer_does_like === false || node.does_viewer_like === false) return null;

    const id = getStr(target, 'id') || getStr(target, 'legacy_fbid');
    if (!id || !VALID_NODE_ID_RE.test(id)) return null;
    const name = (inner ? getTextField(node.title) : '') || getStr(target, 'name') || getTextField(node.name);
    if (!name || name.length < 2) return null;
    return {
      id,
      name,
      url: getStr(node, 'url') || getStr(target, 'url') || `https://www.facebook.com/${id}`,
      avatar: getNestedUri(node.image) || getNestedUri(target) || getNestedUri(node),
      subtitle: getTextField(node.subtitle_text) || getStr(target, 'category'),
    };
  }

  if (kind === 'joined_groups' || kind === 'managed_groups') {
    const target = inner ?? node;
    const targetTn = inner ? innerTn : tn;
    if (targetTn !== 'Group') return null;

    const joinState = getStr(target, 'viewer_join_state') || getStr(node, 'viewer_join_state');
    if (joinState === 'CAN_JOIN' || joinState === 'CAN_REQUEST' || joinState === 'NONE') return null;

    if (kind === 'managed_groups' && !EXPLICIT_ADMIN_GROUP_KEYS.has(connKey)) {
      const adminType = getStr(target, 'viewer_admin_type') || getStr(node, 'viewer_admin_type');
      const isAdmin =
        target.is_viewer_admin === true ||
        node.is_viewer_admin === true ||
        adminType === 'ADMIN' ||
        adminType === 'MODERATOR' ||
        target.if_viewer_can_see_admin_tools === true ||
        node.if_viewer_can_see_admin_tools === true ||
        getStr(target, 'viewer_forum_join_state') === 'ADMIN' ||
        getStr(node, 'viewer_forum_join_state') === 'ADMIN';
      if (!isAdmin) return null;
    }

    const id = getStr(target, 'id') || getStr(target, 'legacy_fbid');
    if (!id || !VALID_NODE_ID_RE.test(id)) return null;
    const name = (inner ? getTextField(node.title) : '') || getStr(target, 'name') || getTextField(node.name);
    if (!name || name.length < 2) return null;
    return {
      id,
      name,
      url: getStr(node, 'url') || getStr(target, 'url') || `https://www.facebook.com/groups/${id}`,
      avatar: getNestedUri(node.image) || getNestedUri(target) || getNestedUri(node),
      subtitle: getTextField(node.subtitle_text) || getStr(target, 'description'),
    };
  }

  if (kind === 'saved_items') {
    const isSavedType =
      tn === 'SaveDashboardItem' ||
      tn === 'SavedItem' ||
      tn === 'SaveItem' ||
      Boolean(node.savable_title || node.savable_permalink || node.savable);
    if (!isSavedType) return null;

    const savable = isObj(node.savable) ? node.savable : undefined;
    const id = getStr(node, 'id') || getStr(savable ?? {}, 'id');
    if (!id || !VALID_NODE_ID_RE.test(id)) return null;
    const name = getTextField(node.savable_title) || getTextField(node.title) || getStr(node, 'name') || getStr(savable ?? {}, 'name');
    if (!name || name.length < 2) return null;
    const url = getStr(node, 'savable_permalink') || getStr(node, 'url') || getStr(savable ?? {}, 'url');
    const avatar = getNestedUri(node.savable_image) || getNestedUri(node.image) || getNestedUri(savable);
    const subtitle = getTextField(node.savable_subtitle) || getTextField(node.subtitle_text);
    return { id, name, url, avatar, subtitle };
  }

  if (kind === 'my_posts' || kind === 'pending_posts') {
    if (tn && tn !== 'Story' && tn !== 'Post') return null;
    return extractStoryNode(node, kind, selfUid);
  }

  return null;
}

export function extractRelayCollection(
  roots: unknown[],
  kind: FbCollectionKind,
  opts?: { selfUid?: string },
): RelayCollectionResult {
  const selfUid = opts?.selfUid?.trim() ?? '';
  const seen = new Set<string>();
  const items: SocialItem[] = [];
  const matchedSet = new Set<string>();
  const docIds: Record<string, string> = {};
  let totalCount: number | null = null;
  let hasNextPage = false;
  let endCursor: string | null = null;

  const extraSkip = new Set(EXTRA_BLACKLIST_BY_KIND[kind] ?? []);
  const wantKeys = CONNECTION_KEYS_BY_KIND[kind];
  const visited = new WeakSet<object>();
  let visitedCount = 0;

  const recordComment = (rec: Record<string, unknown>) => {
    if (getStr(rec, '__typename') !== 'Comment') return;
    const id = getStr(rec, 'id') || getStr(rec, 'legacy_fbid');
    if (!id || seen.has(id) || !VALID_NODE_ID_RE.test(id)) return;
    const text = getTextField(rec.body);
    const authorObj = isObj(rec.author) ? rec.author : undefined;
    const authorName = authorObj ? getStr(authorObj, 'name') : '';
    if (!text || !authorName) return;
    seen.add(id);
    const { phones, emails } = extractPhonesAndEmails(text);
    items.push({
      id,
      name: authorName,
      subtitle: text.slice(0, 600),
      url: getStr(authorObj ?? {}, 'url') || getStr(rec, 'url'),
      avatar: getNestedUri(authorObj),
      phones,
      emails,
      createdAt: typeof rec.created_time === 'number' ? new Date(rec.created_time * 1000).toISOString() : undefined,
    });
  };

  const walkComments = (node: unknown) => {
    if (!node || typeof node !== 'object' || visitedCount > 120_000) return;
    if (Array.isArray(node)) {
      for (const el of node) walkComments(el);
      return;
    }
    const rec = node as Record<string, unknown>;
    visitedCount++;
    recordComment(rec);
    for (const v of Object.values(rec)) walkComments(v);
  };

  const processConnection = (conn: Record<string, unknown>, key: string, ancestors: Array<Record<string, unknown>>) => {
    // Disambiguate generic keys before recording a match
    const parent = ancestors[ancestors.length - 1];
    if (kind === 'friends' && key === 'friends' && parent) {
      if (getStr(parent, '__typename') === 'User') {
        const pid = getStr(parent, 'id');
        if (pid && selfUid && pid !== selfUid) return;
      }
    }
    if (kind === 'friends' && key === 'pageItems') {
      const entries = extractConnectionEntries(conn);
      const hasUserChild = entries.some((n) => isObj(n.node) && getStr(n.node, '__typename') === 'User');
      if (!ancestorLooksLikeFriendsCollection(ancestors) && !hasUserChild) return;
    }
    if (kind === 'liked_pages' && key === 'pageItems') {
      const entries = extractConnectionEntries(conn);
      const hasPageChild = entries.some((n) => (isObj(n.node) && getStr(n.node, '__typename') === 'Page') || getStr(n, '__typename') === 'Page');
      if (!hasPageChild) return;
    }

    matchedSet.add(key);

    if (typeof conn.count === 'number' && Number.isFinite(conn.count)) {
      totalCount = totalCount === null ? conn.count : Math.max(totalCount, conn.count);
    }

    if (isObj(conn.page_info)) {
      const hasNext = conn.page_info.has_next_page === true;
      const cursor = typeof conn.page_info.end_cursor === 'string' && conn.page_info.end_cursor.length > 0 ? conn.page_info.end_cursor : null;
      if (hasNext && cursor && !endCursor) {
        hasNextPage = true;
        endCursor = cursor;
      }
    }

    if (kind === 'comments') {
      walkComments(conn);
      return;
    }

    const entries = extractConnectionEntries(conn);
    for (const node of entries) {
      const item = extractNodeItem(node, kind, key, selfUid);
      if (!item || seen.has(item.id)) continue;
      seen.add(item.id);
      items.push(item);
    }
  };

  const walk = (node: unknown, ancestors: Array<Record<string, unknown>>, skipCollections: boolean) => {
    if (!node || typeof node !== 'object' || visitedCount > 120_000) return;
    if (visited.has(node as object)) return;
    visited.add(node as object);
    visitedCount++;

    if (Array.isArray(node)) {
      for (const el of node) walk(el, ancestors, skipCollections);
      return;
    }

    const rec = node as Record<string, unknown>;

    // Always harvest persisted query IDs for passive auto-learning
    if (typeof rec.queryID === 'string' && typeof rec.name === 'string' && /^\d{10,}$/.test(rec.queryID)) {
      docIds[rec.name] = rec.queryID;
    }

    const nextAncestors = [...ancestors, rec];
    for (const [k, v] of Object.entries(rec)) {
      const blocked = GLOBAL_BLACKLIST_KEYS.has(k) || extraSkip.has(k);
      if (!skipCollections && !blocked && wantKeys.has(k) && isConnectionObj(v)) {
        processConnection(v, k, nextAncestors);
        // For comments inside a comment_list_renderer, still check nested docIds without double-walking
        if (kind !== 'comments') walk(v, nextAncestors, true);
        continue;
      }
      walk(v, nextAncestors, skipCollections || blocked);
    }
  };

  for (const r of roots) walk(r, [], false);
  return {
    items,
    totalCount,
    hasNextPage,
    endCursor,
    matchedConnections: Array.from(matchedSet),
    docIds,
  };
}

const IG_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';

export function shortcodeToIgMediaId(urlOrCode: string): string {
  const s = urlOrCode.trim();
  const match = s.match(/\/(?:reel|reels|p|tv)\/([A-Za-z0-9_-]+)/);
  const code = (match?.[1] ?? (/^[A-Za-z0-9_-]{5,24}$/.test(s) ? s : '')).trim();
  if (!code) return '';
  let id = 0n;
  for (let i = 0; i < code.length; i++) {
    const idx = IG_ALPHABET.indexOf(code[i]!);
    if (idx < 0) return '';
    id = id * 64n + BigInt(idx);
  }
  return id > 0n ? id.toString() : '';
}

function unescapeMediaUrl(raw: string): string {
  return raw
    .replace(/\\u0025/gi, '%')
    .replace(/\\u0026/gi, '&')
    .replace(/\\u003d/gi, '=')
    .replace(/\\u002f/gi, '/')
    .replace(/\\\//g, '/')
    .replace(/&amp;/g, '&')
    .trim();
}

function isHttpUrl(u: string): boolean {
  return /^https?:\/\//i.test(u);
}

export function extractVideoMediaFromHtml(
  html: string,
  sourceUrl: string,
  platform: 'facebook' | 'instagram',
): VideoExtractResult {
  const ogTitle =
    html.match(/<meta\s+property="og:title"\s+content="([^"]+)"/i)?.[1] ??
    html.match(/<title>([^<]+)<\/title>/i)?.[1] ??
    '';
  const ogThumb = html.match(/<meta\s+property="og:image"\s+content="([^"]+)"/i)?.[1] ?? '';

  let title = unescapeHtml(ogTitle).replace(/\s*\|\s*(Facebook|Instagram)\s*$/i, '').trim();
  let thumbnail = unescapeHtml(ogThumb);
  let author = '';
  let durationSec: number | undefined;

  const variants: VideoVariant[] = [];
  const seenUrls = new Set<string>();
  const addVariant = (v: VideoVariant) => {
    const clean = unescapeMediaUrl(v.url);
    if (!isHttpUrl(clean) || seenUrls.has(clean)) return;
    seenUrls.add(clean);
    variants.push({ ...v, url: clean });
  };

  const roots = extractRelayJsonBlocks(html);
  const visited = new WeakSet<object>();
  let visitedCount = 0;

  const walk = (node: unknown) => {
    if (!node || typeof node !== 'object' || visitedCount > 100_000) return;
    if (visited.has(node as object)) return;
    visited.add(node as object);
    visitedCount++;

    if (Array.isArray(node)) {
      for (const el of node) walk(el);
      return;
    }

    const rec = node as Record<string, unknown>;

    if (platform === 'facebook') {
      if (isObj(rec.videoDeliveryResponseFragment) && isObj(rec.videoDeliveryResponseFragment.videoDeliveryResponseResult)) {
        const prog = rec.videoDeliveryResponseFragment.videoDeliveryResponseResult.progressive_urls;
        if (Array.isArray(prog)) {
          for (const p of prog) {
            if (!isObj(p) || typeof p.progressive_url !== 'string') continue;
            const meta = isObj(p.metadata) ? p.metadata : undefined;
            const quality = String(meta?.quality ?? 'SD').toUpperCase();
            addVariant({
              quality,
              label: `${quality} MP4`,
              url: p.progressive_url,
              mime: 'video/mp4',
              hasAudio: true,
            });
          }
        }
      }
      if (typeof rec.browser_native_hd_url === 'string') {
        addVariant({ quality: 'HD', label: 'HD MP4', url: rec.browser_native_hd_url, mime: 'video/mp4', hasAudio: true });
      }
      if (typeof rec.browser_native_sd_url === 'string') {
        addVariant({ quality: 'SD', label: 'SD MP4', url: rec.browser_native_sd_url, mime: 'video/mp4', hasAudio: true });
      }
      if (typeof rec.playable_url_quality_hd === 'string') {
        addVariant({ quality: 'HD', label: 'HD MP4', url: rec.playable_url_quality_hd, mime: 'video/mp4', hasAudio: true });
      }
      if (typeof rec.playable_url === 'string') {
        addVariant({ quality: 'SD', label: 'SD MP4', url: rec.playable_url, mime: 'video/mp4', hasAudio: true });
      }
      if (!durationSec && typeof rec.playable_duration_in_ms === 'number' && rec.playable_duration_in_ms > 0) {
        durationSec = Math.round(rec.playable_duration_in_ms / 1000);
      }
      if (!thumbnail && isObj(rec.preferred_thumbnail) && isObj(rec.preferred_thumbnail.image) && typeof rec.preferred_thumbnail.image.uri === 'string') {
        thumbnail = rec.preferred_thumbnail.image.uri;
      }
      if (!title && isObj(rec.message) && typeof rec.message.text === 'string' && rec.message.text.trim()) {
        title = rec.message.text.trim().slice(0, 120);
      }
      if (!author && isObj(rec.owner) && typeof rec.owner.name === 'string') {
        author = rec.owner.name;
      }
    } else {
      if (Array.isArray(rec.video_versions)) {
        for (const vv of rec.video_versions) {
          if (!isObj(vv) || typeof vv.url !== 'string') continue;
          const w = typeof vv.width === 'number' ? vv.width : undefined;
          const h = typeof vv.height === 'number' ? vv.height : undefined;
          addVariant({
            quality: w && h ? `${w}x${h}` : 'MP4',
            label: w && h ? `MP4 (${w}x${h})` : 'MP4',
            url: vv.url,
            width: w,
            height: h,
            mime: 'video/mp4',
            hasAudio: true,
          });
        }
      }
      if (typeof rec.video_url === 'string') {
        addVariant({ quality: 'HD', label: 'HD MP4', url: rec.video_url, mime: 'video/mp4', hasAudio: true });
      }
      if (!thumbnail && typeof rec.display_url === 'string') thumbnail = rec.display_url;
      if (!thumbnail && isObj(rec.image_versions2) && Array.isArray(rec.image_versions2.candidates) && isObj(rec.image_versions2.candidates[0]) && typeof rec.image_versions2.candidates[0].url === 'string') {
        thumbnail = rec.image_versions2.candidates[0].url;
      }
      if (!title && isObj(rec.caption) && typeof rec.caption.text === 'string') {
        title = rec.caption.text.trim().slice(0, 120);
      }
      if (!author && typeof rec.username === 'string' && rec.username) author = rec.username;
    }

    for (const v of Object.values(rec)) walk(v);
  };

  for (const r of roots) walk(r);

  // Regex fallback on raw HTML for script blobs outside application/json
  if (platform === 'facebook') {
    const fbRegexes: Array<[RegExp, string]> = [
      [/"progressive_url":"(https:[^"]+)"/g, 'HD'],
      [/"browser_native_hd_url":"(https:[^"]+)"/g, 'HD'],
      [/"playable_url_quality_hd":"(https:[^"]+)"/g, 'HD'],
      [/"browser_native_sd_url":"(https:[^"]+)"/g, 'SD'],
      [/"playable_url":"(https:[^"]+)"/g, 'SD'],
    ];
    for (const [re, q] of fbRegexes) {
      let m: RegExpExecArray | null;
      while ((m = re.exec(html)) !== null) {
        if (m[1]) addVariant({ quality: q, label: `${q} MP4`, url: m[1], mime: 'video/mp4', hasAudio: true });
      }
    }
  } else {
    const re = /"video_url":"(https:[^"]+)"/g;
    let m: RegExpExecArray | null;
    while ((m = re.exec(html)) !== null) {
      if (m[1]) addVariant({ quality: 'HD', label: 'HD MP4', url: m[1], mime: 'video/mp4', hasAudio: true });
    }
  }

  if (platform === 'facebook') {
    variants.sort((a, b) => (a.quality.includes('HD') ? 0 : 1) - (b.quality.includes('HD') ? 0 : 1));
  } else {
    variants.sort((a, b) => (b.width ?? 0) * (b.height ?? 0) - (a.width ?? 0) * (a.height ?? 0));
    if (variants[0] && variants[0].label === 'MP4') variants[0].label = 'HD MP4';
  }

  return {
    ok: variants.length > 0,
    platform,
    sourceUrl,
    title: title || (platform === 'facebook' ? 'Facebook Video' : 'Instagram Video'),
    thumbnail,
    author: author || undefined,
    durationSec,
    variants,
    error: variants.length > 0 ? undefined : 'Không tìm thấy link MP4 trực tiếp (video có thể riêng tư, chưa đăng nhập hoặc dùng luồng DRM/DASH).',
  };
}

export function extractIgVideoFromApiJson(json: unknown, sourceUrl: string): VideoExtractResult {
  const empty: VideoExtractResult = {
    ok: false,
    platform: 'instagram',
    sourceUrl,
    title: 'Instagram Video',
    thumbnail: '',
    variants: [],
    error: 'Không tìm thấy video trong phản hồi API Instagram.',
  };
  if (!isObj(json) || !Array.isArray(json.items) || !isObj(json.items[0])) return empty;

  const item = json.items[0];
  const caption = isObj(item.caption) && typeof item.caption.text === 'string' ? item.caption.text.trim().slice(0, 120) : '';
  const author = isObj(item.user) && typeof item.user.username === 'string' ? item.user.username : undefined;
  const thumb =
    isObj(item.image_versions2) &&
    Array.isArray(item.image_versions2.candidates) &&
    isObj(item.image_versions2.candidates[0]) &&
    typeof item.image_versions2.candidates[0].url === 'string'
      ? item.image_versions2.candidates[0].url
      : '';
  const durationSec = typeof item.video_duration === 'number' ? Math.round(item.video_duration) : undefined;

  const seen = new Set<string>();
  const variants: VideoVariant[] = [];
  const pushVersions = (list: unknown, prefix = '') => {
    if (!Array.isArray(list)) return;
    for (const vv of list) {
      if (!isObj(vv) || typeof vv.url !== 'string') continue;
      const url = unescapeMediaUrl(vv.url);
      if (!isHttpUrl(url) || seen.has(url)) continue;
      seen.add(url);
      const w = typeof vv.width === 'number' ? vv.width : undefined;
      const h = typeof vv.height === 'number' ? vv.height : undefined;
      variants.push({
        quality: w && h ? `${w}x${h}` : 'MP4',
        label: `${prefix}${w && h ? `MP4 (${w}x${h})` : 'MP4'}`,
        url,
        width: w,
        height: h,
        mime: 'video/mp4',
        hasAudio: true,
      });
    }
  };

  pushVersions(item.video_versions);
  if (Array.isArray(item.carousel_media)) {
    item.carousel_media.forEach((cm, idx) => {
      if (isObj(cm)) pushVersions(cm.video_versions, `Slide ${idx + 1} • `);
    });
  }

  variants.sort((a, b) => (b.width ?? 0) * (b.height ?? 0) - (a.width ?? 0) * (a.height ?? 0));
  if (variants.length === 0) return empty;
  return {
    ok: true,
    platform: 'instagram',
    sourceUrl,
    title: caption || (author ? `Instagram • @${author}` : 'Instagram Video'),
    thumbnail: thumb,
    author,
    durationSec,
    variants,
  };
}

export function extractIgSessionFromHtml(html: string): IgSessionTokens {
  const csrfMatch =
    html.match(/"csrf_token":"([^"]+)"/) ??
    html.match(/\\"csrf_token\\":\\"([^\\"]+)\\"/);
  const csrfToken = csrfMatch?.[1] ?? '';

  const idMatch =
    html.match(/"viewerId":"(\d{5,})"/) ??
    html.match(/"actorID":"(\d{5,})"/) ??
    html.match(/"id":"(\d{5,})","is_business_account"/) ??
    html.match(/"ds_user_id":"(\d{5,})"/);
  const userId = idMatch?.[1] ?? '';

  const userMatch = html.match(/"username":"([a-zA-Z0-9._]{1,40})"/);
  const username = userMatch?.[1] ?? '';

  const fullMatch = html.match(/"full_name":"([^"]{0,80})"/);
  const fullName = fullMatch?.[1] ? decodeJsonUnicode(fullMatch[1]) : '';

  const avatarMatch = html.match(/"profile_pic_url":"(https:[^"]+)"/);
  const avatar = avatarMatch?.[1] ? unescapeHtml(avatarMatch[1]) : '';

  const loggedIn = Boolean(userId && csrfToken);
  return {
    loggedIn,
    userId: loggedIn ? userId : '',
    csrfToken,
    username,
    fullName,
    avatar,
  };
}

export function parseIgFriendshipUsers(json: unknown): { users: IgUserItem[]; nextMaxId: string | null } {
  if (!json || typeof json !== 'object') return { users: [], nextMaxId: null };
  const rec = json as { users?: Array<Record<string, unknown>>; next_max_id?: string | number | null };
  const rawUsers = Array.isArray(rec.users) ? rec.users : [];
  const users: IgUserItem[] = rawUsers
    .map((u) => {
      const id = String(u.pk ?? u.id ?? '');
      const username = typeof u.username === 'string' ? u.username : '';
      if (!id || !username) return null;
      return {
        id,
        username,
        fullName: typeof u.full_name === 'string' ? u.full_name : username,
        avatar: typeof u.profile_pic_url === 'string' ? u.profile_pic_url : '',
        isVerified: Boolean(u.is_verified),
        isPrivate: Boolean(u.is_private),
      };
    })
    .filter((x): x is IgUserItem => x !== null);
  const nextMaxId = rec.next_max_id !== undefined && rec.next_max_id !== null ? String(rec.next_max_id) : null;
  return { users, nextMaxId };
}

export function computeIgComparison(followers: IgUserItem[], following: IgUserItem[]) {
  const followerSet = new Set(followers.map((u) => u.id));
  const followingSet = new Set(following.map((u) => u.id));
  return {
    notFollowingBack: following.filter((u) => !followerSet.has(u.id)),
    mutual: following.filter((u) => followerSet.has(u.id)),
    fans: followers.filter((u) => !followingSet.has(u.id)),
  };
}
