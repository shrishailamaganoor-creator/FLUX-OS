import React, { useEffect, useMemo, useRef, useState } from 'react';

export const TOTAL_HOURS = 18;
export const MAX_SIGNAL_TASKS = 3;
export const STORAGE_KEY = 'FLUX_SIGNAL_NOISE_V1';

const MESH_COLS = 260;
const MESH_ROWS = 72;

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
  type: 'meal' | 'exercise';
}

export interface NoiseSpike {
  hour: number;
  intensity: number;
}

export interface SignalNoisePersistedState {
  tasks: SignalTask[];
  fixedBlocks: RecoveryBlock[];
  spikes: NoiseSpike[];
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
  patch: Partial<Pick<RecoveryBlock, 'label' | 'start' | 'duration'>>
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

    return {
      ...block,
      label: nextLabel,
      start: clampedStart,
      duration: clampedDuration,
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

function loadPersistedState(): SignalNoisePersistedState {
  const fallback: SignalNoisePersistedState = {
    tasks: createDefaultSignalTasks(),
    fixedBlocks: createDefaultRecoveryBlocks(),
    spikes: createDefaultSpikes(),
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
            (b.type === 'meal' || b.type === 'exercise')
        )
      : fallback.fixedBlocks;

    const spikes = Array.isArray(parsed.spikes)
      ? parsed.spikes.filter(
          (s): s is NoiseSpike =>
            Boolean(s) && typeof s.hour === 'number' && typeof s.intensity === 'number'
        )
      : fallback.spikes;

    return { tasks, fixedBlocks, spikes };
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

  const [initial] = useState<SignalNoisePersistedState>(() => loadPersistedState());
  const [tasks, setTasks] = useState<SignalTask[]>(() =>
    syncSignalTasksWithTop3(initial.tasks, top3Slots)
  );
  const [fixedBlocks, setFixedBlocks] = useState<RecoveryBlock[]>(initial.fixedBlocks);
  const [spikes, setSpikes] = useState<NoiseSpike[]>(initial.spikes);
  const [editingBlockId, setEditingBlockId] = useState<string | null>(null);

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
    ampDb: string;
    tors: string;
    entropy: string;
  } | null>(null);

  const trajectoryContainerRef = useRef<HTMLDivElement | null>(null);
  const dragStateRef = useRef<{
    taskId: string;
    startX: number;
    origStart: number;
    moved: boolean;
  } | null>(null);
  const [dragQueueId, setDragQueueId] = useState<string | null>(null);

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
      const payload: SignalNoisePersistedState = { tasks, fixedBlocks, spikes };
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
    } catch {
      // Ignore quota/storage errors
    }
  }, [tasks, fixedBlocks, spikes]);

  // Recompute Gaussian target fields whenever tasks, fixedBlocks, or spikes change
  useEffect(() => {
    const f = fieldsRef.current;

    for (let c = 0; c < MESH_COLS; c++) {
      const hour = (c / (MESH_COLS - 1)) * TOTAL_HOURS;

      let noise = 0.42 + 0.1 * Math.sin(hour * 0.55);
      let lock = 0.0;
      let pinch = 0.3;
      let heat = 0.0;

      for (const b of fixedBlocks) {
        const center = b.start + b.duration * 0.5;
        const sigma = b.duration * 0.55 + 0.35;
        const dist = hour - center;
        const g = Math.exp(-(dist * dist) / (2 * sigma * sigma));
        noise *= 1 - 0.38 * g;
        pinch += 0.36 * g;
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

      f.targetLocalNoise[c] = Math.max(0.15, Math.min(1.05, noise));
      f.targetLocalLock[c] = Math.max(0.0, Math.min(1.0, lock));
      f.targetLocalPinch[c] = Math.max(0.1, Math.min(0.75, pinch));
      f.targetHeat[c] = Math.max(0.0, Math.min(1.0, heat));
    }

    gaussianSpatialPass(f.targetLocalNoise, f.smoothScratch, 3);
    gaussianSpatialPass(f.targetLocalLock, f.smoothScratch, 3);
    gaussianSpatialPass(f.targetLocalPinch, f.smoothScratch, 3);
    gaussianSpatialPass(f.targetHeat, f.smoothScratch, 4);
  }, [tasks, fixedBlocks, spikes]);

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

      const centerY = height * 0.5;
      const maxHalfHeight = height * 0.42;
      const focalLength = 4.6;

      for (let c = 0; c < MESH_COLS; c++) {
        const u = c / (MESH_COLS - 1);
        const hour = u * TOTAL_HOURS;

        let swell = 0;
        for (let p = 0; p < f.kineticPulses.length; p++) {
          const d = Math.abs(hour - f.kineticPulses[p].originHour) - f.kineticPulses[p].radius;
          swell += Math.exp(-(d * d) / 3.2) * f.kineticPulses[p].amplitude;
        }

        const noise = Math.max(0.12, f.currLocalNoise[c] + swell);
        const lock = f.currLocalLock[c];
        const pinch = f.currLocalPinch[c];

        const amp = noise * (1.0 - 0.36 * lock) + 0.16 * lock;
        const tor = (0.34 + noise * 0.78) * (1.0 - 0.48 * lock);

        let probeBoost = 0;
        if (f.smoothMouseInfluence > 0.005) {
          const du = u - f.mouseXNorm;
          probeBoost = Math.exp(-(du * du) / 0.0045) * f.smoothMouseInfluence;
        }

        const primaryTwist =
          u * (4.4 + tor * 3.8) -
          f.globalTime * 0.34 +
          Math.sin(u * 4.8 + f.globalTime * 0.22) * (0.68 * tor) +
          probeBoost * 0.22;

        const waistEnvelope =
          1.0 -
          pinch * 0.46 * Math.pow(Math.sin(u * Math.PI * 3.0 + 0.5), 2) +
          0.22 * Math.sin(u * Math.PI * 2.0 - f.globalTime * 0.24);

        const spineY =
          Math.sin(u * 6.8 - f.globalTime * 0.42) * (0.18 + amp * 0.24) +
          Math.cos(u * 12.5 + f.globalTime * 0.28) * (0.07 * amp);

        const spineZ = Math.cos(u * 6.2 - f.globalTime * 0.36) * (0.28 + amp * 0.28);

        const cosT = Math.cos(primaryTwist);
        const sinT = Math.sin(primaryTwist);
        const rowOffset = c * MESH_ROWS;

        for (let r = 0; r < MESH_ROWS; r++) {
          const v = (r / (MESH_ROWS - 1)) * 2.0 - 1.0;
          const ribbonHalfWidth = (0.56 + amp * 0.36) * waistEnvelope;
          const w = v * ribbonHalfWidth;

          const clothBillow =
            Math.sin(v * Math.PI * 1.3 + u * 8.2 - f.globalTime * 0.55) * (0.2 * amp + 0.07) +
            Math.cos(v * Math.PI * 2.0 - u * 11.5 + f.globalTime * 0.38) * (0.08 * tor);

          const edgeCurl = Math.pow(Math.abs(v), 2.5) * 0.22 * Math.sin(primaryTwist * 1.4 + v);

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
      // Paper: #141414 (20,20,20) -> #9E2A2B (158,42,43)
      // Obsidian: #FAFAFA (245,245,245) -> #F43F5E (244,63,94)
      const baseR = paper ? 20 : 244;
      const baseG = paper ? 20 : 244;
      const baseB = paper ? 20 : 246;
      const spikeR = paper ? 158 : 244;
      const spikeG = paper ? 42 : 63;
      const spikeB = paper ? 43 : 94;

      for (let c = 0; c < MESH_COLS; c++) {
        const rowOffset = c * MESH_ROWS;
        const heat = f.currHeat[c];
        const heatBlend = smoothstep(0.18, 0.85, heat);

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
    let totalSignalHours = 0;
    let completedSignalHours = 0;
    let unresolvedWeight = 0;
    let completedCount = 0;

    for (const t of tasks) {
      totalSignalHours += t.duration;
      if (t.completed) {
        completedSignalHours += t.duration;
        completedCount += 1;
      } else {
        unresolvedWeight += t.duration * t.weight;
      }
    }

    const lockPct = tasks.length > 0 ? Math.round((completedCount / tasks.length) * 100) : 100;
    const completionRatio = totalSignalHours > 0 ? completedSignalHours / totalSignalHours : 1;
    const totalSpike = spikes.reduce((s, n) => s + n.intensity, 0);

    const snrNum = 7.4 + completionRatio * 15.6 - totalSpike * 4.2 - unresolvedWeight * 0.24;
    const snrDb = snrNum.toFixed(1);
    const entropyNum = Math.max(0.08, Math.min(0.95, 0.54 - completionRatio * 0.4 + totalSpike * 0.16));
    const entropy = entropyNum.toFixed(2);
    const meanTorsion = (0.2 + (1 - completionRatio) * 0.46 + totalSpike * 0.18).toFixed(2);

    const stateLabel: 'LAMINAR' | 'DRIFT' | 'TURBULENT' =
      entropyNum < 0.26 ? 'LAMINAR' : entropyNum < 0.55 ? 'DRIFT' : 'TURBULENT';

    return {
      completedCount,
      lockPct,
      snrDb: `${snrNum > 0 ? '+' : ''}${snrDb}`,
      entropy,
      meanTorsion,
      stateLabel,
    };
  }, [tasks, spikes]);

  // SVG Signal Trace paths
  const tracePaths = useMemo(() => {
    const points: string[] = [];
    const steps = 260;

    for (let i = 0; i <= steps; i++) {
      const hour = (i / steps) * TOTAL_HOURS;
      const x = (i / steps) * 1800;
      let y = 26 + Math.sin(hour * 1.6) * 2.2 + Math.cos(hour * 4.2) * 1.0;

      for (const block of fixedBlocks) {
        if (hour >= block.start && hour <= block.start + block.duration) {
          y = 86;
          break;
        } else if (
          Math.abs(hour - block.start) < 0.24 ||
          Math.abs(hour - (block.start + block.duration)) < 0.24
        ) {
          y = 54;
        }
      }
      points.push(`${x.toFixed(1)},${y.toFixed(1)}`);
    }

    const lineD = `M ${points.join(' L ')}`;
    const areaD = `${lineD} L 1800,100 L 0,100 Z`;
    return { lineD, areaD };
  }, [fixedBlocks]);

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
      const topPx = 2 + lane * 46;
      return { task, endHour, lane, topPx };
    });
  }, [tasks]);

  const trajectoryHeightPx = useMemo(() => {
    const lanes = taskLanes.reduce((max, item) => Math.max(max, item.lane + 1), 2);
    return lanes * 46 + 4;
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
    showToast('NOISE PURGED');
  };

  const handleReset = () => {
    setTasks(createDefaultSignalTasks());
    setFixedBlocks(createDefaultRecoveryBlocks());
    setSpikes(createDefaultSpikes());
    setEditingBlockId(null);
    fieldsRef.current.kineticPulses = [];
    showToast('PROTOCOL RESET');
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
    showToast(`DEPLOYED ${result.added.code} (${result.added.start}h–${result.added.start + result.added.duration}h)`);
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
    patch: Partial<Pick<RecoveryBlock, 'label' | 'start' | 'duration'>>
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

    const hour = (xNorm * TOTAL_HOURS).toFixed(2);
    const colIdx = Math.min(MESH_COLS - 1, Math.max(0, Math.floor(xNorm * MESH_COLS)));
    const ampDb = (f.currLocalNoise[colIdx] * 22.0).toFixed(1);
    const tors = ((0.22 + f.currLocalNoise[colIdx] * 0.72) * (1 - f.currLocalLock[colIdx] * 0.45)).toFixed(2);
    const entropy = Math.max(
      0.06,
      Math.min(0.95, f.currLocalNoise[colIdx] * 0.82 - f.currLocalLock[colIdx] * 0.35)
    ).toFixed(2);

    const tipX = relX + 14 > rect.width - 165 ? relX - 170 : relX + 14;
    const tipY = relY + 14 > rect.height - 62 ? relY - 58 : relY + 14;

    setHoverProbe({ relX, relY, tipX, tipY, hour, ampDb, tors, entropy });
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
                <span
                  className="font-mono text-[9px] px-1.5 py-0.5 font-medium shrink-0"
                  style={{
                    backgroundColor: 'var(--accent)',
                    color: 'var(--accent-fg)',
                  }}
                >
                  {isPaper ? 'PAPER' : 'OBSIDIAN'}
                </span>
              </div>
            </div>
          </div>

          {/* Right KPI Strip (4 boxes, NO AGENTS box) & Quick Actions */}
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
                  style={{ color: 'var(--ink-muted)' }}
                >
                  NODES
                </span>
                <span className="font-mono text-sm sm:text-base font-bold leading-tight tabular-nums">
                  {String(tasks.length).padStart(2, '0')}
                </span>
              </div>

              <div className="px-3 py-2 flex flex-col justify-center">
                <span
                  className="font-mono text-[9px] tracking-widest uppercase"
                  style={{ color: 'var(--ink-muted)' }}
                >
                  LOCKED
                </span>
                <span className="font-mono text-sm sm:text-base font-bold leading-tight tabular-nums">
                  {telemetry.completedCount} / {MAX_SIGNAL_TASKS}
                </span>
              </div>

              <div className="px-3 py-2 flex flex-col justify-center">
                <span
                  className="font-mono text-[9px] tracking-widest uppercase"
                  style={{ color: 'var(--ink-muted)' }}
                >
                  SNR
                </span>
                <div className="flex items-baseline gap-1">
                  <span className="font-mono text-sm sm:text-base font-bold leading-tight tabular-nums">
                    {telemetry.snrDb}
                  </span>
                  <span
                    className="font-mono text-[9px]"
                    style={{ color: 'var(--ink-muted)' }}
                  >
                    dB
                  </span>
                </div>
              </div>

              <div
                className="px-3 py-2 flex flex-col justify-center"
                style={{ backgroundColor: 'var(--bg-elevated)' }}
              >
                <span
                  className="font-mono text-[9px] tracking-widest uppercase"
                  style={{ color: 'var(--ink-muted)' }}
                >
                  ENTROPY
                </span>
                <div className="flex items-center justify-between gap-1.5">
                  <span className="font-mono text-sm sm:text-base font-bold leading-tight tabular-nums">
                    {telemetry.entropy}
                  </span>
                  <span
                    className="font-mono text-[8px] px-1 py-0.5 border font-semibold"
                    style={
                      telemetry.stateLabel === 'TURBULENT'
                        ? {
                            backgroundColor: 'var(--status-err)',
                            borderColor: 'var(--status-err)',
                            color: '#FFFFFF',
                          }
                        : telemetry.stateLabel === 'LAMINAR'
                          ? {
                              backgroundColor: 'var(--accent)',
                              borderColor: 'var(--accent)',
                              color: 'var(--accent-fg)',
                            }
                          : {
                              backgroundColor: 'var(--bg-surface)',
                              borderColor: 'var(--border-elevated)',
                              color: 'var(--ink-primary)',
                            }
                    }
                  >
                    {telemetry.stateLabel}
                  </span>
                </div>
              </div>
            </div>

            {/* Header Quick Action Buttons (wraps cleanly on narrow viewports) */}
            <div
              className="px-3 py-2 flex flex-wrap items-center justify-end gap-1.5"
              style={{ backgroundColor: 'var(--bg-elevated)' }}
            >
              <button
                type="button"
                disabled={isMaxTasksReached}
                onClick={() => {
                  nameInputRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
                  nameInputRef.current?.focus();
                }}
                className="px-2.5 py-1.5 border font-mono text-[9px] font-bold tracking-wider uppercase transition-colors cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
                style={{
                  backgroundColor: 'var(--accent)',
                  color: 'var(--accent-fg)',
                  borderColor: 'var(--accent)',
                }}
              >
                {isMaxTasksReached ? 'MAX 3' : '+ ADD'}
              </button>
              <button
                type="button"
                onClick={handleAutoArrange}
                className="px-2.5 py-1.5 border font-mono text-[9px] font-bold tracking-wider uppercase transition-colors cursor-pointer"
                style={{
                  backgroundColor: 'var(--bg-surface)',
                  color: 'var(--ink-primary)',
                  borderColor: 'var(--border-elevated)',
                }}
              >
                AUTO-ARRANGE
              </button>
              <button
                type="button"
                onClick={handleNoiseSpike}
                className="px-2.5 py-1.5 border font-mono text-[9px] font-bold tracking-wider uppercase transition-colors cursor-pointer"
                style={{
                  backgroundColor: 'var(--bg-surface)',
                  color: 'var(--status-err)',
                  borderColor: 'var(--border-elevated)',
                }}
              >
                SPIKE
              </button>
              <button
                type="button"
                onClick={handleReset}
                className="px-2.5 py-1.5 border font-mono text-[9px] font-bold tracking-wider uppercase transition-colors cursor-pointer"
                style={{
                  backgroundColor: 'var(--bg-canvas)',
                  color: 'var(--ink-secondary)',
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
            className="min-w-[780px] flex-1 flex flex-col border"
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
                PLATE I // 00h–18h TEMPORAL TELEMETRY
              </span>
              <div className="flex items-center gap-4 font-mono text-[9px]">
                <span className="flex items-center gap-1.5">
                  <span
                    className="w-2 h-2 inline-block"
                    style={{ backgroundColor: 'var(--accent)' }}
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
                  ACTIVE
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

            {/* TOP HOUR AXIS RULER (00h - 18h) */}
            <div
              className="flex border-b"
              style={{
                backgroundColor: 'var(--bg-elevated)',
                borderColor: 'var(--border-elevated)',
              }}
            >
              <div
                className="w-36 shrink-0 border-r px-3 py-1 flex items-center justify-between"
                style={{ borderColor: 'var(--border-elevated)' }}
              >
                <span className="font-mono text-[9px] font-bold tracking-wider uppercase">TIME</span>
                <span className="font-mono text-[9px]" style={{ color: 'var(--ink-muted)' }}>
                  1h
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
                    className="font-mono text-[9px] font-medium px-1 py-1 flex items-center justify-between"
                    style={{ borderColor: 'var(--border-hairline)' }}
                  >
                    <span>{String(h).padStart(2, '0')}h</span>
                    {h === TOTAL_HOURS - 1 && <span className="font-semibold">18h</span>}
                  </div>
                ))}
              </div>
            </div>

            {/* ROW 1: FIG 1.0 — SIGNAL TRACE */}
            <div className="flex border-b" style={{ borderColor: 'var(--border-elevated)' }}>
              <div
                className="w-36 shrink-0 border-r p-2.5 flex flex-col justify-between"
                style={{
                  backgroundColor: 'var(--bg-elevated)',
                  borderColor: 'var(--border-elevated)',
                }}
              >
                <div
                  className="font-mono text-[9px] uppercase tracking-widest"
                  style={{ color: 'var(--ink-muted)' }}
                >
                  FIG 1.0
                </div>
                <div>
                  <div className="font-mono text-[10px] font-bold leading-snug uppercase">
                    SIGNAL TRACE
                  </div>
                  <button
                    type="button"
                    onClick={handleAddRecoveryBlock}
                    className="font-mono text-[8px] mt-1 px-1.5 py-0.5 border uppercase cursor-pointer"
                    style={{
                      backgroundColor: 'var(--bg-surface)',
                      color: 'var(--ink-primary)',
                      borderColor: 'var(--border-elevated)',
                    }}
                  >
                    + MEAL/BREAK
                  </button>
                </div>
              </div>

              <div
                className="flex-1 relative h-20 overflow-hidden"
                style={{ backgroundColor: 'var(--bg-surface)' }}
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
                    strokeWidth="1.35"
                    d={tracePaths.lineD}
                  />
                </svg>

                {fixedBlocks.map((block) => {
                  const leftPct = (block.start / TOTAL_HOURS) * 100;
                  const widthPct = (block.duration / TOTAL_HOURS) * 100;
                  const endHour = +Math.min(TOTAL_HOURS, block.start + block.duration).toFixed(1);
                  const isEditing = editingBlockId === block.id;

                  return (
                    <button
                      key={block.id}
                      type="button"
                      onClick={() => setEditingBlockId(isEditing ? null : block.id)}
                      title={`Edit ${block.label} (${block.start}h–${endHour}h)`}
                      style={{
                        left: `${leftPct}%`,
                        width: `${widthPct}%`,
                        ...recoveryHatchStyle,
                        borderColor: isEditing ? 'var(--accent)' : 'var(--border-elevated)',
                      }}
                      className="absolute top-1.5 bottom-1.5 border flex flex-col items-center justify-center cursor-pointer transition-all hover:brightness-105 focus:outline-none"
                    >
                      <div
                        className="border px-1.5 py-0.5 text-center max-w-full"
                        style={{
                          backgroundColor: isEditing ? 'var(--accent)' : 'var(--bg-surface)',
                          color: isEditing ? 'var(--accent-fg)' : 'var(--ink-primary)',
                          borderColor: 'var(--border-elevated)',
                        }}
                      >
                        <div className="font-mono text-[9px] font-bold tracking-wider truncate">
                          {block.label}
                        </div>
                        <div
                          className="font-mono text-[8px] tabular-nums"
                          style={{
                            color: isEditing ? 'var(--accent-fg)' : 'var(--ink-muted)',
                          }}
                        >
                          {block.start}h–{endHour}h
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* INLINE RECOVERY BLOCK EDITOR BAR (when MEAL/EXERCISE clicked) */}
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
                    EDIT RECOVERY //
                  </div>

                  <div>
                    <label
                      htmlFor="recovery-label-input"
                      className="block font-mono text-[8px] font-semibold uppercase tracking-wider mb-0.5"
                      style={{ color: 'var(--ink-muted)' }}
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
                      className="w-32 border px-2 py-1 text-xs font-mono uppercase outline-none"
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
                      style={{ color: 'var(--ink-muted)' }}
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
                      style={{ color: 'var(--ink-muted)' }}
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
                      backgroundColor: 'var(--accent)',
                      color: 'var(--accent-fg)',
                      borderColor: 'var(--accent)',
                    }}
                  >
                    DONE
                  </button>
                </div>
              </div>
            )}

            {/* ROW 2: FIG 2.0 — TASK TRAJECTORY */}
            <div className="flex border-b" style={{ borderColor: 'var(--border-elevated)' }}>
              <div
                className="w-36 shrink-0 border-r p-2.5 flex flex-col justify-between"
                style={{
                  backgroundColor: 'var(--bg-elevated)',
                  borderColor: 'var(--border-elevated)',
                }}
              >
                <div>
                  <div
                    className="font-mono text-[9px] uppercase tracking-widest"
                    style={{ color: 'var(--ink-muted)' }}
                  >
                    FIG 2.0
                  </div>
                  <div className="font-mono text-[10px] font-bold leading-snug uppercase mt-0.5">
                    TASK TRAJECTORY
                  </div>
                </div>
                <div className="font-mono text-[9px]" style={{ color: 'var(--ink-muted)' }}>
                  {String(tasks.length).padStart(2, '0')} NODES
                </div>
              </div>

              <div
                className="flex-1 relative min-h-[116px] flex flex-col justify-between"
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

                    return (
                      <button
                        key={task.id}
                        type="button"
                        onPointerDown={(e) => {
                          e.currentTarget.setPointerCapture(e.pointerId);
                          dragStateRef.current = {
                            taskId: task.id,
                            startX: e.clientX,
                            origStart: task.start,
                            moved: false,
                          };
                        }}
                        onPointerMove={(e) => {
                          const ds = dragStateRef.current;
                          const rect = trajectoryContainerRef.current?.getBoundingClientRect();
                          if (!ds || ds.taskId !== task.id || !rect || rect.width <= 0) return;
                          const dx = e.clientX - ds.startX;
                          if (Math.abs(dx) > 6) ds.moved = true;
                          if (!ds.moved) return;
                          const deltaHours = (dx / rect.width) * TOTAL_HOURS;
                          const maxStart = Math.max(0, TOTAL_HOURS - task.duration);
                          const snapped = Math.max(0, Math.min(maxStart, snapHalf(ds.origStart + deltaHours)));
                          setTasks((prev) =>
                            prev.map((item) => (item.id === task.id ? { ...item, start: snapped } : item))
                          );
                        }}
                        onPointerUp={(e) => {
                          const ds = dragStateRef.current;
                          dragStateRef.current = null;
                          if (e.currentTarget.hasPointerCapture(e.pointerId)) {
                            e.currentTarget.releasePointerCapture(e.pointerId);
                          }
                          if (!ds || !ds.moved) {
                            handleToggleTask(task.id);
                          } else {
                            showToast(`MOVED ${task.code} TO ${task.start}h`);
                          }
                        }}
                        style={{
                          left: `${startPct}%`,
                          width: `${widthPct}%`,
                          top: `${topPx}px`,
                          touchAction: 'none',
                          backgroundColor: task.completed ? 'var(--accent)' : 'var(--bg-surface)',
                          color: task.completed ? 'var(--accent-fg)' : 'var(--ink-primary)',
                          borderColor: 'var(--border-elevated)',
                        }}
                        className="absolute h-[42px] px-2.5 py-1 border cursor-grab active:cursor-grabbing transition-colors duration-200 select-none flex flex-col justify-between text-left"
                      >
                        <div className="flex items-center justify-between gap-1.5 overflow-hidden w-full">
                          <div className="flex items-center gap-1.5 truncate">
                            <span
                              className="font-mono text-[9px] font-bold px-1 border"
                              style={{
                                backgroundColor: task.completed
                                  ? 'var(--bg-surface)'
                                  : 'var(--bg-elevated)',
                                color: 'var(--ink-primary)',
                                borderColor: 'var(--border-elevated)',
                              }}
                            >
                              {task.completed ? '✓' : '○'}
                            </span>
                            <span className="font-mono text-[10px] font-bold truncate tracking-tight">
                              {task.code}: {task.name}
                            </span>
                          </div>
                          <span className="font-mono text-[8px] uppercase opacity-75 shrink-0">
                            {task.weight >= 1.8 ? 'MAX' : task.weight >= 1.4 ? 'HIGH' : 'MED'}
                          </span>
                        </div>
                        <div className="flex items-center justify-between font-mono text-[9px] opacity-85 w-full tabular-nums">
                          <span>
                            {task.start}h–{endHour}h
                          </span>
                          <span className="font-semibold">
                            {task.completed ? 'LOCKED' : `${task.duration}h`}
                          </span>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* ROW 3: FIG 3.0 — NOISE MANIFOLD */}
            <div
              className="flex flex-1 min-h-[220px] sm:min-h-[320px] border-b"
              style={{ borderColor: 'var(--border-elevated)' }}
            >
              <div
                className="w-36 shrink-0 border-r p-2.5 flex flex-col justify-between"
                style={{
                  backgroundColor: 'var(--bg-elevated)',
                  borderColor: 'var(--border-elevated)',
                }}
              >
                <div>
                  <div
                    className="font-mono text-[9px] uppercase tracking-widest"
                    style={{ color: 'var(--ink-muted)' }}
                  >
                    FIG 3.0
                  </div>
                  <div className="font-mono text-[10px] font-bold leading-snug uppercase mt-0.5">
                    NOISE MANIFOLD
                  </div>
                </div>

                <div
                  className="space-y-1.5 border-t pt-2"
                  style={{ borderColor: 'var(--border-elevated)' }}
                >
                  <div>
                    <div
                      className="font-mono text-[8px] uppercase tracking-widest"
                      style={{ color: 'var(--ink-muted)' }}
                    >
                      DENSITY
                    </div>
                    <div className="font-mono text-[9px] font-bold">18,720 PTS</div>
                  </div>
                  <div>
                    <div
                      className="font-mono text-[8px] uppercase tracking-widest"
                      style={{ color: 'var(--ink-muted)' }}
                    >
                      TORSION
                    </div>
                    <div className="font-mono text-[9px] font-bold tabular-nums">
                      {telemetry.meanTorsion} rad
                    </div>
                  </div>
                  <div>
                    <div
                      className="font-mono text-[8px] uppercase tracking-widest"
                      style={{ color: 'var(--ink-muted)' }}
                    >
                      LOCK
                    </div>
                    <div className="font-mono text-[9px] font-bold tabular-nums">
                      {telemetry.lockPct}%
                    </div>
                  </div>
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
                              : 'var(--ink-muted)',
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
                        <div>
                          AMP: {hoverProbe.ampDb} dB // TORS: {hoverProbe.tors} rad
                        </div>
                        <div style={{ color: 'var(--ink-muted)' }}>
                          ENTROPY: {hoverProbe.entropy}
                        </div>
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
                    SOLVER // ζ=1.0
                  </span>
                  <span style={{ color: 'var(--ink-muted)' }}>
                    {hoverProbe
                      ? `${hoverProbe.hour}h // ${hoverProbe.ampDb} dB // ${hoverProbe.tors} rad // E:${hoverProbe.entropy}`
                      : '00h–18h PROBE'}
                  </span>
                </div>
              </div>
            </div>

            {/* BOTTOM HOUR AXIS RULER (00h - 18h) */}
            <div className="flex" style={{ backgroundColor: 'var(--bg-elevated)' }}>
              <div
                className="w-36 shrink-0 border-r px-3 py-1 flex items-center justify-between"
                style={{ borderColor: 'var(--border-elevated)' }}
              >
                <span className="font-mono text-[9px] font-semibold uppercase">EPOCH</span>
                <span className="font-mono text-[9px]" style={{ color: 'var(--ink-muted)' }}>
                  00h→18h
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
                    className="font-mono text-[9px] px-1 py-1 flex items-center justify-between"
                    style={{
                      color: 'var(--ink-muted)',
                      borderColor: 'var(--border-hairline)',
                    }}
                  >
                    <span>{String(h).padStart(2, '0')}h</span>
                    {h === TOTAL_HOURS - 1 && (
                      <span className="font-semibold" style={{ color: 'var(--ink-primary)' }}>
                        18h
                      </span>
                    )}
                  </div>
                ))}
              </div>
            </div>
          </div>
        </section>

        {/* RIGHT SIDEBAR: 01 // SOLVER, 02 // INJECT NODE, 03 // QUEUE */}
        <aside
          className="w-full lg:w-[360px] xl:w-[390px] border-t lg:border-t-0 lg:border-l flex flex-col justify-between p-4 overflow-y-auto"
          style={{
            backgroundColor: 'var(--bg-surface)',
            borderColor: 'var(--border-elevated)',
          }}
        >
          <div className="space-y-3.5">
            {/* Module 01: Solver Actions */}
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
                  01 // SOLVER
                </span>
                <span
                  className="font-mono text-[9px] px-1.5 py-0.5"
                  style={{
                    backgroundColor: 'var(--accent)',
                    color: 'var(--accent-fg)',
                  }}
                >
                  60 FPS
                </span>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={handleAutoArrange}
                  className="px-2.5 py-1.5 border font-mono text-[10px] font-bold tracking-wider uppercase transition-colors cursor-pointer"
                  style={{
                    backgroundColor: 'var(--accent)',
                    color: 'var(--accent-fg)',
                    borderColor: 'var(--accent)',
                  }}
                >
                  ⊞ AUTO-ARRANGE
                </button>
                <button
                  type="button"
                  onClick={handleNoiseSpike}
                  className="px-2.5 py-1.5 border font-mono text-[10px] font-bold tracking-wider uppercase transition-colors cursor-pointer"
                  style={{
                    backgroundColor: 'var(--bg-surface)',
                    color: 'var(--status-err)',
                    borderColor: 'var(--border-elevated)',
                  }}
                >
                  ⚡ SPIKE
                </button>
              </div>
              <button
                type="button"
                onClick={handlePurgeNoise}
                className="w-full mt-2 px-2.5 py-1 border font-mono text-[9px] font-semibold tracking-wider uppercase transition-colors cursor-pointer"
                style={{
                  backgroundColor: 'var(--bg-surface)',
                  color: 'var(--ink-secondary)',
                  borderColor: 'var(--border-hairline)',
                }}
              >
                PURGE NOISE
              </button>
            </div>

            {/* Module 02: Inject Signal Task Block */}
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
                  02 // INJECT NODE
                </span>
                <span className="font-mono text-[9px]" style={{ color: 'var(--ink-muted)' }}>
                  MAX {MAX_SIGNAL_TASKS} // 00h–18h
                </span>
              </div>

              <div>
                <label
                  htmlFor="task-name-input"
                  className="block font-mono text-[8px] font-semibold uppercase tracking-wider mb-0.5"
                  style={{ color: 'var(--ink-muted)' }}
                >
                  NODE IDENTIFIER
                </label>
                <input
                  ref={nameInputRef}
                  id="task-name-input"
                  type="text"
                  value={taskNameInput}
                  onChange={(e) => setTaskNameInput(e.target.value)}
                  placeholder="ST-05: NEURAL COMPILER"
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
                    style={{ color: 'var(--ink-muted)' }}
                  >
                    START (h)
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
                    style={{ color: 'var(--ink-muted)' }}
                  >
                    SPAN (h)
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
                    style={{ color: 'var(--ink-muted)' }}
                  >
                    WEIGHT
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
                className="w-full py-1.5 border font-mono text-[10px] font-bold tracking-widest uppercase transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                style={{
                  backgroundColor: isMaxTasksReached ? 'var(--bg-elevated)' : 'var(--bg-surface)',
                  color: isMaxTasksReached ? 'var(--ink-muted)' : 'var(--ink-primary)',
                  borderColor: 'var(--border-elevated)',
                }}
              >
                {isMaxTasksReached ? 'MAX 3 NODES LOCKED' : '+ DEPLOY NODE'}
              </button>
            </form>

            {/* Module 03: Signal Trajectory Queue */}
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
                  03 // QUEUE
                </span>
                <span
                  className="font-mono text-[9px] font-bold px-1.5 py-0.5 border tabular-nums"
                  style={{
                    backgroundColor: 'var(--bg-elevated)',
                    borderColor: 'var(--border-elevated)',
                  }}
                >
                  {telemetry.completedCount} / {MAX_SIGNAL_TASKS} LOCKED
                </span>
              </div>

              <div className="space-y-1.5 max-h-[210px] overflow-y-auto pr-1">
                {tasks.length === 0 ? (
                  <div
                    className="p-3 border text-center font-mono text-[10px]"
                    style={{
                      backgroundColor: 'var(--bg-elevated)',
                      color: 'var(--ink-muted)',
                      borderColor: 'var(--border-hairline)',
                    }}
                  >
                    NO NODES (MAX {MAX_SIGNAL_TASKS})
                  </div>
                ) : (
                  tasks.map((task) => {
                    const endHour = +Math.min(TOTAL_HOURS, task.start + task.duration).toFixed(1);
                    return (
                      <div
                        key={task.id}
                        draggable
                        onDragStart={() => setDragQueueId(task.id)}
                        onDragOver={(e) => {
                          if (dragQueueId && dragQueueId !== task.id) e.preventDefault();
                        }}
                        onDrop={(e) => {
                          if (dragQueueId && dragQueueId !== task.id) {
                            e.preventDefault();
                            commitTasksWithTop3Sync((prev) => {
                              const fromIdx = prev.findIndex((t) => t.id === dragQueueId);
                              const toIdx = prev.findIndex((t) => t.id === task.id);
                              if (fromIdx === -1 || toIdx === -1) return prev;
                              const next = [...prev];
                              const [moved] = next.splice(fromIdx, 1);
                              next.splice(toIdx, 0, moved);
                              return next;
                            });
                            showToast('QUEUE REORDERED');
                          }
                          setDragQueueId(null);
                        }}
                        onDragEnd={() => setDragQueueId(null)}
                        className={`flex items-center justify-between p-2 border transition-colors duration-200 cursor-grab active:cursor-grabbing ${
                          dragQueueId === task.id ? 'opacity-50' : ''
                        }`}
                        style={{
                          backgroundColor: task.completed ? 'var(--accent)' : 'var(--bg-elevated)',
                          color: task.completed ? 'var(--accent-fg)' : 'var(--ink-primary)',
                          borderColor: 'var(--border-elevated)',
                        }}
                      >
                        <span className="font-mono text-[10px] mr-1.5 opacity-50 select-none" aria-hidden="true">⋮⋮</span>
                        <button
                          type="button"
                          onClick={() => handleToggleTask(task.id)}
                          className="flex items-center gap-2 min-w-0 flex-1 cursor-pointer text-left"
                        >
                          <span
                            className="font-mono text-[10px] font-bold w-4 h-4 border flex items-center justify-center shrink-0"
                            style={{
                              backgroundColor: 'var(--bg-surface)',
                              color: task.completed ? 'var(--ink-primary)' : 'transparent',
                              borderColor: 'var(--border-elevated)',
                            }}
                          >
                            ✓
                          </span>
                          <div className="truncate">
                            <div className="font-mono text-[10px] font-bold truncate">
                              {task.code}: {task.name}
                            </div>
                            <div className="font-mono text-[9px] opacity-75 tabular-nums">
                              {task.start}h → {endHour}h ({task.duration}h)
                            </div>
                          </div>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleRemoveTask(task.id)}
                          title="Delete Node"
                          className="ml-2 px-1.5 py-0.5 font-mono text-[10px] font-bold border border-transparent hover:border-current cursor-pointer"
                        >
                          ✕
                        </button>
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          </div>

          <footer
            className="mt-3 pt-2.5 border-t flex items-center justify-between font-mono text-[9px]"
            style={{
              borderColor: 'var(--border-elevated)',
              color: 'var(--ink-muted)',
            }}
          >
            <span>SIGNAL PROTOCOL // 18H</span>
            <span>MAX {MAX_SIGNAL_TASKS} NODES</span>
          </footer>
        </aside>
      </main>

      {/* Archival Status Toast */}
      {toastMsg && (
        <div className="fixed bottom-4 left-1/2 -translate-x-1/2 z-50 pointer-events-none">
          <div
            className="border px-4 py-1.5 font-mono text-[10px] flex items-center gap-2 shadow-lg"
            style={{
              backgroundColor: 'var(--accent)',
              color: 'var(--accent-fg)',
              borderColor: 'var(--accent)',
            }}
          >
            <span
              className="w-1.5 h-1.5 inline-block"
              style={{ backgroundColor: 'var(--accent-fg)' }}
            />
            <span>{toastMsg}</span>
          </div>
        </div>
      )}
    </div>
  );
};

export default SignalNoiseProtocol;
