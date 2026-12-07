export const STORAGE_KEY = 'NEXORA_ARCHITECTURAL_OS_V1';
export const IDB_NAME = 'NexoraStyleVaultDB';
export const IDB_STORE = 'garmentMedia';
export const AUTH_KEY = 'XOR_BIT_AUTH_V1';

export const DEFAULT_DAY_TYPES = [
  { id: 'productive', label: 'Logged / Productive Day', color: '#10B981' },
  { id: 'hackathon', label: 'Hackathon / Deep Build Day', color: '#F59E0B' },
  { id: 'chill', label: 'Movie / Chill Day', color: '#EAB308' },
  { id: 'travel', label: 'Outing / Travel Day', color: '#06B6D4' },
  { id: 'deadline', label: 'Holiday / Exam / Deadline', color: '#F43F5E' },
  { id: 'rest', label: 'Rest / Recharge Day', color: '#A855F7' },
  { id: 'zeroday', label: 'Zero Day', color: '#71717A' }
];

export const EMPTY_STATE = {
  habitDesigns: [] as any[],
  identityVotes: [] as any[],
  revisionTopics: [] as any[],
  problemPages: [] as any[],
  bioLog: { days: {} as Record<string, any>, templates: {} as Record<string, any> },
  audioPrefs: { track: 'pink', volume: 0.4, timerMin: 15, nsdrDuration: 10 },
  morningRoutine: [] as any[],
  morningLog: {} as Record<string, any>,
  nightRoutine: [] as any[],
  nightLog: {} as Record<string, any>,
  decisions: [] as any[],
  growthMetrics: [] as any[],
  roadmaps: [] as any[],
  feynmanNotes: [] as any[],
  recallQs: [] as any[],
  lifeWheel: [] as any[],
  lifeSettings: {} as Record<string, any>,
  profile: {
    name: 'Shrishaila M',
    title: 'B.Tech Engineering',
    semester: 'Semester 1',
    theme: 'obsidian', // 'obsidian' | 'paper'
    soundEnabled: true,
    gamificationEnabled: true,
    xp: 0
  },
  subjects: [] as any[],
  transactions: [] as any[],
  savingsPots: [] as any[],
  tasks: [] as any[],
  skills: [] as any[],
  projects: [] as any[],
  ideas: [] as any[],
  wardrobe: [] as any[],
  outfits: [] as any[],
  experiences: [] as any[],
  diary: [] as any[],
  calendarEvents: [] as any[],
  dayTags: {} as Record<string, any>,
  customDayTypes: [] as any[],
  habits: [] as any[],
  habitShields: {} as Record<string, any>,
  extracurriculars: [] as any[],
  focusSessions: [] as any[],
  distractionLog: [] as any[],
  shutdownDays: {} as Record<string, any>,
  focusGoalHrs: 10,
  blockitBags: [] as any[],
  activeBlockitBagId: '',
  blockitStrict: false,
  blockitParachutes: 3,
  blockitSchedules: [] as any[],
  arcadeScores: {
    roverNodes: 0,
    snakeHigh: 0,
    pongWins: 0,
    reactionBestMs: 0,
    memoryHigh: 0
  }
};

export const JSON_SLOTS_KEY = 'FLUX_JSON_SLOTS_V1';

export function isPlainObject(value: unknown): value is Record<string, any> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

export function mergeValidatedState(defaults: any, candidate: any, path = 'state'): any {
  if (Array.isArray(defaults)) {
    if (candidate === undefined || candidate === null) return [];
    if (!Array.isArray(candidate)) throw new Error(`${path} must be an array`);
    return candidate;
  }

  if (isPlainObject(defaults)) {
    if (candidate === undefined || candidate === null) return { ...defaults };
    if (!isPlainObject(candidate)) throw new Error(`${path} must be an object`);
    const merged: Record<string, any> = { ...defaults };
    Object.entries(candidate).forEach(([key, value]) => {
      if (value === null || value === undefined) return;
      merged[key] = Object.prototype.hasOwnProperty.call(defaults, key)
        ? mergeValidatedState(defaults[key], value, `${path}.${key}`)
        : value;
    });
    return merged;
  }

  if (candidate === undefined || candidate === null) return defaults;
  if (typeof candidate !== typeof defaults) throw new Error(`${path} has an invalid value`);
  return candidate;
}

