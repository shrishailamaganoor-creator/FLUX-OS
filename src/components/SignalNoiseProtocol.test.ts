import test from 'node:test';
import assert from 'node:assert/strict';
import {
  MAX_SIGNAL_TASKS,
  TOTAL_HOURS,
  addNoiseBinItem,
  addSignalTask,
  adjustRecoveryBlock,
  autoArrangeSignalTasks,
  canAddSignalTask,
  computeEnergyCurvePoints,
  computeNowMarkerPosition,
  computeSignalMetrics,
  createDefaultNoiseBin,
  createDefaultRecoveryBlocks,
  createDefaultSignalTasks,
  cropBlockEdge,
  formatLocalClock,
  formatTimelineAxisHour,
  removeNoiseBinItem,
  syncSignalTasksWithTop3,
  tasksToTop3Slots,
  toggleEnergyPeak,
  type RecoveryBlock,
  type SignalTask,
} from './SignalNoiseProtocol.tsx';

test('MAX_SIGNAL_TASKS = 3 enforcement in canAddSignalTask and addSignalTask', () => {
  assert.equal(MAX_SIGNAL_TASKS, 3);

  const defaults = createDefaultSignalTasks();
  assert.equal(defaults.length, 3);
  assert.equal(canAddSignalTask(defaults), false);

  const blocked = addSignalTask(defaults, {
    rawName: 'ST-05: OVERFLOW NODE',
    start: 0.5,
    duration: 1.5,
    weight: 1.5,
  });
  assert.equal(blocked.added, null);
  assert.equal(blocked.reason, 'MAX 3 NODES LOCKED');
  assert.equal(blocked.tasks.length, 3);

  const twoTasks = defaults.slice(0, 2);
  assert.equal(canAddSignalTask(twoTasks), true);

  const allowed = addSignalTask(twoTasks, {
    rawName: 'ST-09: NEURAL COMPILER',
    start: 0.25,
    duration: 2.0,
    weight: 2.0,
  });
  assert.ok(allowed.added);
  assert.equal(allowed.tasks.length, 3);
  assert.equal(allowed.added.code, 'ST-09');
  assert.equal(allowed.added.name, 'NEURAL COMPILER');
  assert.equal(allowed.added.start, 0.5);
  assert.equal(canAddSignalTask(allowed.tasks), false);
});

test('adjustRecoveryBlock clamps start (0..17.5 step 0.5), duration (0.5..6 step 0.5), and label', () => {
  const blocks = createDefaultRecoveryBlocks();

  // Lower bounds clamping
  const lowClamped = adjustRecoveryBlock(blocks, 'meal-1', {
    label: '  breakfast  ',
    start: -4.2,
    duration: 0.1,
  });
  const m1Low = lowClamped.find((b) => b.id === 'meal-1');
  assert.ok(m1Low);
  assert.equal(m1Low.label, 'BREAKFAST');
  assert.equal(m1Low.start, 0);
  assert.equal(m1Low.duration, 0.5);

  // Upper bounds clamping & step snapping
  const highClamped = adjustRecoveryBlock(blocks, 'exercise-1', {
    label: '   ',
    start: 22.0,
    duration: 9.0,
  });
  const exHigh = highClamped.find((b) => b.id === 'exercise-1');
  assert.ok(exHigh);
  assert.equal(exHigh.label, 'EXERCISE'); // empty trim preserves existing label
  assert.equal(exHigh.start, 17.5);
  assert.equal(exHigh.duration, 0.5); // 18 - 17.5 = 0.5 max remaining

  // Duration cap at 6h when earlier in the day
  const midClamped = adjustRecoveryBlock(blocks, 'meal-2', {
    start: 1.24,
    duration: 8.5,
  });
  const m2Mid = midClamped.find((b) => b.id === 'meal-2');
  assert.ok(m2Mid);
  assert.equal(m2Mid.start, 1.0);
  assert.equal(m2Mid.duration, 6);
});

