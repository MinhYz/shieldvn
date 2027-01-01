import type { RiskLevel } from './types.js';
import { isOfficialWhitelisted, analyzeUrlHeuristics } from './heuristics.js';
import { normalizeHostname } from './url.js';

const DANGEROUS_EXTS = new Set([
  'exe', 'msi', 'msp', 'bat', 'cmd', 'ps1', 'vbs', 'vbe', 'js', 'jse', 'wsf', 'hta',
  'scr', 'pif', 'com', 'cpl', 'dll', 'sys', 'reg', 'lnk', 'iso', 'img', 'apk', 'xapk', 'jar',
]);

const DOC_MEDIA_EXTS = new Set([
  'pdf', 'doc', 'docx', 'xls', 'xlsx', 'ppt', 'pptx', 'txt', 'jpg', 'jpeg', 'png', 'gif', 'webp', 'mp4', 'mp3', 'zip', 'rar',
]);

const ARCHIVE_EXTS = new Set(['zip', 'rar', '7z', 'tar', 'gz']);

export interface DownloadRiskResult {
  level: RiskLevel;
  score: number;
  reasons: string[];
  shouldPause: boolean;
}

export function analyzeDownloadRisk(filename: string, url: string): DownloadRiskResult {
  const cleanName = filename.trim().split(/[\\/]/).pop()?.toLowerCase() ?? '';
  const parts = cleanName.split('.').filter(Boolean);
  const lastExt = parts.length >= 2 ? parts[parts.length - 1] ?? '' : '';
  const prevExt = parts.length >= 3 ? parts[parts.length - 2] ?? '' : '';
  const host = normalizeHostname(url);
  const urlHeuristic = analyzeUrlHeuristics(url);
  const trusted = isOfficialWhitelisted(host) && !host.includes('zalo') && !host.includes('facebook');

  let score = 0;
  const reasons: string[] = [];

  if (lastExt && DANGEROUS_EXTS.has(lastExt)) {
    if (prevExt && DOC_MEDIA_EXTS.has(prevExt)) {
      score += 95;
      reasons.push(`File giả mạo 2 phần mở rộng (.${prevExt}.${lastExt}) — thủ đoạn phát tán mã độc phổ biến`);
    } else if (lastExt === 'apk' || lastExt === 'xapk') {
      score += 80;
      reasons.push('File cài đặt Android (.apk) tải qua trình duyệt — nguy cơ cao giả app VNeID/ngân hàng');
    } else if (lastExt === 'scr' || lastExt === 'hta' || lastExt === 'lnk' || lastExt === 'ps1' || lastExt === 'vbs' || lastExt === 'bat') {
      score += 85;
      reasons.push(`File kịch bản/thực thi nguy hiểm (.${lastExt})`);
    } else {
      score += trusted ? 25 : 65;
      reasons.push(`File thực thi (.${lastExt}) từ nguồn chưa xác thực (${host || 'unknown'})`);
    }
  } else if (ARCHIVE_EXTS.has(lastExt) && urlHeuristic.score >= 30) {
    score += 50;
    reasons.push(`File nén (.${lastExt}) từ liên kết đáng ngờ`);
  }

  if (urlHeuristic.score >= 65) {
    score = Math.max(score, 90);
    reasons.push('Tải xuống từ tên miền có dấu hiệu lừa đảo/mã độc');
  }

  const capped = Math.min(100, score);
  const level: RiskLevel = capped >= 65 ? 'malicious' : capped >= 30 ? 'suspicious' : 'safe';
  return { level, score: capped, reasons, shouldPause: capped >= 65 };
}
