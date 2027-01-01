import React from 'react';
import {
  PasswordGeneratorTool,
  QrGeneratorTool,
  QrReaderTool,
  WhatIsMyIpTool,
  GmailDotTrickTool,
} from './SecurityQrTools.js';
import {
  ScreenshotBeautifierTool,
  PhotoBoothTool,
  ColorContrastTool,
  ColorConverterTool,
  PaletteExtractorTool,
  ScrollbarCustomizerTool,
} from './DesignMediaTools.js';
import {
  PomodoroTool,
  ChronometerTool,
  SleepytimeTool,
  TypingSpeedTool,
  WheelOfNamesTool,
  RandomNumberTool,
  WordCounterTool,
} from './ProductivityTools.js';
import {
  PercentageCalculatorTool,
  BmiCalculatorTool,
  DateCalculatorTool,
  CurrencyConverterTool,
  AspectRatioTool,
  CsvJsonConverterTool,
} from './CalculatorTools.js';
import {
  JsonEditorTool,
  Base64Tool,
  UrlEncodeTool,
  CurlToCodeTool,
  HashCryptoTool,
  UuidGeneratorTool,
  UnixTimeTool,
  JwtDebuggerTool,
  CodeBeautifyTool,
  MarkdownEditorTool,
  MetaTagGeneratorTool,
  JsObfuscatorTool,
  CrontabExplainerTool,
  TextDiffTool,
} from './DevTools.js';
import {
  FakeDataGeneratorTool,
  CampaignUrlBuilderTool,
  EmailSignatureTool,
  CvBuilderTool,
} from './GeneratorTools.js';

interface ToolDef {
  id: string;
  name: string;
  cat: string;
  desc: string;
  render?: () => React.ReactNode;
  jumpTab?: string;
}

