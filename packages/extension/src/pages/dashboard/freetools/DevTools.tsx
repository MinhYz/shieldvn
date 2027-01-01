import React from 'react';
import { sha1HexUpper, sha256Hex } from '@shieldvn/shared';
import { beautifyCode, curlToCode, diffLines, explainCron, generateUuidV7, obfuscateJs } from './logic.js';

export function JsonEditorTool() {
  const [text, setText] = React.useState('{"name":"ShieldVN","ok":true}');
  const [msg, setMsg] = React.useState('');
  const run = (mode: 'pretty' | 'minify' | 'sort') => {
    try {
      const obj = JSON.parse(text) as unknown;
      if (mode === 'pretty') setText(JSON.stringify(obj, null, 2));
      else if (mode === 'minify') setText(JSON.stringify(obj));
      else if (obj && typeof obj === 'object' && !Array.isArray(obj)) {
        setText(JSON.stringify(Object.fromEntries(Object.entries(obj).sort(([a], [b]) => a.localeCompare(b))), null, 2));
      }
      setMsg('JSON hợp lệ');
    } catch (e) { setMsg(e instanceof Error ? e.message : 'Invalid JSON'); }
  };
  return (
    <div className="space-y-2 text-xs">
      <div className="flex gap-2">
        <button type="button" onClick={() => run('pretty')} className="btn-primary">Format</button>
        <button type="button" onClick={() => run('minify')} className="btn-secondary">Minify</button>
        <button type="button" onClick={() => run('sort')} className="btn-secondary">Sort Keys</button>
        <span className="self-center text-emerald-400">{msg}</span>
      </div>
      <textarea value={text} onChange={(e) => setText(e.target.value)} className="input w-full h-44 font-mono" />
    </div>
  );
}

export function Base64Tool() {
  const [inp, setInp] = React.useState('');
  const [out, setOut] = React.useState('');
  return (
    <div className="space-y-2 text-xs">
      <textarea value={inp} onChange={(e) => setInp(e.target.value)} className="input w-full h-24 font-mono" placeholder="Văn bản hoặc chuỗi Base64..." />
      <div className="flex flex-wrap gap-2">
        <button type="button" onClick={() => setOut(btoa(unescape(encodeURIComponent(inp))))} className="btn-primary">Encode</button>
        <button type="button" onClick={() => { try { setOut(decodeURIComponent(escape(atob(inp.trim())))); } catch { setOut('Base64 không hợp lệ'); } }} className="btn-secondary">Decode</button>
        <label className="btn-secondary cursor-pointer">File → Base64<input type="file" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (!f) return; const r = new FileReader(); r.onload = () => setOut(String(r.result)); r.readAsDataURL(f); }} /></label>
      </div>
      {out && <pre className="bg-slate-950 p-3 rounded border border-slate-800 font-mono max-h-40 overflow-auto break-all">{out}</pre>}
    </div>
  );
}

export function UrlEncodeTool() {
  const [inp, setInp] = React.useState('https://example.com/?q=bảo+mật&a=1');
  const [out, setOut] = React.useState('');
  let params: Array<[string, string]> = [];
  try { params = Array.from(new URL(inp).searchParams.entries()); } catch { /* ignore */ }
  return (
    <div className="space-y-2 text-xs">
      <textarea value={inp} onChange={(e) => setInp(e.target.value)} className="input w-full h-20 font-mono" />
      <div className="flex gap-2">
        <button type="button" onClick={() => setOut(encodeURIComponent(inp))} className="btn-primary">Encode</button>
        <button type="button" onClick={() => { try { setOut(decodeURIComponent(inp)); } catch { setOut('URL encoding lỗi'); } }} className="btn-secondary">Decode</button>
      </div>
      {out && <pre className="bg-slate-950 p-3 rounded border border-slate-800 font-mono break-all">{out}</pre>}
      {params.length > 0 && <div className="text-slate-400">Query params: {params.map(([k, v]) => `${k}=${v}`).join(' • ')}</div>}
    </div>
  );
}

