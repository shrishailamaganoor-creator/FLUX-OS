import test from 'node:test';
import assert from 'node:assert/strict';
import {
  MAX_SIGNAL_TASKS,
  TOTAL_HOURS,
  addSignalTask,
  adjustRecoveryBlock,
  autoArrangeSignalTasks,
  canAddSignalTask,
  createDefaultRecoveryBlocks,
  createDefaultSignalTasks,
  syncSignalTasksWithTop3,
  tasksToTop3Slots,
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
