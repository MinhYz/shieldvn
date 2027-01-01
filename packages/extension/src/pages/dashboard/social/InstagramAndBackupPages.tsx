import React from 'react';
import { Copy, Download, ExternalLink, Video } from 'lucide-react';
import {
  diffSnapshots,
  type FbCollectionResult,
  type IgUserItem,
  type ShieldSettings,
  type SnapshotDiff,
  type SocialItem,
  type SocialSnapshot,
  type VideoExtractResult,
} from '@shieldvn/shared';
import { getSnapshots, saveSnapshot } from '../../../storage/settings.js';
import { BulkTable, type BulkActionDef } from '../../../ui/BulkTable.js';
import { bg, downloadTextFile } from '../../../ui/shared.js';

interface PageProps {
  settings: ShieldSettings;
  update?: (patch: Partial<ShieldSettings>) => Promise<ShieldSettings>;
  reload?: () => Promise<void>;
}

const toSocialItems = (users: IgUserItem[]): SocialItem[] =>
  users.map((u) => ({
    id: u.id,
    name: `${u.fullName} (@${u.username})${u.isVerified ? ' ✓' : ''}`,
    subtitle: `${u.isPrivate ? 'Riêng tư' : 'Công khai'} • ID: ${u.id}`,
    avatar: u.avatar,
    url: `https://www.instagram.com/${u.username}/`,
  }));

export function InstagramFollowingPage({ settings }: PageProps) {
  const [sub, setSub] = React.useState<'not_back' | 'mutual' | 'fans' | 'tracker'>('not_back');
  const [data, setData] = React.useState<{
    user?: { id: string; username: string; avatar: string };
    followers: IgUserItem[];
    following: IgUserItem[];
    notFollowingBack: IgUserItem[];
    mutual: IgUserItem[];
    fans: IgUserItem[];
    partial: boolean;
  } | null>(null);
  const [snapshots, setSnapshots] = React.useState<SocialSnapshot[]>([]);
  const [diff, setDiff] = React.useState<SnapshotDiff | null>(null);
  const [loading, setLoading] = React.useState(false);
  const [status, setStatus] = React.useState('');

  React.useEffect(() => {
    void getSnapshots().then((all) => setSnapshots(all.filter((s) => s.platform === 'instagram' && s.kind === 'followers')));
  }, []);

  const scan = async () => {
    setLoading(true);
    setStatus('Đang quét Followers & Following từ instagram.com (có giãn nhịp chống giới hạn)...');
    const res = await bg<{
      ok: boolean;
      user?: { id: string; username: string; avatar: string };
      followers: IgUserItem[];
      following: IgUserItem[];
      notFollowingBack: IgUserItem[];
      mutual: IgUserItem[];
      fans: IgUserItem[];
      partial: boolean;
      error?: string;
    }>({ type: 'IG_FETCH_FOLLOW_DATA', maxPages: 12 });
    if (res.ok) {
      setData(res);
      setStatus(`Xong! Following: ${res.following.length} • Followers: ${res.followers.length} • Không follow lại: ${res.notFollowingBack.length}${res.partial ? ' (⚠ Danh sách chưa tải hết do giới hạn trang/rate-limit)' : ''}`);
      if (!res.partial && res.followers.length > 0) {
        const snap: SocialSnapshot = {
          id: `ig-fl-${Date.now()}`,
          platform: 'instagram',
          kind: 'followers',
          takenAt: Date.now(),
          items: res.followers.map((u) => ({ id: u.id, name: `@${u.username}`, extra: u.fullName })),
        };
        setDiff(diffSnapshots(snapshots[0], snap));
        const all = await saveSnapshot(snap);
        setSnapshots(all.filter((s) => s.platform === 'instagram' && s.kind === 'followers'));
      }
    } else {
      setStatus(`Lỗi: ${res.error}`);
    }
    setLoading(false);
  };

  const unfollowActions: BulkActionDef[] = [
    {
      id: 'unfollow',
      label: 'Unfollow',
      danger: true,
      confirmText: (n) => `Xác nhận hủy theo dõi ${n} tài khoản Instagram (có delay an toàn)?`,
      runItem: (it) => bg<{ ok: boolean; status?: number; error?: string }>({ type: 'IG_UNFOLLOW_USER', userId: it.id }),
    },
  ];

  const activeList =
    sub === 'not_back' ? data?.notFollowingBack ?? [] : sub === 'mutual' ? data?.mutual ?? [] : data?.fans ?? [];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-2xl font-bold">Instagram Following & Unfollower Tracker</h1>
          <p className="text-xs text-zinc-400">Quét danh sách Followers/Following thật từ phiên đăng nhập Instagram, tìm ai không follow lại và unfollow an toàn.</p>
        </div>
        <button type="button" disabled={loading} onClick={() => void scan()} className="btn-primary text-xs">
          {loading ? 'Đang quét...' : 'Quét Instagram ngay'}
        </button>
      </div>

      {status && <div className="card px-3 py-2 text-xs text-emerald-300">{status}</div>}

      {data && (
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3 text-xs">
          <div className="card p-3"><div className="text-zinc-400">Following</div><div className="text-xl font-bold mt-1">{data.following.length}</div></div>
          <div className="card p-3"><div className="text-zinc-400">Followers</div><div className="text-xl font-bold mt-1">{data.followers.length}</div></div>
          <div className="card p-3 border-red-500/30"><div className="text-red-400">Không follow lại</div><div className="text-xl font-bold text-red-300 mt-1">{data.notFollowingBack.length}</div></div>
          <div className="card p-3 border-emerald-500/30"><div className="text-emerald-400">Mutual</div><div className="text-xl font-bold text-emerald-300 mt-1">{data.mutual.length}</div></div>
        </div>
      )}

      <div className="flex flex-wrap gap-1.5">
        {([
          ['not_back', 'Không follow lại'],
          ['mutual', 'Theo dõi lẫn nhau'],
          ['fans', 'Chỉ họ follow bạn'],
          ['tracker', `Biến động Followers (${snapshots.length})`],
        ] as const).map(([id, label]) => (
          <button key={id} type="button" onClick={() => setSub(id)} className={`px-3 py-1.5 rounded-lg text-xs border cursor-pointer ${sub === id ? 'bg-emerald-500/15 border-emerald-500 text-emerald-300' : 'bg-zinc-900 border-zinc-800 text-zinc-300'}`}>
            {label}
          </button>
        ))}
      </div>

      {sub === 'tracker' ? (
        diff ? (
          <div className="grid md:grid-cols-2 gap-3 text-xs">
            <div className="card p-4 border-red-500/30"><div className="font-semibold text-red-400 mb-2">Vừa unfollow (-{diff.removed.length})</div>{diff.removed.map((x) => <div key={x.id}>• {x.name}</div>)}</div>
            <div className="card p-4 border-emerald-500/30"><div className="font-semibold text-emerald-400 mb-2">Follower mới (+{diff.added.length})</div>{diff.added.map((x) => <div key={x.id}>• {x.name}</div>)}</div>
          </div>
        ) : (
          <div className="card p-6 text-xs text-zinc-500">Quét ít nhất 2 lần hoàn chỉnh để so sánh ai vừa unfollow bạn.</div>
        )
      ) : (
        <BulkTable
          items={toSocialItems(activeList)}
          settings={settings}
          exportName={`ig-${sub}`}
          actions={sub === 'not_back' || sub === 'mutual' ? unfollowActions : []}
          onItemsRemoved={(ids) =>
            setData((prev) =>
              prev
                ? {
                    ...prev,
                    following: prev.following.filter((u) => !ids.includes(u.id)),
                    notFollowingBack: prev.notFollowingBack.filter((u) => !ids.includes(u.id)),
                    mutual: prev.mutual.filter((u) => !ids.includes(u.id)),
                  }
                : null,
            )
          }
        />
      )}
    </div>
  );
}

