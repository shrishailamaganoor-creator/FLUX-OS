/**
 * @fileoverview Unified event bus and localStorage persistence layer for FLUX-OS.
 *
 * Synchronizes cross-module state changes via browser `CustomEvent`s and
 * persists key telemetry, focus quota, home stream milestones, study/roadmap
 * progress, daily habit check-ins, and 1-tap bio-status across reloads.
 *
 * SSR- and test-safe: guards `window`, `CustomEvent`, and `localStorage` with
 * in-memory fallbacks when running outside a browser environment.
 */

/**
 * Valid 1-tap user status values for the Home Stream / Pulse tab.
 * @readonly
 * @enum {string}
 */
export const FLUX_STATUSES = Object.freeze({
  SHARP: 'Sharp',
  STEADY: 'Steady',
  DRAINED: 'Drained',
});

/**
 * Set of allowed status strings for fast validation.
 * @type {ReadonlySet<string>}
 */
const VALID_STATUS_SET = new Set(Object.values(FLUX_STATUSES));

/**
 * Canonical `localStorage` keys managed by `FluxEventBus`.
 * @readonly
 * @enum {string}
 */
export const FLUX_STORAGE_KEYS = Object.freeze({
  HOME_STREAM: 'flux_home_stream',
  DEEP_WORK_QUOTA: 'flux_deep_work_quota',
  TELEMETRY_STREAKS: 'flux_telemetry_streaks',
  ROADMAP_PROGRESS: 'flux_roadmap_progress',
  HABIT_CHECKINS: 'flux_habit_checkins',
  USER_STATUS: 'flux_user_status',
});

/**
 * Canonical `CustomEvent` names dispatched by `FluxEventBus`.
 * @readonly
 * @enum {string}
 */
export const FLUX_EVENTS = Object.freeze({
  FOCUS_COMPLETED: 'flux:focus:completed',
  DEEP_WORK_UPDATED: 'flux:deepwork:updated',
  STREAK_UPDATED: 'flux:streak:updated',
  HOME_STREAM_UPDATED: 'flux:homestream:updated',
  STUDY_TASK_COMPLETED: 'flux:study:task-completed',
  ROADMAP_UPDATED: 'flux:roadmap:updated',
  HABIT_CHECKED_IN: 'flux:habit:checked-in',
  STATUS_CHANGED: 'flux:status:changed',
  STATE_RESET: 'flux:state:reset',
});

const MAX_HOME_STREAM_ITEMS = 100;
const MAX_STREAK_HISTORY_DAYS = 365;
const DEFAULT_DAILY_QUOTA_MINUTES = 120;

/**
 * Format a Date into local `YYYY-MM-DD` key.
 * @param {Date} [date=new Date()]
 * @returns {string}
 */
export function getTodayKey(date = new Date()) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/**
 * Format yesterday's date relative to `date` into local `YYYY-MM-DD` key.
 * @param {Date} [date=new Date()]
 * @returns {string}
 */
function getYesterdayKey(date = new Date()) {
  const prev = new Date(date.getFullYear(), date.getMonth(), date.getDate() - 1);
  return getTodayKey(prev);
}

/**
 * Generate a lightweight unique ID for stream cards and events.
 * @param {string} [prefix='flux']
 * @returns {string}
 */
function createId(prefix = 'flux') {
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
}

function isPlainObject(value) {
  return Boolean(value && typeof value === 'object' && !Array.isArray(value));
}

function pickLatestIso(a, b) {
  if (!a) return b || null;
  if (!b) return a || null;
  const ta = Date.parse(a);
  const tb = Date.parse(b);
  if (Number.isFinite(ta) && Number.isFinite(tb)) {
    return tb > ta ? b : a;
  }
  return b > a ? b : a;
}

/**
 * Create a safe storage adapter wrapping `localStorage` with an in-memory fallback.
 * @param {Storage|null} [customStorage]
 * @returns {{ getItem: (key: string) => string|null, setItem: (key: string, val: string) => void, removeItem: (key: string) => void }}
 */
function createSafeStorage(customStorage) {
  const memoryFallback = new Map();

  const getNativeStorage = () => {
    if (customStorage !== undefined) return customStorage;
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        return window.localStorage;
      }
      if (typeof globalThis !== 'undefined' && globalThis.localStorage) {
        return globalThis.localStorage;
      }
    } catch {
      return null;
    }
    return null;
  };

  return {
    getItem(key) {
      const store = getNativeStorage();
      if (store) {
        try {
          return store.getItem(key);
        } catch {
          // Fall through to memory store if storage access is blocked.
        }
      }
      return memoryFallback.has(key) ? memoryFallback.get(key) : null;
    },
    setItem(key, value) {
      const store = getNativeStorage();
      if (store) {
        try {
          store.setItem(key, value);
          return;
        } catch {
          // Fall through to memory store on quota/security errors.
        }
      }
      memoryFallback.set(key, String(value));
    },
    removeItem(key) {
      const store = getNativeStorage();
      if (store) {
        try {
          store.removeItem(key);
          return;
        } catch {
          // Fall through to memory store.
        }
      }
      memoryFallback.delete(key);
    },
  };
}

/**
 * @typedef {Object} DeepWorkQuotaState
 * @property {string} date - Active `YYYY-MM-DD` date for daily counters.
 * @property {number} completedMinutes - Deep-work minutes logged today.
 * @property {number} sessionsCompleted - Focus/Blockit sessions completed today.
 * @property {number} dailyGoalMinutes - Target deep-work minutes per day.
 * @property {number} totalMinutesAllTime - Cumulative deep-work minutes.
 * @property {number} totalSessionsAllTime - Cumulative completed sessions.
 * @property {string|null} lastSessionAt - ISO timestamp of last completed session.
 */

