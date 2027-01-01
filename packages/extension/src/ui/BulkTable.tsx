import React from 'react';
import { ExternalLink, Download, Pause, Play, Square, CheckSquare, Search } from 'lucide-react';
import { SafetyRateLimiter, type ShieldSettings, type SocialItem } from '@shieldvn/shared';
import { downloadTextFile, safeParseCsv } from './shared.js';

export interface BulkActionDef {
  id: string;
  label: string;
  danger?: boolean;
  confirmText?: (count: number) => string;
  runItem: (item: SocialItem) => Promise<{ ok: boolean; status?: number; error?: string }>;
}

export function exportSocialItemsCsv(filename: string, items: SocialItem[]) {
  const rows = items.map((it) => ({
    id: it.id,
    name: it.name,
    url: it.url ?? '',
    subtitle: it.subtitle ?? '',
    phones: (it.phones ?? []).join('; '),
    emails: (it.emails ?? []).join('; '),
    createdAt: it.createdAt ?? '',
  }));
  // Add UTF-8 BOM so Vietnamese characters render cleanly in Microsoft Excel.
  downloadTextFile(filename, `\uFEFF${safeParseCsv(rows)}`, 'text/csv;charset=utf-8');
}

export function BulkTable({
  items,
  settings,
  exportName,
  emptyText = 'Chưa có dữ liệu. Nhấn tải từ phiên đăng nhập hoặc tab đang mở.',
  actions = [],
  onItemsRemoved,
}: {
  items: SocialItem[];
  settings: ShieldSettings;
  exportName: string;
  emptyText?: string;
  actions?: BulkActionDef[];
  onItemsRemoved?: (ids: string[]) => void;
}) {
  const [query, setQuery] = React.useState('');
  const [selected, setSelected] = React.useState<Set<string>>(new Set());
  const [running, setRunning] = React.useState<{
    actionLabel: string;
    total: number;
    done: number;
    okCount: number;
    failCount: number;
    paused: boolean;
    abortedReason: string;
    logs: string[];
  } | null>(null);
  const limiterRef = React.useRef<SafetyRateLimiter | null>(null);
  const pausedRef = React.useRef(false);

  const filtered = React.useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return items;
    return items.filter((it) => `${it.name} ${it.id} ${it.subtitle ?? ''} ${(it.phones ?? []).join(' ')} ${(it.emails ?? []).join(' ')}`.toLowerCase().includes(q));
  }, [items, query]);

  const toggleAll = () => {
    if (selected.size === filtered.length && filtered.length > 0) setSelected(new Set());
    else setSelected(new Set(filtered.map((x) => x.id)));
  };

  const toggleOne = (id: string) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const executeAction = async (action: BulkActionDef) => {
    const targets = items.filter((x) => selected.has(x.id));
    if (targets.length === 0) return;
    if (action.confirmText && !window.confirm(action.confirmText(targets.length))) return;

    const rl = new SafetyRateLimiter({
      minDelayMs: settings.rateLimiter.minDelayMs,
      maxDelayMs: settings.rateLimiter.maxDelayMs,
      dailyLimit: settings.rateLimiter.dailyLimit,
    });
    limiterRef.current = rl;
    pausedRef.current = false;

    const succeeded: string[] = [];
    setRunning({
      actionLabel: action.label,
      total: targets.length,
      done: 0,
      okCount: 0,
      failCount: 0,
      paused: false,
      abortedReason: '',
      logs: [],
    });

    for (let i = 0; i < targets.length; i++) {
      while (pausedRef.current && !rl.isAborted) {
        await new Promise((r) => setTimeout(r, 250));
      }
      const canContinue = await rl.waitNext();
      if (!canContinue) {
        setRunning((prev) => (prev ? { ...prev, abortedReason: rl.reason || 'Đã dừng an toàn.' } : null));
        break;
      }
      const item = targets[i]!;
      const res = await action.runItem(item);
      if (res.status) rl.reportHttpStatus(res.status);
      if (res.ok) succeeded.push(item.id);
      const line = res.ok ? `✓ ${item.name} (${item.id})` : `✕ ${item.name}: ${res.error ?? 'Lỗi'}`;
      setRunning((prev) =>
        prev
          ? {
              ...prev,
              done: prev.done + 1,
              okCount: prev.okCount + (res.ok ? 1 : 0),
              failCount: prev.failCount + (res.ok ? 0 : 1),
              abortedReason: rl.isAborted ? rl.reason : '',
              logs: [line, ...prev.logs].slice(0, 60),
            }
          : null,
      );
      if (rl.isAborted) break;
    }

    if (succeeded.length > 0 && onItemsRemoved) {
      onItemsRemoved(succeeded);
      setSelected((prev) => {
        const next = new Set(prev);
        for (const id of succeeded) next.delete(id);
        return next;
      });
    }
    limiterRef.current = null;
  };

  return (
    <div className="space-y-3">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="w-3.5 h-3.5 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={`Tìm trong ${items.length} mục (tên, UID, SĐT, email)...`}
            className="input w-full pl-8 text-xs"
          />
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <button type="button" onClick={toggleAll} className="btn-secondary text-xs flex items-center gap-1">
            <CheckSquare className="w-3.5 h-3.5" /> {selected.size === filtered.length && filtered.length > 0 ? 'Bỏ chọn' : `Chọn tất cả (${filtered.length})`}
          </button>
          <button type="button" disabled={filtered.length === 0} onClick={() => exportSocialItemsCsv(`${exportName}.csv`, filtered)} className="btn-secondary text-xs flex items-center gap-1">
            <Download className="w-3.5 h-3.5" /> CSV
          </button>
          <button type="button" disabled={filtered.length === 0} onClick={() => downloadTextFile(`${exportName}.json`, JSON.stringify(filtered, null, 2))} className="btn-secondary text-xs flex items-center gap-1">
            <Download className="w-3.5 h-3.5" /> JSON
          </button>
        </div>
      </div>

      {/* Selected bulk actions */}
      {selected.size > 0 && actions.length > 0 && (
        <div className="card px-3 py-2 flex flex-wrap items-center justify-between gap-2 border-emerald-500/30 bg-emerald-950/20">
          <span className="text-xs font-medium text-emerald-300">Đã chọn {selected.size} mục</span>
          <div className="flex flex-wrap gap-2">
            {actions.map((a) => (
              <button
                key={a.id}
                type="button"
                disabled={Boolean(limiterRef.current)}
                onClick={() => void executeAction(a)}
                className={`${a.danger ? 'btn-danger' : 'btn-primary'} text-xs py-1.5`}
              >
                {a.label} ({selected.size})
              </button>
            ))}
          </div>
        </div>
      )}

      {/* SafetyRateLimiter Progress Runner */}
      {running && (
        <div className="card p-3 space-y-2 border-zinc-700">
          <div className="flex items-center justify-between text-xs">
            <div className="font-semibold">
              {running.actionLabel}: {running.done}/{running.total} (✓ {running.okCount} • ✕ {running.failCount})
            </div>
            {limiterRef.current && (
              <div className="flex gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    pausedRef.current = !pausedRef.current;
                    setRunning((p) => (p ? { ...p, paused: pausedRef.current } : null));
                  }}
                  className="btn-secondary py-1 px-2 text-xs flex items-center gap-1"
                >
                  {running.paused ? <Play className="w-3 h-3" /> : <Pause className="w-3 h-3" />}
                  {running.paused ? 'Tiếp tục' : 'Tạm dừng'}
                </button>
                <button type="button" onClick={() => limiterRef.current?.abort('Người dùng đã dừng.')} className="btn-danger py-1 px-2 text-xs flex items-center gap-1">
                  <Square className="w-3 h-3" /> Dừng
                </button>
              </div>
            )}
          </div>
          <div className="h-2 bg-zinc-800 rounded-full overflow-hidden">
            <div className="h-full bg-emerald-500 transition-all" style={{ width: `${running.total ? (running.done / running.total) * 100 : 0}%` }} />
          </div>
          {running.abortedReason && <div className="text-xs text-amber-300">⚠ {running.abortedReason}</div>}
          <div className="max-h-28 overflow-y-auto text-[11px] font-mono text-zinc-400 space-y-0.5">
            {running.logs.map((l, i) => <div key={i}>{l}</div>)}
          </div>
        </div>
      )}

      {/* Table */}
      <div className="card overflow-hidden">
        {filtered.length === 0 ? (
          <div className="py-10 text-center text-xs text-zinc-500">{emptyText}</div>
        ) : (
          <div className="max-h-[460px] overflow-auto divide-y divide-zinc-800/80">
            {filtered.map((item) => (
              <div key={item.id} className="px-3 py-2.5 flex items-center gap-3 hover:bg-zinc-900/70 transition text-xs">
                <input
                  type="checkbox"
                  checked={selected.has(item.id)}
                  onChange={() => toggleOne(item.id)}
                  className="accent-emerald-500 h-3.5 w-3.5 cursor-pointer shrink-0"
                />
                {item.avatar ? (
                  <img src={item.avatar} alt="" className="w-8 h-8 rounded-full object-cover bg-zinc-800 shrink-0" />
                ) : (
                  <div className="w-8 h-8 rounded-full bg-zinc-800 flex items-center justify-center text-[11px] font-bold text-zinc-400 shrink-0">
                    {item.name.slice(0, 1).toUpperCase()}
                  </div>
                )}
                <div className="min-w-0 flex-1">
                  <div className="font-medium text-zinc-100 truncate">{item.name}</div>
                  {item.subtitle && <div className="text-zinc-400 line-clamp-2 mt-0.5">{item.subtitle}</div>}
                  <div className="flex flex-wrap gap-2 text-[10px] text-zinc-500 font-mono mt-0.5">
                    <span>ID: {item.id}</span>
                    {item.phones && item.phones.length > 0 && <span className="text-emerald-400">SĐT: {item.phones.join(', ')}</span>}
                    {item.emails && item.emails.length > 0 && <span className="text-sky-400">Email: {item.emails.join(', ')}</span>}
                    {item.createdAt && <span>{new Date(item.createdAt).toLocaleDateString('vi-VN')}</span>}
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button type="button" onClick={() => void navigator.clipboard.writeText(item.id)} className="text-zinc-400 hover:text-emerald-400 cursor-pointer" title="Copy ID">
                    Copy ID
                  </button>
                  {item.url && (
                    <a href={item.url} target="_blank" rel="noreferrer" className="text-zinc-400 hover:text-emerald-400" title="Mở liên kết">
                      <ExternalLink className="w-3.5 h-3.5" />
                    </a>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
