import { Capacitor, registerPlugin, type PluginListenerHandle } from '@capacitor/core';

export interface InstalledAppInfo {
  appName: string;
  packageName: string;
  icon: string;
}

export interface GetInstalledAppsResult {
  apps: InstalledAppInfo[];
}

export type BlockitPermissionKey =
  | 'usageAccess'
  | 'overlay'
  | 'batteryOptimization'
  | 'accessibility'
  | 'notifications'
  | 'deviceAdmin';

export interface BlockitPermissionStatus {
  usageAccess: boolean;
  overlay: boolean;
  batteryOptimization: boolean;
  accessibility: boolean;
  notifications: boolean;
  deviceAdmin?: boolean;
  allGranted: boolean;
  launched?: boolean;
}

export interface RequestPermissionOptions {
  permission: BlockitPermissionKey;
}

export interface BlockitSchedule {
  id: string;
  name: string;
  enabled: boolean;
  days: number[];
  startTime: string;
  endTime: string;
  startMinute?: number;
  endMinute?: number;
  isStrict: boolean;
  allowedPackages?: string[];
  bagId?: string;
}

export interface StartLockOptions {
  endTimeMillis?: number;
  durationMs?: number;
  durationMinutes?: number;
  allowedPackages?: string[];
  isStrict?: boolean;
  strict?: boolean;
  parachuteCount?: number;
  label?: string;
}

export interface LaunchAppOptions {
  packageName: string;
}

export interface LaunchAppResult {
  launched: boolean;
}

export interface SetSchedulesOptions {
  schedules?: BlockitSchedule[];
  schedulesJson?: string;
}

export interface SetSchedulesResult {
  schedules: BlockitSchedule[];
  schedulesJson: string;
}

export interface UpdateConfigOptions {
  allowedPackages?: string[];
  isStrict?: boolean;
  parachuteCount?: number;
}

export interface BlockitLockStatus {
  isActive: boolean;
  isScheduleActive: boolean;
  isEnforcementActive: boolean;
  isStrict: boolean;
  endTimeMillis: number;
  remainingMillis: number;
  activeSourceLabel: string;
  allowedPackages: string[];
  parachuteCount: number;
  cooldownUntilMillis: number;
  remainingCooldownMillis: number;
  schedulesJson: string;
}

export interface ParachuteUnlockResult {
  unlocked: boolean;
  parachuteCount: number;
  cooldownUntilMillis: number;
  remainingCooldownMillis: number;
}

export interface BlockitBlockerPlugin {
  getInstalledApps(): Promise<GetInstalledAppsResult>;
  checkPermissions(): Promise<BlockitPermissionStatus>;
  requestPermission(options: RequestPermissionOptions): Promise<BlockitPermissionStatus>;
  startLock(options: StartLockOptions): Promise<BlockitLockStatus>;
  startSession(options: StartLockOptions): Promise<BlockitLockStatus>;
  stopLock(): Promise<BlockitLockStatus>;
  useParachute(): Promise<ParachuteUnlockResult>;
  setSchedules(options: SetSchedulesOptions): Promise<SetSchedulesResult>;
  syncSchedules(options: SetSchedulesOptions): Promise<SetSchedulesResult>;
  getSchedules(): Promise<SetSchedulesResult>;
  updateConfig(options: UpdateConfigOptions): Promise<BlockitLockStatus>;
  getStatus(): Promise<BlockitLockStatus>;
  launchApp(options: LaunchAppOptions): Promise<LaunchAppResult>;
  addListener(
    eventName: 'lockStateChanged',
    listenerFunc: (status: BlockitLockStatus) => void
  ): Promise<PluginListenerHandle>;
}

const NativeBlockitBlocker = registerPlugin<BlockitBlockerPlugin>('BlockitBlocker');

const WEB_FALLBACK_STORAGE_KEY = 'BLOCKIT_WEB_FALLBACK_V1';
const DEFAULT_PARACHUTE_COUNT = 3;
const COOLDOWN_DURATION_MS = 60_000;

