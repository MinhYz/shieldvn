import React from 'react';
import { contrastRatio, hexToRgb, rgbToCmyk, rgbToHex, rgbToHsl, rgbToHsv, rgbToHwb } from './logic.js';

export function ScreenshotBeautifierTool() {
  const [imgSrc, setImgSrc] = React.useState('');
  const [pad, setPad] = React.useState(48);
  const [radius, setRadius] = React.useState(14);
  const [bgPreset, setBgPreset] = React.useState('linear-gradient(135deg,#0f766e,#1d4ed8)');
  const [frame, setFrame] = React.useState(true);
  const canvasRef = React.useRef<HTMLCanvasElement>(null);

  const onFile = (file?: File) => {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => setImgSrc(String(reader.result));
    reader.readAsDataURL(file);
  };

  React.useEffect(() => {
    if (!imgSrc || !canvasRef.current) return;
    const img = new Image();
    img.onload = () => {
      const c = canvasRef.current!;
      const barH = frame ? 32 : 0;
      c.width = img.width + pad * 2;
      c.height = img.height + pad * 2 + barH;
      const ctx = c.getContext('2d')!;
      const g = ctx.createLinearGradient(0, 0, c.width, c.height);
      const colors = bgPreset.match(/#[0-9a-f]{6}/gi) ?? ['#0f766e', '#1d4ed8'];
      g.addColorStop(0, colors[0]!);
      g.addColorStop(1, colors[1] ?? colors[0]!);
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, c.width, c.height);
      ctx.save();
      ctx.shadowColor = 'rgba(0,0,0,0.45)';
      ctx.shadowBlur = 28;
      ctx.shadowOffsetY = 12;
      ctx.fillStyle = '#0f172a';
      ctx.beginPath();
      ctx.roundRect(pad, pad, img.width, img.height + barH, radius);
      ctx.fill();
      ctx.restore();
      if (frame) {
        ['#ef4444', '#f59e0b', '#10b981'].forEach((col, i) => {
          ctx.fillStyle = col;
          ctx.beginPath();
          ctx.arc(pad + 18 + i * 18, pad + 16, 5, 0, Math.PI * 2);
          ctx.fill();
        });
      }
      ctx.save();
      ctx.beginPath();
      ctx.roundRect(pad, pad + barH, img.width, img.height, frame ? [0, 0, radius, radius] : radius);
      ctx.clip();
      ctx.drawImage(img, pad, pad + barH);
      ctx.restore();
    };
    img.src = imgSrc;
  }, [imgSrc, pad, radius, bgPreset, frame]);

  const download = () => {
    if (!canvasRef.current) return;
    const a = document.createElement('a');
    a.href = canvasRef.current.toDataURL('image/png');
    a.download = `shieldvn-shot-${Date.now()}.png`;
    a.click();
  };

  return (
    <div
      className="space-y-3 text-xs"
      onPaste={(e) => {
        const f = Array.from(e.clipboardData.files).find((x) => x.type.startsWith('image/'));
        if (f) onFile(f);
      }}
    >
      <div className="flex flex-wrap items-center gap-2">
        <label className="btn-primary cursor-pointer">
          Tải ảnh (hoặc Ctrl+V)
          <input type="file" accept="image/*" onChange={(e) => onFile(e.target.files?.[0])} className="hidden" />
        </label>
        <select value={bgPreset} onChange={(e) => setBgPreset(e.target.value)} className="input py-1">
          <option value="linear-gradient(135deg,#0f766e,#1d4ed8)">Teal → Blue</option>
          <option value="linear-gradient(135deg,#be123c,#9333ea)">Rose → Purple</option>
          <option value="linear-gradient(135deg,#f59e0b,#ef4444)">Amber → Red</option>
          <option value="linear-gradient(135deg,#0f172a,#334155)">Slate Dark</option>
        </select>
        <label className="flex items-center gap-1">Pad <input type="range" min={12} max={96} value={pad} onChange={(e) => setPad(Number(e.target.value))} /></label>
        <label className="flex items-center gap-1">Radius <input type="range" min={0} max={28} value={radius} onChange={(e) => setRadius(Number(e.target.value))} /></label>
        <label className="flex items-center gap-1"><input type="checkbox" checked={frame} onChange={(e) => setFrame(e.target.checked)} /> Frame</label>
        {imgSrc && <button type="button" onClick={download} className="btn-secondary">Tải PNG</button>}
      </div>
      {imgSrc ? <canvas ref={canvasRef} className="max-w-full rounded border border-slate-700" /> : <div className="text-slate-500 py-8 text-center border border-dashed border-slate-700 rounded">Tải hoặc dán ảnh chụp màn hình vào đây</div>}
    </div>
  );
}

