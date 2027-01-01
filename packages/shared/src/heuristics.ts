import type { RiskLevel, ThreatCategory } from './types.js';
import { isUrlShortener, normalizeHostname, unwrapRedirectUrl } from './url.js';

export const OFFICIAL_WHITELIST: ReadonlySet<string> = new Set([
  // Social
  'facebook.com',
  'messenger.com',
  'meta.com',
  'instagram.com',
  'threads.net',
  'whatsapp.com',
  'zalo.me',
  'chat.zalo.me',
  'id.zalo.me',
  'zaloapp.com',
  'tiktok.com',
  'youtube.com',
  // Big tech
  'google.com',
  'google.com.vn',
  'gmail.com',
  'accounts.google.com',
  'microsoft.com',
  'apple.com',
  'github.com',
  // VN Gov & eID
  'vneid.gov.vn',
  'dichvucong.gov.vn',
  'gov.vn',
  'chinhphu.vn',
  'bocongan.gov.vn',
  'gdt.gov.vn',
  // VN Banks & Wallets
  'vietcombank.com.vn',
  'techcombank.com',
  'techcombank.com.vn',
  'mbbank.com.vn',
  'bidv.com.vn',
  'agribank.com.vn',
  'vpbank.com.vn',
  'acb.com.vn',
  'tpb.vn',
  'sacombank.com.vn',
  'vietinbank.vn',
  'hdbank.com.vn',
  'vib.com.vn',
  'momo.vn',
  'zalopay.vn',
  'vnpay.vn',
  // VN E-commerce & Logistics
  'shopee.vn',
  'lazada.vn',
  'tiki.vn',
  'ghn.vn',
  'giaohangtietkiem.vn',
  'ghtk.vn',
  'vnpost.vn',
  'viettelpost.com.vn',
]);

interface BrandDef {
  name: string;
  keywords: string[];
  domains: string[];
}

export const PROTECTED_BRANDS: readonly BrandDef[] = [
  { name: 'Facebook', keywords: ['facebook', 'fb-login', 'meta-verify', 'fbverify', 'checkpoint-fb'], domains: ['facebook.com', 'fb.com', 'messenger.com', 'meta.com'] },
  { name: 'Zalo', keywords: ['zalo', 'zalopay', 'zalo-verify', 'zaloweb'], domains: ['zalo.me', 'zaloapp.com', 'zalopay.vn'] },
  { name: 'Instagram', keywords: ['instagram', 'insta-verify', 'ig-login', 'blue-badge-ig'], domains: ['instagram.com', 'threads.net'] },
  { name: 'VNeID', keywords: ['vneid', 'dichvucong', 'bocongan', 'canh-sat', 'dinhdanh'], domains: ['vneid.gov.vn', 'dichvucong.gov.vn', 'bocongan.gov.vn'] },
  { name: 'Vietcombank', keywords: ['vietcombank', 'vcb-digibank', 'vcbdigibank'], domains: ['vietcombank.com.vn'] },
  { name: 'Techcombank', keywords: ['techcombank', 'tcb-mobile'], domains: ['techcombank.com', 'techcombank.com.vn'] },
  { name: 'MBBank', keywords: ['mbbank', 'mb-bank'], domains: ['mbbank.com.vn'] },
  { name: 'BIDV', keywords: ['bidv', 'smartbanking'], domains: ['bidv.com.vn'] },
  { name: 'Agribank', keywords: ['agribank'], domains: ['agribank.com.vn'] },
  { name: 'VPBank', keywords: ['vpbank', 'vpbankneo'], domains: ['vpbank.com.vn'] },
  { name: 'ACB', keywords: ['acb-online', 'acbone'], domains: ['acb.com.vn'] },
  { name: 'TPBank', keywords: ['tpbank'], domains: ['tpb.vn'] },
  { name: 'VietinBank', keywords: ['vietinbank', 'ipay-vietinbank'], domains: ['vietinbank.vn'] },
  { name: 'Sacombank', keywords: ['sacombank'], domains: ['sacombank.com.vn'] },
  { name: 'MoMo', keywords: ['momo-vn', 'momo-gift', 'momovip', 'momo-claim'], domains: ['momo.vn'] },
  { name: 'Shopee', keywords: ['shopee', 'shopeepay', 'ctv-shopee', 'nhiemvu-shopee'], domains: ['shopee.vn'] },
  { name: 'GHN', keywords: ['giaohangnhanh', 'ghn-express'], domains: ['ghn.vn'] },
  { name: 'VNPost', keywords: ['vnpost', 'buudien'], domains: ['vnpost.vn'] },
  { name: 'Google', keywords: ['google-login', 'accounts-google', 'gmail-verify'], domains: ['google.com', 'google.com.vn', 'gmail.com'] },
];

