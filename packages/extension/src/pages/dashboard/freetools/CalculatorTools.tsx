import React from 'react';
import { downloadTextFile } from '../../../ui/shared.js';
import { csvToJson, jsonToDelimited } from './logic.js';

export function PercentageCalculatorTool() {
  const [a, setA] = React.useState(15);
  const [b, setB] = React.useState(200);
  return (
    <div className="space-y-3 text-xs">
      <div className="flex gap-3 items-center">
        <label>A <input type="number" value={a} onChange={(e) => setA(Number(e.target.value))} className="input w-24 py-1" /></label>
        <label>B <input type="number" value={b} onChange={(e) => setB(Number(e.target.value))} className="input w-24 py-1" /></label>
      </div>
      <div className="grid md:grid-cols-2 gap-2 font-mono">
        <div className="bg-slate-950 p-3 rounded border border-slate-800">{a}% của {b} = <strong>{((a / 100) * b).toFixed(2)}</strong></div>
        <div className="bg-slate-950 p-3 rounded border border-slate-800">{a} là bao nhiêu % của {b}? = <strong>{b ? ((a / b) * 100).toFixed(2) : 0}%</strong></div>
        <div className="bg-slate-950 p-3 rounded border border-slate-800">Tăng/giảm từ {a} → {b} = <strong>{a ? (((b - a) / a) * 100).toFixed(2) : 0}%</strong></div>
        <div className="bg-slate-950 p-3 rounded border border-slate-800">Giá gốc trước +{a}% của {b} = <strong>{(b / (1 + a / 100)).toFixed(2)}</strong></div>
      </div>
    </div>
  );
}

export function BmiCalculatorTool() {
  const [w, setW] = React.useState(65);
  const [h, setH] = React.useState(170);
  const bmi = h > 0 ? w / ((h / 100) ** 2) : 0;
  const label = bmi < 18.5 ? 'Thiếu cân' : bmi < 23 ? 'Bình thường (châu Á)' : bmi < 25 ? 'Thừa cân nhẹ' : bmi < 30 ? 'Tiền béo phì' : 'Béo phì';
  return (
    <div className="space-y-3 text-xs">
      <div className="flex gap-3 items-center">
        <label>Cân nặng (kg) <input type="number" value={w} onChange={(e) => setW(Number(e.target.value))} className="input w-24 py-1" /></label>
        <label>Chiều cao (cm) <input type="number" value={h} onChange={(e) => setH(Number(e.target.value))} className="input w-24 py-1" /></label>
      </div>
      <div className="bg-slate-950 p-4 rounded border border-slate-800 text-sm">BMI: <strong className="text-emerald-400">{bmi.toFixed(1)}</strong> — {label}</div>
    </div>
  );
}

export function DateCalculatorTool() {
  const [d1, setD1] = React.useState('2026-01-01');
  const [d2, setD2] = React.useState(new Date().toISOString().slice(0, 10));
  const diffMs = Math.abs(new Date(d2).getTime() - new Date(d1).getTime());
  const days = Math.floor(diffMs / 86400_000);
  return (
    <div className="space-y-3 text-xs">
      <div className="flex flex-wrap gap-3 items-center">
        <input type="date" value={d1} onChange={(e) => setD1(e.target.value)} className="input py-1" />
        <input type="date" value={d2} onChange={(e) => setD2(e.target.value)} className="input py-1" />
      </div>
      <div className="grid grid-cols-3 gap-2 font-mono text-center">
        <div className="bg-slate-950 p-3 rounded border border-slate-800"><strong>{days}</strong> ngày</div>
        <div className="bg-slate-950 p-3 rounded border border-slate-800"><strong>{(days * 24).toLocaleString()}</strong> giờ</div>
        <div className="bg-slate-950 p-3 rounded border border-slate-800"><strong>{(days * 1440).toLocaleString()}</strong> phút</div>
      </div>
    </div>
  );
}

const FALLBACK_RATES: Record<string, number> = {
  USD: 1, VND: 25400, EUR: 0.92, GBP: 0.79, JPY: 155, KRW: 1420, CNY: 7.25, SGD: 1.34, THB: 34.5, BTC: 0.0000105, ETH: 0.00031,
};

