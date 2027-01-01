import React from 'react';
import QRCode from 'qrcode';
import jsQR from 'jsqr';
import type { ThreatVerdict } from '@shieldvn/shared';
import { bg, downloadTextFile } from '../../../ui/shared.js';
import { gmailDotTrick } from './logic.js';

export function PasswordGeneratorTool() {
  const [len, setLen] = React.useState(20);
  const [upper, setUpper] = React.useState(true);
  const [nums, setNums] = React.useState(true);
  const [syms, setSyms] = React.useState(true);
  const [count, setCount] = React.useState(3);
  const [list, setList] = React.useState<string[]>([]);

  const gen = () => {
    const pool = `abcdefghijkmnpqrstuvwxyz${upper ? 'ABCDEFGHJKLMNPQRSTUVWXYZ' : ''}${nums ? '23456789' : ''}${syms ? '!@#$%^&*_-+=' : ''}`;
    const out: string[] = [];
    for (let k = 0; k < Math.min(20, Math.max(1, count)); k++) {
      const arr = new Uint32Array(len);
      crypto.getRandomValues(arr);
      out.push(Array.from(arr, (n) => pool[n % pool.length]).join(''));
    }
    setList(out);
  };

  return (
    <div className="space-y-3 text-sm">
      <div className="flex flex-wrap items-center gap-4">
        <label className="flex items-center gap-2">Độ dài: <input type="number" min={6} max={64} value={len} onChange={(e) => setLen(Number(e.target.value) || 16)} className="input w-20 py-1" /></label>
        <label className="flex items-center gap-2">Số lượng: <input type="number" min={1} max={20} value={count} onChange={(e) => setCount(Number(e.target.value) || 1)} className="input w-16 py-1" /></label>
        <label className="flex items-center gap-1"><input type="checkbox" checked={upper} onChange={(e) => setUpper(e.target.checked)} /> A-Z</label>
        <label className="flex items-center gap-1"><input type="checkbox" checked={nums} onChange={(e) => setNums(e.target.checked)} /> 0-9</label>
        <label className="flex items-center gap-1"><input type="checkbox" checked={syms} onChange={(e) => setSyms(e.target.checked)} /> !@#</label>
        <button type="button" onClick={gen} className="btn-primary text-xs">Tạo mật khẩu</button>
      </div>
      {list.map((pw, i) => (
        <div key={`${pw}-${i}`} className="flex justify-between items-center bg-slate-950 border border-slate-800 rounded px-3 py-2 font-mono text-xs">
          <span className="break-all">{pw}</span>
          <button type="button" onClick={() => void navigator.clipboard.writeText(pw)} className="text-emerald-400 cursor-pointer shrink-0 ml-2">Copy</button>
        </div>
      ))}
    </div>
  );
}

export function QrGeneratorTool() {
  const [text, setText] = React.useState('https://shieldvn.local');
  const [size, setSize] = React.useState(240);
  const [dark, setDark] = React.useState('#0f172a');
  const [light, setLight] = React.useState('#ffffff');
  const [dataUrl, setDataUrl] = React.useState('');

  React.useEffect(() => {
    if (!text.trim()) return;
    void QRCode.toDataURL(text, { width: size, margin: 2, color: { dark, light } }).then(setDataUrl).catch(() => setDataUrl(''));
  }, [text, size, dark, light]);

  const dlSvg = async () => {
    const svg = await QRCode.toString(text, { type: 'svg', width: size, color: { dark, light } });
    downloadTextFile('shieldvn-qr.svg', svg, 'image/svg+xml');
  };

  return (
    <div className="space-y-3 text-sm">
      <div className="flex flex-wrap gap-2">
        <button type="button" onClick={() => setText('WIFI:T:WPA;S:TenWiFi;P:MatKhau;;')} className="btn-secondary text-xs">Mẫu WiFi</button>
        <button type="button" onClick={() => setText('BEGIN:VCARD\nVERSION:3.0\nFN:Nguyen Van A\nTEL:0901234567\nEND:VCARD')} className="btn-secondary text-xs">Mẫu vCard</button>
      </div>
      <textarea value={text} onChange={(e) => setText(e.target.value)} className="input w-full h-20 text-xs font-mono" />
      <div className="flex flex-wrap items-center gap-3 text-xs">
        <label className="flex items-center gap-1">Màu mã <input type="color" value={dark} onChange={(e) => setDark(e.target.value)} /></label>
        <label className="flex items-center gap-1">Màu nền <input type="color" value={light} onChange={(e) => setLight(e.target.value)} /></label>
        <label className="flex items-center gap-1">Size <input type="number" min={120} max={600} value={size} onChange={(e) => setSize(Number(e.target.value) || 240)} className="input w-20 py-1" /></label>
        {dataUrl && <a href={dataUrl} download="shieldvn-qr.png" className="btn-primary text-xs">Tải PNG</a>}
        <button type="button" onClick={() => void dlSvg()} className="btn-secondary text-xs">Tải SVG</button>
      </div>
      {dataUrl && <img src={dataUrl} alt="QR preview" className="rounded-lg border border-slate-700 bg-white" />}
    </div>
  );
}