function makeSvgIcon(letter: string, bg: string): string {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64" viewBox="0 0 64 64"><rect width="64" height="64" rx="14" fill="${bg}"/><text x="50%" y="54%" dominant-baseline="middle" text-anchor="middle" fill="#FAFAFA" font-family="monospace" font-size="26" font-weight="700">${letter}</text></svg>`;
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

export const WEB_FALLBACK_APPS: InstalledAppInfo[] = [
  { appName: 'Phone', packageName: 'com.android.dialer', icon: makeSvgIcon('P', '#15803D') },
  { appName: 'Messages', packageName: 'com.google.android.apps.messaging', icon: makeSvgIcon('M', '#0369A1') },
  { appName: 'Clock', packageName: 'com.google.android.deskclock', icon: makeSvgIcon('C', '#3F3F46') },
  { appName: 'Calculator', packageName: 'com.google.android.calculator', icon: makeSvgIcon('=', '#1D4ED8') },
  { appName: 'Camera', packageName: 'com.android.camera2', icon: makeSvgIcon('O', '#52525B') },
  { appName: 'Maps', packageName: 'com.google.android.apps.maps', icon: makeSvgIcon('G', '#0F766E') },
  { appName: 'Notes', packageName: 'com.google.android.keep', icon: makeSvgIcon('N', '#B45309') },
  { appName: 'Calendar', packageName: 'com.google.android.calendar', icon: makeSvgIcon('D', '#2563EB') },
  { appName: 'Spotify', packageName: 'com.spotify.music', icon: makeSvgIcon('S', '#16A34A') },
  { appName: 'WhatsApp', packageName: 'com.whatsapp', icon: makeSvgIcon('W', '#15803D') },
  { appName: 'YouTube', packageName: 'com.google.android.youtube', icon: makeSvgIcon('Y', '#DC2626') },
  { appName: 'Instagram', packageName: 'com.instagram.android', icon: makeSvgIcon('I', '#BE185D') }
];

interface PersistedFallbackState {
  isActive: boolean;
  endTimeMillis: number;
  allowedPackages: string[];
  isStrict: boolean;
  parachuteCount: number;
  cooldownUntilMillis: number;
  schedulesJson: string;
  sessionLabel: string;
  bypassedScheduleKeys: string[];
  bypassedUntilMillis: number;
}

const DEFAULT_FALLBACK_STATE: PersistedFallbackState = {
  isActive: false,
  endTimeMillis: 0,
  allowedPackages: [],
  isStrict: false,
  parachuteCount: DEFAULT_PARACHUTE_COUNT,
  cooldownUntilMillis: 0,
  schedulesJson: '[]',
  sessionLabel: '',
  bypassedScheduleKeys: [],
  bypassedUntilMillis: 0
};

export interface FallbackStorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

function getSafeStorage(customStorage?: FallbackStorageLike | null): FallbackStorageLike {
  if (customStorage) return customStorage;
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      return window.localStorage;
    }
  } catch {
    // Ignore restricted storage environments
  }
  const memory = new Map<string, string>();
  return {
    getItem: (k) => memory.get(k) ?? null,
    setItem: (k, v) => {
      memory.set(k, v);
    }
  };
}

function createPluginError(message: string, code: string): Error & { code: string } {
  const err = new Error(message) as Error & { code: string };
  err.code = code;
  return err;
}

function parseMinuteOfDay(item: Record<string, unknown>, intKey: string, strKey: string): number | null {
  const rawInt = item[intKey];
  if (typeof rawInt === 'number' && Number.isFinite(rawInt) && rawInt >= 0 && rawInt <= 1439) {
    return Math.floor(rawInt);
  }
  const rawStr = typeof item[strKey] === 'string' ? item[strKey].trim() : '';
  if (!rawStr) return null;
  const parts = rawStr.split(':');
  if (parts.length < 2) return null;
  const h = Number(parts[0]);
  const m = Number(parts[1]);
  if (!Number.isInteger(h) || !Number.isInteger(m) || h < 0 || h > 23 || m < 0 || m > 59) return null;
  return h * 60 + m;
}

