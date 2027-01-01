import React from 'react';
import jsQR from 'jsqr';
import {
  diffSnapshots,
  hashPin,
  normalizeHostname,
  type ActivityLogEntry,
  type ShieldSettings,
  type SnapshotDiff,
  type SocialSessions,
  type SocialSnapshot,
  type ThreatVerdict,
} from '@shieldvn/shared';
import { countThreatDomains } from '../../../storage/db.js';
import { getSnapshots, getUsageStats, saveSnapshot } from '../../../storage/settings.js';
import { bg, downloadTextFile, ToggleRow } from '../../../ui/shared.js';

interface TabProps {
  settings: ShieldSettings;
  update: (patch: Partial<ShieldSettings>) => Promise<ShieldSettings>;
  onNavigate?: (tabId: string) => void;
  sessions?: SocialSessions | null;
  onRefreshSessions?: () => void;
}

const QUICK_LINKS = [
  { id: 'fbid', title: 'Get Facebook ID', desc: 'Single & Batch 50 URL' },
  { id: 'friends', title: 'Friends & Unfriend', desc: 'Danh sách + Theo dõi hủy kết bạn' },
  { id: 'pages', title: 'Liked Pages', desc: 'Xuất & quản lý trang đã thích' },
  { id: 'ig_following', title: 'Instagram Following', desc: 'Lọc không follow lại & unfollow' },
  { id: 'video_dl', title: 'Video Downloader', desc: 'Tải video/Reel Facebook & Instagram' },
  { id: 'comments', title: 'Comments Scanner', desc: 'Lọc SĐT, email & quay Giveaway' },
  { id: 'backup', title: 'Backup Tool', desc: 'Sao lưu & khôi phục dữ liệu JSON' },
  { id: 'social', title: 'Zalo & Privacy', desc: 'Ẩn seen/typing & Zalo Power Tools' },
  { id: 'freetools', title: 'Free Tools (47)', desc: 'QR, Password, JWT, JSON, cURL...' },
];