const TOOLS: ToolDef[] = [
  // 5 FB & Security tools integrated in ShieldVN tabs
  { id: 'sec_checklist', name: 'Security Checklist', cat: 'Bảo mật & QR', desc: 'Checklist rà soát bảo mật FB/Zalo/IG', jumpTab: 'audit' },
  { id: 'fb_blocklist', name: 'Manage Block List', cat: 'Bảo mật & QR', desc: 'Quản lý danh sách chặn Facebook', jumpTab: 'blocklist' },
  { id: 'fb_saved', name: 'Facebook Saved Items', cat: 'Bảo mật & QR', desc: 'Xuất mục đã lưu FB ra JSON/CSV', jumpTab: 'saved' },
  { id: 'fb_id', name: 'Get Facebook ID', cat: 'Bảo mật & QR', desc: 'Lấy ID Profile / Group / Page', jumpTab: 'fbid' },
  { id: 'fb_global_ban', name: 'Global Ban', cat: 'Bảo mật & QR', desc: 'Quản lý Group & chặn spammer', jumpTab: 'globalban' },
  // 5 Security/QR/IP
  { id: 'pw_gen', name: 'Password Generator', cat: 'Bảo mật & QR', desc: 'Tạo mật khẩu ngẫu nhiên CSPRNG', render: () => <PasswordGeneratorTool /> },
  { id: 'qr_gen', name: 'QR Code Generator', cat: 'Bảo mật & QR', desc: 'Tạo mã QR URL/WiFi/vCard PNG & SVG', render: () => <QrGeneratorTool /> },
  { id: 'qr_read', name: 'QR Code Reader', cat: 'Bảo mật & QR', desc: 'Quét QR từ ảnh/Camera + check lừa đảo', render: () => <QrReaderTool /> },
  { id: 'my_ip', name: 'What is my IP?', cat: 'Bảo mật & QR', desc: 'Xem địa chỉ IP & ISP công cộng', render: () => <WhatIsMyIpTool /> },
  { id: 'gmail_dot', name: 'Gmail Dot Trick', cat: 'Bảo mật & QR', desc: 'Tạo biến thể dấu chấm Gmail', render: () => <GmailDotTrickTool /> },
  // 6 Design & Media
  { id: 'shot_beauty', name: 'Screenshot Beautifier', cat: 'Thiết kế & Ảnh', desc: 'Làm đẹp ảnh chụp màn hình', render: () => <ScreenshotBeautifierTool /> },
  { id: 'photo_booth', name: 'Photo Booth', cat: 'Thiết kế & Ảnh', desc: 'Ghép strip 4 ảnh từ Webcam/File', render: () => <PhotoBoothTool /> },
  { id: 'contrast', name: 'Color Contrast Checker', cat: 'Thiết kế & Ảnh', desc: 'Kiểm tra độ tương phản WCAG AA/AAA', render: () => <ColorContrastTool /> },
  { id: 'color_conv', name: 'Color Converter', cat: 'Thiết kế & Ảnh', desc: 'HEX/RGB/HSL/HSV/CMYK/HWB + EyeDropper', render: () => <ColorConverterTool /> },
  { id: 'palette', name: 'Image Palette Extractor', cat: 'Thiết kế & Ảnh', desc: 'Trích xuất bảng màu từ ảnh', render: () => <PaletteExtractorTool /> },
  { id: 'scrollbar', name: 'Scrollbar Customizer', cat: 'Thiết kế & Ảnh', desc: 'Tạo CSS tùy chỉnh thanh cuộn', render: () => <ScrollbarCustomizerTool /> },
  // 7 Productivity
  { id: 'pomodoro', name: 'Pomodoro Timer', cat: 'Năng suất', desc: 'Đếm giờ tập trung 25/5/15 phút', render: () => <PomodoroTool /> },
  { id: 'chrono', name: 'Chronometer', cat: 'Năng suất', desc: 'Đồng hồ bấm giờ + Lap', render: () => <ChronometerTool /> },
  { id: 'sleep', name: 'Sleepytime', cat: 'Năng suất', desc: 'Tính chu kỳ ngủ 90 phút', render: () => <SleepytimeTool /> },
  { id: 'typing', name: 'Typing Speed Test', cat: 'Năng suất', desc: 'Đo tốc độ gõ WPM & độ chính xác', render: () => <TypingSpeedTool /> },
  { id: 'wheel', name: 'Wheel of Names', cat: 'Năng suất', desc: 'Vòng quay ngẫu nhiên chọn tên', render: () => <WheelOfNamesTool /> },
  { id: 'rng', name: 'Random Number Generator', cat: 'Năng suất', desc: 'Sinh số ngẫu nhiên không trùng', render: () => <RandomNumberTool /> },
  { id: 'word_cnt', name: 'Word Counter', cat: 'Năng suất', desc: 'Đếm từ, ký tự, thời gian đọc, từ khóa', render: () => <WordCounterTool /> },
  // 6 Calculators
  { id: 'pct', name: 'Percentage Calculator', cat: 'Tính toán', desc: 'Tính phần trăm 4 chế độ', render: () => <PercentageCalculatorTool /> },
  { id: 'bmi', name: 'BMI Calculator', cat: 'Tính toán', desc: 'Tính chỉ số khối cơ thể BMI', render: () => <BmiCalculatorTool /> },
  { id: 'date', name: 'Date Calculator', cat: 'Tính toán', desc: 'Tính chênh lệch ngày / giờ / phút', render: () => <DateCalculatorTool /> },
  { id: 'currency', name: 'Currency Converter', cat: 'Tính toán', desc: 'Chuyển đổi tiền tệ & crypto', render: () => <CurrencyConverterTool /> },
  { id: 'aspect', name: 'Aspect Ratio Calculator', cat: 'Tính toán', desc: 'Tính tỉ lệ khung hình video/ảnh', render: () => <AspectRatioTool /> },
  { id: 'csv_json', name: 'CSV ↔ JSON / Excel', cat: 'Tính toán', desc: 'Chuyển đổi CSV, JSON, Excel TSV', render: () => <CsvJsonConverterTool /> },
  // 14 Dev Tools
  { id: 'json_ed', name: 'JSON Editor', cat: 'Lập trình', desc: 'Format, Minify, Sort Keys, Validate', render: () => <JsonEditorTool /> },
  { id: 'b64', name: 'Base64 Converter', cat: 'Lập trình', desc: 'Encode/Decode Base64 text & file', render: () => <Base64Tool /> },
  { id: 'url_enc', name: 'URL Encoder & Decoder', cat: 'Lập trình', desc: 'Mã hóa/giải mã URL & query params', render: () => <UrlEncodeTool /> },
  { id: 'curl', name: 'Curl to Code', cat: 'Lập trình', desc: 'Chuyển cURL sang fetch/Python/Go/PHP', render: () => <CurlToCodeTool /> },
  { id: 'hash', name: 'Hash Text (Crypto)', cat: 'Lập trình', desc: 'SHA-1/256/384/512 & HMAC-SHA256', render: () => <HashCryptoTool /> },
  { id: 'uuid', name: 'UUID Generator', cat: 'Lập trình', desc: 'Sinh UUID v4 & v7 hàng loạt', render: () => <UuidGeneratorTool /> },
  { id: 'unix', name: 'Unix Time Converter', cat: 'Lập trình', desc: 'Đổi Unix timestamp ↔ ngày giờ VN/UTC', render: () => <UnixTimeTool /> },
  { id: 'jwt', name: 'JWT Debugger', cat: 'Lập trình', desc: 'Decode & kiểm tra chữ ký HS256 JWT', render: () => <JwtDebuggerTool /> },
  { id: 'beautify', name: 'JS / CSS / HTML Beautify', cat: 'Lập trình', desc: 'Làm đẹp mã nguồn JS/CSS/HTML', render: () => <CodeBeautifyTool /> },
  { id: 'md', name: 'Markdown Editor', cat: 'Lập trình', desc: 'Soạn thảo & xem trước Markdown', render: () => <MarkdownEditorTool /> },
  { id: 'meta', name: 'Meta Tag Generator', cat: 'Lập trình', desc: 'Sinh thẻ SEO / OpenGraph / Twitter', render: () => <MetaTagGeneratorTool /> },
  { id: 'obf', name: 'JS Obfuscator', cat: 'Lập trình', desc: 'Làm rối mã JavaScript cục bộ', render: () => <JsObfuscatorTool /> },
  { id: 'cron', name: 'Crontab Explainer', cat: 'Lập trình', desc: 'Giải thích cron & 5 lần chạy tới', render: () => <CrontabExplainerTool /> },
  { id: 'diff', name: 'Text Diff / Compare', cat: 'Lập trình', desc: 'So sánh khác biệt 2 đoạn văn bản', render: () => <TextDiffTool /> },
  // 4 Generators
  { id: 'fake', name: 'Fake Data Generator', cat: 'Tạo dữ liệu & MXH', desc: 'Sinh dữ liệu giả VN/EN xuất CSV/JSON', render: () => <FakeDataGeneratorTool /> },
  { id: 'utm', name: 'Campaign URL Builder', cat: 'Tạo dữ liệu & MXH', desc: 'Tạo URL gắn tham số UTM', render: () => <CampaignUrlBuilderTool /> },
  { id: 'sig', name: 'Email Signature Generator', cat: 'Tạo dữ liệu & MXH', desc: 'Tạo chữ ký email HTML chuyên nghiệp', render: () => <EmailSignatureTool /> },
  { id: 'cv', name: 'CV Builder', cat: 'Tạo dữ liệu & MXH', desc: 'Tạo CV ATS xuất JSON / In PDF', render: () => <CvBuilderTool /> },
];

