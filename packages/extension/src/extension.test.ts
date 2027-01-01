import { describe, expect, it } from 'vitest';
import { DEFAULT_PLATFORM_RULES, DEFAULT_SETTINGS } from '@shieldvn/shared';
import { buildDynamicDnrRules, isFocusScheduleActive } from './background/dnrManager.js';
import {
  computeIgComparison,
  computeJazoest,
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
} from './background/socialParsers.js';
import {
  looksLikePotentialPrivacyCall,
  matchHttpPrivacyBlock,
  matchWsPrivacyBlock,
  type MainWorldConfig,
} from './content/injected/matcher.js';
import {
  calcSleepCycles,
  contrastRatio,
  csvToJson,
  curlToCode,
  diffLines,
  explainCron,
  generateUuidV7,
  gmailDotTrick,
  hexToRgb,
  jsonToDelimited,
  rgbToCmyk,
  wordStats,
} from './pages/dashboard/freetools/logic.js';

function makeCfg(overrides: Partial<MainWorldConfig>): MainWorldConfig {
  return {
    enabled: true,
    platform: 'facebook',
    debugInspector: false,
    facebook: { blockSeen: false, blockTyping: false, blockStorySeen: false, preventAutoReload: false },
    zalo: { blockSeen: false, blockTyping: false },
    instagram: { blockSeen: false, blockTyping: false, blockStorySeen: false },
    rules: DEFAULT_PLATFORM_RULES,
    ...overrides,
  };
}

describe('@shieldvn/extension background logic', () => {
  it('evaluates normal and overnight Focus Schedules accurately', () => {
    const mon10am = new Date(2026, 0, 5, 10, 0);
    const mon23pm = new Date(2026, 0, 5, 23, 0);
    const sun10am = new Date(2026, 0, 4, 10, 0);
    const daySchedule = { enabled: true, days: [1, 2, 3, 4, 5], startHHMM: '09:00', endHHMM: '11:30', domains: ['facebook.com'] };
    expect(isFocusScheduleActive(daySchedule, mon10am)).toBe(true);
    expect(isFocusScheduleActive(daySchedule, mon23pm)).toBe(false);
    expect(isFocusScheduleActive(daySchedule, sun10am)).toBe(false);
    const nightSchedule = { enabled: true, days: [1], startHHMM: '22:00', endHHMM: '06:00', domains: ['tiktok.com'] };
    expect(isFocusScheduleActive(nightSchedule, mon23pm)).toBe(true);
    expect(isFocusScheduleActive(nightSchedule, mon10am)).toBe(false);
  });

  it('builds ALLOW whitelist rules with higher priority than BLOCK rules', () => {
    const rules = buildDynamicDnrRules(
      { ...DEFAULT_SETTINGS, enabled: true, whitelist: ['https://www.safe.example/page'], customBlacklist: ['*.evil.example'] },
      true,
    );
    const allow = rules.find((r) => r.action.type === 'allow');
    const block = rules.find((r) => r.action.type === 'block' && r.condition.requestDomains?.includes('evil.example'));
    expect(allow?.condition.requestDomains).toEqual(['safe.example']);
    expect(allow?.priority).toBeGreaterThan(block?.priority ?? 0);
    expect(block).toBeTruthy();
  });

  it('returns empty DNR rules when master shield is disabled', () => {
    expect(buildDynamicDnrRules({ ...DEFAULT_SETTINGS, enabled: false, customBlacklist: ['evil.example'] }, true)).toEqual([]);
  });
});

