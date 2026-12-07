import React, { useMemo, useRef, useState } from 'react';
import type {
  BlockitLockStatus,
  BlockitPermissionKey,
  BlockitPermissionStatus,
  BlockitSchedule,
  InstalledAppInfo
} from '../plugins/BlockitBlocker';
import {
  BLOCKIT_DAY_OPTIONS,
  BLOCKIT_PERMISSION_ITEMS,
  BlockitAppBag,
  createBlockitBag,
  filterInstalledApps,
  formatCountdownDuration,
  hasMissingAndroidPermissions,
  normalizeBlockitBags,
  resolveActiveBag,
  togglePackageInBag
} from '../utils/blockitState';

interface PermissionsBannerProps {
  permissions: BlockitPermissionStatus | null;
  isNative: boolean;
  requestingKey: BlockitPermissionKey | null;
  onRequestPermission: (key: BlockitPermissionKey) => void;
  onRefresh: () => void;
  compact?: boolean;
}

export const BlockitPermissionsBanner: React.FC<PermissionsBannerProps> = ({
  permissions,
  isNative,
  requestingKey,
  onRequestPermission,
  onRefresh,
  compact = false
}) => {
  if (!isNative || !permissions || !hasMissingAndroidPermissions(permissions)) {
    return null;
  }

  const missingCount = BLOCKIT_PERMISSION_ITEMS.filter(
    (item) => item.requiredForCore && !permissions[item.key]
  ).length;

  return (
    <div
      data-testid="blockit-permissions-banner"
      className="arch-panel rounded-xl p-4 border space-y-3"
      style={{
        borderColor: 'var(--status-warn)',
        backgroundColor: 'var(--bg-surface)'
      }}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <span
            className="w-2 h-2 rounded-full shrink-0"
            style={{ backgroundColor: 'var(--status-warn)' }}
          />
          <span
            className="font-mono text-[11px] uppercase tracking-[0.12em] truncate"
            style={{ color: 'var(--ink-primary)' }}
          >
            ANDROID GUARD SETUP &bull; {missingCount} REQUIRED
          </span>
        </div>
        <button
          type="button"
          onClick={onRefresh}
          className="arch-btn-ghost px-2.5 py-1 rounded-md font-mono text-[10px]"
        >
          Re-check
        </button>
      </div>

      <div className={`grid gap-2 ${compact ? 'grid-cols-1 sm:grid-cols-2' : 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-3'}`}>
        {BLOCKIT_PERMISSION_ITEMS.map((item) => {
          const granted = Boolean(permissions[item.key]);
          const isBusy = requestingKey === item.key;
          return (
            <div
              key={item.key}
              className="rounded-lg border px-2.5 py-2 flex items-center justify-between gap-2 min-w-0"
              style={{
                backgroundColor: 'var(--bg-canvas)',
                borderColor: granted ? 'var(--border-hairline)' : 'var(--status-warn)'
              }}
            >
              <div className="min-w-0">
                <div className="text-[11px] font-medium truncate" style={{ color: 'var(--ink-primary)' }}>
                  {item.label}
                </div>
                <div
                  className="font-mono text-[9px] uppercase"
                  style={{ color: granted ? 'var(--status-ok)' : 'var(--status-warn)' }}
                >
                  {granted ? 'GRANTED' : item.requiredForCore ? 'REQUIRED' : 'OPTIONAL'}
                </div>
              </div>
              {!granted && (
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() => onRequestPermission(item.key)}
                  className="arch-btn-primary px-2 py-1 rounded font-mono text-[10px]"
                  style={{ opacity: isBusy ? 0.6 : 1 }}
                >
                  {isBusy ? '...' : 'Grant'}
                </button>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
};

interface SlideToStartProps {
  label?: string;
  disabled?: boolean;
  onTrigger: () => void;
}

export const SlideToStartControl: React.FC<SlideToStartProps> = ({
  label = 'SLIDE TO START',
  disabled = false,
  onTrigger
}) => {
  const trackRef = useRef<HTMLDivElement | null>(null);
  const [progress, setProgress] = useState(0);
  const [dragging, setDragging] = useState(false);

  const computeProgress = (clientX: number) => {
    const el = trackRef.current;
    if (!el) return 0;
    const rect = el.getBoundingClientRect();
    const usable = Math.max(1, rect.width - 44);
    const raw = (clientX - rect.left - 22) / usable;
    return Math.max(0, Math.min(1, raw));
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (disabled) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    setDragging(true);
    setProgress(computeProgress(e.clientX));
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragging || disabled) return;
    const next = computeProgress(e.clientX);
    setProgress(next);
    if (next >= 0.85) {
      setDragging(false);
      setProgress(0);
      try {
        e.currentTarget.releasePointerCapture(e.pointerId);
      } catch {
        // Ignore if pointer already released
      }
      onTrigger();
    }
  };

  const handlePointerUp = () => {
    if (!dragging) return;
    if (progress >= 0.85 && !disabled) {
      onTrigger();
    }
    setDragging(false);
    setProgress(0);
  };

  return (
    <div className="flex items-center gap-2 w-full min-w-0">
      <div
        ref={trackRef}
        role="slider"
        tabIndex={disabled ? -1 : 0}
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(progress * 100)}
        data-testid="blockit-slide-to-start"
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        onKeyDown={(e) => {
          if (disabled) return;
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            onTrigger();
          }
        }}
        className="relative flex-1 min-w-0 h-11 rounded-xl border select-none touch-none overflow-hidden flex items-center cursor-pointer"
        style={{
          backgroundColor: 'var(--bg-canvas)',
          borderColor: dragging ? 'var(--accent)' : 'var(--border-elevated)',
          opacity: disabled ? 0.5 : 1
        }}
      >
        <div
          className="absolute inset-y-0 left-0 pointer-events-none transition-all duration-75"
          style={{
            width: `${Math.round(progress * 100)}%`,
            backgroundColor: 'var(--accent-subtle)'
          }}
        />
        <div
          className="relative z-10 ml-1 w-9 h-9 rounded-lg flex items-center justify-center font-mono text-xs font-bold transition-transform duration-75"
          style={{
            backgroundColor: 'var(--accent)',
            color: '#09090B',
            transform: `translateX(${Math.round(progress * 160)}%)`
          }}
        >
          &rarr;
        </div>
        <span
          className="absolute inset-0 flex items-center justify-center font-mono text-[11px] uppercase tracking-[0.16em] pointer-events-none"
          style={{ color: 'var(--ink-primary)' }}
        >
          {label}
        </span>
      </div>
      <button
        type="button"
        disabled={disabled}
        onClick={onTrigger}
        className="arch-btn-ghost px-2.5 h-11 rounded-xl font-mono text-[10px] uppercase"
        title="Start immediately"
      >
        GO
      </button>
    </div>
  );
};

interface AppBagsSectionProps {
  bags: BlockitAppBag[];
  activeBagId: string;
  installedApps: InstalledAppInfo[];
  loadingApps: boolean;
  isNative: boolean;
  isStrictLocked: boolean;
  onSelectBag: (bagId: string) => void;
  onUpdateBags: (nextBags: BlockitAppBag[], nextActiveBagId?: string) => void;
  onRefreshApps: () => void;
}

export const BlockitAppBagsSection: React.FC<AppBagsSectionProps> = ({
  bags,
  activeBagId,
  installedApps,
  loadingApps,
  isNative,
  isStrictLocked,
  onSelectBag,
  onUpdateBags,
  onRefreshApps
}) => {
  const [search, setSearch] = useState('');
  const [newBagName, setNewBagName] = useState('');

  const safeBags = useMemo(() => normalizeBlockitBags(bags), [bags]);
  const activeBag = useMemo(() => resolveActiveBag(safeBags, activeBagId), [safeBags, activeBagId]);
  const appLookup = useMemo(() => {
    const map = new Map<string, InstalledAppInfo>();
    installedApps.forEach((app) => map.set(app.packageName, app));
    return map;
  }, [installedApps]);

  const filteredApps = useMemo(
    () => filterInstalledApps(installedApps, search),
    [installedApps, search]
  );

  const handleCreateBag = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newBagName.trim() || isStrictLocked) return;
    const created = createBlockitBag(newBagName);
    onUpdateBags([...safeBags, created], created.id);
    setNewBagName('');
  };

  const handleDeleteBag = (bagId: string) => {
    if (safeBags.length <= 1 || isStrictLocked) return;
    const remaining = safeBags.filter((b) => b.id !== bagId);
    const nextActive = activeBag.id === bagId ? remaining[0].id : activeBag.id;
    onUpdateBags(remaining, nextActive);
  };

  const handleTogglePkg = (pkg: string) => {
    if (isStrictLocked) return;
    const next = togglePackageInBag(safeBags, activeBag.id, pkg);
    onUpdateBags(next, activeBag.id);
  };

  const slotCount = Math.max(6, Math.ceil(activeBag.packages.length / 3) * 3);

  return (
    <div className="arch-panel rounded-xl p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <span className="font-mono text-[11px] uppercase tracking-[0.14em]" style={{ color: 'var(--ink-muted)' }}>
            02 // APP BAGS (WHITELIST PROFILES)
          </span>
          <div className="text-sm font-semibold mt-0.5" style={{ color: 'var(--ink-primary)' }}>
            {activeBag.name} &bull; {activeBag.packages.length} Allowed
          </div>
        </div>
        <div className="flex items-center gap-2">
          <span
            className="font-mono text-[10px] px-2 py-0.5 rounded border"
            style={{ color: 'var(--ink-muted)', borderColor: 'var(--border-hairline)' }}
          >
            {isNative ? 'ANDROID APPS' : 'WEB PREVIEW'}
          </span>
          <button
            type="button"
            onClick={onRefreshApps}
            disabled={loadingApps}
            className="arch-btn-ghost px-2.5 py-1 rounded-md font-mono text-[10px]"
          >
            {loadingApps ? 'Loading...' : 'Refresh Apps'}
          </button>
        </div>
      </div>

      {/* Bag Switcher & Add Bag */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap gap-1.5">
          {safeBags.map((bag) => {
            const isSel = bag.id === activeBag.id;
            return (
              <div key={bag.id} className="inline-flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => onSelectBag(bag.id)}
                  className={`px-2.5 py-1 rounded-lg font-mono text-[11px] ${
                    isSel ? 'arch-btn-primary' : 'arch-btn-ghost'
                  }`}
                >
                  {bag.name} ({bag.packages.length})
                </button>
                {safeBags.length > 1 && !isStrictLocked && (
                  <button
                    type="button"
                    onClick={() => handleDeleteBag(bag.id)}
                    className="arch-btn-ghost px-1.5 py-1 rounded text-[10px] font-mono"
                    title={`Delete ${bag.name}`}
                  >
                    &times;
                  </button>
                )}
              </div>
            );
          })}
        </div>

        <form onSubmit={handleCreateBag} className="flex items-center gap-1.5">
          <input
            value={newBagName}
            onChange={(e) => setNewBagName(e.target.value)}
            placeholder="New bag..."
            disabled={isStrictLocked}
            className="arch-input rounded-md px-2.5 py-1 text-xs font-mono w-32 sm:w-36"
          />
          <button
            type="submit"
            disabled={isStrictLocked || !newBagName.trim()}
            className="arch-btn-ghost px-2.5 py-1 rounded-md text-xs font-mono"
          >
            + Bag
          </button>
        </form>
      </div>

      {/* 3x2 App Bag Grid */}
      <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
        {Array.from({ length: slotCount }).map((_, idx) => {
          const pkg = activeBag.packages[idx];
          const appInfo = pkg ? appLookup.get(pkg) : undefined;
          if (!pkg) {
            return (
              <div
                key={`empty-${idx}`}
                className="rounded-lg border border-dashed p-2.5 h-16 flex items-center justify-center font-mono text-[10px]"
                style={{ borderColor: 'var(--border-hairline)', color: 'var(--ink-dim)' }}
              >
                SLOT {idx + 1}
              </div>
            );
          }

          return (
            <div
              key={pkg}
              className="rounded-lg border p-2.5 h-16 flex items-center justify-between gap-2 min-w-0"
              style={{ backgroundColor: 'var(--bg-canvas)', borderColor: 'var(--border-elevated)' }}
            >
              <div className="flex items-center gap-2 min-w-0">
                {appInfo?.icon ? (
                  <img src={appInfo.icon} alt="" className="w-7 h-7 rounded-md shrink-0 object-cover" />
                ) : (
                  <div
                    className="w-7 h-7 rounded-md shrink-0 flex items-center justify-center font-mono text-[10px] font-bold"
                    style={{ backgroundColor: 'var(--bg-elevated)', color: 'var(--ink-primary)' }}
                  >
                    {(appInfo?.appName || pkg).slice(0, 2).toUpperCase()}
                  </div>
                )}
                <div className="min-w-0">
                  <div className="text-xs font-medium truncate" style={{ color: 'var(--ink-primary)' }}>
                    {appInfo?.appName || pkg.split('.').pop() || pkg}
                  </div>
                  <div className="font-mono text-[9px] truncate" style={{ color: 'var(--ink-muted)' }}>
                    {pkg}
                  </div>
                </div>
              </div>
              <button
                type="button"
                disabled={isStrictLocked}
                onClick={() => handleTogglePkg(pkg)}
                className="font-mono text-xs px-1 hover:opacity-80 shrink-0"
                style={{ color: 'var(--ink-muted)' }}
                title={`Remove ${appInfo?.appName || pkg}`}
              >
                &times;
              </button>
            </div>
          );
        })}
      </div>

      {/* Installed Apps Picker */}
      <div className="pt-3 border-t space-y-2.5" style={{ borderColor: 'var(--border-hairline)' }}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="font-mono text-[10px] uppercase tracking-wider" style={{ color: 'var(--ink-muted)' }}>
            PHONE APPS ({filteredApps.length})
          </span>
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search installed apps..."
            className="arch-input rounded-md px-2.5 py-1 text-xs font-mono w-full sm:w-56"
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 max-h-56 overflow-y-auto pr-1">
          {filteredApps.length === 0 ? (
            <div className="col-span-full py-4 text-center font-mono text-xs" style={{ color: 'var(--ink-muted)' }}>
              {loadingApps ? 'SCANNING PACKAGES...' : 'NO MATCHING APPS'}
            </div>
          ) : (
            filteredApps.map((app) => {
              const inBag = activeBag.packages.includes(app.packageName);
              return (
                <button
                  key={app.packageName}
                  type="button"
                  disabled={isStrictLocked}
                  onClick={() => handleTogglePkg(app.packageName)}
                  className="rounded-lg border p-2 flex items-center justify-between gap-2 text-left min-w-0 transition-colors"
                  style={{
                    backgroundColor: inBag ? 'var(--bg-elevated)' : 'var(--bg-canvas)',
                    borderColor: inBag ? 'var(--accent)' : 'var(--border-hairline)',
                    opacity: isStrictLocked ? 0.65 : 1
                  }}
                >
                  <div className="flex items-center gap-2 min-w-0">
                    {app.icon ? (
                      <img src={app.icon} alt="" className="w-7 h-7 rounded-md shrink-0 object-cover" />
                    ) : (
                      <div
                        className="w-7 h-7 rounded-md shrink-0 flex items-center justify-center font-mono text-[10px] font-bold"
                        style={{ backgroundColor: 'var(--bg-surface)', color: 'var(--ink-primary)' }}
                      >
                        {app.appName.slice(0, 2).toUpperCase()}
                      </div>
                    )}
                    <div className="min-w-0">
                      <div className="text-xs font-medium truncate" style={{ color: 'var(--ink-primary)' }}>
                        {app.appName}
                      </div>
                      <div className="font-mono text-[9px] truncate" style={{ color: 'var(--ink-muted)' }}>
                        {app.packageName}
                      </div>
                    </div>
                  </div>
                  <span
                    className="font-mono text-[9px] px-1.5 py-0.5 rounded border shrink-0"
                    style={{
                      color: inBag ? 'var(--status-ok)' : 'var(--ink-muted)',
                      borderColor: inBag ? 'var(--status-ok)' : 'var(--border-hairline)'
                    }}
                  >
                    {inBag ? 'ALLOWED' : '+ ADD'}
                  </span>
                </button>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
};

interface SchedulesSectionProps {
  schedules: BlockitSchedule[];
  bags: BlockitAppBag[];
  isStrictLocked: boolean;
  onSaveSchedules: (nextSchedules: BlockitSchedule[]) => Promise<void> | void;
}

export const BlockitSchedulesSection: React.FC<SchedulesSectionProps> = ({
  schedules,
  bags,
  isStrictLocked,
  onSaveSchedules
}) => {
  const safeBags = useMemo(() => normalizeBlockitBags(bags), [bags]);
  const [name, setName] = useState('');
  const [startTime, setStartTime] = useState('09:00');
  const [endTime, setEndTime] = useState('12:00');
  const [days, setDays] = useState<number[]>([1, 2, 3, 4, 5]);
  const [isStrict, setIsStrict] = useState(true);
  const [bagId, setBagId] = useState(safeBags[0]?.id || '');

  const toggleDay = (d: number) => {
    setDays((prev) =>
      prev.includes(d)
        ? prev.length > 1
          ? prev.filter((x) => x !== d)
          : prev
        : [...prev, d]
    );
  };

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isStrictLocked) return;
    const selectedBag = safeBags.find((b) => b.id === bagId) || safeBags[0];
    const nextItem: BlockitSchedule = {
      id: `kmo-${Date.now()}`,
      name: name.trim() || 'Keep Me Out',
      enabled: true,
      days: [...days],
      startTime,
      endTime,
      isStrict,
      bagId: selectedBag?.id,
      allowedPackages: selectedBag ? [...selectedBag.packages] : []
    };
    await onSaveSchedules([...schedules, nextItem]);
    setName('');
  };

  const handleToggleEnabled = async (id: string) => {
    if (isStrictLocked) return;
    const next = schedules.map((s) => (s.id === id ? { ...s, enabled: !s.enabled } : s));
    await onSaveSchedules(next);
  };

  const handleDelete = async (id: string) => {
    if (isStrictLocked) return;
    await onSaveSchedules(schedules.filter((s) => s.id !== id));
  };

  return (
    <div className="arch-panel rounded-xl p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <span className="font-mono text-[11px] uppercase tracking-[0.14em]" style={{ color: 'var(--ink-muted)' }}>
            03 // KEEP ME OUT SCHEDULES &amp; ROUTINES
          </span>
          <div className="text-sm font-semibold mt-0.5" style={{ color: 'var(--ink-primary)' }}>
            {schedules.filter((s) => s.enabled).length} Active Background Rules
          </div>
        </div>
        {isStrictLocked && (
          <span
            className="font-mono text-[10px] px-2 py-0.5 rounded border"
            style={{ color: 'var(--status-warn)', borderColor: 'var(--status-warn)' }}
          >
            STRICT LOCK ACTIVE
          </span>
        )}
      </div>

      {/* Add Schedule Form */}
      <form onSubmit={handleAdd} className="space-y-3 p-3.5 rounded-lg border" style={{ backgroundColor: 'var(--bg-canvas)', borderColor: 'var(--border-hairline)' }}>
        <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
          <div className="sm:col-span-4 space-y-1">
            <label htmlFor="kmo-name" className="block font-mono text-[10px] uppercase" style={{ color: 'var(--ink-muted)' }}>
              Schedule Name
            </label>
            <input
              id="kmo-name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Morning Deep Work"
              disabled={isStrictLocked}
              className="w-full arch-input rounded-md px-2.5 py-1.5 text-xs"
            />
          </div>
          <div className="sm:col-span-2 space-y-1">
            <label htmlFor="kmo-start" className="block font-mono text-[10px] uppercase" style={{ color: 'var(--ink-muted)' }}>
              Start
            </label>
            <input
              id="kmo-start"
              type="time"
              value={startTime}
              onChange={(e) => setStartTime(e.target.value)}
              disabled={isStrictLocked}
              className="w-full arch-input rounded-md px-2 py-1.5 text-xs font-mono"
            />
          </div>
          <div className="sm:col-span-2 space-y-1">
            <label htmlFor="kmo-end" className="block font-mono text-[10px] uppercase" style={{ color: 'var(--ink-muted)' }}>
              End
            </label>
            <input
              id="kmo-end"
              type="time"
              value={endTime}
              onChange={(e) => setEndTime(e.target.value)}
              disabled={isStrictLocked}
              className="w-full arch-input rounded-md px-2 py-1.5 text-xs font-mono"
            />
          </div>
          <div className="sm:col-span-4 space-y-1">
            <label htmlFor="kmo-bag" className="block font-mono text-[10px] uppercase" style={{ color: 'var(--ink-muted)' }}>
              App Bag
            </label>
            <select
              id="kmo-bag"
              value={bagId}
              onChange={(e) => setBagId(e.target.value)}
              disabled={isStrictLocked}
              className="w-full arch-input rounded-md px-2 py-1.5 text-xs font-mono"
            >
              {safeBags.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name} ({b.packages.length})
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap gap-1">
            {BLOCKIT_DAY_OPTIONS.map((opt) => {
              const active = days.includes(opt.day);
              return (
                <button
                  key={opt.day}
                  type="button"
                  disabled={isStrictLocked}
                  onClick={() => toggleDay(opt.day)}
                  className={`px-2 py-1 rounded font-mono text-[10px] ${
                    active ? 'arch-btn-primary' : 'arch-btn-ghost'
                  }`}
                >
                  {opt.short}
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-2">
            <label className="inline-flex items-center gap-1.5 font-mono text-[11px] cursor-pointer">
              <input
                type="checkbox"
                checked={isStrict}
                disabled={isStrictLocked}
                onChange={(e) => setIsStrict(e.target.checked)}
                className="w-3.5 h-3.5"
              />
              <span>Strict</span>
            </label>
            <button
              type="submit"
              disabled={isStrictLocked}
              className="arch-btn-primary px-3 py-1.5 rounded-md font-mono text-xs"
            >
              + Save Rule
            </button>
          </div>
        </div>
      </form>

      {/* Saved Schedules List */}
      {schedules.length === 0 ? (
        <div
          className="rounded-lg border border-dashed py-5 text-center font-mono text-xs"
          style={{ borderColor: 'var(--border-hairline)', color: 'var(--ink-muted)' }}
        >
          NO KEEP ME OUT RULES CONFIGURED
        </div>
      ) : (
        <div className="space-y-2">
          {schedules.map((sched) => {
            const linkedBag = safeBags.find((b) => b.id === sched.bagId);
            const dayLabels = BLOCKIT_DAY_OPTIONS.filter((d) => sched.days.includes(d.day))
              .map((d) => d.short)
              .join(' ');
            return (
              <div
                key={sched.id}
                className="rounded-lg border p-3 flex flex-wrap items-center justify-between gap-3"
                style={{ backgroundColor: 'var(--bg-canvas)', borderColor: 'var(--border-hairline)' }}
              >
                <div className="space-y-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-xs font-semibold" style={{ color: 'var(--ink-primary)' }}>
                      {sched.name}
                    </span>
                    <span className="font-mono text-[10px]" style={{ color: 'var(--ink-secondary)' }}>
                      {sched.startTime} &ndash; {sched.endTime}
                    </span>
                    {sched.isStrict && (
                      <span
                        className="font-mono text-[9px] px-1.5 py-0.5 rounded border"
                        style={{ color: 'var(--status-err)', borderColor: 'var(--status-err)' }}
                      >
                        STRICT
                      </span>
                    )}
                    {linkedBag && (
                      <span
                        className="font-mono text-[9px] px-1.5 py-0.5 rounded border"
                        style={{ color: 'var(--ink-muted)', borderColor: 'var(--border-hairline)' }}
                      >
                        {linkedBag.name}
                      </span>
                    )}
                  </div>
                  <div className="font-mono text-[10px]" style={{ color: 'var(--ink-muted)' }}>
                    {dayLabels}
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={isStrictLocked}
                    onClick={() => handleToggleEnabled(sched.id)}
                    className={`px-2.5 py-1 rounded font-mono text-[10px] ${
                      sched.enabled ? 'arch-btn-primary' : 'arch-btn-ghost'
                    }`}
                  >
                    {sched.enabled ? 'ACTIVE' : 'PAUSED'}
                  </button>
                  <button
                    type="button"
                    disabled={isStrictLocked}
                    onClick={() => handleDelete(sched.id)}
                    className="arch-btn-ghost px-2 py-1 rounded font-mono text-xs"
                    title={`Delete ${sched.name}`}
                  >
                    &times;
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};

interface ParachuteCardProps {
  status: BlockitLockStatus;
  nowMillis: number;
  onUseParachute: () => void;
}

export const BlockitParachuteCard: React.FC<ParachuteCardProps> = ({
  status,
  nowMillis,
  onUseParachute
}) => {
  if (!status.isEnforcementActive || !status.isStrict) {
    return null;
  }

  const remainingCooldown =
    status.cooldownUntilMillis > nowMillis
      ? status.cooldownUntilMillis - nowMillis
      : 0;
  const cooldownActive = status.parachuteCount === 0 && status.cooldownUntilMillis > nowMillis;

  return (
    <div
      data-testid="blockit-parachute-card"
      className="p-3 rounded-lg border space-y-2.5"
      style={{
        backgroundColor: 'var(--bg-canvas)',
        borderColor: 'var(--status-err)'
      }}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="font-mono text-[10px] uppercase tracking-wider" style={{ color: 'var(--status-err)' }}>
          STRICT LOCK // {status.activeSourceLabel}
        </span>
        <span className="font-mono text-[10px] tabular-nums" style={{ color: 'var(--ink-primary)' }}>
          PARACHUTES: {status.parachuteCount}
        </span>
      </div>

      <button
        type="button"
        disabled={cooldownActive}
        onClick={onUseParachute}
        className="w-full py-2 px-3 rounded-md border font-mono text-[11px] font-semibold transition-opacity"
        style={{
          borderColor: 'var(--status-warn)',
          color: 'var(--status-warn)',
          backgroundColor: 'var(--bg-surface)',
          opacity: cooldownActive ? 0.65 : 1
        }}
      >
        {status.parachuteCount > 0
          ? `EMERGENCY PARACHUTE (${status.parachuteCount} LEFT)`
          : cooldownActive
            ? `COOLDOWN ${formatCountdownDuration(remainingCooldown)}`
            : status.cooldownUntilMillis > 0
              ? 'COMPLETE PARACHUTE UNLOCK'
              : 'START 60S PARACHUTE COOLDOWN'}
      </button>
    </div>
  );
};

interface AllowedAppsLauncherProps {
  allowedPackages: string[];
  installedApps: InstalledAppInfo[];
  isNative: boolean;
  onLaunchApp: (packageName: string) => void;
}

export const BlockitAllowedAppsLauncher: React.FC<AllowedAppsLauncherProps> = ({
  allowedPackages,
  installedApps,
  isNative,
  onLaunchApp
}) => {
  const appLookup = useMemo(() => {
    const map = new Map<string, InstalledAppInfo>();
    installedApps.forEach((app) => map.set(app.packageName, app));
    return map;
  }, [installedApps]);

  const items = useMemo(
    () =>
      Array.from(new Set(allowedPackages.map((p) => p.trim()).filter(Boolean))).map((pkg) => {
        const info = appLookup.get(pkg);
        return {
          packageName: pkg,
          appName: info?.appName || pkg.split('.').pop() || pkg,
          icon: info?.icon || ''
        };
      }),
    [allowedPackages, appLookup]
  );

  return (
    <div
      data-testid="blockit-allowed-apps-launcher"
      className="rounded-lg border p-3 space-y-2.5"
      style={{ backgroundColor: 'var(--bg-canvas)', borderColor: 'var(--border-elevated)' }}
    >
      <div className="flex items-center justify-between gap-2">
        <span className="font-mono text-[10px] uppercase tracking-wider" style={{ color: 'var(--ink-muted)' }}>
          ALLOWED APPS (SUITCASE) &bull; {items.length}
        </span>
        <span className="font-mono text-[9px] uppercase" style={{ color: 'var(--status-ok)' }}>
          {isNative ? 'TAP TO OPEN' : 'PREVIEW'}
        </span>
      </div>

      {items.length === 0 ? (
        <div className="font-mono text-[11px] py-2 text-center" style={{ color: 'var(--ink-muted)' }}>
          No apps in Suitcase for this session
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 max-h-48 overflow-y-auto pr-0.5">
          {items.map((item) => (
            <button
              key={item.packageName}
              type="button"
              onClick={() => onLaunchApp(item.packageName)}
              className="rounded-lg border px-2.5 py-2 flex items-center justify-between gap-2 text-left min-w-0 hover:opacity-90 transition-opacity"
              style={{
                backgroundColor: 'var(--bg-surface)',
                borderColor: 'var(--border-hairline)'
              }}
            >
              <div className="flex items-center gap-2 min-w-0">
                {item.icon ? (
                  <img src={item.icon} alt="" className="w-6 h-6 rounded shrink-0 object-cover" />
                ) : (
                  <div
                    className="w-6 h-6 rounded shrink-0 flex items-center justify-center font-mono text-[10px] font-bold"
                    style={{ backgroundColor: 'var(--bg-elevated)', color: 'var(--ink-primary)' }}
                  >
                    {item.appName.slice(0, 2).toUpperCase()}
                  </div>
                )}
                <div className="min-w-0">
                  <div className="text-[11px] font-medium truncate" style={{ color: 'var(--ink-primary)' }}>
                    {item.appName}
                  </div>
                  <div className="font-mono text-[9px] truncate" style={{ color: 'var(--ink-muted)' }}>
                    {item.packageName}
                  </div>
                </div>
              </div>
              <span className="font-mono text-[9px] shrink-0" style={{ color: 'var(--status-ok)' }}>
                OPEN &rarr;
              </span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
};