export function PhotoBoothTool() {
  const [shots, setShots] = React.useState<string[]>([]);
  const [filter, setFilter] = React.useState('none');
  const [stripColor, setStripColor] = React.useState('#0f172a');
  const videoRef = React.useRef<HTMLVideoElement>(null);
  const streamRef = React.useRef<MediaStream | null>(null);
  const [camOn, setCamOn] = React.useState(false);

  React.useEffect(() => () => streamRef.current?.getTracks().forEach((t) => t.stop()), []);

  const toggleCam = async () => {
    if (camOn) {
      streamRef.current?.getTracks().forEach((t) => t.stop());
      setCamOn(false);
      return;
    }
    const s = await navigator.mediaDevices.getUserMedia({ video: true });
    streamRef.current = s;
    setCamOn(true);
    if (videoRef.current) { videoRef.current.srcObject = s; await videoRef.current.play(); }
  };

  const snap = () => {
    if (!videoRef.current) return;
    const v = videoRef.current;
    const c = document.createElement('canvas');
    c.width = v.videoWidth || 640; c.height = v.videoHeight || 480;
    const ctx = c.getContext('2d')!;
    ctx.filter = filter;
    ctx.drawImage(v, 0, 0, c.width, c.height);
    setShots((prev) => [...prev.slice(-3), c.toDataURL('image/png')]);
  };

  const exportStrip = async () => {
    if (shots.length === 0) return;
    const c = document.createElement('canvas');
    c.width = 440; c.height = shots.length * 300 + (shots.length + 1) * 16 + 40;
    const ctx = c.getContext('2d')!;
    ctx.fillStyle = stripColor;
    ctx.fillRect(0, 0, c.width, c.height);
    for (let i = 0; i < shots.length; i++) {
      const img = new Image();
      await new Promise<void>((res) => { img.onload = () => res(); img.src = shots[i]!; });
      ctx.drawImage(img, 20, 16 + i * 316, 400, 300);
    }
    ctx.fillStyle = '#94a3b8';
    ctx.font = '14px sans-serif';
    ctx.fillText('ShieldVN Photo Booth', 148, c.height - 16);
    const a = document.createElement('a');
    a.href = c.toDataURL('image/png');
    a.download = `photobooth-${Date.now()}.png`;
    a.click();
  };

  const addFile = (file?: File) => {
    if (!file) return;
    const r = new FileReader();
    r.onload = () => setShots((prev) => [...prev.slice(-3), String(r.result)]);
    r.readAsDataURL(file);
  };

  return (
    <div className="space-y-3 text-xs">
      <div className="flex flex-wrap gap-2 items-center">
        <button type="button" onClick={() => void toggleCam()} className="btn-primary">{camOn ? 'Tắt Camera' : 'Bật Camera'}</button>
        {camOn && <button type="button" onClick={snap} className="btn-secondary">Chụp ảnh ({shots.length}/4)</button>}
        <label className="btn-secondary cursor-pointer">Hoặc thêm ảnh<input type="file" accept="image/*" onChange={(e) => addFile(e.target.files?.[0])} className="hidden" /></label>
        <select value={filter} onChange={(e) => setFilter(e.target.value)} className="input py-1">
          <option value="none">Gốc</option>
          <option value="grayscale(100%)">Đen trắng</option>
          <option value="sepia(80%)">Vintage</option>
          <option value="contrast(120%) saturate(130%)">Sống động</option>
        </select>
        <input type="color" value={stripColor} onChange={(e) => setStripColor(e.target.value)} title="Màu khung" />
        {shots.length > 0 && <button type="button" onClick={() => void exportStrip()} className="btn-primary">Tải Strip PNG</button>}
      </div>
      {camOn && <video ref={videoRef} className="max-w-xs rounded border border-slate-700" style={{ filter }} />}
      <div className="flex gap-2 flex-wrap">
        {shots.map((s, i) => <img key={i} src={s} alt={`shot ${i}`} className="w-28 h-20 object-cover rounded border border-slate-700" />)}
      </div>
    </div>
  );
}

