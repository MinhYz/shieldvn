import React from 'react';
import {
  diffSnapshots,
  type FbCollectionKind,
  type FbCollectionResult,
  type ShieldSettings,
  type SnapshotDiff,
  type SocialItem,
  type SocialSnapshot,
} from '@shieldvn/shared';
import { clearSnapshots, getSnapshots, saveSnapshot } from '../../../storage/settings.js';
import { BulkTable, type BulkActionDef } from '../../../ui/BulkTable.js';
import { bg } from '../../../ui/shared.js';

interface PageProps {
  settings: ShieldSettings;
}

const CANONICAL_FB_URLS: Record<FbCollectionKind, string> = {
  friends: 'https://www.facebook.com/friends/list',
  requests: 'https://www.facebook.com/friends/requests',
  sent_requests: 'https://www.facebook.com/friends/requests',
  liked_pages: 'https://www.facebook.com/pages/?category=liked',
  joined_groups: 'https://www.facebook.com/groups/joins/',
  managed_groups: 'https://www.facebook.com/groups/joins/',
  saved_items: 'https://www.facebook.com/saved/',
  block_list: 'https://www.facebook.com/settings/?tab=blocking',
  my_posts: 'https://www.facebook.com/me',
  comments: 'https://www.facebook.com/',
  pending_posts: 'https://www.facebook.com/groups/joins/',
};

function matchesKindUrl(urlStr: string, kind: FbCollectionKind): boolean {
  const u = urlStr.toLowerCase();
  if (!u.includes('facebook.com')) return false;
  if (kind === 'friends') return u.includes('/friends') || u.includes('sk=friends');
  if (kind === 'requests' || kind === 'sent_requests') return u.includes('/friends/requests');
  if (kind === 'liked_pages') return u.includes('/pages') || u.includes('sk=likes');
  if (kind === 'joined_groups' || kind === 'managed_groups') return u.includes('/groups');
  if (kind === 'saved_items') return u.includes('/saved');
  if (kind === 'block_list') return u.includes('/settings') || u.includes('/privacy/blocking');
  return true;
}

function waitForTabComplete(tabId: number, timeoutMs = 15_000): Promise<void> {
  return new Promise((resolve) => {
    const timer = window.setTimeout(() => {
      chrome.tabs.onUpdated.removeListener(onUpdate);
      resolve();
    }, timeoutMs);
    const onUpdate = (id: number, info: { status?: string }) => {
      if (id === tabId && info.status === 'complete') {
        clearTimeout(timer);
        chrome.tabs.onUpdated.removeListener(onUpdate);
        resolve();
      }
    };
    chrome.tabs.onUpdated.addListener(onUpdate);
  });
}

async function fetchDirectCollection(kind: FbCollectionKind, opts?: { postUrl?: string; groupId?: string; maxPages?: number }) {
  return await bg<FbCollectionResult>({
    type: 'FB_FETCH_COLLECTION',
    kind,
    ...opts,
  });
}