const RISKY_TLDS = new Set([
  'xyz', 'top', 'click', 'tk', 'ml', 'ga', 'cf', 'gq', 'vip', 'icu', 'buzz',
  'online', 'site', 'shop', 'live', 'support', 'monster', 'cyou', 'cfd', 'sbs', 'lol', 'cc', 'zip', 'mov',
]);

const SCAM_KEYWORDS = [
  'login', 'signin', 'verify', 'checkpoint', 'secure', 'security', 'update', 'confirm',
  'account', 'wallet', 'claim', 'reward', 'gift', 'bonus', 'free', 'airdrop', 'refund',
  'dang-nhap', 'xac-minh', 'xacminh', 'nhan-qua', 'trung-thuong', 'khoa-tai-khoan',
  'mo-khoa', 'hoan-tien', 'tuyen-dung', 'ctv', 'nhiem-vu', 'giai-ngan', 'vay-tien',
  'cap-lai', 'dinh-danh', 'nop-phat', 'phat-nguoi',
];

const IPV4_RE = /^\d{1,3}(\.\d{1,3}){3}$/;

export function isOfficialWhitelisted(hostnameOrUrl: string): boolean {
  const host = normalizeHostname(hostnameOrUrl);
  if (!host) return false;
  if (OFFICIAL_WHITELIST.has(host)) return true;
  for (const base of OFFICIAL_WHITELIST) {
    if (host.endsWith(`.${base}`)) return true;
  }
  return false;
}

function normalizeHomoglyphs(s: string): string {
  return s
    .replace(/rn/g, 'm')
    .replace(/vv/g, 'w')
    .replace(/0/g, 'o')
    .replace(/[1i]/g, 'l')
    .replace(/3/g, 'e')
    .replace(/5/g, 's')
    .replace(/@/g, 'a');
}

function levenshtein(a: string, b: string): number {
  const m = a.length;
  const n = b.length;
  const prev = Array.from({ length: n + 1 }, (_, i) => i);
  for (let i = 1; i <= m; i++) {
    let diag = prev[0] ?? 0;
    prev[0] = i;
    for (let j = 1; j <= n; j++) {
      const temp = prev[j] ?? 0;
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      prev[j] = Math.min((prev[j] ?? 0) + 1, (prev[j - 1] ?? 0) + 1, diag + cost);
      diag = temp;
    }
  }
  return prev[n] ?? 0;
}

export interface HeuristicResult {
  score: number;
  level: RiskLevel;
  reasons: string[];
  impersonatedBrand?: string;
  category?: ThreatCategory;
  isShortener: boolean;
}

