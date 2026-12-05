import test from 'node:test';
import assert from 'node:assert/strict';
import {
  EMPTY_STATE,
  STORAGE_KEY,
  calculateAttendanceProjection,
  ensureWritableFetch,
  filterCommandPaletteItems,
  isPlainObject,
  loadPersistedState,
  mergeNexoraStates,
  mergeValidatedState,
  normalizeImportedState,
  parseFlexibleJsonImport,
  validateImportedMedia,
} from './nexoraState';
import { createFluxBus, FLUX_EVENTS, FLUX_STATUSES, getTodayKey } from '../flux-bus.js';
import {
  DEFAULT_DAYFLOW_STATE,
  calculateFreeTimeGaps,
  getBlocksForDate,
  getDayAvailabilitySummary,
  getSortedSubmissionsByClosestWindow,
  getSubmissionWindowTelemetry,
  mergeDayflowStates,
  normalizeDayflowState,
  slotSubmissionPrepIntoFreeGap,
  upsertDayflowSubmission,
} from './dayflowState';

test('isPlainObject identifies plain objects vs arrays and primitives', () => {
  assert.equal(isPlainObject({ a: 1 }), true);
  assert.equal(isPlainObject([]), false);
  assert.equal(isPlainObject(null), false);
  assert.equal(isPlainObject('string'), false);
});

test('mergeValidatedState merges partial candidate state onto EMPTY_STATE defaults', () => {
  const merged = mergeValidatedState(EMPTY_STATE, {
    focusGoalHrs: 8,
    profile: { name: 'Shrishaila M', theme: 'paper' },
  });
  assert.equal(merged.focusGoalHrs, 8);
  assert.equal(merged.profile.theme, 'paper');
  assert.equal(merged.profile.soundEnabled, true);
  assert.deepEqual(merged.tasks, []);
});

test('normalizeImportedState marks completed tasks as rewardClaimed when missing', () => {
  const imported = normalizeImportedState({
    tasks: [
      { id: 't1', title: 'Complete OS Kernel Lab', completed: true },
      { id: 't2', title: 'Review Signals', completed: false },
    ],
  });
  assert.equal(imported.tasks[0].rewardClaimed, true);
  assert.equal(imported.tasks[1].rewardClaimed, undefined);
});

test('normalizeImportedState rejects invalid non-object backups or mismatched types', () => {
  assert.throws(() => normalizeImportedState(null), /Backup data must be an object/);
  assert.throws(
    () => normalizeImportedState({ focusGoalHrs: 'invalid' }),
    /state\.focusGoalHrs has an invalid value/
  );
});

test('validateImportedMedia accepts valid data URLs and rejects empty or non-string entries', () => {
  const valid = validateImportedMedia({ item1: 'data:image/png;base64,AAAA' });
  assert.equal(valid.item1, 'data:image/png;base64,AAAA');
  assert.throws(() => validateImportedMedia({ item1: '' }), /Backup contains invalid media/);
  assert.throws(() => validateImportedMedia([]), /Backup media must be an object/);
});

test('ensureWritableFetch allows assigning to a previously getter-only fetch property', () => {
  const mockWin: any = {};
  const originalFetch = async () => 'ok';
  Object.defineProperty(mockWin, 'fetch', {
    configurable: true,
    get() {
      return originalFetch;
    },
  });
  assert.throws(() => {
    'use strict';
    mockWin.fetch = async () => 'intercepted';
  }, /Cannot set property fetch/);

  assert.equal(ensureWritableFetch(mockWin), true);
  const replacementFetch = async () => 'intercepted';
  mockWin.fetch = replacementFetch;
  assert.equal(mockWin.fetch, replacementFetch);
});

test('calculateAttendanceProjection computes safe buffer and recovery sessions', () => {
  const safe = calculateAttendanceProjection(34, 40, 75);
  assert.equal(safe.currentPct, 85);
  assert.equal(safe.status, 'SAFE');
  assert.equal(safe.marginClasses, 5);

  const critical = calculateAttendanceProjection(20, 30, 75);
  assert.equal(critical.status, 'CRITICAL');
  assert.equal(critical.marginClasses, -10);
});

