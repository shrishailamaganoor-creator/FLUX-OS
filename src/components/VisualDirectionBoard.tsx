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
      items.push({
        id: record.id,
        dataUrl: record.dataUrl,
        ...(name ? { name } : {}),
        width,
        height,
        addedAt,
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
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);
    void ingestFiles(e.dataTransfer?.files);
  };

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
            {items.map((item) => (
              <div
                key={item.id}
                className="group relative aspect-[4/3] w-full min-w-0 overflow-hidden"
                style={{
                  backgroundColor: 'var(--bg-elevated)',
                  border: '1px solid var(--border-hairline)',
                }}
              >
                <button
                  type="button"
                  onClick={() => setActiveId(item.id)}
                  aria-label={item.name ? `View ${item.name}` : 'View'}
                  className="block w-full h-full p-0 m-0 cursor-pointer focus:outline-none"
                >
                  <img
                    src={item.dataUrl}
                    alt={item.name ?? 'REF'}
                    loading="lazy"
                    className="w-full h-full object-cover block transition-transform duration-150 group-hover:scale-[1.02]"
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
            ))}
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