export function CurrencyConverterTool() {
  const [amount, setAmount] = React.useState(100);
  const [from, setFrom] = React.useState('USD');
  const [to, setTo] = React.useState('VND');
  const [rates, setRates] = React.useState<Record<string, number>>(FALLBACK_RATES);
  const [note, setNote] = React.useState('Tỉ giá tham khảo offline');

  const refresh = async () => {
    try {
      const res = await fetch('https://open.er-api.com/v6/latest/USD', { signal: AbortSignal.timeout(6000) });
      const json = (await res.json()) as { rates?: Record<string, number> };
      if (json.rates) { setRates({ ...FALLBACK_RATES, ...json.rates }); setNote('Đã cập nhật tỉ giá online (open.er-api.com)'); }
    } catch {
      setNote('Không kết nối được API — dùng tỉ giá offline.');
    }
  };
  const usd = amount / (rates[from] ?? 1);
  const converted = usd * (rates[to] ?? 1);
  const codes = Object.keys(rates).slice(0, 60);

  return (
    <div className="space-y-3 text-xs">
      <div className="flex flex-wrap gap-2 items-center">
        <input type="number" value={amount} onChange={(e) => setAmount(Number(e.target.value))} className="input w-28 py-1" />
        <select value={from} onChange={(e) => setFrom(e.target.value)} className="input py-1">{codes.map((c) => <option key={c} value={c}>{c}</option>)}</select>
        <span>→</span>
        <select value={to} onChange={(e) => setTo(e.target.value)} className="input py-1">{codes.map((c) => <option key={c} value={c}>{c}</option>)}</select>
        <button type="button" onClick={() => void refresh()} className="btn-secondary">Cập nhật tỉ giá</button>
      </div>
      <div className="bg-slate-950 p-3 rounded border border-slate-800 text-lg font-mono text-emerald-400">
        {converted.toLocaleString(undefined, { maximumFractionDigits: 6 })} {to}
      </div>
      <div className="text-slate-400">{note}</div>
    </div>
  );
}

export function AspectRatioTool() {
  const [w, setW] = React.useState(1920);
  const [h, setH] = React.useState(1080);
  const gcd = (x: number, y: number): number => (y === 0 ? x : gcd(y, x % y));
  const g = w > 0 && h > 0 ? gcd(Math.round(w), Math.round(h)) : 1;
  return (
    <div className="space-y-3 text-xs">
      <div className="flex flex-wrap gap-2 items-center">
        <input type="number" value={w} onChange={(e) => setW(Number(e.target.value))} className="input w-24 py-1" />
        <span>×</span>
        <input type="number" value={h} onChange={(e) => setH(Number(e.target.value))} className="input w-24 py-1" />
        {[[1920, 1080], [1080, 1080], [1080, 1920], [1280, 800]].map(([pw, ph]) => (
          <button key={`${pw}x${ph}`} type="button" onClick={() => { setW(pw!); setH(ph!); }} className="btn-secondary">{pw}×{ph}</button>
        ))}
      </div>
      <div className="bg-slate-950 p-3 rounded border border-slate-800 font-mono text-sm">
        Tỉ lệ: <strong className="text-emerald-400">{Math.round(w / g)}:{Math.round(h / g)}</strong> ({h ? (w / h).toFixed(3) : 0})
      </div>
    </div>
  );
}

export function CsvJsonConverterTool() {
  const [input, setInput] = React.useState('name,role\nAn,Dev\nBinh,SecOps');
  const [output, setOutput] = React.useState('');

  const toJson = () => setOutput(JSON.stringify(csvToJson(input), null, 2));
  const toCsv = () => {
    try { setOutput(jsonToDelimited(JSON.parse(input) as Array<Record<string, unknown>>, ',')); }
    catch { setOutput('JSON không hợp lệ.'); }
  };
  const toTsv = () => {
    try { setOutput(jsonToDelimited(JSON.parse(input) as Array<Record<string, unknown>>, '\t')); }
    catch { setOutput('JSON không hợp lệ (cần mảng JSON).'); }
  };

  return (
    <div className="space-y-3 text-xs">
      <textarea value={input} onChange={(e) => setInput(e.target.value)} className="input w-full h-28 font-mono" />
      <div className="flex flex-wrap gap-2">
        <button type="button" onClick={toJson} className="btn-primary">CSV → JSON</button>
        <button type="button" onClick={toCsv} className="btn-secondary">JSON → CSV</button>
        <button type="button" onClick={toTsv} className="btn-secondary">JSON → Excel TSV</button>
        {output && <button type="button" onClick={() => downloadTextFile('converted.txt', output, 'text/plain')} className="btn-secondary">Tải file</button>}
      </div>
      {output && <pre className="bg-slate-950 p-3 rounded border border-slate-800 font-mono max-h-56 overflow-auto">{output}</pre>}
    </div>
  );
}