test('filterCommandPaletteItems matches multi-token fuzzy queries', () => {
  const items = [
    { id: '1', label: 'Launch Mission Control', category: 'OS MODULE', shortcut: '4' },
    { id: '2', label: 'Direction A: Obsidian Precision', category: 'THEME', shortcut: 'T' },
  ];
  assert.equal(filterCommandPaletteItems(items, 'mission 4').length, 1);
  assert.equal(filterCommandPaletteItems(items, 'obsidian theme').length, 1);
  assert.equal(filterCommandPaletteItems(items, 'nonexistent').length, 0);
});

test('Dayflow calculateFreeTimeGaps computes exact in-between free gaps within waking hours', () => {
  // 2026-11-16 is a Monday (ISO weekday 1)
  const state = normalizeDayflowState({
    config: { wakeStartHour: 8, wakeEndHour: 18 },
    recurringClasses: [
      {
        id: 'c1',
        title: 'Operating Systems Lecture',
        category: 'lecture',
        startTime: '09:00',
        durationMin: 60,
        repeatDays: [1, 3, 5],
      },
    ],
    tasks: [
      {
        id: 't1',
        title: 'Kernel Lab Prep',
        category: 'deepwork',
        date: '2026-11-16',
        startTime: '12:15',
        durationMin: 45,
        completed: false,
      },
    ],
  });

  const blocks = getBlocksForDate(state, '2026-11-16');
  assert.equal(blocks.length, 2);
  const gaps = calculateFreeTimeGaps(blocks, 8, 18, 15);
  // Expected gaps: 08:00-09:00 (1h), 10:00-12:15 (2h 15m), 13:00-18:00 (5h)
  assert.equal(gaps.length, 3);
  assert.equal(gaps[0].startTime, '08:00');
  assert.equal(gaps[0].endTime, '09:00');
  assert.equal(gaps[0].label, '1h free • + Add');
  assert.equal(gaps[1].startTime, '10:00');
  assert.equal(gaps[1].endTime, '12:15');
  assert.equal(gaps[1].label, '2h 15m free • + Add');
  assert.equal(gaps[2].startTime, '13:00');
  assert.equal(gaps[2].endTime, '18:00');
  assert.equal(gaps[2].label, '5h free • + Add');
});

test('Dayflow holiday day override suppresses recurring classes while preserving explicit tasks', () => {
  const state = normalizeDayflowState({
    ...DEFAULT_DAYFLOW_STATE,
    recurringClasses: [
      {
        id: 'c1',
        title: 'Algorithms',
        category: 'lecture',
        startTime: '10:00',
        durationMin: 60,
        repeatDays: [1],
      },
    ],
    tasks: [
      {
        id: 't1',
        title: 'Personal Reading',
        category: 'personal',
        date: '2026-11-16',
        startTime: '14:00',
        durationMin: 60,
        completed: false,
      },
    ],
    dayOverrides: {
      '2026-11-16': 'holiday',
    },
  });

  const summary = getDayAvailabilitySummary(state, '2026-11-16');
  assert.equal(summary.blocks.length, 1);
  assert.equal(summary.blocks[0].kind, 'task');
  assert.equal(summary.statusOverride, 'holiday');
});

test('mergeNexoraStates combines 2 different JSON files without losing items even when IDs collide', () => {
  const jsonFile1 = parseFlexibleJsonImport({
    format: 'FLUX_BACKUP_V1',
    data: {
      subjects: [{ id: 'sub-1', name: 'Operating Systems', attended: 18, total: 20 }],
      tasks: [{ id: 't-1', title: 'Write Memory Allocator', completed: false }],
      transactions: [{ id: 'tx-1', title: 'Hostel Mess', amount: 1500, type: 'expense', date: '2026-11-10' }],
    },
  });

  const jsonFile2 = parseFlexibleJsonImport({
    format: 'NEXORA_BACKUP_V1',
    data: {
      // Notice 'sub-1' and 't-1' collide by ID with jsonFile1, but have different titles/names!
      subjects: [{ id: 'sub-1', name: 'Computer Networks', attended: 15, total: 16 }],
      tasks: [{ id: 't-1', title: 'Implement TCP congestion control', completed: true }],
      transactions: [{ id: 'tx-2', title: 'Hackathon Prize', amount: 5000, type: 'income', date: '2026-11-12' }],
    },
  });

  const combined = mergeNexoraStates(jsonFile1.data, jsonFile2.data);
  assert.equal(combined.subjects.length, 2);
  assert.equal(combined.tasks.length, 2);
  assert.equal(combined.transactions.length, 2);
  assert.notEqual(combined.subjects[0].id, combined.subjects[1].id);
  assert.notEqual(combined.tasks[0].id, combined.tasks[1].id);
});