test('autoArrangeSignalTasks packs tasks by weight and avoids adjusted Meal/Exercise blocks', () => {
  let blocks = createDefaultRecoveryBlocks();
  // Shift meal-1 to 0.0h–3.0h and exercise-1 to 6.0h–8.0h
  blocks = adjustRecoveryBlock(blocks, 'meal-1', { start: 0, duration: 3.0 });
  blocks = adjustRecoveryBlock(blocks, 'exercise-1', { start: 6.0, duration: 2.0 });
  blocks = adjustRecoveryBlock(blocks, 'meal-2', { start: 12.0, duration: 2.5 });

  const tasks: SignalTask[] = [
    { id: 't1', code: 'ST-01', name: 'LOW', start: 0, duration: 2.0, weight: 1.0, completed: false },
    { id: 't2', code: 'ST-02', name: 'HIGH', start: 0, duration: 2.5, weight: 2.0, completed: false },
    { id: 't3', code: 'ST-03', name: 'MED', start: 0, duration: 3.0, weight: 1.5, completed: false },
  ];

  const arranged = autoArrangeSignalTasks(tasks, blocks);
  assert.equal(arranged.length, 3);
  // Highest weight placed first
  assert.equal(arranged[0].id, 't2');
  assert.equal(arranged[0].start, 3.0); // Right after meal-1 (0..3)

  // Next highest weight (t3, 3h) cannot fit in 5.5..6.0 (0.5h), so skips exercise-1 (6..8) -> 8.0
  assert.equal(arranged[1].id, 't3');
  assert.equal(arranged[1].start, 8.0);

  // Lowest weight (t1, 2h) cannot fit in 5.5..6.0 or 11.0..12.0, so skips meal-2 (12..14.5) -> 14.5
  assert.equal(arranged[2].id, 't1');
  assert.equal(arranged[2].start, 14.5);

  // Verify zero collisions with any recovery block and within 0..18h
  for (const t of arranged) {
    const tEnd = t.start + t.duration;
    assert.ok(t.start >= 0 && tEnd <= TOTAL_HOURS);
    for (const b of blocks) {
      const bEnd = b.start + b.duration;
      const overlaps = t.start < bEnd - 0.001 && tEnd > b.start + 0.001;
      assert.equal(overlaps, false, `Task ${t.id} (${t.start}-${tEnd}) overlaps ${b.id} (${b.start}-${bEnd})`);
    }
  }
});

test('syncSignalTasksWithTop3 and tasksToTop3Slots stay bidirectionally synchronized', () => {
  const defaults = createDefaultSignalTasks();
  const synced = syncSignalTasksWithTop3(defaults, [
    { text: 'OS Kernel Lab', done: true },
    { text: 'DBMS Indexing', done: false },
    { text: '', done: false },
  ]);

  assert.equal(synced.length, 2);
  assert.equal(synced[0].name, 'OS KERNEL LAB');
  assert.equal(synced[0].completed, true);
  assert.equal(synced[1].name, 'DBMS INDEXING');
  assert.equal(synced[1].completed, false);

  const backToSlots = tasksToTop3Slots(synced);
  assert.deepEqual(backToSlots, [
    { text: 'OS KERNEL LAB', done: true },
    { text: 'DBMS INDEXING', done: false },
    { text: '', done: false },
  ]);
});

test('computeSignalMetrics and Noise Bin parking lot helpers reflect calm vs turbulent states', () => {
  const calmTasks = createDefaultSignalTasks().map((t) => ({ ...t, completed: true }));
  const calm = computeSignalMetrics(calmTasks, []);
  assert.equal(calm.completedCount, 3);
  assert.equal(calm.signalRatioPct, 100);
  assert.equal(calm.waveStatus, 'CALM');

  const turbulent = computeSignalMetrics(
    calmTasks.map((t, idx) => (idx === 0 ? { ...t, completed: false } : t)),
    [{ hour: 6, intensity: 0.9 }]
  );
  assert.equal(turbulent.waveStatus, 'TURBULENT');
  assert.ok(turbulent.signalRatioPct < 100);

  let bin = createDefaultNoiseBin();
  bin = addNoiseBinItem(bin, '  check slack messages  ');
  bin = addNoiseBinItem(bin, '   ');
  assert.equal(bin.length, 1);
  assert.equal(bin[0].text, 'CHECK SLACK MESSAGES');

  bin = removeNoiseBinItem(bin, bin[0].id);
  assert.equal(bin.length, 0);
});

test('cropBlockEdge resizes left & right edges (0.5h snap, 0..18h clamp) on SignalTask and Curve blocks', () => {
  const task: SignalTask = {
    id: 'st-crop',
    code: 'ST-01',
    name: 'DEEP WORK',
    start: 4.0,
    duration: 3.0, // ends at 7.0
    weight: 1.5,
    completed: true,
  };

  // Left-edge drag inward to 5.24 -> snaps to 5.0, right end stays clamped at 7.0 (duration = 2.0)
  const leftIn = cropBlockEdge(task, 'left', 5.24);
  assert.equal(leftIn.start, 5.0);
  assert.equal(leftIn.duration, 2.0);
  assert.equal(leftIn.start + leftIn.duration, 7.0);

  // Left-edge drag past right end (e.g. 9.5) -> clamps to min 0.5h duration (start 6.5, duration 0.5)
  const leftMin = cropBlockEdge(task, 'left', 9.5);
  assert.equal(leftMin.start, 6.5);
  assert.equal(leftMin.duration, 0.5);

  // Left-edge drag below 0 -> clamps start to 0, end stays 7.0 (duration 7.0)
  const leftZero = cropBlockEdge(task, 'left', -2.0);
  assert.equal(leftZero.start, 0);
  assert.equal(leftZero.duration, 7.0);

  // Right-edge drag outward to 10.26 -> snaps to 10.5 (start stays 4.0, duration = 6.5)
  const rightOut = cropBlockEdge(task, 'right', 10.26);
  assert.equal(rightOut.start, 4.0);
  assert.equal(rightOut.duration, 6.5);

  // Right-edge drag beyond 18h -> clamps to 18.0 (duration = 14.0)
  const rightMax = cropBlockEdge(task, 'right', 21.0);
  assert.equal(rightMax.start, 4.0);
  assert.equal(rightMax.duration, 14.0);

  // Right-edge drag below start -> clamps min 0.5h
  const rightMin = cropBlockEdge(task, 'right', 1.0);
  assert.equal(rightMin.start, 4.0);
  assert.equal(rightMin.duration, 0.5);

  // Curve blocks (meal, exercise, break, focus) work identically and autoArrange skips focus blocks
  const focusBlock: RecoveryBlock = {
    id: 'focus-1',
    label: 'FOCUS',
    start: 2.0,
    duration: 2.0,
    type: 'focus',
  };
  const croppedFocus = cropBlockEdge(focusBlock, 'right', 5.5);
  assert.equal(croppedFocus.start, 2.0);
  assert.equal(croppedFocus.duration, 3.5);

  // Cropping a completed task updates Signal Ratio immediately when paired with uncompleted tasks
  const pair: SignalTask[] = [
    { ...task, start: 1.0, duration: 1.0, completed: true },
    { id: 'st-2', code: 'ST-02', name: 'BUILD', start: 5.0, duration: 5.0, weight: 1.0, completed: false },
  ];
  const beforeMetrics = computeSignalMetrics(pair, []);
  const expandedFirst = cropBlockEdge(pair[0], 'right', 6.0); // duration 1h -> 5h
  const afterMetrics = computeSignalMetrics([expandedFirst, pair[1]], []);
  assert.ok(afterMetrics.signalRatioPct > beforeMetrics.signalRatioPct);
});