export function QrReaderTool() {
  const [result, setResult] = React.useState('');
  const [verdict, setVerdict] = React.useState<ThreatVerdict | null>(null);
  const [camOn, setCamOn] = React.useState(false);
  const videoRef = React.useRef<HTMLVideoElement>(null);
  const streamRef = React.useRef<MediaStream | null>(null);

  const checkContent = React.useCallback(async (val: string) => {
    setResult(val);
    if (/^https?:\/\//i.test(val)) {
      setVerdict(await bg<ThreatVerdict>({ type: 'CHECK_URL', url: val, deep: true }));
    } else setVerdict(null);
  }, []);

  const stopCam = () => {
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    setCamOn(false);
  };

  React.useEffect(() => () => stopCam(), []);

  const startCam = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } });
      streamRef.current = stream;
      setCamOn(true);
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
      }
      const tick = () => {
        if (!streamRef.current || !videoRef.current) return;
        const v = videoRef.current;
        if (v.readyState === v.HAVE_ENOUGH_DATA) {
          const c = document.createElement('canvas');
          c.width = v.videoWidth; c.height = v.videoHeight;
          const ctx = c.getContext('2d');
          if (ctx) {
            ctx.drawImage(v, 0, 0);
            const code = jsQR(ctx.getImageData(0, 0, c.width, c.height).data, c.width, c.height);
            if (code?.data) { void checkContent(code.data); stopCam(); return; }
          }
        }
        requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    } catch {
      setResult('Không mở được camera (cần quyền camera).');
    }
  };

  const onFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const bmp = await createImageBitmap(file);
    const c = document.createElement('canvas');
    c.width = bmp.width; c.height = bmp.height;
    const ctx = c.getContext('2d')!;
    ctx.drawImage(bmp, 0, 0);
    const code = jsQR(ctx.getImageData(0, 0, c.width, c.height).data, c.width, c.height);
    if (code?.data) await checkContent(code.data);
    else { setResult('Không tìm thấy mã QR trong ảnh.'); setVerdict(null); }
  };

  return (
    <div className="space-y-3 text-sm">
      <div className="flex flex-wrap gap-2">
        <label className="btn-primary text-xs cursor-pointer">
          Chọn ảnh QR
          <input type="file" accept="image/*" onChange={(e) => void onFile(e)} className="hidden" />
        </label>
        <button type="button" onClick={() => (camOn ? stopCam() : void startCam())} className="btn-secondary text-xs">
          {camOn ? 'Tắt Camera' : 'Quét bằng Camera'}
        </button>
      </div>
      {camOn && <video ref={videoRef} className="w-full max-w-sm rounded-lg border border-slate-700" />}
      {result && <div className="bg-slate-950 p-3 rounded border border-slate-800 font-mono text-xs break-all">{result}</div>}
      {verdict && (
        <div className={`p-3 rounded border text-xs ${verdict.level === 'malicious' ? 'border-red-500 text-red-300' : verdict.level === 'suspicious' ? 'border-amber-500 text-amber-300' : 'border-emerald-500 text-emerald-300'}`}>
          ShieldVN: <strong>{verdict.level.toUpperCase()} ({verdict.score}/100)</strong> {verdict.reasons.join(' • ')}
        </div>
      )}
    </div>
  );
}

export function WhatIsMyIpTool() {
  const [info, setInfo] = React.useState<string>('');
  const [loading, setLoading] = React.useState(false);

  const check = async () => {
    setLoading(true);
    try {
      const res = await fetch('https://ipwho.is/', { signal: AbortSignal.timeout(6000) });
      const j = (await res.json()) as { ip?: string; city?: string; country?: string; connection?: { isp?: string; org?: string } };
      setInfo(JSON.stringify({ ip: j.ip, city: j.city, country: j.country, isp: j.connection?.isp, org: j.connection?.org }, null, 2));
    } catch {
      try {
        const res = await fetch('https://api.ipify.org?format=json', { signal: AbortSignal.timeout(6000) });
        setInfo(JSON.stringify(await res.json(), null, 2));
      } catch {
        setInfo('Không thể truy vấn IP (kiểm tra kết nối mạng).');
      }
    }
    setLoading(false);
  };

  return (
    <div className="space-y-3 text-sm">
      <button type="button" onClick={() => void check()} disabled={loading} className="btn-primary text-xs">
        {loading ? 'Đang kiểm tra...' : 'Kiểm tra địa chỉ IP công cộng'}
      </button>
      {info && <pre className="bg-slate-950 p-3 rounded border border-slate-800 text-xs font-mono">{info}</pre>}
    </div>
  );
}

export function GmailDotTrickTool() {
  const [email, setEmail] = React.useState('example@gmail.com');
  const [limit, setLimit] = React.useState(64);
  const out = gmailDotTrick(email, limit);

  return (
    <div className="space-y-3 text-sm">
      <div className="flex flex-wrap gap-2">
        <input value={email} onChange={(e) => setEmail(e.target.value)} className="input flex-1 text-xs" placeholder="yourname@gmail.com" />
        <input type="number" min={1} max={512} value={limit} onChange={(e) => setLimit(Number(e.target.value) || 64)} className="input w-20 text-xs" />
        <button type="button" onClick={() => void navigator.clipboard.writeText(out.join('\n'))} className="btn-secondary text-xs">Copy tất cả</button>
      </div>
      <div className="text-xs text-slate-400">Sinh {out.length} biến thể (tất cả đều về cùng hộp thư Gmail gốc):</div>
      <pre className="bg-slate-950 p-3 rounded border border-slate-800 text-xs font-mono max-h-56 overflow-auto">{out.join('\n')}</pre>
    </div>
  );
}