test('mergeDayflowStates combines classes and tasks from 2 different JSON files without losing items', () => {
  const df1 = {
    config: { wakeStartHour: 7, wakeEndHour: 22 },
    recurringClasses: [{ id: 'c1', title: 'DSA Lecture', category: 'lecture', startTime: '09:00', durationMin: 60, repeatDays: [1, 3] }],
    tasks: [{ id: 't1', title: 'Morning Lab', category: 'lab', date: '2026-11-16', startTime: '11:00', durationMin: 60, completed: false }],
    inbox: [],
    dayOverrides: { '2026-11-16': 'focus' },
  };
  const df2 = {
    config: { wakeStartHour: 6, wakeEndHour: 23 },
    recurringClasses: [{ id: 'c1', title: 'Signals Lab', category: 'lab', startTime: '14:00', durationMin: 90, repeatDays: [2, 4] }],
    tasks: [{ id: 't1', title: 'Evening Project', category: 'deepwork', date: '2026-11-16', startTime: '17:00', durationMin: 90, completed: false }],
    inbox: [{ id: 'i1', title: 'Review linear algebra', category: 'lecture', durationMin: 45, createdAt: '2026-11-16' }],
    dayOverrides: { '2026-11-17': 'holiday' },
  };

  const mergedDf = mergeDayflowStates(df1, df2);
  assert.equal(mergedDf.recurringClasses.length, 2);
  assert.equal(mergedDf.tasks.length, 2);
  assert.equal(mergedDf.inbox.length, 1);
  assert.equal(mergedDf.dayOverrides['2026-11-16'], 'focus');
  assert.equal(mergedDf.dayOverrides['2026-11-17'], 'holiday');
});

test('Dayflow submissions auto-schedule on deadline, support modifying given/due dates, and sort by closest window', () => {
  let state = normalizeDayflowState(DEFAULT_DAYFLOW_STATE);

  // Add assignment due in 3 days
  state = upsertDayflowSubmission(state, {
    title: 'DBMS Normalization Assignment',
    subject: 'CS-302',
    kind: 'assignment',
    givenDate: '2026-11-10',
    dueDate: '2026-11-19',
    dueTime: '17:00',
    durationMin: 60,
    completed: false,
    autoSchedule: true,
  });

  // Add exam due tomorrow (closer window!)
  state = upsertDayflowSubmission(state, {
    title: 'Operating Systems Mid-Sem',
    subject: 'CS-301',
    kind: 'exam',
    givenDate: '2026-11-01',
    dueDate: '2026-11-17',
    dueTime: '10:00',
    durationMin: 90,
    completed: false,
    autoSchedule: true,
  });

  assert.equal(state.submissions.length, 2);
  assert.equal(state.tasks.length, 2);

  const sorted = getSortedSubmissionsByClosestWindow(state.submissions, '2026-11-16', 9 * 60);
  assert.equal(sorted[0].title, 'Operating Systems Mid-Sem');
  assert.equal(sorted[1].title, 'DBMS Normalization Assignment');

  const win0 = getSubmissionWindowTelemetry(sorted[0], '2026-11-16', 9 * 60);
  assert.equal(win0.daysRemaining, 1);
  assert.equal(win0.urgencyTier, 'critical_48h');

  // Modify the assignment's deadline to today (2026-11-16) -> should now become closest!
  state = upsertDayflowSubmission(state, {
    ...sorted[1],
    dueDate: '2026-11-16',
    dueTime: '18:00',
  });
  const sortedAfterModify = getSortedSubmissionsByClosestWindow(state.submissions, '2026-11-16', 9 * 60);
  assert.equal(sortedAfterModify[0].title, 'DBMS Normalization Assignment');
  assert.equal(sortedAfterModify[0].dueDate, '2026-11-16');

  // Slot prep session into open gap on 2026-11-16
  const { nextState, slottedTask } = slotSubmissionPrepIntoFreeGap(
    state,
    sortedAfterModify[0].id,
    '2026-11-16'
  );
  assert.ok(slottedTask);
  assert.equal(nextState.tasks.length, 3);
});