export function normalizeImportedState(candidate: unknown) {
  if (!isPlainObject(candidate)) throw new Error('Backup data must be an object');
  const normalized = mergeValidatedState(EMPTY_STATE, candidate);
  normalized.tasks = normalized.tasks.map((task: any) =>
    task && task.completed && task.rewardClaimed === undefined ? { ...task, rewardClaimed: true } : task
  );
  return normalized;
}

export function validateImportedMedia(candidate: unknown): Record<string, string> {
  if (!isPlainObject(candidate)) throw new Error('Backup media must be an object');
  const media: Record<string, string> = {};
  Object.entries(candidate).forEach(([key, value]) => {
    if (typeof value === 'string' && value.length > 0) {
      media[key] = value;
    } else if (value !== null && value !== undefined) {
      throw new Error('Backup contains invalid media');
    }
  });
  return media;
}

function getItemSignature(item: any): string {
  if (!isPlainObject(item)) return String(item);
  const label =
    item.title ??
    item.name ??
    item.question ??
    item.topic ??
    item.anchor ??
    item.habit ??
    item.statement ??
    item.axis ??
    item.label ??
    item.desc ??
    item.text ??
    '';
  const secondary =
    item.date ??
    item.due ??
    item.startTime ??
    item.time ??
    item.code ??
    item.category ??
    item.type ??
    item.amount ??
    '';
  const parentId =
    item.parentId !== undefined && item.parentId !== null ? String(item.parentId).trim().toLowerCase() : '';
  const difficulty =
    item.difficulty !== undefined && item.difficulty !== null ? String(item.difficulty).trim().toLowerCase() : '';
  const createdAt =
    item.createdAt !== undefined && item.createdAt !== null ? String(item.createdAt).trim().toLowerCase() : '';
  const interval =
    item.interval !== undefined && item.interval !== null ? String(item.interval).trim().toLowerCase() : '';

  const normLabel = String(label).trim().toLowerCase();
  const normSecondary = String(secondary).trim().toLowerCase();
  if (!normLabel && !normSecondary && !interval) return '::';

  const parts = [normLabel, normSecondary, parentId, difficulty, createdAt];
  if (interval) parts.push(interval);
  return parts.join('::');
}

function mergeReviewItems(existing: any[], incoming: any[]): any[] {
  const combined = [...(Array.isArray(existing) ? existing : []), ...(Array.isArray(incoming) ? incoming : [])];
  const result: any[] = [];
  const indexByKey = new Map<string, number>();

  combined.forEach((item) => {
    if (item === null || item === undefined) return;
    if (!isPlainObject(item)) {
      if (!result.includes(item)) result.push(item);
      return;
    }

    const hasIntervalAndDate =
      item.interval !== undefined &&
      item.interval !== null &&
      item.date !== undefined &&
      item.date !== null &&
      String(item.date).trim() !== '';
    const dedupKey = hasIntervalAndDate
      ? `review:${String(item.interval).trim()}::${String(item.date).trim()}`
      : getItemSignature(item);

    const existingIdx = dedupKey !== '::' ? indexByKey.get(dedupKey) : undefined;
    if (existingIdx !== undefined) {
      const prev = result[existingIdx];
      result[existingIdx] = {
        ...prev,
        ...item,
        done: Boolean(prev.done || item.done)
      };
    } else {
      if (dedupKey !== '::') {
        indexByKey.set(dedupKey, result.length);
      }
      result.push({ ...item, done: Boolean(item.done) });
    }
  });

  return result;
}

