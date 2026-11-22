export interface TrendTaskInput {
  id?: string;
  title?: string;
  category?: string;
  priority?: string;
  dueDate?: string;
  date?: string;
  createdAt?: string;
  completedAt?: string | null;
  completed?: boolean;
}

export interface TrendFocusSessionInput {
  date?: string;
  minutes?: number;
}

export interface DailyProductivityPoint {
  date: string; // YYYY-MM-DD
  label: string; // e.g. "Nov 20"
  shortWeekday: string; // "Mon" .. "Sun"
  weekdayIndex: number; // 0=Mon .. 6=Sun
  completed: number;
  pending: number;
  total: number;
  completionRate: number; // 0..100
  rollingAvg: number; // 3-day trailing average of completed
  focusMinutes: number;
}

export interface WeekdayProductivityPoint {
  weekday: string; // "Mon" .. "Sun"
  weekdayIndex: number; // 0..6
  totalCompleted: number;
  avgCompleted: number;
  avgCompletionRate: number;
  sampleDays: number;
  isPeak: boolean;
}

export interface ProductivitySummary {
  totalCompleted: number;
  totalTracked: number;
  dailyAverage: number;
  completionRatePct: number;
  activeStreakDays: number;
  bestDay: { date: string; label: string; completed: number } | null;
  peakWeekday: { weekday: string; avgCompleted: number } | null;
  trendDirection: 'up' | 'down' | 'flat';
  trendDeltaPct: number;
  totalFocusMinutes: number;
}

export interface BuildSeriesOptions {
  tasks?: TrendTaskInput[];
  dayflowTasks?: TrendTaskInput[];
  dayflowSubmissions?: TrendTaskInput[];
  focusSessions?: TrendFocusSessionInput[];
  rangeDays?: 7 | 14 | 30;
  referenceDate?: string; // YYYY-MM-DD
}

const WEEKDAY_LABELS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'] as const;
const MONTH_LABELS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'] as const;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export function formatLocalDateKey(d: Date = new Date()): string {
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function normalizeDateKey(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (DATE_RE.test(trimmed)) return trimmed;
  if (trimmed.length >= 10 && DATE_RE.test(trimmed.slice(0, 10))) {
    return trimmed.slice(0, 10);
  }
  return null;
}

export function parseDateKeyUTC(dateKey: string): Date {
  const [y, m, d] = dateKey.split('-').map(Number);
  return new Date(Date.UTC(y, (m || 1) - 1, d || 1));
}