test('mergeNexoraStates preserves Academy subjects/topics, Study Vault revisionTopics/reviews, and nested problemPages', () => {
  const backup1 = parseFlexibleJsonImport({
    format: 'FLUX_BACKUP_V1',
    data: {
      subjects: [
        {
          id: 'sub-1',
          code: 'CS-301',
          name: 'Operating Systems',
          attended: 18,
          total: 20,
          topics: [
            { id: 'tp-1', title: 'Virtual Memory', done: true },
            { id: 'tp-2', title: 'Deadlocks', done: false },
          ],
        },
      ],
      revisionTopics: [
        {
          id: 'rev-1',
          title: 'Dynamic Programming',
          createdAt: '2026-11-10',
          reviews: [
            { interval: 1, date: '2026-11-11', done: true },
            { interval: 3, date: '2026-11-13', done: false },
          ],
        },
      ],
      problemPages: [
        { id: 'pg-root-1', parentId: null, title: 'Arrays', difficulty: 'Easy', notes: 'Array root', createdAt: '2026-11-10' },
        { id: 'pg-child-1', parentId: 'pg-root-1', title: 'Notes', difficulty: 'Med', notes: 'Two pointer notes', createdAt: '2026-11-10' },
      ],
    },
  });

  const backup2 = parseFlexibleJsonImport({
    format: 'FLUX_BACKUP_V1',
    data: {
      subjects: [
        {
          id: 'sub-9',
          code: 'CS-301',
          name: 'Operating Systems',
          attended: 19,
          total: 21,
          topics: [
            { id: 'tp-9', title: 'Deadlocks', done: true },
            { id: 'tp-10', title: 'File Systems', done: false },
          ],
        },
        {
          id: 'sub-1', // collides by ID with backup1
          code: 'CS-302',
          name: 'Database Systems',
          attended: 14,
          total: 15,
          topics: [{ id: 'tp-11', title: 'B+ Trees', done: true }],
        },
      ],
      revisionTopics: [
        {
          id: 'rev-2',
          title: 'Dynamic Programming',
          createdAt: '2026-11-10',
          reviews: [
            { interval: 1, date: '2026-11-11', done: false }, // should preserve done: true from backup1!
            { interval: 3, date: '2026-11-13', done: true },
            { interval: 7, date: '2026-11-17', done: false },
          ],
        },
      ],
      problemPages: [
        // Colliding root ID 'pg-root-1' for a DIFFERENT root folder, plus child with same title 'Notes'!
        { id: 'pg-root-1', parentId: null, title: 'Graphs', difficulty: 'Hard', notes: 'Graph root', createdAt: '2026-11-10' },
        { id: 'pg-child-1', parentId: 'pg-root-1', title: 'Notes', difficulty: 'Med', notes: 'BFS/DFS notes', createdAt: '2026-11-10' },
        // Same parent & title, different difficulty
        { id: 'pg-child-2', parentId: 'pg-root-1', title: 'Notes', difficulty: 'Hard', notes: 'Dijkstra notes', createdAt: '2026-11-10' },
      ],
    },
  });

  const merged = mergeNexoraStates(backup1.data, backup2.data);

  // Both subjects kept; OS topics merged with Deadlocks preserving done: true
  assert.equal(merged.subjects.length, 2);
  const osSubject = merged.subjects.find((s: any) => s.name === 'Operating Systems');
  assert.ok(osSubject);
  assert.equal(osSubject.topics.length, 3);
  const deadlocksTopic = osSubject.topics.find((t: any) => t.title === 'Deadlocks');
  assert.equal(deadlocksTopic.done, true);
  assert.equal(osSubject.topics.find((t: any) => t.title === 'Virtual Memory').done, true);

  // Revision topic reviews merged cleanly and done: true never regresses
  assert.equal(merged.revisionTopics.length, 1);
  const dpRev = merged.revisionTopics[0].reviews;
  assert.equal(dpRev.length, 3);
  assert.equal(dpRev.find((r: any) => r.interval === 1).done, true);
  assert.equal(dpRev.find((r: any) => r.interval === 3).done, true);
  assert.equal(dpRev.find((r: any) => r.interval === 7).done, false);

  // All 5 problemPages preserved (2 roots + 3 same-title children under distinct parents/difficulties)
  assert.equal(merged.problemPages.length, 5);
  const arraysRoot = merged.problemPages.find((p: any) => p.title === 'Arrays');
  const graphsRoot = merged.problemPages.find((p: any) => p.title === 'Graphs');
  assert.ok(arraysRoot && graphsRoot);
  assert.notEqual(arraysRoot.id, graphsRoot.id);
  const twoPtrChild = merged.problemPages.find((p: any) => p.notes === 'Two pointer notes');
  const bfsChild = merged.problemPages.find((p: any) => p.notes === 'BFS/DFS notes');
  const dijkstraChild = merged.problemPages.find((p: any) => p.notes === 'Dijkstra notes');
  assert.equal(twoPtrChild.parentId, arraysRoot.id);
  assert.equal(bfsChild.parentId, graphsRoot.id);
  assert.equal(dijkstraChild.parentId, graphsRoot.id);
});

