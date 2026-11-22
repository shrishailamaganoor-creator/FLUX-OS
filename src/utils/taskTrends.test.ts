import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildDailyProductivitySeries,
  buildWeekdayPattern,
  computeProductivitySummary,
  generateSampleProductivityData,
} from './taskTrends';

test('buildDailyProductivitySeries creates contiguous window and aggregates all sources', () => {
  const series = buildDailyProductivitySeries({
    referenceDate: '2026-11-20',
    rangeDays: 7,
    tasks: [
      { id: 't1', completed: true, completedAt: '2026-11-20', dueDate: '2026-11-18' },
      { id: 't2', completed: true, dueDate: '2026-11-19' }, // fallback to dueDate
      { id: 't3', completed: false, dueDate: '2026-11-20' },
      { id: 't4', completed: true, completedAt: '2026-11-01' }, // outside 7d window
    ],
    dayflowTasks: [
      { id: 'df1', completed: true, date: '2026-11-20' },
      { id: 'df2', completed: false, date: '2026-11-19' },
    ],
    dayflowSubmissions: [
      { id: 'sub1', completed: true, dueDate: '2026-11-18' },
    ],
    focusSessions: [
      { date: '2026-11-20', minutes: 50 },
      { date: '2026-11-20', minutes: 25 },
    ],
  });

  assert.equal(series.length, 7);
  assert.equal(series[0].date, '2026-11-14');
  assert.equal(series[6].date, '2026-11-20');

  const nov18 = series.find((p) => p.date === '2026-11-18')!;
  const nov19 = series.find((p) => p.date === '2026-11-19')!;
  const nov20 = series.find((p) => p.date === '2026-11-20')!;

  assert.equal(nov18.completed, 1);
  assert.equal(nov18.completionRate, 100);

  assert.equal(nov19.completed, 1);
  assert.equal(nov19.pending, 1);
  assert.equal(nov19.completionRate, 50);

  assert.equal(nov20.completed, 2);
  assert.equal(nov20.pending, 1);
  assert.equal(nov20.completionRate, 67);
  assert.equal(nov20.focusMinutes, 75);
  // 3-day trailing average for Nov 18 (1), Nov 19 (1), Nov 20 (2) => 4/3 = 1.3
  assert.equal(nov20.rollingAvg, 1.3);
});

test('buildWeekdayPattern identifies peak weekday across multi-week window', () => {
  const series = buildDailyProductivitySeries({
    referenceDate: '2026-11-20', // Friday
    rangeDays: 14,
    tasks: [
      // 2026-11-11 (Wed) and 2026-11-18 (Wed)
      { id: 'w1', completed: true, completedAt: '2026-11-11' },
      { id: 'w2', completed: true, completedAt: '2026-11-11' },
      { id: 'w3', completed: true, completedAt: '2026-11-18' },
      { id: 'w4', completed: true, completedAt: '2026-11-18' },
      { id: 'w5', completed: true, completedAt: '2026-11-18' },
      // 2026-11-20 (Fri)
      { id: 'f1', completed: true, completedAt: '2026-11-20' },
    ],
  });

  const pattern = buildWeekdayPattern(series);
  assert.equal(pattern.length, 7);

  const wed = pattern.find((w) => w.weekday === 'Wed')!;
  const fri = pattern.find((w) => w.weekday === 'Fri')!;
  assert.equal(wed.totalCompleted, 5);
  assert.equal(wed.avgCompleted, 2.5);
  assert.equal(wed.isPeak, true);
  assert.equal(fri.isPeak, false);
});

test('computeProductivitySummary calculates streak, trend direction, and best day accurately', () => {
  const series = buildDailyProductivitySeries({
    referenceDate: '2026-11-20',
    rangeDays: 7,
    tasks: [
      { id: 'a1', completed: true, completedAt: '2026-11-15' },
      { id: 'a2', completed: true, completedAt: '2026-11-18' },
      { id: 'a3', completed: true, completedAt: '2026-11-19' },
      { id: 'a4', completed: true, completedAt: '2026-11-19' },
      { id: 'a5', completed: true, completedAt: '2026-11-20' },
      { id: 'a6', completed: true, completedAt: '2026-11-20' },
      { id: 'a7', completed: true, completedAt: '2026-11-20' },
      { id: 'a8', completed: false, dueDate: '2026-11-20' },
    ],
  });

  const pattern = buildWeekdayPattern(series);
  const summary = computeProductivitySummary(series, pattern);

  assert.equal(summary.totalCompleted, 7);
  assert.equal(summary.totalTracked, 8);
  assert.equal(summary.dailyAverage, 1);
  assert.equal(summary.completionRatePct, 88);
  assert.equal(summary.activeStreakDays, 3); // Nov 18, 19, 20
  assert.equal(summary.bestDay?.date, '2026-11-20');
  assert.equal(summary.bestDay?.completed, 3);
  assert.equal(summary.trendDirection, 'up');
  assert.ok(summary.trendDeltaPct > 0);
});

test('computeProductivitySummary handles completely empty dataset safely', () => {
  const series = buildDailyProductivitySeries({
    referenceDate: '2026-11-20',
    rangeDays: 14,
    tasks: [],
  });
  const pattern = buildWeekdayPattern(series);
  const summary = computeProductivitySummary(series, pattern);

  assert.equal(summary.totalCompleted, 0);
  assert.equal(summary.totalTracked, 0);
  assert.equal(summary.dailyAverage, 0);
  assert.equal(summary.completionRatePct, 0);
  assert.equal(summary.activeStreakDays, 0);
  assert.equal(summary.bestDay, null);
  assert.equal(summary.peakWeekday, null);
  assert.equal(summary.trendDirection, 'flat');
});

test('generateSampleProductivityData produces deterministic 30-day dataset', () => {
  const sampleA = generateSampleProductivityData('2026-11-20');
  const sampleB = generateSampleProductivityData('2026-11-20');

  assert.deepEqual(sampleA, sampleB);
  assert.ok(sampleA.tasks.length > 50);
  assert.ok(sampleA.focusSessions.length >= 20);

  const series = buildDailyProductivitySeries({
    referenceDate: '2026-11-20',
    rangeDays: 14,
    tasks: sampleA.tasks,
    focusSessions: sampleA.focusSessions,
  });
  const pattern = buildWeekdayPattern(series);
  const summary = computeProductivitySummary(series, pattern);

  assert.ok(summary.totalCompleted > 20);
  assert.ok(summary.peakWeekday !== null);
});