export function OverviewTab({ settings, update, onNavigate, sessions, onRefreshSessions }: TabProps) {
  const [logs, setLogs] = React.useState<ActivityLogEntry[]>([]);
  const [domainCount, setDomainCount] = React.useState(0);
  const [syncMsg, setSyncMsg] = React.useState('');

  React.useEffect(() => {
    void (async () => {
      const l = await bg<ActivityLogEntry[]>({ type: 'GET_LOGS', limit: 200 });
      setLogs(Array.isArray(l) ? l : []);
      setDomainCount(await countThreatDomains().catch(() => 0));
    })();
  }, []);

  const blocked = logs.filter((l) => l.action === 'blocked' || l.action === 'download_blocked' || l.action === 'fake_login').length;
  const warned = logs.filter((l) => l.level === 'suspicious').length;

  const days = Array.from({ length: 7 }, (_, i) => {
    const d = new Date(Date.now() - (6 - i) * 86400_000);
    const key = d.toISOString().slice(0, 10);
    return { label: key.slice(5), count: logs.filter((l) => new Date(l.ts).toISOString().slice(0, 10) === key).length };
  });
  const maxDay = Math.max(1, ...days.map((d) => d.count));

  const syncNow = async () => {
    setSyncMsg('Đang đồng bộ...');
    const res = await bg<{ ok: boolean; syncedDomains: number; error?: string }>({ type: 'SYNC_NOW' });
    setSyncMsg(res.ok ? `Đã đồng bộ +${res.syncedDomains} tên miền mới.` : `Lỗi: ${res.error}`);
    setDomainCount(await countThreatDomains().catch(() => 0));
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">Tổng quan ShieldVN Suite</h1>
          <p className="text-sm text-zinc-400">Trạng thái thời gian thực trên Facebook, Instagram, Zalo Web và toàn trình duyệt.</p>
        </div>
        <div className="flex gap-2">
          {onRefreshSessions && (
            <button type="button" onClick={onRefreshSessions} className="btn-secondary text-sm">Làm mới phiên MXH</button>
          )}
          <button type="button" onClick={() => void update({ enabled: !settings.enabled })} className={settings.enabled ? 'btn-primary text-sm' : 'btn-secondary text-sm'}>
            {settings.enabled ? 'Lá chắn: ĐANG BẬT' : 'Lá chắn: ĐANG TẮT'}
          </button>
        </div>
      </div>

      {/* Live Connected Account Cards */}
      <div className="grid md:grid-cols-2 gap-4">
        <div className="card p-4 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            {sessions?.facebook.avatar ? (
              <img src={sessions.facebook.avatar} alt="" className="w-10 h-10 rounded-full object-cover border border-zinc-700" referrerPolicy="no-referrer" />
            ) : (
              <div className="w-10 h-10 rounded-full bg-blue-500/15 text-blue-400 flex items-center justify-center font-bold text-sm">FB</div>
            )}
            <div className="min-w-0">
              <div className="text-sm font-semibold truncate flex items-center gap-2">
                <span className={`w-2 h-2 rounded-full ${sessions?.facebook.loggedIn ? 'bg-emerald-400' : 'bg-zinc-600'}`} />
                {sessions?.facebook.loggedIn ? sessions.facebook.name || 'Facebook Connected' : 'Facebook chưa đăng nhập'}
              </div>
              <div className="text-xs text-zinc-400 truncate font-mono">
                {sessions?.facebook.loggedIn ? `UID: ${sessions.facebook.uid}` : sessions?.facebook.error || 'Đăng nhập facebook.com để dùng bộ công cụ FB'}
              </div>
            </div>
          </div>
          {sessions?.facebook.loggedIn ? (
            <button type="button" onClick={() => onNavigate?.('friends')} className="btn-secondary text-xs shrink-0">Mở FB Suite</button>
          ) : (
            <a href="https://www.facebook.com" target="_blank" rel="noreferrer" className="btn-secondary text-xs shrink-0">Đăng nhập</a>
          )}
        </div>

        <div className="card p-4 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            {sessions?.instagram.avatar ? (
              <img src={sessions.instagram.avatar} alt="" className="w-10 h-10 rounded-full object-cover border border-zinc-700" referrerPolicy="no-referrer" />
            ) : (
              <div className="w-10 h-10 rounded-full bg-pink-500/15 text-pink-400 flex items-center justify-center font-bold text-sm">IG</div>
            )}
            <div className="min-w-0">
              <div className="text-sm font-semibold truncate flex items-center gap-2">
                <span className={`w-2 h-2 rounded-full ${sessions?.instagram.loggedIn ? 'bg-emerald-400' : 'bg-zinc-600'}`} />
                {sessions?.instagram.loggedIn ? `@${sessions.instagram.username}` : 'Instagram chưa đăng nhập'}
              </div>
              <div className="text-xs text-zinc-400 truncate font-mono">
                {sessions?.instagram.loggedIn ? `ID: ${sessions.instagram.userId}` : sessions?.instagram.error || 'Đăng nhập instagram.com để quét Following'}
              </div>
            </div>
          </div>
          {sessions?.instagram.loggedIn ? (
            <button type="button" onClick={() => onNavigate?.('ig_following')} className="btn-secondary text-xs shrink-0">Quét Following</button>
          ) : (
            <a href="https://www.instagram.com" target="_blank" rel="noreferrer" className="btn-secondary text-xs shrink-0">Đăng nhập</a>
          )}
        </div>
      </div>

      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <div className="card p-4"><div className="text-xs text-zinc-400">Mối đe dọa đã chặn</div><div className="text-2xl font-bold text-red-400 mt-1">{blocked}</div></div>
        <div className="card p-4"><div className="text-xs text-zinc-400">Cảnh báo nghi ngờ</div><div className="text-2xl font-bold text-amber-400 mt-1">{warned}</div></div>
        <div className="card p-4"><div className="text-xs text-zinc-400">Feed cục bộ (IndexedDB)</div><div className="text-2xl font-bold text-emerald-400 mt-1">{domainCount}</div></div>
        <div className="card p-4"><div className="text-xs text-zinc-400">Danh sách chặn riêng</div><div className="text-2xl font-bold text-sky-400 mt-1">{settings.customBlacklist.length}</div></div>
      </div>

      {onNavigate && (
        <div className="space-y-2.5">
          <div className="text-sm font-semibold text-zinc-300">Truy cập nhanh công cụ</div>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
            {QUICK_LINKS.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => onNavigate(item.id)}
                className="card p-3.5 text-left hover:border-emerald-500/50 transition cursor-pointer"
              >
                <div className="text-sm font-semibold text-zinc-100">{item.title}</div>
                <div className="text-xs text-zinc-400 mt-0.5">{item.desc}</div>
              </button>
            ))}
          </div>
        </div>
      )}

      <div className="card p-5 space-y-3">
        <div className="text-sm font-semibold">Sự kiện bảo mật 7 ngày gần nhất</div>
        <div className="flex items-end gap-3 h-32 pt-2">
          {days.map((d) => (
            <div key={d.label} className="flex-1 flex flex-col items-center gap-1">
              <div className="w-full bg-emerald-500/80 rounded-t transition-all" style={{ height: `${Math.max(4, (d.count / maxDay) * 96)}px` }} title={`${d.count} sự kiện`} />
              <div className="text-[11px] text-zinc-400">{d.label}</div>
            </div>
          ))}
        </div>
      </div>

      <div className="card p-5 flex items-center justify-between gap-4">
        <div>
          <div className="font-semibold text-sm">Đồng bộ Backend Threat Feed & Platform Rules</div>
          <div className="text-xs text-zinc-400">{settings.backendEnabled ? settings.backendUrl : 'Backend API đang tắt (chạy chế độ offline)'} {syncMsg && `• ${syncMsg}`}</div>
        </div>
        <button type="button" onClick={() => void syncNow()} className="btn-secondary text-sm">Đồng bộ ngay</button>
      </div>
    </div>
  );
}