export function BackupToolPage({ settings, update, reload }: PageProps) {
  const [picks, setPicks] = React.useState({
    settings: true,
    snapshots: true,
    fb_friends: true,
    fb_liked_pages: true,
    fb_joined_groups: true,
    fb_saved_items: true,
    fb_block_list: false,
    ig_follow: false,
  });
  const [running, setRunning] = React.useState(false);
  const [log, setLog] = React.useState<string[]>([]);

  const runBackup = async () => {
    setRunning(true);
    const out: Record<string, unknown> = { exportedAt: new Date().toISOString(), app: 'ShieldVN v1.0.0' };
    const push = (m: string) => setLog((prev) => [...prev, m]);
    setLog([]);

    if (picks.settings) { out.settings = settings; push('✓ Đã kèm cài đặt ShieldVN'); }
    if (picks.snapshots) { out.snapshots = await getSnapshots(); push('✓ Đã kèm lịch sử Snapshot'); }
    const fbKinds = (['fb_friends', 'fb_liked_pages', 'fb_joined_groups', 'fb_saved_items', 'fb_block_list'] as const).filter((k) => picks[k]);
    for (const key of fbKinds) {
      const kind = key.replace(/^fb_/, '');
      push(`Đang sao lưu ${kind}...`);
      const res = await bg<FbCollectionResult>({ type: 'FB_FETCH_COLLECTION', kind });
      if (res.ok) {
        out[key] = res.items;
        const countLabel = res.totalCount !== null ? `${res.items.length}/${res.totalCount}` : `${res.items.length}`;
        const warn = res.hasMore ? ' ⚠ CHƯA ĐỦ — dùng Auto Tab để lấy trọn bộ' : '';
        push(`✓ ${key}: ${countLabel} mục${warn}`);
      } else push(`✕ ${key}: ${res.error}`);
    }
    if (picks.ig_follow) {
      push('Đang sao lưu Instagram Followers/Following...');
      const res = await bg<{ ok: boolean; followers: IgUserItem[]; following: IgUserItem[]; partial?: boolean; error?: string }>({ type: 'IG_FETCH_FOLLOW_DATA', maxPages: 10 });
      if (res.ok) {
        out.instagram = { followers: res.followers, following: res.following };
        push(`✓ IG: ${res.followers.length} followers, ${res.following.length} following${res.partial ? ' ⚠ chưa tải hết' : ''}`);
      } else push(`✕ IG: ${res.error}`);
    }

    downloadTextFile(`shieldvn-full-backup-${new Date().toISOString().slice(0, 10)}.json`, JSON.stringify(out, null, 2));
    push('🎉 Hoàn tất! Đã tải xuống file backup JSON.');
    setRunning(false);
  };

  const restoreSettings = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const parsed = JSON.parse(await file.text()) as { settings?: Partial<ShieldSettings> };
      if (parsed.settings && update) {
        await update(parsed.settings);
        await reload?.();
        setLog(['✓ Đã khôi phục cài đặt từ file backup!']);
      }
    } catch {
      setLog(['✕ File backup không hợp lệ.']);
    }
  };

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-2xl font-bold">Backup Tool</h1>
        <p className="text-xs text-zinc-400">Sao lưu toàn bộ Bạn bè, Pages, Groups, Saved Items, Block List, Instagram Following và cài đặt ShieldVN thành 1 file JSON duy nhất (100% cục bộ).</p>
      </div>

      <div className="card p-5 grid md:grid-cols-2 gap-3 text-xs">
        {([
          ['settings', 'Cài đặt ShieldVN (Blacklist/Whitelist/Rules)'],
          ['snapshots', 'Lịch sử Snapshots (Unfriend/Unfollower Tracker)'],
          ['fb_friends', 'Facebook Friends'],
          ['fb_liked_pages', 'Facebook Liked Pages'],
          ['fb_joined_groups', 'Facebook Joined Groups'],
          ['fb_saved_items', 'Facebook Saved Items'],
          ['fb_block_list', 'Facebook Block List'],
          ['ig_follow', 'Instagram Followers & Following'],
        ] as const).map(([key, label]) => (
          <label key={key} className="flex items-center gap-2 cursor-pointer py-1">
            <input type="checkbox" checked={picks[key]} onChange={(e) => setPicks({ ...picks, [key]: e.target.checked })} className="accent-emerald-500" />
            <span>{label}</span>
          </label>
        ))}
      </div>

      <div className="flex flex-wrap gap-2">
        <button type="button" disabled={running} onClick={() => void runBackup()} className="btn-primary text-xs">
          {running ? 'Đang sao lưu...' : 'Bắt đầu Backup JSON'}
        </button>
        <label className="btn-secondary text-xs cursor-pointer">
          Khôi phục cài đặt từ Backup
          <input type="file" accept="application/json" onChange={(e) => void restoreSettings(e)} className="hidden" />
        </label>
      </div>

      {log.length > 0 && (
        <div className="card p-4 text-xs font-mono space-y-1 text-zinc-300">
          {log.map((l, i) => <div key={i}>{l}</div>)}
        </div>
      )}
    </div>
  );
}

