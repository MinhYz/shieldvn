import type { RiskLevel } from './types.js';

interface ScamRule {
  id: string;
  label: string;
  weight: number;
  patterns: RegExp[];
}

const SCAM_RULES: ScamRule[] = [
  {
    id: 'authority_vneid',
    label: 'Giả danh cơ quan công an / VNeID / thuế / tòa án',
    weight: 45,
    patterns: [
      /c[oô]ng\s*an|c[oơ]\s*quan\s*[đd]i[eề]u\s*tra|t[oò]a\s*[aá]n|vi[eệ]n\s*ki[eể]m\s*s[aá]t/i,
      /vneid|đ[iị]nh\s*danh\s*m[uứ]c\s*2|ph[aạ]t\s*ngu[oộ]i|t[aạ]m\s*gi[uữ]\s*t[aà]i\s*s[aả]n|l[eệ]nh\s*b[aắ]t/i,
    ],
  },
  {
    id: 'task_job_scam',
    label: 'Bẫy việc nhẹ lương cao / làm nhiệm vụ hoàn tiền',
    weight: 40,
    patterns: [
      /vi[eệ]c\s*nh[eẹ]\s*l[uươ]ng\s*cao|l[aà]m\s*nhi[eệ]m\s*v[uụ]|hoa\s*h[oồ]ng\s*\d+%/i,
      /ctv\s*(shopee|tiktok|lazada)|n[aạ]p\s*ti[eề]n\s*nh[aậ]n\s*hoa\s*h[oồ]ng|th[aả]\s*tim\s*ki[eế]m\s*ti[eề]n/i,
    ],
  },
  {
    id: 'otp_takeover',
    label: 'Dụ cung cấp mã OTP / mật khẩu / bình chọn hộ',
    weight: 45,
    patterns: [
      /g[uử]i\s*(m[aã]|d[aã]y)\s*otp|m[aã]\s*x[aá]c\s*nh[aậ]n\s*6\s*s[oố]|b[iì]nh\s*ch[oọ]n\s*(cho|h[oộ])/i,
      /t[aà]i\s*kho[aả]n\s*s[eẽ]\s*b[iị]\s*kh[oó]a|x[aá]c\s*minh\s*ch[ií]nh\s*ch[uủ]/i,
    ],
  },
  {
    id: 'urgent_money',
    label: 'Mượn tiền gấp / yêu cầu chuyển khoản khẩn',
    weight: 35,
    patterns: [
      /chuy[eể]n\s*(g[aấ]p|gi[uú]p|h[oộ]).*(ti[eề]n|kho[aả]n|tri[eệ]u)/i,
      /m[uượ]n\s*g[aấ]p|k[eẹ]t\s*ti[eề]n|s[oố]\s*t[aà]i\s*kho[aả]n|stk\s*[:\-]?\s*\d{6,}/i,
    ],
  },
  {
    id: 'fake_loan_invest',
    label: 'Dụ vay tiền giải ngân nhanh / đầu tư lợi nhuận ảo',
    weight: 35,
    patterns: [
      /gi[aả]i\s*ng[aâ]n\s*nhanh|h[oỗ]\s*tr[oợ]\s*n[oợ]\s*x[aấ]u|ph[ií]\s*b[aả]o\s*hi[eể]m\s*kho[aả]n\s*vay/i,
      /cam\s*k[eế]t\s*l[aã]i|l[oợ]i\s*nhu[aậ]n\s*cao|bao\s*l[oỗ]|s[aà]n\s*giao\s*d[iị]ch\s*n[oộ]i\s*b[oộ]/i,
    ],
  },
  {
    id: 'apk_install',
    label: 'Hướng dẫn cài app ngoài kho (.apk / tắt bảo mật)',
    weight: 50,
    patterns: [
      /\.apk\b|c[aà]i\s*file\s*ngo[aà]i|cho\s*ph[eé]p\s*c[aà]i\s*đ[aặ]t\s*ngu[oồ]n\s*kh[oô]ng\s*x[aá]c\s*đ[iị]nh/i,
    ],
  },
];

export interface ScamTextResult {
  score: number;
  level: RiskLevel;
  matches: string[];
}

export function analyzeMessageScamText(text: string): ScamTextResult {
  if (!text || text.trim().length < 10) {
    return { score: 0, level: 'safe', matches: [] };
  }
  let score = 0;
  const matches: string[] = [];
  for (const rule of SCAM_RULES) {
    if (rule.patterns.some((re) => re.test(text))) {
      score += rule.weight;
      matches.push(rule.label);
    }
  }
  const capped = Math.min(100, score);
  const level: RiskLevel = capped >= 65 ? 'malicious' : capped >= 35 ? 'suspicious' : 'safe';
  return { score: capped, level, matches };
}
