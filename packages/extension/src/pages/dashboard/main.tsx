import React from 'react';
import { createRoot } from 'react-dom/client';
import {
  Archive,
  Ban,
  Bookmark,
  Boxes,
  ChevronDown,
  ChevronRight,
  EyeOff,
  FileText,
  Globe,
  Hash,
  Home,
  MessageSquareText,
  Puzzle,
  RefreshCw,
  ScrollText,
  Search,
  Shield,
  ShieldAlert,
  ShieldCheck,
  ThumbsUp,
  UserCheck,
  UserMinus,
  Users,
  UsersRound,
  Video,
  X,
} from 'lucide-react';
import type { SocialSessions } from '@shieldvn/shared';
import { bg, useSettings } from '../../ui/shared.js';
import '../../styles.css';

const OverviewTab = React.lazy(() => import('./tabs/CoreTabs.js').then((m) => ({ default: m.OverviewTab })));
const SocialPrivacyTab = React.lazy(() => import('./tabs/CoreTabs.js').then((m) => ({ default: m.SocialPrivacyTab })));
const ThreatApisTab = React.lazy(() => import('./tabs/CoreTabs.js').then((m) => ({ default: m.ThreatApisTab })));
const BlockerFocusTab = React.lazy(() => import('./tabs/CoreTabs.js').then((m) => ({ default: m.BlockerFocusTab })));
const BrowserToolsTab = React.lazy(() => import('./tabs/PowerAndToolsTabs.js').then((m) => ({ default: m.BrowserToolsTab })));
const AuditMiniToolsTab = React.lazy(() => import('./tabs/AuditAndLogsTabs.js').then((m) => ({ default: m.AuditMiniToolsTab })));
const ActivityLogsTab = React.lazy(() => import('./tabs/AuditAndLogsTabs.js').then((m) => ({ default: m.ActivityLogsTab })));
const FreeToolsHub = React.lazy(() => import('./freetools/FreeToolsHub.js').then((m) => ({ default: m.FreeToolsHub })));

const FriendsPage = React.lazy(() => import('./social/FacebookSuitePages.js').then((m) => ({ default: m.FriendsPage })));
const LikedPagesPage = React.lazy(() => import('./social/FacebookSuitePages.js').then((m) => ({ default: m.LikedPagesPage })));
const MyPostsPage = React.lazy(() => import('./social/FacebookSuitePages.js').then((m) => ({ default: m.MyPostsPage })));
const JoinedGroupsPage = React.lazy(() => import('./social/FacebookSuitePages.js').then((m) => ({ default: m.JoinedGroupsPage })));
const ManagedGroupsPage = React.lazy(() => import('./social/FacebookSuitePages.js').then((m) => ({ default: m.ManagedGroupsPage })));
const GetFacebookIdPage = React.lazy(() => import('./social/FacebookUtilPages.js').then((m) => ({ default: m.GetFacebookIdPage })));
const CommentsScannerPage = React.lazy(() => import('./social/FacebookUtilPages.js').then((m) => ({ default: m.CommentsScannerPage })));
const BlockListPage = React.lazy(() => import('./social/FacebookUtilPages.js').then((m) => ({ default: m.BlockListPage })));
const SavedItemsPage = React.lazy(() => import('./social/FacebookUtilPages.js').then((m) => ({ default: m.SavedItemsPage })));
const GlobalBanPage = React.lazy(() => import('./social/FacebookUtilPages.js').then((m) => ({ default: m.GlobalBanPage })));
const InstagramFollowingPage = React.lazy(() => import('./social/InstagramAndBackupPages.js').then((m) => ({ default: m.InstagramFollowingPage })));
const VideoDownloaderPage = React.lazy(() => import('./social/InstagramAndBackupPages.js').then((m) => ({ default: m.VideoDownloaderPage })));
const BackupToolPage = React.lazy(() => import('./social/InstagramAndBackupPages.js').then((m) => ({ default: m.BackupToolPage })));

interface NavItem {
  id: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  badge?: string;
}

