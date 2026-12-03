import React, { useEffect, useMemo, useRef, useState } from 'react';

export interface MobileNavItem {
  id: string;
  label: string;
  icon: string;
  badge?: number;
  keyHint?: string;
}

export interface MobileSearchResultItem {
  title: string;
  module: string;
  tab: string;
  subTab?: string;
}

export interface MobileTabletNavProps {
  navItems: MobileNavItem[];
  hiddenSidebarIds: string[];
  activeTab: string;
  onSelectTab: (tabId: string) => void;
  onSelectTodaySubTab?: (subTab: 'workbench' | 'executive') => void;
  profile: {
    name: string;
    title: string;
    semester: string;
    theme?: string;
    xp?: number;
    soundEnabled?: boolean;
  };
  telemetry: {
    level: number;
    xpProgress: number;
    pendingMissions: number;
    avgAttendance: number;
  };
  isAudioPlaying: boolean;
  audioTrack: string;
  onToggleAudio: () => void;
  onSelectAudioTrack: (track: 'pink' | 'brown' | 'white' | 'binaural') => void;
  onToggleTheme: (theme: 'obsidian' | 'paper') => void;
  onOpenProfileModal: () => void;
  onOpenCommandPalette: () => void;
  onOpenResetModal: () => void;
  onShowAllModules: () => void;
  searchQuery: string;
  onChangeSearchQuery: (q: string) => void;
  searchResults: MobileSearchResultItem[];
  onQuickCreateMission: (title: string, dueDate?: string) => void;
  onQuickCreateCourse: (title: string, code?: string) => void;
  onQuickCreateRevisionTopic: (title: string) => void;
  onQuickCreateDayflowInbox: (title: string) => void;
  onQuickStartFocus: (minutes: number) => void;
  renderIcon: (name: string, size?: number) => React.ReactNode;
  getTodayKey: () => string;
  onPlayClick?: (pitch?: number, durationMs?: number) => void;
  onNotify?: (message: string, type?: 'ok' | 'err') => void;
}

export interface AssistantAction {
  type: 'tab' | 'focus' | 'theme' | 'audio' | 'mission' | 'search';
  label: string;
  payload?: string | number;
}

const COMPACT_LABELS: Record<string, string> = {
  dashboard: 'Today',
  dayflow: 'Dayflow',
  academy: 'Academy',
  'study-vault': 'Vault',
  missions: 'Missions',
  focus: 'Focus',
  innovation: 'Canvas',
  'life-audit': 'Life',
  settings: 'Settings',
};

const AUDIO_TRACK_OPTIONS: Array<{ id: 'pink' | 'brown' | 'white' | 'binaural'; label: string }> = [
  { id: 'pink', label: 'Pink' },
  { id: 'brown', label: 'Brown' },
  { id: 'white', label: 'White' },
  { id: 'binaural', label: '40Hz' },
];

export function resolveAssistantIntent(rawInput: string): AssistantAction[] {
  const q = rawInput.trim().toLowerCase();
  if (!q) return [];

  const actions: AssistantAction[] = [];

  const tabAliases: Array<{ keys: string[]; tab: string; label: string }> = [
    { keys: ['today', 'home', 'dashboard', 'kpi'], tab: 'dashboard', label: 'Go to Today Dashboard' },
    { keys: ['dayflow', 'schedule', 'timetable', 'calendar', 'exam'], tab: 'dayflow', label: 'Open Dayflow Planner' },
    { keys: ['academy', 'course', 'attendance', 'subject'], tab: 'academy', label: 'Open Academy Matrix' },
    { keys: ['vault', 'study', 'revision', '1-3-7', 'notes'], tab: 'study-vault', label: 'Open Study Vault' },
    { keys: ['mission', 'task', 'todo', 'kanban'], tab: 'missions', label: 'Open Mission Control' },
    { keys: ['focus', 'pomodoro', 'blockit', 'timer'], tab: 'focus', label: 'Open Focus & Blockit Lock' },
    { keys: ['canvas', 'innovation', 'idea', 'wireframe'], tab: 'innovation', label: 'Open Innovation Canvas' },
    { keys: ['life', 'wheel', 'weeks', 'memento'], tab: 'life-audit', label: 'Open Life Wheel & Weeks' },
    { keys: ['setting', 'core', 'backup', 'json', 'pin', 'theme'], tab: 'settings', label: 'Open System Core Settings' },
  ];

  for (const item of tabAliases) {
    if (item.keys.some((k) => q.includes(k))) {
      actions.push({ type: 'tab', label: item.label, payload: item.tab });
      break;
    }
  }

  const focusMatch = q.match(/focus\s*(\d{1,3})|(\d{1,3})\s*m(?:in)?\s*focus|timer\s*(\d{1,3})/);
  if (focusMatch) {
    const mins = Number(focusMatch[1] || focusMatch[2] || focusMatch[3] || 25);
    const clamped = Math.max(5, Math.min(180, mins));
    actions.push({ type: 'focus', label: `Start ${clamped}m Deep Work Sprint`, payload: clamped });
  }

  if (q.includes('paper') || q.includes('light')) {
    actions.push({ type: 'theme', label: 'Switch to Editorial Paper Theme', payload: 'paper' });
  } else if (q.includes('obsidian') || q.includes('dark')) {
    actions.push({ type: 'theme', label: 'Switch to Obsidian Precision Theme', payload: 'obsidian' });
  }

  if (q.includes('pink')) actions.push({ type: 'audio', label: 'Play Pink Noise Focus Audio', payload: 'pink' });
  else if (q.includes('brown')) actions.push({ type: 'audio', label: 'Play Brown Noise Focus Audio', payload: 'brown' });
  else if (q.includes('white')) actions.push({ type: 'audio', label: 'Play White Noise Focus Audio', payload: 'white' });
  else if (q.includes('40hz') || q.includes('binaural')) {
    actions.push({ type: 'audio', label: 'Play 40Hz Binaural Audio', payload: 'binaural' });
  }

  actions.push({
    type: 'mission',
    label: `Create Mission: "${rawInput.trim()}"`,
    payload: rawInput.trim(),
  });

  return actions;
}