export function ColorContrastTool() {
  const [fg, setFg] = React.useState('#f8fafc');
  const [bgCol, setBgCol] = React.useState('#0f172a');
  const ratio = contrastRatio(fg, bgCol) ?? 1;
  return (
    <div className="space-y-3 text-sm">
      <div className="flex flex-wrap gap-4 items-center text-xs">
        <label className="flex items-center gap-2">Chữ <input type="color" value={fg} onChange={(e) => setFg(e.target.value)} /><input value={fg} onChange={(e) => setFg(e.target.value)} className="input w-24 py-1 font-mono" /></label>
        <label className="flex items-center gap-2">Nền <input type="color" value={bgCol} onChange={(e) => setBgCol(e.target.value)} /><input value={bgCol} onChange={(e) => setBgCol(e.target.value)} className="input w-24 py-1 font-mono" /></label>
      </div>
      <div className="rounded-lg p-5 border border-slate-700" style={{ color: fg, backgroundColor: bgCol }}>
        <div className="text-xl font-bold">Mẫu tiêu đề lớn (Large Text)</div>
        <div className="text-sm mt-1">Đây là văn bản thường dùng để kiểm tra độ tương phản WCAG 2.1.</div>
      </div>
      <div className="flex flex-wrap gap-3 text-xs">
        <span className="px-2 py-1 rounded bg-slate-800">Tỉ lệ: <strong>{ratio}:1</strong></span>
        <span className={`px-2 py-1 rounded ${ratio >= 4.5 ? 'bg-emerald-500/20 text-emerald-300' : 'bg-red-500/20 text-red-300'}`}>AA Normal (4.5): {ratio >= 4.5 ? 'PASS' : 'FAIL'}</span>
        <span className={`px-2 py-1 rounded ${ratio >= 3 ? 'bg-emerald-500/20 text-emerald-300' : 'bg-red-500/20 text-red-300'}`}>AA Large (3.0): {ratio >= 3 ? 'PASS' : 'FAIL'}</span>
        <span className={`px-2 py-1 rounded ${ratio >= 7 ? 'bg-emerald-500/20 text-emerald-300' : 'bg-amber-500/20 text-amber-300'}`}>AAA Normal (7.0): {ratio >= 7 ? 'PASS' : 'FAIL'}</span>
      </div>
    </div>
  );
}

