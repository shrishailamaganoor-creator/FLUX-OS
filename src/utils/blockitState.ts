import type {
  BlockitPermissionKey,
  BlockitPermissionStatus,
  BlockitSchedule,
  InstalledAppInfo
} from '../plugins/BlockitBlocker';

export interface BlockitAppBag {
  id: string;
  name: string;
  packages: string[];
}

export const DEFAULT_BLOCKIT_BAGS: BlockitAppBag[] = [
  {
    id: 'bag-deep-work',
    name: 'Deep Work Bag',
    packages: ['com.android.dialer', 'com.google.android.deskclock']
  },
  {
    id: 'bag-essentials',
    name: 'Essentials Bag',
    packages: [
      'com.android.dialer',
      'com.google.android.apps.messaging',
      'com.google.android.apps.maps'
    ]
  }
];

export const BLOCKIT_DAY_OPTIONS: { day: number; short: string }[] = [
  { day: 1, short: 'MON' },
  { day: 2, short: 'TUE' },
  { day: 3, short: 'WED' },
  { day: 4, short: 'THU' },
  { day: 5, short: 'FRI' },
  { day: 6, short: 'SAT' },
  { day: 0, short: 'SUN' }
];

export const BLOCKIT_PERMISSION_ITEMS: {
  key: BlockitPermissionKey;
  label: string;
  requiredForCore: boolean;
}[] = [
  { key: 'usageAccess', label: 'Usage Access', requiredForCore: true },
  { key: 'overlay', label: 'Display Over Apps', requiredForCore: true },
  { key: 'accessibility', label: 'Accessibility Guard', requiredForCore: true },
  { key: 'notifications', label: 'Notifications', requiredForCore: true },
  { key: 'batteryOptimization', label: 'Battery Exemption', requiredForCore: false },
  { key: 'deviceAdmin', label: 'Device Admin', requiredForCore: false }
];

export function cloneDefaultBags(): BlockitAppBag[] {
  return DEFAULT_BLOCKIT_BAGS.map((bag) => ({
    ...bag,
    packages: [...bag.packages]
  }));
}

export function normalizeBlockitBags(candidate: unknown): BlockitAppBag[] {
  if (!Array.isArray(candidate) || candidate.length === 0) {
    return cloneDefaultBags();
  }
  const normalized: BlockitAppBag[] = [];
  const seenIds = new Set<string>();
  candidate.forEach((raw, idx) => {
    if (!raw || typeof raw !== 'object') return;
    const obj = raw as Record<string, unknown>;
    const rawId = typeof obj.id === 'string' && obj.id.trim() ? obj.id.trim() : `bag-${idx + 1}`;
    if (seenIds.has(rawId)) return;
    seenIds.add(rawId);
    const name = typeof obj.name === 'string' && obj.name.trim() ? obj.name.trim() : `App Bag ${idx + 1}`;
    const packages = Array.isArray(obj.packages)
      ? Array.from(new Set(obj.packages.map((p) => String(p).trim()).filter(Boolean)))
      : [];
    normalized.push({ id: rawId, name, packages });
  });
  return normalized.length > 0 ? normalized : cloneDefaultBags();
}

export function resolveActiveBag(bags: BlockitAppBag[], activeBagId?: string): BlockitAppBag {
  const safeBags = normalizeBlockitBags(bags);
  if (activeBagId) {
    const match = safeBags.find((b) => b.id === activeBagId);
    if (match) return match;
  }
  return safeBags[0];
}