function parseScheduleDays(daysRaw: unknown): Set<number> {
  if (!Array.isArray(daysRaw) || daysRaw.length === 0) {
    return new Set([0, 1, 2, 3, 4, 5, 6]);
  }
  const mapStr: Record<string, number> = {
    '0': 0, '7': 0, SUN: 0, SUNDAY: 0, SU: 0,
    '1': 1, MON: 1, MONDAY: 1, MO: 1,
    '2': 2, TUE: 2, TUESDAY: 2, TU: 2,
    '3': 3, WED: 3, WEDNESDAY: 3, WE: 3,
    '4': 4, THU: 4, THURSDAY: 4, TH: 4,
    '5': 5, FRI: 5, FRIDAY: 5, FR: 5,
    '6': 6, SAT: 6, SATURDAY: 6, SA: 6
  };
  const set = new Set<number>();
  for (const item of daysRaw) {
    if (typeof item === 'number' && Number.isInteger(item)) {
      if (item === 7) set.add(0);
      else if (item >= 0 && item <= 6) set.add(item);
    } else if (item !== null && item !== undefined) {
      const mapped = mapStr[String(item).trim().toUpperCase()];
      if (mapped !== undefined) set.add(mapped);
    }
  }
  return set;
}

function dateKeyLocal(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function computeDayMinuteMillis(base: Date, minuteOfDay: number, dayOffset: number): number {
  const copy = new Date(base.getFullYear(), base.getMonth(), base.getDate() + dayOffset, Math.floor(minuteOfDay / 60), minuteOfDay % 60, 0, 0);
  return copy.getTime();
}

function parseSchedulesSafe(schedulesJson: string): BlockitSchedule[] {
  try {
    const parsed = JSON.parse(schedulesJson);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function createWebBlockitFallback(customStorage?: FallbackStorageLike | null): BlockitBlockerPlugin {
  const storage = getSafeStorage(customStorage);
  const listeners = new Set<(status: BlockitLockStatus) => void>();

  const loadState = (): PersistedFallbackState => {
    try {
      const raw = storage.getItem(WEB_FALLBACK_STORAGE_KEY);
      if (!raw) return { ...DEFAULT_FALLBACK_STATE };
      const parsed = JSON.parse(raw);
      return {
        ...DEFAULT_FALLBACK_STATE,
        ...parsed,
        allowedPackages: Array.isArray(parsed?.allowedPackages) ? parsed.allowedPackages : [],
        bypassedScheduleKeys: Array.isArray(parsed?.bypassedScheduleKeys) ? parsed.bypassedScheduleKeys : []
      };
    } catch {
      return { ...DEFAULT_FALLBACK_STATE };
    }
  };

  const saveState = (next: PersistedFallbackState) => {
    try {
      storage.setItem(WEB_FALLBACK_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Ignore storage quota errors
    }
  };

  const evaluate = (nowMillis = Date.now()) => {
    const state = loadState();
    let dirty = false;

    if (state.isActive && state.endTimeMillis > 0 && nowMillis >= state.endTimeMillis) {
      state.isActive = false;
      state.endTimeMillis = 0;
      state.isStrict = false;
      state.cooldownUntilMillis = 0;
      dirty = true;
    }

    if (state.bypassedScheduleKeys.length > 0 && nowMillis >= state.bypassedUntilMillis) {
      state.bypassedScheduleKeys = [];
      state.bypassedUntilMillis = 0;
      dirty = true;
    }

    if (dirty) {
      saveState(state);
    }

    const bypassed = new Set(state.bypassedScheduleKeys);
    const schedules = parseSchedulesSafe(state.schedulesJson);
    const nowDate = new Date(nowMillis);
    const yesterdayDate = new Date(nowDate.getFullYear(), nowDate.getMonth(), nowDate.getDate() - 1);
    const todayDay = nowDate.getDay();
    const yesterdayDay = yesterdayDate.getDay();
    const nowMinute = nowDate.getHours() * 60 + nowDate.getMinutes();
    const todayKey = dateKeyLocal(nowDate);
    const yesterdayKey = dateKeyLocal(yesterdayDate);

    interface Match {
      windowKey: string;
      label: string;
      windowEndMillis: number;
      isStrict: boolean;
      allowedPackages: string[] | null;
    }
    const matches: Match[] = [];

    schedules.forEach((raw, idx) => {
      if (!raw || typeof raw !== 'object') return;
      const obj = raw as unknown as Record<string, unknown>;
      if (obj.enabled === false) return;
      const id = typeof obj.id === 'string' && obj.id.trim() ? obj.id.trim() : `sched-${idx}`;
      const label =
        (typeof obj.name === 'string' && obj.name.trim()) ||
        (typeof obj.label === 'string' && obj.label.trim()) ||
        'KEEP ME OUT';
      const isStrict = Boolean(obj.isStrict ?? obj.strict);
      const schedAllowed = Array.isArray(obj.allowedPackages)
        ? obj.allowedPackages.map((p) => String(p).trim()).filter(Boolean)
        : null;

      const startMin = parseMinuteOfDay(obj, 'startMinute', 'startTime');
      const endMin = parseMinuteOfDay(obj, 'endMinute', 'endTime');
      if (startMin === null || endMin === null) return;
      const days = parseScheduleDays(obj.days);

      if (startMin < endMin) {
        if (days.has(todayDay) && nowMinute >= startMin && nowMinute < endMin) {
          const windowKey = `${id}:${todayKey}:${startMin}-${endMin}`;
          if (!bypassed.has(windowKey)) {
            matches.push({
              windowKey,
              label,
              windowEndMillis: computeDayMinuteMillis(nowDate, endMin, 0),
              isStrict,
              allowedPackages: schedAllowed
            });
          }
        }
      } else if (startMin > endMin) {
        if (days.has(todayDay) && nowMinute >= startMin) {
          const windowKey = `${id}:${todayKey}:${startMin}-${endMin}`;
          if (!bypassed.has(windowKey)) {
            matches.push({
              windowKey,
              label,
              windowEndMillis: computeDayMinuteMillis(nowDate, endMin, 1),
              isStrict,
              allowedPackages: schedAllowed
            });
          }
        } else if (days.has(yesterdayDay) && nowMinute < endMin) {
          const windowKey = `${id}:${yesterdayKey}:${startMin}-${endMin}`;
          if (!bypassed.has(windowKey)) {
            matches.push({
              windowKey,
              label,
              windowEndMillis: computeDayMinuteMillis(nowDate, endMin, 0),
              isStrict,
              allowedPackages: schedAllowed
            });
          }
        }
      } else if (days.has(todayDay)) {
        const windowKey = `${id}:${todayKey}:${startMin}-${endMin}`;
        if (!bypassed.has(windowKey)) {
          matches.push({
            windowKey,
            label,
            windowEndMillis: computeDayMinuteMillis(nowDate, endMin, 1),
            isStrict,
            allowedPackages: schedAllowed
          });
        }
      }
    });

    const isScheduleActive = matches.length > 0;
    const isEnforcementActive = state.isActive || isScheduleActive;
    const effectiveIsStrict = state.isStrict || matches.some((m) => m.isStrict);
    const scheduleMaxEnd = matches.reduce((max, m) => Math.max(max, m.windowEndMillis), 0);

    let effectiveEndTime = 0;
    if (state.isActive && state.endTimeMillis > 0 && isScheduleActive) {
      effectiveEndTime = Math.max(state.endTimeMillis, scheduleMaxEnd);
    } else if (state.isActive) {
      effectiveEndTime = state.endTimeMillis;
    } else if (isScheduleActive) {
      effectiveEndTime = scheduleMaxEnd;
    }

    let effectiveAllowed = [...state.allowedPackages];
    if (isScheduleActive) {
      const custom = matches.map((m) => m.allowedPackages).filter((arr): arr is string[] => Array.isArray(arr));
      if (custom.length > 0) {
        effectiveAllowed = Array.from(new Set(custom.flat()));
      }
    }

    const activeSourceLabel = state.isActive
      ? (state.sessionLabel.trim() || 'FOCUS SESSION')
      : isScheduleActive
        ? matches[0].label
        : 'STANDBY';

    const remainingMillis =
      isEnforcementActive && effectiveEndTime > nowMillis ? effectiveEndTime - nowMillis : 0;
    const remainingCooldownMillis =
      state.cooldownUntilMillis > nowMillis ? state.cooldownUntilMillis - nowMillis : 0;

    const status: BlockitLockStatus = {
      isActive: state.isActive,
      isScheduleActive,
      isEnforcementActive,
      isStrict: effectiveIsStrict,
      endTimeMillis: effectiveEndTime,
      remainingMillis,
      activeSourceLabel,
      allowedPackages: effectiveAllowed,
      parachuteCount: Math.max(0, state.parachuteCount),
      cooldownUntilMillis: state.cooldownUntilMillis,
      remainingCooldownMillis,
      schedulesJson: state.schedulesJson
    };

    return {
      raw: state,
      activeScheduleKeys: matches.map((m) => m.windowKey),
      status
    };
  };

  const emitStatus = (status?: BlockitLockStatus) => {
    const payload = status ?? evaluate().status;
    listeners.forEach((fn) => {
      try {
        fn(payload);
      } catch {
        // Isolate listener exceptions
      }
    });
    return payload;
  };

  return {
    async getInstalledApps() {
      return { apps: WEB_FALLBACK_APPS };
    },

    async checkPermissions() {
      return {
        usageAccess: true,
        overlay: true,
        batteryOptimization: true,
        accessibility: true,
        notifications: true,
        deviceAdmin: true,
        allGranted: true
      };
    },

    async requestPermission(_options: RequestPermissionOptions) {
      return {
        usageAccess: true,
        overlay: true,
        batteryOptimization: true,
        accessibility: true,
        notifications: true,
        deviceAdmin: true,
        allGranted: true,
        launched: false
      };
    },

    async startLock(options: StartLockOptions = {}) {
      const now = Date.now();
      const prev = loadState();
      const endTimeMillis =
        options.endTimeMillis && options.endTimeMillis > 0
          ? options.endTimeMillis
          : options.durationMs && options.durationMs > 0
            ? now + Math.round(options.durationMs)
            : options.durationMinutes && options.durationMinutes > 0
              ? now + Math.round(options.durationMinutes * 60_000)
              : 0;

      const next: PersistedFallbackState = {
        ...prev,
        isActive: true,
        endTimeMillis,
        allowedPackages: Array.isArray(options.allowedPackages)
          ? Array.from(new Set(options.allowedPackages.map((p) => p.trim()).filter(Boolean)))
          : prev.allowedPackages,
        isStrict: Boolean(options.strict ?? options.isStrict),
        parachuteCount:
          typeof options.parachuteCount === 'number'
            ? Math.max(0, Math.floor(options.parachuteCount))
            : prev.parachuteCount,
        cooldownUntilMillis: 0,
        sessionLabel: typeof options.label === 'string' ? options.label : prev.sessionLabel,
        bypassedScheduleKeys: [],
        bypassedUntilMillis: 0
      };
      saveState(next);
      return emitStatus();
    },

    async startSession(options: StartLockOptions = {}) {
      return this.startLock(options);
    },

    async stopLock() {
      const current = evaluate();
      if (current.status.isActive && current.status.isStrict) {
        throw createPluginError(
          'Strict lock is active. Complete the session or use Emergency Parachute Unlock.',
          'STRICT_LOCK_ACTIVE'
        );
      }
      const next: PersistedFallbackState = {
        ...current.raw,
        isActive: false,
        endTimeMillis: 0,
        isStrict: false,
        cooldownUntilMillis: 0
      };
      saveState(next);
      return emitStatus();
    },

    async useParachute() {
      const now = Date.now();
      const current = evaluate(now);
      const raw = current.raw;

      const applyBypass = (nextParachuteCount: number) => {
        const nextBypass = Array.from(new Set([...raw.bypassedScheduleKeys, ...current.activeScheduleKeys]));
        const bypassUntil =
          current.activeScheduleKeys.length > 0
            ? Math.max(current.status.endTimeMillis, now + COOLDOWN_DURATION_MS)
            : 0;
        const next: PersistedFallbackState = {
          ...raw,
          isActive: false,
          endTimeMillis: 0,
          isStrict: false,
          parachuteCount: Math.max(0, nextParachuteCount),
          cooldownUntilMillis: 0,
          bypassedScheduleKeys: nextBypass,
          bypassedUntilMillis: bypassUntil
        };
        saveState(next);
        emitStatus();
      };

      if (!current.status.isEnforcementActive) {
        return {
          unlocked: true,
          parachuteCount: raw.parachuteCount,
          cooldownUntilMillis: 0,
          remainingCooldownMillis: 0
        };
      }

      if (raw.parachuteCount > 0) {
        const nextCount = raw.parachuteCount - 1;
        applyBypass(nextCount);
        return {
          unlocked: true,
          parachuteCount: nextCount,
          cooldownUntilMillis: 0,
          remainingCooldownMillis: 0
        };
      }

      if (raw.cooldownUntilMillis <= 0) {
        const targetUntil = now + COOLDOWN_DURATION_MS;
        saveState({ ...raw, cooldownUntilMillis: targetUntil });
        emitStatus();
        return {
          unlocked: false,
          parachuteCount: 0,
          cooldownUntilMillis: targetUntil,
          remainingCooldownMillis: COOLDOWN_DURATION_MS
        };
      }

      if (now < raw.cooldownUntilMillis) {
        return {
          unlocked: false,
          parachuteCount: 0,
          cooldownUntilMillis: raw.cooldownUntilMillis,
          remainingCooldownMillis: raw.cooldownUntilMillis - now
        };
      }

      applyBypass(0);
      return {
        unlocked: true,
        parachuteCount: 0,
        cooldownUntilMillis: 0,
        remainingCooldownMillis: 0
      };
    },

    async setSchedules(options: SetSchedulesOptions = {}) {
      const current = evaluate();
      if (current.status.isEnforcementActive && current.status.isStrict) {
        throw createPluginError(
          'Cannot modify Keep Me Out schedules while strict lock is active.',
          'STRICT_LOCK_ACTIVE'
        );
      }

      const rawJson = Array.isArray(options.schedules)
        ? JSON.stringify(options.schedules)
        : options.schedulesJson ?? '[]';

      const parsed = JSON.parse(rawJson);
      if (!Array.isArray(parsed)) {
        throw new Error('Invalid schedules JSON array');
      }
      const validatedJson = JSON.stringify(parsed);

      saveState({
        ...current.raw,
        schedulesJson: validatedJson,
        bypassedScheduleKeys: [],
        bypassedUntilMillis: 0
      });
      emitStatus();
      return {
        schedules: parsed,
        schedulesJson: validatedJson
      };
    },

    async getSchedules() {
      const state = loadState();
      return {
        schedules: parseSchedulesSafe(state.schedulesJson),
        schedulesJson: state.schedulesJson
      };
    },

    async updateConfig(options: UpdateConfigOptions = {}) {
      const current = evaluate();
      if (current.status.isEnforcementActive && current.status.isStrict) {
        throw createPluginError(
          'Cannot loosen Blockit config while strict lock is active.',
          'STRICT_LOCK_ACTIVE'
        );
      }

      const next: PersistedFallbackState = {
        ...current.raw,
        allowedPackages: Array.isArray(options.allowedPackages)
          ? Array.from(new Set(options.allowedPackages.map((p) => p.trim()).filter(Boolean)))
          : current.raw.allowedPackages,
        isStrict: typeof options.isStrict === 'boolean' ? options.isStrict : current.raw.isStrict,
        parachuteCount:
          typeof options.parachuteCount === 'number'
            ? Math.max(0, Math.floor(options.parachuteCount))
            : current.raw.parachuteCount
      };
      saveState(next);
      return emitStatus();
    },

    async getStatus() {
      return evaluate().status;
    },

    async syncSchedules(options: SetSchedulesOptions) {
      return this.setSchedules(options);
    },

    async launchApp(_options: LaunchAppOptions) {
      return { launched: false };
    },

    async addListener(_eventName, listenerFunc) {
      listeners.add(listenerFunc);
      return {
        remove: async () => {
          listeners.delete(listenerFunc);
        }
      };
    }
  };
}

const webFallback = createWebBlockitFallback();

export function isNativeBlockitPlatform(): boolean {
  try {
    return Capacitor.isNativePlatform();
  } catch {
    return false;
  }
}

export const BlockitBlocker: BlockitBlockerPlugin = {
  getInstalledApps: () =>
    isNativeBlockitPlatform() ? NativeBlockitBlocker.getInstalledApps() : webFallback.getInstalledApps(),
  checkPermissions: () =>
    isNativeBlockitPlatform() ? NativeBlockitBlocker.checkPermissions() : webFallback.checkPermissions(),
  requestPermission: (options) =>
    isNativeBlockitPlatform()
      ? NativeBlockitBlocker.requestPermission(options)
      : webFallback.requestPermission(options),
  startLock: (options) =>
    isNativeBlockitPlatform() ? NativeBlockitBlocker.startLock(options) : webFallback.startLock(options),
  startSession: (options) =>
    isNativeBlockitPlatform() ? NativeBlockitBlocker.startSession(options) : webFallback.startSession(options),
  stopLock: () =>
    isNativeBlockitPlatform() ? NativeBlockitBlocker.stopLock() : webFallback.stopLock(),
  useParachute: () =>
    isNativeBlockitPlatform() ? NativeBlockitBlocker.useParachute() : webFallback.useParachute(),
  setSchedules: (options) =>
    isNativeBlockitPlatform() ? NativeBlockitBlocker.setSchedules(options) : webFallback.setSchedules(options),
  syncSchedules: (options) =>
    isNativeBlockitPlatform() ? NativeBlockitBlocker.syncSchedules(options) : webFallback.syncSchedules(options),
  getSchedules: () =>
    isNativeBlockitPlatform() ? NativeBlockitBlocker.getSchedules() : webFallback.getSchedules(),
  updateConfig: (options) =>
    isNativeBlockitPlatform() ? NativeBlockitBlocker.updateConfig(options) : webFallback.updateConfig(options),
  getStatus: () =>
    isNativeBlockitPlatform() ? NativeBlockitBlocker.getStatus() : webFallback.getStatus(),
  launchApp: (options) =>
    isNativeBlockitPlatform() ? NativeBlockitBlocker.launchApp(options) : webFallback.launchApp(options),
  addListener: (eventName, listenerFunc) =>
    isNativeBlockitPlatform()
      ? NativeBlockitBlocker.addListener(eventName, listenerFunc)
      : webFallback.addListener(eventName, listenerFunc)
};

export default BlockitBlocker;