test('parseFlexibleJsonImport parses raw arrays, studyVault/courses aliases, Dayflow-safe partials, and fluxBus snapshot', () => {
  // 1. Raw array of revisionTopics
  const rawRevs = parseFlexibleJsonImport([
    {
      id: 'rev-1',
      title: 'Binary Trees',
      createdAt: '2026-11-16',
      reviews: [{ interval: 1, date: '2026-11-17', done: false }],
    },
  ]);
  assert.equal(rawRevs.data?.revisionTopics.length, 1);
  assert.equal(rawRevs.data?.tasks.length, 0);

  // 2. Raw array of problemPages
  const rawPages = parseFlexibleJsonImport([
    { id: 'pg-1', parentId: null, title: 'Sliding Window', difficulty: 'Med', notes: 'Kadane', createdAt: '2026-11-16' },
  ]);
  assert.equal(rawPages.data?.problemPages.length, 1);
  assert.equal(rawPages.data?.tasks.length, 0);

  // 3. Raw array of subjects (including targetPct-only course object)
  const rawSubjects = parseFlexibleJsonImport([
    { id: 'sub-1', name: 'Compiler Design', code: 'CS-401', targetPct: 80 },
  ]);
  assert.equal(rawSubjects.data?.subjects.length, 1);
  assert.equal(rawSubjects.data?.subjects[0].name, 'Compiler Design');

  // 4. Alias object with courses, studyVault, and inbox (must not be swallowed by looksLikeStandaloneDayflow)
  const aliased = parseFlexibleJsonImport({
    courses: [{ id: 'c1', name: 'Linear Algebra', attended: 10, total: 12 }],
    studyVault: {
      revisionTopics: [{ id: 'r1', title: 'Eigenvalues', createdAt: '2026-11-16', reviews: [] }],
      problemPages: [{ id: 'p1', parentId: null, title: 'SVD Notes', difficulty: 'Hard', notes: '', createdAt: '2026-11-16' }],
    },
    inbox: [{ id: 'inb-1', title: 'Check syllabus', durationMin: 15 }],
  });
  assert.ok(aliased.data);
  assert.equal(aliased.dayflow, null);
  assert.equal(aliased.data.subjects.length, 1);
  assert.equal(aliased.data.revisionTopics.length, 1);
  assert.equal(aliased.data.problemPages.length, 1);

  // 5. academy alias object
  const academyAlias = parseFlexibleJsonImport({
    academy: { subjects: [{ id: 's1', name: 'Signals & Systems', attended: 5, total: 5 }] },
  });
  assert.equal(academyAlias.data?.subjects.length, 1);
  assert.equal(academyAlias.data?.subjects[0].name, 'Signals & Systems');

  // 6. Envelope with fluxBus snapshot
  const withBus = parseFlexibleJsonImport({
    format: 'FLUX_BACKUP_V1',
    data: {
      subjects: [{ id: 's1', name: 'Algorithms', attended: 12, total: 14 }],
    },
    fluxBus: {
      quota: { date: '2026-11-16', completedMinutes: 50, sessionsCompleted: 2, dailyGoalMinutes: 120 },
      streak: { currentStreak: 4, longestStreak: 7, lastActiveDate: '2026-11-16', activeDates: ['2026-11-16'] },
      status: { status: 'Sharp', updatedAt: '2026-11-16T10:00:00.000Z', date: '2026-11-16', note: '', source: 'home' },
    },
  });
  assert.ok(withBus.data);
  assert.equal(withBus.data.subjects.length, 1);
  assert.ok(withBus.fluxBus);
  assert.equal(withBus.fluxBus.quota.completedMinutes, 50);
  assert.equal(withBus.fluxBus.status.status, 'Sharp');
});

