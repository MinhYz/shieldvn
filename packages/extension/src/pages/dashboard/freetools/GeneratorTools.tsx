import React from 'react';
import { downloadTextFile } from '../../../ui/shared.js';
import { generateFakeRecords, jsonToDelimited } from './logic.js';

export function FakeDataGeneratorTool() {
  const [locale, setLocale] = React.useState<'vi' | 'en'>('vi');
  const [count, setCount] = React.useState(5);
  const [rows, setRows] = React.useState<Array<Record<string, string>>>([]);
  return (
    <div className="space-y-2 text-xs">
      <div className="flex flex-wrap gap-2 items-center">
        <select value={locale} onChange={(e) => setLocale(e.target.value as 'vi' | 'en')} className="input py-1">
          <option value="vi">Tiếng Việt</option>
          <option value="en">English</option>
        </select>
        <input type="number" min={1} max={100} value={count} onChange={(e) => setCount(Number(e.target.value))} className="input w-20 py-1" />
        <button type="button" onClick={() => setRows(generateFakeRecords(locale, count))} className="btn-primary">Tạo dữ liệu</button>
        {rows.length > 0 && <button type="button" onClick={() => downloadTextFile('fake-data.csv', jsonToDelimited(rows, ','), 'text/csv')} className="btn-secondary">Tải CSV</button>}
      </div>
      {rows.length > 0 && <pre className="bg-slate-950 p-3 rounded border border-slate-800 font-mono max-h-48 overflow-auto">{JSON.stringify(rows, null, 2)}</pre>}
    </div>
  );
}

export function CampaignUrlBuilderTool() {
  const [base, setBase] = React.useState('https://example.com/landing');
  const [src, setSrc] = React.useState('facebook');
  const [med, setMed] = React.useState('cpc');
  const [camp, setCamp] = React.useState('tet-2027');
  const [term, setTerm] = React.useState('');
  let built = base;
  try {
    const u = new URL(base);
    if (src) u.searchParams.set('utm_source', src);
    if (med) u.searchParams.set('utm_medium', med);
    if (camp) u.searchParams.set('utm_campaign', camp);
    if (term) u.searchParams.set('utm_term', term);
    built = u.toString();
  } catch { /* invalid base */ }
  return (
    <div className="space-y-2 text-xs">
      <div className="grid md:grid-cols-2 gap-2">
        <input value={base} onChange={(e) => setBase(e.target.value)} placeholder="URL gốc" className="input md:col-span-2" />
        <input value={src} onChange={(e) => setSrc(e.target.value)} placeholder="utm_source" className="input" />
        <input value={med} onChange={(e) => setMed(e.target.value)} placeholder="utm_medium" className="input" />
        <input value={camp} onChange={(e) => setCamp(e.target.value)} placeholder="utm_campaign" className="input" />
        <input value={term} onChange={(e) => setTerm(e.target.value)} placeholder="utm_term" className="input" />
      </div>
      <div className="flex items-center justify-between gap-2 bg-slate-950 p-3 rounded border border-slate-800 font-mono break-all">
        <span>{built}</span>
        <button type="button" onClick={() => void navigator.clipboard.writeText(built)} className="text-emerald-400 shrink-0 cursor-pointer">Copy</button>
      </div>
    </div>
  );
}

export function EmailSignatureTool() {
  const [name, setName] = React.useState('Nguyễn Văn A');
  const [role, setRole] = React.useState('Security Engineer');
  const [company, setCompany] = React.useState('ShieldVN');
  const [email, setEmail] = React.useState('contact@example.com');
  const [phone, setPhone] = React.useState('0901 234 567');
  const html = `<table style="font-family:Arial,sans-serif;font-size:13px;color:#0f172a"><tr><td style="border-left:3px solid #10b981;padding-left:12px"><strong>${name}</strong><br/>${role} — ${company}<br/><a href="mailto:${email}">${email}</a> • ${phone}</td></tr></table>`;
  return (
    <div className="space-y-3 text-xs">
      <div className="grid md:grid-cols-3 gap-2">
        <input value={name} onChange={(e) => setName(e.target.value)} className="input" placeholder="Họ tên" />
        <input value={role} onChange={(e) => setRole(e.target.value)} className="input" placeholder="Chức danh" />
        <input value={company} onChange={(e) => setCompany(e.target.value)} className="input" placeholder="Công ty" />
        <input value={email} onChange={(e) => setEmail(e.target.value)} className="input" placeholder="Email" />
        <input value={phone} onChange={(e) => setPhone(e.target.value)} className="input" placeholder="SĐT" />
        <button type="button" onClick={() => void navigator.clipboard.writeText(html)} className="btn-primary">Copy HTML</button>
      </div>
      <div className="bg-white text-slate-900 rounded p-4 border-l-4 border-emerald-500">
        <div className="font-bold text-sm">{name}</div>
        <div>{role} — {company}</div>
        <div className="text-emerald-700">{email} • {phone}</div>
      </div>
    </div>
  );
}

export function CvBuilderTool() {
  const [cv, setCv] = React.useState({
    name: 'Nguyễn Văn A',
    title: 'Software Engineer',
    email: 'a@example.com',
    phone: '0901 234 567',
    summary: '3+ năm kinh nghiệm TypeScript, React, bảo mật web.',
    experience: 'Tech Co (2023–2026) — Xây dựng extension MV3 & API Hono.',
    skills: 'TypeScript, React, Node.js, SQL, Security',
  });
  return (
    <div className="grid md:grid-cols-2 gap-4 text-xs">
      <div className="space-y-2">
        <input value={cv.name} onChange={(e) => setCv({ ...cv, name: e.target.value })} className="input w-full" placeholder="Họ tên" />
        <input value={cv.title} onChange={(e) => setCv({ ...cv, title: e.target.value })} className="input w-full" placeholder="Vị trí" />
        <div className="grid grid-cols-2 gap-2">
          <input value={cv.email} onChange={(e) => setCv({ ...cv, email: e.target.value })} className="input" placeholder="Email" />
          <input value={cv.phone} onChange={(e) => setCv({ ...cv, phone: e.target.value })} className="input" placeholder="SĐT" />
        </div>
        <textarea value={cv.summary} onChange={(e) => setCv({ ...cv, summary: e.target.value })} className="input w-full h-16" placeholder="Giới thiệu" />
        <textarea value={cv.experience} onChange={(e) => setCv({ ...cv, experience: e.target.value })} className="input w-full h-20" placeholder="Kinh nghiệm" />
        <input value={cv.skills} onChange={(e) => setCv({ ...cv, skills: e.target.value })} className="input w-full" placeholder="Kỹ năng" />
        <div className="flex gap-2">
          <button type="button" onClick={() => downloadTextFile('resume.json', JSON.stringify(cv, null, 2))} className="btn-secondary">Xuất JSON</button>
          <button type="button" onClick={() => window.print()} className="btn-primary">In / Lưu PDF</button>
        </div>
      </div>
      <div className="bg-white text-slate-900 rounded p-5 space-y-2">
        <div className="text-xl font-bold">{cv.name}</div>
        <div className="text-emerald-700 font-medium">{cv.title}</div>
        <div className="text-[11px] text-slate-600">{cv.email} • {cv.phone}</div>
        <hr />
        <div className="font-bold">Tóm tắt</div><div>{cv.summary}</div>
        <div className="font-bold">Kinh nghiệm</div><div className="whitespace-pre-wrap">{cv.experience}</div>
        <div className="font-bold">Kỹ năng</div><div>{cv.skills}</div>
      </div>
    </div>
  );
}
