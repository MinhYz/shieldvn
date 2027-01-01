// Pure utility functions for ShieldVN Free Tools Suite (j2team.org/free parity)

export function gmailDotTrick(email: string, limit = 128): string[] {
  const [rawUser, rawDomain] = email.trim().toLowerCase().split('@');
  if (!rawUser || !rawDomain) return [];
  const base = rawUser.replace(/\./g, '');
  if (base.length <= 1) return [`${base}@${rawDomain}`];
  const slots = base.length - 1;
  const maxMask = Math.min(2 ** Math.min(slots, 16), limit);
  const out: string[] = [];
  for (let mask = 0; mask < maxMask; mask++) {
    let s = '';
    for (let i = 0; i < base.length; i++) {
      s += base[i];
      if (i < slots && (mask & (1 << i))) s += '.';
    }
    out.push(`${s}@${rawDomain}`);
  }
  return out;
}

export interface Rgb { r: number; g: number; b: number }

export function hexToRgb(hex: string): Rgb | null {
  const clean = hex.trim().replace(/^#/, '');
  const full = clean.length === 3 ? clean.split('').map((c) => c + c).join('') : clean;
  if (!/^[0-9a-f]{6}$/i.test(full)) return null;
  return {
    r: parseInt(full.slice(0, 2), 16),
    g: parseInt(full.slice(2, 4), 16),
    b: parseInt(full.slice(4, 6), 16),
  };
}

export function rgbToHex({ r, g, b }: Rgb): string {
  const c = (n: number) => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, '0');
  return `#${c(r)}${c(g)}${c(b)}`;
}

export function rgbToHsl({ r, g, b }: Rgb): { h: number; s: number; l: number } {
  const rn = r / 255, gn = g / 255, bn = b / 255;
  const max = Math.max(rn, gn, bn), min = Math.min(rn, gn, bn);
  const l = (max + min) / 2;
  let h = 0, s = 0;
  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    if (max === rn) h = (gn - bn) / d + (gn < bn ? 6 : 0);
    else if (max === gn) h = (bn - rn) / d + 2;
    else h = (rn - gn) / d + 4;
    h /= 6;
  }
  return { h: Math.round(h * 360), s: Math.round(s * 100), l: Math.round(l * 100) };
}

export function rgbToHsv({ r, g, b }: Rgb): { h: number; s: number; v: number } {
  const rn = r / 255, gn = g / 255, bn = b / 255;
  const max = Math.max(rn, gn, bn), min = Math.min(rn, gn, bn);
  const d = max - min;
  let h = 0;
  if (d !== 0) {
    if (max === rn) h = ((gn - bn) / d) % 6;
    else if (max === gn) h = (bn - rn) / d + 2;
    else h = (rn - gn) / d + 4;
    h = Math.round(h * 60);
    if (h < 0) h += 360;
  }
  return { h, s: max === 0 ? 0 : Math.round((d / max) * 100), v: Math.round(max * 100) };
}

export function rgbToCmyk({ r, g, b }: Rgb): { c: number; m: number; y: number; k: number } {
  const rn = r / 255, gn = g / 255, bn = b / 255;
  const k = 1 - Math.max(rn, gn, bn);
  if (k >= 1) return { c: 0, m: 0, y: 0, k: 100 };
  return {
    c: Math.round(((1 - rn - k) / (1 - k)) * 100),
    m: Math.round(((1 - gn - k) / (1 - k)) * 100),
    y: Math.round(((1 - bn - k) / (1 - k)) * 100),
    k: Math.round(k * 100),
  };
}

export function rgbToHwb(rgb: Rgb): { h: number; w: number; b: number } {
  const { h } = rgbToHsl(rgb);
  const w = Math.round((Math.min(rgb.r, rgb.g, rgb.b) / 255) * 100);
  const b = Math.round((1 - Math.max(rgb.r, rgb.g, rgb.b) / 255) * 100);
  return { h, w, b };
}

function relativeLuminance({ r, g, b }: Rgb): number {
  const f = (v: number) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
}

export function contrastRatio(hex1: string, hex2: string): number | null {
  const c1 = hexToRgb(hex1), c2 = hexToRgb(hex2);
  if (!c1 || !c2) return null;
  const l1 = relativeLuminance(c1), l2 = relativeLuminance(c2);
  const hi = Math.max(l1, l2), lo = Math.min(l1, l2);
  return Math.round(((hi + 0.05) / (lo + 0.05)) * 100) / 100;
}