export async function collectFromActiveFbTab(
  kind: FbCollectionKind,
  opts?: { autoOpen?: boolean },
): Promise<FbCollectionResult> {
  const fail = (error: string): FbCollectionResult => ({
    ok: false,
    items: [],
    totalCount: null,
    hasMore: false,
    endCursor: null,
    matchedConnections: [],
    learnedDocIds: 0,
    source: 'active_tab',
    error,
  });

  const tabs = await chrome.tabs.query({});
  let tab = tabs.find((t) => matchesKindUrl(t.url ?? '', kind));
  if (!tab?.id) {
    if (!opts?.autoOpen) {
      return fail('Không tìm thấy tab Facebook đúng trang. Hãy bấm "Mở & Quét đầy đủ (Auto Tab)" để tự mở đúng trang và quét.');
    }
    const created = await chrome.tabs.create({ url: CANONICAL_FB_URLS[kind], active: true });
    if (!created.id) return fail('Không mở được tab Facebook mới.');
    await waitForTabComplete(created.id, 15_000);
    // Allow Comet SPA hydration & initial GraphQL calls to settle
    await new Promise((r) => setTimeout(r, 1800));
    tab = created;
  }

  const res = (await chrome.tabs.sendMessage(tab.id!, { type: 'POWER_DEEP_COLLECT', action: kind, maxScrolls: 20 }).catch(() => null)) as
    | {
        ok: boolean;
        items: SocialItem[];
        totalCount?: number | null;
        hasMore?: boolean;
        matchedConnections?: string[];
        source?: string;
        error?: string;
      }
    | null;
  if (!res) return fail('Không kết nối được tab Facebook. Hãy tải lại (F5) tab đó rồi thử lại.');
  if (!res.ok) return fail(res.error ?? 'Không quét được tab Facebook.');
  return {
    ok: true,
    items: res.items ?? [],
    totalCount: res.totalCount ?? null,
    hasMore: Boolean(res.hasMore),
    endCursor: null,
    matchedConnections: res.matchedConnections ?? [],
    learnedDocIds: 0,
    source: res.source ?? 'active_tab',
    needsTabSync: Boolean(res.hasMore),
  };
}

export function formatCollectionStatus(res: FbCollectionResult, unit = 'mục'): string {
  const countPart = res.totalCount !== null ? `${res.items.length} / ${res.totalCount} ${unit}` : `${res.items.length} ${unit}`;
  const srcPart = res.matchedConnections.length > 0 ? ` • nguồn: ${res.matchedConnections.join(', ')}` : ` • ${res.source}`;
  const learnPart = res.learnedDocIds > 0 ? ` • tự học +${res.learnedDocIds} doc_id` : '';
  return `Đã tải ${countPart}${srcPart}${learnPart}.`;
}

async function runFbMutation(operation: string, variables: Record<string, unknown>) {
  return await bg<{ ok: boolean; status?: number; needsDocId?: boolean; error?: string }>({
    type: 'FB_RUN_MUTATION',
    operation,
    variables,
  });
}