test('FluxEventBus.importSnapshot validates, merges/replaces all slices, and emits sync events', () => {
  const memMap = new Map<string, string>();
  const mockStorage: any = {
    getItem: (k: string) => (memMap.has(k) ? memMap.get(k)! : null),
    setItem: (k: string, v: string) => memMap.set(k, String(v)),
    removeItem: (k: string) => memMap.delete(k),
  };
  const bus = createFluxBus({ storage: mockStorage, eventTarget: new EventTarget() });
  const todayKey = getTodayKey();

  const emittedEvents: string[] = [];
  [
    FLUX_EVENTS.HOME_STREAM_UPDATED,
    FLUX_EVENTS.DEEP_WORK_UPDATED,
    FLUX_EVENTS.STREAK_UPDATED,
    FLUX_EVENTS.ROADMAP_UPDATED,
    FLUX_EVENTS.HABIT_CHECKED_IN,
    FLUX_EVENTS.STATUS_CHANGED,
  ].forEach((evt) => {
    bus.on(evt, () => emittedEvents.push(evt));
  });

  // Seed initial state on bus
  bus.completeStudyTask({
    taskId: 'rev-1-d1',
    title: 'Graphs (+1d review)',
    roadmapId: 'study-vault',
    roadmapTitle: 'Study Vault Mastery',
    totalTasks: 4,
    habitId: 'study-vault',
    habitName: 'Study Vault Practice',
  });
  bus.setStatus(FLUX_STATUSES.STEADY, { source: 'pulse' });
  emittedEvents.length = 0;

  // Invalid snapshot is safely ignored without throwing or wiping existing data
  const unchanged = bus.importSnapshot(null as any, 'merge');
  assert.equal(unchanged.roadmaps['study-vault'].completedTasks, 1);
  assert.equal(emittedEvents.length, 0);

  // Merge incoming snapshot
  const merged = bus.importSnapshot(
    {
      quota: {
        date: todayKey,
        completedMinutes: 90,
        sessionsCompleted: 3,
        dailyGoalMinutes: 150,
        totalMinutesAllTime: 300,
        totalSessionsAllTime: 10,
        lastSessionAt: new Date().toISOString(),
      },
      streak: {
        currentStreak: 5,
        longestStreak: 8,
        lastActiveDate: todayKey,
        activeDates: ['2026-11-15', todayKey],
      },
      homeStream: [
        {
          id: 'ms-ext-1',
          type: 'focus_milestone',
          title: 'Imported Focus Block',
          subtitle: 'OS Lab',
          timestamp: new Date().toISOString(),
          date: todayKey,
        },
      ],
      roadmaps: {
        'study-vault': {
          id: 'study-vault',
          title: 'Study Vault Mastery',
          completedTasks: 2,
          totalTasks: 5,
          percentage: 40,
          completedTaskIds: ['rev-1-d1', 'rev-1-d3'],
          lastUpdatedAt: new Date().toISOString(),
        },
      },
      habits: {
        'study-vault': {
          id: 'study-vault',
          name: 'Study Vault Practice',
          logs: { '2026-11-14': true, [todayKey]: true },
          countToday: 2,
          lastCheckedInDate: todayKey,
          lastCheckedIn: new Date().toISOString(),
        },
      },
      status: {
        status: FLUX_STATUSES.SHARP,
        updatedAt: new Date(Date.now() + 5000).toISOString(),
        date: todayKey,
        note: 'Restored sharp',
        source: 'backup',
      },
    },
    'merge'
  );

  assert.equal(emittedEvents.length, 6);
  assert.equal(merged.quota.completedMinutes, 90);
  assert.equal(merged.quota.dailyGoalMinutes, 150);
  assert.equal(merged.streak.currentStreak, 5);
  assert.equal(merged.streak.activeDates.includes('2026-11-15'), true);
  assert.equal(merged.homeStream.length, 1);
  assert.equal(merged.roadmaps['study-vault'].completedTaskIds.length, 2);
  assert.equal(merged.roadmaps['study-vault'].totalTasks, 5);
  assert.equal(merged.habits['study-vault'].logs['2026-11-14'], true);
  assert.equal(merged.habits['study-vault'].logs[todayKey], true);
  assert.equal(merged.habits['study-vault'].countToday, 2);
  assert.equal(merged.status.status, FLUX_STATUSES.SHARP);

  // Replace mode overwrites cleanly
  const replaced = bus.importSnapshot(
    {
      quota: {
        date: todayKey,
        completedMinutes: 25,
        sessionsCompleted: 1,
        dailyGoalMinutes: 120,
        totalMinutesAllTime: 25,
        totalSessionsAllTime: 1,
        lastSessionAt: null,
      },
      streak: { currentStreak: 1, longestStreak: 1, lastActiveDate: todayKey, activeDates: [todayKey] },
      homeStream: [],
      roadmaps: {},
      habits: {},
      status: { status: FLUX_STATUSES.DRAINED, updatedAt: new Date().toISOString(), date: todayKey, note: '', source: 'import' },
    },
    'replace'
  );

  assert.equal(replaced.quota.completedMinutes, 25);
  assert.equal(replaced.streak.longestStreak, 1);
  assert.equal(replaced.homeStream.length, 0);
  assert.deepEqual(replaced.roadmaps, {});
  assert.deepEqual(replaced.habits, {});
  assert.equal(replaced.status.status, FLUX_STATUSES.DRAINED);
});