export function csvToJson(csv: string): Array<Record<string, string>> {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let inQuotes = false;
  for (let i = 0; i < csv.length; i++) {
    const ch = csv[i]!;
    const next = csv[i + 1];
    if (inQuotes) {
      if (ch === '"' && next === '"') { cell += '"'; i++; }
      else if (ch === '"') inQuotes = false;
      else cell += ch;
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(cell); cell = '';
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && next === '\n') i++;
      row.push(cell); cell = '';
      if (row.some((v) => v !== '')) rows.push(row);
      row = [];
    } else {
      cell += ch;
    }
  }
  if (cell !== '' || row.length > 0) {
    row.push(cell);
    if (row.some((v) => v !== '')) rows.push(row);
  }
  if (rows.length < 2) return [];
  const headers = rows[0]!.map((h) => h.trim());
  return rows.slice(1).map((r) => {
    const obj: Record<string, string> = {};
    headers.forEach((h, idx) => { obj[h || `col_${idx}`] = r[idx] ?? ''; });
    return obj;
  });
}

export function jsonToDelimited(rows: Array<Record<string, unknown>>, sep: ',' | '\t' = ','): string {
  if (rows.length === 0) return '';
  const keys = Array.from(new Set(rows.flatMap((r) => Object.keys(r))));
  const esc = (v: unknown) => {
    const s = String(v ?? '');
    return sep === ',' && (s.includes(',') || s.includes('"') || s.includes('\n'))
      ? `"${s.replace(/"/g, '""')}"`
      : s.replace(/\t|\r|\n/g, ' ');
  };
  return [keys.join(sep), ...rows.map((r) => keys.map((k) => esc(r[k])).join(sep))].join('\n');
}

function matchCronField(field: string, value: number, min: number, max: number): boolean {
  if (field === '*') return true;
  for (const part of field.split(',')) {
    const [rangePart, stepPart] = part.split('/');
    const step = stepPart ? Number(stepPart) : 1;
    if (!Number.isInteger(step) || step <= 0) return false;
    if (rangePart === '*') {
      if ((value - min) % step === 0) return true;
    } else if (rangePart?.includes('-')) {
      const [a, b] = rangePart.split('-').map(Number);
      if (a === undefined || b === undefined || Number.isNaN(a) || Number.isNaN(b) || a < min || b > max) return false;
      if (value >= a && value <= b && (value - a) % step === 0) return true;
    } else {
      const n = Number(rangePart);
      if (Number.isNaN(n) || n < min || n > max) return false;
      if (value === n) return true;
    }
  }
  return false;
}

export function explainCron(expr: string, from = new Date()): { valid: boolean; description: string; nextRuns: string[] } {
  const parts = expr.trim().split(/\s+/);
  if (parts.length !== 5) return { valid: false, description: 'Cần đúng 5 trường: phút giờ ngày tháng thứ.', nextRuns: [] };
  const [minF, hourF, domF, monF, dowF] = parts as [string, string, string, string, string];
  const validSyntax = /^[\d*,/\-]+$/;
  if (!parts.every((p) => validSyntax.test(p))) {
    return { valid: false, description: 'Biểu thức cron chứa ký tự không hợp lệ.', nextRuns: [] };
  }
  const desc = `Chạy lúc phút [${minF}], giờ [${hourF}], ngày [${domF}], tháng [${monF}], thứ [${dowF}] (0=CN..6=T7).`;
  const nextRuns: string[] = [];
  const cur = new Date(from.getTime());
  cur.setSeconds(0, 0);
  cur.setMinutes(cur.getMinutes() + 1);
  // Cap iteration to 1 year to avoid infinite loops on impossible expressions like Feb 31
  for (let i = 0; i < 525_600 && nextRuns.length < 5; i++) {
    if (
      matchCronField(monF, cur.getMonth() + 1, 1, 12) &&
      matchCronField(domF, cur.getDate(), 1, 31) &&
      matchCronField(dowF, cur.getDay(), 0, 6) &&
      matchCronField(hourF, cur.getHours(), 0, 23) &&
      matchCronField(minF, cur.getMinutes(), 0, 59)
    ) {
      nextRuns.push(cur.toLocaleString('vi-VN'));
    }
    cur.setMinutes(cur.getMinutes() + 1);
  }
  return { valid: nextRuns.length > 0, description: desc, nextRuns };
}

