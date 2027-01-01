import React from 'react';
import { createRoot } from 'react-dom/client';
import { Send, Sparkles, ShieldAlert, FileText, Languages, MessageSquareReply, Users } from 'lucide-react';
import { analyzeMessageScamText, type AiChatRequest, type AiChatResponse } from '@shieldvn/shared';
import { consumePendingAiTask } from '../../storage/settings.js';
import { bg } from '../../ui/shared.js';
import '../../styles.css';

const TASKS: Array<{ id: AiChatRequest['task']; label: string; icon: React.ReactNode }> = [
  { id: 'scam_check', label: 'Soi lừa đảo', icon: <ShieldAlert className="w-3.5 h-3.5" /> },
  { id: 'summarize', label: 'Tóm tắt', icon: <FileText className="w-3.5 h-3.5" /> },
  { id: 'translate', label: 'Dịch', icon: <Languages className="w-3.5 h-3.5" /> },
  { id: 'reply', label: 'Gợi ý trả lời', icon: <MessageSquareReply className="w-3.5 h-3.5" /> },
  { id: 'group_mod', label: 'Duyệt bài Group', icon: <Users className="w-3.5 h-3.5" /> },
];

function SidePanelApp() {
  const [task, setTask] = React.useState<AiChatRequest['task']>('scam_check');
  const [input, setInput] = React.useState('');
  const [result, setResult] = React.useState<AiChatResponse | null>(null);
  const [offlineCheck, setOfflineCheck] = React.useState<ReturnType<typeof analyzeMessageScamText> | null>(null);
  const [loading, setLoading] = React.useState(false);

  const run = React.useCallback(async (t: AiChatRequest['task'], txt: string) => {
    if (!txt.trim()) return;
    setLoading(true);
    setResult(null);
    if (t === 'scam_check') setOfflineCheck(analyzeMessageScamText(txt));
    else setOfflineCheck(null);
    const res = await bg<AiChatResponse>({ type: 'AI_REQUEST', payload: { task: t, text: txt } });
    setResult(res);
    setLoading(false);
  }, []);

  React.useEffect(() => {
    const checkPending = async () => {
      const pending = await consumePendingAiTask();
      if (pending) {
        const t = (pending.task as AiChatRequest['task']) || 'scam_check';
        setTask(t);
        setInput(pending.text);
        void run(t, pending.text);
      }
    };
    void checkPending();
    const listener = (changes: Record<string, chrome.storage.StorageChange>, area: string) => {
      if (area === 'local' && changes.shieldvn_pending_ai?.newValue) void checkPending();
    };
    chrome.storage.onChanged.addListener(listener);
    return () => chrome.storage.onChanged.removeListener(listener);
  }, [run]);

  const attachTabContent = async () => {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (!tab?.id) return;
    const res = (await chrome.tabs.sendMessage(tab.id, { type: 'GET_PAGE_TEXT' }).catch(() => null)) as {
      title?: string;
      url?: string;
      text?: string;
    } | null;
    if (res?.text) setInput(`Trang: ${res.title ?? ''}\nURL: ${res.url ?? ''}\n\n${res.text}`);
  };

  return (
    <div className="p-4 min-h-screen flex flex-col gap-3 bg-slate-950 text-slate-100">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Sparkles className="w-5 h-5 text-emerald-400" />
          <h1 className="font-bold text-base">ShieldVN AI Side Panel</h1>
        </div>
        <button type="button" onClick={() => void attachTabContent()} className="btn-secondary text-xs">
          + Đính kèm trang
        </button>
      </div>

      <div className="flex flex-wrap gap-1.5">
        {TASKS.map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setTask(item.id)}
            className={`flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs border cursor-pointer ${
              task === item.id
                ? 'bg-emerald-500/20 border-emerald-500 text-emerald-300'
                : 'bg-slate-900 border-slate-800 text-slate-300 hover:bg-slate-800'
            }`}
          >
            {item.icon} {item.label}
          </button>
        ))}
      </div>

      <textarea
        value={input}
        onChange={(e) => setInput(e.target.value)}
        placeholder="Dán tin nhắn Zalo/Messenger/link hoặc nội dung cần phân tích..."
        className="input w-full h-36 text-sm resize-y"
      />

      <button type="button" disabled={loading || !input.trim()} onClick={() => void run(task, input)} className="btn-primary flex items-center justify-center gap-2 text-sm">
        <Send className="w-4 h-4" /> {loading ? 'Đang phân tích...' : 'Chạy phân tích'}
      </button>

      {offlineCheck && (
        <div
          className={`card p-3 text-xs border ${
            offlineCheck.level === 'malicious'
              ? 'border-red-500/50 bg-red-950/30 text-red-200'
              : offlineCheck.level === 'suspicious'
                ? 'border-amber-500/50 bg-amber-950/30 text-amber-200'
                : 'border-emerald-500/40 bg-emerald-950/20 text-emerald-200'
          }`}
        >
          <div className="font-semibold mb-1">Kiểm tra offline tức thì: {offlineCheck.score}/100 ({offlineCheck.level})</div>
          {offlineCheck.matches.length > 0 ? (
            <ul className="list-disc pl-4 space-y-0.5">
              {offlineCheck.matches.map((m) => <li key={m}>{m}</li>)}
            </ul>
          ) : (
            <div>Không khớp mẫu kịch bản lừa đảo VN phổ biến.</div>
          )}
        </div>
      )}

      {result && (
        <div className="card p-3 text-sm whitespace-pre-wrap leading-relaxed">
          {result.ok ? (
            <>
              <div className="text-[11px] text-emerald-400 mb-2">
                {result.provider} • {result.model}
              </div>
              {result.text}
            </>
          ) : (
            <div className="text-amber-300 text-xs">
              {result.error}
              <div className="mt-2">
                <button type="button" onClick={() => void chrome.runtime.openOptionsPage()} className="btn-secondary text-xs">
                  Cấu hình API Key (BYOK)
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

createRoot(document.getElementById('root')!).render(<SidePanelApp />);
