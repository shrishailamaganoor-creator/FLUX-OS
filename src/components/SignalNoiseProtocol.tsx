import React, { useEffect, useMemo, useRef, useState } from 'react';

export const TOTAL_HOURS = 18;
export const MAX_SIGNAL_TASKS = 3;
export const STORAGE_KEY = 'FLUX_SIGNAL_NOISE_V1';

const MESH_COLS = 260;
const MESH_ROWS = 72;

export type RecoveryBlockType = 'meal' | 'exercise' | 'break' | 'focus';

export type EnergyTier = 'peak' | 'steady' | 'recovery';

export interface SignalTask {
  id: string;
  code: string;
  name: string;
  start: number;
  duration: number;
  weight: number;
  completed: boolean;
}

export interface RecoveryBlock {
  id: string;
  label: string;
  start: number;
  duration: number;
  type: RecoveryBlockType;
}

export interface EnergyPeak {
  id: string;
  hour: number;
  intensity: number;
  tier: EnergyTier;
}

export interface NoiseSpike {
  hour: number;
  intensity: number;
}

export interface NoiseBinItem {
  id: string;
  text: string;
  createdAt: number;
}

export interface SignalNoisePersistedState {
  tasks: SignalTask[];
  fixedBlocks: RecoveryBlock[];
  spikes: NoiseSpike[];
  noiseBin?: NoiseBinItem[];
  wakeUpTimestamp?: number | null;
  energyPeaks?: EnergyPeak[];
}

export interface Top3PrioritySlot {
  text: string;
  done: boolean;
}

export interface SignalNoiseProtocolProps {
  theme?: string;
  top3Slots?: Top3PrioritySlot[];
  onSyncTop3?: (nextSlots: Top3PrioritySlot[]) => void;
}

interface KineticPulse {
  originHour: number;
  radius: number;
  speed: number;
  amplitude: number;
}

export function createDefaultRecoveryBlocks(): RecoveryBlock[] {
  return [
    { id: 'meal-1', label: 'MEAL', start: 2.5, duration: 2.5, type: 'meal' },
    { id: 'exercise-1', label: 'EXERCISE', start: 7.5, duration: 1.5, type: 'exercise' },
    { id: 'meal-2', label: 'MEAL', start: 13.0, duration: 2.5, type: 'meal' },
  ];
}

export function createDefaultSignalTasks(): SignalTask[] {
  return [
    {
      id: 'st-02',
      code: 'ST-02',
      name: 'SYSTEM BUILD',
      start: 5.0,
      duration: 2.5,
      weight: 1.8,
      completed: false,
    },
    {
      id: 'st-03',
      code: 'ST-03',
      name: 'CREATIVE ARCHITECTURE',
      start: 9.0,
      duration: 4.0,
      weight: 1.6,
      completed: false,
    },
    {
      id: 'st-04',
      code: 'ST-04',
      name: 'KERNEL DISTILLATION',
      start: 15.5,
      duration: 2.0,
      weight: 1.5,
      completed: false,
    },
  ];
}

export function createDefaultSpikes(): NoiseSpike[] {
  return [{ hour: 15.2, intensity: 0.48 }];
}

function snapHalf(value: number): number {
  return Math.round(value * 2) / 2;
}

function snapQuarter(value: number): number {
  return Math.round(value * 4) / 4;
}

export function formatLocalClock(timestampMs: number): string {
  const date = new Date(timestampMs);
  const hh = String(date.getHours()).padStart(2, '0');
  const mm = String(date.getMinutes()).padStart(2, '0');
  return `${hh}:${mm}`;
}

export function formatTimelineAxisHour(
  offsetHour: number,
  wakeUpTimestamp?: number | null
): string {
  if (
    wakeUpTimestamp === null ||
    wakeUpTimestamp === undefined ||
    !Number.isFinite(wakeUpTimestamp)
  ) {
    return `${String(offsetHour).padStart(2, '0')}h`;
  }
  return formatLocalClock(wakeUpTimestamp + offsetHour * 3_600_000);
}

export function computeNowMarkerPosition(
  wakeUpTimestamp?: number | null,
  nowMs: number = Date.now()
): {
  visible: boolean;
  elapsedHours: number;
  pct: number;
  formattedClock: string;
} {
  if (
    wakeUpTimestamp === null ||
    wakeUpTimestamp === undefined ||
    !Number.isFinite(wakeUpTimestamp) ||
    !Number.isFinite(nowMs)
  ) {
    return { visible: false, elapsedHours: 0, pct: 0, formattedClock: '' };
  }
  const elapsedHours = (nowMs - wakeUpTimestamp) / 3_600_000;
  const visible = elapsedHours >= 0 && elapsedHours <= TOTAL_HOURS;
  const clamped = Math.max(0, Math.min(TOTAL_HOURS, elapsedHours));
  return {
    visible,
    elapsedHours,
    pct: (clamped / TOTAL_HOURS) * 100,
    formattedClock: formatLocalClock(nowMs),
  };
}

export function cropBlockEdge<T extends { start: number; duration: number }>(
  block: T,
  edge: 'left' | 'right',
  targetHour: number,
  maxDuration: number = TOTAL_HOURS
): T {
  if (!Number.isFinite(targetHour)) return block;
  const origStart = Math.max(0, Math.min(TOTAL_HOURS - 0.5, snapHalf(block.start)));
  const origEnd = Math.max(
    origStart + 0.5,
    Math.min(TOTAL_HOURS, snapHalf(block.start + block.duration))
  );
  const effectiveMaxDur = Math.max(0.5, Math.min(TOTAL_HOURS, snapHalf(maxDuration)));
  const snappedTarget = snapHalf(targetHour);

  if (edge === 'left') {
    const minStart = Math.max(0, snapHalf(origEnd - effectiveMaxDur));
    const maxStart = Math.max(0, snapHalf(origEnd - 0.5));
    const nextStart = Math.max(minStart, Math.min(maxStart, snappedTarget));
    const nextDuration = Math.max(0.5, snapHalf(origEnd - nextStart));
    return {
      ...block,
      start: nextStart,
      duration: nextDuration,
    };
  }

  const minEnd = Math.min(TOTAL_HOURS, snapHalf(origStart + 0.5));
  const maxEnd = Math.min(TOTAL_HOURS, snapHalf(origStart + effectiveMaxDur));
  const nextEnd = Math.max(minEnd, Math.min(maxEnd, snappedTarget));
  const nextDuration = Math.max(0.5, snapHalf(nextEnd - origStart));
  return {
    ...block,
    start: origStart,
    duration: nextDuration,
  };
}

export function toggleEnergyPeak(
  peaks: readonly EnergyPeak[],
  targetHour: number,
  tier: EnergyTier = 'peak'
): { peaks: EnergyPeak[]; action: 'added' | 'removed'; peak?: EnergyPeak } {
  const clampedHour = Math.max(0, Math.min(TOTAL_HOURS, snapQuarter(targetHour)));
  const existingIdx = peaks.findIndex((p) => Math.abs(p.hour - clampedHour) <= 0.4);
  if (existingIdx !== -1) {
    const removed = peaks[existingIdx];
    return {
      peaks: peaks.filter((_, idx) => idx !== existingIdx),
      action: 'removed',
      peak: removed,
    };
  }

  const intensity = tier === 'peak' ? 1.0 : tier === 'steady' ? 0.72 : 0.48;
  const nextPeak: EnergyPeak = {
    id: `ep-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    hour: clampedHour,
    intensity,
    tier,
  };
  return {
    peaks: [...peaks, nextPeak].sort((a, b) => a.hour - b.hour),
    action: 'added',
    peak: nextPeak,
  };
}

export function computeEnergyCurvePoints(
  fixedBlocks: readonly RecoveryBlock[],
  tasks: readonly SignalTask[],
  energyPeaks: readonly EnergyPeak[],
  steps: number = 260
): Array<{ hour: number; x: number; y: number }> {
  const pts: Array<{ hour: number; x: number; y: number }> = [];
  for (let i = 0; i <= steps; i++) {
    const hour = (i / steps) * TOTAL_HOURS;
    const x = (i / steps) * 1800;
    // Baseline sits in STEADY tier (y = 50)
    let y = 50 + Math.sin(hour * 1.45) * 2.2 + Math.cos(hour * 3.8) * 1.0;

    // Critical signal blocks elevate toward PEAK FOCUS (y ~ 22..28)
    for (const task of tasks) {
      const tEnd = task.start + task.duration;
      if (hour >= task.start && hour <= tEnd) {
        const lift = task.completed ? 26 : 22;
        y -= lift;
        break;
      } else if (Math.abs(hour - task.start) < 0.28 || Math.abs(hour - tEnd) < 0.28) {
        y -= 10;
      }
    }

    // Curve blocks adjust tier: focus elevates to PEAK FOCUS, recovery blocks dip to RECOVERY (y = 82)
    for (const block of fixedBlocks) {
      const bEnd = block.start + block.duration;
      if (hour >= block.start && hour <= bEnd) {
        y = block.type === 'focus' ? 20 : 82;
        break;
      } else if (Math.abs(hour - block.start) < 0.24 || Math.abs(hour - bEnd) < 0.24) {
        y = block.type === 'focus' ? 35 : 66;
      }
    }

    // Logged energy peaks create sharp upward deflections clamped cleanly inside the graph bounds
    for (const peak of energyPeaks) {
      const dist = hour - peak.hour;
      const deflection = Math.exp(-(dist * dist) / (2 * 0.16 * 0.16)) * (28 * peak.intensity);
      y -= deflection;
    }

    pts.push({
      hour,
      x,
      y: Math.max(14, Math.min(90, y)),
    });
  }
  return pts;
}

export function canAddSignalTask(tasks: readonly SignalTask[]): boolean {
  return tasks.length < MAX_SIGNAL_TASKS;
}

export function addSignalTask(
  tasks: readonly SignalTask[],
  input: { rawName: string; start: number; duration: number; weight: number }
): { tasks: SignalTask[]; added: SignalTask | null; reason?: string } {
  if (!canAddSignalTask(tasks)) {
    return { tasks: [...tasks], added: null, reason: 'MAX 3 NODES LOCKED' };
  }

  const raw = input.rawName.trim().toUpperCase();
  if (!raw || Number.isNaN(input.start) || Number.isNaN(input.duration)) {
    return { tasks: [...tasks], added: null, reason: 'INVALID NODE INPUT' };
  }

  const clampedStart = Math.max(0, Math.min(17.5, snapHalf(input.start)));
  const maxDur = Math.max(0.5, TOTAL_HOURS - clampedStart);
  const clampedDur = Math.max(0.5, Math.min(maxDur, snapHalf(input.duration)));
  const nextIdx = String(tasks.length + 2).padStart(2, '0');

  let code = `ST-${nextIdx}`;
  let cleanName = raw;
  if (raw.includes(':')) {
    const parts = raw.split(':');
    const parsedCode = parts[0].trim();
    const parsedName = parts.slice(1).join(':').trim();
    if (parsedCode && parsedName) {
      code = parsedCode;
      cleanName = parsedName;
    }
  }

  const weight = Number.isFinite(input.weight) ? Math.max(0.5, Math.min(3.0, input.weight)) : 1.0;

  const added: SignalTask = {
    id: `st-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    code,
    name: cleanName,
    start: clampedStart,
    duration: clampedDur,
    weight,
    completed: false,
  };

  return {
    tasks: [...tasks, added],
    added,
  };
}

export function adjustRecoveryBlock(
  blocks: readonly RecoveryBlock[],
  blockId: string,
  patch: Partial<Pick<RecoveryBlock, 'label' | 'start' | 'duration' | 'type'>>
): RecoveryBlock[] {
  return blocks.map((block) => {
    if (block.id !== blockId) return block;

    const rawStart = patch.start !== undefined && Number.isFinite(patch.start) ? patch.start : block.start;
    const clampedStart = Math.max(0, Math.min(17.5, snapHalf(rawStart)));

    const rawDuration =
      patch.duration !== undefined && Number.isFinite(patch.duration) ? patch.duration : block.duration;
    const maxAllowedDuration = Math.max(0.5, snapHalf(TOTAL_HOURS - clampedStart));
    const clampedDuration = Math.max(0.5, Math.min(6, maxAllowedDuration, snapHalf(rawDuration)));

    const nextLabel =
      patch.label !== undefined
        ? patch.label.trim().toUpperCase() || block.label
        : block.label;

    const nextType = patch.type ?? block.type;

    return {
      ...block,
      label: nextLabel,
      start: clampedStart,
      duration: clampedDuration,
      type: nextType,
    };
  });
}

export function syncSignalTasksWithTop3(
  currentTasks: readonly SignalTask[],
  top3Slots?: readonly Top3PrioritySlot[]
): SignalTask[] {
  if (!top3Slots || top3Slots.length === 0) return [...currentTasks];
  const hasAnyFilled = top3Slots.some((s) => s.text.trim().length > 0);
  if (!hasAnyFilled) return [...currentTasks];

  const defaults = createDefaultSignalTasks();
  const next: SignalTask[] = [];
  top3Slots.slice(0, MAX_SIGNAL_TASKS).forEach((slot, idx) => {
    const cleanText = slot.text.trim();
    if (!cleanText) return;
    const base = currentTasks[idx] || defaults[idx] || defaults[0];
    next.push({
      id: base.id || `st-top3-${idx + 1}`,
      code: `ST-0${idx + 1}`,
      name: cleanText.toUpperCase(),
      start: base.start,
      duration: base.duration,
      weight: base.weight,
      completed: Boolean(slot.done),
    });
  });
  return next;
}

export function tasksToTop3Slots(tasks: readonly SignalTask[]): Top3PrioritySlot[] {
  return [0, 1, 2].map((idx) => {
    const task = tasks[idx];
    return task ? { text: task.name, done: Boolean(task.completed) } : { text: '', done: false };
  });
}