export function curlToCode(cmd: string, lang: 'fetch' | 'python' | 'go' | 'php'): string {
  const cleaned = cmd.replace(/\\\r?\n/g, ' ').trim();
  const urlMatch = cleaned.match(/https?:\/\/[^\s'"]+/);
  const url = urlMatch?.[0] ?? 'https://example.com';
  const methodMatch = cleaned.match(/(?:-X|--request)\s+([A-Z]+)/i);
  const dataMatch = cleaned.match(/(?:-d|--data(?:-raw|-binary)?)\s+(['"])([\s\S]*?)\1/);
  const method = (methodMatch?.[1] ?? (dataMatch ? 'POST' : 'GET')).toUpperCase();
  const headers: Array<[string, string]> = [];
  const hRe = /(?:-H|--header)\s+(['"])([^'"]+)\1/g;
  let m: RegExpExecArray | null;
  while ((m = hRe.exec(cleaned)) !== null) {
    const idx = m[2]!.indexOf(':');
    if (idx > 0) headers.push([m[2]!.slice(0, idx).trim(), m[2]!.slice(idx + 1).trim()]);
  }
  const body = dataMatch?.[2];
  if (lang === 'fetch') {
    const hObj = Object.fromEntries(headers);
    return `const res = await fetch(${JSON.stringify(url)}, {\n  method: ${JSON.stringify(method)},${
      headers.length ? `\n  headers: ${JSON.stringify(hObj, null, 2).replace(/\n/g, '\n  ')},` : ''
    }${body !== undefined ? `\n  body: ${JSON.stringify(body)},` : ''}\n});\nconst data = await res.text();\nconsole.log(data);`;
  }
  if (lang === 'python') {
    const hObj = Object.fromEntries(headers);
    return `import requests\n\nres = requests.request(\n    ${JSON.stringify(method)},\n    ${JSON.stringify(url)},${
      headers.length ? `\n    headers=${JSON.stringify(hObj)},` : ''
    }${body !== undefined ? `\n    data=${JSON.stringify(body)},` : ''}\n)\nprint(res.text)`;
  }
  if (lang === 'go') {
    const hLines = headers.map(([k, v]) => `\treq.Header.Set(${JSON.stringify(k)}, ${JSON.stringify(v)})`).join('\n');
    return `req, _ := http.NewRequest(${JSON.stringify(method)}, ${JSON.stringify(url)}, ${body ? `strings.NewReader(${JSON.stringify(body)})` : 'nil'})\n${hLines}\nres, err := http.DefaultClient.Do(req)`;
  }
  const hArr = headers.map(([k, v]) => `  ${JSON.stringify(`${k}: ${v}`)}`).join(",\n");
  return `<?php\n$ch = curl_init(${JSON.stringify(url)});\ncurl_setopt($ch, CURLOPT_CUSTOMREQUEST, ${JSON.stringify(method)});\ncurl_setopt($ch, CURLOPT_RETURNTRANSFER, true);\n${
    headers.length ? `curl_setopt($ch, CURLOPT_HTTPHEADER, [\n${hArr}\n]);\n` : ''
  }${body !== undefined ? `curl_setopt($ch, CURLOPT_POSTFIELDS, ${JSON.stringify(body)});\n` : ''}$res = curl_exec($ch);\ncurl_close($ch);\necho $res;`;
}

export function diffLines(a: string, b: string): Array<{ type: 'same' | 'add' | 'del'; text: string }> {
  const la = a.split(/\r?\n/), lb = b.split(/\r?\n/);
  const m = la.length, n = lb.length;
  const dp: number[][] = Array.from({ length: m + 1 }, () => new Array<number>(n + 1).fill(0));
  for (let i = m - 1; i >= 0; i--) {
    for (let j = n - 1; j >= 0; j--) {
      dp[i]![j] = la[i] === lb[j] ? (dp[i + 1]![j + 1] ?? 0) + 1 : Math.max(dp[i + 1]![j] ?? 0, dp[i]![j + 1] ?? 0);
    }
  }
  const out: Array<{ type: 'same' | 'add' | 'del'; text: string }> = [];
  let i = 0, j = 0;
  while (i < m && j < n) {
    if (la[i] === lb[j]) { out.push({ type: 'same', text: la[i]! }); i++; j++; }
    else if ((dp[i + 1]![j] ?? 0) >= (dp[i]![j + 1] ?? 0)) { out.push({ type: 'del', text: la[i]! }); i++; }
    else { out.push({ type: 'add', text: lb[j]! }); j++; }
  }
  while (i < m) out.push({ type: 'del', text: la[i++]! });
  while (j < n) out.push({ type: 'add', text: lb[j++]! });
  return out;
}

export function generateUuidV7(): string {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  const ts = BigInt(Date.now());
  for (let i = 0; i < 6; i++) bytes[i] = Number((ts >> BigInt((5 - i) * 8)) & 0xffn);
  bytes[6] = (bytes[6]! & 0x0f) | 0x70;
  bytes[8] = (bytes[8]! & 0x3f) | 0x80;
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

export function calcSleepCycles(mode: 'wake' | 'sleep', hhmm = '06:30'): string[] {
  const [hh, mm] = hhmm.split(':').map(Number);
  const now = new Date();
  const base = mode === 'wake' ? new Date(now.getFullYear(), now.getMonth(), now.getDate(), hh || 6, mm || 30) : now;
  const fmt = (d: Date) => `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  return [6, 5, 4, 3].map((cycles) => {
    const mins = cycles * 90 + 14;
    const t = new Date(base.getTime() + (mode === 'wake' ? -mins : mins) * 60_000);
    return `${fmt(t)} (${cycles} chu kỳ • ${((cycles * 90) / 60).toFixed(1)}h)`;
  });
}

export function beautifyCode(code: string, lang: 'js' | 'css' | 'html'): string {
  if (lang === 'html') {
    let indent = 0;
    return code
      .replace(/>\s*</g, '>\n<')
      .split('\n')
      .map((line) => {
        const l = line.trim();
        if (/^<\//.test(l)) indent = Math.max(0, indent - 1);
        const out = `${'  '.repeat(indent)}${l}`;
        if (/^<[^/!?][^>]*[^/]>$/.test(l) && !/<\/[^>]+>$/.test(l)) indent++;
        return out;
      })
      .join('\n');
  }
  let indent = 0;
  return code
    .replace(/([{;])\s*/g, '$1\n')
    .replace(/\s*}/g, '\n}\n')
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => {
      if (line.startsWith('}')) indent = Math.max(0, indent - 1);
      const out = `${'  '.repeat(indent)}${line}`;
      if (line.endsWith('{')) indent++;
      return out;
    })
    .join('\n');
}

export function obfuscateJs(code: string): string {
  const strings: string[] = [];
  const replaced = code.replace(/(['"`])((?:\\.|(?!\1).)*)\1/g, (_m, _q, val: string) => {
    const idx = strings.length;
    strings.push(val);
    return `_0xS[${idx}]`;
  });
  const minified = replaced.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|\s)\/\/.*$/gm, '$1').replace(/\s+/g, ' ').trim();
  const encoded = strings.map((s) => JSON.stringify(Array.from(s, (ch) => `\\x${ch.charCodeAt(0).toString(16).padStart(2, '0')}`).join('')));
  return `const _0xS=[${encoded.join(',')}];\n${minified}`;
}

const VN_FIRST = ['Nguyễn', 'Trần', 'Lê', 'Phạm', 'Hoàng', 'Huỳnh', 'Võ', 'Đặng', 'Bùi', 'Đỗ'];
const VN_MID = ['Văn', 'Thị', 'Minh', 'Gia', 'Đức', 'Thanh', 'Quốc', 'Bảo'];
const VN_LAST = ['An', 'Bình', 'Châu', 'Dũng', 'Hà', 'Hùng', 'Lan', 'Minh', 'Nam', 'Thảo', 'Trang', 'Tuấn'];
const EN_FIRST = ['Alex', 'Emma', 'Liam', 'Sophia', 'Noah', 'Olivia', 'Ethan', 'Maya'];
const EN_LAST = ['Smith', 'Johnson', 'Brown', 'Miller', 'Taylor', 'Anderson', 'Lee', 'Clark'];

export function generateFakeRecords(locale: 'vi' | 'en', count: number): Array<Record<string, string>> {
  const pick = <T,>(arr: T[]) => arr[Math.floor(Math.random() * arr.length)]!;
  return Array.from({ length: Math.min(100, Math.max(1, count)) }, () => {
    const name = locale === 'vi' ? `${pick(VN_FIRST)} ${pick(VN_MID)} ${pick(VN_LAST)}` : `${pick(EN_FIRST)} ${pick(EN_LAST)}`;
    const slug = name.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/gi, 'd').toLowerCase().replace(/\s+/g, '.');
    return {
      id: generateUuidV7().slice(0, 8),
      name,
      email: `${slug}${Math.floor(Math.random() * 90 + 10)}@example.com`,
      phone: locale === 'vi' ? `09${Math.floor(10000000 + Math.random() * 89999999)}` : `+1-555-${Math.floor(1000 + Math.random() * 8999)}`,
      company: locale === 'vi' ? `Công ty ${pick(VN_LAST)} Tech` : `${pick(EN_LAST)} Labs`,
    };
  });
}

export function wordStats(text: string) {
  const trimmed = text.trim();
  const words = trimmed ? trimmed.split(/\s+/).filter(Boolean) : [];
  const chars = text.length;
  const noSpace = text.replace(/\s+/g, '').length;
  const sentences = trimmed ? trimmed.split(/[.!?]+/).filter((s) => s.trim().length > 0).length : 0;
  const paragraphs = trimmed ? trimmed.split(/\n\s*\n/).filter((p) => p.trim().length > 0).length : 0;
  const freq = new Map<string, number>();
  for (const w of words) {
    const clean = w.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
    if (clean.length >= 3) freq.set(clean, (freq.get(clean) ?? 0) + 1);
  }
  const topKeywords = Array.from(freq.entries()).sort((a, b) => b[1] - a[1]).slice(0, 6);
  return {
    words: words.length,
    chars,
    noSpace,
    sentences,
    paragraphs,
    readMin: Math.ceil(words.length / 200),
    speakMin: Math.ceil(words.length / 130),
    topKeywords,
  };
}
