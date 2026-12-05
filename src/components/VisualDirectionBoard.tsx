import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';

export const MOODBOARD_STORAGE_KEY = 'FLUX_VISUAL_DIRECTION_V1';
export const MAX_IMAGE_DIMENSION = 960;
export const JPEG_QUALITY_PRIMARY = 0.78;
export const JPEG_QUALITY_FALLBACK = 0.55;
export const MIN_CUSTOM_ASPECT = 0.35;
export const MAX_CUSTOM_ASPECT = 3.2;

export interface MoodboardItem {
  id: string;
  dataUrl: string;
  name?: string;
  width: number;
  height: number;
  addedAt: number;
  fit?: 'cover' | 'contain';
  scale?: number;
  posX?: number;
  posY?: number;
  span?: 1 | 2;
  customAspect?: number;
}

export function clampCustomAspect(aspect: number): number {
  if (!Number.isFinite(aspect) || aspect <= 0) return 4 / 3;
  return Math.max(MIN_CUSTOM_ASPECT, Math.min(MAX_CUSTOM_ASPECT, +aspect.toFixed(2)));
}

export function getEffectiveAspect(item: Pick<MoodboardItem, 'customAspect' | 'span'>): number {
  if (typeof item.customAspect === 'number' && Number.isFinite(item.customAspect) && item.customAspect > 0) {
    return clampCustomAspect(item.customAspect);
  }
  return item.span === 2 ? +(16 / 9).toFixed(2) : +(4 / 3).toFixed(2);
}

export interface VisualDirectionBoardProps {
  theme?: string;
}

export interface MoodboardStorageResult {
  ok: boolean;
  error?: string;
}

export function clampImageDimensions(
  width: number,
  height: number,
  maxDim: number = MAX_IMAGE_DIMENSION
): { width: number; height: number } {
  if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) {
    return { width: 1, height: 1 };
  }
  const safeMax = Number.isFinite(maxDim) && maxDim > 0 ? Math.floor(maxDim) : MAX_IMAGE_DIMENSION;
  if (width <= safeMax && height <= safeMax) {
    return {
      width: Math.max(1, Math.round(width)),
      height: Math.max(1, Math.round(height)),
    };
  }
  const scale = safeMax / Math.max(width, height);
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  };
}

export function parseMoodboardItems(raw: string | null | undefined): MoodboardItem[] {
  if (!raw || typeof raw !== 'string') return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const items: MoodboardItem[] = [];
    for (const entry of parsed) {
      if (!entry || typeof entry !== 'object') continue;
      const record = entry as Record<string, unknown>;
      if (typeof record.id !== 'string' || record.id.trim().length === 0) continue;
      if (typeof record.dataUrl !== 'string' || !record.dataUrl.startsWith('data:image/')) continue;
      const width =
        typeof record.width === 'number' && Number.isFinite(record.width) && record.width > 0
          ? Math.round(record.width)
          : 1;
      const height =
        typeof record.height === 'number' && Number.isFinite(record.height) && record.height > 0
          ? Math.round(record.height)
          : 1;
      const addedAt =
        typeof record.addedAt === 'number' && Number.isFinite(record.addedAt) ? record.addedAt : 0;
      const name = typeof record.name === 'string' && record.name.trim().length > 0 ? record.name.trim() : undefined;
      const fit = record.fit === 'contain' ? 'contain' : undefined;
      const scale =
        typeof record.scale === 'number' && Number.isFinite(record.scale) && record.scale !== 1
          ? Math.max(1, Math.min(2.5, record.scale))
          : undefined;
      const posX =
        typeof record.posX === 'number' && Number.isFinite(record.posX) && record.posX !== 50
          ? Math.max(0, Math.min(100, Math.round(record.posX)))
          : undefined;
      const posY =
        typeof record.posY === 'number' && Number.isFinite(record.posY) && record.posY !== 50
          ? Math.max(0, Math.min(100, Math.round(record.posY)))
          : undefined;
      const span: 2 | undefined = record.span === 2 ? 2 : undefined;
      const customAspect =
        typeof record.customAspect === 'number' &&
        Number.isFinite(record.customAspect) &&
        record.customAspect > 0
          ? clampCustomAspect(record.customAspect)
          : undefined;
      items.push({
        id: record.id,
        dataUrl: record.dataUrl,
        ...(name ? { name } : {}),
        width,
        height,
        addedAt,
        ...(fit ? { fit } : {}),
        ...(scale !== undefined ? { scale } : {}),
        ...(posX !== undefined ? { posX } : {}),
        ...(posY !== undefined ? { posY } : {}),
        ...(span ? { span } : {}),
        ...(customAspect !== undefined ? { customAspect } : {}),
      });
    }
    return items;
  } catch {
    return [];
  }
}