export function autoArrangeSignalTasks(
  tasks: readonly SignalTask[],
  fixedBlocks: readonly RecoveryBlock[]
): SignalTask[] {
  const sorted = [...tasks]
    .map((t) => ({ ...t }))
    .sort((a, b) => b.weight - a.weight);

  const occupied = fixedBlocks
    .filter((b) => b.type !== 'focus')
    .map((b) => ({ start: b.start, end: b.start + b.duration }))
    .sort((a, b) => a.start - b.start);

  for (const task of sorted) {
    let candidateStart = 0.0;
    for (const slot of occupied) {
      if (candidateStart + task.duration <= slot.start + 0.001) {
        break;
      }
      if (candidateStart < slot.end) {
        candidateStart = slot.end;
      }
    }
    if (candidateStart + task.duration > TOTAL_HOURS) {
      candidateStart = Math.max(0, TOTAL_HOURS - task.duration);
    }
    task.start = +candidateStart.toFixed(1);
    occupied.push({ start: task.start, end: task.start + task.duration });
    occupied.sort((a, b) => a.start - b.start);
  }

  return sorted;
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

function gaussianSpatialPass(arr: Float32Array, scratch: Float32Array, passes = 3): void {
  for (let p = 0; p < passes; p++) {
    for (let i = 0; i < MESH_COLS; i++) {
      const im2 = arr[Math.max(0, i - 2)];
      const im1 = arr[Math.max(0, i - 1)];
      const i0 = arr[i];
      const ip1 = arr[Math.min(MESH_COLS - 1, i + 1)];
      const ip2 = arr[Math.min(MESH_COLS - 1, i + 2)];
      scratch[i] = 0.06 * im2 + 0.24 * im1 + 0.4 * i0 + 0.24 * ip1 + 0.06 * ip2;
    }
    arr.set(scratch);
  }
}

function stepCriticallyDampedField(
  curr: Float32Array,
  vel: Float32Array,
  target: Float32Array,
  dt: number,
  omega = 4.5
): void {
  const omegaSq = omega * omega;
  const twoOmega = 2.0 * omega;
  for (let i = 0; i < MESH_COLS; i++) {
    const disp = curr[i] - target[i];
    const accel = -omegaSq * disp - twoOmega * vel[i];
    vel[i] += accel * dt;
    curr[i] += vel[i] * dt;
  }
}

export function createDefaultNoiseBin(): NoiseBinItem[] {
  return [];
}

export function addNoiseBinItem(bin: NoiseBinItem[], rawText: string): NoiseBinItem[] {
  const clean = rawText.trim();
  if (!clean) return bin;
  const item: NoiseBinItem = {
    id: `nb-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
    text: clean.toUpperCase(),
    createdAt: Date.now(),
  };
  return [item, ...bin];
}

export function removeNoiseBinItem(bin: NoiseBinItem[], itemId: string): NoiseBinItem[] {
  return bin.filter((item) => item.id !== itemId);
}

export function computeSignalMetrics(tasks: SignalTask[], spikes: NoiseSpike[]) {
  let totalSignalHours = 0;
  let completedSignalHours = 0;
  let completedCount = 0;

  for (const t of tasks) {
    totalSignalHours += t.duration;
    if (t.completed) {
      completedSignalHours += t.duration;
      completedCount += 1;
    }
  }

  const completionRatio = totalSignalHours > 0 ? completedSignalHours / totalSignalHours : 0;
  const lockShare = tasks.length > 0 ? completedCount / MAX_SIGNAL_TASKS : 0;
  const totalSpike = spikes.reduce((sum, s) => sum + s.intensity, 0);

  const rawRatio =
    tasks.length === 0
      ? Math.max(0, 100 - Math.round(totalSpike * 25))
      : Math.round((completionRatio * 0.7 + lockShare * 0.3) * 100 - totalSpike * 18);
  const signalRatioPct = Math.max(0, Math.min(100, rawRatio));

  const waveStatus: 'CALM' | 'ACTIVE' | 'TURBULENT' =
    totalSpike >= 0.8 || (tasks.length > 0 && signalRatioPct < 35)
      ? 'TURBULENT'
      : completedCount === tasks.length && totalSpike === 0
        ? 'CALM'
        : 'ACTIVE';

  return {
    completedCount,
    totalSignalHours,
    completedSignalHours,
    signalRatioPct,
    totalSpike,
    waveStatus,
  };
}

function loadPersistedState(): SignalNoisePersistedState {
  const fallback: SignalNoisePersistedState = {
    tasks: createDefaultSignalTasks(),
    fixedBlocks: createDefaultRecoveryBlocks(),
    spikes: createDefaultSpikes(),
    noiseBin: createDefaultNoiseBin(),
    wakeUpTimestamp: null,
    energyPeaks: [],
  };

  if (typeof window === 'undefined' || !window.localStorage) {
    return fallback;
  }

  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as Partial<SignalNoisePersistedState>;
    if (!parsed || typeof parsed !== 'object') return fallback;

    const tasks = Array.isArray(parsed.tasks)
      ? parsed.tasks
          .filter(
            (t): t is SignalTask =>
              Boolean(t) &&
              typeof t.id === 'string' &&
              typeof t.code === 'string' &&
              typeof t.name === 'string' &&
              typeof t.start === 'number' &&
              typeof t.duration === 'number' &&
              typeof t.weight === 'number' &&
              typeof t.completed === 'boolean'
          )
          .slice(0, MAX_SIGNAL_TASKS)
      : fallback.tasks;

    const fixedBlocks = Array.isArray(parsed.fixedBlocks) && parsed.fixedBlocks.length > 0
      ? parsed.fixedBlocks.filter(
          (b): b is RecoveryBlock =>
            Boolean(b) &&
            typeof b.id === 'string' &&
            typeof b.label === 'string' &&
            typeof b.start === 'number' &&
            typeof b.duration === 'number' &&
            (b.type === 'meal' || b.type === 'exercise' || b.type === 'break' || b.type === 'focus')
        )
      : fallback.fixedBlocks;

    const spikes = Array.isArray(parsed.spikes)
      ? parsed.spikes.filter(
          (s): s is NoiseSpike =>
            Boolean(s) && typeof s.hour === 'number' && typeof s.intensity === 'number'
        )
      : fallback.spikes;

    const noiseBin = Array.isArray(parsed.noiseBin)
      ? parsed.noiseBin.filter(
          (item): item is NoiseBinItem =>
            Boolean(item) &&
            typeof item.id === 'string' &&
            typeof item.text === 'string' &&
            typeof item.createdAt === 'number'
        )
      : [];

    const wakeUpTimestamp =
      typeof parsed.wakeUpTimestamp === 'number' && Number.isFinite(parsed.wakeUpTimestamp)
        ? parsed.wakeUpTimestamp
        : null;

    const energyPeaks = Array.isArray(parsed.energyPeaks)
      ? parsed.energyPeaks.filter(
          (p): p is EnergyPeak =>
            Boolean(p) &&
            typeof p.id === 'string' &&
            typeof p.hour === 'number' &&
            typeof p.intensity === 'number' &&
            (p.tier === 'peak' || p.tier === 'steady' || p.tier === 'recovery')
        )
      : [];

    return { tasks, fixedBlocks, spikes, noiseBin, wakeUpTimestamp, energyPeaks };
  } catch {
    return fallback;
  }
}

export const SignalNoiseProtocol: React.FC<SignalNoiseProtocolProps> = ({
  theme = 'obsidian',
  top3Slots,
  onSyncTop3,
}) => {
  const isPaper = theme === 'paper';
  const mutedInk = isPaper ? '#52514E' : '#A1A1AA';
  const accentBg = '#10B981';
  const accentFg = '#052E16';
  const accentBorder = '#059669';

  const [initial] = useState<SignalNoisePersistedState>(() => loadPersistedState());
  const [tasks, setTasks] = useState<SignalTask[]>(() =>
    syncSignalTasksWithTop3(initial.tasks, top3Slots)
  );
  const [fixedBlocks, setFixedBlocks] = useState<RecoveryBlock[]>(initial.fixedBlocks);
  const [spikes, setSpikes] = useState<NoiseSpike[]>(initial.spikes);
  const [noiseBin, setNoiseBin] = useState<NoiseBinItem[]>(initial.noiseBin ?? []);
  const [wakeUpTimestamp, setWakeUpTimestamp] = useState<number | null>(
    initial.wakeUpTimestamp ?? null
  );
  const [energyPeaks, setEnergyPeaks] = useState<EnergyPeak[]>(initial.energyPeaks ?? []);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [noiseBinInput, setNoiseBinInput] = useState('');
  const [editingBlockId, setEditingBlockId] = useState<string | null>(null);
  const [cropBlockId, setCropBlockId] = useState<string | null>(null);

  // Inject node form state
  const [taskNameInput, setTaskNameInput] = useState('');
  const [taskStartInput, setTaskStartInput] = useState('0.5');
  const [taskDurationInput, setTaskDurationInput] = useState('2.0');
  const [taskWeightInput, setTaskWeightInput] = useState('1.0');
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  // Probe HUD state
  const [hoverProbe, setHoverProbe] = useState<{
    relX: number;
    relY: number;
    tipX: number;
    tipY: number;
    hour: string;
    localSignalPct: number;
    localState: string;
  } | null>(null);

  const trajectoryContainerRef = useRef<HTMLDivElement | null>(null);
  const curveContainerRef = useRef<HTMLDivElement | null>(null);
  const dragStateRef = useRef<{
    taskId: string;
    startX: number;
    origStart: number;
    moved: boolean;
  } | null>(null);
  const curveDragRef = useRef<{
    blockId: string;
    startX: number;
    origStart: number;
    moved: boolean;
  } | null>(null);
  const cropDragRef = useRef<{
    track: 'curve' | 'task';
    blockId: string;
    edge: 'left' | 'right';
  } | null>(null);
  const tapTrackerRef = useRef<{
    id: string;
    count: number;
    lastTime: number;
  }>({ id: '', count: 0, lastTime: 0 });
  const latestTasksRef = useRef(tasks);
  latestTasksRef.current = tasks;
  const latestFixedBlocksRef = useRef(fixedBlocks);
  latestFixedBlocksRef.current = fixedBlocks;
  const commitTasksRef = useRef<(updater: (prev: SignalTask[]) => SignalTask[]) => void>(() => {});

  const [draggingId, setDraggingId] = useState<string | null>(null);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const nameInputRef = useRef<HTMLInputElement | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const isPaperRef = useRef(isPaper);
  isPaperRef.current = isPaper;

  // Physics buffers (persistent across renders)
  const fieldsRef = useRef({
    targetLocalNoise: new Float32Array(MESH_COLS).fill(0.45),
    currLocalNoise: new Float32Array(MESH_COLS).fill(0.45),
    velLocalNoise: new Float32Array(MESH_COLS).fill(0.0),

    targetLocalLock: new Float32Array(MESH_COLS).fill(0.0),
    currLocalLock: new Float32Array(MESH_COLS).fill(0.0),
    velLocalLock: new Float32Array(MESH_COLS).fill(0.0),

    targetLocalPinch: new Float32Array(MESH_COLS).fill(0.32),
    currLocalPinch: new Float32Array(MESH_COLS).fill(0.32),
    velLocalPinch: new Float32Array(MESH_COLS).fill(0.0),

    targetHeat: new Float32Array(MESH_COLS).fill(0.0),
    currHeat: new Float32Array(MESH_COLS).fill(0.0),
    velHeat: new Float32Array(MESH_COLS).fill(0.0),

    smoothScratch: new Float32Array(MESH_COLS),
    projX: new Float32Array(MESH_COLS * MESH_ROWS),
    projY: new Float32Array(MESH_COLS * MESH_ROWS),
    projZ: new Float32Array(MESH_COLS * MESH_ROWS),
    kineticPulses: [] as KineticPulse[],

    mouseXNorm: -1,
    mouseYNorm: -1,
    smoothMouseInfluence: 0,
    targetCalm: 1,
    currCalm: 1,
    targetTurbulence: 0,
    currTurbulence: 0,
    globalTime: 0,
    canvasWidth: 800,
    canvasHeight: 340,
    canvasDpr: 1,
    gridCacheCanvas: null as HTMLCanvasElement | null,
  });

  const showToast = (msg: string) => {
    setToastMsg(msg);
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => {
      setToastMsg(null);
    }, 2500);
  };

  const triggerGentleWaveSwell = (originHour: number, amplitude = 0.22) => {
    fieldsRef.current.kineticPulses.push({
      originHour,
      radius: 0.0,
      speed: 5.2,
      amplitude,
    });
  };

  // Persist to localStorage
  useEffect(() => {
    try {
      const payload: SignalNoisePersistedState = {
        tasks,
        fixedBlocks,
        spikes,
        noiseBin,
        wakeUpTimestamp,
        energyPeaks,
      };
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
    } catch {
      // Ignore quota/storage errors
    }
  }, [tasks, fixedBlocks, spikes, noiseBin, wakeUpTimestamp, energyPeaks]);

  // 30s live clock interval when Wake Up Sync is active
  useEffect(() => {
    if (!wakeUpTimestamp) return;
    setNowMs(Date.now());
    const timer = window.setInterval(() => {
      setNowMs(Date.now());
    }, 30_000);
    return () => window.clearInterval(timer);
  }, [wakeUpTimestamp]);

  // Global window pointer listeners so dragging Signal/Curve blocks and Crop handles never drops capture
  useEffect(() => {
    const handleWindowPointerMove = (e: PointerEvent) => {
      const taskDrag = dragStateRef.current;
      if (taskDrag) {
        const rect = trajectoryContainerRef.current?.getBoundingClientRect();
        if (rect && rect.width > 0) {
          const dx = e.clientX - taskDrag.startX;
          if (Math.abs(dx) > 4) taskDrag.moved = true;
          if (taskDrag.moved) {
            const targetTask = latestTasksRef.current.find((t) => t.id === taskDrag.taskId);
            if (targetTask) {
              const deltaHours = (dx / rect.width) * TOTAL_HOURS;
              const maxStart = Math.max(0, TOTAL_HOURS - targetTask.duration);
              const snapped = Math.max(0, Math.min(maxStart, snapHalf(taskDrag.origStart + deltaHours)));
              setTasks((prev) =>
                prev.map((item) => (item.id === taskDrag.taskId ? { ...item, start: snapped } : item))
              );
            }
          }
        }
      }

      const curveDrag = curveDragRef.current;
      if (curveDrag) {
        const rect = curveContainerRef.current?.getBoundingClientRect();
        if (rect && rect.width > 0) {
          const dx = e.clientX - curveDrag.startX;
          if (Math.abs(dx) > 4) curveDrag.moved = true;
          if (curveDrag.moved) {
            const targetBlock = latestFixedBlocksRef.current.find((b) => b.id === curveDrag.blockId);
            if (targetBlock) {
              const deltaHours = (dx / rect.width) * TOTAL_HOURS;
              const maxStart = Math.max(0, TOTAL_HOURS - targetBlock.duration);
              const snapped = Math.max(0, Math.min(maxStart, snapHalf(curveDrag.origStart + deltaHours)));
              setFixedBlocks((prev) =>
                prev.map((item) => (item.id === curveDrag.blockId ? { ...item, start: snapped } : item))
              );
            }
          }
        }
      }

      const cropDrag = cropDragRef.current;
      if (cropDrag) {
        const rect =
          cropDrag.track === 'task'
            ? trajectoryContainerRef.current?.getBoundingClientRect()
            : curveContainerRef.current?.getBoundingClientRect();
        if (rect && rect.width > 0) {
          const targetHour = ((e.clientX - rect.left) / rect.width) * TOTAL_HOURS;
          if (cropDrag.track === 'task') {
            setTasks((prev) =>
              prev.map((item) =>
                item.id === cropDrag.blockId ? cropBlockEdge(item, cropDrag.edge, targetHour) : item
              )
            );
          } else {
            setFixedBlocks((prev) =>
              prev.map((item) =>
                item.id === cropDrag.blockId ? cropBlockEdge(item, cropDrag.edge, targetHour) : item
              )
            );
          }
        }
      }
    };

    const handleWindowPointerEnd = (e: PointerEvent) => {
      const taskDrag = dragStateRef.current;
      if (taskDrag) {
        dragStateRef.current = null;
        setDraggingId(null);
        if (taskDrag.moved) {
          const movedTask = latestTasksRef.current.find((t) => t.id === taskDrag.taskId);
          commitTasksRef.current((prev) => prev);
          if (movedTask) {
            showToast(`MOVED ${movedTask.name} TO ${movedTask.start}h`);
          }
        } else {
          if (!registerBlockTap(taskDrag.taskId, e.detail || 0)) {
            if (cropBlockId && cropBlockId !== taskDrag.taskId) {
              setCropBlockId(null);
            }
            handleToggleTask(taskDrag.taskId);
          }
        }
      }

      const curveDrag = curveDragRef.current;
      if (curveDrag) {
        curveDragRef.current = null;
        setDraggingId(null);
        if (curveDrag.moved) {
          const movedBlock = latestFixedBlocksRef.current.find((b) => b.id === curveDrag.blockId);
          if (movedBlock) {
            showToast(`MOVED ${movedBlock.label} TO ${movedBlock.start}h`);
          }
        } else {
          if (!registerBlockTap(curveDrag.blockId, e.detail || 0)) {
            if (cropBlockId && cropBlockId !== curveDrag.blockId) {
              setCropBlockId(null);
            }
            setEditingBlockId((prev) => (prev === curveDrag.blockId ? null : curveDrag.blockId));
          }
        }
      }

      const cropDrag = cropDragRef.current;
      if (cropDrag) {
        cropDragRef.current = null;
        setDraggingId(null);
        if (cropDrag.track === 'task') {
          commitTasksRef.current((prev) => prev);
        }
      }
    };

    window.addEventListener('pointermove', handleWindowPointerMove);
    window.addEventListener('pointerup', handleWindowPointerEnd);
    window.addEventListener('pointercancel', handleWindowPointerEnd);
    return () => {
      window.removeEventListener('pointermove', handleWindowPointerMove);
      window.removeEventListener('pointerup', handleWindowPointerEnd);
      window.removeEventListener('pointercancel', handleWindowPointerEnd);
    };
  }, [cropBlockId]);

  // Exit Crop Mode cleanly when clicking/tapping outside the cropped block or pressing Escape
  useEffect(() => {
    if (!cropBlockId) return;
    const handleOutsidePointerDown = (e: PointerEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && target.closest(`[data-crop-block-id="${cropBlockId}"]`)) {
        return;
      }
      setCropBlockId(null);
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setCropBlockId(null);
      }
    };
    document.addEventListener('pointerdown', handleOutsidePointerDown);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('pointerdown', handleOutsidePointerDown);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [cropBlockId]);

  // Recompute Gaussian target fields whenever tasks, fixedBlocks, spikes, or energyPeaks change
  useEffect(() => {
    const f = fieldsRef.current;
    const metrics = computeSignalMetrics(tasks, spikes);
    const allLockedCalm =
      tasks.length >= MAX_SIGNAL_TASKS &&
      metrics.completedCount === tasks.length &&
      spikes.length === 0;
    const lockFraction = tasks.length > 0 ? metrics.completedCount / tasks.length : 1;

    f.targetCalm = allLockedCalm
      ? 1.0
      : Math.max(0.0, lockFraction * 0.75 - Math.min(0.75, metrics.totalSpike * 0.45));
    f.targetTurbulence = Math.max(
      0.0,
      Math.min(1.0, metrics.totalSpike * 0.55 + (1 - metrics.signalRatioPct / 100) * 0.5)
    );

    for (let c = 0; c < MESH_COLS; c++) {
      const hour = (c / (MESH_COLS - 1)) * TOTAL_HOURS;

      let noise = (allLockedCalm ? 0.16 : 0.36) + 0.08 * Math.sin(hour * 0.55);
      let lock = 0.0;
      let pinch = allLockedCalm ? 0.58 : 0.3;
      let heat = 0.0;

      for (const b of fixedBlocks) {
        const center = b.start + b.duration * 0.5;
        const sigma = b.duration * 0.55 + 0.35;
        const dist = hour - center;
        const g = Math.exp(-(dist * dist) / (2 * sigma * sigma));
        if (b.type === 'focus') {
          lock += 0.45 * g;
          noise *= 1 - 0.25 * g;
          pinch += 0.2 * g;
        } else {
          noise *= 1 - 0.38 * g;
          pinch += 0.36 * g;
        }
      }

      for (const task of tasks) {
        const center = task.start + task.duration * 0.5;
        const sigma = task.duration * 0.48 + 0.55;
        const dist = hour - center;
        const g = Math.exp(-(dist * dist) / (2 * sigma * sigma));

        if (task.completed) {
          lock += 0.85 * g;
          noise *= 1 - 0.42 * g;
          pinch += 0.18 * g;
        } else {
          noise += 0.28 * g * task.weight;
          pinch -= 0.1 * g;
        }
      }

      for (const ns of spikes) {
        const sigma = 0.85;
        const dist = hour - ns.hour;
        const g = Math.exp(-(dist * dist) / (2 * sigma * sigma)) * ns.intensity;
        noise += 0.44 * g;
        heat += 0.9 * g;
      }

      for (const peak of energyPeaks) {
        const sigma = 0.55;
        const dist = hour - peak.hour;
        const g = Math.exp(-(dist * dist) / (2 * sigma * sigma)) * peak.intensity;
        noise += 0.34 * g;
        pinch -= 0.14 * g;
      }

      f.targetLocalNoise[c] = Math.max(0.15, Math.min(1.05, noise));
      f.targetLocalLock[c] = Math.max(0.0, Math.min(1.0, lock));
      f.targetLocalPinch[c] = Math.max(0.1, Math.min(0.75, pinch));
      f.targetHeat[c] = Math.max(0.0, Math.min(1.0, heat));
    }

    gaussianSpatialPass(f.targetLocalNoise, f.smoothScratch, 3);
    gaussianSpatialPass(f.targetLocalLock, f.smoothScratch, 3);
    gaussianSpatialPass(f.targetLocalPinch, f.smoothScratch, 3);
    gaussianSpatialPass(f.targetHeat, f.smoothScratch, 4);
  }, [tasks, fixedBlocks, spikes, energyPeaks]);

  // Build / rebuild static offscreen grid cache
  const buildStaticGridCache = () => {
    const f = fieldsRef.current;
    if (!f.gridCacheCanvas) {
      f.gridCacheCanvas = document.createElement('canvas');
    }
    const cache = f.gridCacheCanvas;
    const gctx = cache.getContext('2d');
    if (!gctx) return;

    cache.width = Math.round(f.canvasWidth * f.canvasDpr);
    cache.height = Math.round(f.canvasHeight * f.canvasDpr);
    gctx.setTransform(f.canvasDpr, 0, 0, f.canvasDpr, 0, 0);
    gctx.clearRect(0, 0, f.canvasWidth, f.canvasHeight);

    const paper = isPaperRef.current;
    gctx.strokeStyle = paper ? 'rgba(20, 20, 20, 0.08)' : 'rgba(255, 255, 255, 0.08)';
    gctx.lineWidth = 1;
    gctx.beginPath();
    for (let h = 1; h < TOTAL_HOURS; h++) {
      const x = Math.round((h / TOTAL_HOURS) * f.canvasWidth) + 0.5;
      gctx.moveTo(x, 0);
      gctx.lineTo(x, f.canvasHeight);
    }
    gctx.stroke();

    const midY = Math.round(f.canvasHeight * 0.5) + 0.5;
    gctx.save();
    gctx.strokeStyle = paper ? 'rgba(20, 20, 20, 0.16)' : 'rgba(255, 255, 255, 0.16)';
    gctx.setLineDash([4, 4]);
    gctx.beginPath();
    gctx.moveTo(0, midY);
    gctx.lineTo(f.canvasWidth, midY);
    gctx.stroke();
    gctx.restore();
  };

  // Rebuild grid cache on theme change
  useEffect(() => {
    buildStaticGridCache();
  }, [isPaper]);

  // 60fps C²-smooth 3D stippled manifold animation loop
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d', { alpha: true });
    if (!ctx) return;

    const f = fieldsRef.current;

    const resizeCanvas = () => {
      const rect = canvas.getBoundingClientRect();
      f.canvasDpr = Math.min(window.devicePixelRatio || 1, 2);
      f.canvasWidth = Math.max(1, rect.width);
      f.canvasHeight = Math.max(1, rect.height);
      canvas.width = Math.round(f.canvasWidth * f.canvasDpr);
      canvas.height = Math.round(f.canvasHeight * f.canvasDpr);
      ctx.setTransform(f.canvasDpr, 0, 0, f.canvasDpr, 0, 0);
      buildStaticGridCache();
    };

    resizeCanvas();
    window.addEventListener('resize', resizeCanvas);

    let lastFrameTime = performance.now();
    let rafId = 0;

    const renderSculpturalManifold = (now: number) => {
      const rawDt = (now - lastFrameTime) * 0.001;
      lastFrameTime = now;
      const dt = Math.max(0.001, Math.min(0.033, rawDt));

      const width = f.canvasWidth;
      const height = f.canvasHeight;

      for (let i = f.kineticPulses.length - 1; i >= 0; i--) {
        f.kineticPulses[i].radius += f.kineticPulses[i].speed * dt;
        f.kineticPulses[i].amplitude *= Math.exp(-2.2 * dt);
        if (Math.abs(f.kineticPulses[i].amplitude) < 0.004 || f.kineticPulses[i].radius > 22) {
          f.kineticPulses.splice(i, 1);
        }
      }

      stepCriticallyDampedField(f.currLocalNoise, f.velLocalNoise, f.targetLocalNoise, dt, 4.5);
      stepCriticallyDampedField(f.currLocalLock, f.velLocalLock, f.targetLocalLock, dt, 4.2);
      stepCriticallyDampedField(f.currLocalPinch, f.velLocalPinch, f.targetLocalPinch, dt, 4.0);
      stepCriticallyDampedField(f.currHeat, f.velHeat, f.targetHeat, dt, 3.8);

      const targetMouseInf = f.mouseXNorm >= 0 ? 1.0 : 0.0;
      f.smoothMouseInfluence += (targetMouseInf - f.smoothMouseInfluence) * (1 - Math.exp(-8.0 * dt));

      ctx.clearRect(0, 0, width, height);
      if (f.gridCacheCanvas) {
        ctx.drawImage(f.gridCacheCanvas, 0, 0, width, height);
      }

      f.currCalm += (f.targetCalm - f.currCalm) * Math.min(1, dt * 3.2);
      f.currTurbulence += (f.targetTurbulence - f.currTurbulence) * Math.min(1, dt * 3.8);

      const centerY = height * 0.5;
      const maxHalfHeight = height * 0.42;
      const focalLength = 4.6;
      const calmDamping = 1.0 - 0.58 * f.currCalm;
      const turbLift = 1.0 + 0.62 * f.currTurbulence;

      for (let c = 0; c < MESH_COLS; c++) {
        const u = c / (MESH_COLS - 1);
        const hour = u * TOTAL_HOURS;

        let swell = 0;
        for (let p = 0; p < f.kineticPulses.length; p++) {
          const d = Math.abs(hour - f.kineticPulses[p].originHour) - f.kineticPulses[p].radius;
          swell += Math.exp(-(d * d) / 3.2) * f.kineticPulses[p].amplitude;
        }

        const noise = Math.max(0.1, (f.currLocalNoise[c] + swell) * calmDamping * turbLift);
        const lock = f.currLocalLock[c];
        const pinch = Math.min(0.88, f.currLocalPinch[c] + 0.24 * f.currCalm);

        const amp = noise * (1.0 - 0.38 * lock) + 0.11 * lock + 0.14 * f.currTurbulence;
        const tor = (0.28 + noise * 0.84) * (1.0 - 0.52 * lock) * (1.0 + 0.45 * f.currTurbulence);

        let probeBoost = 0;
        if (f.smoothMouseInfluence > 0.005) {
          const du = u - f.mouseXNorm;
          probeBoost = Math.exp(-(du * du) / 0.0045) * f.smoothMouseInfluence;
        }

        const primaryTwist =
          u * (3.2 + tor * 3.8) -
          f.globalTime * (0.24 + 0.2 * f.currTurbulence) +
          Math.sin(u * 4.8 + f.globalTime * 0.22) * (0.68 * tor) +
          probeBoost * 0.22;

        const waistEnvelope =
          (1.0 -
            pinch * 0.46 * Math.pow(Math.sin(u * Math.PI * 3.0 + 0.5), 2) +
            0.22 * Math.sin(u * Math.PI * 2.0 - f.globalTime * 0.24)) *
          (1.0 - 0.28 * f.currCalm + 0.26 * f.currTurbulence);

        const spineY =
          Math.sin(u * 6.8 - f.globalTime * 0.42) * ((0.16 + amp * 0.26) * calmDamping * turbLift) +
          Math.cos(u * 12.5 + f.globalTime * 0.28) * (0.08 * amp * turbLift);

        const spineZ =
          Math.cos(u * 6.2 - f.globalTime * 0.36) * ((0.22 + amp * 0.28) * calmDamping);

        const cosT = Math.cos(primaryTwist);
        const sinT = Math.sin(primaryTwist);
        const rowOffset = c * MESH_ROWS;

        for (let r = 0; r < MESH_ROWS; r++) {
          const v = (r / (MESH_ROWS - 1)) * 2.0 - 1.0;
          const ribbonHalfWidth = (0.48 + amp * 0.38) * waistEnvelope;
          const w = v * ribbonHalfWidth;

          const clothBillow =
            Math.sin(v * Math.PI * 1.3 + u * 8.2 - f.globalTime * 0.55) *
              ((0.18 * amp + 0.05) * calmDamping * turbLift) +
            Math.cos(v * Math.PI * 2.0 - u * 11.5 + f.globalTime * 0.38) *
              (0.08 * tor * calmDamping);

          const edgeCurl =
            Math.pow(Math.abs(v), 2.5) *
            (0.22 * calmDamping) *
            Math.sin(primaryTwist * 1.4 + v);

          const localY = w;
          const localZ = clothBillow + edgeCurl;

          const y3d = spineY + localY * cosT - localZ * sinT;
          const z3d = spineZ + localY * sinT + localZ * cosT;

          const foldShearX =
            localY * sinT * 0.026 + Math.sin(primaryTwist + v * 1.3) * (0.01 + amp * 0.011);

          const perspective = focalLength / (focalLength - z3d * 0.78);
          const screenX = (u + foldShearX - 0.5) * width * (0.965 + 0.035 * perspective) + width * 0.5;

          const normalizedY = (y3d * perspective) / 1.15;
          const softY = Math.tanh(normalizedY) * maxHalfHeight;
          const screenY = centerY + softY;

          const idx = rowOffset + r;
          f.projX[idx] = screenX;
          f.projY[idx] = screenY;
          f.projZ[idx] = z3d;
        }
      }

      const paper = isPaperRef.current;
      // Paper: #141414 -> #9E2A2B on actual noise spikes
      // Obsidian: #FAFAFA -> #F43F5E on actual noise spikes
      const baseR = paper ? 20 : 250;
      const baseG = paper ? 20 : 250;
      const baseB = paper ? 20 : 250;
      const spikeR = paper ? 158 : 244;
      const spikeG = paper ? 42 : 63;
      const spikeB = paper ? 43 : 94;

      for (let c = 0; c < MESH_COLS; c++) {
        const rowOffset = c * MESH_ROWS;
        const heat = f.currHeat[c];
        const localStress = Math.max(0, (f.currLocalNoise[c] - 0.56) * 1.45) * (1.0 - f.currLocalLock[c] * 0.8);
        const heatBlend = Math.min(1, Math.max(smoothstep(0.18, 0.85, heat), localStress));

        for (let r = 0; r < MESH_ROWS; r++) {
          const idx = rowOffset + r;
          const px = f.projX[idx];
          const py = f.projY[idx];
          const pz = f.projZ[idx];

          if (px < -8 || px > width + 8 || py < -8 || py > height + 8) continue;

          let dy = 3.2;
          if (r > 0 && r < MESH_ROWS - 1) {
            const dx1 = f.projX[idx + 1] - f.projX[idx - 1];
            const dy1 = f.projY[idx + 1] - f.projY[idx - 1];
            dy = Math.hypot(dx1, dy1) * 0.5;
          }

          const ridgeFactor = 1.0 - smoothstep(0.6, 4.4, dy);
          const normZ = smoothstep(-1.1, 1.1, pz);
          const vNorm = Math.abs((r / (MESH_ROWS - 1)) * 2.0 - 1.0);
          const boundaryAlpha = 1.0 - Math.pow(vNorm, 3.6) * 0.38;

          const rawIntensity = (0.16 + ridgeFactor * 0.56 + normZ * 0.22) * boundaryAlpha;
          const alpha = Math.tanh(rawIntensity * 1.15) * 0.88;
          const size = 0.95 + ridgeFactor * 0.72 + normZ * 0.28;
          const halfSize = size * 0.5;

          if (heatBlend > 0.02) {
            const tint = heatBlend * (0.35 + 0.65 * ridgeFactor);
            const red = Math.round(baseR + tint * (spikeR - baseR));
            const green = Math.round(baseG + tint * (spikeG - baseG));
            const blue = Math.round(baseB + tint * (spikeB - baseB));
            ctx.fillStyle = `rgba(${red}, ${green}, ${blue}, ${alpha.toFixed(3)})`;
          } else {
            ctx.fillStyle = `rgba(${baseR}, ${baseG}, ${baseB}, ${alpha.toFixed(3)})`;
          }

          ctx.fillRect(px - halfSize, py - halfSize, size, size);
        }
      }

      f.globalTime += dt;
      rafId = window.requestAnimationFrame(renderSculpturalManifold);
    };

    rafId = window.requestAnimationFrame(renderSculpturalManifold);

    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener('resize', resizeCanvas);
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
      }
    };
  }, []);

  // Telemetry KPI derivations
  const telemetry = useMemo(() => {
    const metrics = computeSignalMetrics(tasks, spikes);
    return {
      completedCount: metrics.completedCount,
      signalRatioPct: metrics.signalRatioPct,
      waveStatus: metrics.waveStatus,
      totalSignalHours: +metrics.totalSignalHours.toFixed(1),
    };
  }, [tasks, spikes]);

  // SVG Signal Trace paths (3-tier Energy & Focus Curve + peak deflections)
  const tracePaths = useMemo(() => {
    const pts = computeEnergyCurvePoints(fixedBlocks, tasks, energyPeaks, 260);
    const points = pts.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`);
    const lineD = `M ${points.join(' L ')}`;
    const areaD = `${lineD} L 1800,100 L 0,100 Z`;
    return { lineD, areaD };
  }, [fixedBlocks, tasks, energyPeaks]);

  const nowMarker = useMemo(
    () => computeNowMarkerPosition(wakeUpTimestamp, nowMs),
    [wakeUpTimestamp, nowMs]
  );

  // Lane packing for FIG 2.0 TASK TRAJECTORY
  const taskLanes = useMemo(() => {
    const laneEnds: number[] = [];
    return tasks.map((task) => {
      const endHour = +Math.min(TOTAL_HOURS, task.start + task.duration).toFixed(1);
      let lane = 0;
      for (let l = 0; l < laneEnds.length; l++) {
        if (laneEnds[l] <= task.start + 0.01) {
          lane = l;
          break;
        }
        lane = l + 1;
      }
      laneEnds[lane] = endHour;
      const topPx = 4 + lane * 60;
      return { task, endHour, lane, topPx };
    });
  }, [tasks]);

  const trajectoryHeightPx = useMemo(() => {
    const lanes = taskLanes.reduce((max, item) => Math.max(max, item.lane + 1), 2);
    return lanes * 60 + 8;
  }, [taskLanes]);

  const top3Key = useMemo(
    () => (top3Slots ? top3Slots.map((s) => `${s.text.trim()}:${s.done ? 1 : 0}`).join('|') : ''),
    [top3Slots]
  );

  useEffect(() => {
    if (!top3Slots) return;
    setTasks((prev) => {
      const next = syncSignalTasksWithTop3(prev, top3Slots);
      const prevSig = prev.map((t) => `${t.code}:${t.name}:${t.completed ? 1 : 0}`).join('|');
      const nextSig = next.map((t) => `${t.code}:${t.name}:${t.completed ? 1 : 0}`).join('|');
      return prevSig === nextSig ? prev : next;
    });
  }, [top3Key]);

  const isMaxTasksReached = !canAddSignalTask(tasks);
  const editingBlock = fixedBlocks.find((b) => b.id === editingBlockId) ?? null;

  const commitTasksWithTop3Sync = (updater: (prev: SignalTask[]) => SignalTask[]) => {
    setTasks((prev) => {
      const next = updater(prev);
      if (onSyncTop3 && top3Slots && top3Slots.some((s) => s.text.trim().length > 0)) {
        onSyncTop3(tasksToTop3Slots(next));
      }
      return next;
    });
  };
  commitTasksRef.current = commitTasksWithTop3Sync;

  // Actions
  const handleToggleTask = (taskId: string) => {
    commitTasksWithTop3Sync((prev) =>
      prev.map((t) => {
        if (t.id !== taskId) return t;
        const nextCompleted = !t.completed;
        triggerGentleWaveSwell(t.start + t.duration * 0.5, nextCompleted ? -0.18 : 0.2);
        showToast(nextCompleted ? `LOCKED ${t.code}` : `UNLOCKED ${t.code}`);
        return { ...t, completed: nextCompleted };
      })
    );
  };

  const handleRemoveTask = (taskId: string) => {
    commitTasksWithTop3Sync((prev) => prev.filter((t) => t.id !== taskId));
    showToast('NODE REMOVED');
  };

  const handleAutoArrange = () => {
    setTasks((prev) => autoArrangeSignalTasks(prev, fixedBlocks));
    triggerGentleWaveSwell(4.5, 0.22);
    showToast('AUTO-ARRANGED');
  };

  const handleNoiseSpike = () => {
    const h = +(1.5 + Math.random() * 15.0).toFixed(1);
    const intensity = 0.55 + Math.random() * 0.25;
    setSpikes((prev) => {
      const next = [...prev, { hour: h, intensity }];
      if (next.length > 4) next.shift();
      return next;
    });
    triggerGentleWaveSwell(h, 0.26);
    showToast(`SPIKE AT ${h}h`);
  };

  const handlePurgeNoise = () => {
    setSpikes([]);
    triggerGentleWaveSwell(9.0, -0.22);
    showToast('DISTRACTIONS CLEARED');
  };

  const handleWakeUpSync = () => {
    const now = Date.now();
    setWakeUpTimestamp(now);
    setNowMs(now);
    triggerGentleWaveSwell(0.5, 0.24);
    showToast(`DAY STARTED AT ${formatLocalClock(now)}`);
  };

  const handleClearWakeUp = () => {
    setWakeUpTimestamp(null);
    showToast('WAKE SYNC CLEARED');
  };

  const handleReset = () => {
    setTasks(createDefaultSignalTasks());
    setFixedBlocks(createDefaultRecoveryBlocks());
    setSpikes(createDefaultSpikes());
    setNoiseBin(createDefaultNoiseBin());
    setEnergyPeaks([]);
    setWakeUpTimestamp(null);
    setEditingBlockId(null);
    setCropBlockId(null);
    fieldsRef.current.kineticPulses = [];
    showToast('DAY RESET');
  };

  const registerBlockTap = (blockId: string, eventDetail: number): boolean => {
    const now = Date.now();
    const tracker = tapTrackerRef.current;
    if (tracker.id === blockId && now - tracker.lastTime <= 480) {
      tracker.count += 1;
    } else {
      tracker.id = blockId;
      tracker.count = 1;
    }
    tracker.lastTime = now;

    if (eventDetail === 3 || tracker.count >= 3) {
      tracker.count = 0;
      setCropBlockId(blockId);
      setEditingBlockId(null);
      showToast('CROP MODE — DRAG EDGES');
      return true;
    }
    return false;
  };

  const handleCurveTrackClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (cropBlockId) {
      setCropBlockId(null);
      return;
    }
    const container = curveContainerRef.current;
    if (!container) return;
    const rect = container.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;

    const relX = Math.max(0, Math.min(rect.width, e.clientX - rect.left));
    const relY = Math.max(0, Math.min(rect.height, e.clientY - rect.top));
    const targetHour = (relX / rect.width) * TOTAL_HOURS;
    const yRatio = relY / rect.height;
    const tier: EnergyTier = yRatio < 0.35 ? 'peak' : yRatio < 0.68 ? 'steady' : 'recovery';

    const result = toggleEnergyPeak(energyPeaks, targetHour, tier);
    setEnergyPeaks(result.peaks);
    const hourVal = result.peak?.hour ?? snapQuarter(targetHour);
    triggerGentleWaveSwell(hourVal, result.action === 'added' ? 0.26 : -0.18);
    showToast(
      result.action === 'added'
        ? `PEAK LOGGED AT ${hourVal}h`
        : `PEAK REMOVED AT ${hourVal}h`
    );
  };

  const handleAddNoiseBin = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = noiseBinInput.trim();
    if (!clean) return;
    setNoiseBin((prev) => addNoiseBinItem(prev, clean));
    setNoiseBinInput('');
    showToast('PARKED IN NOISE BIN');
  };

  const handleRemoveNoiseBin = (itemId: string) => {
    setNoiseBin((prev) => removeNoiseBinItem(prev, itemId));
  };

  const handlePromoteNoiseBin = (item: NoiseBinItem) => {
    if (isMaxTasksReached) {
      showToast('MAX 3 CRITICAL TASKS LOCKED');
      return;
    }
    const result = addSignalTask(tasks, {
      rawName: item.text,
      start: parseFloat(taskStartInput) || 0.5,
      duration: parseFloat(taskDurationInput) || 2.0,
      weight: parseFloat(taskWeightInput) || 1.5,
    });
    if (!result.added) {
      if (result.reason) showToast(result.reason);
      return;
    }
    commitTasksWithTop3Sync(() => result.tasks);
    setNoiseBin((prev) => removeNoiseBinItem(prev, item.id));
    triggerGentleWaveSwell(result.added.start + result.added.duration * 0.5, 0.2);
    showToast(`PROMOTED TO TIMELINE (${result.added.start}h–${result.added.start + result.added.duration}h)`);
  };

  const handleClearNoiseBin = () => {
    setNoiseBin([]);
    showToast('NOISE BIN EMPTIED');
  };

  const handleAddTask = (e: React.FormEvent) => {
    e.preventDefault();
    if (isMaxTasksReached) {
      showToast('MAX 3 NODES LOCKED');
      return;
    }
    const result = addSignalTask(tasks, {
      rawName: taskNameInput,
      start: parseFloat(taskStartInput),
      duration: parseFloat(taskDurationInput),
      weight: parseFloat(taskWeightInput),
    });
    if (!result.added) {
      if (result.reason) showToast(result.reason);
      return;
    }
    commitTasksWithTop3Sync(() => result.tasks);
    setTaskNameInput('');
    triggerGentleWaveSwell(result.added.start + result.added.duration * 0.5, 0.24);
    showToast(`LOCKED INTO DAY (${result.added.start}h–${result.added.start + result.added.duration}h)`);
  };

  const handleAddRecoveryBlock = () => {
    const id = `rec-${Date.now()}`;
    const newBlock: RecoveryBlock = {
      id,
      label: 'MEAL',
      start: 6.0,
      duration: 1.0,
      type: 'meal',
    };
    setFixedBlocks((prev) => [...prev, newBlock]);
    setEditingBlockId(id);
    showToast('ADDED RECOVERY');
  };

  const handleRemoveRecoveryBlock = (blockId: string) => {
    setFixedBlocks((prev) => prev.filter((b) => b.id !== blockId));
    if (editingBlockId === blockId) setEditingBlockId(null);
    showToast('REMOVED RECOVERY');
  };

  const handleUpdateBlock = (
    blockId: string,
    patch: Partial<Pick<RecoveryBlock, 'label' | 'start' | 'duration' | 'type'>>
  ) => {
    setFixedBlocks((prev) => adjustRecoveryBlock(prev, blockId, patch));
  };

  const handleCanvasMouseMove = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const relX = e.clientX - rect.left;
    const relY = e.clientY - rect.top;
    const xNorm = Math.max(0, Math.min(1, relX / rect.width));
    const yNorm = Math.max(0, Math.min(1, relY / rect.height));

    const f = fieldsRef.current;
    f.mouseXNorm = xNorm;
    f.mouseYNorm = yNorm;

    const hour = (xNorm * TOTAL_HOURS).toFixed(1);
    const colIdx = Math.min(MESH_COLS - 1, Math.max(0, Math.floor(xNorm * MESH_COLS)));
    const localHeat = f.currHeat[colIdx];
    const localFocus = Math.max(0, Math.min(1, f.currLocalLock[colIdx] * 0.7 + (1 - f.currLocalNoise[colIdx]) * 0.4 - localHeat * 0.5));
    const localSignalPct = Math.round(localFocus * 100);
    const localState =
      localHeat > 0.38 ? 'DISTRACTION SPIKE' : f.currLocalLock[colIdx] > 0.45 ? 'LOCKED SIGNAL' : 'OPEN WINDOW';

    const tipX = relX + 14 > rect.width - 170 ? relX - 175 : relX + 14;
    const tipY = relY + 14 > rect.height - 62 ? relY - 58 : relY + 14;

    setHoverProbe({ relX, relY, tipX, tipY, hour, localSignalPct, localState });
  };

  const handleCanvasMouseLeave = () => {
    fieldsRef.current.mouseXNorm = -1;
    fieldsRef.current.mouseYNorm = -1;
    setHoverProbe(null);
  };

  const handleCanvasTouchMove = (e: React.TouchEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas || e.touches.length === 0) return;
    const rect = canvas.getBoundingClientRect();
    fieldsRef.current.mouseXNorm = Math.max(0, Math.min(1, (e.touches[0].clientX - rect.left) / rect.width));
    fieldsRef.current.mouseYNorm = Math.max(0, Math.min(1, (e.touches[0].clientY - rect.top) / rect.height));
  };

  const handleCanvasTouchEnd = () => {
    fieldsRef.current.mouseXNorm = -1;
    fieldsRef.current.mouseYNorm = -1;
  };

  const recoveryHatchStyle: React.CSSProperties = {
    backgroundColor: 'var(--bg-elevated)',
    backgroundImage: isPaper
      ? 'repeating-linear-gradient(-45deg, rgba(20,20,20,0.65) 0px, rgba(20,20,20,0.65) 1px, transparent 1px, transparent 6px)'
      : 'repeating-linear-gradient(-45deg, rgba(250,250,250,0.22) 0px, rgba(250,250,250,0.22) 1px, transparent 1px, transparent 6px)',
  };

  const dotPaperStyle: React.CSSProperties = {
    backgroundImage: isPaper
      ? 'radial-gradient(rgba(20, 20, 20, 0.04) 1px, transparent 0)'
      : 'radial-gradient(rgba(255, 255, 255, 0.05) 1px, transparent 0)',
    backgroundSize: '16px 16px',
  };

  const hoursArray = Array.from({ length: TOTAL_HOURS }, (_, i) => i);
  const microTicks = Array.from({ length: TOTAL_HOURS * 4 + 1 }, (_, i) => i);

  return (
    <div
      className="flex flex-col min-h-full w-full max-w-full overflow-hidden font-sans"
      style={{
        backgroundColor: 'var(--bg-canvas)',
        color: 'var(--ink-primary)',
      }}
    >
      {/* TOP KPI TELEMETRY STRIP & QUICK PROTOCOL ACTIONS */}
      <header
        className="border-b min-w-0 max-w-full"
        style={{
          backgroundColor: 'var(--bg-surface)',
          borderColor: 'var(--border-elevated)',
        }}
      >
        <div className="flex flex-col xl:flex-row xl:items-stretch justify-between min-w-0">
          {/* Left Title */}
          <div
            className="px-3.5 sm:px-5 py-2.5 border-b xl:border-b-0 xl:border-r flex items-center justify-between gap-3 min-w-0"
            style={{ borderColor: 'var(--border-elevated)' }}
          >
            <div className="flex items-center gap-2.5 min-w-0">
              <div
                className="w-7 h-7 border flex items-center justify-center shrink-0"
                style={{
                  backgroundColor: 'var(--bg-elevated)',
                  borderColor: 'var(--border-elevated)',
                }}
              >
                <svg
                  className="w-4 h-4"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.4"
                >
                  <circle cx="12" cy="12" r="7.5" />
                  <line x1="12" y1="1" x2="12" y2="23" />
                  <line x1="1" y1="12" x2="23" y2="12" />
                  <circle cx="12" cy="12" r="2" fill="currentColor" />
                </svg>
              </div>
              <div className="flex items-center gap-2 flex-wrap min-w-0">
                <span className="font-bold tracking-tight text-sm sm:text-base uppercase truncate">
                  SIGNAL VS NOISE
                </span>
              </div>
            </div>
          </div>

          {/* Right KPI Strip & Quick Actions */}
          <div
            className="flex flex-col sm:flex-row divide-y sm:divide-y-0 sm:divide-x"
            style={{ borderColor: 'var(--border-elevated)' }}
          >
            <div
              className="grid grid-cols-2 sm:grid-cols-4 divide-x flex-1"
              style={{ borderColor: 'var(--border-elevated)' }}
            >
              <div className="px-3 py-2 flex flex-col justify-center">
                <span
                  className="font-mono text-[9px] tracking-widest uppercase"
                  style={{ color: mutedInk }}
                >
                  CRITICAL TASKS
                </span>
                <span className="font-mono text-sm sm:text-base font-bold leading-tight tabular-nums">
                  {tasks.length} / {MAX_SIGNAL_TASKS}
                </span>
              </div>

              <div className="px-3 py-2 flex flex-col justify-center">
                <span
                  className="font-mono text-[9px] tracking-widest uppercase"
                  style={{ color: mutedInk }}
                >
                  LOCKED TASKS
                </span>
                <span
                  className="font-mono text-sm sm:text-base font-bold leading-tight tabular-nums"
                  style={{
                    color: telemetry.completedCount > 0 ? accentBg : 'var(--ink-primary)',
                  }}
                >
                  {telemetry.completedCount} / {MAX_SIGNAL_TASKS}
                </span>
              </div>

              <div className="px-3 py-2 flex flex-col justify-center">
                <span
                  className="font-mono text-[9px] tracking-widest uppercase"
                  style={{ color: mutedInk }}
                >
                  SIGNAL RATIO
                </span>
                <span className="font-mono text-sm sm:text-base font-bold leading-tight tabular-nums">
                  {telemetry.signalRatioPct}%
                </span>
              </div>

              <div
                className="px-3 py-2 flex flex-col justify-center"
                style={{ backgroundColor: 'var(--bg-elevated)' }}
              >
                <span
                  className="font-mono text-[9px] tracking-widest uppercase"
                  style={{ color: mutedInk }}
                >
                  WAVE STATE
                </span>
                <div className="flex items-center gap-1.5 mt-0.5">
                  <span
                    className="font-mono text-[10px] px-1.5 py-0.5 border font-bold tracking-wider"
                    style={
                      telemetry.waveStatus === 'TURBULENT'
                        ? {
                            backgroundColor: '#F43F5E',
                            borderColor: '#E11D48',
                            color: '#FFFFFF',
                          }
                        : telemetry.waveStatus === 'CALM'
                          ? {
                              backgroundColor: isPaper ? '#18181B' : '#FAFAFA',
                              borderColor: isPaper ? '#18181B' : '#FAFAFA',
                              color: isPaper ? '#FAFAFA' : '#09090B',
                            }
                          : {
                              backgroundColor: 'var(--bg-surface)',
                              borderColor: 'var(--border-elevated)',
                              color: 'var(--ink-primary)',
                            }
                    }
                  >
                    {telemetry.waveStatus}
                  </span>
                </div>
              </div>
            </div>

            {/* Header Quick Action Buttons */}
            <div
              className="px-3 py-2 flex flex-wrap items-center justify-end gap-1.5"
              style={{ backgroundColor: 'var(--bg-elevated)' }}
            >
              <div className="flex items-center">
                <button
                  type="button"
                  data-testid="wake-up-sync-btn"
                  onClick={handleWakeUpSync}
                  title="Sync local clock as 00h (Start Day)"
                  className="px-2.5 py-1.5 border font-mono text-[9px] font-bold tracking-wider uppercase transition-colors cursor-pointer"
                  style={
                    wakeUpTimestamp
                      ? {
                          backgroundColor: accentBg,
                          color: accentFg,
                          borderColor: accentBorder,
                        }
                      : {
                          backgroundColor: isPaper ? '#18181B' : '#FAFAFA',
                          color: isPaper ? '#FAFAFA' : '#09090B',
                          borderColor: 'var(--border-elevated)',
                        }
                  }
                >
                  {wakeUpTimestamp ? `WOKE ${formatLocalClock(wakeUpTimestamp)}` : 'WAKE UP'}
                </button>
                {wakeUpTimestamp && (
                  <button
                    type="button"
                    data-testid="clear-wake-up-btn"
                    onClick={handleClearWakeUp}
                    title="Clear wake-up sync"
                    aria-label="Clear wake-up sync"
                    className="px-1.5 py-1.5 border border-l-0 font-mono text-[9px] font-bold uppercase cursor-pointer"
                    style={{
                      backgroundColor: 'var(--bg-surface)',
                      color: mutedInk,
                      borderColor: 'var(--border-elevated)',
                    }}
                  >
                    ✕
                  </button>
                )}
              </div>
              <button
                type="button"
                disabled={isMaxTasksReached}
                onClick={() => {
                  nameInputRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
                  nameInputRef.current?.focus();
                }}
                className="px-2.5 py-1.5 border font-mono text-[9px] font-bold tracking-wider uppercase transition-colors cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
                style={{
                  backgroundColor: 'var(--bg-surface)',
                  color: 'var(--ink-primary)',
                  borderColor: 'var(--border-elevated)',
                }}
              >
                {isMaxTasksReached ? 'MAX 3' : '+ ADD'}
              </button>
              <button
                type="button"
                onClick={handleNoiseSpike}
                className="px-2.5 py-1.5 border font-mono text-[9px] font-bold tracking-wider uppercase transition-colors cursor-pointer"
                style={{
                  backgroundColor: 'var(--bg-surface)',
                  color: '#F43F5E',
                  borderColor: 'var(--border-elevated)',
                }}
              >
                + SPIKE
              </button>
              <button
                type="button"
                onClick={handleReset}
                className="px-2.5 py-1.5 border font-mono text-[9px] font-bold tracking-wider uppercase transition-colors cursor-pointer"
                style={{
                  backgroundColor: 'var(--bg-canvas)',
                  color: mutedInk,
                  borderColor: 'var(--border-hairline)',
                }}
              >
                RESET
              </button>
            </div>
          </div>
        </div>
      </header>

      {/* MAIN LABORATORY WORKSPACE */}
      <main className="flex-1 flex flex-col lg:flex-row min-w-0 max-w-full">
        {/* PRIMARY PLATE: 18-HOUR TIMELINE & FIG 3.0 MANIFOLD */}
        <section className="flex-1 flex flex-col p-3 sm:p-4 w-full max-w-full overflow-x-auto min-w-0">
          <div
            className="min-w-[660px] lg:min-w-0 w-full flex-1 flex flex-col border"
            style={{
              backgroundColor: 'var(--bg-surface)',
              borderColor: 'var(--border-elevated)',
            }}
          >
            {/* Plate Metadata Header */}
            <div
              className="border-b px-4 py-1.5 flex items-center justify-between"
              style={{
                backgroundColor: 'var(--bg-elevated)',
                borderColor: 'var(--border-elevated)',
              }}
            >
              <span className="font-mono text-[10px] font-bold tracking-widest uppercase">
                TODAY&apos;S TIMELINE (18H)
              </span>
              <div className="flex items-center gap-4 font-mono text-[9px]" style={{ color: mutedInk }}>
                <span className="flex items-center gap-1.5">
                  <span
                    className="w-2 h-2 inline-block"
                    style={{ backgroundColor: accentBg }}
                  />
                  LOCKED
                </span>
                <span className="flex items-center gap-1.5">
                  <span
                    className="w-2 h-2 border inline-block"
                    style={{
                      backgroundColor: 'var(--bg-surface)',
                      borderColor: 'var(--border-elevated)',
                    }}
                  />
                  OPEN
                </span>
                <span className="flex items-center gap-1.5">
                  <span
                    className="w-2.5 h-2.5 border inline-block"
                    style={{ ...recoveryHatchStyle, borderColor: 'var(--border-elevated)' }}
                  />
                  RECOVERY
                </span>
              </div>
            </div>

            {/* TOP HOUR AXIS RULER (00h - 18h / Local Clock) */}
            <div
              className="flex border-b"
              style={{
                backgroundColor: 'var(--bg-elevated)',
                borderColor: 'var(--border-elevated)',
              }}
            >
              <div
                className="w-28 shrink-0 border-r px-2 py-1 flex items-center justify-between"
                style={{ borderColor: 'var(--border-elevated)' }}
              >
                <span className="font-mono text-[9px] font-bold tracking-wider uppercase">TIME</span>
                <span className="font-mono text-[8px] tabular-nums" style={{ color: mutedInk }}>
                  {wakeUpTimestamp ? 'LOCAL' : '1h'}
                </span>
              </div>
              <div
                className="flex-1 relative grid divide-x"
                style={{
                  gridTemplateColumns: 'repeat(18, minmax(0, 1fr))',
                  borderColor: 'var(--border-hairline)',
                }}
              >
                {hoursArray.map((h) => (
                  <div
                    key={h}
                    className="font-mono text-[8px] font-medium px-0 py-1 flex items-center justify-center whitespace-nowrap overflow-hidden tabular-nums"
                    style={{ borderColor: 'var(--border-hairline)', color: mutedInk }}
                  >
                    <span>{formatTimelineAxisHour(h, wakeUpTimestamp)}</span>
                  </div>
                ))}
                {nowMarker.visible && (
                  <div
                    data-testid="now-marker-badge"
                    style={{
                      left: `${nowMarker.pct}%`,
                      backgroundColor: '#F59E0B',
                      color: '#09090B',
                    }}
                    className={`absolute top-0 bottom-0 ${
                      nowMarker.pct < 6
                        ? 'translate-x-0'
                        : nowMarker.pct > 94
                          ? '-translate-x-full'
                          : '-translate-x-1/2'
                    } px-1 flex items-center font-mono text-[8px] font-bold tracking-wider z-20 pointer-events-none whitespace-nowrap`}
                  >
                    NOW {nowMarker.formattedClock}
                  </div>
                )}
              </div>
              <div
                className="w-20 shrink-0 border-l px-1.5 py-1 flex items-center justify-between"
                style={{ borderColor: 'var(--border-elevated)' }}
              >
                <span className="font-mono text-[8px] font-bold tabular-nums">
                  {formatTimelineAxisHour(TOTAL_HOURS, wakeUpTimestamp)}
                </span>
                <span className="font-mono text-[8px] uppercase" style={{ color: mutedInk }}>
                  +18h
                </span>
              </div>
            </div>

            {/* ROW 1: ENERGY & FOCUS CURVE (3 TIERS + DUAL-SIDE AXES + PEAK DISTURBANCES) */}
            <div className="flex border-b" style={{ borderColor: 'var(--border-elevated)' }}>
              {/* Left Curve Header + Formal Left Y-Axis */}
              <div
                className="w-28 shrink-0 border-r relative flex flex-col justify-between p-1.5"
                style={{
                  backgroundColor: 'var(--bg-elevated)',
                  borderColor: 'var(--border-elevated)',
                }}
              >
                <div className="w-12">
                  <div className="font-mono text-[8px] font-bold leading-tight uppercase">
                    ENERGY CURVE
                  </div>
                  <button
                    type="button"
                    onClick={handleAddRecoveryBlock}
                    className="font-mono text-[7px] mt-1 px-1 py-0.5 border uppercase cursor-pointer whitespace-nowrap"
                    style={{
                      backgroundColor: 'var(--bg-surface)',
                      color: 'var(--ink-primary)',
                      borderColor: 'var(--border-elevated)',
                    }}
                  >
                    + BLOCK
                  </button>
                </div>

                {/* Left-Side Formal Tier Axis Ticks & Labels */}
                <div className="pointer-events-none">
                  {[
                    { label: 'PEAK FOCUS', top: '20%' },
                    { label: 'STEADY', top: '50%' },
                    { label: 'RECOVERY', top: '82%' },
                  ].map((tier) => (
                    <div
                      key={tier.label}
                      style={{ top: tier.top }}
                      className="absolute right-0 -translate-y-1/2 flex items-center gap-1"
                    >
                      <span
                        className="font-mono text-[7px] font-semibold tracking-wider uppercase"
                        style={{ color: mutedInk }}
                      >
                        {tier.label}
                      </span>
                      <span
                        className="w-1.5 h-[1px] inline-block"
                        style={{ backgroundColor: 'var(--ink-secondary)' }}
                      />
                    </div>
                  ))}
                </div>
              </div>

              {/* Center Interactive 3-Tier Graph */}
              <div
                ref={curveContainerRef}
                data-testid="energy-curve-track"
                onClick={handleCurveTrackClick}
                className="flex-1 relative h-32 overflow-hidden cursor-crosshair select-none"
                style={{ backgroundColor: 'var(--bg-surface)' }}
              >
                {/* Vertical Hour Gridlines */}
                <div
                  className="absolute inset-0 grid pointer-events-none"
                  style={{ gridTemplateColumns: 'repeat(18, minmax(0, 1fr))' }}
                >
                  {hoursArray.map((h) => (
                    <div
                      key={h}
                      className="border-r h-full"
                      style={{ borderColor: 'var(--border-hairline)' }}
                    />
                  ))}
                </div>

                {/* 3 Horizontal Tier Reference Gridlines */}
                {[
                  { tier: 'peak', top: '20%' },
                  { tier: 'steady', top: '50%' },
                  { tier: 'recovery', top: '82%' },
                ].map((line) => (
                  <div
                    key={line.tier}
                    style={{ top: line.top, borderColor: 'var(--border-hairline)' }}
                    className="absolute left-0 right-0 border-t border-dashed pointer-events-none"
                  />
                ))}

                {/* Interactive Tier Anchors along Timeline */}
                <div className="absolute inset-0 pointer-events-none">
                  {[3, 6, 9, 12, 15].map((h) => (
                    <div
                      key={h}
                      style={{ left: `${(h / TOTAL_HOURS) * 100}%` }}
                      className="absolute top-0 bottom-0"
                    >
                      <span
                        style={{
                          top: '20%',
                          borderColor: mutedInk,
                          backgroundColor: 'var(--bg-surface)',
                        }}
                        className="absolute -translate-x-1/2 -translate-y-1/2 w-1.5 h-1.5 border opacity-55"
                      />
                      <span
                        style={{
                          top: '50%',
                          borderColor: mutedInk,
                          backgroundColor: 'var(--bg-surface)',
                        }}
                        className="absolute -translate-x-1/2 -translate-y-1/2 w-1.5 h-1.5 border opacity-55"
                      />
                      <span
                        style={{
                          top: '82%',
                          borderColor: mutedInk,
                          backgroundColor: 'var(--bg-surface)',
                        }}
                        className="absolute -translate-x-1/2 -translate-y-1/2 w-1.5 h-1.5 border opacity-55"
                      />
                    </div>
                  ))}
                </div>

                {/* SVG Energy Trace */}
                <svg
                  className="absolute inset-0 w-full h-full pointer-events-none"
                  preserveAspectRatio="none"
                  viewBox="0 0 1800 100"
                >
                  <path
                    fill={isPaper ? 'rgba(20,20,20,0.06)' : 'rgba(250,250,250,0.07)'}
                    d={tracePaths.areaD}
                  />
                  <path
                    fill="none"
                    stroke={isPaper ? '#141414' : '#FAFAFA'}
                    strokeWidth="1.45"
                    d={tracePaths.lineD}
                  />
                </svg>

                {/* Logged Peak Disturbance Nodes */}
                {energyPeaks.map((peak) => {
                  const leftPct = (peak.hour / TOTAL_HOURS) * 100;
                  const topPct = peak.tier === 'peak' ? 14 : peak.tier === 'steady' ? 32 : 52;
                  return (
                    <button
                      key={peak.id}
                      type="button"
                      data-testid="energy-peak-node"
                      onClick={(e) => {
                        e.stopPropagation();
                        setEnergyPeaks((prev) => prev.filter((p) => p.id !== peak.id));
                        triggerGentleWaveSwell(peak.hour, -0.18);
                        showToast(`PEAK REMOVED AT ${peak.hour}h`);
                      }}
                      title={`Energy Peak (${peak.hour}h, ${peak.tier.toUpperCase()}) — click to remove`}
                      style={{ left: `${leftPct}%`, top: `${topPct}%` }}
                      className="absolute -translate-x-1/2 -translate-y-1/2 z-20 group cursor-pointer focus:outline-none"
                    >
                      <span
                        className="block w-2.5 h-2.5 rotate-45 border transition-transform group-hover:scale-125"
                        style={{
                          backgroundColor: '#F59E0B',
                          borderColor: isPaper ? '#18181B' : '#FAFAFA',
                        }}
                      />
                    </button>
                  );
                })}

                {/* Curve Blocks (Meal, Exercise, Break, Focus) with Drag & Triple-Tap Crop */}
                {fixedBlocks.map((block) => {
                  const leftPct = (block.start / TOTAL_HOURS) * 100;
                  const widthPct = (block.duration / TOTAL_HOURS) * 100;
                  const endHour = +Math.min(TOTAL_HOURS, block.start + block.duration).toFixed(1);
                  const isEditing = editingBlockId === block.id;
                  const isCropping = cropBlockId === block.id;
                  const isFocusBlock = block.type === 'focus';

                  const blockBgStyle: React.CSSProperties = isFocusBlock
                    ? {
                        backgroundColor: isPaper ? 'rgba(16, 185, 129, 0.14)' : 'rgba(16, 185, 129, 0.16)',
                        backgroundImage:
                          'repeating-linear-gradient(45deg, rgba(16,185,129,0.22) 0px, rgba(16,185,129,0.22) 1px, transparent 1px, transparent 8px)',
                      }
                    : recoveryHatchStyle;

                  return (
                    <div
                      key={block.id}
                      role="button"
                      tabIndex={0}
                      data-crop-block-id={block.id}
                      onClick={(e) => {
                        e.stopPropagation();
                      }}
                      onDragStart={(e) => e.preventDefault()}
                      onPointerDown={(e) => {
                        if (e.button !== 0 && e.pointerType === 'mouse') return;
                        e.preventDefault();
                        e.stopPropagation();
                        setDraggingId(block.id);
                        curveDragRef.current = {
                          blockId: block.id,
                          startX: e.clientX,
                          origStart: block.start,
                          moved: false,
                        };
                      }}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          setEditingBlockId(isEditing ? null : block.id);
                        }
                      }}
                      title={`${block.label} (${block.start}h–${endHour}h) — Click to edit, Drag to move, Triple-click to crop`}
                      style={{
                        left: `${leftPct}%`,
                        width: `${widthPct}%`,
                        touchAction: 'none',
                        ...blockBgStyle,
                        borderColor: isCropping
                          ? '#F59E0B'
                          : isEditing
                            ? isPaper
                              ? '#18181B'
                              : '#FAFAFA'
                            : isFocusBlock
                              ? accentBorder
                              : 'var(--border-elevated)',
                        boxShadow: isCropping ? '0 0 0 1px #F59E0B' : undefined,
                      }}
                      className={`absolute ${
                        isFocusBlock ? 'top-1.5 bottom-10' : 'top-8 bottom-1.5'
                      } border flex flex-col items-center justify-center ${
                        draggingId === block.id ? 'cursor-grabbing z-30' : 'cursor-grab z-10'
                      } transition-colors hover:brightness-105 focus:outline-none select-none`}
                    >
                      {isCropping && (
                        <>
                          <div
                            role="slider"
                            aria-label="Crop left edge"
                            aria-valuemin={0}
                            aria-valuemax={endHour - 0.5}
                            aria-valuenow={block.start}
                            data-crop-handle="left"
                            onClick={(e) => e.stopPropagation()}
                            onPointerDown={(e) => {
                              e.preventDefault();
                              e.stopPropagation();
                              setDraggingId(block.id);
                              cropDragRef.current = { track: 'curve', blockId: block.id, edge: 'left' };
                            }}
                            style={{ backgroundColor: '#F59E0B', touchAction: 'none' }}
                            className="absolute -left-1.5 top-0 bottom-0 w-3 cursor-ew-resize z-30 flex items-center justify-center border border-black"
                          >
                            <span className="w-[1px] h-4 bg-black" />
                          </div>
                          <div
                            role="slider"
                            aria-label="Crop right edge"
                            aria-valuemin={block.start + 0.5}
                            aria-valuemax={TOTAL_HOURS}
                            aria-valuenow={endHour}
                            data-crop-handle="right"
                            onClick={(e) => e.stopPropagation()}
                            onPointerDown={(e) => {
                              e.preventDefault();
                              e.stopPropagation();
                              setDraggingId(block.id);
                              cropDragRef.current = { track: 'curve', blockId: block.id, edge: 'right' };
                            }}
                            style={{ backgroundColor: '#F59E0B', touchAction: 'none' }}
                            className="absolute -right-1.5 top-0 bottom-0 w-3 cursor-ew-resize z-30 flex items-center justify-center border border-black"
                          >
                            <span className="w-[1px] h-4 bg-black" />
                          </div>
                        </>
                      )}

                      <div
                        className="border px-1.5 py-0.5 text-center max-w-full pointer-events-none"
                        style={{
                          backgroundColor: isEditing ? (isPaper ? '#18181B' : '#FAFAFA') : 'var(--bg-surface)',
                          color: isEditing ? (isPaper ? '#FAFAFA' : '#09090B') : 'var(--ink-primary)',
                          borderColor: isFocusBlock ? accentBorder : 'var(--border-elevated)',
                        }}
                      >
                        <div className="font-mono text-[8px] font-bold tracking-wider truncate">
                          {block.label}
                        </div>
                        <div
                          className="font-mono text-[8px] tabular-nums"
                          style={{
                            color: isEditing ? (isPaper ? '#FAFAFA' : '#09090B') : mutedInk,
                          }}
                        >
                          {block.start}h–{endHour}h
                        </div>
                      </div>
                    </div>
                  );
                })}

                {/* Live NOW Marker Line */}
                {nowMarker.visible && (
                  <div
                    data-testid="now-marker-line-curve"
                    style={{ left: `${nowMarker.pct}%`, backgroundColor: '#F59E0B' }}
                    className="absolute top-0 bottom-0 w-[1.5px] z-20 pointer-events-none"
                  />
                )}
              </div>

              {/* Right-Side Formal Vertical Axis Borders, Tick Marks & Tier Labels */}
              <div
                className="w-20 shrink-0 border-l relative"
                style={{
                  backgroundColor: 'var(--bg-elevated)',
                  borderColor: 'var(--border-elevated)',
                }}
              >
                {[
                  { label: 'PEAK FOCUS', top: '20%' },
                  { label: 'STEADY', top: '50%' },
                  { label: 'RECOVERY', top: '82%' },
                ].map((tier) => (
                  <div
                    key={tier.label}
                    style={{ top: tier.top }}
                    className="absolute left-0 -translate-y-1/2 flex items-center gap-1"
                  >
                    <span
                      className="w-1.5 h-[1px] inline-block"
                      style={{ backgroundColor: 'var(--ink-secondary)' }}
                    />
                    <span
                      className="font-mono text-[7px] font-semibold tracking-wider uppercase"
                      style={{ color: mutedInk }}
                    >
                      {tier.label}
                    </span>
                  </div>
                ))}
              </div>
            </div>

            {/* INLINE RECOVERY / CURVE BLOCK EDITOR BAR */}
            {editingBlock && (
              <div
                className="border-b px-4 py-2.5 flex flex-wrap items-end justify-between gap-3"
                style={{
                  backgroundColor: 'var(--bg-elevated)',
                  borderColor: 'var(--border-elevated)',
                }}
              >
                <div className="flex flex-wrap items-end gap-3">
                  <div className="font-mono text-[9px] font-bold uppercase tracking-widest self-center mr-1">
                    EDIT BLOCK //
                  </div>

                  <div>
                    <label
                      htmlFor="recovery-type-select"
                      className="block font-mono text-[8px] font-semibold uppercase tracking-wider mb-0.5"
                      style={{ color: mutedInk }}
                    >
                      TYPE
                    </label>
                    <select
                      id="recovery-type-select"
                      value={editingBlock.type}
                      onChange={(e) => {
                        const nextType = e.target.value as RecoveryBlockType;
                        handleUpdateBlock(editingBlock.id, {
                          type: nextType,
                          label: nextType.toUpperCase(),
                        });
                      }}
                      className="border px-2 py-1 text-xs font-mono uppercase outline-none"
                      style={{
                        backgroundColor: 'var(--bg-surface)',
                        color: 'var(--ink-primary)',
                        borderColor: 'var(--border-elevated)',
                      }}
                    >
                      <option value="meal">MEAL</option>
                      <option value="exercise">EXERCISE</option>
                      <option value="break">BREAK</option>
                      <option value="focus">FOCUS</option>
                    </select>
                  </div>

                  <div>
                    <label
                      htmlFor="recovery-label-input"
                      className="block font-mono text-[8px] font-semibold uppercase tracking-wider mb-0.5"
                      style={{ color: mutedInk }}
                    >
                      LABEL
                    </label>
                    <input
                      id="recovery-label-input"
                      type="text"
                      value={editingBlock.label}
                      onChange={(e) =>
                        handleUpdateBlock(editingBlock.id, { label: e.target.value })
                      }
                      className="w-28 border px-2 py-1 text-xs font-mono uppercase outline-none"
                      style={{
                        backgroundColor: 'var(--bg-surface)',
                        color: 'var(--ink-primary)',
                        borderColor: 'var(--border-elevated)',
                      }}
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="recovery-start-input"
                      className="block font-mono text-[8px] font-semibold uppercase tracking-wider mb-0.5"
                      style={{ color: mutedInk }}
                    >
                      START (0–17.5h)
                    </label>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => handleUpdateBlock(editingBlock.id, { start: editingBlock.start - 0.5 })}
                        className="border px-1.5 py-1 text-xs font-mono cursor-pointer"
                        style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-elevated)' }}
                        aria-label="Decrease start hour"
                      >
                        -
                      </button>
                      <input
                        id="recovery-start-input"
                        type="number"
                        min={0}
                        max={17.5}
                        step={0.5}
                        value={editingBlock.start}
                        onChange={(e) => {
                          const val = parseFloat(e.target.value);
                          if (!Number.isNaN(val)) {
                            handleUpdateBlock(editingBlock.id, { start: val });
                          }
                        }}
                        className="w-16 border px-2 py-1 text-xs font-mono tabular-nums outline-none"
                        style={{
                          backgroundColor: 'var(--bg-surface)',
                          color: 'var(--ink-primary)',
                          borderColor: 'var(--border-elevated)',
                        }}
                      />
                      <button
                        type="button"
                        onClick={() => handleUpdateBlock(editingBlock.id, { start: editingBlock.start + 0.5 })}
                        className="border px-1.5 py-1 text-xs font-mono cursor-pointer"
                        style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-elevated)' }}
                        aria-label="Increase start hour"
                      >
                        +
                      </button>
                    </div>
                  </div>

                  <div>
                    <label
                      htmlFor="recovery-duration-input"
                      className="block font-mono text-[8px] font-semibold uppercase tracking-wider mb-0.5"
                      style={{ color: mutedInk }}
                    >
                      DURATION (0.5–6h)
                    </label>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => handleUpdateBlock(editingBlock.id, { duration: editingBlock.duration - 0.5 })}
                        className="border px-1.5 py-1 text-xs font-mono cursor-pointer"
                        style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-elevated)' }}
                        aria-label="Decrease duration"
                      >
                        -
                      </button>
                      <input
                        id="recovery-duration-input"
                        type="number"
                        min={0.5}
                        max={6}
                        step={0.5}
                        value={editingBlock.duration}
                        onChange={(e) => {
                          const val = parseFloat(e.target.value);
                          if (!Number.isNaN(val)) {
                            handleUpdateBlock(editingBlock.id, { duration: val });
                          }
                        }}
                        className="w-16 border px-2 py-1 text-xs font-mono tabular-nums outline-none"
                        style={{
                          backgroundColor: 'var(--bg-surface)',
                          color: 'var(--ink-primary)',
                          borderColor: 'var(--border-elevated)',
                        }}
                      />
                      <button
                        type="button"
                        onClick={() => handleUpdateBlock(editingBlock.id, { duration: editingBlock.duration + 0.5 })}
                        className="border px-1.5 py-1 text-xs font-mono cursor-pointer"
                        style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-elevated)' }}
                        aria-label="Increase duration"
                      >
                        +
                      </button>
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => handleRemoveRecoveryBlock(editingBlock.id)}
                    className="px-2.5 py-1 border font-mono text-[9px] font-bold uppercase tracking-wider cursor-pointer"
                    style={{
                      backgroundColor: 'var(--bg-surface)',
                      color: 'var(--status-err)',
                      borderColor: 'var(--border-elevated)',
                    }}
                  >
                    DELETE
                  </button>
                  <button
                    type="button"
                    onClick={() => setEditingBlockId(null)}
                    className="px-2.5 py-1 border font-mono text-[9px] font-bold uppercase tracking-wider cursor-pointer"
                    style={{
                      backgroundColor: isPaper ? '#18181B' : '#FAFAFA',
                      color: isPaper ? '#FAFAFA' : '#09090B',
                      borderColor: 'var(--border-elevated)',
                    }}
                  >
                    DONE
                  </button>
                </div>
              </div>
            )}

            {/* ROW 2: CRITICAL SIGNAL (MAX 3) */}
            <div className="flex border-b" style={{ borderColor: 'var(--border-elevated)' }}>
              <div
                className="w-28 shrink-0 border-r p-2 flex flex-col justify-between"
                style={{
                  backgroundColor: 'var(--bg-elevated)',
                  borderColor: 'var(--border-elevated)',
                }}
              >
                <div>
                  <div
                    className="font-mono text-[9px] uppercase tracking-widest"
                    style={{ color: mutedInk }}
                  >
                    TASKS
                  </div>
                  <div className="font-mono text-[10px] font-bold leading-snug uppercase mt-0.5">
                    CRITICAL SIGNAL (MAX {MAX_SIGNAL_TASKS})
                  </div>
                </div>
                <div className="font-mono text-[9px]" style={{ color: mutedInk }}>
                  {tasks.length} / {MAX_SIGNAL_TASKS}
                </div>
              </div>

              <div
                className="flex-1 relative min-h-[132px] flex flex-col justify-between"
                style={{ backgroundColor: 'var(--bg-canvas)' }}
              >
                <div
                  className="absolute inset-0 grid pointer-events-none"
                  style={{ gridTemplateColumns: 'repeat(18, minmax(0, 1fr))' }}
                >
                  {hoursArray.map((h) => (
                    <div
                      key={h}
                      className="border-r h-full"
                      style={{ borderColor: 'var(--border-hairline)' }}
                    />
                  ))}
                </div>

                <div ref={trajectoryContainerRef} className="relative z-10 w-full my-1.5" style={{ height: `${trajectoryHeightPx}px` }}>
                  {taskLanes.map(({ task, endHour, topPx }) => {
                    const startPct = (task.start / TOTAL_HOURS) * 100;
                    const widthPct = (task.duration / TOTAL_HOURS) * 100;
                    const isCropping = cropBlockId === task.id;

                    return (
                      <div
                        key={task.id}
                        role="button"
                        tabIndex={0}
                        data-crop-block-id={task.id}
                        data-testid={`signal-block-${task.id}`}
                        onDragStart={(e) => e.preventDefault()}
                        onPointerDown={(e) => {
                          if (e.button !== 0 && e.pointerType === 'mouse') return;
                          e.preventDefault();
                          e.stopPropagation();
                          setDraggingId(task.id);
                          dragStateRef.current = {
                            taskId: task.id,
                            startX: e.clientX,
                            origStart: task.start,
                            moved: false,
                          };
                        }}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            handleToggleTask(task.id);
                          }
                        }}
                        title={`${task.name} (${task.start}h–${endHour}h) — Click to lock, Drag to move, Triple-click to crop`}
                        style={{
                          left: `${startPct}%`,
                          width: `${widthPct}%`,
                          top: `${topPx}px`,
                          touchAction: 'none',
                          backgroundColor: task.completed ? accentBg : 'var(--bg-surface)',
                          color: task.completed ? accentFg : 'var(--ink-primary)',
                          borderColor: isCropping
                            ? '#F59E0B'
                            : task.completed
                              ? accentBorder
                              : 'var(--border-elevated)',
                          boxShadow: isCropping ? '0 0 0 1px #F59E0B' : undefined,
                        }}
                        className={`absolute min-h-[54px] h-auto px-2.5 py-1.5 border ${
                          draggingId === task.id ? 'cursor-grabbing z-30 shadow-lg' : 'cursor-grab'
                        } transition-colors duration-200 select-none flex flex-col justify-between gap-1 text-left focus:outline-none`}
                      >
                        {isCropping && (
                          <>
                            <div
                              role="slider"
                              aria-label="Crop task left edge"
                              aria-valuemin={0}
                              aria-valuemax={endHour - 0.5}
                              aria-valuenow={task.start}
                              data-crop-handle="left"
                              onClick={(e) => e.stopPropagation()}
                              onPointerDown={(e) => {
                                e.preventDefault();
                                e.stopPropagation();
                                setDraggingId(task.id);
                                cropDragRef.current = { track: 'task', blockId: task.id, edge: 'left' };
                              }}
                              style={{ backgroundColor: '#F59E0B', touchAction: 'none' }}
                              className="absolute -left-1.5 top-0 bottom-0 w-3 cursor-ew-resize z-30 flex items-center justify-center border border-black"
                            >
                              <span className="w-[1px] h-4 bg-black" />
                            </div>
                            <div
                              role="slider"
                              aria-label="Crop task right edge"
                              aria-valuemin={task.start + 0.5}
                              aria-valuemax={TOTAL_HOURS}
                              aria-valuenow={endHour}
                              data-crop-handle="right"
                              onClick={(e) => e.stopPropagation()}
                              onPointerDown={(e) => {
                                e.preventDefault();
                                e.stopPropagation();
                                setDraggingId(task.id);
                                cropDragRef.current = { track: 'task', blockId: task.id, edge: 'right' };
                              }}
                              style={{ backgroundColor: '#F59E0B', touchAction: 'none' }}
                              className="absolute -right-1.5 top-0 bottom-0 w-3 cursor-ew-resize z-30 flex items-center justify-center border border-black"
                            >
                              <span className="w-[1px] h-4 bg-black" />
                            </div>
                          </>
                        )}

                        <div className="w-full min-w-0 overflow-hidden pointer-events-none flex flex-col justify-between gap-1">
                          <div className="flex items-start gap-1.5 min-w-0 w-full">
                            <span
                              className="font-mono text-[9px] font-bold px-1 border shrink-0 mt-0.5"
                              style={{
                                backgroundColor: task.completed ? accentFg : 'var(--bg-elevated)',
                                color: task.completed ? accentBg : 'var(--ink-primary)',
                                borderColor: task.completed ? accentFg : 'var(--border-elevated)',
                              }}
                            >
                              {task.completed ? '✓' : '○'}
                            </span>
                            <span className="font-mono text-[10px] font-bold leading-snug tracking-tight min-w-0 flex-1 [overflow-wrap:anywhere] line-clamp-2">
                              {task.name}
                            </span>
                          </div>
                          <div
                            className="flex items-center justify-between gap-1 font-mono text-[8.5px] w-full tabular-nums overflow-hidden"
                            style={{ color: task.completed ? accentFg : mutedInk }}
                          >
                            <span className="truncate">
                              {task.start}h–{endHour}h
                            </span>
                            <span className="font-bold shrink-0">
                              {task.weight >= 1.8 ? 'MAX' : task.weight >= 1.4 ? 'HIGH' : 'MED'} · {task.completed ? 'LOCKED' : `${task.duration}h`}
                            </span>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>

                {/* Live NOW Marker Line */}
                {nowMarker.visible && (
                  <div
                    data-testid="now-marker-line-signal"
                    style={{ left: `${nowMarker.pct}%`, backgroundColor: '#F59E0B' }}
                    className="absolute top-0 bottom-0 w-[1.5px] z-20 pointer-events-none"
                  />
                )}
              </div>

              {/* Right Gutter Alignment Column */}
              <div
                className="w-20 shrink-0 border-l p-1.5 flex flex-col justify-between"
                style={{
                  backgroundColor: 'var(--bg-elevated)',
                  borderColor: 'var(--border-elevated)',
                }}
              >
                <span className="font-mono text-[8px] uppercase tracking-wider" style={{ color: mutedInk }}>
                  SIGNAL
                </span>
                <span className="font-mono text-[10px] font-bold tabular-nums">
                  {telemetry.totalSignalHours}h
                </span>
              </div>
            </div>

            {/* ROW 3: DISTRACTION WAVE */}
            <div
              className="flex flex-1 min-h-[220px] sm:min-h-[320px] border-b"
              style={{ borderColor: 'var(--border-elevated)' }}
            >
              <div
                className="w-28 shrink-0 border-r p-2 flex flex-col justify-between"
                style={{
                  backgroundColor: 'var(--bg-elevated)',
                  borderColor: 'var(--border-elevated)',
                }}
              >
                <div>
                  <div
                    className="font-mono text-[9px] uppercase tracking-widest"
                    style={{ color: mutedInk }}
                  >
                    WAVE
                  </div>
                  <div className="font-mono text-[10px] font-bold leading-snug uppercase mt-0.5">
                    DISTRACTION WAVE
                  </div>
                </div>

                <div
                  className="border-t pt-2 font-mono text-[8px] uppercase tracking-wider"
                  style={{ borderColor: 'var(--border-elevated)', color: mutedInk }}
                >
                  {energyPeaks.length} PEAKS // {spikes.length} SPIKES
                </div>
              </div>

              {/* Hero Canvas Drafting Frame */}
              <div
                className="flex-1 relative overflow-hidden flex flex-col"
                style={{ backgroundColor: 'var(--bg-surface)', ...dotPaperStyle }}
              >
                {/* 0.25h micro-ticks */}
                <div
                  className="h-3.5 border-b relative z-20 flex items-end pointer-events-none"
                  style={{
                    backgroundColor: 'var(--bg-elevated)',
                    borderColor: 'var(--border-hairline)',
                  }}
                >
                  {microTicks.map((t) => {
                    const isMajor = t % 4 === 0;
                    const isHalf = t % 2 === 0;
                    return (
                      <div
                        key={t}
                        style={{
                          left: `${(t / (TOTAL_HOURS * 4)) * 100}%`,
                          backgroundColor: isMajor
                            ? 'var(--ink-primary)'
                            : isHalf
                              ? 'var(--ink-secondary)'
                              : mutedInk,
                          opacity: isMajor ? 0.85 : isHalf ? 0.5 : 0.25,
                        }}
                        className={`absolute bottom-0 w-[1px] ${
                          isMajor ? 'h-3' : isHalf ? 'h-2' : 'h-1'
                        }`}
                      />
                    );
                  })}
                </div>

                <div className="relative flex-1 w-full h-full">
                  <canvas
                    ref={canvasRef}
                    onMouseMove={handleCanvasMouseMove}
                    onMouseLeave={handleCanvasMouseLeave}
                    onTouchMove={handleCanvasTouchMove}
                    onTouchEnd={handleCanvasTouchEnd}
                    className="block w-full h-full relative z-20 cursor-crosshair"
                  />

                  {nowMarker.visible && (
                    <div
                      data-testid="now-marker-line-wave"
                      style={{ left: `${nowMarker.pct}%`, backgroundColor: '#F59E0B' }}
                      className="absolute top-0 bottom-0 w-[1.5px] z-30 pointer-events-none"
                    />
                  )}

                  {hoverProbe && (
                    <>
                      <div
                        style={{
                          left: `${hoverProbe.relX}px`,
                          backgroundColor: 'var(--ink-secondary)',
                        }}
                        className="absolute top-0 bottom-0 w-[1px] pointer-events-none z-30 opacity-60"
                      />
                      <div
                        style={{
                          top: `${hoverProbe.relY}px`,
                          backgroundColor: 'var(--ink-secondary)',
                        }}
                        className="absolute left-0 right-0 h-[1px] pointer-events-none z-30 opacity-35"
                      />
                      <div
                        style={{
                          left: `${hoverProbe.tipX}px`,
                          top: `${hoverProbe.tipY}px`,
                          backgroundColor: 'var(--bg-surface)',
                          color: 'var(--ink-primary)',
                          borderColor: 'var(--border-elevated)',
                        }}
                        className="absolute z-30 pointer-events-none border px-2 py-1 font-mono text-[9px] leading-tight"
                      >
                        <div className="font-bold">T = {hoverProbe.hour}h</div>
                        <div>FOCUS: {hoverProbe.localSignalPct}%</div>
                        <div style={{ color: mutedInk }}>{hoverProbe.localState}</div>
                      </div>
                    </>
                  )}
                </div>

                <div
                  className="border-t px-3 py-1 z-30 flex items-center justify-between font-mono text-[9px]"
                  style={{
                    backgroundColor: 'var(--bg-elevated)',
                    borderColor: 'var(--border-hairline)',
                  }}
                >
                  <span className="font-semibold uppercase tracking-wider">
                    MANIFOLD FIELD
                  </span>
                  <span style={{ color: mutedInk }}>
                    {hoverProbe
                      ? `${hoverProbe.hour}h // ${hoverProbe.localSignalPct}% FOCUS // ${hoverProbe.localState}`
                      : wakeUpTimestamp
                        ? `${formatLocalClock(wakeUpTimestamp)}→${formatLocalClock(wakeUpTimestamp + TOTAL_HOURS * 3_600_000)}`
                        : '00h–18h TIMELINE'}
                  </span>
                </div>
              </div>

              {/* Right Gutter Alignment Column */}
              <div
                className="w-20 shrink-0 border-l p-1.5 flex flex-col justify-between"
                style={{
                  backgroundColor: 'var(--bg-elevated)',
                  borderColor: 'var(--border-elevated)',
                }}
              >
                <span className="font-mono text-[8px] uppercase tracking-wider" style={{ color: mutedInk }}>
                  PEAKS
                </span>
                <span className="font-mono text-[10px] font-bold tabular-nums">
                  {energyPeaks.length}
                </span>
              </div>
            </div>

            {/* BOTTOM HOUR AXIS RULER (00h - 18h / Local Clock) */}
            <div className="flex" style={{ backgroundColor: 'var(--bg-elevated)' }}>
              <div
                className="w-28 shrink-0 border-r px-2 py-1 flex items-center justify-between"
                style={{ borderColor: 'var(--border-elevated)' }}
              >
                <span className="font-mono text-[9px] font-semibold uppercase">WINDOW</span>
                <span className="font-mono text-[8px] tabular-nums" style={{ color: mutedInk }}>
                  {wakeUpTimestamp
                    ? `${formatLocalClock(wakeUpTimestamp)}`
                    : '00h→18h'}
                </span>
              </div>
              <div
                className="flex-1 grid divide-x"
                style={{
                  gridTemplateColumns: 'repeat(18, minmax(0, 1fr))',
                  borderColor: 'var(--border-hairline)',
                }}
              >
                {hoursArray.map((h) => (
                  <div
                    key={h}
                    className="font-mono text-[8px] px-0 py-1 flex items-center justify-center whitespace-nowrap overflow-hidden tabular-nums"
                    style={{
                      color: mutedInk,
                      borderColor: 'var(--border-hairline)',
                    }}
                  >
                    <span>{formatTimelineAxisHour(h, wakeUpTimestamp)}</span>
                  </div>
                ))}
              </div>
              <div
                className="w-20 shrink-0 border-l px-1.5 py-1 flex items-center justify-between"
                style={{ borderColor: 'var(--border-elevated)' }}
              >
                <span className="font-mono text-[8px] font-bold tabular-nums">
                  {formatTimelineAxisHour(TOTAL_HOURS, wakeUpTimestamp)}
                </span>
                <span className="font-mono text-[8px] uppercase" style={{ color: mutedInk }}>
                  END
                </span>
              </div>
            </div>
          </div>
        </section>

        {/* RIGHT SIDEBAR: SCHEDULE CONTROLS, ADD SIGNAL TASK, NOISE BIN */}
        <aside
          className="w-full lg:w-[300px] xl:w-[320px] shrink-0 border-t lg:border-t-0 lg:border-l flex flex-col justify-between p-4 overflow-y-auto"
          style={{
            backgroundColor: 'var(--bg-surface)',
            borderColor: 'var(--border-elevated)',
          }}
        >
          <div className="space-y-3.5">
            {/* Module 01: Schedule Controls */}
            <div
              className="border p-3"
              style={{
                backgroundColor: 'var(--bg-elevated)',
                borderColor: 'var(--border-elevated)',
              }}
            >
              <div
                className="flex items-center justify-between border-b pb-1.5 mb-2.5"
                style={{ borderColor: 'var(--border-elevated)' }}
              >
                <span className="font-mono text-[10px] font-bold tracking-widest uppercase">
                  SCHEDULE CONTROLS
                </span>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={handleAutoArrange}
                  className="px-2.5 py-1.5 border font-mono text-[10px] font-bold tracking-wider uppercase transition-colors cursor-pointer"
                  style={{
                    backgroundColor: isPaper ? '#18181B' : '#FAFAFA',
                    color: isPaper ? '#FAFAFA' : '#09090B',
                    borderColor: 'var(--border-elevated)',
                  }}
                >
                  AUTO-ARRANGE
                </button>
                <button
                  type="button"
                  onClick={handleNoiseSpike}
                  className="px-2.5 py-1.5 border font-mono text-[10px] font-bold tracking-wider uppercase transition-colors cursor-pointer"
                  style={{
                    backgroundColor: 'var(--bg-surface)',
                    color: '#F43F5E',
                    borderColor: 'var(--border-elevated)',
                  }}
                >
                  + SPIKE
                </button>
              </div>
              <button
                type="button"
                onClick={handlePurgeNoise}
                className="w-full mt-2 px-2.5 py-1 border font-mono text-[9px] font-semibold tracking-wider uppercase transition-colors cursor-pointer"
                style={{
                  backgroundColor: 'var(--bg-surface)',
                  color: mutedInk,
                  borderColor: 'var(--border-hairline)',
                }}
              >
                CLEAR DISTRACTIONS
              </button>
            </div>

            {/* Module 02: Add Signal Task */}
            <form
              onSubmit={handleAddTask}
              className="border p-3 space-y-2.5"
              style={{
                backgroundColor: 'var(--bg-surface)',
                borderColor: 'var(--border-elevated)',
              }}
            >
              <div
                className="flex items-center justify-between border-b pb-1.5"
                style={{ borderColor: 'var(--border-elevated)' }}
              >
                <span className="font-mono text-[10px] font-bold tracking-widest uppercase">
                  ADD SIGNAL TASK
                </span>
                <span className="font-mono text-[9px]" style={{ color: mutedInk }}>
                  MAX {MAX_SIGNAL_TASKS} // 00h–18h
                </span>
              </div>

              <div>
                <label
                  htmlFor="task-name-input"
                  className="block font-mono text-[8px] font-semibold uppercase tracking-wider mb-0.5"
                  style={{ color: mutedInk }}
                >
                  TASK NAME
                </label>
                <input
                  ref={nameInputRef}
                  id="task-name-input"
                  type="text"
                  value={taskNameInput}
                  onChange={(e) => setTaskNameInput(e.target.value)}
                  placeholder="Task name..."
                  disabled={isMaxTasksReached}
                  required
                  className="w-full border px-2.5 py-1.5 text-xs font-mono outline-none disabled:opacity-50"
                  style={{
                    backgroundColor: 'var(--bg-elevated)',
                    color: 'var(--ink-primary)',
                    borderColor: 'var(--border-elevated)',
                  }}
                />
              </div>

              <div className="grid grid-cols-3 gap-2">
                <div>
                  <label
                    htmlFor="task-start-input"
                    className="block font-mono text-[8px] font-semibold uppercase tracking-wider mb-0.5"
                    style={{ color: mutedInk }}
                  >
                    START TIME
                  </label>
                  <input
                    id="task-start-input"
                    type="number"
                    min="0"
                    max="17.5"
                    step="0.5"
                    value={taskStartInput}
                    onChange={(e) => setTaskStartInput(e.target.value)}
                    disabled={isMaxTasksReached}
                    required
                    className="w-full border px-2 py-1 text-xs font-mono outline-none disabled:opacity-50"
                    style={{
                      backgroundColor: 'var(--bg-elevated)',
                      color: 'var(--ink-primary)',
                      borderColor: 'var(--border-elevated)',
                    }}
                  />
                </div>
                <div>
                  <label
                    htmlFor="task-duration-input"
                    className="block font-mono text-[8px] font-semibold uppercase tracking-wider mb-0.5"
                    style={{ color: mutedInk }}
                  >
                    DURATION
                  </label>
                  <input
                    id="task-duration-input"
                    type="number"
                    min="0.5"
                    max="8"
                    step="0.5"
                    value={taskDurationInput}
                    onChange={(e) => setTaskDurationInput(e.target.value)}
                    disabled={isMaxTasksReached}
                    required
                    className="w-full border px-2 py-1 text-xs font-mono outline-none disabled:opacity-50"
                    style={{
                      backgroundColor: 'var(--bg-elevated)',
                      color: 'var(--ink-primary)',
                      borderColor: 'var(--border-elevated)',
                    }}
                  />
                </div>
                <div>
                  <label
                    htmlFor="task-weight-input"
                    className="block font-mono text-[8px] font-semibold uppercase tracking-wider mb-0.5"
                    style={{ color: mutedInk }}
                  >
                    PRIORITY
                  </label>
                  <select
                    id="task-weight-input"
                    value={taskWeightInput}
                    onChange={(e) => setTaskWeightInput(e.target.value)}
                    disabled={isMaxTasksReached}
                    className="w-full border px-1.5 py-1 text-xs font-mono outline-none disabled:opacity-50"
                    style={{
                      backgroundColor: 'var(--bg-elevated)',
                      color: 'var(--ink-primary)',
                      borderColor: 'var(--border-elevated)',
                    }}
                  >
                    <option value="1.5">HIGH</option>
                    <option value="1.0">MED</option>
                    <option value="2.0">MAX</option>
                  </select>
                </div>
              </div>

              <button
                type="submit"
                disabled={isMaxTasksReached}
                className="w-full py-2 border font-mono text-[10px] font-bold tracking-widest uppercase transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                style={{
                  backgroundColor: isMaxTasksReached ? 'var(--bg-elevated)' : accentBg,
                  color: isMaxTasksReached ? mutedInk : accentFg,
                  borderColor: isMaxTasksReached ? 'var(--border-elevated)' : accentBorder,
                }}
              >
                {isMaxTasksReached ? 'MAX 3 CRITICAL LOCKED' : 'LOCK INTO DAY'}
              </button>
            </form>

            {/* Module 03: Noise Bin (Parking Lot) */}
            <div
              className="border p-3"
              style={{
                backgroundColor: 'var(--bg-surface)',
                borderColor: 'var(--border-elevated)',
              }}
            >
              <div
                className="flex items-center justify-between border-b pb-1.5 mb-2"
                style={{ borderColor: 'var(--border-elevated)' }}
              >
                <span className="font-mono text-[10px] font-bold tracking-widest uppercase">
                  NOISE BIN (PARKING LOT)
                </span>
                <div className="flex items-center gap-1.5">
                  <span
                    className="font-mono text-[9px] font-bold px-1.5 py-0.5 border tabular-nums"
                    style={{
                      backgroundColor: 'var(--bg-elevated)',
                      color: mutedInk,
                      borderColor: 'var(--border-elevated)',
                    }}
                  >
                    {noiseBin.length} PARKED
                  </span>
                  {noiseBin.length > 0 && (
                    <button
                      type="button"
                      onClick={handleClearNoiseBin}
                      className="font-mono text-[8px] uppercase px-1.5 py-0.5 border cursor-pointer"
                      style={{
                        backgroundColor: 'var(--bg-elevated)',
                        color: mutedInk,
                        borderColor: 'var(--border-hairline)',
                      }}
                    >
                      CLEAR
                    </button>
                  )}
                </div>
              </div>

              <form onSubmit={handleAddNoiseBin} className="flex gap-1.5 mb-2">
                <input
                  type="text"
                  value={noiseBinInput}
                  onChange={(e) => setNoiseBinInput(e.target.value)}
                  placeholder="Park distraction..."
                  className="flex-1 min-w-0 border px-2 py-1 text-xs font-mono outline-none"
                  style={{
                    backgroundColor: 'var(--bg-elevated)',
                    color: 'var(--ink-primary)',
                    borderColor: 'var(--border-elevated)',
                  }}
                />
                <button
                  type="submit"
                  className="px-2.5 py-1 border font-mono text-[9px] font-bold tracking-wider uppercase cursor-pointer shrink-0"
                  style={{
                    backgroundColor: 'var(--bg-elevated)',
                    color: 'var(--ink-primary)',
                    borderColor: 'var(--border-elevated)',
                  }}
                >
                  PARK
                </button>
              </form>

              <div className="space-y-1.5 max-h-[180px] overflow-y-auto pr-1">
                {noiseBin.length === 0 ? (
                  <div
                    className="p-3 border text-center font-mono text-[9px] uppercase tracking-wider"
                    style={{
                      backgroundColor: 'var(--bg-elevated)',
                      color: mutedInk,
                      borderColor: 'var(--border-hairline)',
                    }}
                  >
                    EMPTY — KEEP DISTRACTIONS OUT OF SIGNAL
                  </div>
                ) : (
                  noiseBin.map((item) => (
                    <div
                      key={item.id}
                      className="flex items-center justify-between gap-2 p-2 border"
                      style={{
                        backgroundColor: 'var(--bg-elevated)',
                        color: 'var(--ink-primary)',
                        borderColor: 'var(--border-elevated)',
                      }}
                    >
                      <span className="font-mono text-[10px] leading-snug break-words flex-1 min-w-0">
                        {item.text}
                      </span>
                      <div className="flex items-center gap-1 shrink-0">
                        {!isMaxTasksReached && (
                          <button
                            type="button"
                            onClick={() => handlePromoteNoiseBin(item)}
                            title="Promote to Critical Signal"
                            className="px-1.5 py-0.5 font-mono text-[8px] font-bold border uppercase cursor-pointer"
                            style={{
                              backgroundColor: 'var(--bg-surface)',
                              color: 'var(--ink-primary)',
                              borderColor: 'var(--border-elevated)',
                            }}
                          >
                            ↑ SIGNAL
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => handleRemoveNoiseBin(item.id)}
                          title="Delete item"
                          className="px-1.5 py-0.5 font-mono text-[10px] font-bold border border-transparent hover:border-current cursor-pointer"
                          style={{ color: mutedInk }}
                        >
                          ✕
                        </button>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>

          <footer
            className="mt-3 pt-2.5 border-t flex items-center justify-between font-mono text-[9px]"
            style={{
              borderColor: 'var(--border-elevated)',
              color: mutedInk,
            }}
          >
            <span>TODAY&apos;S PROTOCOL // 18H</span>
            <span>MAX {MAX_SIGNAL_TASKS} SIGNAL TASKS</span>
          </footer>
        </aside>
      </main>

      {/* Archival Status Toast */}
      {toastMsg && (
        <div className="fixed bottom-4 left-1/2 -translate-x-1/2 z-50 pointer-events-none">
          <div
            className="border px-4 py-1.5 font-mono text-[10px] flex items-center gap-2 shadow-lg"
            style={{
              backgroundColor: isPaper ? '#18181B' : '#FAFAFA',
              color: isPaper ? '#FAFAFA' : '#09090B',
              borderColor: 'var(--border-elevated)',
            }}
          >
            <span
              className="w-1.5 h-1.5 inline-block"
              style={{ backgroundColor: isPaper ? '#FAFAFA' : '#09090B' }}
            />
            <span>{toastMsg}</span>
          </div>
        </div>
      )}
    </div>
  );
};

export default SignalNoiseProtocol;