export function SocialPrivacyTab({ settings, update }: TabProps) {
  const [pinInput, setPinInput] = React.useState('');
  const [rulesText, setRulesText] = React.useState(() => JSON.stringify(settings.platformRules, null, 2));
  const [msg, setMsg] = React.useState('');
  const [newShortcut, setNewShortcut] = React.useState('');
  const [newTitle, setNewTitle] = React.useState('');
  const [newBody, setNewBody] = React.useState('');
  const [debugEvents, setDebugEvents] = React.useState<Array<{ ts: number; platform: string; event: string; detail: string }>>([]);
  const [learnedDocIds, setLearnedDocIds] = React.useState<Record<string, string>>({});
  const [zaloOut, setZaloOut] = React.useState('');
  const [zaloDiff, setZaloDiff] = React.useState<SnapshotDiff | null>(null);

  React.useEffect(() => {
    void chrome.storage.local.get(['shieldvn_debug_events', 'shieldvn_learned_doc_ids']).then((d) => {
      setDebugEvents((d.shieldvn_debug_events as typeof debugEvents) ?? []);
      setLearnedDocIds((d.shieldvn_learned_doc_ids as Record<string, string>) ?? {});
    });
  }, []);

  const runOnZaloTab = async (action: string, label: string) => {
    const tabs = await chrome.tabs.query({});
    const target = tabs.find((t) => (t.url ?? '').includes('chat.zalo.me'));
    if (!target?.id) {
      setZaloOut('Không tìm thấy tab chat.zalo.me đang mở. Hãy mở Zalo Web trước rồi bấm lại.');
      return null;
    }
    const res = (await chrome.tabs.sendMessage(target.id, { type: 'POWER_EXTRACT', action }).catch(() => null)) as Record<string, unknown> | null;
    if (!res) {
      setZaloOut(`Không kết nối được tab ${label}. Hãy F5 tab Zalo Web.`);
      return null;
    }
    setZaloOut(JSON.stringify(res, null, 2));
    return res;
  };

  const snapshotZaloContacts = async () => {
    const res = (await runOnZaloTab('snapshot_visible', 'Zalo Contacts')) as { ok?: boolean; items?: SocialSnapshot['items'] } | null;
    if (!res?.ok || !Array.isArray(res.items)) return;
    const prevList = await getSnapshots();
    const prev = prevList.find((s) => s.platform === 'zalo' && s.kind === 'contacts');
    const snap: SocialSnapshot = { id: `snap-${Date.now()}`, platform: 'zalo', kind: 'contacts', takenAt: Date.now(), items: res.items };
    setZaloDiff(diffSnapshots(prev, snap));
    await saveSnapshot(snap);
  };

  const mergeLearnedDocIds = () => {
    try {
      const parsed = JSON.parse(rulesText) as ShieldSettings['platformRules'];
      parsed.facebook.graphqlDocIds = { ...(parsed.facebook.graphqlDocIds ?? {}), ...learnedDocIds };
      setRulesText(JSON.stringify(parsed, null, 2));
      setMsg(`Đã chép ${Object.keys(learnedDocIds).length} doc_id vào ô Rules JSON — bấm "Lưu Rules" để áp dụng.`);
    } catch {
      setMsg('Không thể gộp vì Rules JSON hiện tại không hợp lệ.');
    }
  };

  const clearLearnedDocIds = async () => {
    await chrome.storage.local.remove('shieldvn_learned_doc_ids');
    setLearnedDocIds({});
    setMsg('Đã xóa bộ nhớ doc_id tự học.');
  };

  const savePin = async () => {
    if (pinInput.length < 4) return setMsg('PIN tối thiểu 4 ký tự.');
    const { hash, salt } = await hashPin(pinInput);
    await update({ pinLock: { ...settings.pinLock, enabled: true, hash, salt } });
    setPinInput('');
    setMsg('Đã lưu mã PIN khóa tab MXH.');
  };

  const saveRules = async () => {
    try {
      const parsed = JSON.parse(rulesText) as Partial<ShieldSettings['platformRules']>;
      if (
        !parsed ||
        !parsed.version ||
        !Array.isArray(parsed.facebook?.seenPatterns) ||
        !Array.isArray(parsed.zalo?.seenPatterns) ||
        !Array.isArray(parsed.instagram?.seenPatterns)
      ) {
        setMsg('JSON thiếu trường bắt buộc (version, facebook/zalo/instagram.seenPatterns).');
        return;
      }
      await update({ platformRules: parsed as ShieldSettings['platformRules'] });
      setMsg('Đã lưu Platform Rules JSON.');
    } catch {
      setMsg('JSON không hợp lệ.');
    }
  };

  const addQuickReply = async () => {
    const sc = newShortcut.trim().startsWith('/') ? newShortcut.trim() : `/${newShortcut.trim()}`;
    if (!newShortcut.trim() || !newBody.trim()) return;
    await update({
      quickReplies: [...settings.quickReplies, { id: `qr-${Date.now()}`, shortcut: sc, title: newTitle || sc, body: newBody }],
    });
    setNewShortcut('');
    setNewTitle('');
    setNewBody('');
  };

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold">Quyền riêng tư FB / Zalo Web / Instagram</h1>
      {msg && <div className="card p-3 text-sm text-emerald-300 border-emerald-500/40">{msg}</div>}

      <div className="grid md:grid-cols-3 gap-4">
        <div className="card p-4 divide-y divide-slate-800">
          <div className="font-semibold pb-2 text-blue-400">Facebook & Messenger</div>
          <ToggleRow label="Chặn Đã xem tin nhắn" checked={settings.facebook.blockSeen} onChange={(v) => void update({ facebook: { ...settings.facebook, blockSeen: v } })} />
          <ToggleRow label="Chặn Đang nhập..." checked={settings.facebook.blockTyping} onChange={(v) => void update({ facebook: { ...settings.facebook, blockTyping: v } })} />
          <ToggleRow label="Xem Story ẩn danh" checked={settings.facebook.blockStorySeen} onChange={(v) => void update({ facebook: { ...settings.facebook, blockStorySeen: v } })} />
          <ToggleRow label="Ẩn Sponsored (Quảng cáo)" checked={settings.facebook.hideSponsored} onChange={(v) => void update({ facebook: { ...settings.facebook, hideSponsored: v } })} />
          <ToggleRow label="Ẩn Gợi ý cho bạn" checked={settings.facebook.hideSuggested} onChange={(v) => void update({ facebook: { ...settings.facebook, hideSuggested: v } })} />
          <ToggleRow label="Ẩn Reels" checked={settings.facebook.hideReels} onChange={(v) => void update({ facebook: { ...settings.facebook, hideReels: v } })} />
          <ToggleRow label="Ẩn Gợi ý kết bạn" checked={settings.facebook.hidePymk} onChange={(v) => void update({ facebook: { ...settings.facebook, hidePymk: v } })} />
          <ToggleRow label="Chặn tự reload Feed" checked={settings.facebook.preventAutoReload} onChange={(v) => void update({ facebook: { ...settings.facebook, preventAutoReload: v } })} />
          <ToggleRow label="Boss Key Blur (Alt+X)" checked={settings.facebook.bossKeyBlur} onChange={(v) => void update({ facebook: { ...settings.facebook, bossKeyBlur: v } })} />
        </div>

        <div className="card p-4 divide-y divide-slate-800">
          <div className="font-semibold pb-2 text-sky-400">Zalo Web (chat.zalo.me)</div>
          <ToggleRow label="Chặn Đã xem (rule-driven)" checked={settings.zalo.blockSeen} onChange={(v) => void update({ zalo: { ...settings.zalo, blockSeen: v } })} />
          <ToggleRow label="Chặn Đang soạn tin..." checked={settings.zalo.blockTyping} onChange={(v) => void update({ zalo: { ...settings.zalo, blockTyping: v } })} />
          <ToggleRow label="Cảnh báo tin nhắn lừa đảo" checked={settings.zalo.inChatScamAlert} onChange={(v) => void update({ zalo: { ...settings.zalo, inChatScamAlert: v } })} />
          <ToggleRow label="Work Mode Blur (Alt+X)" checked={settings.zalo.bossKeyBlur} onChange={(v) => void update({ zalo: { ...settings.zalo, bossKeyBlur: v } })} />
          <ToggleRow label="Bật Debug Inspector (WS/XHR)" checked={settings.debugInspector} onChange={(v) => void update({ debugInspector: v })} />
        </div>

        <div className="card p-4 divide-y divide-slate-800">
          <div className="font-semibold pb-2 text-pink-400">Instagram</div>
          <ToggleRow label="Xem Story ẩn danh" checked={settings.instagram.blockStorySeen} onChange={(v) => void update({ instagram: { ...settings.instagram, blockStorySeen: v } })} />
          <ToggleRow label="Chặn Đã xem DM" checked={settings.instagram.blockSeen} onChange={(v) => void update({ instagram: { ...settings.instagram, blockSeen: v } })} />
          <ToggleRow label="Chặn Đang nhập DM" checked={settings.instagram.blockTyping} onChange={(v) => void update({ instagram: { ...settings.instagram, blockTyping: v } })} />
          <ToggleRow label="Gỡ lớp phủ lưu ảnh" checked={settings.instagram.removeImageOverlay} onChange={(v) => void update({ instagram: { ...settings.instagram, removeImageOverlay: v } })} />
          <ToggleRow label="Ẩn Reels" checked={settings.instagram.hideReels} onChange={(v) => void update({ instagram: { ...settings.instagram, hideReels: v } })} />
          <ToggleRow label="Boss Key Blur (Alt+X)" checked={settings.instagram.bossKeyBlur} onChange={(v) => void update({ instagram: { ...settings.instagram, bossKeyBlur: v } })} />
        </div>
      </div>

      {/* Social Tab PIN Lock */}
      <div className="card p-5 space-y-3">
        <div className="font-semibold">Khóa tab MXH bằng mã PIN cục bộ (Alt+L hoặc tự khóa khi nhàn rỗi)</div>
        <div className="flex flex-wrap items-center gap-2">
          <ToggleRow label="Bật khóa PIN" checked={settings.pinLock.enabled} onChange={(v) => void update({ pinLock: { ...settings.pinLock, enabled: v } })} />
          <input type="password" value={pinInput} onChange={(e) => setPinInput(e.target.value)} placeholder="Đặt PIN mới (>= 4 ký tự)" className="input text-sm" />
          <input
            type="number"
            min={1}
            max={60}
            value={settings.pinLock.idleMinutes}
            onChange={(e) => void update({ pinLock: { ...settings.pinLock, idleMinutes: Number(e.target.value) || 5 } })}
            className="input w-24 text-sm"
            title="Số phút không hoạt động"
          />
          <button type="button" onClick={() => void savePin()} className="btn-primary text-sm">Lưu PIN</button>
        </div>
      </div>

      {/* Quick Replies */}
      <div className="card p-5 space-y-3">
        <div className="font-semibold">Trả lời nhanh / Quick Replies (gõ /stk, /dc trong chat FB/Zalo/IG)</div>
        <div className="grid md:grid-cols-2 gap-2">
          {settings.quickReplies.map((r) => (
            <div key={r.id} className="rounded-lg bg-slate-950 border border-slate-800 p-3 flex justify-between gap-2 text-xs">
              <div>
                <div className="font-mono text-emerald-400">{r.shortcut} — {r.title}</div>
                <div className="text-slate-400 whitespace-pre-wrap mt-1">{r.body}</div>
              </div>
              <button type="button" onClick={() => void update({ quickReplies: settings.quickReplies.filter((x) => x.id !== r.id) })} className="text-red-400 hover:underline self-start cursor-pointer">Xóa</button>
            </div>
          ))}
        </div>
        <div className="grid md:grid-cols-3 gap-2">
          <input value={newShortcut} onChange={(e) => setNewShortcut(e.target.value)} placeholder="/baogia" className="input text-sm" />
          <input value={newTitle} onChange={(e) => setNewTitle(e.target.value)} placeholder="Tiêu đề" className="input text-sm" />
          <button type="button" onClick={() => void addQuickReply()} className="btn-secondary text-sm">+ Thêm mẫu</button>
        </div>
        <textarea value={newBody} onChange={(e) => setNewBody(e.target.value)} placeholder="Nội dung trả lời nhanh..." className="input w-full h-16 text-sm" />
      </div>

      {/* Zalo Web Power Tools */}
      <div className="card p-5 space-y-3">
        <div>
          <div className="font-semibold text-sky-400">Zalo Web Power Tools (chat.zalo.me)</div>
          <div className="text-xs text-zinc-400">Chạy cục bộ trên tab Zalo Web đang mở — không gửi dữ liệu chat hay danh bạ ra ngoài.</div>
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={() => void runOnZaloTab('export_chat', 'Zalo Chat')} className="btn-secondary text-xs">Xuất nội dung chat hiện tại (JSON)</button>
          <button type="button" onClick={() => void snapshotZaloContacts()} className="btn-secondary text-xs">Snapshot hội thoại / nhóm</button>
          <button type="button" onClick={() => void runOnZaloTab('list_media', 'Zalo Media')} className="btn-secondary text-xs">Liệt kê Ảnh/Video trên Zalo Web</button>
        </div>
        {zaloDiff && (
          <div className="grid md:grid-cols-3 gap-3 text-xs pt-2 border-t border-zinc-800">
            <div><div className="font-semibold text-emerald-400">Mới thêm (+{zaloDiff.added.length})</div>{zaloDiff.added.slice(0, 10).map((x) => <div key={x.id}>• {x.name}</div>)}</div>
            <div><div className="font-semibold text-red-400">Biến mất (-{zaloDiff.removed.length})</div>{zaloDiff.removed.slice(0, 10).map((x) => <div key={x.id}>• {x.name}</div>)}</div>
            <div><div className="font-semibold text-zinc-300">Giữ nguyên</div><div>{zaloDiff.unchangedCount} mục</div></div>
          </div>
        )}
        {zaloOut && (
          <div className="space-y-1.5">
            <div className="flex justify-end">
              <button type="button" onClick={() => downloadTextFile(`shieldvn-zalo-${Date.now()}.json`, zaloOut)} className="text-xs text-emerald-400 hover:underline cursor-pointer">Tải JSON</button>
            </div>
            <pre className="text-xs font-mono bg-zinc-950 border border-zinc-800 p-3 rounded max-h-48 overflow-auto whitespace-pre-wrap">{zaloOut}</pre>
          </div>
        )}
      </div>

      {/* Platform Rules JSON + Learned doc_ids + Debug Inspector */}
      <div className="card p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="font-semibold">Platform Rules JSON (Cập nhật signature Seen/Typing & FB doc_id)</div>
          <button type="button" onClick={() => void saveRules()} className="btn-secondary text-sm">Lưu Rules</button>
        </div>
        <textarea value={rulesText} onChange={(e) => setRulesText(e.target.value)} className="input w-full h-44 font-mono text-xs" />

        <div className="pt-2 border-t border-zinc-800 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="text-xs font-semibold text-zinc-300">
              Facebook GraphQL doc_id tự học ({Object.keys(learnedDocIds).length})
            </div>
            {Object.keys(learnedDocIds).length > 0 && (
              <div className="flex gap-2">
                <button type="button" onClick={mergeLearnedDocIds} className="btn-secondary text-xs">Chép vào Rules JSON</button>
                <button type="button" onClick={() => void clearLearnedDocIds()} className="btn-danger text-xs">Xóa bộ nhớ</button>
              </div>
            )}
          </div>
          {Object.keys(learnedDocIds).length === 0 ? (
            <div className="text-xs text-zinc-500">Chưa học được doc_id nào. Hãy lướt/thực hiện thao tác trên Facebook để extension tự ghi nhận thụ động.</div>
          ) : (
            <pre className="text-xs font-mono bg-zinc-950 border border-zinc-800 p-2.5 rounded max-h-36 overflow-auto whitespace-pre-wrap">
              {JSON.stringify(learnedDocIds, null, 2)}
            </pre>
          )}
        </div>

        {debugEvents.length > 0 && (
          <div className="space-y-1 max-h-40 overflow-y-auto text-xs font-mono text-zinc-400 pt-2 border-t border-zinc-800">
            {debugEvents.map((e, i) => (
              <div key={`${e.ts}-${i}`}>[{e.platform}] {e.event}: {e.detail}</div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

export function ThreatApisTab({ settings, update }: TabProps) {
  const [scanUrl, setScanUrl] = React.useState('');
  const [scanRes, setScanRes] = React.useState<ThreatVerdict | null>(null);
  const [qrRes, setQrRes] = React.useState('');

  const runScan = async () => {
    if (!scanUrl.trim()) return;
    const v = await bg<ThreatVerdict>({ type: 'CHECK_URL', url: scanUrl.trim(), deep: true });
    setScanRes(v);
  };

  const handleQrFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const bmp = await createImageBitmap(file);
    const canvas = document.createElement('canvas');
    canvas.width = bmp.width;
    canvas.height = bmp.height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(bmp, 0, 0);
    const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
    const code = jsQR(imgData.data, imgData.width, imgData.height);
    if (!code?.data) {
      setQrRes('Không tìm thấy mã QR trong ảnh.');
      return;
    }
    if (/^https?:\/\//i.test(code.data)) {
      const v = await bg<ThreatVerdict>({ type: 'CHECK_URL', url: code.data, deep: true });
      setScanRes(v);
      setQrRes(`QR decoded: ${code.data} (${v.level}, ${v.score}/100)`);
    } else {
      setQrRes(`QR text: ${code.data}`);
    }
  };

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold">Chống lừa đảo 4 lớp & API Keys (BYOK)</h1>

      <div className="card p-5 grid md:grid-cols-2 gap-x-6 divide-y md:divide-y-0 divide-slate-800">
        <ToggleRow label="Anti-Phishing thời gian thực" checked={settings.antiPhishing} onChange={(v) => void update({ antiPhishing: v })} />
        <ToggleRow label="Heuristic giả mạo thương hiệu VN" checked={settings.heuristics} onChange={(v) => void update({ heuristics: v })} />
        <ToggleRow label="Phát hiện trang đăng nhập giả" checked={settings.fakeLoginDetector} onChange={(v) => void update({ fakeLoginDetector: v })} />
        <ToggleRow label="Chống Clickjacking" checked={settings.clickjackingGuard} onChange={(v) => void update({ clickjackingGuard: v })} />
        <ToggleRow label="Download Guard (chặn .apk/.pdf.exe)" checked={settings.downloadGuard} onChange={(v) => void update({ downloadGuard: v })} />
        <ToggleRow label="Cảnh báo dán Token/Cookie & Clipboard" checked={settings.clipboardGuard} onChange={(v) => void update({ clipboardGuard: v })} />
        <ToggleRow label="Anti-Self-XSS Guard" checked={settings.antiSelfXss} onChange={(v) => void update({ antiSelfXss: v })} />
        <ToggleRow label="Anti Rick-Roll" checked={settings.antiRickRoll} onChange={(v) => void update({ antiRickRoll: v })} />
        <ToggleRow label="Chặn Tracker & Cryptominer (DNR)" checked={settings.blockTrackers} onChange={(v) => void update({ blockTrackers: v })} />
        <ToggleRow label="Gỡ fbclid / igshid / UTM" checked={settings.cleanUrlParams} onChange={(v) => void update({ cleanUrlParams: v })} />
        <ToggleRow label="Gửi header Sec-GPC & DNT" checked={settings.privacyHeaders} onChange={(v) => void update({ privacyHeaders: v })} />
        <ToggleRow label="Gắn nhãn link trong FB / Zalo / IG" checked={settings.scanInChatLinks} onChange={(v) => void update({ scanInChatLinks: v })} />
      </div>

      {/* Manual URL & QR Scanner */}
      <div className="card p-5 space-y-3">
        <div className="font-semibold">Quét nhanh URL & Ảnh mã QR</div>
        <div className="flex gap-2">
          <input value={scanUrl} onChange={(e) => setScanUrl(e.target.value)} placeholder="https://example.xyz/login" className="input flex-1 text-sm" />
          <button type="button" onClick={() => void runScan()} className="btn-primary text-sm">Quét sâu</button>
        </div>
        <div className="flex items-center gap-3 text-xs text-slate-400">
          <label className="btn-secondary cursor-pointer">
            Tải ảnh QR để kiểm tra
            <input type="file" accept="image/*" onChange={(e) => void handleQrFile(e)} className="hidden" />
          </label>
          <span>{qrRes}</span>
        </div>
        {scanRes && (
          <div className="rounded-lg bg-slate-950 border border-slate-800 p-3 text-sm space-y-1">
            <div><strong className={scanRes.level === 'malicious' ? 'text-red-400' : scanRes.level === 'suspicious' ? 'text-amber-400' : 'text-emerald-400'}>{scanRes.level.toUpperCase()} ({scanRes.score}/100)</strong> • {scanRes.hostname} • {scanRes.layer}</div>
            {scanRes.reasons.map((r) => <div key={r} className="text-xs text-slate-300">• {r}</div>)}
          </div>
        )}
      </div>

      {/* Backend & Threat APIs */}
      <div className="card p-5 space-y-3">
        <div className="font-semibold">Backend ShieldVN & API Bên thứ 3 (chỉ lưu cục bộ)</div>
        <ToggleRow label="Bật kết nối Backend ShieldVN (Lớp 3)" desc="Chỉ gửi tên miền (hostname), không gửi query params/token." checked={settings.backendEnabled} onChange={(v) => void update({ backendEnabled: v })} />
        <input value={settings.backendUrl} onChange={(e) => void update({ backendUrl: e.target.value })} placeholder="http://127.0.0.1:8787" className="input w-full text-sm" />
        <div className="grid md:grid-cols-2 gap-3">
          <input type="password" value={settings.virusTotalApiKey} onChange={(e) => void update({ virusTotalApiKey: e.target.value })} placeholder="VirusTotal API Key (v3)" className="input text-sm" />
          <input type="password" value={settings.safeBrowsingApiKey} onChange={(e) => void update({ safeBrowsingApiKey: e.target.value })} placeholder="Google Safe Browsing API Key (v4)" className="input text-sm" />
        </div>
      </div>

      {/* AI Providers BYOK */}
      <div className="card p-5 space-y-3">
        <div className="font-semibold">AI Assistant BYOK (Auto-fallback theo thứ tự)</div>
        {settings.aiProviders.map((p, idx) => (
          <div key={p.provider} className="grid md:grid-cols-3 gap-2 items-center">
            <div className="text-sm font-medium uppercase text-emerald-400">{p.provider}</div>
            <input
              value={p.model}
              onChange={(e) => {
                const next = [...settings.aiProviders];
                next[idx] = { ...p, model: e.target.value };
                void update({ aiProviders: next });
              }}
              className="input text-xs"
            />
            <input
              type="password"
              value={p.apiKey}
              placeholder={p.provider === 'ollama' ? 'Không cần key (local)' : `API key ${p.provider}`}
              onChange={(e) => {
                const next = [...settings.aiProviders];
                next[idx] = { ...p, apiKey: e.target.value };
                void update({ aiProviders: next });
              }}
              className="input text-xs"
            />
          </div>
        ))}
      </div>
    </div>
  );
}

export function BlockerFocusTab({ settings, update }: TabProps) {
  const [blockInput, setBlockInput] = React.useState('');
  const [whiteInput, setWhiteInput] = React.useState('');
  const [usage, setUsage] = React.useState<Record<string, number>>({});
  const [pomoSec, setPomoSec] = React.useState(25 * 60);
  const [pomoRun, setPomoRun] = React.useState(false);

  React.useEffect(() => {
    void getUsageStats().then((s) => setUsage(s.minutes));
  }, []);

  React.useEffect(() => {
    if (!pomoRun) return;
    const t = setInterval(() => setPomoSec((s) => (s > 0 ? s - 1 : 0)), 1000);
    return () => clearInterval(t);
  }, [pomoRun]);

  const addDomain = (list: 'customBlacklist' | 'whitelist', val: string) => {
    const clean = normalizeHostname(val);
    if (!clean) return;
    const cur = settings[list];
    if (!cur.includes(clean)) void update({ [list]: [...cur, clean] });
    if (list === 'customBlacklist') setBlockInput('');
    else setWhiteInput('');
  };

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold">Website Blocker, Whitelist & Focus Timer</h1>

      <div className="grid md:grid-cols-2 gap-4">
        <div className="card p-5 space-y-3">
          <div className="font-semibold text-red-400">Custom Blacklist ({settings.customBlacklist.length})</div>
          <div className="flex gap-2">
            <input value={blockInput} onChange={(e) => setBlockInput(e.target.value)} placeholder="scam-example.xyz" className="input flex-1 text-sm" />
            <button type="button" onClick={() => addDomain('customBlacklist', blockInput)} className="btn-primary text-sm">Thêm</button>
          </div>
          <div className="max-h-48 overflow-y-auto space-y-1">
            {settings.customBlacklist.map((d) => (
              <div key={d} className="flex justify-between text-xs bg-slate-950 px-3 py-1.5 rounded">
                <span>{d}</span>
                <button type="button" onClick={() => void update({ customBlacklist: settings.customBlacklist.filter((x) => x !== d) })} className="text-red-400 cursor-pointer">Xóa</button>
              </div>
            ))}
          </div>
        </div>

        <div className="card p-5 space-y-3">
          <div className="font-semibold text-emerald-400">Whitelist ({settings.whitelist.length})</div>
          <div className="flex gap-2">
            <input value={whiteInput} onChange={(e) => setWhiteInput(e.target.value)} placeholder="example.com" className="input flex-1 text-sm" />
            <button type="button" onClick={() => addDomain('whitelist', whiteInput)} className="btn-secondary text-sm">Thêm</button>
          </div>
          <div className="max-h-48 overflow-y-auto space-y-1">
            {settings.whitelist.map((d) => (
              <div key={d} className="flex justify-between text-xs bg-slate-950 px-3 py-1.5 rounded">
                <span>{d}</span>
                <button type="button" onClick={() => void update({ whitelist: settings.whitelist.filter((x) => x !== d) })} className="text-red-400 cursor-pointer">Xóa</button>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Multi-social usage timer */}
      <div className="card p-5 space-y-3">
        <div className="font-semibold">Giới hạn thời gian MXH hôm nay (0 = không giới hạn)</div>
        {['facebook', 'zalo', 'instagram', 'tiktok', 'youtube'].map((site) => {
          const used = usage[site] ?? 0;
          const lim = settings.usageLimitsMinutes[site] ?? 0;
          const pct = lim > 0 ? Math.min(100, (used / lim) * 100) : 0;
          return (
            <div key={site} className="grid grid-cols-12 items-center gap-3 text-sm">
              <div className="col-span-2 capitalize font-medium">{site}</div>
              <div className="col-span-6 h-2.5 bg-slate-800 rounded-full overflow-hidden">
                <div className={`h-full ${pct >= 90 ? 'bg-red-500' : 'bg-emerald-500'}`} style={{ width: `${pct}%` }} />
              </div>
              <div className="col-span-2 text-xs text-slate-400">{used} phút</div>
              <input
                type="number"
                min={0}
                value={lim}
                onChange={(e) => void update({ usageLimitsMinutes: { ...settings.usageLimitsMinutes, [site]: Math.max(0, Number(e.target.value) || 0) } })}
                className="col-span-2 input text-xs py-1"
              />
            </div>
          );
        })}
      </div>

      {/* Focus Mode + Pomodoro */}
      <div className="grid md:grid-cols-2 gap-4">
        <div className="card p-5 space-y-2">
          <ToggleRow label="Focus Mode (chặn MXH theo khung giờ)" checked={settings.focusSchedule.enabled} onChange={(v) => void update({ focusSchedule: { ...settings.focusSchedule, enabled: v } })} />
          <div className="flex gap-2">
            <input type="time" value={settings.focusSchedule.startHHMM} onChange={(e) => void update({ focusSchedule: { ...settings.focusSchedule, startHHMM: e.target.value } })} className="input text-sm" />
            <input type="time" value={settings.focusSchedule.endHHMM} onChange={(e) => void update({ focusSchedule: { ...settings.focusSchedule, endHHMM: e.target.value } })} className="input text-sm" />
          </div>
          <input
            value={settings.focusSchedule.domains.join(', ')}
            onChange={(e) => void update({ focusSchedule: { ...settings.focusSchedule, domains: e.target.value.split(',').map((s) => s.trim()).filter(Boolean) } })}
            className="input w-full text-xs"
            placeholder="facebook.com, instagram.com, tiktok.com"
          />
        </div>

        <div className="card p-5 flex flex-col items-center justify-center gap-3">
          <div className="text-xs text-slate-400">Pomodoro Timer</div>
          <div className="text-4xl font-mono font-bold text-emerald-400">
            {String(Math.floor(pomoSec / 60)).padStart(2, '0')}:{String(pomoSec % 60).padStart(2, '0')}
          </div>
          <div className="flex gap-2">
            <button type="button" onClick={() => setPomoRun((r) => !r)} className="btn-primary text-sm">{pomoRun ? 'Tạm dừng' : 'Bắt đầu'}</button>
            <button type="button" onClick={() => { setPomoRun(false); setPomoSec(25 * 60); }} className="btn-secondary text-sm">Đặt lại</button>
          </div>
        </div>
      </div>
    </div>
  );
}