const NAV_SECTIONS: Array<{ title?: string; items: NavItem[] }> = [
  {
    items: [
      { id: 'overview', label: 'Home', icon: Home },
      { id: 'audit', label: 'Account Security', icon: ShieldCheck },
    ],
  },
  {
    title: 'Facebook',
    items: [
      { id: 'friends', label: 'Friends', icon: Users },
      { id: 'pages', label: 'Liked Pages', icon: ThumbsUp },
      { id: 'posts', label: 'My Posts', icon: FileText },
      { id: 'groups', label: 'Joined Groups', icon: UsersRound },
      { id: 'managed', label: 'Managed Groups', icon: ShieldAlert },
      { id: 'comments', label: 'Comments Scanner', icon: MessageSquareText },
      { id: 'blocklist', label: 'Manage Block List', icon: UserMinus, badge: 'Free' },
      { id: 'saved', label: 'Facebook Saved Items', icon: Bookmark, badge: 'Free' },
      { id: 'fbid', label: 'Get Facebook ID', icon: Hash, badge: 'Free' },
      { id: 'globalban', label: 'Global Ban', icon: Globe, badge: 'Free' },
    ],
  },
  {
    title: 'Instagram & Zalo',
    items: [
      { id: 'ig_following', label: 'Instagram Following', icon: UserCheck },
      { id: 'video_dl', label: 'Video Downloader', icon: Video },
      { id: 'social', label: 'Zalo & Privacy', icon: EyeOff },
    ],
  },
  {
    title: 'Suite & Bảo mật',
    items: [
      { id: 'backup', label: 'Backup Tool', icon: Archive },
      { id: 'threat', label: 'Chống lừa đảo & API', icon: Shield },
      { id: 'blocker', label: 'Chặn Web & Focus', icon: Ban },
      { id: 'browser', label: 'Browser Tools', icon: Puzzle },
      { id: 'logs', label: 'Nhật ký & Báo cáo', icon: ScrollText },
    ],
  },
];

const ALL_NAV_ITEMS = NAV_SECTIONS.flatMap((s) => s.items.map((item) => ({ ...item, group: s.title ?? 'Chung' })));

const QUICK_FREE_TOOLS = [
  { id: 'sec_checklist', label: 'Security Checklist', jumpTab: 'audit' },
  { id: 'gmail_dot', label: 'Gmail Dot Trick' },
  { id: 'qr_gen', label: 'QR Code Generator' },
  { id: 'my_ip', label: 'What is my IP?' },
  { id: 'pw_gen', label: 'Password Generator' },
  { id: 'shot_beauty', label: 'Screenshot Beautifier' },
  { id: 'photo_booth', label: 'Photo Booth' },
];

type ToolIndexItem = { id: string; name: string; cat: string; desc: string; jumpTab?: string };

