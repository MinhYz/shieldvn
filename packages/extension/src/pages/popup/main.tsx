import React from 'react';
import { createRoot } from 'react-dom/client';
import { Shield, ShieldAlert, ShieldCheck, Sparkles, Ban, EyeOff, LayoutDashboard, Flag } from 'lucide-react';
import { detectPlatform, normalizeHostname, type PlatformId, type ThreatVerdict } from '@shieldvn/shared';
import { bg, ToggleRow, useSettings } from '../../ui/shared.js';
import '../../styles.css';

function PopupApp() {
  const { settings, update } = useSettings();
  const [tab, setTab] = React.useState<chrome.tabs.Tab | null>(null);
  const [verdict, setVerdict] = React.useState<ThreatVerdict | null>(null);
  const [platform, setPlatform] = React.useState<PlatformId>('web');
  const [statusMsg, setStatusMsg] = React.useState('');
  const [privacyCounts, setPrivacyCounts] = React.useState<Record<string, number>>({});

  React.useEffect(() => {
    void (async () => {
      const [active] = await chrome.tabs.query({ active: true, currentWindow: true });
      setTab(active ?? null);
      if (active?.url?.startsWith('http')) {
        setPlatform(detectPlatform(active.url));
        const v = await bg<ThreatVerdict>({ type: 'CHECK_URL', url: active.url });
        setVerdict(v);
      }
      const c = await chrome.storage.local.get('shieldvn_privacy_counts');
      setPrivacyCounts((c.shieldvn_privacy_counts as Record<string, number>) ?? {});
    })();
  }, []);

  if (!settings) return <div className="p-4 text-sm text-slate-400">Đang tải ShieldVN...</div>;

  const host = tab?.url ? normalizeHostname(tab.url) : '';
  const isBlocked = host ? settings.customBlacklist.includes(host) : false;

  const openSidePanel = async () => {
    if (tab?.windowId !== undefined) {
      await chrome.sidePanel.open({ windowId: tab.windowId });
      window.close();
    }
  };

  const openDashboard = () => {
    void chrome.runtime.openOptionsPage();
  };

  const toggleBlock = async () => {
    if (!host) return;
    const res = await bg<{ blocked: boolean }>({ type: 'TOGGLE_BLOCK_DOMAIN', hostname: host });
    setStatusMsg(res.blocked ? `Đã chặn ${host}` : `Đã bỏ chặn ${host}`);
    await update({});
  };

  const reportSite = async () => {
    if (!tab?.url) return;
    await bg({ type: 'SUBMIT_REPORT', url: tab.url, platform, category: 'phishing', note: 'Báo cáo từ Popup' });
    setStatusMsg('Đã gửi báo cáo!');
  };

  const startBlur = async () => {
    if (tab?.id) {
      await chrome.tabs.sendMessage(tab.id, { type: 'START_BLUR_PICKER' }).catch(() => null);
      window.close();
    }
  };

  const scoreColor =
    !verdict || verdict.level === 'safe'
      ? 'text-emerald-400 border-emerald-500/30 bg-emerald-500/10'
      : verdict.level === 'suspicious'
        ? 'text-amber-400 border-amber-500/30 bg-amber-500/10'
        : 'text-red-400 border-red-500/30 bg-red-500/10';

  return (
    <div className="p-4 space-y-3 bg-slate-950 text-slate-100">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <div className="p-1.5 rounded-lg bg-emerald-500/15 text-emerald-400">
            <Shield className="w-5 h-5" />
          </div>
          <div>
            <h1 className="font-bold text-base leading-tight">ShieldVN</h1>
            <p className="text-[11px] text-slate-400">Social Security & Privacy</p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => void update({ enabled: !settings.enabled })}
          className={`px-3 py-1 rounded-full text-xs font-semibold cursor-pointer ${
            settings.enabled ? 'bg-emerald-500 text-slate-950' : 'bg-slate-800 text-slate-300'
          }`}
        >
          {settings.enabled ? 'ĐANG BẬT' : 'ĐANG TẮT'}
        </button>
      </div>

      {/* Current site verdict */}
      <div className={`rounded-xl border p-3 ${scoreColor}`}>
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            {verdict?.level === 'malicious' ? (
              <ShieldAlert className="w-5 h-5 shrink-0" />
            ) : (
              <ShieldCheck className="w-5 h-5 shrink-0" />
            )}
            <div className="min-w-0">
              <div className="text-sm font-semibold truncate">{host || 'Trang hệ thống'}</div>
              <div className="text-[11px] opacity-80">
                {verdict
                  ? verdict.level === 'safe'
                    ? `An toàn • Rủi ro ${verdict.score}/100`
                    : verdict.reasons[0] ?? `Rủi ro ${verdict.score}/100`
                  : 'Chưa kiểm tra'}
              </div>
            </div>
          </div>
          <span className="text-xs font-bold uppercase px-2 py-0.5 rounded bg-slate-900/60 shrink-0">
            {platform}
          </span>
        </div>
      </div>

      {platform !== 'web' && (privacyCounts.total ?? 0) > 0 && (
        <div className="text-[11px] rounded-lg bg-emerald-950/50 border border-emerald-500/30 text-emerald-300 px-3 py-1.5">
          🛡️ Đã chặn <strong>{privacyCounts.total}</strong> tín hiệu Seen/Story/Typing (FB Story: {privacyCounts.fb_story_seen ?? 0}, IG Story: {privacyCounts.ig_story_seen ?? 0})
        </div>
      )}

      {/* Platform quick privacy toggles */}
      <div className="card px-3 py-2 divide-y divide-slate-800">
        {platform === 'facebook' && (
          <>
            <ToggleRow label="Chặn Đã xem (Messenger)" checked={settings.facebook.blockSeen} onChange={(v) => void update({ facebook: { ...settings.facebook, blockSeen: v } })} />
            <ToggleRow label="Chặn Đang nhập..." checked={settings.facebook.blockTyping} onChange={(v) => void update({ facebook: { ...settings.facebook, blockTyping: v } })} />
            <ToggleRow label="Xem Story ẩn danh" checked={settings.facebook.blockStorySeen} onChange={(v) => void update({ facebook: { ...settings.facebook, blockStorySeen: v } })} />
            <ToggleRow label="Làm mờ Boss Key (Alt+X)" checked={settings.facebook.bossKeyBlur} onChange={(v) => void update({ facebook: { ...settings.facebook, bossKeyBlur: v } })} />
          </>
        )}
        {platform === 'zalo' && (
          <>
            <ToggleRow label="Chặn Đã xem Zalo Web" checked={settings.zalo.blockSeen} onChange={(v) => void update({ zalo: { ...settings.zalo, blockSeen: v } })} />
            <ToggleRow label="Chặn Đang soạn tin..." checked={settings.zalo.blockTyping} onChange={(v) => void update({ zalo: { ...settings.zalo, blockTyping: v } })} />
            <ToggleRow label="Cảnh báo tin nhắn lừa đảo" checked={settings.zalo.inChatScamAlert} onChange={(v) => void update({ zalo: { ...settings.zalo, inChatScamAlert: v } })} />
            <ToggleRow label="Làm mờ Boss Key (Alt+X)" checked={settings.zalo.bossKeyBlur} onChange={(v) => void update({ zalo: { ...settings.zalo, bossKeyBlur: v } })} />
          </>
        )}
        {platform === 'instagram' && (
          <>
            <ToggleRow label="Xem Story ẩn danh" checked={settings.instagram.blockStorySeen} onChange={(v) => void update({ instagram: { ...settings.instagram, blockStorySeen: v } })} />
            <ToggleRow label="Chặn Đã xem DM" checked={settings.instagram.blockSeen} onChange={(v) => void update({ instagram: { ...settings.instagram, blockSeen: v } })} />
            <ToggleRow label="Chặn Đang nhập DM" checked={settings.instagram.blockTyping} onChange={(v) => void update({ instagram: { ...settings.instagram, blockTyping: v } })} />
            <ToggleRow label="Làm mờ Boss Key (Alt+X)" checked={settings.instagram.bossKeyBlur} onChange={(v) => void update({ instagram: { ...settings.instagram, bossKeyBlur: v } })} />
          </>
        )}
        {platform === 'web' && (
          <>
            <ToggleRow label="Chống Lừa đảo (Anti-Phishing)" checked={settings.antiPhishing} onChange={(v) => void update({ antiPhishing: v })} />
            <ToggleRow label="Chặn Tracker & Đào coin" checked={settings.blockTrackers} onChange={(v) => void update({ blockTrackers: v })} />
            <ToggleRow label="Lá chắn tải file nguy hiểm" checked={settings.downloadGuard} onChange={(v) => void update({ downloadGuard: v })} />
            <ToggleRow label="Mở khóa chuột phải & copy" checked={settings.unlockRightClick} onChange={(v) => void update({ unlockRightClick: v })} />
          </>
        )}
      </div>

      {/* Action buttons */}
      <div className="grid grid-cols-2 gap-2 text-xs">
        <button type="button" onClick={() => void openSidePanel()} className="btn-primary flex items-center justify-center gap-1.5">
          <Sparkles className="w-3.5 h-3.5" /> AI Side Panel
        </button>
        <button type="button" onClick={openDashboard} className="btn-secondary flex items-center justify-center gap-1.5">
          <LayoutDashboard className="w-3.5 h-3.5" /> Dashboard
        </button>
        <button type="button" onClick={() => void toggleBlock()} disabled={!host} className="btn-secondary flex items-center justify-center gap-1.5">
          <Ban className="w-3.5 h-3.5" /> {isBlocked ? 'Bỏ chặn site' : 'Chặn site này'}
        </button>
        <button type="button" onClick={() => void startBlur()} className="btn-secondary flex items-center justify-center gap-1.5">
          <EyeOff className="w-3.5 h-3.5" /> Làm mờ vùng
        </button>
      </div>

      <div className="flex items-center justify-between text-[11px] text-slate-400 pt-1">
        <button type="button" onClick={() => void reportSite()} className="hover:text-amber-400 flex items-center gap-1 cursor-pointer">
          <Flag className="w-3 h-3" /> Báo cáo lừa đảo
        </button>
        <span>{statusMsg || 'Ctrl/Alt+X: Boss Key • Alt+L: Khóa PIN'}</span>
      </div>
    </div>
  );
}

createRoot(document.getElementById('root')!).render(<PopupApp />);