function orderParentsFirst(items: any[]): any[] {
  const hasTreeRefs = items.some((x) => isPlainObject(x) && x.parentId !== undefined && x.parentId !== null);
  if (!hasTreeRefs) return items;

  const idsInList = new Set(items.filter((x) => isPlainObject(x) && x.id !== undefined).map((x) => x.id));
  const ordered: any[] = [];
  const placed = new Set<number>();
  const placedIds = new Set<any>();

  let progressed = true;
  while (progressed && ordered.length < items.length) {
    progressed = false;
    items.forEach((item, idx) => {
      if (placed.has(idx)) return;
      if (!isPlainObject(item) || item.parentId === undefined || item.parentId === null || !idsInList.has(item.parentId) || placedIds.has(item.parentId)) {
        placed.add(idx);
        ordered.push(item);
        if (isPlainObject(item) && item.id !== undefined) placedIds.add(item.id);
        progressed = true;
      }
    });
  }

  items.forEach((item, idx) => {
    if (!placed.has(idx)) ordered.push(item);
  });
  return ordered;
}

export function mergeArrayItems(existing: any[], incoming: any[], keyPrefix = 'item'): any[] {
  if (keyPrefix === 'reviews') {
    return mergeReviewItems(existing, incoming);
  }

  const baseList = Array.isArray(existing) ? existing.map((x) => (isPlainObject(x) ? { ...x } : x)) : [];
  const rawIncList = Array.isArray(incoming) ? incoming : [];
  const incList = orderParentsFirst(rawIncList);
  const idRemap = new Map<any, any>();

  incList.forEach((rawInc, idx) => {
    if (rawInc === null || rawInc === undefined) return;
    if (!isPlainObject(rawInc)) {
      if (!baseList.includes(rawInc)) baseList.push(rawInc);
      return;
    }

    const inc =
      rawInc.parentId !== undefined && rawInc.parentId !== null && idRemap.has(rawInc.parentId)
        ? { ...rawInc, parentId: idRemap.get(rawInc.parentId) }
        : rawInc;

    const incSig = getItemSignature(inc);
    const hasMeaningfulSig = incSig !== '::';

    // 1. Check if an item with the exact same logical signature already exists
    const sigMatchIdx = hasMeaningfulSig
      ? baseList.findIndex((ex) => isPlainObject(ex) && getItemSignature(ex) === incSig)
      : -1;

    if (sigMatchIdx !== -1) {
      const exItem = baseList[sigMatchIdx];
      const mergedId = exItem.id || inc.id;
      const mergedItem: Record<string, any> = { ...exItem, ...inc, id: mergedId };
      if (
        typeof exItem.notes === 'string' &&
        exItem.notes.trim() &&
        (inc.notes === undefined || inc.notes === null || !String(inc.notes).trim())
      ) {
        mergedItem.notes = exItem.notes;
      }
      if (keyPrefix === 'topics' && (typeof exItem.done === 'boolean' || typeof inc.done === 'boolean')) {
        mergedItem.done = Boolean(exItem.done || inc.done);
      }
      // Merge nested arrays if present (e.g. attachments, milestones, history, subpages, sessions, topics, reviews)
      ['attachments', 'milestones', 'history', 'subpages', 'sessions', 'topics', 'reviews'].forEach((subKey) => {
        if (Array.isArray(exItem[subKey]) || Array.isArray(inc[subKey])) {
          mergedItem[subKey] = mergeArrayItems(exItem[subKey] || [], inc[subKey] || [], subKey);
        }
      });
      // Merge nested log objects if present (e.g. habit logs)
      if (isPlainObject(exItem.logs) || isPlainObject(inc.logs)) {
        mergedItem.logs = { ...(exItem.logs || {}), ...(inc.logs || {}) };
      }
      if (inc.id !== undefined && mergedId !== undefined && mergedId !== inc.id) {
        idRemap.set(inc.id, mergedId);
      }
      baseList[sigMatchIdx] = mergedItem;
      return;
    }

    // 2. Check if the incoming item's ID collides with a DIFFERENT existing item
    const idCollision = inc.id !== undefined && baseList.some((ex) => isPlainObject(ex) && ex.id === inc.id);
    if (!idCollision) {
      const assignedId = inc.id !== undefined ? inc.id : `${keyPrefix}-${Date.now()}-${idx}`;
      baseList.push({
        ...inc,
        id: assignedId
      });
    } else {
      // Preserve both items by assigning a fresh unique ID to the incoming item from the 2nd JSON file
      const reassignedId = `${inc.id}-m${idx}-${Math.random().toString(36).slice(2, 6)}`;
      idRemap.set(inc.id, reassignedId);
      baseList.push({
        ...inc,
        id: reassignedId
      });
    }
  });

  return baseList;
}