export function VideoDownloaderPage() {
  const [url, setUrl] = React.useState('');
  const [result, setResult] = React.useState<VideoExtractResult | null>(null);
  const [status, setStatus] = React.useState('');
  const [loading, setLoading] = React.useState(false);

  const analyzeUrl = async () => {
    const clean = url.trim();
    if (!clean) return;
    setLoading(true);
    setStatus('Đang phân tích video từ phiên Facebook/Instagram...');
    const res = await bg<VideoExtractResult>({ type: 'SOCIAL_EXTRACT_VIDEO', url: clean });
    setResult(res);
    setStatus(res.ok ? `Tìm thấy ${res.variants.length} chất lượng MP4.` : `Lỗi: ${res.error ?? 'Không tìm thấy video.'}`);
    setLoading(false);
  };

  const analyzeActiveTab = async () => {
    setLoading(true);
    setStatus('Đang đọc video từ tab Facebook/Instagram đang mở...');
    const tabs = await chrome.tabs.query({});
    const target =
      tabs.find((t) => t.active && /(facebook\.com|instagram\.com)/i.test(t.url ?? '')) ??
      tabs.find((t) => /(facebook\.com|instagram\.com)\/(reel|reels|watch|videos|p|tv|stories)/i.test(t.url ?? '')) ??
      tabs.find((t) => /(facebook\.com|instagram\.com)/i.test(t.url ?? ''));
    if (!target?.id) {
      setStatus('Không tìm thấy tab Facebook hoặc Instagram đang mở.');
      setLoading(false);
      return;
    }
    if (target.url) setUrl(target.url);
    const res = (await chrome.tabs.sendMessage(target.id, { type: 'POWER_EXTRACT_VIDEO' }).catch(() => null)) as VideoExtractResult | null;
    if (!res) {
      setStatus('Không kết nối được tab. Hãy tải lại (F5) tab FB/IG rồi thử lại.');
    } else {
      setResult(res);
      setStatus(res.ok ? `Tìm thấy ${res.variants.length} chất lượng MP4 từ tab đang mở.` : `Lỗi: ${res.error ?? 'Không tìm thấy video.'}`);
    }
    setLoading(false);
  };

  const downloadVariant = async (mediaUrl: string, quality: string, platform: string) => {
    const safeQ = quality.replace(/[^a-zA-Z0-9_-]/g, '').toLowerCase() || 'mp4';
    const filename = `shieldvn-${platform}-${safeQ}-${Date.now()}.mp4`;
    const res = await bg<{ ok: boolean; error?: string }>({ type: 'DOWNLOAD_MEDIA_URL', url: mediaUrl, filename });
    setStatus(res.ok ? `Đã bắt đầu tải xuống: ${filename}` : `Không tải được: ${res.error}`);
  };

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-2xl font-bold flex items-center gap-2">
          <Video className="w-6 h-6 text-emerald-400" />
          Download Videos (Facebook & Instagram)
        </h1>
        <p className="text-xs text-zinc-400">
          Trích xuất link MP4 gốc (HD/SD) từ Facebook Video/Reel/Watch/Story & Instagram Reel/Post — tải trực tiếp từ CDN Meta, không qua bên thứ 3.
        </p>
      </div>

      <div className="card p-4 space-y-3 text-xs">
        <div className="flex flex-wrap gap-2">
          <input
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            placeholder="https://www.facebook.com/reel/... hoặc https://www.instagram.com/reel/..."
            className="input flex-1 min-w-[260px] font-mono"
          />
          <button type="button" disabled={loading || !url.trim()} onClick={() => void analyzeUrl()} className="btn-primary">
            {loading ? 'Đang phân tích...' : 'Phân tích Video'}
          </button>
          <button type="button" disabled={loading} onClick={() => void analyzeActiveTab()} className="btn-secondary">
            Lấy từ tab FB/IG đang mở
          </button>
        </div>
      </div>

      {status && <div className="card px-3 py-2 text-xs text-emerald-300">{status}</div>}

      {result && result.ok && (
        <div className="card p-4 space-y-4">
          <div className="flex flex-wrap gap-4 items-start">
            {result.thumbnail && (
              <img
                src={result.thumbnail}
                alt=""
                className="w-36 h-24 rounded-lg object-cover border border-zinc-800 shrink-0"
                referrerPolicy="no-referrer"
              />
            )}
            <div className="min-w-0 flex-1 space-y-1">
              <div className="flex items-center gap-2">
                <span className="px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-400 uppercase text-[10px] font-semibold">
                  {result.platform}
                </span>
                {result.author && <span className="text-xs text-zinc-400">{result.author}</span>}
                {result.durationSec !== undefined && <span className="text-xs text-zinc-500 font-mono">{result.durationSec}s</span>}
              </div>
              <div className="text-sm font-semibold text-zinc-100">{result.title}</div>
            </div>
          </div>

          <div className="grid md:grid-cols-2 gap-2.5">
            {result.variants.map((v, idx) => (
              <div key={`${v.url}-${idx}`} className="rounded-lg bg-zinc-950 border border-zinc-800 p-3 flex items-center justify-between gap-2 text-xs">
                <div className="min-w-0">
                  <div className="font-semibold text-zinc-100">{v.label}</div>
                  <div className="text-[10px] text-zinc-500 font-mono truncate">{v.quality}{v.hasAudio ? ' • có âm thanh' : ''}</div>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => void downloadVariant(v.url, v.quality, result.platform)}
                    className="btn-primary py-1.5 px-2.5 text-xs flex items-center gap-1"
                  >
                    <Download className="w-3.5 h-3.5" /> Tải MP4
                  </button>
                  <button
                    type="button"
                    onClick={() => void navigator.clipboard.writeText(v.url).then(() => setStatus('Đã copy link MP4.'))}
                    className="btn-secondary py-1.5 px-2"
                    title="Copy URL"
                  >
                    <Copy className="w-3.5 h-3.5" />
                  </button>
                  <a href={v.url} target="_blank" rel="noreferrer" className="btn-secondary py-1.5 px-2" title="Mở trực tiếp">
                    <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