export function CurlToCodeTool() {
  const [cmd, setCmd] = React.useState(`curl -X POST https://api.example.com/v1 -H 'Content-Type: application/json' -d '{"hello":"world"}'`);
  const [lang, setLang] = React.useState<'fetch' | 'python' | 'go' | 'php'>('fetch');
  return (
    <div className="space-y-2 text-xs">
      <textarea value={cmd} onChange={(e) => setCmd(e.target.value)} className="input w-full h-20 font-mono" />
      <div className="flex gap-2">
        {(['fetch', 'python', 'go', 'php'] as const).map((l) => (
          <button key={l} type="button" onClick={() => setLang(l)} className={lang === l ? 'btn-primary uppercase' : 'btn-secondary uppercase'}>{l}</button>
        ))}
      </div>
      <pre className="bg-slate-950 p-3 rounded border border-slate-800 font-mono overflow-auto">{curlToCode(cmd, lang)}</pre>
    </div>
  );
}

export function HashCryptoTool() {
  const [inp, setInp] = React.useState('');
  const [secret, setSecret] = React.useState('');
  const [out, setOut] = React.useState('');
  const run = async (algo: 'SHA-1' | 'SHA-256' | 'SHA-384' | 'SHA-512' | 'HMAC') => {
    if (algo === 'SHA-1') setOut(await sha1HexUpper(inp));
    else if (algo === 'SHA-256') setOut(await sha256Hex(inp));
    else if (algo === 'HMAC') {
      const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
      const sig = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(inp));
      setOut(Array.from(new Uint8Array(sig), (b) => b.toString(16).padStart(2, '0')).join(''));
    } else {
      const d = await crypto.subtle.digest(algo, new TextEncoder().encode(inp));
      setOut(Array.from(new Uint8Array(d), (b) => b.toString(16).padStart(2, '0')).join(''));
    }
  };
  return (
    <div className="space-y-2 text-xs">
      <textarea value={inp} onChange={(e) => setInp(e.target.value)} placeholder="Nội dung cần hash..." className="input w-full h-20 font-mono" />
      <input value={secret} onChange={(e) => setSecret(e.target.value)} placeholder="HMAC secret (nếu dùng HMAC-SHA256)" className="input w-full font-mono" />
      <div className="flex flex-wrap gap-2">
        {(['SHA-1', 'SHA-256', 'SHA-384', 'SHA-512', 'HMAC'] as const).map((a) => (
          <button key={a} type="button" onClick={() => void run(a)} className="btn-secondary">{a}</button>
        ))}
      </div>
      {out && <pre className="bg-slate-950 p-3 rounded border border-slate-800 font-mono break-all">{out}</pre>}
    </div>
  );
}

export function UuidGeneratorTool() {
  const [ver, setVer] = React.useState<'v4' | 'v7'>('v7');
  const [count, setCount] = React.useState(5);
  const [list, setList] = React.useState<string[]>([]);
  const gen = () => setList(Array.from({ length: Math.min(50, Math.max(1, count)) }, () => (ver === 'v4' ? crypto.randomUUID() : generateUuidV7())));
  return (
    <div className="space-y-2 text-xs">
      <div className="flex gap-2 items-center">
        <button type="button" onClick={() => setVer('v4')} className={ver === 'v4' ? 'btn-primary' : 'btn-secondary'}>UUID v4</button>
        <button type="button" onClick={() => setVer('v7')} className={ver === 'v7' ? 'btn-primary' : 'btn-secondary'}>UUID v7</button>
        <input type="number" min={1} max={50} value={count} onChange={(e) => setCount(Number(e.target.value))} className="input w-16 py-1" />
        <button type="button" onClick={gen} className="btn-primary">Tạo</button>
      </div>
      {list.length > 0 && <pre className="bg-slate-950 p-3 rounded border border-slate-800 font-mono">{list.join('\n')}</pre>}
    </div>
  );
}