test('Wake Up Sync axis formatting and live NOW marker positioning across 0..18h', () => {
  // Unsynced default labels
  assert.equal(formatTimelineAxisHour(0, null), '00h');
  assert.equal(formatTimelineAxisHour(18, null), '18h');
  assert.equal(computeNowMarkerPosition(null, Date.now()).visible, false);

  // Local 07:30 wake timestamp
  const wakeDate = new Date(2026, 4, 15, 7, 30, 0, 0);
  const wakeMs = wakeDate.getTime();
  assert.equal(formatLocalClock(wakeMs), '07:30');
  assert.equal(formatTimelineAxisHour(0, wakeMs), '07:30');
  assert.equal(formatTimelineAxisHour(4, wakeMs), '11:30');
  assert.equal(formatTimelineAxisHour(18, wakeMs), '01:30');

  // NOW at +4.5h (25% of 18h)
  const atMid = computeNowMarkerPosition(wakeMs, wakeMs + 4.5 * 3_600_000);
  assert.equal(atMid.visible, true);
  assert.equal(atMid.elapsedHours, 4.5);
  assert.equal(atMid.pct, 25);
  assert.equal(atMid.formattedClock, '12:00');

  // Out of 0..18h bounds
  assert.equal(computeNowMarkerPosition(wakeMs, wakeMs - 1000).visible, false);
  assert.equal(computeNowMarkerPosition(wakeMs, wakeMs + 18.5 * 3_600_000).visible, false);
});

test('toggleEnergyPeak and computeEnergyCurvePoints produce sharp upward deflections & tier curve levels', () => {
  const res1 = toggleEnergyPeak([], 6.12, 'peak');
  assert.equal(res1.action, 'added');
  assert.equal(res1.peaks.length, 1);
  assert.equal(res1.peaks[0].hour, 6.0);
  assert.equal(res1.peaks[0].tier, 'peak');

  // Clicking nearby toggles peak off
  const res2 = toggleEnergyPeak(res1.peaks, 6.2, 'peak');
  assert.equal(res2.action, 'removed');
  assert.equal(res2.peaks.length, 0);

  // Curve trace with recovery block, focus block, and energy peak
  const blocks: RecoveryBlock[] = [
    { id: 'm1', label: 'MEAL', start: 2.0, duration: 1.0, type: 'meal' },
    { id: 'f1', label: 'FOCUS', start: 10.0, duration: 2.0, type: 'focus' },
  ];
  const peaks = toggleEnergyPeak([], 6.0, 'peak').peaks;
  const pts = computeEnergyCurvePoints(blocks, [], peaks, 180);

  const atMeal = pts.find((p) => Math.abs(p.hour - 2.5) < 0.08)!;
  const atFocus = pts.find((p) => Math.abs(p.hour - 11.0) < 0.08)!;
  const atPeak = pts.find((p) => Math.abs(p.hour - 6.0) < 0.08)!;
  const atSteady = pts.find((p) => Math.abs(p.hour - 15.0) < 0.08)!;

  // Smaller SVG y = higher energy on screen
  assert.ok(atPeak.y < atSteady.y - 20, `Peak y=${atPeak.y} should deflect sharply upward above steady y=${atSteady.y}`);
  assert.ok(atFocus.y < atSteady.y - 15, `Focus y=${atFocus.y} should sit in PEAK FOCUS tier above steady y=${atSteady.y}`);
  assert.ok(atMeal.y > atSteady.y + 20, `Meal y=${atMeal.y} should sit in RECOVERY tier below steady y=${atSteady.y}`);
});