export function appendMoodboardItems(
  existing: readonly MoodboardItem[],
  incoming: readonly MoodboardItem[]
): MoodboardItem[] {
  const seen = new Set<string>();
  const merged: MoodboardItem[] = [];
  for (const item of existing) {
    if (!item || typeof item.id !== 'string' || seen.has(item.id)) continue;
    seen.add(item.id);
    merged.push(item);
  }
  for (const item of incoming) {
    if (!item || typeof item.id !== 'string' || seen.has(item.id)) continue;
    seen.add(item.id);
    merged.push(item);
  }
  return merged;
}

export function removeMoodboardItem(
  items: readonly MoodboardItem[],
  id: string
): MoodboardItem[] {
  return items.filter((item) => item.id !== id);
}

export function updateMoodboardItem(
  items: readonly MoodboardItem[],
  id: string,
  patch: Partial<Pick<MoodboardItem, 'fit' | 'scale' | 'posX' | 'posY' | 'span'>> & {
    customAspect?: number | null;
  }
): MoodboardItem[] {
  return items.map((item) => {
    if (item.id !== id) return item;
    const nextScale =
      patch.scale !== undefined && Number.isFinite(patch.scale)
        ? Math.max(1, Math.min(2.5, +patch.scale.toFixed(2)))
        : item.scale ?? 1;
    const nextPosX =
      patch.posX !== undefined && Number.isFinite(patch.posX)
        ? Math.max(0, Math.min(100, Math.round(patch.posX)))
        : item.posX ?? 50;
    const nextPosY =
      patch.posY !== undefined && Number.isFinite(patch.posY)
        ? Math.max(0, Math.min(100, Math.round(patch.posY)))
        : item.posY ?? 50;
    const nextCustomAspect =
      patch.customAspect === null
        ? undefined
        : patch.customAspect !== undefined && Number.isFinite(patch.customAspect)
          ? clampCustomAspect(patch.customAspect)
          : item.customAspect;
    return {
      ...item,
      fit: patch.fit ?? item.fit ?? 'cover',
      scale: nextScale,
      posX: nextPosX,
      posY: nextPosY,
      span: patch.span ?? item.span ?? 1,
      ...(nextCustomAspect !== undefined ? { customAspect: nextCustomAspect } : { customAspect: undefined }),
    };
  });
}

export function reorderMoodboardItems(
  items: readonly MoodboardItem[],
  fromId: string,
  toId: string
): MoodboardItem[] {
  if (fromId === toId) return [...items];
  const fromIdx = items.findIndex((i) => i.id === fromId);
  const toIdx = items.findIndex((i) => i.id === toId);
  if (fromIdx === -1 || toIdx === -1) return [...items];
  const next = [...items];
  const [moved] = next.splice(fromIdx, 1);
  next.splice(toIdx, 0, moved);
  return next;
}

export function loadMoodboardItems(
  storage?: Pick<Storage, 'getItem'> | null
): MoodboardItem[] {
  const target = storage ?? (typeof window !== 'undefined' ? window.localStorage : null);
  if (!target) return [];
  try {
    return parseMoodboardItems(target.getItem(MOODBOARD_STORAGE_KEY));
  } catch {
    return [];
  }
}

export function saveMoodboardItems(
  items: readonly MoodboardItem[],
  storage?: Pick<Storage, 'setItem'> | null
): MoodboardStorageResult {
  const target = storage ?? (typeof window !== 'undefined' ? window.localStorage : null);
  if (!target) {
    return { ok: false, error: 'STORAGE FULL' };
  }
  try {
    target.setItem(MOODBOARD_STORAGE_KEY, JSON.stringify(items));
    return { ok: true };
  } catch {
    return { ok: false, error: 'STORAGE FULL' };
  }
}

interface EncodedPair {
  primary: MoodboardItem;
  fallback: MoodboardItem;
}

