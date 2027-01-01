import React from 'react';
import { diffSnapshots, type ShieldSettings, type SnapshotDiff, type SocialSnapshot } from '@shieldvn/shared';
import { getSnapshots, saveSnapshot } from '../../../storage/settings.js';
import { bg, downloadTextFile, safeParseCsv, ToggleRow } from '../../../ui/shared.js';

interface TabProps {
  settings: ShieldSettings;
  update: (patch: Partial<ShieldSettings>) => Promise<ShieldSettings>;
  reload?: () => Promise<void>;
}

const RISKY_EXT_PERMS = new Set(['cookies', 'webRequest', 'webRequestBlocking', 'debugger', '<all_urls>', 'proxy', 'history', 'clipboardRead']);

export function PowerToolsTab({ settings, update, reload }: TabProps) {
  const [snapshots, setSnapshots] = React.useState<SocialSnapshot[]>([]);
  const [output, setOutput] = React.useState('');
  const [diffResult, setDiffResult] = React.useState<SnapshotDiff | null>(null);
  const [aiPost, setAiPost] = React.useState('');
  const [aiModRes, setAiModRes] = React.useState('');

  React.useEffect(() => {
    void getSnapshots().then(setSnapshots);
  }, []);

  const runOnActiveSocialTab = async (matchHost: string, action: string, label: string) => {
    const tabs = await chrome.tabs.query({});
    const target = tabs.find((t) => (t.url ?? '').includes(matchHost));
    if (!target?.id) {
      setOutput(`Không tìm thấy tab đang mở chứa "${matchHost}". Hãy mở nền tảng đó trước rồi bấm lại.`);
      return null;
    }
    const res = (await chrome.tabs.sendMessage(target.id, { type: 'POWER_EXTRACT', action }).catch(() => null)) as Record<string, unknown> | null;
    if (!res) {
      setOutput(`Không thể kết nối tab ${label}. Hãy tải lại (F5) tab đó.`);
      return null;
    }
    setOutput(JSON.stringify(res, null, 2));
    return res;
  };

  const captureSnapshot = async (platform: SocialSnapshot['platform'], kind: SocialSnapshot['kind'], matchHost: string) => {
    const res = (await runOnActiveSocialTab(matchHost, 'snapshot_visible', `${platform} ${kind}`)) as {
      ok?: boolean;
      items?: SocialSnapshot['items'];
    } | null;
    if (!res?.ok || !Array.isArray(res.items)) return;
    const prev = snapshots.find((s) => s.platform === platform && s.kind === kind);
    const snap: SocialSnapshot = { id: `snap-${Date.now()}`, platform, kind, takenAt: Date.now(), items: res.items };
    setDiffResult(diffSnapshots(prev, snap));
    setSnapshots(await saveSnapshot(snap));
  };

  const evaluateGroupPost = async () => {
    if (!aiPost.trim()) return;
    setAiModRes('Đang nhờ AI đánh giá bài viết...');
    const res = await bg<{ ok: boolean; text?: string; error?: string }>({ type: 'AI_REQUEST', payload: { task: 'group_mod', text: aiPost } });
    setAiModRes(res.ok ? res.text ?? '' : res.error ?? 'Lỗi AI');
  };

  const exportFullBackup = async () => {
    const payload = { exportedAt: new Date().toISOString(), settings, snapshots };
    downloadTextFile(`shieldvn-backup-${new Date().toISOString().slice(0, 10)}.json`, JSON.stringify(payload, null, 2));
  };

  const importBackup = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const data = JSON.parse(await file.text()) as { settings?: Partial<ShieldSettings> };
      if (data.settings) {
        await update(data.settings);
        await reload?.();
        setOutput('Đã khôi phục cài đặt từ file backup!');
      }
    } catch {
      setOutput('File backup JSON không hợp lệ.');
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold">Power Suite (FB • Zalo Web • Instagram)</h1>
        <p className="text-sm text-slate-400">Chạy 100% cục bộ trên tab đang mở của trình duyệt — KHÔNG gửi cookie hay token đi đâu.</p>
      </div>

      {/* Safety Rate Limiter */}
      <div className="card p-4 grid md:grid-cols-3 gap-3 items-end">
        <label className="text-xs space-y-1">
          <span className="text-slate-400">Delay tối thiểu (ms) chống checkpoint</span>
          <input type="number" className="input w-full text-sm" value={settings.rateLimiter.minDelayMs} onChange={(e) => void update({ rateLimiter: { ...settings.rateLimiter, minDelayMs: Math.max(500, Number(e.target.value) || 2000) } })} />
        </label>
        <label className="text-xs space-y-1">
          <span className="text-slate-400">Delay tối đa (ms)</span>
          <input type="number" className="input w-full text-sm" value={settings.rateLimiter.maxDelayMs} onChange={(e) => void update({ rateLimiter: { ...settings.rateLimiter, maxDelayMs: Math.max(1000, Number(e.target.value) || 5000) } })} />
        </label>
        <label className="text-xs space-y-1">
          <span className="text-slate-400">Giới hạn tác vụ/lượt</span>
          <input type="number" className="input w-full text-sm" value={settings.rateLimiter.dailyLimit} onChange={(e) => void update({ rateLimiter: { ...settings.rateLimiter, dailyLimit: Math.max(1, Number(e.target.value) || 50) } })} />
        </label>
      </div>

      <div className="grid md:grid-cols-3 gap-4">
        <div className="card p-4 space-y-2">
          <div className="font-semibold text-blue-400">Facebook Power Tools</div>
          <button type="button" onClick={() => void runOnActiveSocialTab('facebook.com', 'get_fb_id', 'FB ID')} className="btn-secondary w-full text-xs">Lấy Facebook ID (Profile/Group/Page)</button>
          <button type="button" onClick={() => void captureSnapshot('facebook', 'friends', 'facebook.com')} className="btn-secondary w-full text-xs">Chụp Snapshot Bạn bè (Unfriend Tracker)</button>
          <button type="button" onClick={() => void runOnActiveSocialTab('facebook.com', 'scan_comments', 'FB Comments')} className="btn-secondary w-full text-xs">Quét bình luận & lọc SĐT (Comments Scanner)</button>
          <button type="button" onClick={() => void runOnActiveSocialTab('facebook.com', 'extract_saved_items', 'FB Saved Items')} className="btn-secondary w-full text-xs">Xuất mục đã lưu FB (Saved Items)</button>
          <button type="button" onClick={() => void runOnActiveSocialTab('facebook.com', 'list_media', 'FB Media')} className="btn-secondary w-full text-xs">Liệt kê Ảnh/Video HD trên tab FB</button>
          <div className="flex flex-wrap gap-1 pt-1">
            {[
              ['Bạn bè', 'https://www.facebook.com/friends/list'],
              ['Lời mời', 'https://www.facebook.com/friends/requests'],
              ['Đã gửi', 'https://www.facebook.com/friends/requests/outgoing'],
              ['Pages', 'https://www.facebook.com/pages/?category=liked'],
              ['Groups', 'https://www.facebook.com/groups/joins'],
              ['Saved', 'https://www.facebook.com/saved'],
              ['Blocklist', 'https://www.facebook.com/settings?tab=blocking'],
            ].map(([label, url]) => (
              <a key={label} href={url} target="_blank" rel="noreferrer" className="text-[11px] px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-300">{label}</a>
            ))}
          </div>
        </div>

        <div className="card p-4 space-y-2">
          <div className="font-semibold text-sky-400">Zalo Web Power Tools</div>
          <button type="button" onClick={() => void runOnActiveSocialTab('chat.zalo.me', 'export_chat', 'Zalo Chat')} className="btn-secondary w-full text-xs">Xuất nội dung chat hiện tại (JSON)</button>
          <button type="button" onClick={() => void captureSnapshot('zalo', 'contacts', 'chat.zalo.me')} className="btn-secondary w-full text-xs">Snapshot danh sách hội thoại/nhóm</button>
          <button type="button" onClick={() => void runOnActiveSocialTab('chat.zalo.me', 'list_media', 'Zalo Media')} className="btn-secondary w-full text-xs">Liệt kê Ảnh/Video trên Zalo Web</button>
        </div>

        <div className="card p-4 space-y-2">
          <div className="font-semibold text-pink-400">Instagram Power Tools</div>
          <button type="button" onClick={() => void captureSnapshot('instagram', 'following', 'instagram.com')} className="btn-secondary w-full text-xs">Snapshot Following/Profile (Unfollower Tracker)</button>
          <button type="button" onClick={() => void runOnActiveSocialTab('instagram.com', 'list_media', 'IG Media')} className="btn-secondary w-full text-xs">Liệt kê Ảnh/Video HD trên tab IG</button>
          <div className="pt-2 border-t border-slate-800 space-y-1.5">
            <div className="text-xs font-semibold text-emerald-400">Backup Center</div>
            <button type="button" onClick={() => void exportFullBackup()} className="btn-primary w-full text-xs">Xuất Backup JSON</button>
            <label className="btn-secondary block text-center w-full text-xs cursor-pointer">
              Nhập Backup JSON
              <input type="file" accept="application/json" onChange={(e) => void importBackup(e)} className="hidden" />
            </label>
            {snapshots.length > 0 && (
              <button type="button" onClick={() => downloadTextFile('shieldvn-snapshots.csv', safeParseCsv(snapshots.flatMap((s) => s.items.map((it) => ({ platform: s.platform, kind: s.kind, id: it.id, name: it.name, takenAt: new Date(s.takenAt).toISOString() })))), 'text/csv')} className="btn-secondary w-full text-xs">
                Xuất Snapshots CSV ({snapshots.length})
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Snapshot Diff Display */}
      {diffResult && (
        <div className="card p-4 grid md:grid-cols-3 gap-4 text-xs">
          <div><div className="font-semibold text-emerald-400 mb-1">Mới thêm (+{diffResult.added.length})</div>{diffResult.added.slice(0, 15).map((x) => <div key={x.id}>• {x.name}</div>)}</div>
          <div><div className="font-semibold text-red-400 mb-1">Vừa biến mất / Unfriend (-{diffResult.removed.length})</div>{diffResult.removed.slice(0, 15).map((x) => <div key={x.id}>• {x.name}</div>)}</div>
          <div><div className="font-semibold text-slate-300 mb-1">Giữ nguyên</div><div>{diffResult.unchangedCount} mục</div></div>
        </div>
      )}

      {/* AI Group Post Moderation */}
      <div className="card p-4 space-y-2">
        <div className="font-semibold text-sm">AI Duyệt bài Group Facebook (BYOK)</div>
        <textarea value={aiPost} onChange={(e) => setAiPost(e.target.value)} placeholder="Dán nội dung bài đăng đang chờ duyệt trong Group..." className="input w-full h-20 text-sm" />
        <button type="button" onClick={() => void evaluateGroupPost()} className="btn-primary text-xs">Đánh giá bài viết bằng AI</button>
        {aiModRes && <div className="text-xs bg-slate-950 p-3 rounded border border-slate-800 whitespace-pre-wrap">{aiModRes}</div>}
      </div>

      {output && (
        <div className="card p-4 space-y-2">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Kết quả trích xuất (cục bộ)</span>
            <button type="button" onClick={() => downloadTextFile(`shieldvn-export-${Date.now()}.json`, output)} className="text-emerald-400 hover:underline cursor-pointer">Tải JSON</button>
          </div>
          <pre className="text-xs font-mono bg-slate-950 p-3 rounded max-h-64 overflow-auto whitespace-pre-wrap">{output}</pre>
        </div>
      )}
    </div>
  );
}

