import React from 'react';
import {
  detectPlatform,
  sha1HexUpper,
  type ActivityLogEntry,
  type ShieldSettings,
  type ThreatCategory,
} from '@shieldvn/shared';
import { bg, downloadTextFile } from '../../../ui/shared.js';

interface TabProps {
  settings: ShieldSettings;
  update: (patch: Partial<ShieldSettings>) => Promise<ShieldSettings>;
}

const CHECKLIST = [
  { id: 'fb_2fa', label: 'Bật xác thực 2 yếu tố (2FA) trên Facebook', url: 'https://accountscenter.facebook.com/password_and_security' },
  { id: 'fb_devices', label: 'Kiểm tra & đăng xuất thiết bị lạ trên Facebook', url: 'https://accountscenter.facebook.com/password_and_security/login_activity' },
  { id: 'fb_apps', label: 'Thu hồi ứng dụng/game bên thứ 3 lạ liên kết FB', url: 'https://www.facebook.com/settings?tab=applications' },
  { id: 'ig_2fa', label: 'Bật 2FA & kiểm tra thiết bị Instagram', url: 'https://accountscenter.instagram.com/password_and_security' },
  { id: 'zalo_pin', label: 'Bật khóa mã PIN & 2FA trên ứng dụng Zalo điện thoại', url: 'https://zalo.me/' },
  { id: 'chrome_safe', label: 'Bật Duyệt web an toàn nâng cao (Chrome Enhanced Protection)', url: 'chrome://settings/security' },
];

export function AuditMiniToolsTab({ settings, update }: TabProps) {
  const [pw, setPw] = React.useState('');
  const [hibpRes, setHibpRes] = React.useState('');

  const doneCount = settings.securityChecklistDone.length;
  const auditScore = Math.round((doneCount / CHECKLIST.length) * 100);

  const toggleCheck = (id: string) => {
    const exists = settings.securityChecklistDone.includes(id);
    const next = exists
      ? settings.securityChecklistDone.filter((x) => x !== id)
      : [...settings.securityChecklistDone, id];
    void update({ securityChecklistDone: next });
  };

  // k-anonymity HIBP check: only sends first 5 hex chars of SHA-1 hash
  const checkPasswordBreach = async () => {
    if (!pw) return;
    setHibpRes('Đang kiểm tra theo chuẩn k-anonymity...');
    try {
      const hash = await sha1HexUpper(pw);
      const prefix = hash.slice(0, 5);
      const suffix = hash.slice(5);
      const res = await fetch(`https://api.pwnedpasswords.com/range/${prefix}`);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const text = await res.text();
      const hit = text.split(/\r?\n/).find((line) => line.startsWith(`${suffix}:`));
      if (hit) {
        setHibpRes(`⚠ Mật khẩu này đã từng bị rò rỉ ${hit.split(':')[1]} lần! Nên đổi ngay.`);
      } else {
        setHibpRes('✅ Không tìm thấy mật khẩu này trong cơ sở dữ liệu rò rỉ công khai.');
      }
    } catch (err) {
      setHibpRes(`Lỗi kiểm tra: ${err instanceof Error ? err.message : String(err)}`);
    }
  };

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold">Kiểm tra bảo mật tài khoản (Security Audit)</h1>

      <div className="card p-5 space-y-3">
        <div className="flex items-center justify-between">
          <div className="font-semibold">Checklist rà soát FB / Zalo / IG / Trình duyệt</div>
          <span className="text-sm font-bold text-emerald-400">Điểm: {auditScore}/100</span>
        </div>
        <div className="h-2 bg-slate-800 rounded-full overflow-hidden">
          <div className="h-full bg-emerald-500 transition-all" style={{ width: `${auditScore}%` }} />
        </div>
        <div className="space-y-2 pt-1">
          {CHECKLIST.map((item) => (
            <div key={item.id} className="flex items-center justify-between gap-2 text-sm bg-slate-950 px-3 py-2 rounded-lg border border-slate-800">
              <label className="flex items-center gap-2 cursor-pointer">
                <input type="checkbox" checked={settings.securityChecklistDone.includes(item.id)} onChange={() => toggleCheck(item.id)} className="accent-emerald-500" />
                <span>{item.label}</span>
              </label>
              <a href={item.url} target="_blank" rel="noreferrer" className="text-xs text-emerald-400 hover:underline shrink-0">Mở cài đặt →</a>
            </div>
          ))}
        </div>
      </div>

      <div className="card p-5 space-y-3">
        <div className="font-semibold">Kiểm tra rò rỉ mật khẩu (HIBP k-anonymity)</div>
        <div className="flex gap-2">
          <input type="password" value={pw} onChange={(e) => setPw(e.target.value)} placeholder="Chỉ gửi 5 ký tự đầu hash SHA-1" className="input flex-1 text-sm" />
          <button type="button" onClick={() => void checkPasswordBreach()} className="btn-primary text-xs">Kiểm tra</button>
        </div>
        {hibpRes && <div className="text-xs text-slate-300">{hibpRes}</div>}
      </div>
    </div>
  );
}