export function UnixTimeTool() {
  const [nowSec, setNowSec] = React.useState(Math.floor(Date.now() / 1000));
  const [ts, setTs] = React.useState(String(Math.floor(Date.now() / 1000)));
  React.useEffect(() => { const id = setInterval(() => setNowSec(Math.floor(Date.now() / 1000)), 1000); return () => clearInterval(id); }, []);
  const n = Number(ts);
  const date = Number.isFinite(n) ? new Date(n > 1e12 ? n : n * 1000) : null;
  return (
    <div className="space-y-2 text-xs">
      <div className="font-mono text-emerald-400">Hiện tại: {nowSec}</div>
      <input value={ts} onChange={(e) => setTs(e.target.value)} className="input w-full font-mono" />
      {date && !Number.isNaN(date.getTime()) && (
        <div className="bg-slate-950 p-3 rounded border border-slate-800 font-mono space-y-1">
          <div>VN: {date.toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' })}</div>
          <div>UTC: {date.toUTCString()}</div>
          <div>ISO: {date.toISOString()}</div>
        </div>
      )}
    </div>
  );
}

export function JwtDebuggerTool() {
  const [tok, setTok] = React.useState('');
  const [secret, setSecret] = React.useState('');
  const [out, setOut] = React.useState('');
  const decode = async (verify: boolean) => {
    try {
      const parts = tok.trim().split('.');
      if (parts.length < 2) throw new Error('JWT cần ít nhất 2 phần');
      const dec = (s: string) => JSON.parse(atob(s.replace(/-/g, '+').replace(/_/g, '/')));
      let validStr = '';
      if (verify && parts[2] && secret) {
        const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
        const sig = new Uint8Array(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(`${parts[0]}.${parts[1]}`)));
        const b64u = btoa(String.fromCharCode(...sig)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
        validStr = b64u === parts[2] ? 'HS256 Signature: VALID ✅' : 'HS256 Signature: INVALID ❌';
      }
      setOut(`${validStr ? `${validStr}\n\n` : ''}${JSON.stringify({ header: dec(parts[0]!), payload: dec(parts[1]!) }, null, 2)}`);
    } catch (e) { setOut(e instanceof Error ? e.message : 'Invalid JWT'); }
  };
  return (
    <div className="space-y-2 text-xs">
      <textarea value={tok} onChange={(e) => setTok(e.target.value)} placeholder="eyJhbGciOiJIUzI1NiIs..." className="input w-full h-20 font-mono" />
      <div className="flex gap-2">
        <input value={secret} onChange={(e) => setSecret(e.target.value)} placeholder="HS256 secret (tùy chọn)" className="input flex-1 font-mono" />
        <button type="button" onClick={() => void decode(false)} className="btn-primary">Decode</button>
        <button type="button" onClick={() => void decode(true)} className="btn-secondary">Verify HS256</button>
      </div>
      {out && <pre className="bg-slate-950 p-3 rounded border border-slate-800 font-mono overflow-auto">{out}</pre>}
    </div>
  );
}

export function CodeBeautifyTool() {
  const [lang, setLang] = React.useState<'js' | 'css' | 'html'>('js');
  const [code, setCode] = React.useState('function hi(){const x=1;return x+2;}');
  return (
    <div className="space-y-2 text-xs">
      <div className="flex gap-2">
        {(['js', 'css', 'html'] as const).map((l) => <button key={l} type="button" onClick={() => setLang(l)} className={lang === l ? 'btn-primary uppercase' : 'btn-secondary uppercase'}>{l}</button>)}
        <button type="button" onClick={() => setCode(beautifyCode(code, lang))} className="btn-primary">Beautify</button>
      </div>
      <textarea value={code} onChange={(e) => setCode(e.target.value)} className="input w-full h-44 font-mono" />
    </div>
  );
}

export function MarkdownEditorTool() {
  const [md, setMd] = React.useState('# ShieldVN\n\n- Bảo vệ **Facebook**, **Zalo**, **Instagram**\n- Quét *QR an toàn*');
  // Pure React JSX renderer (no dangerouslySetInnerHTML).
  const lines = md.split(/\r?\n/);
  return (
    <div className="grid md:grid-cols-2 gap-3 text-xs">
      <textarea value={md} onChange={(e) => setMd(e.target.value)} className="input w-full h-48 font-mono" />
      <div className="bg-slate-950 p-3 rounded border border-slate-800 space-y-1.5 overflow-auto max-h-48">
        {lines.map((line, i) => {
          if (line.startsWith('### ')) return <h3 key={i} className="font-bold text-sm">{line.slice(4)}</h3>;
          if (line.startsWith('## ')) return <h2 key={i} className="font-bold text-base">{line.slice(3)}</h2>;
          if (line.startsWith('# ')) return <h1 key={i} className="font-bold text-lg text-emerald-400">{line.slice(2)}</h1>;
          if (line.startsWith('- ') || line.startsWith('* ')) return <li key={i} className="ml-4 list-disc">{line.slice(2)}</li>;
          return <p key={i}>{line || '\u00A0'}</p>;
        })}
      </div>
    </div>
  );
}

export function MetaTagGeneratorTool() {
  const [title, setTitle] = React.useState('ShieldVN');
  const [desc, setDesc] = React.useState('Bảo vệ Facebook, Zalo Web và Instagram.');
  const [url, setUrl] = React.useState('https://example.com');
  const [image, setImage] = React.useState('https://example.com/og.png');
  const out = `<title>${title}</title>\n<meta name="description" content="${desc}" />\n<meta property="og:title" content="${title}" />\n<meta property="og:description" content="${desc}" />\n<meta property="og:url" content="${url}" />\n<meta property="og:image" content="${image}" />\n<meta name="twitter:card" content="summary_large_image" />`;
  return (
    <div className="space-y-2 text-xs">
      <div className="grid md:grid-cols-2 gap-2">
        <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Title" className="input" />
        <input value={url} onChange={(e) => setUrl(e.target.value)} placeholder="URL" className="input" />
        <input value={desc} onChange={(e) => setDesc(e.target.value)} placeholder="Description" className="input md:col-span-2" />
        <input value={image} onChange={(e) => setImage(e.target.value)} placeholder="OG Image URL" className="input md:col-span-2" />
      </div>
      <pre className="bg-slate-950 p-3 rounded border border-slate-800 font-mono overflow-auto">{out}</pre>
    </div>
  );
}

export function JsObfuscatorTool() {
  const [code, setCode] = React.useState(`function greet(name) { console.log("Xin chào " + name); }`);
  const [out, setOut] = React.useState('');
  return (
    <div className="space-y-2 text-xs">
      <textarea value={code} onChange={(e) => setCode(e.target.value)} className="input w-full h-24 font-mono" />
      <button type="button" onClick={() => setOut(obfuscateJs(code))} className="btn-primary">Obfuscate</button>
      {out && <pre className="bg-slate-950 p-3 rounded border border-slate-800 font-mono break-all overflow-auto">{out}</pre>}
    </div>
  );
}

export function CrontabExplainerTool() {
  const [expr, setExpr] = React.useState('0 9 * * 1-5');
  const res = explainCron(expr);
  return (
    <div className="space-y-2 text-xs">
      <input value={expr} onChange={(e) => setExpr(e.target.value)} className="input w-full font-mono" />
      <div className={`p-3 rounded border ${res.valid ? 'border-emerald-500/40 bg-emerald-950/20' : 'border-red-500/40 bg-red-950/20'}`}>
        <div className="font-semibold">{res.description}</div>
        {res.nextRuns.length > 0 && <ul className="list-disc pl-4 mt-2 font-mono">{res.nextRuns.map((r) => <li key={r}>{r}</li>)}</ul>}
      </div>
    </div>
  );
}

export function TextDiffTool() {
  const [a, setA] = React.useState('line 1\nline 2\nline 3');
  const [b, setB] = React.useState('line 1\nline two\nline 3\nline 4');
  const rows = diffLines(a, b);
  return (
    <div className="space-y-2 text-xs">
      <div className="grid md:grid-cols-2 gap-2">
        <textarea value={a} onChange={(e) => setA(e.target.value)} className="input h-28 font-mono" />
        <textarea value={b} onChange={(e) => setB(e.target.value)} className="input h-28 font-mono" />
      </div>
      <div className="bg-slate-950 rounded border border-slate-800 font-mono p-2 max-h-48 overflow-auto">
        {rows.map((r, i) => (
          <div key={i} className={r.type === 'add' ? 'bg-emerald-950/50 text-emerald-300' : r.type === 'del' ? 'bg-red-950/50 text-red-300' : 'text-slate-300'}>
            {r.type === 'add' ? '+ ' : r.type === 'del' ? '- ' : '  '}{r.text}
          </div>
        ))}
      </div>
    </div>
  );
}