/**
 * @typedef {Object} TelemetryStreakState
 * @property {number} currentStreak - Consecutive active days ending today or yesterday.
 * @property {number} longestStreak - Highest recorded streak.
 * @property {string|null} lastActiveDate - Most recent active `YYYY-MM-DD`.
 * @property {string[]} activeDates - Deduplicated list of active `YYYY-MM-DD` dates.
 */

/**
 * @typedef {Object} HomeStreamCard
 * @property {string} id
 * @property {string} type
 * @property {string} title
 * @property {string} [subtitle]
 * @property {string} timestamp - ISO 8601 timestamp.
 * @property {string} date - `YYYY-MM-DD` key.
 * @property {number} [minutes]
 * @property {string} [mode]
 * @property {boolean} [blockitLocked]
 * @property {number} [streak]
 * @property {number} [quotaProgress]
 */

/**
 * @typedef {Object} RoadmapEntry
 * @property {string} id
 * @property {string} title
 * @property {number} completedTasks
 * @property {number} totalTasks
 * @property {number} percentage
 * @property {string[]} completedTaskIds
 * @property {string|null} lastUpdatedAt
 */

/**
 * @typedef {Object} HabitCheckinEntry
 * @property {string} id
 * @property {string} name
 * @property {Record<string, boolean>} logs - Map of `YYYY-MM-DD` -> `true`.
 * @property {number} countToday
 * @property {string|null} lastCheckedInDate
 * @property {string|null} lastCheckedIn
 */

/**
 * @typedef {Object} UserStatusState
 * @property {'Sharp'|'Steady'|'Drained'} status
 * @property {string|null} updatedAt
 * @property {string|null} date
 * @property {string} note
 * @property {string} source
 */

/**
 * Unified event bus & state synchronizer for FLUX-OS.
 */
export class FluxEventBus {
  /**
   * @param {Object} [options]
   * @param {Storage|null} [options.storage] - Optional custom `Storage` implementation (useful for tests).
   * @param {EventTarget|null} [options.eventTarget] - Optional `EventTarget` (defaults to `window` in browsers).
   */
  constructor(options = {}) {
    this._storage = createSafeStorage(options.storage);
    this._fallbackTarget = typeof EventTarget !== 'undefined' ? new EventTarget() : null;
    this._customTarget = options.eventTarget ?? null;
    /** @type {Map<Function, Function>} */
    this._listenerWrappers = new Map();
  }

