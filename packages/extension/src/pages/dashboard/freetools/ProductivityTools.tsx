import React from 'react';
import { calcSleepCycles, wordStats } from './logic.js';

function playBeep() {
  try {
    const ctx = new AudioContext();
    const osc = ctx.createOscillator();
    osc.frequency.value = 660;
    osc.connect(ctx.destination);
    osc.start();
    setTimeout(() => { osc.stop(); void ctx.close(); }, 300);
  } catch { /* audio blocked */ }
}

export function PomodoroTool() {
  const [sec, setSec] = React.useState(25 * 60);
  const [run, setRun] = React.useState(false);
  React.useEffect(() => {
    if (!run) return;
    const t = setInterval(() => {
      setSec((s) => {
        if (s <= 1) { setRun(false); playBeep(); return 0; }
        return s - 1;
      });
    }, 1000);
    return () => clearInterval(t);
  }, [run]);
  return (
    <div className="space-y-3 text-center">
      <div className="flex justify-center gap-2 text-xs">
        <button type="button" onClick={() => { setRun(false); setSec(25 * 60); }} className="btn-secondary">Focus 25p</button>
        <button type="button" onClick={() => { setRun(false); setSec(5 * 60); }} className="btn-secondary">Nghỉ ngắn 5p</button>
        <button type="button" onClick={() => { setRun(false); setSec(15 * 60); }} className="btn-secondary">Nghỉ dài 15p</button>
      </div>
      <div className="text-5xl font-mono font-bold text-emerald-400">
        {String(Math.floor(sec / 60)).padStart(2, '0')}:{String(sec % 60).padStart(2, '0')}
      </div>
      <button type="button" onClick={() => setRun((r) => !r)} className="btn-primary text-xs">{run ? 'Tạm dừng' : 'Bắt đầu'}</button>
    </div>
  );
}