test('loadPersistedState guards subjects, revisionTopics, problemPages, and audioPrefs', () => {
  const prevStorage = (globalThis as any).localStorage;
  const mem = new Map<string, string>();
  (globalThis as any).localStorage = {
    getItem: (k: string) => (mem.has(k) ? mem.get(k)! : null),
    setItem: (k: string, v: string) => mem.set(k, String(v)),
    removeItem: (k: string) => mem.delete(k),
  };

  try {
    mem.set(
      STORAGE_KEY,
      JSON.stringify({
        subjects: 'corrupted',
        revisionTopics: null,
        problemPages: { bad: true },
        audioPrefs: { volume: 0.8 },
      })
    );
    const loaded = loadPersistedState();
    assert.deepEqual(loaded.subjects, []);
    assert.deepEqual(loaded.revisionTopics, []);
    assert.deepEqual(loaded.problemPages, []);
    assert.equal(loaded.audioPrefs.volume, 0.8);
    assert.equal(loaded.audioPrefs.track, EMPTY_STATE.audioPrefs.track);
  } finally {
    (globalThis as any).localStorage = prevStorage;
  }
});

test('mergeNexoraStates preserves top3ByDate slots across today and tomorrow keys', () => {
  const merged = mergeNexoraStates(
    {
      top3: { date: '2026-12-06', items: [{ text: 'Today A', done: true }, { text: '', done: false }, { text: '', done: false }] },
      top3ByDate: {
        '2026-12-06': [{ text: 'Today A', done: true }, { text: '', done: false }, { text: '', done: false }],
      },
    },
    {
      top3ByDate: {
        '2026-12-07': [{ text: 'Tomorrow B', done: false }, { text: '', done: false }, { text: '', done: false }],
      },
    }
  );

  assert.equal(merged.top3ByDate['2026-12-06'][0].text, 'Today A');
  assert.equal(merged.top3ByDate['2026-12-07'][0].text, 'Tomorrow B');
});


