import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';

export const MOODBOARD_STORAGE_KEY = 'FLUX_VISUAL_DIRECTION_V1';
export const MAX_IMAGE_DIMENSION = 960;
export const JPEG_QUALITY_PRIMARY = 0.78;
export const JPEG_QUALITY_FALLBACK = 0.55;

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
  patch: Partial<Pick<MoodboardItem, 'fit' | 'scale' | 'posX' | 'posY' | 'span'>>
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
    return {
      ...item,
      fit: patch.fit ?? item.fit ?? 'cover',
      scale: nextScale,
      posX: nextPosX,
      posY: nextPosY,
      span: patch.span ?? item.span ?? 1,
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
  const [items, setItems] = useState<MoodboardItem[]>(() => loadMoodboardItems());
  const [isDragging, setIsDragging] = useState(false);
  const [isProcessing, setIsProcessing] = useState(false);
  const [storageError, setStorageError] = useState<string | null>(null);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [isZoomed, setIsZoomed] = useState(false);
  const [dragTileId, setDragTileId] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const errorTimerRef = useRef<number | null>(null);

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
    if (!activeItem) {
      setIsZoomed(false);
      return;
    }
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
    (id: string, patch: Partial<Pick<MoodboardItem, 'fit' | 'scale' | 'posX' | 'posY' | 'span'>>) => {
      const next = updateMoodboardItem(items, id, patch);
      const saved = saveMoodboardItems(next);
      if (saved.ok) {
        setItems(next);
        setStorageError(null);
      } else {
        showStorageError(saved.error ?? 'STORAGE FULL');
      }
    },
    [items, showStorageError]
  );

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
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2.5">
            {items.map((item) => {
              const fit = item.fit ?? 'cover';
              const scale = item.scale ?? 1;
              const posX = item.posX ?? 50;
              const posY = item.posY ?? 50;
              const spanClass = item.span === 2 ? 'col-span-2 aspect-[16/9]' : 'aspect-[4/3]';
              return (
                <div
                  key={item.id}
                  draggable
                  onDragStart={() => setDragTileId(item.id)}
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
                    backgroundColor: 'var(--bg-elevated)',
                    border: '1px solid var(--border-hairline)',
                  }}
                >
                  <button
                    type="button"
                    onClick={() => setActiveId(item.id)}
                    aria-label={item.name ? `Adjust ${item.name}` : 'Adjust'}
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
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Fullscreen Lightbox Modal */}
      {activeItem && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="View"
          onClick={(e) => {
            if (e.target === e.currentTarget) {
              setActiveId(null);
            }
          }}
          className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6"
          style={{
            backgroundColor: isPaper ? 'rgba(26, 25, 23, 0.72)' : 'rgba(9, 9, 11, 0.86)',
          }}
        >
          <div
            className="relative flex flex-col w-full max-w-4xl max-h-[90vh] overflow-hidden"
            style={{
              backgroundColor: 'var(--bg-surface)',
              border: '1px solid var(--border-elevated)',
            }}
          >
            {/* Top action bar */}
            <div
              className="flex items-center justify-between gap-2 px-3 py-2"
              style={{ borderBottom: '1px solid var(--border-hairline)' }}
            >
              <button
                type="button"
                onClick={() => setIsZoomed((z) => !z)}
                className="font-mono text-[10px] tracking-[0.14em] uppercase px-2 py-1 cursor-pointer"
                style={{
                  backgroundColor: isZoomed ? 'var(--ink-primary)' : 'var(--bg-elevated)',
                  color: isZoomed ? 'var(--bg-canvas)' : 'var(--ink-primary)',
                  border: '1px solid var(--border-hairline)',
                }}
              >
                View
              </button>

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
                  Close
                </button>
              </div>
            </div>

            {/* Compact Image Adjustment Controls */}
            <div
              className="flex flex-wrap items-center gap-3 px-3 py-2 font-mono text-[10px]"
              style={{
                backgroundColor: 'var(--bg-elevated)',
                borderBottom: '1px solid var(--border-hairline)',
              }}
            >
              <button
                type="button"
                onClick={() =>
                  handleUpdateItem(activeItem.id, {
                    fit: (activeItem.fit ?? 'cover') === 'cover' ? 'contain' : 'cover',
                  })
                }
                className="px-2 py-1 border uppercase cursor-pointer"
                style={{
                  backgroundColor: 'var(--bg-surface)',
                  color: 'var(--ink-primary)',
                  borderColor: 'var(--border-elevated)',
                }}
              >
                {(activeItem.fit ?? 'cover').toUpperCase()}
              </button>
              <button
                type="button"
                onClick={() =>
                  handleUpdateItem(activeItem.id, { span: activeItem.span === 2 ? 1 : 2 })
                }
                className="px-2 py-1 border uppercase cursor-pointer"
                style={{
                  backgroundColor: activeItem.span === 2 ? 'var(--accent)' : 'var(--bg-surface)',
                  color: activeItem.span === 2 ? 'var(--accent-fg)' : 'var(--ink-primary)',
                  borderColor: 'var(--border-elevated)',
                }}
              >
                {activeItem.span === 2 ? '2X WIDE' : '1X TILE'}
              </button>
              <label className="flex items-center gap-1.5">
                <span style={{ color: 'var(--ink-muted)' }}>ZOOM</span>
                <input
                  type="range"
                  min={1}
                  max={2.5}
                  step={0.1}
                  value={activeItem.scale ?? 1}
                  onChange={(e) =>
                    handleUpdateItem(activeItem.id, { scale: parseFloat(e.target.value) })
                  }
                  className="w-16 accent-current cursor-pointer"
                />
              </label>
              <label className="flex items-center gap-1.5">
                <span style={{ color: 'var(--ink-muted)' }}>X</span>
                <input
                  type="range"
                  min={0}
                  max={100}
                  step={5}
                  value={activeItem.posX ?? 50}
                  onChange={(e) =>
                    handleUpdateItem(activeItem.id, { posX: parseInt(e.target.value, 10) })
                  }
                  className="w-14 accent-current cursor-pointer"
                />
              </label>
              <label className="flex items-center gap-1.5">
                <span style={{ color: 'var(--ink-muted)' }}>Y</span>
                <input
                  type="range"
                  min={0}
                  max={100}
                  step={5}
                  value={activeItem.posY ?? 50}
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
                  })
                }
                className="px-2 py-1 border uppercase cursor-pointer ml-auto"
                style={{
                  backgroundColor: 'var(--bg-surface)',
                  color: 'var(--ink-muted)',
                  borderColor: 'var(--border-hairline)',
                }}
              >
                RESET
              </button>
            </div>

            {/* Image viewport */}
            <div
              className="flex-1 min-h-0 flex items-center justify-center overflow-auto p-3"
              style={{ backgroundColor: 'var(--bg-canvas)' }}
            >
              <img
                src={activeItem.dataUrl}
                alt={activeItem.name ?? 'REF'}
                onClick={() => setIsZoomed((z) => !z)}
                className={
                  isZoomed
                    ? 'max-w-none max-h-none cursor-zoom-out'
                    : 'max-w-full max-h-[75vh] object-contain cursor-zoom-in'
                }
              />
            </div>
          </div>
        </div>
      )}
    </section>
  );
};