export function ActivityLogsTab({ settings: _s, update: _u }: TabProps) {
  const [logs, setLogs] = React.useState<ActivityLogEntry[]>([]);
  const [filter, setFilter] = React.useState('');
  const [repUrl, setRepUrl] = React.useState('');
  const [repCat, setRepCat] = React.useState<ThreatCategory>('scam_vn');
  const [repNote, setRepNote] = React.useState('');
  const [repMsg, setRepMsg] = React.useState('');

  const load = React.useCallback(async () => {
    const l = await bg<ActivityLogEntry[]>({ type: 'GET_LOGS', limit: 300 });
    setLogs(Array.isArray(l) ? l : []);
  }, []);

  React.useEffect(() => {
    void load();
  }, [load]);

  const submitReport = async () => {
    if (!repUrl.trim()) return;
    const res = await bg<{ ok: boolean; localOnly?: boolean }>({
      type: 'SUBMIT_REPORT',
      url: repUrl.trim(),
      platform: detectPlatform(repUrl.trim()),
      category: repCat,
      note: repNote,
    });
    setRepMsg(res.ok ? (res.localOnly ? 'Đã ghi nhật ký cục bộ (Backend đang tắt).' : 'Đã gửi báo cáo lên Backend cộng đồng!') : 'Lỗi gửi báo cáo.');
    setRepUrl('');
    setRepNote('');
    await load();
  };

  const filtered = logs.filter((l) => `${l.target} ${l.detail} ${l.platform} ${l.action}`.toLowerCase().includes(filter.toLowerCase()));

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold">Nhật ký hoạt động & Báo cáo lừa đảo</h1>
        <div className="flex gap-2">
          <button type="button" onClick={() => downloadTextFile('shieldvn-logs.json', JSON.stringify(logs, null, 2))} className="btn-secondary text-xs">Xuất JSON</button>
          <button type="button" onClick={() => void bg({ type: 'CLEAR_LOGS' }).then(load)} className="btn-secondary text-xs text-red-400">Xóa nhật ký</button>
        </div>
      </div>

      {/* Report form */}
      <div className="card p-5 space-y-3">
        <div className="font-semibold">Báo cáo liên kết lừa đảo / giả mạo</div>
        <div className="grid md:grid-cols-3 gap-2">
          <input value={repUrl} onChange={(e) => setRepUrl(e.target.value)} placeholder="https://lua-dao.xyz" className="input md:col-span-2 text-sm" />
          <select value={repCat} onChange={(e) => setRepCat(e.target.value as ThreatCategory)} className="input text-sm">
            <option value="scam_vn">Lừa đảo VN (VNeID/NH)</option>
            <option value="phishing">Phishing đăng nhập</option>
            <option value="malware">Mã độc / APK</option>
            <option value="fake_login">Trang login giả</option>
            <option value="crypto_drainer">Crypto drainer</option>
          </select>
        </div>
        <div className="flex gap-2">
          <input value={repNote} onChange={(e) => setRepNote(e.target.value)} placeholder="Ghi chú thêm (tùy chọn)..." className="input flex-1 text-sm" />
          <button type="button" onClick={() => void submitReport()} className="btn-primary text-sm">Gửi báo cáo</button>
        </div>
        {repMsg && <div className="text-xs text-emerald-400">{repMsg}</div>}
      </div>

      {/* Log list */}
      <div className="card p-5 space-y-3">
        <input value={filter} onChange={(e) => setFilter(e.target.value)} placeholder="Tìm kiếm nhật ký..." className="input w-full text-sm" />
        <div className="divide-y divide-slate-800 max-h-96 overflow-y-auto text-xs">
          {filtered.length === 0 ? (
            <div className="py-6 text-center text-slate-500">Chưa có sự kiện nào được ghi lại.</div>
          ) : (
            filtered.map((l) => (
              <div key={l.id} className="py-2.5 flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className={`px-1.5 py-0.5 rounded uppercase text-[10px] font-bold ${l.level === 'malicious' ? 'bg-red-500/20 text-red-300' : 'bg-amber-500/20 text-amber-300'}`}>{l.action}</span>
                    <span className="text-slate-400">{l.platform}</span>
                    <span className="text-slate-500">{new Date(l.ts).toLocaleString('vi-VN')}</span>
                  </div>
                  <div className="font-mono text-slate-200 break-all mt-1">{l.target}</div>
                  <div className="text-slate-400">{l.detail}</div>
                </div>
                <button type="button" onClick={() => void bg({ type: 'ADD_WHITELIST', hostname: l.target })} className="text-emerald-400 hover:underline shrink-0 cursor-pointer">
                  Whitelist
                </button>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