export function analyzeUrlHeuristics(rawUrl: string): HeuristicResult {
  const unwrapped = unwrapRedirectUrl(rawUrl);
  const host = normalizeHostname(unwrapped);
  const isShortener = isUrlShortener(host);
  if (!host) {
    return { score: 0, level: 'safe', reasons: [], isShortener: false };
  }

  // Exact official domains never trip heuristics.
  if (isOfficialWhitelisted(host)) {
    return { score: 0, level: 'safe', reasons: [], isShortener };
  }

  let parsed: URL | null = null;
  try {
    parsed = new URL(/^https?:\/\//i.test(unwrapped) ? unwrapped : `https://${unwrapped}`);
  } catch {
    parsed = null;
  }

  let score = 0;
  const reasons: string[] = [];
  let impersonatedBrand: string | undefined;
  let category: ThreatCategory | undefined;

  // Punycode / IDN homograph attack
  if (host.includes('xn--')) {
    score += 45;
    reasons.push('Tên miền chứa ký tự Punycode (xn--), nguy cơ giả mạo chữ giống nhau (IDN Homograph)');
    category = 'phishing';
  }

  // Direct IP address host
  if (IPV4_RE.test(host) || host.startsWith('[')) {
    score += 35;
    reasons.push('Liên kết trỏ trực tiếp tới địa chỉ IP thay vì tên miền uy tín');
    category = category ?? 'phishing';
  }

  // Credential '@' trick in URL
  if (parsed && (parsed.username || parsed.password || (rawUrl.includes('@') && rawUrl.indexOf('@') < rawUrl.indexOf('/', 8)))) {
    score += 45;
    reasons.push('URL chứa ký tự "@" dùng để che giấu tên miền thực sự');
    category = 'phishing';
  }

  // TLD risk
  const parts = host.split('.');
  const tld = parts[parts.length - 1] ?? '';
  const hasRiskyTld = RISKY_TLDS.has(tld);

  // Extract main label and hyphenated tokens for typosquatting check
  const sld = parts.length >= 2 ? parts[parts.length - 2] ?? '' : host;
  const sldNorm = normalizeHomoglyphs(sld);
  const sldTokens = Array.from(new Set([sldNorm, ...sldNorm.split('-').filter((t) => t.length >= 5)]));
  const hostNorm = normalizeHomoglyphs(host);

  for (const brand of PROTECTED_BRANDS) {
    const isBrandDomain = brand.domains.some((d) => host === d || host.endsWith(`.${d}`));
    if (isBrandDomain) continue;

    // Keyword present in non-official domain
    if (brand.keywords.some((kw) => hostNorm.includes(normalizeHomoglyphs(kw)))) {
      impersonatedBrand = brand.name;
      score += hasRiskyTld ? 55 : 40;
      reasons.push(`Tên miền không chính chủ nhưng chứa từ khóa thương hiệu ${brand.name}`);
      category = brand.name === 'VNeID' || brand.name === 'Shopee' || brand.name === 'GHN' ? 'scam_vn' : 'phishing';
      break;
    }

    // Typosquatting distance check against primary domain labels
    for (const official of brand.domains) {
      const offRaw = official.split('.')[0] ?? '';
      const offLabel = normalizeHomoglyphs(offRaw);
      if (offRaw.length < 5) continue;
      for (const tok of sldTokens) {
        if (tok === offLabel && host !== official) {
          impersonatedBrand = brand.name;
          score += 55;
          reasons.push(`Giả mạo ký tự gần giống tên miền chính chủ ${official}`);
          category = 'phishing';
          break;
        }
        const dist = levenshtein(tok, offLabel);
        if (dist > 0 && dist <= (offRaw.length >= 8 ? 2 : 1)) {
          impersonatedBrand = brand.name;
          score += 45;
          reasons.push(`Nghi ngờ typosquatting (nhái gần giống) thương hiệu ${brand.name}`);
          category = 'phishing';
          break;
        }
      }
      if (impersonatedBrand) break;
    }
    if (impersonatedBrand) break;
  }

  // Deep deceptive subdomains
  if (parts.length >= 4 && !host.endsWith('.gov.vn') && !host.endsWith('.edu.vn') && !host.endsWith('.com.vn')) {
    score += 15;
    reasons.push('Tên miền có quá nhiều cấp subdomain bất thường');
  }

  // Hyphen clutter
  if ((host.match(/-/g) ?? []).length >= 3) {
    score += 15;
    reasons.push('Tên miền chứa nhiều dấu gạch ngang thường thấy ở trang lừa đảo');
  }

  // Scam/phishing keywords in host or path
  const pathAndQuery = parsed ? `${parsed.pathname}${parsed.search}`.toLowerCase() : '';
  const combined = `${host}${pathAndQuery}`;
  const matchedKeywords = SCAM_KEYWORDS.filter((kw) => combined.includes(kw));
  if (matchedKeywords.length >= 2) {
    score += 25;
    reasons.push(`Chứa từ khóa nhạy cảm lừa đảo: ${matchedKeywords.slice(0, 3).join(', ')}`);
    category = category ?? 'phishing';
  } else if (matchedKeywords.length === 1 && (hasRiskyTld || impersonatedBrand)) {
    score += 15;
  }

  if (hasRiskyTld) {
    score += 15;
    reasons.push(`Đuôi tên miền rủi ro cao (.${tld})`);
  }

  // Shortener warning
  if (isShortener) {
    score = Math.max(score, 30);
    reasons.push('Liên kết rút gọn — nên kiểm tra đích đến trước khi mở');
    category = category ?? 'shortener';
  }

  // Plain HTTP on suspicious URL
  if (parsed?.protocol === 'http:' && score >= 20) {
    score += 10;
    reasons.push('Sử dụng kết nối HTTP không mã hóa');
  }

  const capped = Math.min(100, score);
  const level: RiskLevel = capped >= 65 ? 'malicious' : capped >= 30 ? 'suspicious' : 'safe';
  return { score: capped, level, reasons, impersonatedBrand, category, isShortener };
}