  /**
   * Resolve the active `EventTarget` for dispatching and listening.
   * @private
   * @returns {EventTarget|null}
   */
  _getEventTarget() {
    if (this._customTarget) return this._customTarget;
    if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
      return window;
    }
    return this._fallbackTarget;
  }

  /**
   * Read and JSON-parse a persisted key safely.
   * @private
   * @template T
   * @param {string} key
   * @param {T} fallback
   * @returns {T}
   */
  _readJSON(key, fallback) {
    const raw = this._storage.getItem(key);
    if (!raw) return fallback;
    try {
      const parsed = JSON.parse(raw);
      return parsed ?? fallback;
    } catch {
      return fallback;
    }
  }

  /**
   * JSON-serialize and persist a value safely.
   * @private
   * @param {string} key
   * @param {unknown} value
   */
  _writeJSON(key, value) {
    this._storage.setItem(key, JSON.stringify(value));
  }

  /**
   * Dispatch a `CustomEvent` with the given detail payload.
   * @template T
   * @param {string} eventName
   * @param {T} [detail]
   * @returns {boolean} True if event was dispatched.
   */
  emit(eventName, detail) {
    const target = this._getEventTarget();
    if (!target || typeof target.dispatchEvent !== 'function') {
      return false;
    }

    const EventCtor =
      (typeof window !== 'undefined' && typeof window.CustomEvent === 'function' && window.CustomEvent) ||
      (typeof CustomEvent === 'function' && CustomEvent) ||
      null;

    if (!EventCtor) {
      return false;
    }

    const evt = new EventCtor(eventName, { detail });
    return target.dispatchEvent(evt);
  }

  /**
   * Subscribe to a FLUX event. Handler receives `(detail, event)`.
   * @template T
   * @param {string} eventName
   * @param {(detail: T, event: CustomEvent<T>) => void} handler
   * @returns {() => void} Unsubscribe function.
   */
  on(eventName, handler) {
    const target = this._getEventTarget();
    if (!target || typeof target.addEventListener !== 'function' || typeof handler !== 'function') {
      return () => {};
    }

    const wrapped = (event) => {
      handler(event?.detail, event);
    };

    this._listenerWrappers.set(handler, wrapped);
    target.addEventListener(eventName, wrapped);

    return () => this.off(eventName, handler);
  }

  /**
   * Unsubscribe a previously registered handler.
   * @param {string} eventName
   * @param {Function} handler
   */
  off(eventName, handler) {
    const target = this._getEventTarget();
    if (!target || typeof target.removeEventListener !== 'function') return;
    const wrapped = this._listenerWrappers.get(handler) || handler;
    target.removeEventListener(eventName, wrapped);
    this._listenerWrappers.delete(handler);
  }

  // ---------------------------------------------------------------------------
  // 1. Focus / Blockit Timer Completion -> Quota + Streaks + Home Stream
  // ---------------------------------------------------------------------------

  /**
   * Read the current Deep-Work Quota state, rolling over daily counters if the date changed.
   * @param {Date} [now=new Date()]
   * @returns {DeepWorkQuotaState}
   */
  getDeepWorkQuota(now = new Date()) {
    const todayKey = getTodayKey(now);
    const stored = this._readJSON(FLUX_STORAGE_KEYS.DEEP_WORK_QUOTA, null);

    if (!stored || typeof stored !== 'object') {
      return {
        date: todayKey,
        completedMinutes: 0,
        sessionsCompleted: 0,
        dailyGoalMinutes: DEFAULT_DAILY_QUOTA_MINUTES,
        totalMinutesAllTime: 0,
        totalSessionsAllTime: 0,
        lastSessionAt: null,
      };
    }

    const isSameDay = stored.date === todayKey;
    return {
      date: todayKey,
      completedMinutes: isSameDay ? Number(stored.completedMinutes) || 0 : 0,
      sessionsCompleted: isSameDay ? Number(stored.sessionsCompleted) || 0 : 0,
      dailyGoalMinutes: Number(stored.dailyGoalMinutes) || DEFAULT_DAILY_QUOTA_MINUTES,
      totalMinutesAllTime: Number(stored.totalMinutesAllTime) || 0,
      totalSessionsAllTime: Number(stored.totalSessionsAllTime) || 0,
      lastSessionAt: stored.lastSessionAt || null,
    };
  }

  /**
   * Update the daily Deep-Work Quota target in minutes.
   * @param {number} goalMinutes
   * @returns {DeepWorkQuotaState}
   */
  setDeepWorkGoal(goalMinutes) {
    const minutes = Math.max(1, Math.round(Number(goalMinutes) || DEFAULT_DAILY_QUOTA_MINUTES));
    const next = {
      ...this.getDeepWorkQuota(),
      dailyGoalMinutes: minutes,
    };
    this._writeJSON(FLUX_STORAGE_KEYS.DEEP_WORK_QUOTA, next);
    this.emit(FLUX_EVENTS.DEEP_WORK_UPDATED, next);
    return next;
  }

  /**
   * Read persisted Telemetry Streak state.
   * @returns {TelemetryStreakState}
   */
  getTelemetryStreaks() {
    const stored = this._readJSON(FLUX_STORAGE_KEYS.TELEMETRY_STREAKS, null);
    if (!stored || typeof stored !== 'object') {
      return {
        currentStreak: 0,
        longestStreak: 0,
        lastActiveDate: null,
        activeDates: [],
      };
    }
    return {
      currentStreak: Number(stored.currentStreak) || 0,
      longestStreak: Number(stored.longestStreak) || 0,
      lastActiveDate: stored.lastActiveDate || null,
      activeDates: Array.isArray(stored.activeDates) ? stored.activeDates : [],
    };
  }

  /**
   * Read persisted Home Stream cards (`flux_home_stream`).
   * @param {number} [limit] - Optional max number of recent cards to return.
   * @returns {HomeStreamCard[]}
   */
  getHomeStream(limit) {
    const items = this._readJSON(FLUX_STORAGE_KEYS.HOME_STREAM, []);
    const list = Array.isArray(items) ? items : [];
    if (typeof limit === 'number' && limit >= 0) {
      return list.slice(0, limit);
    }
    return list;
  }

  /**
   * Prepend a card to the Home Stream (`flux_home_stream`) and broadcast update.
   * @param {Partial<HomeStreamCard>} card
   * @returns {HomeStreamCard}
   */
  postHomeStreamCard(card) {
    const now = new Date();
    const entry = {
      id: card.id || createId('ms'),
      type: card.type || 'milestone',
      title: card.title || 'Milestone Recorded',
      subtitle: card.subtitle || '',
      timestamp: card.timestamp || now.toISOString(),
      date: card.date || getTodayKey(now),
      ...card,
    };

    const existing = this.getHomeStream();
    const next = [entry, ...existing].slice(0, MAX_HOME_STREAM_ITEMS);
    this._writeJSON(FLUX_STORAGE_KEYS.HOME_STREAM, next);
    this.emit(FLUX_EVENTS.HOME_STREAM_UPDATED, { card: entry, stream: next });
    return entry;
  }

  /**
   * Clear all Home Stream cards.
   */
  clearHomeStream() {
    this._writeJSON(FLUX_STORAGE_KEYS.HOME_STREAM, []);
    this.emit(FLUX_EVENTS.HOME_STREAM_UPDATED, { card: null, stream: [] });
  }

  /**
   * Handle Focus / Blockit timer completion:
   * 1. Increments Deep-Work Quota (`flux_deep_work_quota`).
   * 2. Updates Telemetry Streaks (`flux_telemetry_streaks`).
   * 3. Posts a milestone card to the Home Stream (`flux_home_stream`).
   *
   * @param {Object} [payload]
   * @param {number} [payload.minutes=25] - Duration of completed session in minutes.
   * @param {string} [payload.mode='focus'] - Timer mode (e.g. 'focus', 'pomodoro', 'blockit').
   * @param {string} [payload.label='Deep Work Session'] - Task or session label.
   * @param {boolean} [payload.blockitLocked=false] - Whether Blockit Lock was active.
   * @param {Date|string} [payload.completedAt] - Optional completion timestamp.
   * @returns {{ session: Object, quota: DeepWorkQuotaState, streak: TelemetryStreakState, milestone: HomeStreamCard }}
   */
  completeFocusSession(payload = {}) {
    const now = payload.completedAt ? new Date(payload.completedAt) : new Date();
    const todayKey = getTodayKey(now);
    const yesterdayKey = getYesterdayKey(now);
    const isoNow = now.toISOString();

    const minutes = Math.max(1, Math.round(Number(payload.minutes) || 25));
    const mode = payload.mode || 'focus';
    const label = payload.label || 'Deep Work Session';
    const blockitLocked = Boolean(payload.blockitLocked);

    // 1. Increment Deep-Work Quota
    const prevQuota = this.getDeepWorkQuota(now);
    const nextQuota = {
      ...prevQuota,
      date: todayKey,
      completedMinutes: prevQuota.completedMinutes + minutes,
      sessionsCompleted: prevQuota.sessionsCompleted + 1,
      totalMinutesAllTime: prevQuota.totalMinutesAllTime + minutes,
      totalSessionsAllTime: prevQuota.totalSessionsAllTime + 1,
      lastSessionAt: isoNow,
    };
    this._writeJSON(FLUX_STORAGE_KEYS.DEEP_WORK_QUOTA, nextQuota);
    this.emit(FLUX_EVENTS.DEEP_WORK_UPDATED, nextQuota);

    // 2. Update Telemetry Streaks
    const prevStreak = this.getTelemetryStreaks();
    let currentStreak = prevStreak.currentStreak;
    if (prevStreak.lastActiveDate === todayKey) {
      currentStreak = Math.max(1, prevStreak.currentStreak);
    } else if (prevStreak.lastActiveDate === yesterdayKey) {
      currentStreak = prevStreak.currentStreak + 1;
    } else {
      currentStreak = 1;
    }

    const activeDates = prevStreak.activeDates.includes(todayKey)
      ? prevStreak.activeDates
      : [...prevStreak.activeDates, todayKey].slice(-MAX_STREAK_HISTORY_DAYS);

    const nextStreak = {
      currentStreak,
      longestStreak: Math.max(prevStreak.longestStreak, currentStreak),
      lastActiveDate: todayKey,
      activeDates,
    };
    this._writeJSON(FLUX_STORAGE_KEYS.TELEMETRY_STREAKS, nextStreak);
    this.emit(FLUX_EVENTS.STREAK_UPDATED, nextStreak);

    // 3. Post Milestone Card to Home Stream
    const quotaProgress = Math.min(
      100,
      Math.round((nextQuota.completedMinutes / Math.max(1, nextQuota.dailyGoalMinutes)) * 100)
    );
    const milestone = this.postHomeStreamCard({
      type: 'focus_milestone',
      title: blockitLocked
        ? `Blockit Lock Complete · ${minutes}m`
        : `Focus Session Complete · ${minutes}m`,
      subtitle: label,
      minutes,
      mode,
      blockitLocked,
      streak: nextStreak.currentStreak,
      quotaProgress,
      timestamp: isoNow,
      date: todayKey,
    });

    const session = {
      minutes,
      mode,
      label,
      blockitLocked,
      completedAt: isoNow,
      date: todayKey,
    };

    const result = {
      session,
      quota: nextQuota,
      streak: nextStreak,
      milestone,
    };

    this.emit(FLUX_EVENTS.FOCUS_COMPLETED, result);
    return result;
  }

  // ---------------------------------------------------------------------------
  // 2. Study Vault Task Completion -> Roadmap/Trajectory + Daily Habit Check-in
  // ---------------------------------------------------------------------------

  /**
   * Read persisted Roadmap / Trajectory progress entries.
   * @param {string} [roadmapId] - Optional roadmap ID to return a single entry.
   * @returns {Record<string, RoadmapEntry>|RoadmapEntry|null}
   */
  getRoadmapProgress(roadmapId) {
    const store = this._readJSON(FLUX_STORAGE_KEYS.ROADMAP_PROGRESS, {});
    const map = store && typeof store === 'object' ? store : {};
    if (roadmapId !== undefined) {
      return map[roadmapId] || null;
    }
    return map;
  }

  /**
   * Set or initialize total task target for a Roadmap / Trajectory progress bar.
   * @param {string} roadmapId
   * @param {number} totalTasks
   * @param {string} [title]
   * @returns {RoadmapEntry}
   */
  setRoadmapTarget(roadmapId, totalTasks, title) {
    const id = roadmapId || 'default';
    const all = /** @type {Record<string, RoadmapEntry>} */ ({ ...this.getRoadmapProgress() });
    const existing = all[id] || {
      id,
      title: title || id,
      completedTasks: 0,
      totalTasks: 1,
      percentage: 0,
      completedTaskIds: [],
      lastUpdatedAt: null,
    };

    const total = Math.max(1, Math.round(Number(totalTasks) || existing.totalTasks || 1));
    const completed = Math.min(existing.completedTasks, total);
    const next = {
      ...existing,
      title: title || existing.title,
      totalTasks: total,
      completedTasks: completed,
      percentage: Math.min(100, Math.round((completed / total) * 100)),
      lastUpdatedAt: new Date().toISOString(),
    };

    all[id] = next;
    this._writeJSON(FLUX_STORAGE_KEYS.ROADMAP_PROGRESS, all);
    this.emit(FLUX_EVENTS.ROADMAP_UPDATED, { roadmapId: id, roadmap: next, allRoadmaps: all });
    return next;
  }

  /**
   * Read persisted daily Habit check-ins.
   * @returns {Record<string, HabitCheckinEntry>}
   */
  getHabitCheckins() {
    const store = this._readJSON(FLUX_STORAGE_KEYS.HABIT_CHECKINS, {});
    return store && typeof store === 'object' ? store : {};
  }

  /**
   * Check whether a specific habit has been checked in today.
   * @param {string} [habitId='study-vault']
   * @param {Date} [now=new Date()]
   * @returns {boolean}
   */
  isHabitDoneToday(habitId = 'study-vault', now = new Date()) {
    const checkins = this.getHabitCheckins();
    const entry = checkins[habitId];
    if (!entry || !entry.logs) return false;
    return Boolean(entry.logs[getTodayKey(now)]);
  }

  /**
   * Handle Study Vault task completion:
   * 1. Updates Roadmap / Trajectory progress bars (`flux_roadmap_progress`).
   * 2. Logs a daily Habit check-in (`flux_habit_checkins`).
   *
   * @param {Object} [payload]
   * @param {string} [payload.taskId] - Unique task identifier (prevents duplicate roadmap increments).
   * @param {string} [payload.title='Study Vault Task'] - Task title.
   * @param {string} [payload.subject='General'] - Course/subject tag.
   * @param {string} [payload.roadmapId='default'] - Target roadmap/trajectory ID.
   * @param {string} [payload.roadmapTitle] - Display title for the roadmap if newly created.
   * @param {number} [payload.totalTasks] - Optional total tasks in this roadmap for percentage calculation.
   * @param {string} [payload.habitId='study-vault'] - Habit ID to check in for today.
   * @param {string} [payload.habitName='Study Vault Practice'] - Habit display name.
   * @param {Date|string} [payload.completedAt] - Optional completion timestamp.
   * @returns {{ task: Object, roadmap: RoadmapEntry, habit: HabitCheckinEntry }}
   */
  completeStudyTask(payload = {}) {
    const now = payload.completedAt ? new Date(payload.completedAt) : new Date();
    const todayKey = getTodayKey(now);
    const isoNow = now.toISOString();

    const taskId = payload.taskId || null;
    const title = payload.title || 'Study Vault Task';
    const subject = payload.subject || 'General';
    const roadmapId = payload.roadmapId || 'default';
    const habitId = payload.habitId || 'study-vault';
    const habitName = payload.habitName || 'Study Vault Practice';

    // 1. Update Roadmap / Trajectory Progress
    const allRoadmaps = /** @type {Record<string, RoadmapEntry>} */ ({ ...this.getRoadmapProgress() });
    const prevRoadmap = allRoadmaps[roadmapId] || {
      id: roadmapId,
      title: payload.roadmapTitle || (roadmapId === 'default' ? 'Study Trajectory' : roadmapId),
      completedTasks: 0,
      totalTasks: Math.max(1, Number(payload.totalTasks) || 1),
      percentage: 0,
      completedTaskIds: [],
      lastUpdatedAt: null,
    };

    const alreadyCounted = Boolean(taskId && prevRoadmap.completedTaskIds.includes(taskId));
    const nextCompletedTaskIds =
      taskId && !alreadyCounted
        ? [...prevRoadmap.completedTaskIds, taskId]
        : prevRoadmap.completedTaskIds;

    const nextCompletedTasks = alreadyCounted
      ? prevRoadmap.completedTasks
      : prevRoadmap.completedTasks + 1;

    const nextTotalTasks = Math.max(
      Number(payload.totalTasks) || prevRoadmap.totalTasks || 1,
      nextCompletedTasks
    );

    const nextRoadmap = {
      ...prevRoadmap,
      title: payload.roadmapTitle || prevRoadmap.title,
      completedTasks: nextCompletedTasks,
      totalTasks: nextTotalTasks,
      percentage: Math.min(100, Math.round((nextCompletedTasks / nextTotalTasks) * 100)),
      completedTaskIds: nextCompletedTaskIds,
      lastUpdatedAt: isoNow,
    };

    allRoadmaps[roadmapId] = nextRoadmap;
    this._writeJSON(FLUX_STORAGE_KEYS.ROADMAP_PROGRESS, allRoadmaps);
    this.emit(FLUX_EVENTS.ROADMAP_UPDATED, {
      roadmapId,
      roadmap: nextRoadmap,
      allRoadmaps,
    });

    // 2. Update Daily Habit Check-ins
    const allHabits = { ...this.getHabitCheckins() };
    const prevHabit = allHabits[habitId] || {
      id: habitId,
      name: habitName,
      logs: {},
      countToday: 0,
      lastCheckedInDate: null,
      lastCheckedIn: null,
    };

    const prevCountToday = prevHabit.lastCheckedInDate === todayKey ? Number(prevHabit.countToday) || 0 : 0;
    const nextHabit = {
      ...prevHabit,
      name: habitName || prevHabit.name,
      logs: {
        ...(prevHabit.logs || {}),
        [todayKey]: true,
      },
      countToday: prevCountToday + 1,
      lastCheckedInDate: todayKey,
      lastCheckedIn: isoNow,
    };

    allHabits[habitId] = nextHabit;
    this._writeJSON(FLUX_STORAGE_KEYS.HABIT_CHECKINS, allHabits);
    this.emit(FLUX_EVENTS.HABIT_CHECKED_IN, {
      habitId,
      habit: nextHabit,
      date: todayKey,
      allHabits,
    });

    const task = {
      taskId,
      title,
      subject,
      roadmapId,
      completedAt: isoNow,
      date: todayKey,
    };

    const result = {
      task,
      roadmap: nextRoadmap,
      habit: nextHabit,
    };

    this.emit(FLUX_EVENTS.STUDY_TASK_COMPLETED, result);
    return result;
  }

  // ---------------------------------------------------------------------------
  // 3. 1-Tap Status Selector ("Sharp" | "Steady" | "Drained")
  // ---------------------------------------------------------------------------

  /**
   * Read the persisted 1-tap user status for the Home Stream / Pulse tab.
   * @returns {UserStatusState}
   */
  getStatus() {
    const stored = this._readJSON(FLUX_STORAGE_KEYS.USER_STATUS, null);
    if (!stored || typeof stored !== 'object' || !VALID_STATUS_SET.has(stored.status)) {
      return {
        status: FLUX_STATUSES.STEADY,
        updatedAt: null,
        date: null,
        note: '',
        source: 'default',
      };
    }

    return {
      status: stored.status,
      updatedAt: stored.updatedAt || null,
      date: stored.date || null,
      note: stored.note || '',
      source: stored.source || 'pulse',
    };
  }

  /**
   * Set and broadcast the 1-tap user status ("Sharp" | "Steady" | "Drained").
   * Persists to `flux_user_status` and emits `flux:status:changed`.
   *
   * @param {'Sharp'|'Steady'|'Drained'} status
   * @param {Object} [meta]
   * @param {string} [meta.note=''] - Optional context note.
   * @param {string} [meta.source='pulse'] - Originating module ('home' | 'pulse').
   * @returns {UserStatusState}
   */
  setStatus(status, meta = {}) {
    if (!VALID_STATUS_SET.has(status)) {
      throw new TypeError(
        `Invalid FLUX status "${status}". Expected one of: ${Array.from(VALID_STATUS_SET).join(', ')}.`
      );
    }

    const now = new Date();
    const next = {
      status,
      updatedAt: now.toISOString(),
      date: getTodayKey(now),
      note: meta.note || '',
      source: meta.source || 'pulse',
    };

    this._writeJSON(FLUX_STORAGE_KEYS.USER_STATUS, next);
    this.emit(FLUX_EVENTS.STATUS_CHANGED, next);
    return next;
  }

  // ---------------------------------------------------------------------------
  // Utilities
  // ---------------------------------------------------------------------------

  /**
   * Return a full snapshot of all persisted FLUX-OS bus state.
   * @returns {{
   *   quota: DeepWorkQuotaState,
   *   streak: TelemetryStreakState,
   *   homeStream: HomeStreamCard[],
   *   roadmaps: Record<string, RoadmapEntry>,
   *   habits: Record<string, HabitCheckinEntry>,
   *   status: UserStatusState
   * }}
   */
  getSnapshot() {
    return {
      quota: this.getDeepWorkQuota(),
      streak: this.getTelemetryStreaks(),
      homeStream: this.getHomeStream(),
      roadmaps: /** @type {Record<string, RoadmapEntry>} */ (this.getRoadmapProgress()),
      habits: this.getHabitCheckins(),
      status: this.getStatus(),
    };
  }

  /**
   * Import (merge or replace) a FLUX-OS bus snapshot, persist all slices, and emit update events.
   * Validates `snapshot` safely so partial or malformed slices never corrupt storage.
   *
   * @param {Partial<ReturnType<FluxEventBus['getSnapshot']>>} snapshot
   * @param {'merge'|'replace'} [mode='merge']
   * @returns {ReturnType<FluxEventBus['getSnapshot']>}
   */
  importSnapshot(snapshot, mode = 'merge') {
    if (!isPlainObject(snapshot)) {
      return this.getSnapshot();
    }

    const activeMode = mode === 'replace' ? 'replace' : 'merge';
    const todayKey = getTodayKey();

    // 1. Deep-Work Quota
    const curQuota = this.getDeepWorkQuota();
    const hasIncQuota = isPlainObject(snapshot.quota);
    let nextQuota = curQuota;
    if (hasIncQuota) {
      const q = snapshot.quota;
      const qDate = typeof q.date === 'string' && q.date ? q.date : todayKey;
      const qSameDay = qDate === todayKey;
      const incCompletedMin = qSameDay ? Math.max(0, Math.round(Number(q.completedMinutes) || 0)) : 0;
      const incSessions = qSameDay ? Math.max(0, Math.round(Number(q.sessionsCompleted) || 0)) : 0;
      const incGoal = Math.max(1, Math.round(Number(q.dailyGoalMinutes) || DEFAULT_DAILY_QUOTA_MINUTES));
      const incTotalMin = Math.max(incCompletedMin, Math.round(Number(q.totalMinutesAllTime) || 0));
      const incTotalSess = Math.max(incSessions, Math.round(Number(q.totalSessionsAllTime) || 0));
      const incLastAt = typeof q.lastSessionAt === 'string' && q.lastSessionAt ? q.lastSessionAt : null;

      if (activeMode === 'replace') {
        nextQuota = {
          date: todayKey,
          completedMinutes: incCompletedMin,
          sessionsCompleted: incSessions,
          dailyGoalMinutes: incGoal,
          totalMinutesAllTime: incTotalMin,
          totalSessionsAllTime: incTotalSess,
          lastSessionAt: incLastAt,
        };
      } else {
        nextQuota = {
          date: todayKey,
          completedMinutes: Math.max(curQuota.completedMinutes, incCompletedMin),
          sessionsCompleted: Math.max(curQuota.sessionsCompleted, incSessions),
          dailyGoalMinutes: Number(q.dailyGoalMinutes) > 0 ? incGoal : curQuota.dailyGoalMinutes,
          totalMinutesAllTime: Math.max(curQuota.totalMinutesAllTime, incTotalMin),
          totalSessionsAllTime: Math.max(curQuota.totalSessionsAllTime, incTotalSess),
          lastSessionAt: pickLatestIso(curQuota.lastSessionAt, incLastAt),
        };
      }
    } else if (activeMode === 'replace') {
      nextQuota = {
        date: todayKey,
        completedMinutes: 0,
        sessionsCompleted: 0,
        dailyGoalMinutes: DEFAULT_DAILY_QUOTA_MINUTES,
        totalMinutesAllTime: 0,
        totalSessionsAllTime: 0,
        lastSessionAt: null,
      };
    }
    this._writeJSON(FLUX_STORAGE_KEYS.DEEP_WORK_QUOTA, nextQuota);
    this.emit(FLUX_EVENTS.DEEP_WORK_UPDATED, nextQuota);

    // 2. Telemetry Streaks
    const curStreak = this.getTelemetryStreaks();
    const hasIncStreak = isPlainObject(snapshot.streak);
    let nextStreak = curStreak;
    if (hasIncStreak) {
      const s = snapshot.streak;
      const incDates = Array.isArray(s.activeDates)
        ? s.activeDates.filter((d) => typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d))
        : [];
      const incCurrent = Math.max(0, Math.round(Number(s.currentStreak) || 0));
      const incLongest = Math.max(incCurrent, Math.round(Number(s.longestStreak) || 0));
      const incLastActive =
        typeof s.lastActiveDate === 'string' && s.lastActiveDate
          ? s.lastActiveDate
          : incDates[incDates.length - 1] || null;

      if (activeMode === 'replace') {
        const activeDates = Array.from(new Set(incDates)).sort().slice(-MAX_STREAK_HISTORY_DAYS);
        nextStreak = {
          currentStreak: incCurrent,
          longestStreak: incLongest,
          lastActiveDate: incLastActive,
          activeDates,
        };
      } else {
        const activeDates = Array.from(new Set([...curStreak.activeDates, ...incDates]))
          .sort()
          .slice(-MAX_STREAK_HISTORY_DAYS);
        const lastActiveDate =
          [curStreak.lastActiveDate, incLastActive, activeDates[activeDates.length - 1] || null]
            .filter(Boolean)
            .sort()
            .pop() || null;
        const currentStreak = Math.max(curStreak.currentStreak, incCurrent);
        nextStreak = {
          currentStreak,
          longestStreak: Math.max(curStreak.longestStreak, incLongest, currentStreak),
          lastActiveDate,
          activeDates,
        };
      }
    } else if (activeMode === 'replace') {
      nextStreak = {
        currentStreak: 0,
        longestStreak: 0,
        lastActiveDate: null,
        activeDates: [],
      };
    }
    this._writeJSON(FLUX_STORAGE_KEYS.TELEMETRY_STREAKS, nextStreak);
    this.emit(FLUX_EVENTS.STREAK_UPDATED, nextStreak);

    // 3. Home Stream
    const curStream = this.getHomeStream();
    const hasIncStream = Array.isArray(snapshot.homeStream);
    const sanitizeCard = (card, idx) => ({
      ...card,
      id: typeof card.id === 'string' && card.id ? card.id : createId(`ms_${idx}`),
      type: typeof card.type === 'string' && card.type ? card.type : 'milestone',
      title: typeof card.title === 'string' && card.title ? card.title : 'Milestone Recorded',
      subtitle: typeof card.subtitle === 'string' ? card.subtitle : '',
      timestamp: typeof card.timestamp === 'string' && card.timestamp ? card.timestamp : new Date().toISOString(),
      date: typeof card.date === 'string' && card.date ? card.date : todayKey,
    });

    let nextStream = curStream;
    if (activeMode === 'replace') {
      nextStream = hasIncStream
        ? snapshot.homeStream.filter(isPlainObject).map(sanitizeCard).slice(0, MAX_HOME_STREAM_ITEMS)
        : [];
    } else if (hasIncStream) {
      const seenCards = new Set();
      const combined = [];
      for (const rawCard of [...snapshot.homeStream.filter(isPlainObject).map(sanitizeCard), ...curStream]) {
        const cardKey = rawCard.id || `${rawCard.type}::${rawCard.title}::${rawCard.timestamp}`;
        if (!seenCards.has(cardKey)) {
          seenCards.add(cardKey);
          combined.push(rawCard);
        }
      }
      combined.sort((a, b) => String(b.timestamp || '').localeCompare(String(a.timestamp || '')));
      nextStream = combined.slice(0, MAX_HOME_STREAM_ITEMS);
    }
    this._writeJSON(FLUX_STORAGE_KEYS.HOME_STREAM, nextStream);
    this.emit(FLUX_EVENTS.HOME_STREAM_UPDATED, { card: nextStream[0] || null, stream: nextStream });

    // 4. Roadmaps / Trajectory Progress
    const sanitizeRoadmap = (rmId, entry) => {
      const id = typeof entry.id === 'string' && entry.id ? entry.id : rmId;
      const completedTaskIds = Array.isArray(entry.completedTaskIds)
        ? Array.from(new Set(entry.completedTaskIds.filter((x) => typeof x === 'string' && x)))
        : [];
      const completedTasks = Math.max(0, Math.round(Number(entry.completedTasks) || 0), completedTaskIds.length);
      const totalTasks = Math.max(1, Math.round(Number(entry.totalTasks) || 1), completedTasks);
      return {
        id,
        title: typeof entry.title === 'string' && entry.title ? entry.title : id,
        completedTasks,
        totalTasks,
        percentage: Math.min(100, Math.round((completedTasks / totalTasks) * 100)),
        completedTaskIds,
        lastUpdatedAt: typeof entry.lastUpdatedAt === 'string' && entry.lastUpdatedAt ? entry.lastUpdatedAt : null,
      };
    };

    const curRoadmaps = /** @type {Record<string, RoadmapEntry>} */ ({ ...this.getRoadmapProgress() });
    const hasIncRoadmaps = isPlainObject(snapshot.roadmaps);
    /** @type {Record<string, RoadmapEntry>} */
    let nextRoadmaps = activeMode === 'replace' ? {} : { ...curRoadmaps };
    if (hasIncRoadmaps) {
      for (const [rmId, rawEntry] of Object.entries(snapshot.roadmaps)) {
        if (!isPlainObject(rawEntry)) continue;
        const incEntry = sanitizeRoadmap(rmId, rawEntry);
        const existingEntry = nextRoadmaps[rmId];
        if (!existingEntry || activeMode === 'replace') {
          nextRoadmaps[rmId] = incEntry;
        } else {
          const mergedTaskIds = Array.from(
            new Set([...(existingEntry.completedTaskIds || []), ...(incEntry.completedTaskIds || [])])
          );
          const completedTasks = Math.max(
            Number(existingEntry.completedTasks) || 0,
            incEntry.completedTasks,
            mergedTaskIds.length
          );
          const totalTasks = Math.max(1, Number(existingEntry.totalTasks) || 1, incEntry.totalTasks, completedTasks);
          nextRoadmaps[rmId] = {
            id: existingEntry.id || incEntry.id,
            title: incEntry.title || existingEntry.title,
            completedTasks,
            totalTasks,
            percentage: Math.min(100, Math.round((completedTasks / totalTasks) * 100)),
            completedTaskIds: mergedTaskIds,
            lastUpdatedAt: pickLatestIso(existingEntry.lastUpdatedAt, incEntry.lastUpdatedAt),
          };
        }
      }
    }
    this._writeJSON(FLUX_STORAGE_KEYS.ROADMAP_PROGRESS, nextRoadmaps);
    const firstRoadmapId = Object.keys(nextRoadmaps)[0] || null;
    this.emit(FLUX_EVENTS.ROADMAP_UPDATED, {
      roadmapId: firstRoadmapId,
      roadmap: firstRoadmapId ? nextRoadmaps[firstRoadmapId] : null,
      allRoadmaps: nextRoadmaps,
    });

    // 5. Habit Check-ins
    const sanitizeHabit = (hId, entry) => {
      /** @type {Record<string, boolean>} */
      const logs = {};
      if (isPlainObject(entry.logs)) {
        for (const [dateKey, val] of Object.entries(entry.logs)) {
          if (val) logs[dateKey] = true;
        }
      }
      const lastCheckedInDate =
        typeof entry.lastCheckedInDate === 'string' && entry.lastCheckedInDate ? entry.lastCheckedInDate : null;
      const lastCheckedIn = typeof entry.lastCheckedIn === 'string' && entry.lastCheckedIn ? entry.lastCheckedIn : null;
      const countToday = lastCheckedInDate === todayKey ? Math.max(0, Math.round(Number(entry.countToday) || 0)) : 0;
      return {
        id: typeof entry.id === 'string' && entry.id ? entry.id : hId,
        name: typeof entry.name === 'string' && entry.name ? entry.name : hId,
        logs,
        countToday,
        lastCheckedInDate,
        lastCheckedIn,
      };
    };

    const curHabits = { ...this.getHabitCheckins() };
    const hasIncHabits = isPlainObject(snapshot.habits);
    /** @type {Record<string, HabitCheckinEntry>} */
    let nextHabits = activeMode === 'replace' ? {} : { ...curHabits };
    if (hasIncHabits) {
      for (const [hId, rawEntry] of Object.entries(snapshot.habits)) {
        if (!isPlainObject(rawEntry)) continue;
        const incHabit = sanitizeHabit(hId, rawEntry);
        const existingHabit = nextHabits[hId];
        if (!existingHabit || activeMode === 'replace') {
          nextHabits[hId] = incHabit;
        } else {
          const mergedLogs = { ...(existingHabit.logs || {}), ...(incHabit.logs || {}) };
          const lastCheckedInDate =
            [existingHabit.lastCheckedInDate, incHabit.lastCheckedInDate].filter(Boolean).sort().pop() || null;
          const existingCountToday =
            existingHabit.lastCheckedInDate === todayKey ? Math.max(0, Number(existingHabit.countToday) || 0) : 0;
          const incCountToday =
            incHabit.lastCheckedInDate === todayKey ? Math.max(0, Number(incHabit.countToday) || 0) : 0;
          nextHabits[hId] = {
            id: existingHabit.id || incHabit.id,
            name: incHabit.name || existingHabit.name,
            logs: mergedLogs,
            countToday: lastCheckedInDate === todayKey ? Math.max(existingCountToday, incCountToday) : 0,
            lastCheckedInDate,
            lastCheckedIn: pickLatestIso(existingHabit.lastCheckedIn, incHabit.lastCheckedIn),
          };
        }
      }
    }
    this._writeJSON(FLUX_STORAGE_KEYS.HABIT_CHECKINS, nextHabits);
    const firstHabitId = Object.keys(nextHabits)[0] || null;
    this.emit(FLUX_EVENTS.HABIT_CHECKED_IN, {
      habitId: firstHabitId,
      habit: firstHabitId ? nextHabits[firstHabitId] : null,
      date: todayKey,
      allHabits: nextHabits,
    });

    // 6. User Status
    const curStatus = this.getStatus();
    const rawStatus = snapshot.status;
    const validIncStatus =
      isPlainObject(rawStatus) && VALID_STATUS_SET.has(rawStatus.status)
        ? {
            status: rawStatus.status,
            updatedAt: typeof rawStatus.updatedAt === 'string' ? rawStatus.updatedAt : null,
            date: typeof rawStatus.date === 'string' ? rawStatus.date : null,
            note: typeof rawStatus.note === 'string' ? rawStatus.note : '',
            source: typeof rawStatus.source === 'string' && rawStatus.source ? rawStatus.source : 'import',
          }
        : null;

    let nextStatus = curStatus;
    if (activeMode === 'replace') {
      nextStatus = validIncStatus || {
        status: FLUX_STATUSES.STEADY,
        updatedAt: null,
        date: null,
        note: '',
        source: 'default',
      };
    } else if (validIncStatus) {
      if (!curStatus.updatedAt && curStatus.source === 'default') {
        nextStatus = validIncStatus;
      } else if (
        validIncStatus.updatedAt &&
        pickLatestIso(curStatus.updatedAt, validIncStatus.updatedAt) === validIncStatus.updatedAt &&
        validIncStatus.updatedAt !== curStatus.updatedAt
      ) {
        nextStatus = validIncStatus;
      }
    }
    this._writeJSON(FLUX_STORAGE_KEYS.USER_STATUS, nextStatus);
    this.emit(FLUX_EVENTS.STATUS_CHANGED, nextStatus);

    return this.getSnapshot();
  }

  /**
   * Clear all persisted `FLUX_STORAGE_KEYS` and emit `flux:state:reset`.
   */
  resetAll() {
    for (const key of Object.values(FLUX_STORAGE_KEYS)) {
      this._storage.removeItem(key);
    }
    this.emit(FLUX_EVENTS.STATE_RESET, { resetAt: new Date().toISOString() });
  }
}

/**
 * Factory helper for creating isolated `FluxEventBus` instances (e.g., in tests).
 * @param {ConstructorParameters<typeof FluxEventBus>[0]} [options]
 * @returns {FluxEventBus}
 */
export function createFluxBus(options) {
  return new FluxEventBus(options);
}

/**
 * Default shared `FluxEventBus` singleton for FLUX-OS modules.
 * @type {FluxEventBus}
 */
export const fluxBus = new FluxEventBus();

export default fluxBus;