export function ColorConverterTool() {
  const [hex, setHex] = React.useState('#10b981');
  const rgb = hexToRgb(hex);
  const pickEye = async () => {
    const Eye = (window as unknown as { EyeDropper?: new () => { open: () => Promise<{ sRGBHex: string }> } }).EyeDropper;
    if (!Eye) return;
    try { const r = await new Eye().open(); setHex(r.sRGBHex); } catch { /* cancelled */ }
  };
  const hsl = rgb ? rgbToHsl(rgb) : null;
  const hsv = rgb ? rgbToHsv(rgb) : null;
  const cmyk = rgb ? rgbToCmyk(rgb) : null;
  const hwb = rgb ? rgbToHwb(rgb) : null;
  return (
    <div className="space-y-3 text-xs">
      <div className="flex items-center gap-3">
        <input type="color" value={rgb ? rgbToHex(rgb) : '#10b981'} onChange={(e) => setHex(e.target.value)} className="h-9 w-12" />
        <input value={hex} onChange={(e) => setHex(e.target.value)} className="input font-mono w-32" />
        {'EyeDropper' in window && <button type="button" onClick={() => void pickEye()} className="btn-secondary">Hút màu (EyeDropper)</button>}
      </div>
      {rgb && hsl && hsv && cmyk && hwb && (
        <div className="grid md:grid-cols-2 gap-2 font-mono">
          {[
            ['HEX', rgbToHex(rgb)],
            ['RGB', `rgb(${rgb.r}, ${rgb.g}, ${rgb.b})`],
            ['HSL', `hsl(${hsl.h}, ${hsl.s}%, ${hsl.l}%)`],
            ['HSV', `hsv(${hsv.h}, ${hsv.s}%, ${hsv.v}%)`],
            ['CMYK', `cmyk(${cmyk.c}%, ${cmyk.m}%, ${cmyk.y}%, ${cmyk.k}%)`],
            ['HWB', `hwb(${hwb.h} ${hwb.w}% ${hwb.b}%)`],
          ].map(([k, v]) => (
            <button key={k} type="button" onClick={() => void navigator.clipboard.writeText(v!)} className="flex justify-between bg-slate-950 border border-slate-800 rounded px-3 py-2 hover:border-emerald-500 cursor-pointer">
              <span className="text-slate-400">{k}</span><span>{v}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

export function PaletteExtractorTool() {
  const [colors, setColors] = React.useState<string[]>([]);
  const onFile = async (file?: File) => {
    if (!file) return;
    const bmp = await createImageBitmap(file);
    const c = document.createElement('canvas');
    c.width = 64; c.height = 64;
    const ctx = c.getContext('2d')!;
    ctx.drawImage(bmp, 0, 0, 64, 64);
    const d = ctx.getImageData(0, 0, 64, 64).data;
    const buckets = new Map<string, number>();
    for (let i = 0; i < d.length; i += 4) {
      if ((d[i + 3] ?? 0) < 128) continue;
      const q = (v: number) => Math.min(255, Math.round(v / 24) * 24);
      const h = rgbToHex({ r: q(d[i]!), g: q(d[i + 1]!), b: q(d[i + 2]!) });
      buckets.set(h, (buckets.get(h) ?? 0) + 1);
    }
    setColors(Array.from(buckets.entries()).sort((a, b) => b[1] - a[1]).slice(0, 8).map((x) => x[0]));
  };
  return (
    <div className="space-y-3 text-xs">
      <label className="btn-primary cursor-pointer inline-block">
        Tải ảnh trích xuất bảng màu
        <input type="file" accept="image/*" onChange={(e) => void onFile(e.target.files?.[0])} className="hidden" />
      </label>
      <div className="grid grid-cols-4 gap-2">
        {colors.map((hex) => (
          <button key={hex} type="button" onClick={() => void navigator.clipboard.writeText(hex)} className="rounded overflow-hidden border border-slate-700 cursor-pointer">
            <div className="h-12" style={{ backgroundColor: hex }} />
            <div className="bg-slate-950 py-1 font-mono">{hex}</div>
          </button>
        ))}
      </div>
    </div>
  );
}

export function ScrollbarCustomizerTool() {
  const [width, setWidth] = React.useState(10);
  const [thumb, setThumb] = React.useState('#10b981');
  const [track, setTrack] = React.useState('#0f172a');
  const [radius, setRadius] = React.useState(8);
  const css = `::-webkit-scrollbar { width: ${width}px; height: ${width}px; }\n::-webkit-scrollbar-track { background: ${track}; }\n::-webkit-scrollbar-thumb { background: ${thumb}; border-radius: ${radius}px; }`;
  return (
    <div className="space-y-3 text-xs">
      <div className="flex flex-wrap gap-3 items-center">
        <label>Width: {width}px <input type="range" min={4} max={20} value={width} onChange={(e) => setWidth(Number(e.target.value))} /></label>
        <label>Radius: {radius}px <input type="range" min={0} max={12} value={radius} onChange={(e) => setRadius(Number(e.target.value))} /></label>
        <label>Thumb <input type="color" value={thumb} onChange={(e) => setThumb(e.target.value)} /></label>
        <label>Track <input type="color" value={track} onChange={(e) => setTrack(e.target.value)} /></label>
        <button type="button" onClick={() => void navigator.clipboard.writeText(css)} className="btn-secondary">Copy CSS</button>
      </div>
      <pre className="bg-slate-950 p-3 rounded border border-slate-800 font-mono">{css}</pre>
    </div>
  );
}