export function BrowserToolsTab({ settings, update }: TabProps) {
  const [tabs, setTabs] = React.useState<chrome.tabs.Tab[]>([]);
  const [tabQuery, setTabQuery] = React.useState('');
  const [exts, setExts] = React.useState<chrome.management.ExtensionInfo[]>([]);
  const [extQuery, setExtQuery] = React.useState('');
  const [hasMgmt, setHasMgmt] = React.useState(false);
  const [cookies, setCookies] = React.useState<chrome.cookies.Cookie[]>([]);
  const [cookieDomain, setCookieDomain] = React.useState('');
  const [bmReport, setBmReport] = React.useState<string>('');
  const [status, setStatus] = React.useState('');

  const loadTabs = React.useCallback(async () => {
    setTabs(await chrome.tabs.query({}));
  }, []);

  React.useEffect(() => {
    void loadTabs();
    void chrome.permissions.contains({ permissions: ['management'] }).then(async (ok) => {
      setHasMgmt(ok);
      if (ok) setExts(await chrome.management.getAll());
    });
  }, [loadTabs]);

  // Note: chrome.permissions.request must run synchronously inside the click handler (no await before it).
  const enableMgmtAndLoad = () => {
    chrome.permissions.request({ permissions: ['management'] }, (granted) => {
      if (granted) {
        setHasMgmt(true);
        void chrome.management.getAll().then(setExts);
      }
    });
  };

  const loadCookies = () => {
    chrome.permissions.request({ permissions: ['cookies'] }, (granted) => {
      if (!granted) return;
      void chrome.cookies.getAll(cookieDomain ? { domain: cookieDomain } : {}).then((list) => setCookies(list.slice(0, 100)));
    });
  };

  const scanBookmarks = () => {
    chrome.permissions.request({ permissions: ['bookmarks'] }, (granted) => {
      if (!granted) return;
      void (async () => {
        const tree = await chrome.bookmarks.getTree();
        const seen = new Set<string>();
        const dups: string[] = [];
        let total = 0;
        const walk = (nodes: chrome.bookmarks.BookmarkTreeNode[]) => {
          for (const n of nodes) {
            if (n.url) {
              total++;
              if (seen.has(n.url)) dups.push(n.url);
              else seen.add(n.url);
            }
            if (n.children) walk(n.children);
          }
        };
        walk(tree);
        setBmReport(`Tổng: ${total} bookmarks • Trùng lặp: ${dups.length}${dups.length ? `\n${dups.slice(0, 15).join('\n')}` : ''}`);
      })();
    });
  };

  const closeDuplicateTabs = async () => {
    const seen = new Set<string>();
    const toClose: number[] = [];
    for (const t of tabs) {
      if (!t.url || t.id === undefined) continue;
      if (seen.has(t.url)) toClose.push(t.id);
      else seen.add(t.url);
    }
    if (toClose.length > 0) await chrome.tabs.remove(toClose);
    setStatus(`Đã đóng ${toClose.length} tab trùng lặp.`);
    await loadTabs();
  };

  const discardIdleTabs = async () => {
    let count = 0;
    for (const t of tabs) {
      if (!t.active && !t.discarded && t.id !== undefined) {
        try {
          await chrome.tabs.discard(t.id);
          count++;
        } catch {
          // ignore protected tab
        }
      }
    }
    setStatus(`Đã đưa ${count} tab nền vào chế độ ngủ để tiết kiệm RAM.`);
  };

  const filteredTabs = tabs.filter((t) => `${t.title ?? ''} ${t.url ?? ''}`.toLowerCase().includes(tabQuery.toLowerCase()));
  const filteredExts = exts.filter((e) => e.id !== chrome.runtime.id && e.name.toLowerCase().includes(extQuery.toLowerCase()));

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold">Công cụ Power-User trình duyệt</h1>
      {status && <div className="card p-3 text-xs text-emerald-300">{status}</div>}

      {/* Eye Care & Unlock Right-Click */}
      <div className="card p-5 grid md:grid-cols-2 gap-4">
        <div className="space-y-2">
          <ToggleRow label="Eye Care (Lọc ánh sáng xanh)" checked={settings.eyeCare.enabled} onChange={(v) => void update({ eyeCare: { ...settings.eyeCare, enabled: v } })} />
          <label className="text-xs text-slate-400 flex items-center gap-2">
            Độ ấm: {settings.eyeCare.warmth}%
            <input type="range" min={5} max={80} value={settings.eyeCare.warmth} onChange={(e) => void update({ eyeCare: { ...settings.eyeCare, warmth: Number(e.target.value) } })} className="flex-1 accent-emerald-500" />
          </label>
        </div>
        <div className="space-y-2">
          <ToggleRow label="Mở khóa chuột phải & Copy" checked={settings.unlockRightClick} onChange={(v) => void update({ unlockRightClick: v })} />
          <ToggleRow label="JSON Prettifier tự động" checked={settings.jsonPrettifier} onChange={(v) => void update({ jsonPrettifier: v })} />
        </div>
      </div>

      {/* Tab Manager */}
      <div className="card p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="font-semibold">Tab Manager ({tabs.length} tabs)</div>
          <div className="flex gap-2">
            <button type="button" onClick={() => void closeDuplicateTabs()} className="btn-secondary text-xs">Đóng tab trùng</button>
            <button type="button" onClick={() => void discardIdleTabs()} className="btn-secondary text-xs">Ngủ tab nền</button>
          </div>
        </div>
        <input value={tabQuery} onChange={(e) => setTabQuery(e.target.value)} placeholder="Tìm tab..." className="input w-full text-sm" />
        <div className="max-h-48 overflow-y-auto divide-y divide-slate-800 text-xs">
          {filteredTabs.map((t) => (
            <div key={t.id} className="py-1.5 flex items-center justify-between gap-2">
              <div className="truncate">{t.title || t.url}</div>
              <button type="button" onClick={() => t.id !== undefined && void chrome.tabs.remove(t.id).then(loadTabs)} className="text-red-400 shrink-0 cursor-pointer">Đóng</button>
            </div>
          ))}
        </div>
      </div>

      {/* Extension Manager & Risk Audit */}
      <div className="card p-5 space-y-3">
        <div className="flex items-center justify-between">
          <div className="font-semibold">Extension Manager & Audit quyền rủi ro</div>
          {!hasMgmt ? (
            <button type="button" onClick={enableMgmtAndLoad} className="btn-primary text-xs">Cấp quyền quét Extension</button>
          ) : (
            <button type="button" onClick={() => downloadTextFile('shieldvn-extensions.json', JSON.stringify(exts, null, 2))} className="btn-secondary text-xs">Backup danh sách</button>
          )}
        </div>
        {hasMgmt && (
          <>
            <input value={extQuery} onChange={(e) => setExtQuery(e.target.value)} placeholder="Tìm extension..." className="input w-full text-sm" />
            <div className="max-h-60 overflow-y-auto space-y-1.5 text-xs">
              {filteredExts.map((ext) => {
                const risky = [...(ext.permissions ?? []), ...(ext.hostPermissions ?? [])].filter((p) => RISKY_EXT_PERMS.has(p));
                const sideload = ext.installType === 'development' || ext.installType === 'sideload';
                return (
                  <div key={ext.id} className="flex items-center justify-between bg-slate-950 px-3 py-2 rounded border border-slate-800 gap-2">
                    <div className="min-w-0">
                      <div className="font-medium truncate">
                        {ext.name} {sideload && <span className="text-amber-400">⚠ Ngoài Store</span>}
                      </div>
                      {risky.length > 0 && <div className="text-red-400">Quyền nhạy cảm: {risky.join(', ')}</div>}
                    </div>
                    <input
                      type="checkbox"
                      checked={ext.enabled}
                      onChange={() => void chrome.management.setEnabled(ext.id, !ext.enabled).then(async () => setExts(await chrome.management.getAll()))}
                      className="accent-emerald-500 cursor-pointer"
                    />
                  </div>
                );
              })}
            </div>
          </>
        )}
      </div>

      {/* Cookie Manager & Bookmark Cleaner */}
      <div className="grid md:grid-cols-2 gap-4">
        <div className="card p-5 space-y-2">
          <div className="font-semibold">Cookie Manager (optional permission)</div>
          <div className="flex gap-2">
            <input value={cookieDomain} onChange={(e) => setCookieDomain(e.target.value)} placeholder="facebook.com" className="input flex-1 text-xs" />
            <button type="button" onClick={loadCookies} className="btn-secondary text-xs">Tải Cookies</button>
          </div>
          {cookies.length > 0 && (
            <div className="text-xs max-h-40 overflow-y-auto space-y-1">
              {cookies.map((c) => (
                <div key={`${c.domain}-${c.name}`} className="flex justify-between bg-slate-950 px-2 py-1 rounded">
                  <span className="truncate">{c.domain}: {c.name}</span>
                  <span className="text-slate-500">{c.httpOnly ? 'HttpOnly' : 'JS'}</span>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="card p-5 space-y-2">
          <div className="font-semibold">Bookmark Cleaner (optional permission)</div>
          <button type="button" onClick={scanBookmarks} className="btn-secondary text-xs">Quét bookmark trùng lặp</button>
          {bmReport && <pre className="text-xs bg-slate-950 p-2 rounded max-h-40 overflow-auto whitespace-pre-wrap">{bmReport}</pre>}
        </div>
      </div>
    </div>
  );
}