export const MobileTabletNav: React.FC<MobileTabletNavProps> = ({
  navItems,
  hiddenSidebarIds,
  activeTab,
  onSelectTab,
  onSelectTodaySubTab,
  profile,
  telemetry,
  isAudioPlaying,
  audioTrack,
  onToggleAudio,
  onSelectAudioTrack,
  onToggleTheme,
  onOpenProfileModal,
  onOpenCommandPalette,
  onOpenResetModal,
  onShowAllModules,
  searchQuery,
  onChangeSearchQuery,
  searchResults,
  onQuickCreateMission,
  onQuickCreateCourse,
  onQuickCreateRevisionTopic,
  onQuickCreateDayflowInbox,
  onQuickStartFocus,
  renderIcon,
  getTodayKey,
  onPlayClick,
  onNotify,
}) => {
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [assistantOpen, setAssistantOpen] = useState(false);
  const [createOpen, setCreateOpen] = useState(false);
  const [assistantInput, setAssistantInput] = useState('');
  const [createType, setCreateType] = useState<'mission' | 'dayflow' | 'revision' | 'course'>('mission');
  const [createTitle, setCreateTitle] = useState('');
  const [createMeta, setCreateMeta] = useState('');
  const [keyboardOpen, setKeyboardOpen] = useState(false);

  const dropdownRef = useRef<HTMLDivElement | null>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const bottomBarRef = useRef<HTMLDivElement | null>(null);
  const assistantInputRef = useRef<HTMLInputElement | null>(null);
  const activePillRef = useRef<HTMLButtonElement | null>(null);

  const visibleNavItems = useMemo(
    () => navItems.filter((item) => item.id !== 'settings' && !hiddenSidebarIds.includes(item.id)),
    [navItems, hiddenSidebarIds]
  );

  // Keep the active pill smoothly centered in the horizontal mobile pill strip
  useEffect(() => {
    if (activePillRef.current && typeof activePillRef.current.scrollIntoView === 'function') {
      activePillRef.current.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
    }
  }, [activeTab]);

  // Dismiss dropdown / sheets on outside tap or Escape
  useEffect(() => {
    const onPointerDown = (e: MouseEvent | TouchEvent) => {
      const target = e.target as Node | null;
      if (!target) return;

      if (
        dropdownOpen &&
        dropdownRef.current &&
        !dropdownRef.current.contains(target) &&
        triggerRef.current &&
        !triggerRef.current.contains(target)
      ) {
        setDropdownOpen(false);
      }

      if ((assistantOpen || createOpen) && bottomBarRef.current && !bottomBarRef.current.contains(target)) {
        setAssistantOpen(false);
        setCreateOpen(false);
      }
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setDropdownOpen(false);
        setAssistantOpen(false);
        setCreateOpen(false);
      }
    };

    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('touchstart', onPointerDown, { passive: true });
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('touchstart', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [dropdownOpen, assistantOpen, createOpen]);

  // Hide fixed bottom action bar when virtual keyboard opens for an in-page form field
  useEffect(() => {
    const checkViewportAndFocus = () => {
      const activeEl = document.activeElement as HTMLElement | null;
      const inBottomBar = Boolean(activeEl && bottomBarRef.current && bottomBarRef.current.contains(activeEl));
      const isEditable = Boolean(
        activeEl &&
          !inBottomBar &&
          (activeEl.tagName === 'INPUT' ||
            activeEl.tagName === 'TEXTAREA' ||
            activeEl.tagName === 'SELECT' ||
            activeEl.isContentEditable)
      );
      const vv = window.visualViewport;
      const shrunkByKeyboard = Boolean(vv && window.innerHeight - vv.height > 140 && !inBottomBar);
      setKeyboardOpen(isEditable || shrunkByKeyboard);
    };

    const vv = window.visualViewport;
    window.addEventListener('focusin', checkViewportAndFocus);
    window.addEventListener('focusout', checkViewportAndFocus);
    vv?.addEventListener('resize', checkViewportAndFocus);
    return () => {
      window.removeEventListener('focusin', checkViewportAndFocus);
      window.removeEventListener('focusout', checkViewportAndFocus);
      vv?.removeEventListener('resize', checkViewportAndFocus);
    };
  }, []);

  const handleSelectNav = (tabId: string) => {
    onPlayClick?.(680, 10);
    onSelectTab(tabId);
    setDropdownOpen(false);
    setAssistantOpen(false);
    setCreateOpen(false);
  };

  const assistantActions = useMemo(() => resolveAssistantIntent(assistantInput), [assistantInput]);

  const executeAssistantAction = (action: AssistantAction) => {
    onPlayClick?.(760, 12);
    if (action.type === 'tab' && typeof action.payload === 'string') {
      onSelectTab(action.payload);
    } else if (action.type === 'focus' && typeof action.payload === 'number') {
      onQuickStartFocus(action.payload);
    } else if (action.type === 'theme' && (action.payload === 'paper' || action.payload === 'obsidian')) {
      onToggleTheme(action.payload);
      onNotify?.(`Switched theme to ${action.payload === 'paper' ? 'Editorial Paper' : 'Obsidian Precision'}`);
    } else if (
      action.type === 'audio' &&
      (action.payload === 'pink' || action.payload === 'brown' || action.payload === 'white' || action.payload === 'binaural')
    ) {
      onSelectAudioTrack(action.payload);
    } else if (action.type === 'mission' && typeof action.payload === 'string') {
      onQuickCreateMission(action.payload, getTodayKey());
    }
    setAssistantInput('');
    onChangeSearchQuery('');
    setAssistantOpen(false);
  };

  const handleAssistantSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!assistantInput.trim()) {
      setAssistantOpen(false);
      onOpenCommandPalette();
      return;
    }
    if (searchResults.length > 0 && assistantActions[0]?.type === 'mission') {
      const first = searchResults[0];
      if (first.tab === 'dashboard' && first.subTab) onSelectTodaySubTab?.(first.subTab as 'workbench' | 'executive');
      onSelectTab(first.tab);
      setAssistantInput('');
      onChangeSearchQuery('');
      setAssistantOpen(false);
      return;
    }
    if (assistantActions.length > 0) {
      executeAssistantAction(assistantActions[0]);
    }
  };

  const handleQuickCreateSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanTitle = createTitle.trim();
    if (!cleanTitle) return;
    onPlayClick?.(880, 12);
    if (createType === 'mission') {
      onQuickCreateMission(cleanTitle, createMeta.trim() || getTodayKey());
    } else if (createType === 'dayflow') {
      onQuickCreateDayflowInbox(cleanTitle);
    } else if (createType === 'revision') {
      onQuickCreateRevisionTopic(cleanTitle);
    } else if (createType === 'course') {
      onQuickCreateCourse(cleanTitle, createMeta.trim() || 'CS-101');
    }
    setCreateTitle('');
    setCreateMeta('');
    setCreateOpen(false);
  };

  const activeTheme = profile.theme === 'paper' ? 'paper' : 'obsidian';
  const activeModuleItem = navItems.find((n) => n.id === activeTab) || navItems[0];

  return (
    <>
      {/* 1. REUSABLE NOTION-INSPIRED TOP NAVIGATION (Mobile & Tablet ONLY: < 1024px) */}
      <header
        className="lg:hidden fixed top-0 inset-x-0 z-40 border-b backdrop-blur-xl transition-colors"
        style={{
          backgroundColor: 'color-mix(in srgb, var(--bg-surface) 88%, transparent)',
          borderColor: 'var(--border-hairline)',
          paddingTop: 'env(safe-area-inset-top)',
        }}
        data-testid="mobile-tablet-top-nav"
      >
        <div className="max-w-5xl mx-auto px-2.5 sm:px-4 md:px-6 h-14 flex items-center justify-between gap-2">
          {/* Left: Workspace / Profile Button */}
          <button
            ref={triggerRef}
            type="button"
            onClick={() => {
              onPlayClick?.(720, 10);
              setDropdownOpen((o) => !o);
              setAssistantOpen(false);
              setCreateOpen(false);
            }}
            aria-expanded={dropdownOpen}
            aria-haspopup="menu"
            aria-label="Workspace and profile menu"
            data-testid="workspace-dropdown-trigger"
            className="h-9 pl-1.5 pr-2.5 rounded-full border inline-flex items-center gap-2 shrink-0 transition-all active:scale-95 cursor-pointer"
            style={{
              backgroundColor: dropdownOpen ? 'var(--bg-active)' : 'var(--bg-elevated)',
              borderColor: dropdownOpen ? 'var(--accent-border)' : 'var(--border-elevated)',
              color: 'var(--ink-primary)',
            }}
          >
            <img
              src="./icon-192.png?v=2.4.0"
              alt="FLUX"
              className="w-6 h-6 rounded-full object-cover shrink-0"
            />
            <span className="hidden min-[380px]:inline font-sans text-xs font-semibold tracking-tight max-w-[84px] md:max-w-[140px] truncate">
              {profile.name || 'FLUX OS'}
            </span>
            <span
              className={`inline-block transition-transform duration-200 ${dropdownOpen ? 'rotate-180' : ''}`}
              style={{ color: 'var(--ink-muted)' }}
              aria-hidden="true"
            >
              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <polyline points="6 9 12 15 18 9" />
              </svg>
            </span>
          </button>

          {/* Center: Rounded Pill-Shaped Section Buttons (Scrollable on Phones, Balanced Dock on Tablet) */}
          <nav
            aria-label="Primary mobile and tablet sections"
            className="flex-1 min-w-0 flex items-center gap-1.5 overflow-x-auto no-scrollbar py-1 px-0.5 md:justify-center"
          >
            {visibleNavItems.map((item) => {
              const isActive = activeTab === item.id;
              const shortLabel = COMPACT_LABELS[item.id] || item.label;
              return (
                <button
                  key={item.id}
                  ref={isActive ? activePillRef : undefined}
                  type="button"
                  onClick={() => handleSelectNav(item.id)}
                  aria-current={isActive ? 'page' : undefined}
                  title={item.label}
                  className={`h-8 rounded-full px-2.5 md:px-3 border inline-flex items-center gap-1.5 shrink-0 text-[11px] font-medium transition-all duration-150 active:scale-95 cursor-pointer ${
                    isActive ? 'shadow-sm font-semibold' : ''
                  }`}
                  style={{
                    backgroundColor: isActive ? 'var(--accent)' : 'var(--bg-elevated)',
                    borderColor: isActive ? 'var(--accent)' : 'var(--border-hairline)',
                    color: isActive ? 'var(--accent-fg)' : 'var(--ink-secondary)',
                  }}
                >
                  <span className="shrink-0">{renderIcon(item.icon, 14)}</span>
                  <span className={`${isActive ? 'inline' : 'hidden sm:inline'} md:inline whitespace-nowrap`}>
                    {shortLabel}
                  </span>
                  {item.badge !== undefined && item.badge > 0 && (
                    <span
                      className="hidden md:inline-flex items-center justify-center px-1.5 py-0.2 rounded-full font-mono text-[9px] tabular-nums"
                      style={{
                        backgroundColor: isActive ? 'rgba(128,128,128,0.22)' : 'var(--bg-canvas)',
                        color: isActive ? 'var(--accent-fg)' : 'var(--ink-muted)',
                      }}
                    >
                      {item.badge}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>

          {/* Right: Tablet Expanded Quick Controls + Mobile Active Indicator / Audio Pill */}
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => {
                onPlayClick?.(640, 10);
                onToggleAudio();
              }}
              aria-pressed={isAudioPlaying}
              aria-label={isAudioPlaying ? 'Mute focus audio' : 'Play focus audio'}
              title={`Focus Audio: ${audioTrack.toUpperCase()} (${isAudioPlaying ? 'ON' : 'OFF'})`}
              className="h-8 w-8 md:w-auto md:px-2.5 rounded-full border inline-flex items-center justify-center gap-1.5 transition-all active:scale-95 cursor-pointer"
              style={{
                backgroundColor: isAudioPlaying ? 'var(--accent-subtle)' : 'var(--bg-elevated)',
                borderColor: isAudioPlaying ? 'var(--accent-border)' : 'var(--border-hairline)',
                color: isAudioPlaying ? 'var(--ink-primary)' : 'var(--ink-muted)',
              }}
            >
              {renderIcon(isAudioPlaying ? 'volume' : 'mute', 14)}
              <span className="hidden md:inline font-mono text-[10px] uppercase">
                {isAudioPlaying ? audioTrack : 'Audio'}
              </span>
            </button>

            <button
              type="button"
              onClick={() => handleSelectNav('settings')}
              aria-label="Open System Core Settings"
              title="Settings"
              className="hidden md:inline-flex h-8 w-8 rounded-full border items-center justify-center transition-all active:scale-95 cursor-pointer"
              style={{
                backgroundColor: activeTab === 'settings' ? 'var(--accent)' : 'var(--bg-elevated)',
                borderColor: activeTab === 'settings' ? 'var(--accent)' : 'var(--border-hairline)',
                color: activeTab === 'settings' ? 'var(--accent-fg)' : 'var(--ink-secondary)',
              }}
            >
              {renderIcon('settings', 14)}
            </button>
          </div>
        </div>
      </header>

      {/* 2. WORKSPACE / PROFILE DROPDOWN (Floating directly below top nav, zero layout shift) */}
      {dropdownOpen && (
        <div
          className="lg:hidden fixed inset-0 z-50 bg-black/45 backdrop-blur-[2px]"
          style={{ paddingTop: 'calc(3.75rem + env(safe-area-inset-top))' }}
          aria-hidden="true"
        >
          <div
            ref={dropdownRef}
            role="menu"
            data-testid="workspace-dropdown-menu"
            className="mx-2.5 sm:mx-4 md:ml-6 md:mr-auto w-auto md:w-[min(560px,calc(100vw-3rem))] max-h-[calc(100dvh-6.25rem)] overflow-y-auto overscroll-contain rounded-2xl border shadow-2xl p-3.5 sm:p-4 space-y-4 animate-dropdown-in"
            style={{
              backgroundColor: 'var(--bg-surface)',
              borderColor: 'var(--border-elevated)',
            }}
          >
            {/* Account & Operator Profile Header + Mobile/Tablet Settings Controls */}
            <div
              className="rounded-xl border p-3.5 space-y-3"
              style={{ backgroundColor: 'var(--bg-canvas)', borderColor: 'var(--border-hairline)' }}
            >
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-2.5 min-w-0">
                  <img
                    src="./icon-192.png?v=2.4.0"
                    alt="FLUX"
                    className="w-9 h-9 rounded-xl object-cover shrink-0 border"
                    style={{ borderColor: 'var(--border-elevated)' }}
                  />
                  <div className="min-w-0">
                    <div className="text-sm font-semibold truncate" style={{ color: 'var(--ink-primary)' }}>
                      {profile.name || 'Operator'}
                    </div>
                    <div className="font-mono text-[10px] truncate" style={{ color: 'var(--ink-muted)' }}>
                      {profile.title} &bull; {profile.semester}
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setDropdownOpen(false);
                    onOpenProfileModal();
                  }}
                  className="arch-btn-ghost px-2.5 py-1.5 rounded-lg text-[11px] font-mono shrink-0 inline-flex items-center gap-1"
                >
                  {renderIcon('user', 12)}
                  <span>Profile</span>
                </button>
              </div>

              {/* Operator Level & XP Progress */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-[10px] font-mono tabular-nums">
                  <span style={{ color: 'var(--ink-muted)' }}>
                    FLUX OS &bull; LVL {telemetry.level}
                  </span>
                  <span style={{ color: 'var(--ink-primary)' }}>
                    {telemetry.xpProgress}% TO NEXT LVL
                  </span>
                </div>
                <div className="w-full h-1.5 rounded-full overflow-hidden" style={{ backgroundColor: 'var(--bg-elevated)' }}>
                  <div
                    className="h-full transition-all duration-300"
                    style={{ width: `${telemetry.xpProgress}%`, backgroundColor: 'var(--accent)' }}
                  />
                </div>
              </div>

              {/* Account / Settings Controls inside Profile (Mobile & Tablet) */}
              <div className="pt-2 border-t grid grid-cols-1 sm:grid-cols-2 gap-2" style={{ borderColor: 'var(--border-hairline)' }}>
                <div className="flex items-center justify-between gap-2 rounded-lg border px-2.5 py-1.5" style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-hairline)' }}>
                  <span className="font-mono text-[10px] uppercase" style={{ color: 'var(--ink-muted)' }}>Theme</span>
                  <div className="flex gap-1">
                    {(['obsidian', 'paper'] as const).map((t) => (
                      <button
                        key={t}
                        type="button"
                        onClick={() => {
                          onPlayClick?.(660, 10);
                          onToggleTheme(t);
                        }}
                        className={`px-2 py-0.5 rounded text-[10px] font-mono capitalize ${
                          activeTheme === t ? 'arch-btn-primary' : 'arch-btn-ghost border-transparent'
                        }`}
                      >
                        {t}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="flex items-center justify-between gap-2 rounded-lg border px-2.5 py-1.5" style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-hairline)' }}>
                  <span className="font-mono text-[10px] uppercase" style={{ color: 'var(--ink-muted)' }}>Audio</span>
                  <div className="flex items-center gap-1">
                    {AUDIO_TRACK_OPTIONS.map((ch) => (
                      <button
                        key={ch.id}
                        type="button"
                        onClick={() => {
                          onPlayClick?.(720, 10);
                          onSelectAudioTrack(ch.id);
                        }}
                        className={`px-1.5 py-0.5 rounded text-[10px] font-mono ${
                          audioTrack === ch.id && isAudioPlaying ? 'arch-btn-primary' : 'arch-btn-ghost border-transparent'
                        }`}
                      >
                        {ch.label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 pt-0.5">
                <button
                  type="button"
                  onClick={() => handleSelectNav('settings')}
                  className={`flex-1 min-w-[140px] py-2 px-3 rounded-xl text-xs font-mono inline-flex items-center justify-center gap-2 border ${
                    activeTab === 'settings' ? 'arch-btn-primary' : 'arch-btn-ghost'
                  }`}
                >
                  {renderIcon('settings', 14)}
                  <span>System Core &amp; Backups</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setDropdownOpen(false);
                    onOpenResetModal();
                  }}
                  className="py-2 px-3 rounded-xl text-xs font-mono inline-flex items-center gap-1.5 arch-btn-ghost"
                  style={{ color: 'var(--status-err)' }}
                  title="Factory Reset / Wipe Local Data"
                >
                  {renderIcon('trash', 13)}
                  <span>Bin / Wipe</span>
                </button>
              </div>
            </div>

            {/* Modules Switcher inside Dropdown */}
            <div className="space-y-2">
              <div className="flex items-center justify-between px-1">
                <span className="font-mono text-[10px] uppercase tracking-wider" style={{ color: 'var(--ink-muted)' }}>
                  WORKSPACE MODULES ({visibleNavItems.length})
                </span>
                {hiddenSidebarIds.length > 0 && (
                  <button
                    type="button"
                    onClick={onShowAllModules}
                    className="font-mono text-[10px] underline"
                    style={{ color: 'var(--ink-secondary)' }}
                  >
                    Restore hidden ({hiddenSidebarIds.length})
                  </button>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                {visibleNavItems.map((item) => {
                  const isActive = activeTab === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => handleSelectNav(item.id)}
                      className={`w-full px-3 py-2.5 rounded-xl border text-left flex items-center justify-between gap-2 transition active:scale-[0.99] cursor-pointer ${
                        isActive ? 'arch-nav-active' : 'arch-btn-ghost'
                      }`}
                    >
                      <span className="flex items-center gap-2.5 min-w-0">
                        {renderIcon(item.icon, 15)}
                        <span className="text-xs font-medium truncate">{item.label}</span>
                      </span>
                      <span className="flex items-center gap-1.5 shrink-0">
                        {item.badge !== undefined && item.badge > 0 && (
                          <span
                            className="px-1.5 py-0.2 rounded-full font-mono text-[10px] tabular-nums border"
                            style={{
                              backgroundColor: 'var(--bg-canvas)',
                              borderColor: 'var(--border-hairline)',
                              color: 'var(--ink-secondary)',
                            }}
                          >
                            {item.badge}
                          </span>
                        )}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Quick Help / Shortcuts Summary */}
            <div
              className="flex flex-wrap items-center justify-between gap-2 px-2 py-2 rounded-xl border font-mono text-[10px]"
              style={{ backgroundColor: 'var(--bg-canvas)', borderColor: 'var(--border-hairline)', color: 'var(--ink-muted)' }}
            >
              <span>ACTIVE: {activeModuleItem?.label?.toUpperCase()}</span>
              <span>LOCAL-FIRST &bull; ZERO CLOUD</span>
            </div>
          </div>
        </div>
      )}

      {/* 3. FIXED BOTTOM ACTION BAR (Mobile & Tablet ONLY: < 1024px) */}
      {!keyboardOpen && (
        <div
          ref={bottomBarRef}
          className="lg:hidden fixed bottom-0 inset-x-0 z-40 pointer-events-none px-2.5 sm:px-4 md:px-6"
          style={{ paddingBottom: 'max(0.5rem, env(safe-area-inset-bottom))' }}
          data-testid="mobile-bottom-action-bar"
        >
          <div className="max-w-2xl mx-auto space-y-2 pointer-events-auto">
            {/* Upward Live Assistant & Quick Search Popover */}
            {assistantOpen && (
              <div
                className="rounded-2xl border shadow-2xl p-3 space-y-2.5 max-h-[55dvh] overflow-y-auto animate-sheet-up"
                style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-elevated)' }}
                data-testid="mobile-assistant-sheet"
              >
                <div className="flex items-center justify-between">
                  <span className="font-mono text-[10px] uppercase tracking-wider" style={{ color: 'var(--ink-muted)' }}>
                    FLUX COMMAND ASSISTANT
                  </span>
                  <button
                    type="button"
                    onClick={() => setAssistantOpen(false)}
                    className="arch-btn-ghost px-2 py-0.5 rounded text-[10px] font-mono"
                  >
                    Close
                  </button>
                </div>

                {assistantInput.trim() ? (
                  <div className="space-y-1.5">
                    {assistantActions.map((act, idx) => (
                      <button
                        key={`${act.type}-${idx}`}
                        type="button"
                        onClick={() => executeAssistantAction(act)}
                        className="w-full px-3 py-2 rounded-xl arch-btn-ghost flex items-center justify-between gap-2 text-xs text-left"
                      >
                        <span className="truncate font-medium">{act.label}</span>
                        <span className="font-mono text-[10px] uppercase shrink-0" style={{ color: 'var(--ink-muted)' }}>
                          {act.type}
                        </span>
                      </button>
                    ))}
                    {searchResults.slice(0, 4).map((r, idx) => (
                      <button
                        key={`sr-${idx}`}
                        type="button"
                        onClick={() => {
                          if (r.tab === 'dashboard' && r.subTab) {
                            onSelectTodaySubTab?.(r.subTab as 'workbench' | 'executive');
                          }
                          handleSelectNav(r.tab);
                          setAssistantInput('');
                          onChangeSearchQuery('');
                        }}
                        className="w-full px-3 py-2 rounded-xl arch-btn-ghost flex items-center justify-between gap-2 text-xs font-mono text-left"
                      >
                        <span className="truncate">{r.title}</span>
                        <span className="text-[10px] shrink-0" style={{ color: 'var(--ink-muted)' }}>{r.module}</span>
                      </button>
                    ))}
                  </div>
                ) : (
                  <div className="flex flex-wrap gap-1.5">
                    {[
                      { label: 'Focus 25m', action: () => { onQuickStartFocus(25); setAssistantOpen(false); } },
                      { label: 'Dayflow', action: () => handleSelectNav('dayflow') },
                      { label: 'Study Vault', action: () => handleSelectNav('study-vault') },
                      { label: 'Toggle Theme', action: () => { onToggleTheme(activeTheme === 'paper' ? 'obsidian' : 'paper'); setAssistantOpen(false); } },
                      { label: 'Command Palette', action: () => { setAssistantOpen(false); onOpenCommandPalette(); } },
                    ].map((chip) => (
                      <button
                        key={chip.label}
                        type="button"
                        onClick={chip.action}
                        className="arch-btn-ghost px-3 py-1.5 rounded-full text-[11px] font-mono"
                      >
                        {chip.label}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* Upward Quick Create Sheet */}
            {createOpen && (
              <form
                onSubmit={handleQuickCreateSubmit}
                className="rounded-2xl border shadow-2xl p-3.5 space-y-2.5 animate-sheet-up"
                style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-elevated)' }}
                data-testid="mobile-create-sheet"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-[10px] uppercase tracking-wider" style={{ color: 'var(--ink-muted)' }}>
                    QUICK CREATE IN FLUX
                  </span>
                  <button
                    type="button"
                    onClick={() => setCreateOpen(false)}
                    className="arch-btn-ghost px-2 py-0.5 rounded text-[10px] font-mono"
                  >
                    Close
                  </button>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                  {[
                    { id: 'mission' as const, label: 'Mission' },
                    { id: 'dayflow' as const, label: 'Dayflow' },
                    { id: 'revision' as const, label: '1-3-7 Topic' },
                    { id: 'course' as const, label: 'Course' },
                  ].map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setCreateType(opt.id)}
                      className={`py-1.5 px-2 rounded-lg text-[11px] font-mono border ${
                        createType === opt.id ? 'arch-btn-primary' : 'arch-btn-ghost'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>

                <div className="flex flex-col sm:flex-row gap-2">
                  <input
                    autoFocus
                    type="text"
                    value={createTitle}
                    onChange={(e) => setCreateTitle(e.target.value)}
                    placeholder={
                      createType === 'mission'
                        ? 'Mission title...'
                        : createType === 'dayflow'
                        ? 'Dayflow task or inbox note...'
                        : createType === 'revision'
                        ? 'Topic for +1 / +3 / +7 schedule...'
                        : 'Course name...'
                    }
                    className="flex-1 min-w-0 arch-input rounded-xl px-3 py-2 text-xs"
                  />
                  {(createType === 'mission' || createType === 'course') && (
                    <input
                      type="text"
                      value={createMeta}
                      onChange={(e) => setCreateMeta(e.target.value)}
                      placeholder={createType === 'course' ? 'Code (CS301)' : 'YYYY-MM-DD'}
                      className="sm:w-32 arch-input rounded-xl px-3 py-2 text-xs font-mono"
                    />
                  )}
                  <button
                    type="submit"
                    className="arch-btn-primary px-4 py-2 rounded-xl text-xs font-semibold shrink-0"
                  >
                    Create
                  </button>
                </div>
              </form>
            )}

            {/* Main Notion-Inspired Floating Pill Bottom Bar */}
            <div
              className="h-12 md:h-13 rounded-full border shadow-xl backdrop-blur-xl px-1.5 flex items-center gap-1.5"
              style={{
                backgroundColor: 'color-mix(in srgb, var(--bg-surface) 92%, transparent)',
                borderColor: 'var(--border-elevated)',
              }}
            >
              {/* Search Button */}
              <button
                type="button"
                onClick={() => {
                  onPlayClick?.(660, 10);
                  setDropdownOpen(false);
                  setAssistantOpen(false);
                  setCreateOpen(false);
                  onOpenCommandPalette();
                }}
                aria-label="Open Command Search"
                data-testid="mobile-bottom-search-btn"
                className="w-9 h-9 rounded-full border flex items-center justify-center shrink-0 transition active:scale-95 cursor-pointer"
                style={{
                  backgroundColor: 'var(--bg-elevated)',
                  borderColor: 'var(--border-hairline)',
                  color: 'var(--ink-primary)',
                }}
              >
                {renderIcon('search', 16)}
              </button>

              {/* AI / Quick Command Assistant Pill Input */}
              <form onSubmit={handleAssistantSubmit} className="flex-1 min-w-0 flex items-center">
                <div
                  className="w-full h-9 rounded-full border px-3 flex items-center gap-2 transition"
                  style={{
                    backgroundColor: 'var(--bg-canvas)',
                    borderColor: assistantOpen ? 'var(--accent-border)' : 'var(--border-hairline)',
                  }}
                >
                  <span className="shrink-0" style={{ color: 'var(--ink-muted)' }} aria-hidden="true">
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9L12 3z" />
                    </svg>
                  </span>
                  <input
                    ref={assistantInputRef}
                    type="text"
                    value={assistantInput}
                    onFocus={() => {
                      setDropdownOpen(false);
                      setCreateOpen(false);
                      setAssistantOpen(true);
                    }}
                    onChange={(e) => {
                      const val = e.target.value;
                      setAssistantInput(val);
                      onChangeSearchQuery(val);
                      if (!assistantOpen) setAssistantOpen(true);
                    }}
                    aria-label="FLUX Assistant and Quick Search"
                    placeholder="Ask FLUX or quick command..."
                    className="flex-1 min-w-0 bg-transparent text-xs font-sans focus:outline-none"
                    style={{ color: 'var(--ink-primary)' }}
                  />
                  {assistantInput && (
                    <button
                      type="button"
                      onClick={() => {
                        setAssistantInput('');
                        onChangeSearchQuery('');
                      }}
                      className="text-[10px] font-mono px-1 rounded"
                      style={{ color: 'var(--ink-muted)' }}
                      aria-label="Clear assistant input"
                    >
                      ✕
                    </button>
                  )}
                </div>
              </form>

              {/* Create / New Item Button */}
              <button
                type="button"
                onClick={() => {
                  onPlayClick?.(760, 10);
                  setDropdownOpen(false);
                  setAssistantOpen(false);
                  setCreateOpen((v) => !v);
                }}
                aria-expanded={createOpen}
                aria-label="Create new item"
                data-testid="mobile-bottom-create-btn"
                className="h-9 w-9 md:w-auto md:px-3.5 rounded-full flex items-center justify-center gap-1.5 shrink-0 transition active:scale-95 cursor-pointer"
                style={{
                  backgroundColor: 'var(--accent)',
                  color: 'var(--accent-fg)',
                }}
              >
                {renderIcon('plus', 16)}
                <span className="hidden md:inline text-xs font-semibold">New</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
