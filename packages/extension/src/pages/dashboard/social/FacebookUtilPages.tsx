import React from 'react';
import { Copy, ExternalLink, Download, Dices } from 'lucide-react';
import { SafetyRateLimiter, type FbCollectionResult, type FbIdResult, type ShieldSettings, type SocialItem } from '@shieldvn/shared';
import { BulkTable } from '../../../ui/BulkTable.js';
import { bg, downloadTextFile, safeParseCsv } from '../../../ui/shared.js';
import { collectFromActiveFbTab, formatCollectionStatus } from './FacebookSuitePages.js';

interface PageProps {
  settings: ShieldSettings;
}

export function GetFacebookIdPage() {
  const [input, setInput] = React.useState('');
  const [results, setResults] = React.useState<FbIdResult[]>([]);
  const [loading, setLoading] = React.useState(false);

  const lookup = async () => {
    const urls = input.split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
    if (urls.length === 0) return;
    setLoading(true);
    const res = await bg<FbIdResult[]>({ type: 'FB_RESOLVE_IDS', urls });
    setResults(Array.isArray(res) ? res : []);
    setLoading(false);
  };

  const lookupCurrentTab = async () => {
    const tabs = await chrome.tabs.query({});
    const fb = tabs.find((t) => (t.url ?? '').includes('facebook.com'));
    if (!fb?.url) return;
    setInput(fb.url);
    setLoading(true);
    const res = await bg<FbIdResult[]>({ type: 'FB_RESOLVE_IDS', urls: [fb.url] });
    setResults(Array.isArray(res) ? res : []);
    setLoading(false);
  };

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-2xl font-bold">Get Facebook ID (Batch / Single)</h1>
        <p className="text-xs text-zinc-400">Lấy UID số thật từ link Profile, Page, Group, Post, Video, Reel — hỗ trợ tra hàng loạt tới 50 link/lượt.</p>
      </div>

      <div className="card p-4 space-y-3">
        <textarea
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder={'Dán 1 hoặc nhiều link Facebook (mỗi dòng 1 link):\nhttps://www.facebook.com/zuck\nhttps://www.facebook.com/groups/...\nhttps://www.facebook.com/username'}
          className="input w-full h-32 font-mono text-xs"
        />
        <div className="flex flex-wrap gap-2">
          <button type="button" disabled={loading || !input.trim()} onClick={() => void lookup()} className="btn-primary text-xs">
            {loading ? 'Đang tra UID...' : 'Tìm UID hàng loạt'}
          </button>
          <button type="button" disabled={loading} onClick={() => void lookupCurrentTab()} className="btn-secondary text-xs">
            Lấy từ tab Facebook đang mở
          </button>
          {results.length > 0 && (
            <>
              <button
                type="button"
                onClick={() => downloadTextFile('fb-uids.csv', `\uFEFF${safeParseCsv(results as unknown as Array<Record<string, unknown>>)}`, 'text/csv;charset=utf-8')}
                className="btn-secondary text-xs flex items-center gap-1"
              >
                <Download className="w-3.5 h-3.5" /> CSV
              </button>
              <button type="button" onClick={() => downloadTextFile('fb-uids.json', JSON.stringify(results, null, 2))} className="btn-secondary text-xs">
                JSON
              </button>
            </>
          )}
        </div>
      </div>

      {results.length > 0 && (
        <div className="card divide-y divide-zinc-800">
          {results.map((r, i) => (
            <div key={`${r.inputUrl}-${i}`} className="p-3 flex items-center justify-between gap-3 text-xs">
              <div className="flex items-center gap-3 min-w-0">
                {r.avatar ? (
                  <img src={r.avatar} alt="" className="w-9 h-9 rounded-full object-cover bg-zinc-800 shrink-0" />
                ) : (
                  <div className="w-9 h-9 rounded-full bg-zinc-800 flex items-center justify-center font-bold text-zinc-400 shrink-0">FB</div>
                )}
                <div className="min-w-0">
                  <div className="font-semibold text-zinc-100 truncate">{r.name}</div>
                  <div className="text-zinc-500 truncate">{r.inputUrl}</div>
                  {r.error && <div className="text-amber-400">{r.error}</div>}
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <span className="px-2 py-0.5 rounded bg-zinc-800 text-zinc-300 uppercase text-[10px]">{r.entityType}</span>
                {r.ok && (
                  <button
                    type="button"
                    onClick={() => void navigator.clipboard.writeText(r.id)}
                    className="btn-primary py-1 px-2.5 text-xs font-mono flex items-center gap-1"
                  >
                    {r.id} <Copy className="w-3 h-3" />
                  </button>
                )}
                <a href={r.finalUrl} target="_blank" rel="noreferrer" className="text-zinc-400 hover:text-emerald-400">
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export function CommentsScannerPage({ settings }: PageProps) {
  const [postUrl, setPostUrl] = React.useState('');
  const [comments, setComments] = React.useState<SocialItem[]>([]);
  const [dedupAuthor, setDedupAuthor] = React.useState(false);
  const [onlyWithPhone, setOnlyWithPhone] = React.useState(false);
  const [winner, setWinner] = React.useState<SocialItem | null>(null);
  const [status, setStatus] = React.useState('');
  const [hint, setHint] = React.useState('');
  const [loading, setLoading] = React.useState(false);

  const scan = async (mode: 'direct' | 'tab') => {
    setLoading(true);
    setHint('');
    setStatus('Đang quét bình luận...');
    const res =
      mode === 'direct'
        ? await bg<FbCollectionResult>({ type: 'FB_FETCH_COLLECTION', kind: 'comments', postUrl })
        : await collectFromActiveFbTab('comments');
    if (res.ok) {
      setComments(res.items);
      setStatus(formatCollectionStatus(res, 'bình luận'));
      if (res.hint) setHint(res.hint);
    } else setStatus(`Lỗi: ${res.error}`);
    setLoading(false);
  };

  const viewItems = React.useMemo(() => {
    let list = onlyWithPhone ? comments.filter((c) => (c.phones?.length ?? 0) > 0) : comments;
    if (dedupAuthor) {
      const seen = new Set<string>();
      list = list.filter((c) => {
        if (seen.has(c.name)) return false;
        seen.add(c.name);
        return true;
      });
    }
    return list;
  }, [comments, dedupAuthor, onlyWithPhone]);

  const pickWinner = () => {
    if (viewItems.length === 0) return;
    setWinner(viewItems[Math.floor(Math.random() * viewItems.length)] ?? null);
  };

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-2xl font-bold">Comments Scanner & Giveaway Picker</h1>
        <p className="text-xs text-zinc-400">Quét bình luận bài viết Facebook, tự tách SĐT/Email, lọc trùng tác giả và quay số ngẫu nhiên.</p>
      </div>
      <div className="card p-4 space-y-2 text-xs">
        <div className="flex flex-wrap gap-2">
          <input value={postUrl} onChange={(e) => setPostUrl(e.target.value)} placeholder="https://www.facebook.com/.../posts/..." className="input flex-1 min-w-[260px] font-mono" />
          <button type="button" disabled={loading || !postUrl.trim()} onClick={() => void scan('direct')} className="btn-primary">Quét trực tiếp</button>
          <button type="button" disabled={loading} onClick={() => void scan('tab')} className="btn-secondary">Cuộn tab FB đang mở</button>
        </div>
        <div className="flex flex-wrap items-center gap-4 pt-1">
          <label className="flex items-center gap-1.5 cursor-pointer"><input type="checkbox" checked={dedupAuthor} onChange={(e) => setDedupAuthor(e.target.checked)} /> Lọc trùng người bình luận</label>
          <label className="flex items-center gap-1.5 cursor-pointer"><input type="checkbox" checked={onlyWithPhone} onChange={(e) => setOnlyWithPhone(e.target.checked)} /> Chỉ hiện có SĐT</label>
          <button type="button" disabled={viewItems.length === 0} onClick={pickWinner} className="btn-secondary flex items-center gap-1">
            <Dices className="w-3.5 h-3.5" /> Quay số trúng thưởng
          </button>
        </div>
      </div>
      {status && <div className="card px-3 py-2 text-xs text-emerald-300">{status}</div>}
      {hint && <div className="card px-3 py-2 text-xs text-amber-300 border-amber-500/35 bg-amber-950/20">⚠ {hint}</div>}
      {winner && (
        <div className="card p-4 border-emerald-500/40 bg-emerald-950/20 text-sm">
          🎉 Người trúng giải: <strong className="text-emerald-300">{winner.name}</strong> — <span className="text-xs text-zinc-300">{winner.subtitle}</span>
        </div>
      )}
      <BulkTable items={viewItems} settings={settings} exportName="fb-comments" />
    </div>
  );
}

export function BlockListPage({ settings }: PageProps) {
  const [items, setItems] = React.useState<SocialItem[]>([]);
  const [bulkInput, setBulkInput] = React.useState('');
  const [status, setStatus] = React.useState('');
  const [hint, setHint] = React.useState('');

  const load = async (mode: 'direct' | 'auto_tab') => {
    setHint('');
    setStatus('Đang tải danh sách chặn...');
    const res =
      mode === 'direct'
        ? await bg<FbCollectionResult>({ type: 'FB_FETCH_COLLECTION', kind: 'block_list' })
        : await collectFromActiveFbTab('block_list', { autoOpen: true });
    if (res.ok) {
      setItems(res.items);
      setStatus(formatCollectionStatus(res, 'người đang bị chặn'));
      if (res.hint) setHint(res.hint);
    } else setStatus(`Lỗi: ${res.error}`);
  };

  const bulkBlock = async () => {
    const raw = bulkInput.split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
    if (raw.length === 0) return;
    setStatus('Đang phân giải UID...');
    const resolved = await bg<FbIdResult[]>({ type: 'FB_RESOLVE_IDS', urls: raw });
    const uids = resolved.filter((r) => r.ok && r.id).map((r) => r.id);
    const rl = new SafetyRateLimiter({ ...settings.rateLimiter });
    let okCount = 0;
    for (const uid of uids) {
      if (!(await rl.waitNext())) break;
      const res = await bg<{ ok: boolean; status?: number }>({ type: 'FB_RUN_MUTATION', operation: 'useBlockUserMutation', variables: { input: { blocked_user_id: uid } } });
      if (res.status) rl.reportHttpStatus(res.status);
      if (res.ok) okCount++;
    }
    setStatus(`Đã xử lý chặn ${okCount}/${uids.length} UID.${rl.isAborted ? ` (${rl.reason})` : ''}`);
  };

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-2xl font-bold">Manage Block List</h1>
        <p className="text-xs text-zinc-400">Xem, tìm kiếm, bỏ chặn hoặc chặn hàng loạt tài khoản Facebook theo UID / Link.</p>
      </div>
      <div className="flex flex-wrap gap-2">
        <button type="button" onClick={() => void load('direct')} className="btn-primary text-xs">Tải Block List (Direct)</button>
        <button type="button" onClick={() => void load('auto_tab')} className="btn-secondary text-xs">Mở & Quét đầy đủ (Auto Tab)</button>
        <a href="https://www.facebook.com/settings/?tab=blocking" target="_blank" rel="noreferrer" className="btn-secondary text-xs">Mở cài đặt Chặn FB</a>
      </div>
      <div className="card p-4 space-y-2 text-xs">
        <div className="font-semibold text-red-300">Chặn hàng loạt (nhập UID hoặc Profile URL, mỗi dòng 1 mục)</div>
        <textarea value={bulkInput} onChange={(e) => setBulkInput(e.target.value)} className="input w-full h-20 font-mono" placeholder="100001234567890&#10;https://www.facebook.com/spammer" />
        <button type="button" onClick={() => void bulkBlock()} className="btn-danger">Chặn hàng loạt</button>
      </div>
      {status && <div className="card px-3 py-2 text-xs text-emerald-300">{status}</div>}
      {hint && <div className="card px-3 py-2 text-xs text-amber-300 border-amber-500/35 bg-amber-950/20">⚠ {hint}</div>}
      <BulkTable
        items={items}
        settings={settings}
        exportName="fb-block-list"
        actions={[
          {
            id: 'unblock',
            label: 'Bỏ chặn',
            runItem: (it) => bg({ type: 'FB_RUN_MUTATION', operation: 'useUnblockUserMutation', variables: { input: { unblocked_user_id: it.id } } }),
          },
        ]}
        onItemsRemoved={(ids) => setItems((prev) => prev.filter((x) => !ids.includes(x.id)))}
      />
    </div>
  );
}

export function SavedItemsPage({ settings }: PageProps) {
  const [items, setItems] = React.useState<SocialItem[]>([]);
  const [status, setStatus] = React.useState('');
  const [hint, setHint] = React.useState('');

  const load = async (mode: 'direct' | 'auto_tab') => {
    setHint('');
    setStatus('Đang tải mục đã lưu...');
    const res =
      mode === 'direct'
        ? await bg<FbCollectionResult>({ type: 'FB_FETCH_COLLECTION', kind: 'saved_items' })
        : await collectFromActiveFbTab('saved_items', { autoOpen: true });
    if (res.ok) {
      setItems(res.items);
      setStatus(formatCollectionStatus(res, 'mục đã lưu'));
      if (res.hint) setHint(res.hint);
    } else setStatus(`Lỗi: ${res.error}`);
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-2xl font-bold">Facebook Saved Items</h1>
          <p className="text-xs text-zinc-400">Xuất toàn bộ bài viết/video đã lưu trên Facebook ra CSV hoặc JSON, bỏ lưu hàng loạt.</p>
        </div>
        <a href="https://www.facebook.com/saved/" target="_blank" rel="noreferrer" className="btn-secondary text-xs">Mở trang Saved</a>
      </div>
      <div className="flex flex-wrap gap-2">
        <button type="button" onClick={() => void load('direct')} className="btn-primary text-xs">Tải trực tiếp (Direct)</button>
        <button type="button" onClick={() => void load('auto_tab')} className="btn-secondary text-xs">Mở & Quét đầy đủ (Auto Tab)</button>
      </div>
      {status && <div className="card px-3 py-2 text-xs text-emerald-300">{status}</div>}
      {hint && <div className="card px-3 py-2 text-xs text-amber-300 border-amber-500/35 bg-amber-950/20">⚠ {hint}</div>}
      <BulkTable
        items={items}
        settings={settings}
        exportName="fb-saved-items"
        actions={[
          {
            id: 'unsave',
            label: 'Bỏ lưu',
            danger: true,
            runItem: (it) => bg({ type: 'FB_RUN_MUTATION', operation: 'CometSaveUnsaveMutation', variables: { input: { savable_id: it.id, save_state: 'UNSAVED' } } }),
          },
        ]}
        onItemsRemoved={(ids) => setItems((prev) => prev.filter((x) => !ids.includes(x.id)))}
      />
    </div>
  );
}

export function GlobalBanPage({ settings }: PageProps) {
  const [targetInput, setTargetInput] = React.useState('');
  const [resolvedUid, setResolvedUid] = React.useState('');
  const [groups, setGroups] = React.useState<SocialItem[]>([]);
  const [status, setStatus] = React.useState('');
  const [hint, setHint] = React.useState('');

  const resolve = async () => {
    const res = await bg<FbIdResult[]>({ type: 'FB_RESOLVE_IDS', urls: [targetInput.trim()] });
    const first = res[0];
    if (first?.ok) {
      setResolvedUid(first.id);
      setStatus(`Đã lấy UID: ${first.id} (${first.name})`);
    } else {
      setStatus(`Không tìm thấy UID: ${first?.error ?? 'Lỗi'}`);
    }
  };

  const loadGroups = async (mode: 'direct' | 'auto_tab') => {
    setHint('');
    setStatus('Đang tải nhóm quản trị...');
    const res =
      mode === 'direct'
        ? await bg<FbCollectionResult>({ type: 'FB_FETCH_COLLECTION', kind: 'managed_groups' })
        : await collectFromActiveFbTab('managed_groups', { autoOpen: true });
    if (res.ok) {
      setGroups(res.items);
      setStatus(formatCollectionStatus(res, 'nhóm quản trị'));
      if (res.hint) setHint(res.hint);
    } else setStatus(`Lỗi: ${res.error}`);
  };

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-2xl font-bold">Global Ban</h1>
        <p className="text-xs text-zinc-400">Cấm 1 spammer cùng lúc trên tất cả Facebook Groups bạn đang quản trị (`admin_groups`).</p>
      </div>
      <div className="card p-4 space-y-3 text-xs">
        <div className="flex flex-wrap gap-2">
          <input value={targetInput} onChange={(e) => setTargetInput(e.target.value)} placeholder="URL Profile hoặc UID spammer..." className="input flex-1 min-w-[240px] font-mono" />
          <button type="button" onClick={() => void resolve()} className="btn-secondary">Lấy UID</button>
          <button type="button" onClick={() => void loadGroups('direct')} className="btn-primary">Tải nhóm quản trị</button>
          <button type="button" onClick={() => void loadGroups('auto_tab')} className="btn-secondary">Mở & Quét Auto Tab</button>
        </div>
        {resolvedUid && <div className="text-emerald-400 font-mono">Target UID sẵn sàng: <strong>{resolvedUid}</strong></div>}
      </div>
      {status && <div className="card px-3 py-2 text-xs text-emerald-300">{status}</div>}
      {hint && <div className="card px-3 py-2 text-xs text-amber-300 border-amber-500/35 bg-amber-950/20">⚠ {hint}</div>}
      <BulkTable
        items={groups}
        settings={settings}
        exportName="fb-managed-groups"
        actions={
          resolvedUid
            ? [
                {
                  id: 'ban',
                  label: `Ban UID ${resolvedUid}`,
                  danger: true,
                  confirmText: (n) => `Cấm UID ${resolvedUid} khỏi ${n} nhóm đã chọn?`,
                  runItem: (g) => bg({ type: 'FB_RUN_MUTATION', operation: 'useGroupRemoveAndBlockMemberMutation', variables: { input: { group_id: g.id, user_id: resolvedUid, should_block: true } } }),
                },
              ]
            : []
        }
      />
    </div>
  );
}