function DashboardApp() {
  const { settings, update, reload } = useSettings();
  const [tab, setTab] = React.useState('overview');
  const [freeToolId, setFreeToolId] = React.useState<string | undefined>(undefined);
  const [freeOpen, setFreeOpen] = React.useState(true);
  const [paletteOpen, setPaletteOpen] = React.useState(false);
  const [paletteQuery, setPaletteQuery] = React.useState('');
  const [toolIndex, setToolIndex] = React.useState<ToolIndexItem[]>([]);
  const [sessions, setSessions] = React.useState<SocialSessions | null>(null);
  const [loadingSessions, setLoadingSessions] = React.useState(false);
  const paletteInputRef = React.useRef<HTMLInputElement>(null);

  const refreshSessions = React.useCallback(async () => {
    setLoadingSessions(true);
    try {
      const res = await bg<SocialSessions>({ type: 'SOCIAL_GET_SESSIONS' });
      if (res?.facebook && res?.instagram) setSessions(res);
    } finally {
      setLoadingSessions(false);
    }
  }, []);

  React.useEffect(() => {
    void refreshSessions();
  }, [refreshSessions]);

  React.useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setPaletteOpen((v) => !v);
      } else if (e.key === 'Escape') {
        setPaletteOpen(false);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  React.useEffect(() => {
    if (!paletteOpen) return;
    setPaletteQuery('');
    requestAnimationFrame(() => paletteInputRef.current?.focus());
    if (toolIndex.length === 0) {
      void import('./freetools/FreeToolsHub.js').then((m) => setToolIndex(m.FREE_TOOL_INDEX));
    }
  }, [paletteOpen, toolIndex.length]);

  const navigate = (tabId: string, toolId?: string) => {
    setTab(tabId);
    setFreeToolId(toolId);
    setPaletteOpen(false);
  };

  if (!settings) {
    return <div className="min-h-screen flex items-center justify-center text-zinc-400 bg-[#09090b]">Đang tải ShieldVN Dashboard...</div>;
  }

  const q = paletteQuery.trim().toLowerCase();
  const matchedPages = ALL_NAV_ITEMS.filter((it) => !q || `${it.label} ${it.group} ${it.id}`.toLowerCase().includes(q));
  const matchedTools = (q ? toolIndex : toolIndex.slice(0, 8)).filter(
    (t) => !q || `${t.name} ${t.cat} ${t.desc}`.toLowerCase().includes(q),
  );

  return (
    <div className="min-h-screen flex bg-[#09090b] text-zinc-100">
      <aside className="w-64 shrink-0 border-r border-zinc-800/90 bg-[#111114] flex flex-col max-h-screen sticky top-0">
        {/* Brand */}
        <div className="flex items-center gap-2.5 px-4 py-3.5 border-b border-zinc-800/80">
          <div className="p-1.5 rounded-lg bg-emerald-500/15 text-emerald-400">
            <Shield className="w-5 h-5" />
          </div>
          <div>
            <div className="font-bold text-base leading-tight">ShieldVN</div>
            <div className="text-[11px] text-zinc-500">Premium Suite v1.0</div>
          </div>
        </div>

        {/* Search / Command Palette Trigger */}
        <div className="px-3 pt-3 pb-2">
          <button
            type="button"
            onClick={() => setPaletteOpen(true)}
            className="w-full flex items-center justify-between gap-2 px-3 py-1.5 rounded-lg bg-[#09090b] border border-zinc-800 hover:border-zinc-700 text-xs text-zinc-400 cursor-pointer transition"
          >
            <span className="flex items-center gap-2">
              <Search className="w-3.5 h-3.5" />
              Search...
            </span>
            <kbd className="px-1.5 py-0.5 text-[10px] rounded bg-zinc-900 border border-zinc-800 text-zinc-500">⌘K</kbd>
          </button>
        </div>

        {/* Navigation */}
        <nav className="flex-1 overflow-y-auto px-2.5 py-1 space-y-3">
          {NAV_SECTIONS.map((sec, idx) => (
            <div key={sec.title ?? idx} className="space-y-0.5">
              {sec.title && (
                <div className="px-2.5 pb-1 text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
                  {sec.title}
                </div>
              )}
              {sec.items.map((item) => {
                const Icon = item.icon;
                const active = tab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => navigate(item.id)}
                    className={`w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg text-[13px] font-medium text-left cursor-pointer transition ${
                      active
                        ? 'bg-emerald-500/12 text-emerald-300 border border-emerald-500/25'
                        : 'text-zinc-300 hover:bg-zinc-800/70 border border-transparent'
                    }`}
                  >
                    <span className="flex items-center gap-2.5 min-w-0">
                      <Icon className="w-4 h-4 shrink-0 opacity-85" />
                      <span className="truncate">{item.label}</span>
                    </span>
                    {item.badge && (
                      <span className="text-[10px] px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-400 shrink-0">
                        {item.badge}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          ))}

          {/* Collapsible Free Tools */}
          <div className="space-y-0.5 pt-1 border-t border-zinc-800/80">
            <button
              type="button"
              onClick={() => setFreeOpen((v) => !v)}
              className="w-full flex items-center justify-between px-2.5 py-1.5 text-[10px] font-semibold uppercase tracking-wider text-zinc-500 hover:text-zinc-300 cursor-pointer"
            >
              <span className="flex items-center gap-1.5">
                <Boxes className="w-3.5 h-3.5" />
                Free Tools (47)
              </span>
              {freeOpen ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
            </button>
            {freeOpen && (
              <div className="space-y-0.5 pl-2">
                {QUICK_FREE_TOOLS.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => (t.jumpTab ? navigate(t.jumpTab) : navigate('freetools', t.id))}
                    className={`w-full text-left px-2.5 py-1 rounded-md text-xs cursor-pointer transition ${
                      tab === 'freetools' && freeToolId === t.id
                        ? 'bg-emerald-500/12 text-emerald-300'
                        : 'text-zinc-400 hover:text-zinc-200 hover:bg-zinc-800/60'
                    }`}
                  >
                    {t.label}
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() => navigate('freetools')}
                  className={`w-full text-left px-2.5 py-1 rounded-md text-xs font-medium cursor-pointer transition ${
                    tab === 'freetools' && !freeToolId
                      ? 'text-emerald-300 bg-emerald-500/12'
                      : 'text-emerald-400/90 hover:text-emerald-300 hover:bg-zinc-800/60'
                  }`}
                >
                  Xem tất cả 47 công cụ →
                </button>
              </div>
            )}
          </div>
        </nav>

        {/* Live Connected Account Card */}
        <div className="p-3 border-t border-zinc-800/80 bg-[#0c0c0f]">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              {sessions?.facebook.avatar ? (
                <img src={sessions.facebook.avatar} alt="" className="w-8 h-8 rounded-full object-cover border border-zinc-700 shrink-0" referrerPolicy="no-referrer" />
              ) : (
                <div className="w-8 h-8 rounded-full bg-zinc-800 text-zinc-400 flex items-center justify-center text-xs font-bold shrink-0">
                  {sessions?.facebook.loggedIn ? 'FB' : 'G'}
                </div>
              )}
              <div className="min-w-0">
                <div className="text-xs font-semibold text-zinc-200 truncate">
                  {sessions?.facebook.loggedIn ? sessions.facebook.name || 'Facebook User' : 'Chưa đăng nhập'}
                </div>
                <div className="text-[10px] text-zinc-500 truncate font-mono">
                  {sessions?.facebook.loggedIn ? `FB: ${sessions.facebook.uid}` : (
                    <a href="https://www.facebook.com" target="_blank" rel="noreferrer" className="text-emerald-400 hover:underline">
                      Mở facebook.com
                    </a>
                  )}
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={() => void refreshSessions()}
              title="Làm mới phiên Facebook & Instagram"
              className="p-1.5 rounded-md text-zinc-400 hover:text-zinc-100 hover:bg-zinc-800 cursor-pointer shrink-0"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loadingSessions ? 'animate-spin' : ''}`} />
            </button>
          </div>
          {sessions && (
            <div className="mt-2 pt-2 border-t border-zinc-800/70 flex items-center justify-between text-[10px]">
              <span className="flex items-center gap-1.5 text-zinc-400 truncate">
                <span className={`w-1.5 h-1.5 rounded-full ${sessions.instagram.loggedIn ? 'bg-emerald-400' : 'bg-zinc-600'}`} />
                {sessions.instagram.loggedIn ? `IG: @${sessions.instagram.username}` : 'IG: Chưa kết nối'}
              </span>
              {!sessions.instagram.loggedIn && (
                <a href="https://www.instagram.com" target="_blank" rel="noreferrer" className="text-emerald-400 hover:underline shrink-0">
                  Đăng nhập
                </a>
              )}
            </div>
          )}
        </div>
      </aside>

      <main className="flex-1 p-6 max-w-6xl overflow-y-auto">
        <React.Suspense fallback={<div className="text-sm text-zinc-400">Đang tải module...</div>}>
          {tab === 'overview' && (
            <OverviewTab
              settings={settings}
              update={update}
              onNavigate={(id) => navigate(id)}
              sessions={sessions}
              onRefreshSessions={() => void refreshSessions()}
            />
          )}
          {tab === 'audit' && <AuditMiniToolsTab settings={settings} update={update} />}
          {tab === 'friends' && <FriendsPage settings={settings} />}
          {tab === 'pages' && <LikedPagesPage settings={settings} />}
          {tab === 'posts' && <MyPostsPage settings={settings} />}
          {tab === 'groups' && <JoinedGroupsPage settings={settings} />}
          {tab === 'managed' && <ManagedGroupsPage settings={settings} />}
          {tab === 'comments' && <CommentsScannerPage settings={settings} />}
          {tab === 'blocklist' && <BlockListPage settings={settings} />}
          {tab === 'saved' && <SavedItemsPage settings={settings} />}
          {tab === 'fbid' && <GetFacebookIdPage />}
          {tab === 'globalban' && <GlobalBanPage settings={settings} />}
          {tab === 'ig_following' && <InstagramFollowingPage settings={settings} />}
          {tab === 'video_dl' && <VideoDownloaderPage />}
          {tab === 'social' && <SocialPrivacyTab settings={settings} update={update} />}
          {tab === 'backup' && <BackupToolPage settings={settings} update={update} reload={reload} />}
          {tab === 'threat' && <ThreatApisTab settings={settings} update={update} />}
          {tab === 'blocker' && <BlockerFocusTab settings={settings} update={update} />}
          {tab === 'browser' && <BrowserToolsTab settings={settings} update={update} />}
          {tab === 'logs' && <ActivityLogsTab settings={settings} update={update} />}
          {tab === 'freetools' && <FreeToolsHub onNavigateTab={(id) => navigate(id)} initialToolId={freeToolId} />}
        </React.Suspense>
      </main>

      {/* Command Palette Modal (⌘K / Ctrl+K) */}
      {paletteOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-start justify-center pt-20 p-4"
          onClick={() => setPaletteOpen(false)}
        >
          <div
            className="w-full max-w-lg rounded-xl bg-[#111114] border border-zinc-700 shadow-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center gap-2.5 px-3.5 py-2.5 border-b border-zinc-800">
              <Search className="w-4 h-4 text-zinc-400 shrink-0" />
              <input
                ref={paletteInputRef}
                value={paletteQuery}
                onChange={(e) => setPaletteQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    const firstPage = matchedPages[0];
                    const firstTool = matchedTools[0];
                    if (firstPage) navigate(firstPage.id);
                    else if (firstTool) navigate(firstTool.jumpTab ?? 'freetools', firstTool.jumpTab ? undefined : firstTool.id);
                  }
                }}
                placeholder="Tìm trang hoặc 47 Free Tools..."
                className="flex-1 bg-transparent text-sm text-zinc-100 outline-none placeholder:text-zinc-500"
              />
              <button type="button" onClick={() => setPaletteOpen(false)} className="text-zinc-500 hover:text-zinc-300 cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="max-h-80 overflow-y-auto p-2 space-y-2">
              {matchedPages.length > 0 && (
                <div>
                  <div className="px-2 py-1 text-[10px] uppercase tracking-wider text-zinc-500 font-semibold">Trang</div>
                  {matchedPages.map((it) => {
                    const Icon = it.icon;
                    return (
                      <button
                        key={it.id}
                        type="button"
                        onClick={() => navigate(it.id)}
                        className="w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg text-xs text-zinc-200 hover:bg-zinc-800 cursor-pointer"
                      >
                        <span className="flex items-center gap-2">
                          <Icon className="w-3.5 h-3.5 text-emerald-400" />
                          {it.label}
                        </span>
                        <span className="text-[10px] text-zinc-500">{it.group}</span>
                      </button>
                    );
                  })}
                </div>
              )}
              {matchedTools.length > 0 && (
                <div>
                  <div className="px-2 py-1 text-[10px] uppercase tracking-wider text-zinc-500 font-semibold">
                    Free Tools ({toolIndex.length || 47})
                  </div>
                  {matchedTools.map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => (t.jumpTab ? navigate(t.jumpTab) : navigate('freetools', t.id))}
                      className="w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg text-xs text-zinc-200 hover:bg-zinc-800 cursor-pointer text-left"
                    >
                      <span className="truncate">{t.name}</span>
                      <span className="text-[10px] text-zinc-500 shrink-0">{t.cat}</span>
                    </button>
                  ))}
                </div>
              )}
              {matchedPages.length === 0 && matchedTools.length === 0 && (
                <div className="px-3 py-6 text-center text-xs text-zinc-500">Không tìm thấy kết quả cho &ldquo;{paletteQuery}&rdquo;</div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

createRoot(document.getElementById('root')!).render(<DashboardApp />);