describe('Story Seen & Privacy matcher', () => {
  it('blocks Facebook Story Seen mutations only when enabled and ignores normal feed queries', () => {
    const on = makeCfg({ platform: 'facebook', facebook: { blockSeen: false, blockTyping: false, blockStorySeen: true, preventAutoReload: false } });
    const off = makeCfg({ platform: 'facebook' });
    expect(matchHttpPrivacyBlock(on, 'https://www.facebook.com/api/graphql/', 'fb_api_req_friendly_name=StoriesUpdateSeenStateMutation')).toBe('fb_story_seen');
    expect(matchHttpPrivacyBlock(on, 'https://www.facebook.com/api/graphql/', 'fb_api_req_friendly_name=StoriesReaderUpdateSeenStateMutation')).toBe('fb_story_seen');
    expect(matchHttpPrivacyBlock(on, 'https://www.facebook.com/api/graphql/', 'stories_update_seen_state=1')).toBe('fb_story_seen');
    expect(matchHttpPrivacyBlock(off, 'https://www.facebook.com/api/graphql/', 'fb_api_req_friendly_name=StoriesUpdateSeenStateMutation')).toBeNull();
    expect(matchHttpPrivacyBlock(on, 'https://www.facebook.com/api/graphql/', 'fb_api_req_friendly_name=CometNewsFeedPaginationQuery')).toBeNull();
    expect(looksLikePotentialPrivacyCall('https://www.facebook.com/api/graphql/', 'StoriesUpdateSeenStateMutation')).toBe(true);
  });

  it('blocks Instagram Story Seen, DM read receipt, and MQTT WS typing signals', () => {
    const cfg = makeCfg({ platform: 'instagram', instagram: { blockSeen: true, blockTyping: true, blockStorySeen: true } });
    expect(matchHttpPrivacyBlock(cfg, 'https://www.instagram.com/api/graphql', 'fb_api_req_friendly_name=PolarisStoriesV3SeenMutation')).toBe('ig_story_seen');
    expect(matchHttpPrivacyBlock(cfg, 'https://www.instagram.com/api/v1/stories/reel/seen', 'reel_id=1')).toBe('ig_story_seen');
    expect(matchHttpPrivacyBlock(cfg, 'https://www.instagram.com/api/graphql', 'variables={"viewSeenAt":123}')).toBe('ig_story_seen');
    expect(matchHttpPrivacyBlock(cfg, 'https://www.instagram.com/api/graphql', 'useIGDMarkThreadAsReadValidationMutation')).toBe('ig_seen');
    expect(matchWsPrivacyBlock(cfg, 'wss://gateway.instagram.com/ws/realtime', '{"topic":"typing_activity","on":true}')).toBe('ig_typing');
  });

  it('blocks Zalo Web WS seen and typing markers', () => {
    const cfg = makeCfg({ platform: 'zalo', zalo: { blockSeen: true, blockTyping: true } });
    expect(matchWsPrivacyBlock(cfg, 'wss://ws.chat.zalo.me/', '{"cmd":501,"subCmd":1}')).toBe('zalo_seen');
    expect(matchWsPrivacyBlock(cfg, 'wss://ws.chat.zalo.me/', '{"cmd":502,"type":"typing"}')).toBe('zalo_typing');
  });
});

describe('Free Tools pure logic', () => {
  it('generates Gmail dot variants and computes WCAG contrast & color conversions', () => {
    const dots = gmailDotTrick('abcd@gmail.com', 10);
    expect(dots.length).toBe(8);
    expect(dots[0]).toBe('abcd@gmail.com');
    expect(dots.some((d) => d.includes('.'))).toBe(true);
    expect(contrastRatio('#000000', '#ffffff')).toBe(21);
    expect(rgbToCmyk(hexToRgb('#000000')!)).toEqual({ c: 0, m: 0, y: 0, k: 100 });
  });

  it('converts CSV/JSON/TSV, parses cron, converts curl, diffs lines, UUID v7, sleep, words', () => {
    const parsed = csvToJson('name,note\nAn,"hello, world"');
    expect(parsed).toEqual([{ name: 'An', note: 'hello, world' }]);
    expect(jsonToDelimited(parsed, ',')).toContain('"hello, world"');
    expect(explainCron('0 9 * * 1-5', new Date(2026, 0, 1, 0, 0)).nextRuns.length).toBe(5);
    expect(curlToCode(`curl -X POST https://api.test/x -H 'X-A: 1' -d 'a=1'`, 'fetch')).toContain('method: "POST"');
    expect(diffLines('a\nb', 'a\nc').some((r) => r.type === 'add' && r.text === 'c')).toBe(true);
    expect(generateUuidV7()).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    expect(calcSleepCycles('wake', '06:30').length).toBe(4);
    expect(wordStats('Xin chào bạn. Bạn khỏe không?').words).toBe(6);
  });
});