const CATS = ['Tất cả', 'Bảo mật & QR', 'Thiết kế & Ảnh', 'Năng suất', 'Tính toán', 'Lập trình', 'Tạo dữ liệu & MXH'];

export const FREE_TOOL_INDEX = TOOLS.map(({ id, name, cat, desc, jumpTab }) => ({ id, name, cat, desc, jumpTab }));

export function FreeToolsHub({
  onNavigateTab,
  initialToolId,
}: {
  onNavigateTab?: (tabId: string) => void;
  initialToolId?: string;
}) {
  const [query, setQuery] = React.useState('');
  const [cat, setCat] = React.useState('Tất cả');
  const [activeId, setActiveId] = React.useState<string>(initialToolId || 'qr_gen');

  React.useEffect(() => {
    if (initialToolId) {
      setActiveId(initialToolId);
      setCat('Tất cả');
    }
  }, [initialToolId]);

  const filtered = TOOLS.filter(
    (t) =>
      (cat === 'Tất cả' || t.cat === cat) &&
      `${t.name} ${t.desc} ${t.cat}`.toLowerCase().includes(query.toLowerCase()),
  );
  const active = TOOLS.find((t) => t.id === activeId);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">Free Tools Hub ({TOOLS.length} công cụ)</h1>
          <p className="text-sm text-zinc-400">Tích hợp trọn bộ tiện ích từ j2team.org/free — chạy 100% cục bộ, nhấn ⌘K/Ctrl+K để tìm nhanh toàn dashboard.</p>
        </div>
        <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Tìm trong 47 công cụ..." className="input w-64 text-sm" />
      </div>

      <div className="flex flex-wrap gap-1.5">
        {CATS.map((c) => (
          <button
            key={c}
            type="button"
            onClick={() => setCat(c)}
            className={`px-3 py-1 rounded-full text-xs cursor-pointer border ${cat === c ? 'bg-emerald-500/20 border-emerald-500 text-emerald-300' : 'bg-slate-900 border-slate-800 text-slate-300 hover:bg-slate-800'}`}
          >
            {c}
          </button>
        ))}
      </div>

      {active && active.render && (
        <div className="card p-5 space-y-3 border-emerald-500/30">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="font-bold text-base text-emerald-300">{active.name}</h2>
              <p className="text-xs text-slate-400">{active.desc}</p>
            </div>
            <span className="text-[11px] px-2 py-0.5 rounded bg-slate-800 text-slate-300">{active.cat}</span>
          </div>
          {active.render()}
        </div>
      )}

      <div className="grid grid-cols-2 md:grid-cols-4 gap-2.5">
        {filtered.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => {
              if (t.jumpTab && onNavigateTab) onNavigateTab(t.jumpTab);
              else setActiveId(t.id);
            }}
            className={`text-left p-3 rounded-xl border transition cursor-pointer ${
              activeId === t.id && !t.jumpTab
                ? 'bg-emerald-500/15 border-emerald-500/50 text-emerald-200'
                : 'bg-slate-900 border-slate-800 hover:border-slate-600'
            }`}
          >
            <div className="font-semibold text-xs truncate">{t.name}</div>
            <div className="text-[11px] text-slate-400 line-clamp-2 mt-0.5">{t.desc}</div>
          </button>
        ))}
      </div>
    </div>
  );
}