export function shiftDateKey(dateKey: string, deltaDays: number): string {
  const dt = parseDateKeyUTC(dateKey);
  dt.setUTCDate(dt.getUTCDate() + deltaDays);
  const year = dt.getUTCFullYear();
  const month = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const day = String(dt.getUTCDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function formatShortDateLabel(dateKey: string): string {
  const dt = parseDateKeyUTC(dateKey);
  return `${MONTH_LABELS[dt.getUTCMonth()]} ${dt.getUTCDate()}`;
}

export function getIsoWeekdayIndex(dateKey: string): number {
  const dt = parseDateKeyUTC(dateKey);
  // getUTCDay(): 0=Sun, 1=Mon ... 6=Sat -> map to 0=Mon ... 6=Sun
  return (dt.getUTCDay() + 6) % 7;
}

export function resolveTaskDateKey(task: TrendTaskInput, fallbackDateKey: string): string {
  if (task.completed) {
    return (
      normalizeDateKey(task.completedAt) ||
      normalizeDateKey(task.dueDate) ||
      normalizeDateKey(task.date) ||
      normalizeDateKey(task.createdAt) ||
      fallbackDateKey
    );
  }
  return (
    normalizeDateKey(task.dueDate) ||
    normalizeDateKey(task.date) ||
    normalizeDateKey(task.createdAt) ||
    fallbackDateKey
  );
}

export function buildDailyProductivitySeries(options: BuildSeriesOptions): DailyProductivityPoint[] {
  const rangeDays = options.rangeDays === 7 || options.rangeDays === 30 ? options.rangeDays : 14;
  const endKey = normalizeDateKey(options.referenceDate) || formatLocalDateKey();
  const startKey = shiftDateKey(endKey, -(rangeDays - 1));

  const bucketMap = new Map<
    string,
    { completed: number; pending: number; focusMinutes: number }
  >();

  const dateKeys: string[] = [];
  for (let i = 0; i < rangeDays; i++) {
    const key = shiftDateKey(startKey, i);
    dateKeys.push(key);
    bucketMap.set(key, { completed: 0, pending: 0, focusMinutes: 0 });
  }

  const allTasks: TrendTaskInput[] = [
    ...(Array.isArray(options.tasks) ? options.tasks : []),
    ...(Array.isArray(options.dayflowTasks) ? options.dayflowTasks : []),
    ...(Array.isArray(options.dayflowSubmissions) ? options.dayflowSubmissions : []),
  ];

  for (const item of allTasks) {
    if (!item || typeof item !== 'object') continue;
    const key = resolveTaskDateKey(item, endKey);
    const bucket = bucketMap.get(key);
    if (!bucket) continue;
    if (item.completed) {
      bucket.completed += 1;
    } else {
      bucket.pending += 1;
    }
  }

  for (const session of Array.isArray(options.focusSessions) ? options.focusSessions : []) {
    if (!session || typeof session !== 'object') continue;
    const key = normalizeDateKey(session.date);
    if (!key) continue;
    const bucket = bucketMap.get(key);
    if (!bucket) continue;
    const mins = Number(session.minutes);
    if (Number.isFinite(mins) && mins > 0) {
      bucket.focusMinutes += Math.round(mins);
    }
  }

  const rawPoints = dateKeys.map((date) => {
    const bucket = bucketMap.get(date)!;
    const total = bucket.completed + bucket.pending;
    const completionRate = total > 0 ? Math.round((bucket.completed / total) * 100) : 0;
    const weekdayIndex = getIsoWeekdayIndex(date);
    return {
      date,
      label: formatShortDateLabel(date),
      shortWeekday: WEEKDAY_LABELS[weekdayIndex],
      weekdayIndex,
      completed: bucket.completed,
      pending: bucket.pending,
      total,
      completionRate,
      rollingAvg: 0,
      focusMinutes: bucket.focusMinutes,
    };
  });

  // Compute 3-day trailing moving average of completed tasks
  return rawPoints.map((pt, idx) => {
    const windowStart = Math.max(0, idx - 2);
    let sum = 0;
    let count = 0;
    for (let j = windowStart; j <= idx; j++) {
      sum += rawPoints[j].completed;
      count += 1;
    }
    return {
      ...pt,
      rollingAvg: Math.round((sum / count) * 10) / 10,
    };
  });
}

export function buildWeekdayPattern(series: DailyProductivityPoint[]): WeekdayProductivityPoint[] {
  const buckets = WEEKDAY_LABELS.map((weekday, weekdayIndex) => ({
    weekday,
    weekdayIndex,
    totalCompleted: 0,
    rateSum: 0,
    rateDays: 0,
    sampleDays: 0,
  }));

  for (const pt of series) {
    const b = buckets[pt.weekdayIndex];
    if (!b) continue;
    b.totalCompleted += pt.completed;
    b.sampleDays += 1;
    if (pt.total > 0) {
      b.rateSum += pt.completionRate;
      b.rateDays += 1;
    }
  }

  const withAvg = buckets.map((b) => ({
    weekday: b.weekday,
    weekdayIndex: b.weekdayIndex,
    totalCompleted: b.totalCompleted,
    avgCompleted: b.sampleDays > 0 ? Math.round((b.totalCompleted / b.sampleDays) * 10) / 10 : 0,
    avgCompletionRate: b.rateDays > 0 ? Math.round(b.rateSum / b.rateDays) : 0,
    sampleDays: b.sampleDays,
    isPeak: false,
  }));

  const maxAvg = Math.max(...withAvg.map((w) => w.avgCompleted), 0);
  if (maxAvg > 0) {
    let peakMarked = false;
    for (const item of withAvg) {
      if (!peakMarked && item.avgCompleted === maxAvg) {
        item.isPeak = true;
        peakMarked = true;
      }
    }
  }

  return withAvg;
}

export function computeProductivitySummary(
  series: DailyProductivityPoint[],
  weekdayPattern: WeekdayProductivityPoint[]
): ProductivitySummary {
  if (series.length === 0) {
    return {
      totalCompleted: 0,
      totalTracked: 0,
      dailyAverage: 0,
      completionRatePct: 0,
      activeStreakDays: 0,
      bestDay: null,
      peakWeekday: null,
      trendDirection: 'flat',
      trendDeltaPct: 0,
      totalFocusMinutes: 0,
    };
  }

  let totalCompleted = 0;
  let totalTracked = 0;
  let totalFocusMinutes = 0;
  let bestDay: { date: string; label: string; completed: number } | null = null;

  for (const pt of series) {
    totalCompleted += pt.completed;
    totalTracked += pt.total;
    totalFocusMinutes += pt.focusMinutes;
    if (pt.completed > 0 && (!bestDay || pt.completed >= bestDay.completed)) {
      bestDay = { date: pt.date, label: pt.label, completed: pt.completed };
    }
  }

  const dailyAverage = Math.round((totalCompleted / series.length) * 10) / 10;
  const completionRatePct = totalTracked > 0 ? Math.round((totalCompleted / totalTracked) * 100) : 0;

  // Active streak: consecutive days ending at the latest day (or previous day if today is still 0)
  let activeStreakDays = 0;
  let cursor = series.length - 1;
  if (cursor >= 0 && series[cursor].completed === 0) {
    cursor -= 1;
  }
  while (cursor >= 0 && series[cursor].completed > 0) {
    activeStreakDays += 1;
    cursor -= 1;
  }

  // Trend delta comparing second half vs first half of window
  const mid = Math.floor(series.length / 2);
  const firstHalf = series.slice(0, mid);
  const secondHalf = series.slice(mid);
  const firstAvg =
    firstHalf.length > 0
      ? firstHalf.reduce((acc, item) => acc + item.completed, 0) / firstHalf.length
      : 0;
  const secondAvg =
    secondHalf.length > 0
      ? secondHalf.reduce((acc, item) => acc + item.completed, 0) / secondHalf.length
      : 0;

  let trendDeltaPct = 0;
  let trendDirection: 'up' | 'down' | 'flat' = 'flat';
  if (firstAvg === 0 && secondAvg > 0) {
    trendDeltaPct = 100;
    trendDirection = 'up';
  } else if (firstAvg > 0) {
    trendDeltaPct = Math.round(((secondAvg - firstAvg) / firstAvg) * 100);
    if (trendDeltaPct > 3) trendDirection = 'up';
    else if (trendDeltaPct < -3) trendDirection = 'down';
  }

  const peakItem = weekdayPattern.find((w) => w.isPeak) || null;
  const peakWeekday =
    peakItem && peakItem.avgCompleted > 0
      ? { weekday: peakItem.weekday, avgCompleted: peakItem.avgCompleted }
      : null;

  return {
    totalCompleted,
    totalTracked,
    dailyAverage,
    completionRatePct,
    activeStreakDays,
    bestDay,
    peakWeekday,
    trendDirection,
    trendDeltaPct,
    totalFocusMinutes,
  };
}

/**
 * Deterministic 30-day sample dataset used ONLY when the user explicitly toggles
 * "Preview Sample Trends" on an empty workspace.
 */
export function generateSampleProductivityData(referenceDate: string = formatLocalDateKey()): {
  tasks: TrendTaskInput[];
  focusSessions: TrendFocusSessionInput[];
} {
  const endKey = normalizeDateKey(referenceDate) || formatLocalDateKey();
  // Realistic engineering rhythm: stronger Tue-Thu, lighter Sun, gentle upward momentum
  const weekdayBase = [4, 5, 6, 5, 4, 2, 1]; // Mon..Sun
  const pendingPattern = [1, 1, 0, 1, 2, 1, 1];
  const categories = ['Engineering', 'Academics', 'Career', 'Personal'];

  const tasks: TrendTaskInput[] = [];
  const focusSessions: TrendFocusSessionInput[] = [];

  for (let offset = 29; offset >= 0; offset--) {
    const dateKey = shiftDateKey(endKey, -offset);
    const wd = getIsoWeekdayIndex(dateKey);
    const weekBoost = offset < 10 ? 1 : 0;
    const wave = (29 - offset) % 4 === 0 ? 1 : 0;
    const completedCount = Math.max(0, weekdayBase[wd] + weekBoost + (wd === 6 ? 0 : wave - 1));
    const pendingCount = offset <= 2 ? pendingPattern[wd] + 1 : pendingPattern[wd];

    for (let i = 0; i < completedCount; i++) {
      tasks.push({
        id: `sample-c-${dateKey}-${i}`,
        title: `Completed Sprint Item ${i + 1}`,
        category: categories[(offset + i) % categories.length],
        dueDate: dateKey,
        completedAt: dateKey,
        completed: true,
      });
    }

    for (let j = 0; j < pendingCount; j++) {
      tasks.push({
        id: `sample-p-${dateKey}-${j}`,
        title: `Queued Deliverable ${j + 1}`,
        category: categories[(offset + j + 1) % categories.length],
        dueDate: dateKey,
        completedAt: null,
        completed: false,
      });
    }

    if (completedCount > 0) {
      focusSessions.push({
        date: dateKey,
        minutes: completedCount * 25 + (wd === 2 ? 25 : 0),
      });
    }
  }

  return { tasks, focusSessions };
}
