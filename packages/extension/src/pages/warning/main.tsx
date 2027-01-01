import React from 'react';
import { createRoot } from 'react-dom/client';
import { ShieldAlert, ArrowLeft, CheckCircle2, AlertTriangle } from 'lucide-react';
import { bg } from '../../ui/shared.js';
import '../../styles.css';

function WarningApp() {
  const params = new URLSearchParams(location.search);
  const rawUrl = params.get('url') ?? '';
  const host = params.get('host') ?? '';
  const score = Number(params.get('score') ?? '80');
  const layer = params.get('layer') ?? 'local_feed';
  const reason = params.get('reason') ?? 'Phát hiện dấu hiệu lừa đảo hoặc mã độc.';

  const safeHttpUrl = /^https?:\/\//i.test(rawUrl) ? rawUrl : '';

  const goBack = () => {
    if (history.length > 1) history.back();
    else window.close();
  };

  const bypassTemp = async () => {
    if (!host || !safeHttpUrl) return;
    await bg({ type: 'ADD_TEMP_BYPASS', hostname: host, minutes: 15 });
    location.href = safeHttpUrl;
  };

  const whitelistSite = async () => {
    if (!host || !safeHttpUrl) return;
    await bg({ type: 'ADD_WHITELIST', hostname: host });
    location.href = safeHttpUrl;
  };

  return (
    <div className="min-h-screen flex items-center justify-center p-6 bg-gradient-to-b from-red-950/50 via-slate-950 to-slate-950">
      <div className="max-w-xl w-full card border-red-500/40 p-8 space-y-5 shadow-2xl">
        <div className="flex items-center gap-3">
          <div className="p-3 rounded-2xl bg-red-500/20 text-red-400">
            <ShieldAlert className="w-8 h-8" />
          </div>
          <div>
            <h1 className="text-2xl font-bold text-red-300">ShieldVN đã chặn trang này</h1>
            <p className="text-sm text-slate-400">Điểm rủi ro: {score}/100 • Lớp phát hiện: {layer}</p>
          </div>
        </div>

        <div className="rounded-xl bg-slate-900 border border-slate-800 p-4 space-y-2">
          <div className="text-xs uppercase text-slate-400">Địa chỉ bị chặn</div>
          <div className="font-mono text-sm text-red-200 break-all">{rawUrl || host}</div>
        </div>

        <div className="space-y-1.5">
          <div className="text-sm font-semibold flex items-center gap-1.5 text-amber-300">
            <AlertTriangle className="w-4 h-4" /> Lý do cảnh báo
          </div>
          <ul className="list-disc pl-5 text-sm text-slate-300 space-y-1">
            {reason.split(' | ').map((r) => (
              <li key={r}>{r}</li>
            ))}
          </ul>
        </div>

        <div className="flex flex-wrap gap-3 pt-2">
          <button type="button" onClick={goBack} className="btn-primary flex items-center gap-2">
            <ArrowLeft className="w-4 h-4" /> Quay lại an toàn
          </button>
          {safeHttpUrl && (
            <>
              <button type="button" onClick={() => void bypassTemp()} className="btn-secondary text-sm">
                Tiếp tục truy cập (15 phút)
              </button>
              <button type="button" onClick={() => void whitelistSite()} className="btn-secondary text-sm flex items-center gap-1.5">
                <CheckCircle2 className="w-4 h-4 text-emerald-400" /> Đánh dấu an toàn
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

createRoot(document.getElementById('root')!).render(<WarningApp />);