export function mergeNexoraStates(baseCandidate: unknown, incomingCandidate: unknown) {
  const base = isPlainObject(baseCandidate) ? normalizeImportedState(baseCandidate) : normalizeImportedState({});
  const inc = isPlainObject(incomingCandidate) ? normalizeImportedState(incomingCandidate) : normalizeImportedState({});

  const merged: Record<string, any> = { ...EMPTY_STATE };

  Object.keys(EMPTY_STATE).forEach((key) => {
    const defVal = (EMPTY_STATE as Record<string, any>)[key];
    const baseVal = base[key];
    const incVal = inc[key];

    if (Array.isArray(defVal)) {
      merged[key] = mergeArrayItems(baseVal || [], incVal || [], key);
      return;
    }

    if (key === 'bioLog') {
      const baseDays = baseVal?.days || {};
      const incDays = incVal?.days || {};
      const allDayKeys = new Set([...Object.keys(baseDays), ...Object.keys(incDays)]);
      const mergedDays: Record<string, any> = {};
      allDayKeys.forEach((dKey) => {
        const bDay = baseDays[dKey] || {};
        const iDay = incDays[dKey] || {};
        mergedDays[dKey] = {
          ...bDay,
          ...iDay,
          waterMl: Math.max(Number(bDay.waterMl) || 0, Number(iDay.waterMl) || 0),
          sleepHrs: Math.max(Number(bDay.sleepHrs) || 0, Number(iDay.sleepHrs) || 0),
          schedule: mergeArrayItems(bDay.schedule || [], iDay.schedule || [], 'blk')
        };
      });
      merged.bioLog = {
        days: mergedDays,
        templates: { ...(baseVal?.templates || {}), ...(incVal?.templates || {}) }
      };
      return;
    }

    if (key === 'morningLog' || key === 'nightLog') {
      const bLog = isPlainObject(baseVal) ? baseVal : {};
      const iLog = isPlainObject(incVal) ? incVal : {};
      const allDates = new Set([...Object.keys(bLog), ...Object.keys(iLog)]);
      const combinedLog: Record<string, any> = {};
      allDates.forEach((dKey) => {
        combinedLog[dKey] = { ...(bLog[dKey] || {}), ...(iLog[dKey] || {}) };
      });
      merged[key] = combinedLog;
      return;
    }

    if (key === 'profile') {
      const bProf = isPlainObject(baseVal) ? baseVal : EMPTY_STATE.profile;
      const iProf = isPlainObject(incVal) ? incVal : EMPTY_STATE.profile;
      const pickCustom = (bField: any, iField: any, defField: any) =>
        iField && iField !== defField ? iField : bField || defField;
      merged.profile = {
        ...EMPTY_STATE.profile,
        ...bProf,
        ...iProf,
        name: pickCustom(bProf.name, iProf.name, EMPTY_STATE.profile.name),
        title: pickCustom(bProf.title, iProf.title, EMPTY_STATE.profile.title),
        semester: pickCustom(bProf.semester, iProf.semester, EMPTY_STATE.profile.semester),
        xp: Math.max(Number(bProf.xp) || 0, Number(iProf.xp) || 0)
      };
      return;
    }

    if (key === 'arcadeScores') {
      const bArc = isPlainObject(baseVal) ? baseVal : EMPTY_STATE.arcadeScores;
      const iArc = isPlainObject(incVal) ? incVal : EMPTY_STATE.arcadeScores;
      const bReact = Number(bArc.reactionBestMs) || 0;
      const iReact = Number(iArc.reactionBestMs) || 0;
      merged.arcadeScores = {
        roverNodes: Math.max(Number(bArc.roverNodes) || 0, Number(iArc.roverNodes) || 0),
        snakeHigh: Math.max(Number(bArc.snakeHigh) || 0, Number(iArc.snakeHigh) || 0),
        pongWins: Math.max(Number(bArc.pongWins) || 0, Number(iArc.pongWins) || 0),
        memoryHigh: Math.max(Number(bArc.memoryHigh) || 0, Number(iArc.memoryHigh) || 0),
        reactionBestMs: bReact > 0 && iReact > 0 ? Math.min(bReact, iReact) : Math.max(bReact, iReact)
      };
      return;
    }

    if (isPlainObject(defVal)) {
      merged[key] = {
        ...defVal,
        ...(isPlainObject(baseVal) ? baseVal : {}),
        ...(isPlainObject(incVal) ? incVal : {})
      };
      return;
    }

    merged[key] = incVal !== undefined && incVal !== defVal ? incVal : baseVal !== undefined ? baseVal : defVal;
  });

  // Also preserve any extra top-level keys from either state (e.g., priorities, countdown)
  [base, inc].forEach((src) => {
    if (!isPlainObject(src)) return;
    Object.keys(src).forEach((k) => {
      if (!Object.prototype.hasOwnProperty.call(EMPTY_STATE, k)) {
        if (Array.isArray(src[k])) {
          merged[k] = mergeArrayItems(merged[k] || [], src[k], k);
        } else if (isPlainObject(src[k])) {
          merged[k] = { ...(merged[k] || {}), ...src[k] };
        } else if (src[k] !== undefined) {
          merged[k] = src[k];
        }
      }
    });
  });

  merged.tasks = (merged.tasks || []).map((task: any) =>
    task && task.completed && task.rewardClaimed === undefined ? { ...task, rewardClaimed: true } : task
  );

  return merged;
}