describe('FB & IG socialParsers', () => {
  it('computes jazoest and extracts logged-in vs guest Facebook sessions', () => {
    expect(computeJazoest('AB')).toBe(`2${65 + 66}`);
    const html = `
      "USER_ID":"100012345678901"
      "DTSGInitialData",[],{"token":"AQH_abc:123"}
      "LSD",[],{"token":"lsd_tok"}
      "NAME":"Nguy\\u1ec5n V\\u0103n A","SHORT_NAME":"A"
      "profile_pic_uri":"https:\\/\\/scontent.xx.fbcdn.net\\/pic.jpg?a=1&amp;b=2"
    `;
    const sess = extractFbSessionFromHtml(html);
    expect(sess.loggedIn).toBe(true);
    expect(sess.uid).toBe('100012345678901');
    expect(sess.fbDtsg).toBe('AQH_abc:123');
    expect(sess.lsd).toBe('lsd_tok');
    expect(sess.jazoest).toBe(computeJazoest('AQH_abc:123'));
    expect(sess.name).toBe('Nguyễn Văn A');
    expect(sess.avatar).toBe('https://scontent.xx.fbcdn.net/pic.jpg?a=1&b=2');

    expect(extractFbSessionFromHtml('"USER_ID":"0"').loggedIn).toBe(false);
  });

  it('extracts Facebook entity IDs from URLs and HTML for profile/page/group/post', () => {
    expect(extractFbIdFromUrl('https://www.facebook.com/profile.php?id=1000999888777')).toEqual({ id: '1000999888777', entityType: 'profile' });
    expect(extractFbIdFromUrl('https://www.facebook.com/groups/123456789012/')).toEqual({ id: '123456789012', entityType: 'group' });
    expect(extractFbIdFromUrl('https://www.facebook.com/foo/posts/987654321098/')).toEqual({ id: '987654321098', entityType: 'post' });
    expect(extractFbIdFromUrl('1000111222333')).toEqual({ id: '1000111222333', entityType: 'unknown' });

    const pageRes = extractFbEntityFromHtml(
      '<meta property="og:title" content="ShieldVN Page | Facebook"><meta property="og:image" content="https://img/p.jpg">"pageID":"444555666777"',
      'https://www.facebook.com/shieldvn',
    );
    expect(pageRes.ok).toBe(true);
    expect(pageRes.id).toBe('444555666777');
    expect(pageRes.entityType).toBe('page');
    expect(pageRes.name).toBe('ShieldVN Page');

    const groupRes = extractFbEntityFromHtml('fb://group/333222111000', 'https://www.facebook.com/groups/j2team');
    expect(groupRes.entityType).toBe('group');
    expect(groupRes.id).toBe('333222111000');

    const miss = extractFbEntityFromHtml('<title>Facebook</title>', 'https://www.facebook.com/private');
    expect(miss.ok).toBe(false);
  });

  it('extracts strict connection-scoped Relay data, cursor, totalCount, docIds, and deduplicates', () => {
    const html = `
      <script type="application/json">${JSON.stringify({
        queryID: '7654321098765',
        name: 'FriendsCometListQuery',
        unrelated_feed: { page_info: { has_next_page: true, end_cursor: 'wrong_cursor_from_feed' } },
        viewer: {
          all_friends: {
            count: 2,
            page_info: { has_next_page: true, end_cursor: 'cursor_abc_123' },
            edges: [
              { node: { __typename: 'User', id: '100001', name: 'An Nguyen', friendship_status: 'ARE_FRIENDS', url: 'https://www.facebook.com/an', profile_picture: { uri: 'https://img/1.jpg' } } },
              { node: { __typename: 'User', id: '100001', name: 'An Nguyen', friendship_status: 'ARE_FRIENDS', url: 'https://www.facebook.com/an' } },
            ],
          },
          liked_pages: {
            edges: [
              { node: { __typename: 'Page', id: '200002', name: 'Tech Page', url: 'https://www.facebook.com/tech', category: 'Media', viewer_does_like: true } },
              { node: { __typename: 'Page', id: '200099', name: 'Unliked Page', url: 'https://www.facebook.com/unliked', viewer_does_like: false } },
            ],
          },
          non_admin_groups: {
            edges: [
              { node: { __typename: 'Group', id: '300003', name: 'Dev Group', viewer_join_state: 'MEMBER', profile_picture: { uri: 'https://img/g.jpg' } } },
              { node: { __typename: 'Group', id: '300099', name: 'Suggested Joinable', viewer_join_state: 'CAN_JOIN' } },
            ],
          },
        },
        recommended_pages: {
          edges: [{ node: { __typename: 'Page', id: '299999', name: 'PYML Spam Page' } }],
        },
        suggested_groups: {
          edges: [{ node: { __typename: 'Group', id: '399999', name: 'Suggested Group' } }],
        },
        comments: {
          edges: [
            {
              node: {
                __typename: 'Comment',
                id: '400004',
                author: { name: 'Binh Tran', url: 'https://www.facebook.com/binh' },
                body: { text: 'Inbox em 0912345678 hoac +84987654321 test@example.com' },
                created_time: 1700000000,
              },
            },
          ],
        },
      })}</script>
      <script type="application/json">{not valid json}</script>
    `;
    const blocks = extractRelayJsonBlocks(html);
    expect(blocks.length).toBe(1);

    const friends = extractRelayCollection(blocks, 'friends', { selfUid: '999999' });
    expect(friends.items.length).toBe(1);
    expect(friends.totalCount).toBe(2);
    expect(friends.endCursor).toBe('cursor_abc_123');
    expect(friends.matchedConnections).toEqual(['all_friends']);
    expect(friends.docIds).toEqual({ FriendsCometListQuery: '7654321098765' });

    const pages = extractRelayCollection(blocks, 'liked_pages');
    expect(pages.items.map((p) => p.id)).toEqual(['200002']);
    expect(pages.items[0]?.subtitle).toBe('Media');

    const groups = extractRelayCollection(blocks, 'joined_groups');
    expect(groups.items.map((g) => g.id)).toEqual(['300003']);
    expect(groups.items[0]?.url).toBe('https://www.facebook.com/groups/300003');

    const comments = extractRelayCollection(blocks, 'comments');
    expect(comments.items.length).toBe(1);
    expect(comments.items[0]?.phones).toEqual(['0912345678', '+84987654321']);
    expect(comments.items[0]?.emails).toEqual(['test@example.com']);
  });

  it('prevents friends pollution from self, unfriended chat contacts, PYMK, and notifications', () => {
    const root = {
      viewer: {
        actor: { __typename: 'User', id: '100000', name: 'Me Myself' },
        all_friends: {
          count: 2,
          edges: [
            { node: { __typename: 'User', id: '100001', name: 'Real Friend 1', friendship_status: 'ARE_FRIENDS' } },
            { node: { __typename: 'User', id: '100002', name: 'Real Friend 2', friendship_status: 'ARE_FRIENDS' } },
            { node: { __typename: 'User', id: '100000', name: 'Me Myself', friendship_status: 'ARE_FRIENDS' } },
            { node: { __typename: 'User', id: '100003', name: 'Ex Friend In Cache', friendship_status: 'CAN_REQUEST' } },
          ],
        },
        chat_sidebar_contact_list: {
          edges: [{ node: { __typename: 'User', id: '100004', name: 'Unfriended Chat Contact', friendship_status: 'CAN_REQUEST' } }],
        },
        friending_possibilities: {
          edges: Array.from({ length: 5 }, (_, i) => ({
            node: { __typename: 'User', id: `20000${i}`, name: `PYMK ${i}`, friendship_status: 'CAN_REQUEST' },
          })),
        },
        notifications: {
          edges: [{ node: { __typename: 'User', id: '300001', name: 'Notif Stranger' } }],
        },
      },
    };
    const res = extractRelayCollection([root], 'friends', { selfUid: '100000' });
    expect(res.items.map((x) => x.id)).toEqual(['100001', '100002']);
    expect(res.totalCount).toBe(2);
    expect(res.matchedConnections).toEqual(['all_friends']);
  });

  it('returns 0 friend requests instead of 21 PYMK suggestions when friend_requests is empty', () => {
    const root = {
      viewer: {
        friend_requests: { count: 0, edges: [] },
        friending_possibilities: {
          edges: Array.from({ length: 21 }, (_, i) => ({
            node: { __typename: 'User', id: `5000${i}`, name: `Suggested Person ${i}`, friendship_status: 'CAN_REQUEST' },
          })),
        },
      },
    };
    const res = extractRelayCollection([root], 'requests', { selfUid: '100000' });
    expect(res.items).toEqual([]);
    expect(res.totalCount).toBe(0);
    expect(res.matchedConnections).toEqual(['friend_requests']);
  });

  it('strictly separates sent_requests, managed_groups, liked_pages pageItems, block_list, and saved_items', () => {
    const sentRoot = {
      viewer: {
        friend_requests: { edges: [{ node: { __typename: 'User', id: '600001', name: 'Incoming User', friendship_status: 'INCOMING_REQUEST' } }] },
        friending_possibilities: { edges: [{ node: { __typename: 'User', id: '600002', name: 'PYMK User' } }] },
        outgoing_friend_requests: {
          count: 1,
          edges: [
            { node: { __typename: 'User', id: '600003', name: 'Sent Target', friendship_status: 'OUTGOING_REQUEST' } },
            { node: { __typename: 'User', id: '600004', name: 'Wrong Status', friendship_status: 'ARE_FRIENDS' } },
          ],
        },
      },
    };
    const sent = extractRelayCollection([sentRoot], 'sent_requests', { selfUid: '100000' });
    expect(sent.items.map((x) => x.id)).toEqual(['600003']);

    const groupsRoot = {
      viewer: {
        admin_groups: { edges: [{ node: { __typename: 'Group', id: '700001', name: 'My Admin Group' } }] },
        non_admin_groups: { edges: [{ node: { __typename: 'Group', id: '700002', name: 'Member Only Group' } }] },
        tab_groups_list: {
          edges: [
            { node: { __typename: 'Group', id: '700003', name: 'Mod Group', is_viewer_admin: true } },
            { node: { __typename: 'Group', id: '700004', name: 'Regular Group', is_viewer_admin: false } },
          ],
        },
        suggested_groups: { edges: [{ node: { __typename: 'Group', id: '700005', name: 'Suggested Group', is_viewer_admin: true } }] },
      },
    };
    const managed = extractRelayCollection([groupsRoot], 'managed_groups');
    expect(managed.items.map((x) => x.id)).toEqual(['700001', '700003']);

    const appCollectionPages = {
      node: {
        pageItems: {
          edges: [
            {
              node: {
                title: { text: 'Wrapped Page' },
                url: 'https://www.facebook.com/wrapped',
                image: { uri: 'https://img/w.jpg' },
                node: { __typename: 'Page', id: '800001', viewer_does_like: true },
              },
            },
          ],
        },
      },
    };
    expect(extractRelayCollection([appCollectionPages], 'liked_pages').items.map((x) => x.id)).toEqual(['800001']);

    const blockAndSaved = {
      viewer: {
        blocked_users: {
          edges: [
            { node: { __typename: 'User', id: '900001', name: 'Blocked Spammer' } },
            { node: { __typename: 'User', id: '100000', name: 'Self' } },
            { node: { __typename: 'User', id: '900002', name: 'Current Friend', friendship_status: 'ARE_FRIENDS' } },
          ],
        },
        saved_items: {
          edges: [
            {
              node: {
                __typename: 'SaveDashboardItem',
                id: 'save_12345',
                savable_title: { text: 'Saved Video Guide' },
                savable_permalink: 'https://www.facebook.com/watch/?v=123',
                savable_image: { uri: 'https://img/s.jpg' },
              },
            },
          ],
        },
      },
    };
    expect(extractRelayCollection([blockAndSaved], 'block_list', { selfUid: '100000' }).items.map((x) => x.id)).toEqual(['900001']);
    expect(extractRelayCollection([blockAndSaved], 'saved_items').items.map((x) => x.id)).toEqual(['save_12345']);
  });

  it('parses for(;;); prefixed NDJSON GraphQL responses cleanly', () => {
    const raw = 'for (;;);{"data":{"a":1}}\n{"data":{"b":2}}\nnot-json\n';
    expect(parseFbJsonChunks(raw)).toEqual([{ data: { a: 1 } }, { data: { b: 2 } }]);
  });

  it('decodes Instagram shortcodes and extracts FB/IG video URLs', () => {
    expect(shortcodeToIgMediaId('https://www.instagram.com/reel/B-084p7hB8u/')).toMatch(/^\d+$/);
    expect(shortcodeToIgMediaId('invalid$code!')).toBe('');

    const fbHtml = `
      <meta property="og:title" content="Test Video | Facebook">
      <meta property="og:image" content="https://img/thumb.jpg">
      <script type="application/json">${JSON.stringify({
        videoDeliveryResponseFragment: {
          videoDeliveryResponseResult: {
            progressive_urls: [
              { progressive_url: 'https://video.xx.fbcdn.net/sd.mp4', metadata: { quality: 'SD' } },
              { progressive_url: 'https://video.xx.fbcdn.net/hd.mp4', metadata: { quality: 'HD' } },
            ],
          },
        },
        browser_native_hd_url: 'https://video.xx.fbcdn.net/legacy_hd.mp4',
        playable_url_quality_hd: 'https://video.xx.fbcdn.net/playable_hd.mp4',
        playable_duration_in_ms: 15200,
      })}</script>
    `;
    const fbVid = extractVideoMediaFromHtml(fbHtml, 'https://www.facebook.com/watch/?v=1', 'facebook');
    expect(fbVid.ok).toBe(true);
    expect(fbVid.durationSec).toBe(15);
    expect(fbVid.variants[0]?.quality).toBe('HD');
    expect(fbVid.variants.length).toBe(4);

    const igHtml = `<script type="application/json">${JSON.stringify({ xdt_shortcode_media: { video_url: 'https://scontent.cdninstagram.com/ig.mp4', username: 'creator' } })}</script>`;
    const igVid = extractVideoMediaFromHtml(igHtml, 'https://www.instagram.com/reel/abc/', 'instagram');
    expect(igVid.ok).toBe(true);
    expect(igVid.author).toBe('creator');
    expect(igVid.variants[0]?.url).toBe('https://scontent.cdninstagram.com/ig.mp4');

    const igApi = extractIgVideoFromApiJson(
      {
        items: [
          {
            caption: { text: 'Reel caption' },
            user: { username: 'reel_author' },
            video_duration: 12.6,
            video_versions: [
              { url: 'https://scontent.cdninstagram.com/low.mp4', width: 480, height: 854 },
              { url: 'https://scontent.cdninstagram.com/high.mp4', width: 1080, height: 1920 },
            ],
          },
        ],
      },
      'https://www.instagram.com/reel/abc/',
    );
    expect(igApi.ok).toBe(true);
    expect(igApi.author).toBe('reel_author');
    expect(igApi.durationSec).toBe(13);
    expect(igApi.variants[0]?.width).toBe(1080);
  });

  it('extracts Instagram session, parses friendship users, and computes follow comparisons', () => {
    const igSess = extractIgSessionFromHtml(
      '"csrf_token":"tok123" "viewerId":"555666777" "username":"minh.vn" "full_name":"Minh" "profile_pic_url":"https:\\/\\/ig\\/a.jpg"',
    );
    expect(igSess.loggedIn).toBe(true);
    expect(igSess.userId).toBe('555666777');
    expect(igSess.csrfToken).toBe('tok123');
    expect(igSess.username).toBe('minh.vn');
    expect(igSess.avatar).toBe('https://ig/a.jpg');

    const parsed = parseIgFriendshipUsers({
      users: [
        { pk: 1, username: 'alice', full_name: 'Alice', is_verified: true },
        { id: '2', username: 'bob', full_name: 'Bob', is_private: true },
        { pk: 3 },
      ],
      next_max_id: '50',
    });
    expect(parsed.users.length).toBe(2);
    expect(parsed.nextMaxId).toBe('50');

    const cmp = computeIgComparison(
      [{ id: '1', username: 'alice', fullName: 'Alice', avatar: '', isVerified: true, isPrivate: false }, { id: '3', username: 'carol', fullName: 'Carol', avatar: '', isVerified: false, isPrivate: false }],
      parsed.users,
    );
    expect(cmp.mutual.map((u) => u.username)).toEqual(['alice']);
    expect(cmp.notFollowingBack.map((u) => u.username)).toEqual(['bob']);
    expect(cmp.fans.map((u) => u.username)).toEqual(['carol']);
  });
});