export function ChronometerTool() {
  const [ms, setMs] = React.useState(0);
  const [run, setRun] = React.useState(false);
  const [laps, setLaps] = React.useState<number[]>([]);
  const startRef = React.useRef(0);

  React.useEffect(() => {
    if (!run) return;
    startRef.current = performance.now() - ms;
    const id = setInterval(() => setMs(performance.now() - startRef.current), 33);
    return () => clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [run]);

  const fmt = (t: number) => {
    const mins = Math.floor(t / 60000);
    const secs = Math.floor((t % 60000) / 1000);
    const cs = Math.floor((t % 1000) / 10);
    return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}.${String(cs).padStart(2, '0')}`;
  };
  return (
    <div className="space-y-3 text-center">
      <div className="text-4xl font-mono font-bold text-sky-400">{fmt(ms)}</div>
      <div className="flex justify-center gap-2 text-xs">
        <button type="button" onClick={() => setRun((r) => !r)} className="btn-primary">{run ? 'Dừng' : 'Chạy'}</button>
        {run && <button type="button" onClick={() => setLaps((l) => [ms, ...l])} className="btn-secondary">Lap</button>}
        <button type="button" onClick={() => { setRun(false); setMs(0); setLaps([]); }} className="btn-secondary">Reset</button>
      </div>
      {laps.length > 0 && <div className="text-xs font-mono space-y-1 max-h-36 overflow-y-auto">{laps.map((l, i) => <div key={i}>Lap #{laps.length - i}: {fmt(l)}</div>)}</div>}
    </div>
  );
}

export function SleepytimeTool() {
  const [mode, setMode] = React.useState<'wake' | 'sleep'>('wake');
  const [wakeTime, setWakeTime] = React.useState('06:30');
  const times = calcSleepCycles(mode, wakeTime);
  return (
    <div className="space-y-3 text-xs">
      <div className="flex flex-wrap gap-2 items-center">
        <button type="button" onClick={() => setMode('wake')} className={mode === 'wake' ? 'btn-primary' : 'btn-secondary'}>Tôi muốn thức dậy lúc...</button>
        <button type="button" onClick={() => setMode('sleep')} className={mode === 'sleep' ? 'btn-primary' : 'btn-secondary'}>Nếu tôi đi ngủ ngay bây giờ</button>
        {mode === 'wake' && <input type="time" value={wakeTime} onChange={(e) => setWakeTime(e.target.value)} className="input py-1" />}
      </div>
      <div className="grid grid-cols-2 gap-2">
        {times.map((t) => <div key={t} className="bg-slate-950 border border-slate-800 rounded p-2.5 font-mono text-emerald-300">{t}</div>)}
      </div>
      <div className="text-slate-400">Tính theo chu kỳ giấc ngủ 90 phút + 14 phút đi vào giấc ngủ.</div>
    </div>
  );
}

const PASSAGES = [
  'Bao mat thong tin ca nhan tren mang xa hoi giup ban tranh lua dao truc tuyen, bao ve tai khoan ngan hang va du lieu cong viec moi ngay.',
  'Always verify links before clicking, enable two-factor authentication, and never share one-time passwords with anyone online.',
];

export function TypingSpeedTool() {
  const [idx, setIdx] = React.useState(0);
  const target = PASSAGES[idx]!;
  const [typed, setTyped] = React.useState('');
  const [startTs, setStartTs] = React.useState<number | null>(null);
  const [now, setNow] = React.useState(Date.now());

  React.useEffect(() => {
    if (!startTs || typed.length >= target.length) return;
    const t = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(t);
  }, [startTs, typed.length, target.length]);

  const elapsedMin = startTs ? Math.max(0.01, (now - startTs) / 60000) : 0;
  const words = typed.trim() ? typed.trim().split(/\s+/).length : 0;
  const wpm = startTs ? Math.round(words / elapsedMin) : 0;
  let correct = 0;
  for (let i = 0; i < typed.length; i++) if (typed[i] === target[i]) correct++;
  const acc = typed.length ? Math.round((correct / typed.length) * 100) : 100;

  return (
    <div className="space-y-3 text-xs">
      <div className="flex justify-between items-center">
        <div className="flex gap-3 font-mono text-sm"><span>WPM: <strong className="text-emerald-400">{wpm}</strong></span><span>Chính xác: <strong className="text-sky-400">{acc}%</strong></span></div>
        <button type="button" onClick={() => { setIdx((i) => (i + 1) % PASSAGES.length); setTyped(''); setStartTs(null); }} className="btn-secondary">Đổi đoạn</button>
      </div>
      <div className="bg-slate-950 p-3 rounded border border-slate-800 font-mono text-sm text-slate-300 leading-relaxed">{target}</div>
      <textarea
        value={typed}
        onChange={(e) => { if (!startTs) { setStartTs(Date.now()); setNow(Date.now()); } setTyped(e.target.value); }}
        placeholder="Bắt đầu gõ lại đoạn văn bản trên..."
        className="input w-full h-24 font-mono"
      />
    </div>
  );
}

export function WheelOfNamesTool() {
  const [raw, setRaw] = React.useState('An\nBình\nChi\nDũng\nHà\nMinh');
  const [winner, setWinner] = React.useState('');
  const [angle, setAngle] = React.useState(0);
  const canvasRef = React.useRef<HTMLCanvasElement>(null);
  const names = raw.split(/\r?\n/).map((s) => s.trim()).filter(Boolean);

  React.useEffect(() => {
    const c = canvasRef.current;
    if (!c || names.length === 0) return;
    const ctx = c.getContext('2d')!;
    const r = c.width / 2;
    ctx.clearRect(0, 0, c.width, c.height);
    const slice = (Math.PI * 2) / names.length;
    const colors = ['#10b981', '#0ea5e9', '#6366f1', '#ec4899', '#f59e0b', '#14b8a6'];
    names.forEach((n, i) => {
      const a0 = angle + i * slice;
      ctx.beginPath();
      ctx.moveTo(r, r);
      ctx.arc(r, r, r - 6, a0, a0 + slice);
      ctx.fillStyle = colors[i % colors.length]!;
      ctx.fill();
      ctx.save();
      ctx.translate(r, r);
      ctx.rotate(a0 + slice / 2);
      ctx.fillStyle = '#0f172a';
      ctx.font = 'bold 12px sans-serif';
      ctx.textAlign = 'right';
      ctx.fillText(n.slice(0, 14), r - 18, 4);
      ctx.restore();
    });
  }, [angle, names]);

  const spin = () => {
    if (names.length === 0) return;
    const start = angle;
    const delta = Math.PI * 2 * (5 + Math.random() * 4);
    const t0 = performance.now();
    const step = (t: number) => {
      const p = Math.min(1, (t - t0) / 2800);
      const ease = 1 - (1 - p) ** 3;
      const cur = start + delta * ease;
      setAngle(cur);
      if (p < 1) requestAnimationFrame(step);
      else {
        const norm = ((Math.PI * 1.5 - cur) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2);
        setWinner(names[Math.floor((norm / (Math.PI * 2)) * names.length)] ?? '');
      }
    };
    requestAnimationFrame(step);
  };

  return (
    <div className="grid md:grid-cols-2 gap-4 items-center text-xs">
      <div className="space-y-2">
        <textarea value={raw} onChange={(e) => setRaw(e.target.value)} className="input w-full h-40 font-mono" />
        <button type="button" onClick={spin} className="btn-primary w-full">Quay ngay!</button>
        {winner && <div className="text-sm font-bold text-emerald-400">Kết quả: {winner}</div>}
      </div>
      <div className="flex flex-col items-center">
        <div className="text-red-400 text-lg leading-none">▼</div>
        <canvas ref={canvasRef} width={220} height={220} />
      </div>
    </div>
  );
}

export function RandomNumberTool() {
  const [min, setMin] = React.useState(1);
  const [max, setMax] = React.useState(100);
  const [count, setCount] = React.useState(5);
  const [unique, setUnique] = React.useState(true);
  const [res, setRes] = React.useState<number[]>([]);
  const roll = () => {
    const lo = Math.min(min, max), hi = Math.max(min, max);
    const span = hi - lo + 1;
    if (unique && count > span) return;
    const out: number[] = [];
    const seen = new Set<number>();
    while (out.length < Math.min(1000, Math.max(1, count))) {
      const n = lo + Math.floor(Math.random() * span);
      if (unique && seen.has(n)) continue;
      seen.add(n);
      out.push(n);
    }
    setRes(out);
  };
  return (
    <div className="space-y-3 text-xs">
      <div className="flex flex-wrap gap-2 items-center">
        <label>Min <input type="number" value={min} onChange={(e) => setMin(Number(e.target.value))} className="input w-20 py-1" /></label>
        <label>Max <input type="number" value={max} onChange={(e) => setMax(Number(e.target.value))} className="input w-20 py-1" /></label>
        <label>Số lượng <input type="number" min={1} max={1000} value={count} onChange={(e) => setCount(Number(e.target.value))} className="input w-20 py-1" /></label>
        <label className="flex items-center gap-1"><input type="checkbox" checked={unique} onChange={(e) => setUnique(e.target.checked)} /> Không trùng</label>
        <button type="button" onClick={roll} className="btn-primary">Tạo số</button>
      </div>
      {res.length > 0 && <div className="bg-slate-950 p-3 rounded border border-slate-800 font-mono text-sm">{res.join(', ')}</div>}
    </div>
  );
}

export function WordCounterTool() {
  const [text, setText] = React.useState('');
  const st = wordStats(text);
  return (
    <div className="space-y-3 text-xs">
      <textarea value={text} onChange={(e) => setText(e.target.value)} placeholder="Dán văn bản cần đếm..." className="input w-full h-32" />
      <div className="grid grid-cols-3 md:grid-cols-6 gap-2 text-center">
        {[['Từ', st.words], ['Ký tự', st.chars], ['Không cách', st.noSpace], ['Câu', st.sentences], ['Đoạn', st.paragraphs], ['Đọc (phút)', st.readMin]].map(([k, v]) => (
          <div key={String(k)} className="bg-slate-950 border border-slate-800 rounded p-2"><div className="text-slate-400">{k}</div><div className="text-lg font-bold text-emerald-400">{v}</div></div>
        ))}
      </div>
      {st.topKeywords.length > 0 && <div className="text-slate-400">Từ khóa nổi bật: {st.topKeywords.map(([k, c]) => `${k} (${c})`).join(' • ')}</div>}
    </div>
  );
}