function coerceStateShape(defaults: any, candidate: any): any {
  if (Array.isArray(defaults)) {
    if (Array.isArray(candidate)) return candidate;
    if (isPlainObject(candidate)) return Object.values(candidate);
    return [];
  }
  if (isPlainObject(defaults)) {
    if (!isPlainObject(candidate)) return { ...defaults };
    const out: Record<string, any> = { ...defaults };
    Object.entries(candidate).forEach(([k, v]) => {
      if (v === null || v === undefined) return;
      out[k] = Object.prototype.hasOwnProperty.call(defaults, k)
        ? coerceStateShape(defaults[k], v)
        : v;
    });
    return out;
  }
  if (typeof defaults === 'number') {
    const n = Number(candidate);
    return Number.isFinite(n) ? n : defaults;
  }
  if (typeof defaults === 'boolean') {
    if (typeof candidate === 'boolean') return candidate;
    if (candidate === 'true' || candidate === 1 || candidate === '1') return true;
    if (candidate === 'false' || candidate === 0 || candidate === '0') return false;
    return defaults;
  }
  if (typeof defaults === 'string') {
    return candidate !== undefined && candidate !== null ? String(candidate) : defaults;
  }
  return candidate ?? defaults;
}

function normalizeStateAliases(raw: Record<string, any>): Record<string, any> {
  const out: Record<string, any> = { ...raw };

  if (!Array.isArray(out.subjects) && Array.isArray(out.courses)) {
    out.subjects = out.courses;
    delete out.courses;
  }

  if (out.academy !== undefined) {
    if (Array.isArray(out.academy)) {
      if (!Array.isArray(out.subjects)) out.subjects = out.academy;
      delete out.academy;
    } else if (isPlainObject(out.academy)) {
      const academySubjects = Array.isArray(out.academy.subjects)
        ? out.academy.subjects
        : Array.isArray(out.academy.courses)
          ? out.academy.courses
          : null;
      if (academySubjects && !Array.isArray(out.subjects)) {
        out.subjects = academySubjects;
      }
      if (academySubjects) delete out.academy;
    }
  }

  if (isPlainObject(out.studyVault)) {
    let mappedVault = false;
    if (Array.isArray(out.studyVault.revisionTopics)) {
      if (!Array.isArray(out.revisionTopics)) out.revisionTopics = out.studyVault.revisionTopics;
      mappedVault = true;
    }
    if (Array.isArray(out.studyVault.problemPages)) {
      if (!Array.isArray(out.problemPages)) out.problemPages = out.studyVault.problemPages;
      mappedVault = true;
    }
    if (mappedVault) delete out.studyVault;
  }

  return out;
}