export function FriendsPage({ settings }: PageProps) {
  const [sub, setSub] = React.useState<'friends' | 'unfriend' | 'requests' | 'sent'>('friends');
  const [friends, setFriends] = React.useState<SocialItem[]>([]);
  const [friendsMeta, setFriendsMeta] = React.useState<{ hasMore: boolean; totalCount: number | null; hint?: string } | null>(null);
  const [requests, setRequests] = React.useState<SocialItem[]>([]);
  const [sent, setSent] = React.useState<SocialItem[]>([]);
  const [snapshots, setSnapshots] = React.useState<SocialSnapshot[]>([]);
  const [diff, setDiff] = React.useState<SnapshotDiff | null>(null);
  const [status, setStatus] = React.useState('');
  const [hint, setHint] = React.useState('');
  const [loading, setLoading] = React.useState(false);

  React.useEffect(() => {
    void getSnapshots().then((list) => setSnapshots(list.filter((s) => s.platform === 'facebook' && s.kind === 'friends')));
  }, []);

  const saveCurrentFriendsSnapshot = async (items: SocialItem[], complete: boolean) => {
    if (items.length === 0) return;
    const snap: SocialSnapshot = {
      id: `fb-fr-${Date.now()}`,
      platform: 'facebook',
      kind: 'friends',
      takenAt: Date.now(),
      complete,
      items: items.map((x) => ({ id: x.id, name: x.name, extra: x.url })),
    };
    const prevComplete = snapshots.find((s) => s.complete !== false) ?? snapshots[0];
    setDiff(diffSnapshots(prevComplete, snap));
    const all = await saveSnapshot(snap);
    setSnapshots(all.filter((s) => s.platform === 'facebook' && s.kind === 'friends'));
  };

  const loadKind = async (kind: 'friends' | 'requests' | 'sent_requests', mode: 'direct' | 'auto_tab') => {
    setLoading(true);
    setHint('');
    setStatus(`Đang tải ${kind} (${mode === 'direct' ? 'phiên trực tiếp' : 'mở & cuộn tab Facebook'})...`);
    const res = mode === 'direct' ? await fetchDirectCollection(kind) : await collectFromActiveFbTab(kind, { autoOpen: true });
    if (res.ok) {
      if (kind === 'friends') {
        setFriends(res.items);
        setFriendsMeta({ hasMore: res.hasMore, totalCount: res.totalCount, hint: res.hint });
      } else if (kind === 'requests') {
        setRequests(res.items);
      } else {
        setSent(res.items);
      }
      setStatus(formatCollectionStatus(res, kind === 'friends' ? 'bạn bè' : 'lời mời'));
      if (res.hint) setHint(res.hint);
      else if (res.hasMore) setHint('Danh sách chưa tải hết — bấm "Mở & Quét đầy đủ (Auto Tab)" để tránh báo sai.');

      // Only auto-save snapshot when list is complete to prevent false unfriend alarms
      if (kind === 'friends' && !res.hasMore && res.items.length > 0 && res.matchedConnections.length > 0) {
        await saveCurrentFriendsSnapshot(res.items, true);
      }
    } else {
      setStatus(`Lỗi: ${res.error}`);
    }
    setLoading(false);
  };

  const wipeOldSnapshots = async () => {
    if (!window.confirm('Xóa toàn bộ lịch sử Snapshot bạn bè Facebook cũ (để bắt đầu sạch sau khi vá lỗi)?')) return;
    const rest = await clearSnapshots('facebook', 'friends');
    setSnapshots(rest.filter((s) => s.platform === 'facebook' && s.kind === 'friends'));
    setDiff(null);
    setStatus('Đã xóa lịch sử Snapshot cũ.');
  };

  const unfriendActions: BulkActionDef[] = [
    {
      id: 'unfriend',
      label: 'Hủy kết bạn',
      danger: true,
      confirmText: (n) => `Xác nhận hủy kết bạn với ${n} người bằng tốc độ an toàn?`,
      runItem: (it) => runFbMutation('FriendingCometUnfriendMutation', { input: { unfriended_user_id: it.id, source: 'bd_friends_tab' } }),
    },
  ];

  const reqActions: BulkActionDef[] = [
    {
      id: 'accept',
      label: 'Chấp nhận',
      runItem: (it) => runFbMutation('FriendingCometFriendRequestConfirmMutation', { input: { friend_requester_id: it.id, source: 'requests_tab' } }),
    },
    {
      id: 'decline',
      label: 'Từ chối',
      danger: true,
      runItem: (it) => runFbMutation('FriendingCometFriendRequestDeleteMutation', { input: { friend_requester_id: it.id, source: 'requests_tab' } }),
    },
  ];

  const sentActions: BulkActionDef[] = [
    {
      id: 'cancel_req',
      label: 'Thu hồi lời mời',
      danger: true,
      runItem: (it) => runFbMutation('FriendingCometFriendRequestCancelMutation', { input: { cancelled_friend_requestee_id: it.id, source: 'outgoing_requests' } }),
    },
  ];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-2xl font-bold">Friends Manager & Unfriend Tracker</h1>
          <p className="text-xs text-zinc-400">Chỉ đọc đúng connection Relay (loại bỏ chat cũ, gợi ý PYMK & chính bạn), hỗ trợ tự mở tab cuộn lấy đủ 100%.</p>
        </div>
        <a href="https://www.facebook.com/friends/list" target="_blank" rel="noreferrer" className="btn-secondary text-xs">Mở trang Bạn bè</a>
      </div>

      <div className="flex flex-wrap gap-1.5">
        {([
          ['friends', `Bạn bè (${friends.length})`],
          ['unfriend', `Unfriend Tracker (${snapshots.length})`],
          ['requests', `Lời mời đến (${requests.length})`],
          ['sent', `Lời mời đã gửi (${sent.length})`],
        ] as const).map(([id, label]) => (
          <button key={id} type="button" onClick={() => setSub(id)} className={`px-3 py-1.5 rounded-lg text-xs border cursor-pointer ${sub === id ? 'bg-emerald-500/15 border-emerald-500 text-emerald-300' : 'bg-zinc-900 border-zinc-800 text-zinc-300'}`}>
            {label}
          </button>
        ))}
      </div>

      {status && <div className="card px-3 py-2 text-xs text-emerald-300">{status}</div>}
      {hint && <div className="card px-3 py-2 text-xs text-amber-300 border-amber-500/35 bg-amber-950/20">⚠ {hint}</div>}

      {sub === 'friends' && (
        <div className="space-y-3">
          <div className="flex flex-wrap gap-2">
            <button type="button" disabled={loading} onClick={() => void loadKind('friends', 'direct')} className="btn-primary text-xs">Tải trực tiếp (FB Session)</button>
            <button type="button" disabled={loading} onClick={() => void loadKind('friends', 'auto_tab')} className="btn-secondary text-xs">Mở & Quét đầy đủ (Auto Tab)</button>
          </div>
          <BulkTable items={friends} settings={settings} exportName="fb-friends" actions={unfriendActions} onItemsRemoved={(ids) => setFriends((prev) => prev.filter((x) => !ids.includes(x.id)))} />
        </div>
      )}

      {sub === 'unfriend' && (
        <div className="space-y-4">
          <div className="flex flex-wrap gap-2">
            <button type="button" disabled={loading} onClick={() => void loadKind('friends', 'auto_tab')} className="btn-primary text-xs">Quét đầy đủ & so sánh (Auto Tab)</button>
            <button type="button" disabled={loading} onClick={() => void loadKind('friends', 'direct')} className="btn-secondary text-xs">Tải nhanh (FB Session)</button>
            {friends.length > 0 && (
              <button type="button" onClick={() => void saveCurrentFriendsSnapshot(friends, !friendsMeta?.hasMore)} className="btn-secondary text-xs">
                Lưu Snapshot hiện tại ({friends.length})
              </button>
            )}
            {snapshots.length > 0 && (
              <button type="button" onClick={() => void wipeOldSnapshots()} className="btn-danger text-xs">
                Xóa lịch sử Snapshot cũ
              </button>
            )}
          </div>
          {diff ? (
            <div className="grid md:grid-cols-3 gap-3 text-xs">
              <div className="card p-4 border-red-500/30"><div className="font-semibold text-red-400 mb-2">Vừa hủy kết bạn / mất ({diff.removed.length})</div>{diff.removed.map((x) => <div key={x.id} className="py-0.5">• {x.name} ({x.id})</div>)}</div>
              <div className="card p-4 border-emerald-500/30"><div className="font-semibold text-emerald-400 mb-2">Bạn mới (+{diff.added.length})</div>{diff.added.map((x) => <div key={x.id} className="py-0.5">• {x.name} ({x.id})</div>)}</div>
              <div className="card p-4"><div className="font-semibold text-zinc-300 mb-2">Giữ nguyên</div><div className="text-2xl font-bold">{diff.unchangedCount}</div></div>
            </div>
          ) : (
            <div className="card p-6 text-xs text-zinc-500">Chụp ít nhất 2 snapshot đầy đủ để xem chính xác ai vừa hủy kết bạn hoặc khóa nick.</div>
          )}
          {snapshots.length > 0 && (
            <div className="card p-4 space-y-1 text-xs">
              <div className="font-semibold mb-1">Lịch sử Snapshot ({snapshots.length})</div>
              {snapshots.slice(0, 10).map((s) => (
                <div key={s.id} className="flex justify-between text-zinc-400">
                  <span>{new Date(s.takenAt).toLocaleString('vi-VN')}</span>
                  <span>
                    {s.items.length} bạn bè {s.complete === false ? <span className="text-amber-400">(chưa đủ)</span> : <span className="text-emerald-400">(đầy đủ)</span>}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {sub === 'requests' && (
        <div className="space-y-3">
          <div className="flex flex-wrap gap-2">
            <button type="button" disabled={loading} onClick={() => void loadKind('requests', 'direct')} className="btn-primary text-xs">Tải lời mời đến (Direct)</button>
            <button type="button" disabled={loading} onClick={() => void loadKind('requests', 'auto_tab')} className="btn-secondary text-xs">Mở & Quét đầy đủ (Auto Tab)</button>
          </div>
          <BulkTable items={requests} settings={settings} exportName="fb-friend-requests" actions={reqActions} onItemsRemoved={(ids) => setRequests((prev) => prev.filter((x) => !ids.includes(x.id)))} />
        </div>
      )}

      {sub === 'sent' && (
        <div className="space-y-3">
          <div className="flex flex-wrap gap-2">
            <button type="button" disabled={loading} onClick={() => void loadKind('sent_requests', 'auto_tab')} className="btn-primary text-xs">Mở & Quét đầy đủ (Auto Tab)</button>
            <button type="button" disabled={loading} onClick={() => void loadKind('sent_requests', 'direct')} className="btn-secondary text-xs">Thử tải trực tiếp (Direct)</button>
          </div>
          <BulkTable items={sent} settings={settings} exportName="fb-sent-requests" actions={sentActions} onItemsRemoved={(ids) => setSent((prev) => prev.filter((x) => !ids.includes(x.id)))} />
        </div>
      )}
    </div>
  );
}

function SimpleFbCollectionPage({
  title,
  desc,
  kind,
  fbUrl,
  settings,
  exportName,
  actions,
}: {
  title: string;
  desc: string;
  kind: FbCollectionKind;
  fbUrl: string;
  settings: ShieldSettings;
  exportName: string;
  actions: BulkActionDef[];
}) {
  const [items, setItems] = React.useState<SocialItem[]>([]);
  const [status, setStatus] = React.useState('');
  const [hint, setHint] = React.useState('');
  const [loading, setLoading] = React.useState(false);

  const load = async (mode: 'direct' | 'auto_tab') => {
    setLoading(true);
    setHint('');
    setStatus('Đang tải dữ liệu...');
    const res = mode === 'direct' ? await fetchDirectCollection(kind) : await collectFromActiveFbTab(kind, { autoOpen: true });
    if (res.ok) {
      setItems(res.items);
      setStatus(formatCollectionStatus(res));
      if (res.hint) setHint(res.hint);
      else if (res.hasMore) setHint('Còn dữ liệu chưa tải hết — bấm "Mở & Quét đầy đủ (Auto Tab)" để cuộn lấy toàn bộ.');
    } else setStatus(`Lỗi: ${res.error}`);
    setLoading(false);
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-2xl font-bold">{title}</h1>
          <p className="text-xs text-zinc-400">{desc}</p>
        </div>
        <a href={fbUrl} target="_blank" rel="noreferrer" className="btn-secondary text-xs">Mở trên Facebook</a>
      </div>
      <div className="flex flex-wrap gap-2">
        <button type="button" disabled={loading} onClick={() => void load('direct')} className="btn-primary text-xs">Tải trực tiếp (FB Session)</button>
        <button type="button" disabled={loading} onClick={() => void load('auto_tab')} className="btn-secondary text-xs">Mở & Quét đầy đủ (Auto Tab)</button>
      </div>
      {status && <div className="card px-3 py-2 text-xs text-emerald-300">{status}</div>}
      {hint && <div className="card px-3 py-2 text-xs text-amber-300 border-amber-500/35 bg-amber-950/20">⚠ {hint}</div>}
      <BulkTable items={items} settings={settings} exportName={exportName} actions={actions} onItemsRemoved={(ids) => setItems((prev) => prev.filter((x) => !ids.includes(x.id)))} />
    </div>
  );
}

export function LikedPagesPage({ settings }: PageProps) {
  return (
    <SimpleFbCollectionPage
      title="Liked Pages"
      desc="Xem toàn bộ Page đã thích và bỏ thích hàng loạt để dọn sạch News Feed."
      kind="liked_pages"
      fbUrl="https://www.facebook.com/pages/?category=liked"
      settings={settings}
      exportName="fb-liked-pages"
      actions={[
        {
          id: 'unlike',
          label: 'Bỏ thích Page',
          danger: true,
          confirmText: (n) => `Bỏ thích ${n} trang đã chọn?`,
          runItem: (it) => runFbMutation('CometPageUnlikeMutation', { input: { page_id: it.id } }),
        },
      ]}
    />
  );
}

export function JoinedGroupsPage({ settings }: PageProps) {
  return (
    <SimpleFbCollectionPage
      title="Joined Groups"
      desc="Liệt kê các nhóm đã tham gia và rời nhóm hàng loạt an toàn."
      kind="joined_groups"
      fbUrl="https://www.facebook.com/groups/joins/"
      settings={settings}
      exportName="fb-joined-groups"
      actions={[
        {
          id: 'leave',
          label: 'Rời nhóm',
          danger: true,
          confirmText: (n) => `Xác nhận rời ${n} nhóm đã chọn?`,
          runItem: (it) => runFbMutation('useGroupLeaveMutation', { input: { group_id: it.id, readd_policy: 'ALLOW_READD' } }),
        },
      ]}
    />
  );
}

export function MyPostsPage({ settings }: PageProps) {
  return (
    <SimpleFbCollectionPage
      title="My Posts"
      desc="Lọc bài viết cá nhân theo từ khóa, xuất JSON, chuyển sang Chỉ mình tôi hoặc xóa hàng loạt."
      kind="my_posts"
      fbUrl="https://www.facebook.com/me"
      settings={settings}
      exportName="fb-my-posts"
      actions={[
        {
          id: 'only_me',
          label: 'Chuyển Chỉ mình tôi',
          runItem: (it) => runFbMutation('PrivacySelectorPrivacyMutation', { input: { story_id: it.id, privacy: 'SELF' } }),
        },
        {
          id: 'delete_post',
          label: 'Xóa bài viết',
          danger: true,
          confirmText: (n) => `Xóa vĩnh viễn ${n} bài viết đã chọn?`,
          runItem: (it) => runFbMutation('useCometTrashStoryMutation', { input: { story_id: it.id } }),
        },
      ]}
    />
  );
}

export function ManagedGroupsPage({ settings }: PageProps) {
  const [groups, setGroups] = React.useState<SocialItem[]>([]);
  const [groupId, setGroupId] = React.useState('');
  const [pending, setPending] = React.useState<SocialItem[]>([]);
  const [groupRules, setGroupRules] = React.useState('Không spam link rút gọn, không rao vay nóng/việc nhẹ lương cao/cờ bạc.');
  const [aiVerdicts, setAiVerdicts] = React.useState<Record<string, string>>({});
  const [status, setStatus] = React.useState('');
  const [hint, setHint] = React.useState('');

  const loadGroups = async (mode: 'direct' | 'auto_tab') => {
    setHint('');
    setStatus('Đang tải nhóm quản trị...');
    const res = mode === 'direct' ? await fetchDirectCollection('managed_groups') : await collectFromActiveFbTab('managed_groups', { autoOpen: true });
    if (res.ok) {
      setGroups(res.items);
      if (res.items[0]) setGroupId(res.items[0].id);
      setStatus(formatCollectionStatus(res, 'nhóm'));
      if (res.hint) setHint(res.hint);
    } else setStatus(`Lỗi: ${res.error}`);
  };

  const loadPending = async () => {
    if (!groupId) return;
    setHint('');
    setStatus('Đang tải bài chờ duyệt...');
    const res = await fetchDirectCollection('pending_posts', { groupId });
    if (res.ok) {
      setPending(res.items);
      setStatus(formatCollectionStatus(res, 'bài chờ duyệt'));
      if (res.hint) setHint(res.hint);
    } else setStatus(`Lỗi: ${res.error}`);
  };

  const evalPendingWithAi = async () => {
    for (const p of pending.slice(0, 10)) {
      const res = await bg<{ ok: boolean; text?: string; error?: string }>({
        type: 'AI_REQUEST',
        payload: { task: 'group_mod', text: p.subtitle || p.name, context: `Nội quy nhóm: ${groupRules}` },
      });
      setAiVerdicts((prev) => ({ ...prev, [p.id]: res.ok ? res.text ?? '' : res.error ?? 'Lỗi AI' }));
    }
  };

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-2xl font-bold">Managed Groups & AI Moderation</h1>
        <p className="text-xs text-zinc-400">Chỉ lấy đúng nhóm bạn làm Quản trị viên/Kiểm duyệt viên (`admin_groups`), duyệt bài và chấm điểm bằng AI (BYOK).</p>
      </div>
      <div className="flex flex-wrap gap-2">
        <button type="button" onClick={() => void loadGroups('direct')} className="btn-primary text-xs">Tải nhóm quản trị (Direct)</button>
        <button type="button" onClick={() => void loadGroups('auto_tab')} className="btn-secondary text-xs">Mở & Quét đầy đủ (Auto Tab)</button>
      </div>
      {status && <div className="card px-3 py-2 text-xs text-emerald-300">{status}</div>}
      {hint && <div className="card px-3 py-2 text-xs text-amber-300 border-amber-500/35 bg-amber-950/20">⚠ {hint}</div>}

      <div className="card p-4 space-y-2 text-xs">
        <div className="flex flex-wrap gap-2 items-center">
          <select value={groupId} onChange={(e) => setGroupId(e.target.value)} className="input flex-1 min-w-[200px]">
            <option value="">-- Chọn Group hoặc nhập ID bên cạnh --</option>
            {groups.map((g) => <option key={g.id} value={g.id}>{g.name} ({g.id})</option>)}
          </select>
          <input value={groupId} onChange={(e) => setGroupId(e.target.value)} placeholder="Group ID số..." className="input w-44 font-mono" />
          <button type="button" onClick={() => void loadPending()} className="btn-primary">Tải bài chờ duyệt</button>
        </div>
        <textarea value={groupRules} onChange={(e) => setGroupRules(e.target.value)} className="input w-full h-16" placeholder="Nội quy nhóm cho AI đánh giá..." />
        {pending.length > 0 && <button type="button" onClick={() => void evalPendingWithAi()} className="btn-secondary">Chạy AI đánh giá ({Math.min(10, pending.length)} bài đầu)</button>}
      </div>

      {Object.keys(aiVerdicts).length > 0 && (
        <div className="card p-3 space-y-2 text-xs">
          <div className="font-semibold text-emerald-400">Kết quả AI duyệt bài</div>
          {pending.filter((p) => aiVerdicts[p.id]).map((p) => (
            <div key={p.id} className="bg-zinc-950 p-2 rounded border border-zinc-800">
              <div className="font-medium truncate">{p.name}</div>
              <div className="text-zinc-300 whitespace-pre-wrap mt-1">{aiVerdicts[p.id]}</div>
            </div>
          ))}
        </div>
      )}

      <BulkTable
        items={pending}
        settings={settings}
        exportName={`fb-pending-${groupId || 'group'}`}
        actions={[
          { id: 'approve', label: 'Duyệt bài', runItem: (it) => runFbMutation('useGroupApprovePendingPostMutation', { input: { group_id: groupId, story_id: it.id } }) },
          { id: 'decline', label: 'Từ chối', danger: true, runItem: (it) => runFbMutation('useGroupDeclinePendingPostMutation', { input: { group_id: groupId, story_id: it.id } }) },
        ]}
        onItemsRemoved={(ids) => setPending((prev) => prev.filter((x) => !ids.includes(x.id)))}
      />
    </div>
  );
}
