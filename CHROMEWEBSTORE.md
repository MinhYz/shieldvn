# ShieldVN — Chrome Web Store Listing & Compliance

**Last Updated:** 2026-12-31
**Version:** 1.0.0

## Store Listing Copy

- **Name:** ShieldVN — Social Security & Privacy Suite
- **Short Summary:** Chống lừa đảo, quét mã QR an toàn, chặn tải file độc hại, ẩn Đã xem/Đang nhập & tiện ích bảo mật cho Facebook, Zalo Web, Instagram.
- **Category:** Privacy & Security
- **Detailed Description:**
  ShieldVN helps protect users in Vietnam and worldwide from phishing links, fake bank/VNeID login pages, malicious QR codes, and risky file downloads while browsing Facebook, Zalo Web, Instagram, and the wider web.
  - Real-time phishing and scam domain warnings with clear explanations before you proceed.
  - Safe QR code scanning directly inside chat images before opening links on your phone.
  - Download protection that pauses double-extension executables (`.pdf.exe`) and suspicious `.apk` files.
  - Privacy controls on Facebook, Zalo Web, and Instagram: block "Seen" receipts, typing indicators, anonymous Story viewing, clutter hiding, and instant blur mode (`Alt+X`).
  - Optional AI Side Panel (bring your own API key) to analyze suspicious messages, summarize text, and suggest replies.
  - Focus schedules, social usage limits, extension permission audit, and local security checklist.

## Permissions Justification

| Permission | Justification (Plain English) |
| :--- | :--- |
| `storage` | Saves user settings, custom block/allow lists, usage stats, and local snapshots strictly on the user's device. |
| `alarms` | Runs lightweight periodic tasks for social usage time tracking and optional blocklist feed updates. |
| `tabs` | Reads the active tab URL to show site safety scores, apply per-site rules, and power the Tab Manager. |
| `scripting` | Reserved for explicit user-triggered page actions on supported sites. |
| `declarativeNetRequest` / `declarativeNetRequestWithHostAccess` | Blocks known tracking pixels, cryptominers, removes tracking query parameters (`fbclid`, `utm_*`), and sets `Sec-GPC`/`DNT` headers without reading page content. |
| `webNavigation` | Redirects top-level navigation away from known phishing/blocked domains to the local warning page before the page loads. |
| `contextMenus` | Adds right-click shortcuts for link scanning, QR scanning, image format saving, blur picking, and AI message analysis. |
| `notifications` | Displays visible feedback when a dangerous download is paused, a link scan finishes, or a context menu action runs. |
| `downloads` | Pauses high-risk downloads (e.g., double-extension executables) and saves converted PNG/JPEG/WebP images requested by the user. |
| `sidePanel` | Displays the optional AI security assistant alongside the active webpage. |
| `management` *(optional)* | Requested only when the user clicks Extension Manager to inspect risky permissions or manage installed extensions. |
| `bookmarks` *(optional)* | Requested only when the user runs Bookmark Cleaner to find duplicate bookmarks. |
| `cookies` *(optional)* | Requested only when the user opens Cookie Manager to inspect cookies for a domain. |
| `host_permissions` (`http://*/*`, `https://*/*`) | Required to warn users about fake login pages, scan suspicious links in web chats, and apply user-configured tracker/blur rules across websites. |

## Privacy & Data Use Disclosure

- Messages, cookies, passwords, and browsing history are **never** collected or sent to any developer server.
- Optional backend reputation lookup sends **hostname only** (never query parameters or tokens).
- Optional Password Breach Checker uses HaveIBeenPwned **k-anonymity** (only first 5 SHA-1 characters leave the device).
- Optional VirusTotal, Google Safe Browsing, and AI keys are stored locally and sent only to the provider chosen by the user.

## Pre-Publish Checklist

- [x] Manifest V3 only, zero remote JS code execution, zero `eval()`.
- [x] Real PNG icons generated at `16x16`, `48x48`, `128x128`.
- [ ] Add at least 1 store screenshot (`1280x800` or `640x400`) before submitting.
- [ ] Host live privacy policy URL matching the disclosure above.
- [ ] Zip only `packages/extension/dist/` (exclude `.git/`, `node_modules/`, `CHROMEWEBSTORE.md`).

## Version History

- **1.0.0 (2026-12-31):** Initial complete release — 4-layer anti-scam engine, FB/Zalo/IG privacy & power suite, Download Guard, Safe QR Scanner, AI Side Panel (BYOK), Browser Power Tools, Security Audit, and Hono + SQLite Backend.
