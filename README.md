# ShieldVN — Social Security & Privacy Suite

Bộ **Chrome/Edge/Brave/Cốc Cốc Manifest V3 Extension** + **Backend API** chống lừa đảo và bảo vệ quyền riêng tư cho **Facebook / Messenger, Zalo Web, Instagram & toàn trình duyệt**.

## Cấu trúc Monorepo

- `packages/shared` — URL normalizer, redirect unwrapper, tracker stripper, heuristic giả mạo thương hiệu VN + quốc tế, phân tích file tải (`.pdf.exe`/`.apk`), quét mẫu tin nhắn lừa đảo VN, snapshot diff, PBKDF2 PIN & SHA-1, `SafetyRateLimiter`.
- `packages/backend` — Node.js 22 (`node:sqlite`) + Hono + Zod API: `/health`, `/api/v1/check`, `/api/v1/feeds/delta`, `/api/v1/rules/platforms`, `/api/v1/reports`, `/api/v1/admin/*` (timing-safe admin key).
- `packages/extension` — Manifest V3 (React + TypeScript + Tailwind v4 + Vite): Popup, Side Panel AI (BYOK), Warning Interstitial, Dashboard 8 tab (lazy-loaded), `MAIN` world rule-driven interceptor & `ISOLATED` world Shadow DOM scanner.

## Chạy nhanh

```bash
pnpm install
pnpm typecheck
pnpm test
pnpm build
```

### 1. Load Extension vào trình duyệt (Chrome / Edge / Brave / Cốc Cốc)
1. Mở `chrome://extensions` (hoặc `edge://extensions`).
2. Bật **Developer mode**.
3. Chọn **Load unpacked** → trỏ tới thư mục `packages/extension/dist`.

### 2. Chạy Backend API local (tùy chọn — Lớp 3)
```bash
ADMIN_API_KEY="change-me" pnpm --filter @shieldvn/backend start
```
Mặc định lắng nghe tại `http://127.0.0.1:8787`. Vào **Dashboard → Chống lừa đảo & API** để bật kết nối Backend và bấm **Đồng bộ ngay**.

## Lưu ý bảo mật & giới hạn
- Extension **không** gửi cookie, tin nhắn hay query params nhạy cảm ra ngoài.
- Các bộ chặn Đã xem / Đang nhập trên Facebook & Zalo Web dùng cấu hình **rule-driven** (`PlatformRulesConfig`) vì giao thức GraphQL/WebSocket thường thay đổi — có thể cập nhật trực tiếp trong **Dashboard → FB / Zalo / IG**.