function createItemId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `ref-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function loadImageElement(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(objectUrl);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error('IMAGE DECODE FAILED'));
    };
    img.src = objectUrl;
  });
}

async function compressImageFile(file: File, backdropHex: string): Promise<EncodedPair> {
  const img = await loadImageElement(file);
  const naturalW = img.naturalWidth || img.width || 1;
  const naturalH = img.naturalHeight || img.height || 1;
  const { width, height } = clampImageDimensions(naturalW, naturalH, MAX_IMAGE_DIMENSION);

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('CANVAS UNAVAILABLE');
  }

  ctx.fillStyle = backdropHex;
  ctx.fillRect(0, 0, width, height);
  ctx.drawImage(img, 0, 0, width, height);

  const primaryUrl = canvas.toDataURL('image/jpeg', JPEG_QUALITY_PRIMARY);
  const fallbackUrl = canvas.toDataURL('image/jpeg', JPEG_QUALITY_FALLBACK);

  const id = createItemId();
  const addedAt = Date.now();
  const cleanName = file.name ? file.name.trim() : undefined;

  return {
    primary: {
      id,
      dataUrl: primaryUrl,
      ...(cleanName ? { name: cleanName } : {}),
      width,
      height,
      addedAt,
    },
    fallback: {
      id,
      dataUrl: fallbackUrl,
      ...(cleanName ? { name: cleanName } : {}),
      width,
      height,
      addedAt,
    },
  };
}

export const VisualDirectionBoard: React.FC<VisualDirectionBoardProps> = ({ theme = 'obsidian' }) => {
  const isPaper = theme === 'paper';
  const mutedInk = isPaper ? '#52514E' : '#A1A1AA';
  const [items, setItems] = useState<MoodboardItem[]>(() => loadMoodboardItems());
  const [isDragging, setIsDragging] = useState(false);
  const [isProcessing, setIsProcessing] = useState(false);
  const [storageError, setStorageError] = useState<string | null>(null);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [dragTileId, setDragTileId] = useState<string | null>(null);
  const [resizingTileId, setResizingTileId] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const errorTimerRef = useRef<number | null>(null);
  const itemsRef = useRef(items);
  itemsRef.current = items;
  const tileResizeRef = useRef<{
    id: string;
    startX: number;
    startY: number;
    origW: number;
    origH: number;
    origSpan: 1 | 2;
  } | null>(null);
  const framePanRef = useRef<{
    id: string;
    startX: number;
    startY: number;
    origPosX: number;
    origPosY: number;
  } | null>(null);

  const activeItem = useMemo(
    () => items.find((item) => item.id === activeId) ?? null,
    [items, activeId]
  );

  const showStorageError = useCallback((message: string) => {
    setStorageError(message);
    if (typeof window !== 'undefined') {
      if (errorTimerRef.current !== null) {
        window.clearTimeout(errorTimerRef.current);
      }
      errorTimerRef.current = window.setTimeout(() => {
        setStorageError(null);
      }, 4000);
    }
  }, []);

  useEffect(() => {
    return () => {
      if (typeof window !== 'undefined' && errorTimerRef.current !== null) {
        window.clearTimeout(errorTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (!activeItem) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        setActiveId(null);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [activeItem]);

  const openFilePicker = useCallback(() => {
    fileInputRef.current?.click();
  }, []);

  const ingestFiles = useCallback(
    async (fileList: FileList | File[] | null | undefined) => {
      if (!fileList) return;
      const imageFiles = Array.from(fileList).filter((file) => file.type.startsWith('image/'));
      if (imageFiles.length === 0) return;

      setIsProcessing(true);
      try {
        const backdropHex = isPaper ? '#FFFFFF' : '#18181B';
        const encodedPairs = await Promise.all(
          imageFiles.map((file) => compressImageFile(file, backdropHex))
        );

        const primaryIncoming = encodedPairs.map((pair) => pair.primary);
        const nextPrimary = appendMoodboardItems(items, primaryIncoming);
        const primarySave = saveMoodboardItems(nextPrimary);

        if (primarySave.ok) {
          setItems(nextPrimary);
          setStorageError(null);
          return;
        }

        // Retry with lower JPEG quality (0.55) before surfacing quota error
        const fallbackIncoming = encodedPairs.map((pair) => pair.fallback);
        const nextFallback = appendMoodboardItems(items, fallbackIncoming);
        const fallbackSave = saveMoodboardItems(nextFallback);

        if (fallbackSave.ok) {
          setItems(nextFallback);
          setStorageError(null);
          return;
        }

        showStorageError(fallbackSave.error ?? 'STORAGE FULL');
      } catch {
        showStorageError('IMAGE ERROR');
      } finally {
        setIsProcessing(false);
      }
    },
    [isPaper, items, showStorageError]
  );

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    void ingestFiles(e.target.files);
    e.target.value = '';
  };

  const handleDragOver = (e: React.DragEvent<HTMLElement>) => {
    if (!e.dataTransfer?.types?.includes('Files')) return;
    e.preventDefault();
    e.stopPropagation();
    if (!isDragging) {
      setIsDragging(true);
    }
  };

  const handleDragLeave = (e: React.DragEvent<HTMLElement>) => {
    e.preventDefault();
    e.stopPropagation();
    if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
      setIsDragging(false);
    }
  };

  const handleDrop = (e: React.DragEvent<HTMLElement>) => {
    if (!e.dataTransfer?.files?.length) {
      setIsDragging(false);
      return;
    }
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);
    void ingestFiles(e.dataTransfer.files);
  };

  const handleUpdateItem = useCallback(
    (
      id: string,
      patch: Partial<Pick<MoodboardItem, 'fit' | 'scale' | 'posX' | 'posY' | 'span'>> & {
        customAspect?: number | null;
      }
    ) => {
      setItems((prev) => {
        const next = updateMoodboardItem(prev, id, patch);
        const saved = saveMoodboardItems(next);
        if (!saved.ok) {
          showStorageError(saved.error ?? 'STORAGE FULL');
          return prev;
        }
        setStorageError(null);
        return next;
      });
    },
    [showStorageError]
  );

  // Global pointer handlers for free-ratio corner resize (board & modal) and crop frame pan
  useEffect(() => {
    const handlePointerMove = (e: PointerEvent) => {
      const rz = tileResizeRef.current;
      if (rz) {
        const nextW = Math.max(80, rz.origW + (e.clientX - rz.startX));
        const nextH = Math.max(60, rz.origH + (e.clientY - rz.startY));
        const nextAspect = clampCustomAspect(nextW / nextH);
        const baseColW = rz.origSpan === 2 ? rz.origW * 0.5 : rz.origW;
        const nextSpan: 1 | 2 = nextW > baseColW * 1.45 ? 2 : 1;
        setItems((prev) =>
          updateMoodboardItem(prev, rz.id, {
            customAspect: nextAspect,
            span: nextSpan,
          })
        );
      }

      const pan = framePanRef.current;
      if (pan) {
        const dx = e.clientX - pan.startX;
        const dy = e.clientY - pan.startY;
        const nextX = Math.max(0, Math.min(100, Math.round(pan.origPosX - dx * 0.35)));
        const nextY = Math.max(0, Math.min(100, Math.round(pan.origPosY - dy * 0.35)));
        setItems((prev) => updateMoodboardItem(prev, pan.id, { posX: nextX, posY: nextY }));
      }
    };

    const handlePointerUp = () => {
      if (tileResizeRef.current || framePanRef.current) {
        tileResizeRef.current = null;
        framePanRef.current = null;
        setResizingTileId(null);
        const saved = saveMoodboardItems(itemsRef.current);
        if (!saved.ok) {
          showStorageError(saved.error ?? 'STORAGE FULL');
        }
      }
    };

    window.addEventListener('pointermove', handlePointerMove);
    window.addEventListener('pointerup', handlePointerUp);
    window.addEventListener('pointercancel', handlePointerUp);
    return () => {
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', handlePointerUp);
      window.removeEventListener('pointercancel', handlePointerUp);
    };
  }, [showStorageError]);

  const handleReorder = useCallback(
    (fromId: string, toId: string) => {
      const next = reorderMoodboardItems(items, fromId, toId);
      const saved = saveMoodboardItems(next);
      if (saved.ok) {
        setItems(next);
      }
    },
    [items]
  );

  const handleRemove = useCallback(
    (id: string) => {
      const next = removeMoodboardItem(items, id);
      const saved = saveMoodboardItems(next);
      if (saved.ok) {
        setItems(next);
        setStorageError(null);
      } else {
        showStorageError(saved.error ?? 'STORAGE FULL');
      }
      if (activeId === id) {
        setActiveId(null);
      }
    },
    [activeId, items, showStorageError]
  );

  return (
    <section
      aria-label="VISUAL DIRECTION"
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
      className="relative w-full max-w-full min-w-0 overflow-hidden transition-colors"
      style={{
        backgroundColor: 'var(--bg-surface)',
        border: `1px solid ${isDragging ? 'var(--ink-primary)' : 'var(--border-hairline)'}`,
      }}
    >
      {/* Hidden file picker */}
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        multiple
        className="hidden"
        onChange={handleFileChange}
      />

      {/* Top-right edge corner + button */}
      <button
        type="button"
        data-testid="visual-direction-add-btn"
        onClick={openFilePicker}
        disabled={isProcessing}
        aria-label="Add visual direction reference"
        title="Add"
        className="absolute top-0 right-0 z-10 w-8 h-8 flex items-center justify-center font-mono text-sm leading-none transition-colors cursor-pointer disabled:opacity-50"
        style={{
          backgroundColor: 'var(--bg-elevated)',
          color: 'var(--ink-primary)',
          borderLeft: '1px solid var(--border-hairline)',
          borderBottom: '1px solid var(--border-hairline)',
        }}
      >
        {isProcessing ? '·' : '+'}
      </button>

      {/* Header bar */}
      <div
        className="flex items-center justify-between gap-2 min-w-0 px-3 py-2 pr-10"
        style={{ borderBottom: '1px solid var(--border-hairline)' }}
      >
        <div className="flex items-center gap-2 min-w-0">
          <h3
            className="font-mono text-[11px] font-semibold tracking-[0.14em] uppercase truncate"
            style={{ color: 'var(--ink-primary)' }}
          >
            VISUAL DIRECTION
          </h3>
          <span
            className="font-mono text-[10px] tracking-[0.1em] uppercase px-1.5 py-0.5 tabular-nums shrink-0"
            style={{
              backgroundColor: 'var(--bg-elevated)',
              color: 'var(--ink-muted)',
              border: '1px solid var(--border-hairline)',
            }}
          >
            {items.length} REFS
          </span>
        </div>

        {storageError && (
          <button
            type="button"
            role="status"
            onClick={() => setStorageError(null)}
            className="font-mono text-[10px] tracking-[0.1em] uppercase px-1.5 py-0.5 shrink-0 cursor-pointer"
            style={{
              backgroundColor: 'var(--bg-elevated)',
              color: 'var(--status-err)',
              border: '1px solid var(--border-elevated)',
            }}
          >
            {storageError}
          </button>
        )}
      </div>

      {/* Body: Empty Drop/Tap Target OR Responsive Grid */}
      <div className="p-3" style={{ backgroundColor: 'var(--bg-canvas)' }}>
        {items.length === 0 ? (
          <button
            type="button"
            onClick={openFilePicker}
            className="w-full min-h-[112px] flex items-center justify-center transition-colors cursor-pointer"
            style={{
              backgroundColor: isDragging ? 'var(--bg-elevated)' : 'var(--bg-surface)',
              border: `1px dashed ${isDragging ? 'var(--ink-primary)' : 'var(--border-elevated)'}`,
              color: isDragging ? 'var(--ink-primary)' : 'var(--ink-muted)',
            }}
          >
            <span className="font-mono text-[11px] tracking-[0.16em] uppercase">
              DROP OR TAP
            </span>
          </button>
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2.5 items-start">
            {items.map((item) => {
              const fit = item.fit ?? 'cover';
              const scale = item.scale ?? 1;
              const posX = item.posX ?? 50;
              const posY = item.posY ?? 50;
              const effectiveAspect = getEffectiveAspect(item);
              const spanClass = item.span === 2 ? 'col-span-2' : '';
              return (
                <div
                  key={item.id}
                  draggable={resizingTileId !== item.id}
                  onDragStart={(e) => {
                    if (resizingTileId === item.id) {
                      e.preventDefault();
                      return;
                    }
                    setDragTileId(item.id);
                  }}
                  onDragOver={(e) => {
                    if (dragTileId && dragTileId !== item.id) e.preventDefault();
                  }}
                  onDrop={(e) => {
                    if (dragTileId && dragTileId !== item.id) {
                      e.preventDefault();
                      e.stopPropagation();
                      handleReorder(dragTileId, item.id);
                    }
                    setDragTileId(null);
                  }}
                  onDragEnd={() => setDragTileId(null)}
                  className={`group relative w-full min-w-0 overflow-hidden ${spanClass} ${
                    dragTileId === item.id ? 'opacity-50' : ''
                  }`}
                  style={{
                    aspectRatio: String(effectiveAspect),
                    backgroundColor: 'var(--bg-elevated)',
                    border: `1px solid ${
                      resizingTileId === item.id ? 'var(--ink-primary)' : 'var(--border-hairline)'
                    }`,
                  }}
                >
                  <button
                    type="button"
                    onClick={() => setActiveId(item.id)}
                    aria-label={item.name ? `Adjust ${item.name}` : 'Adjust image'}
                    className="block w-full h-full p-0 m-0 cursor-pointer focus:outline-none overflow-hidden"
                  >
                    <img
                      src={item.dataUrl}
                      alt={item.name ?? 'REF'}
                      loading="lazy"
                      className={`w-full h-full block transition-transform duration-150 ${
                        fit === 'contain' ? 'object-contain' : 'object-cover'
                      }`}
                      style={{
                        objectPosition: `${posX}% ${posY}%`,
                        transform: scale !== 1 ? `scale(${scale})` : undefined,
                        transformOrigin: `${posX}% ${posY}%`,
                      }}
                    />
                  </button>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      handleRemove(item.id);
                    }}
                    aria-label="Remove"
                    title="Remove"
                    className="absolute top-1 right-1 w-6 h-6 flex items-center justify-center font-mono text-xs leading-none opacity-85 sm:opacity-0 sm:group-hover:opacity-100 focus-visible:opacity-100 transition-opacity cursor-pointer"
                    style={{
                      backgroundColor: isPaper ? 'rgba(255,255,255,0.9)' : 'rgba(9,9,11,0.82)',
                      color: 'var(--ink-primary)',
                      border: '1px solid var(--border-elevated)',
                    }}
                  >
                    ×
                  </button>
                  <div
                    role="slider"
                    aria-label="Resize ratio"
                    aria-valuemin={MIN_CUSTOM_ASPECT}
                    aria-valuemax={MAX_CUSTOM_ASPECT}
                    aria-valuenow={effectiveAspect}
                    data-testid={`tile-resize-${item.id}`}
                    title="Drag corner to freely adjust ratio & size"
                    onClick={(e) => e.stopPropagation()}
                    onPointerDown={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      const tileEl = e.currentTarget.parentElement;
                      const rect = tileEl?.getBoundingClientRect();
                      if (!rect || rect.width <= 0 || rect.height <= 0) return;
                      setResizingTileId(item.id);
                      tileResizeRef.current = {
                        id: item.id,
                        startX: e.clientX,
                        startY: e.clientY,
                        origW: rect.width,
                        origH: rect.height,
                        origSpan: item.span === 2 ? 2 : 1,
                      };
                    }}
                    style={{
                      touchAction: 'none',
                      backgroundColor: isPaper ? 'rgba(255,255,255,0.92)' : 'rgba(9,9,11,0.88)',
                      color: 'var(--ink-primary)',
                      borderTop: '1px solid var(--border-elevated)',
                      borderLeft: '1px solid var(--border-elevated)',
                    }}
                    className="absolute bottom-0 right-0 w-5 h-5 flex items-center justify-center font-mono text-[10px] leading-none cursor-nwse-resize opacity-85 sm:opacity-0 sm:group-hover:opacity-100 focus-visible:opacity-100 transition-opacity select-none"
                  >
                    ◢
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Adjust & Preview Modal */}
      {activeItem && (() => {
        const activeFit = activeItem.fit ?? 'cover';
        const activeScale = activeItem.scale ?? 1;
        const activePosX = activeItem.posX ?? 50;
        const activePosY = activeItem.posY ?? 50;
        const activeAspect = getEffectiveAspect(activeItem);
        const nativeAspect = clampCustomAspect(activeItem.width / activeItem.height);

        return (
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Adjust Visual Direction Reference"
            onClick={(e) => {
              if (e.target === e.currentTarget) {
                setActiveId(null);
              }
            }}
            className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6"
            style={{
              backgroundColor: isPaper ? 'rgba(26, 25, 23, 0.72)' : 'rgba(9, 9, 11, 0.88)',
            }}
          >
            <div
              className="relative flex flex-col w-full max-w-4xl max-h-[92vh] overflow-hidden"
              style={{
                backgroundColor: 'var(--bg-surface)',
                border: '1px solid var(--border-elevated)',
              }}
            >
              {/* Top action bar with prominent ← Back & Done */}
              <div
                className="flex items-center justify-between gap-2 px-3 py-2 shrink-0"
                style={{ borderBottom: '1px solid var(--border-hairline)' }}
              >
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    data-testid="visual-direction-back-btn"
                    onClick={() => setActiveId(null)}
                    className="font-mono text-[10px] font-bold tracking-[0.14em] uppercase px-2.5 py-1 cursor-pointer"
                    style={{
                      backgroundColor: isPaper ? '#18181B' : '#FAFAFA',
                      color: isPaper ? '#FAFAFA' : '#09090B',
                      border: '1px solid var(--border-elevated)',
                    }}
                  >
                    ← Back
                  </button>
                  <span
                    className="font-mono text-[10px] tracking-[0.12em] uppercase tabular-nums hidden sm:inline"
                    style={{ color: mutedInk }}
                  >
                    {activeAspect.toFixed(2)}:1 · {activeFit.toUpperCase()} · {activeScale.toFixed(1)}x
                  </span>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => handleRemove(activeItem.id)}
                    className="font-mono text-[10px] tracking-[0.14em] uppercase px-2.5 py-1 cursor-pointer"
                    style={{
                      backgroundColor: 'var(--bg-elevated)',
                      color: 'var(--status-err)',
                      border: '1px solid var(--border-hairline)',
                    }}
                  >
                    Remove
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveId(null)}
                    className="font-mono text-[10px] tracking-[0.14em] uppercase px-2.5 py-1 cursor-pointer"
                    style={{
                      backgroundColor: 'var(--bg-elevated)',
                      color: 'var(--ink-primary)',
                      border: '1px solid var(--border-hairline)',
                    }}
                  >
                    Done
                  </button>
                </div>
              </div>

              {/* Free Aspect Ratio & Crop Adjustment Bar */}
              <div
                className="flex flex-wrap items-center gap-2 px-3 py-2 font-mono text-[10px] shrink-0"
                style={{
                  backgroundColor: 'var(--bg-elevated)',
                  borderBottom: '1px solid var(--border-hairline)',
                }}
              >
                <label className="flex items-center gap-1.5">
                  <span style={{ color: mutedInk }}>RATIO</span>
                  <input
                    type="range"
                    data-testid="visual-direction-ratio-slider"
                    min={MIN_CUSTOM_ASPECT}
                    max={MAX_CUSTOM_ASPECT}
                    step={0.02}
                    value={activeAspect}
                    onChange={(e) =>
                      handleUpdateItem(activeItem.id, {
                        customAspect: parseFloat(e.target.value),
                      })
                    }
                    className="w-24 accent-current cursor-pointer"
                  />
                  <span className="tabular-nums w-11">{activeAspect.toFixed(2)}</span>
                </label>

                <button
                  type="button"
                  onClick={() =>
                    handleUpdateItem(activeItem.id, { customAspect: nativeAspect })
                  }
                  className="px-2 py-1 border uppercase cursor-pointer"
                  style={{
                    backgroundColor: 'var(--bg-surface)',
                    color: 'var(--ink-primary)',
                    borderColor: 'var(--border-elevated)',
                  }}
                >
                  NATIVE
                </button>
                <button
                  type="button"
                  onClick={() => handleUpdateItem(activeItem.id, { customAspect: 1 })}
                  className="px-2 py-1 border uppercase cursor-pointer"
                  style={{
                    backgroundColor: 'var(--bg-surface)',
                    color: 'var(--ink-primary)',
                    borderColor: 'var(--border-elevated)',
                  }}
                >
                  1:1
                </button>
                <button
                  type="button"
                  onClick={() => handleUpdateItem(activeItem.id, { customAspect: 1.78 })}
                  className="px-2 py-1 border uppercase cursor-pointer"
                  style={{
                    backgroundColor: 'var(--bg-surface)',
                    color: 'var(--ink-primary)',
                    borderColor: 'var(--border-elevated)',
                  }}
                >
                  16:9
                </button>

                <button
                  type="button"
                  onClick={() =>
                    handleUpdateItem(activeItem.id, { span: activeItem.span === 2 ? 1 : 2 })
                  }
                  className="px-2 py-1 border uppercase cursor-pointer"
                  style={{
                    backgroundColor:
                      activeItem.span === 2 ? (isPaper ? '#18181B' : '#FAFAFA') : 'var(--bg-surface)',
                    color:
                      activeItem.span === 2 ? (isPaper ? '#FAFAFA' : '#09090B') : 'var(--ink-primary)',
                    borderColor: 'var(--border-elevated)',
                  }}
                >
                  {activeItem.span === 2 ? '2X WIDE' : '1X TILE'}
                </button>

                <button
                  type="button"
                  onClick={() =>
                    handleUpdateItem(activeItem.id, {
                      fit: activeFit === 'cover' ? 'contain' : 'cover',
                    })
                  }
                  className="px-2 py-1 border uppercase cursor-pointer"
                  style={{
                    backgroundColor: 'var(--bg-surface)',
                    color: 'var(--ink-primary)',
                    borderColor: 'var(--border-elevated)',
                  }}
                >
                  {activeFit.toUpperCase()}
                </button>

                <label className="flex items-center gap-1">
                  <span style={{ color: mutedInk }}>ZOOM</span>
                  <input
                    type="range"
                    min={1}
                    max={2.5}
                    step={0.1}
                    value={activeScale}
                    onChange={(e) =>
                      handleUpdateItem(activeItem.id, { scale: parseFloat(e.target.value) })
                    }
                    className="w-16 accent-current cursor-pointer"
                  />
                </label>
                <label className="flex items-center gap-1">
                  <span style={{ color: mutedInk }}>X</span>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    step={2}
                    value={activePosX}
                    onChange={(e) =>
                      handleUpdateItem(activeItem.id, { posX: parseInt(e.target.value, 10) })
                    }
                    className="w-14 accent-current cursor-pointer"
                  />
                </label>
                <label className="flex items-center gap-1">
                  <span style={{ color: mutedInk }}>Y</span>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    step={2}
                    value={activePosY}
                    onChange={(e) =>
                      handleUpdateItem(activeItem.id, { posY: parseInt(e.target.value, 10) })
                    }
                    className="w-14 accent-current cursor-pointer"
                  />
                </label>

                <button
                  type="button"
                  onClick={() =>
                    handleUpdateItem(activeItem.id, {
                      fit: 'cover',
                      scale: 1,
                      posX: 50,
                      posY: 50,
                      span: 1,
                      customAspect: null,
                    })
                  }
                  className="px-2 py-1 border uppercase cursor-pointer ml-auto"
                  style={{
                    backgroundColor: 'var(--bg-surface)',
                    color: mutedInk,
                    borderColor: 'var(--border-hairline)',
                  }}
                >
                  RESET
                </button>
              </div>

              {/* Live Framed Preview matching exact chosen ratio, zoom & pan */}
              <div
                className="flex-1 min-h-[260px] flex items-center justify-center overflow-auto p-4"
                style={{ backgroundColor: 'var(--bg-canvas)' }}
              >
                <div
                  data-testid="visual-direction-live-frame"
                  onPointerDown={(e) => {
                    if (e.button !== 0 && e.pointerType === 'mouse') return;
                    e.preventDefault();
                    framePanRef.current = {
                      id: activeItem.id,
                      startX: e.clientX,
                      startY: e.clientY,
                      origPosX: activePosX,
                      origPosY: activePosY,
                    };
                  }}
                  style={{
                    aspectRatio: String(activeAspect),
                    width: activeAspect >= 1 ? 'min(100%, 640px)' : undefined,
                    height: activeAspect < 1 ? 'min(62vh, 520px)' : undefined,
                    maxWidth: '100%',
                    maxHeight: '62vh',
                    touchAction: 'none',
                    backgroundColor: 'var(--bg-elevated)',
                    border: '1px solid var(--border-elevated)',
                  }}
                  className="relative overflow-hidden cursor-move select-none"
                >
                  <img
                    src={activeItem.dataUrl}
                    alt={activeItem.name ?? 'REF'}
                    draggable={false}
                    className={`w-full h-full block pointer-events-none ${
                      activeFit === 'contain' ? 'object-contain' : 'object-cover'
                    }`}
                    style={{
                      objectPosition: `${activePosX}% ${activePosY}%`,
                      transform: activeScale !== 1 ? `scale(${activeScale})` : undefined,
                      transformOrigin: `${activePosX}% ${activePosY}%`,
                    }}
                  />
                  <div
                    role="slider"
                    aria-label="Drag corner to freely adjust aspect ratio"
                    aria-valuemin={MIN_CUSTOM_ASPECT}
                    aria-valuemax={MAX_CUSTOM_ASPECT}
                    aria-valuenow={activeAspect}
                    data-testid="modal-frame-resize"
                    title="Drag to freely adjust ratio"
                    onPointerDown={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      const frameEl = e.currentTarget.parentElement;
                      const rect = frameEl?.getBoundingClientRect();
                      if (!rect || rect.width <= 0 || rect.height <= 0) return;
                      tileResizeRef.current = {
                        id: activeItem.id,
                        startX: e.clientX,
                        startY: e.clientY,
                        origW: rect.width,
                        origH: rect.height,
                        origSpan: activeItem.span === 2 ? 2 : 1,
                      };
                    }}
                    style={{
                      touchAction: 'none',
                      backgroundColor: isPaper ? '#18181B' : '#FAFAFA',
                      color: isPaper ? '#FAFAFA' : '#09090B',
                    }}
                    className="absolute bottom-0 right-0 w-6 h-6 flex items-center justify-center font-mono text-xs cursor-nwse-resize"
                  >
                    ◢
                  </div>
                </div>
              </div>
            </div>
          </div>
        );
      })()}
    </section>
  );
};