export function createBlockitBag(name: string): BlockitAppBag {
  const cleanName = name.trim() || 'Custom Bag';
  return {
    id: `bag-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    name: cleanName,
    packages: []
  };
}

export function togglePackageInBag(
  bags: BlockitAppBag[],
  bagId: string,
  packageName: string
): BlockitAppBag[] {
  const cleanPkg = packageName.trim();
  if (!cleanPkg) return bags;
  return normalizeBlockitBags(bags).map((bag) => {
    if (bag.id !== bagId) return bag;
    const exists = bag.packages.includes(cleanPkg);
    return {
      ...bag,
      packages: exists
        ? bag.packages.filter((pkg) => pkg !== cleanPkg)
        : [...bag.packages, cleanPkg]
    };
  });
}

export function filterInstalledApps(apps: InstalledAppInfo[], query: string): InstalledAppInfo[] {
  const q = (query || '').trim().toLowerCase();
  if (!q) return apps;
  const tokens = q.split(/\s+/).filter(Boolean);
  return apps.filter((app) => {
    const hay = `${app.appName} ${app.packageName}`.toLowerCase();
    return tokens.every((tok) => hay.includes(tok));
  });
}

export function normalizeScheduleTime(value: unknown, fallback: string): string {
  if (typeof value !== 'string') return fallback;
  const match = value.trim().match(/^(\d{1,2}):(\d{2})$/);
  if (!match) return fallback;
  const h = Number(match[1]);
  const m = Number(match[2]);
  if (h < 0 || h > 23 || m < 0 || m > 59) return fallback;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

export function normalizeBlockitSchedules(candidate: unknown): BlockitSchedule[] {
  if (!Array.isArray(candidate)) return [];
  const list: BlockitSchedule[] = [];
  const seen = new Set<string>();
  candidate.forEach((raw, idx) => {
    if (!raw || typeof raw !== 'object') return;
    const obj = raw as Record<string, unknown>;
    const id = typeof obj.id === 'string' && obj.id.trim() ? obj.id.trim() : `sched-${idx + 1}`;
    if (seen.has(id)) return;
    seen.add(id);

    const name =
      (typeof obj.name === 'string' && obj.name.trim()) ||
      (typeof obj.label === 'string' && obj.label.trim()) ||
      'Keep Me Out';
    const rawDays = Array.isArray(obj.days) ? obj.days : [1, 2, 3, 4, 5];
    const days = Array.from(
      new Set(
        rawDays
          .map((d) => Number(d))
          .filter((d) => Number.isInteger(d) && d >= 0 && d <= 6)
      )
    );
    const startTime = normalizeScheduleTime(obj.startTime, '09:00');
    const endTime = normalizeScheduleTime(obj.endTime, '12:00');
    const allowedPackages = Array.isArray(obj.allowedPackages)
      ? Array.from(new Set(obj.allowedPackages.map((p) => String(p).trim()).filter(Boolean)))
      : undefined;

    list.push({
      id,
      name,
      enabled: obj.enabled !== false,
      days: days.length > 0 ? days : [1, 2, 3, 4, 5],
      startTime,
      endTime,
      isStrict: Boolean(obj.isStrict),
      ...(allowedPackages ? { allowedPackages } : {}),
      ...(typeof obj.bagId === 'string' && obj.bagId.trim() ? { bagId: obj.bagId.trim() } : {})
    });
  });
  return list;
}

export function buildNativeSchedulePayload(
  schedules: BlockitSchedule[],
  bags: BlockitAppBag[]
): BlockitSchedule[] {
  const safeBags = normalizeBlockitBags(bags);
  return normalizeBlockitSchedules(schedules).map((sched) => {
    const matchedBag = sched.bagId ? safeBags.find((b) => b.id === sched.bagId) : undefined;
    const allowedPackages = matchedBag
      ? [...matchedBag.packages]
      : Array.isArray(sched.allowedPackages)
        ? [...sched.allowedPackages]
        : undefined;
    return {
      ...sched,
      ...(allowedPackages ? { allowedPackages } : {})
    };
  });
}

export function isStrictLockError(err: unknown): boolean {
  if (!err) return false;
  if (typeof err === 'object') {
    const obj = err as Record<string, unknown>;
    if (obj.code === 'STRICT_LOCK_ACTIVE') return true;
    const msg = typeof obj.message === 'string' ? obj.message : '';
    if (/STRICT_LOCK_ACTIVE|strict lock is active/i.test(msg)) return true;
  }
  if (typeof err === 'string') {
    return /STRICT_LOCK_ACTIVE|strict lock is active/i.test(err);
  }
  return false;
}

export function hasMissingAndroidPermissions(perms: BlockitPermissionStatus | null | undefined): boolean {
  if (!perms) return false;
  return (
    !perms.allGranted ||
    !perms.usageAccess ||
    !perms.overlay ||
    !perms.accessibility ||
    !perms.notifications
  );
}

export function formatCountdownDuration(ms: number): string {
  const totalSec = Math.max(0, Math.ceil(ms / 1000));
  const hours = Math.floor(totalSec / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;
  if (hours > 0) {
    return `${String(hours).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}