export function parseFlexibleJsonImport(
  parsed: unknown,
  fileName = 'Imported.json'
): {
  data: Record<string, any> | null;
  dayflow: Record<string, any> | null;
  media: Record<string, string> | null;
  fluxBus: Record<string, any> | null;
} {
  // Support JSON Arrays at root (e.g., array of tasks, courses, revisionTopics, problemPages, transactions, or classes)
  if (Array.isArray(parsed)) {
    const sample = parsed.find((item) => isPlainObject(item)) || {};
    const stateObj: Record<string, any> = coerceStateShape(EMPTY_STATE, {});
    if ('attended' in sample || 'total' in sample || 'credits' in sample || 'targetPct' in sample) {
      stateObj.subjects = parsed;
    } else if ('reviews' in sample) {
      stateObj.revisionTopics = parsed;
    } else if ('difficulty' in sample || 'parentId' in sample) {
      stateObj.problemPages = parsed;
    } else if ('amount' in sample && ('type' in sample || 'category' in sample)) {
      stateObj.transactions = parsed;
    } else if ('repeatDays' in sample && 'startTime' in sample) {
      return {
        data: null,
        dayflow: { recurringClasses: parsed },
        media: null,
        fluxBus: null
      };
    } else if ('startTime' in sample && 'durationMin' in sample) {
      return {
        data: null,
        dayflow: { tasks: parsed },
        media: null,
        fluxBus: null
      };
    } else if ('title' in sample || 'completed' in sample) {
      stateObj.tasks = parsed;
    } else {
      stateObj.ideas = [
        {
          id: `idea-json-${Date.now()}`,
          title: fileName.replace(/\.json$/i, ''),
          tag: 'Specification Doc',
          notes: JSON.stringify(parsed, null, 2),
          date: new Date().toISOString().split('T')[0],
          hasMedia: false,
          attachments: []
        }
      ];
    }
    return {
      data: normalizeImportedState(stateObj),
      dayflow: null,
      media: null,
      fluxBus: null
    };
  }

  if (!isPlainObject(parsed)) {
    throw new Error('JSON file root must be an object or array');
  }

  // Case 1: Envelope format { format, data, dayflow, media, fluxBus }
  const hasDataEnvelope = isPlainObject(parsed.data);
  if (hasDataEnvelope) {
    const aliasedData = normalizeStateAliases(parsed.data);
    const coerced = coerceStateShape(EMPTY_STATE, aliasedData);
    // Preserve extra custom top-level keys on parsed.data
    Object.keys(aliasedData).forEach((k) => {
      if (!Object.prototype.hasOwnProperty.call(EMPTY_STATE, k)) {
        coerced[k] = aliasedData[k];
      }
    });
    const normalizedData = normalizeImportedState(coerced);
    let media: Record<string, string> | null = null;
    if (isPlainObject(parsed.media)) {
      try {
        media = validateImportedMedia(parsed.media);
      } catch {
        media = null;
      }
    }
    const dayflow = isPlainObject(parsed.dayflow) ? parsed.dayflow : null;
    const fluxBus = isPlainObject(parsed.fluxBus) ? parsed.fluxBus : null;
    return {
      data: normalizedData,
      dayflow,
      media,
      fluxBus
    };
  }

  // Case 2: Standalone Dayflow JSON { config, recurringClasses, tasks, inbox, dayOverrides }
  const hasAcademicOrVaultKeys =
    Array.isArray(parsed.subjects) ||
    Array.isArray(parsed.courses) ||
    Array.isArray(parsed.academy) ||
    (isPlainObject(parsed.academy) &&
      (Array.isArray(parsed.academy.subjects) || Array.isArray(parsed.academy.courses))) ||
    Array.isArray(parsed.revisionTopics) ||
    Array.isArray(parsed.problemPages) ||
    isPlainObject(parsed.studyVault);

  const looksLikeStandaloneDayflow =
    (Array.isArray(parsed.recurringClasses) || isPlainObject(parsed.dayOverrides) || Array.isArray(parsed.inbox)) &&
    !hasAcademicOrVaultKeys &&
    !Array.isArray(parsed.transactions) &&
    !isPlainObject(parsed.fluxBus);

  if (looksLikeStandaloneDayflow) {
    return {
      data: null,
      dayflow: parsed,
      media: isPlainObject(parsed.media) ? validateImportedMedia(parsed.media) : null,
      fluxBus: null
    };
  }

  // Case 3: Direct state object (full or partial) or custom JSON object
  const {
    dayflow: inlineDayflow,
    media: inlineMedia,
    fluxBus: inlineFluxBus,
    format: _fmt,
    exportedAt: _exp,
    ...rawRestState
  } = parsed;
  const restState = normalizeStateAliases(rawRestState);
  const knownKeysCount = Object.keys(restState).filter((k) =>
    Object.prototype.hasOwnProperty.call(EMPTY_STATE, k)
  ).length;

  const fluxBus = isPlainObject(inlineFluxBus) ? inlineFluxBus : null;

  if (knownKeysCount === 0 && Object.keys(restState).length === 0 && (isPlainObject(inlineDayflow) || fluxBus)) {
    let onlyMedia: Record<string, string> | null = null;
    if (isPlainObject(inlineMedia)) {
      try {
        onlyMedia = validateImportedMedia(inlineMedia);
      } catch {
        onlyMedia = null;
      }
    }
    return {
      data: null,
      dayflow: isPlainObject(inlineDayflow) ? inlineDayflow : null,
      media: onlyMedia,
      fluxBus
    };
  }

  const coerced = coerceStateShape(EMPTY_STATE, restState);
  Object.keys(restState).forEach((k) => {
    if (!Object.prototype.hasOwnProperty.call(EMPTY_STATE, k)) {
      coerced[k] = restState[k];
    }
  });

  // If the JSON object has no standard FLUX state keys (e.g. a custom JSON file), also add it as an Innovation Canvas card so the user can immediately view & use it!
  if (knownKeysCount === 0 && !isPlainObject(inlineDayflow) && !fluxBus) {
    coerced.ideas = [
      ...(coerced.ideas || []),
      {
        id: `idea-json-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        title: String(restState.title || restState.name || fileName.replace(/\.json$/i, '')),
        tag: 'Specification Doc',
        notes: JSON.stringify(parsed, null, 2),
        date: new Date().toISOString().split('T')[0],
        hasMedia: false,
        attachments: []
      }
    ];
  }

  const normalizedData = normalizeImportedState(coerced);
  let validMedia: Record<string, string> | null = null;
  if (isPlainObject(inlineMedia)) {
    try {
      validMedia = validateImportedMedia(inlineMedia);
    } catch {
      validMedia = null;
    }
  }

  return {
    data: normalizedData,
    dayflow: isPlainObject(inlineDayflow) ? inlineDayflow : null,
    media: validMedia,
    fluxBus
  };
}

export function loadPersistedState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return EMPTY_STATE;
    const parsed = JSON.parse(raw);
    if (!isPlainObject(parsed)) return EMPTY_STATE;
    const mergedProfile = { ...EMPTY_STATE.profile, ...(isPlainObject(parsed.profile) ? parsed.profile : {}) };
    if (mergedProfile.name === 'Operator') mergedProfile.name = 'Shrishaila M';
    return {
      ...EMPTY_STATE,
      ...parsed,
      tasks: (Array.isArray(parsed.tasks) ? parsed.tasks : []).map((task: any) =>
        task && task.completed && task.rewardClaimed === undefined ? { ...task, rewardClaimed: true } : task
      ),
      subjects: Array.isArray(parsed.subjects) ? parsed.subjects : [],
      revisionTopics: Array.isArray(parsed.revisionTopics) ? parsed.revisionTopics : [],
      problemPages: Array.isArray(parsed.problemPages) ? parsed.problemPages : [],
      audioPrefs: {
        ...EMPTY_STATE.audioPrefs,
        ...(isPlainObject(parsed.audioPrefs) ? parsed.audioPrefs : {})
      },
      profile: mergedProfile,
      arcadeScores: { ...EMPTY_STATE.arcadeScores, ...(parsed.arcadeScores || {}) },
      dayTags: parsed.dayTags || {},
      customDayTypes: parsed.customDayTypes || [],
      habitShields: parsed.habitShields || {},
      ideas: parsed.ideas || [],
      distractionLog: parsed.distractionLog || [],
      shutdownDays: parsed.shutdownDays || {},
      focusGoalHrs: parsed.focusGoalHrs !== undefined ? parsed.focusGoalHrs : 10,
      blockitBags: Array.isArray(parsed.blockitBags) ? parsed.blockitBags : [],
      activeBlockitBagId: typeof parsed.activeBlockitBagId === 'string' ? parsed.activeBlockitBagId : '',
      blockitStrict: Boolean(parsed.blockitStrict),
      blockitParachutes:
        typeof parsed.blockitParachutes === 'number' && Number.isFinite(parsed.blockitParachutes)
          ? Math.max(0, Math.floor(parsed.blockitParachutes))
          : 3,
      blockitSchedules: Array.isArray(parsed.blockitSchedules) ? parsed.blockitSchedules : [],
      feynmanNotes: parsed.feynmanNotes || [],
      recallQs: parsed.recallQs || [],
      lifeWheel: parsed.lifeWheel || [],
      lifeSettings: parsed.lifeSettings || {}
    };
  } catch {
    return EMPTY_STATE;
  }
}

export function savePersistedState(state: unknown): boolean {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    return true;
  } catch {
    return false;
  }
}

export function ensureWritableFetch(target: any = typeof window !== 'undefined' ? window : undefined): boolean {
  if (!target) return false;
  try {
    let currentFetch = typeof target.fetch === 'function' ? target.fetch.bind(target) : target.fetch;
    const desc =
      Object.getOwnPropertyDescriptor(target, 'fetch') ||
      (typeof Window !== 'undefined' ? Object.getOwnPropertyDescriptor(Window.prototype, 'fetch') : undefined);
    if (!desc || desc.configurable !== false) {
      Object.defineProperty(target, 'fetch', {
        configurable: true,
        enumerable: true,
        get() {
          return currentFetch;
        },
        set(fn) {
          currentFetch = fn;
        },
      });
      return true;
    }
    return false;
  } catch {
    return false;
  }
}

export function calculateAttendanceProjection(
  attended: number,
  total: number,
  targetPct = 75
): {
  currentPct: number;
  status: 'SAFE' | 'CRITICAL' | 'STANDBY';
  marginClasses: number;
  summary: string;
} {
  const safeTotal = Math.max(0, Math.floor(total));
  const safeAttended = Math.max(0, Math.min(safeTotal, Math.floor(attended)));
  const safeTarget = Math.max(1, Math.min(99, targetPct));

  if (safeTotal === 0) {
    return {
      currentPct: 0,
      status: 'STANDBY',
      marginClasses: 0,
      summary: 'No sessions logged yet'
    };
  }

  const currentPct = Math.round((safeAttended / safeTotal) * 1000) / 10;
  const targetRatio = safeTarget / 100;

  if (currentPct >= safeTarget) {
    const canMiss = Math.max(0, Math.floor(safeAttended / targetRatio - safeTotal));
    return {
      currentPct,
      status: 'SAFE',
      marginClasses: canMiss,
      summary: canMiss > 0 ? `Buffer: can miss ${canMiss} upcoming session${canMiss === 1 ? '' : 's'}` : 'On exact threshold boundary'
    };
  }

  const needed = Math.max(
    1,
    Math.ceil((targetRatio * safeTotal - safeAttended) / (1 - targetRatio))
  );
  return {
    currentPct,
    status: 'CRITICAL',
    marginClasses: -needed,
    summary: `Attend next ${needed} consecutive session${needed === 1 ? '' : 's'} to reach ${safeTarget}%`
  };
}

export interface CommandPaletteItem {
  id: string;
  label: string;
  category: string;
  shortcut?: string;
  keywords?: string;
}

export function filterCommandPaletteItems<T extends CommandPaletteItem>(
  items: T[],
  query: string
): T[] {
  const q = (query || '').trim().toLowerCase();
  if (!q) return items;
  return items.filter((item) => {
    const haystack = `${item.label} ${item.category} ${item.keywords || ''} ${item.shortcut || ''}`.toLowerCase();
    return q.split(/\s+/).every((token) => haystack.includes(token));
  });
}


