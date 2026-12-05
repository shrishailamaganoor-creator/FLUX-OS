import React, { useCallback, useEffect, useRef, useState } from 'react';

export const INNOVATION_DRAFT_KEY = 'FLUX_INNOVATION_DRAFT_V1';
export const PAD_BASE_WIDTH = 960;
export const PAD_BASE_HEIGHT = 480;
export const PAD_BG_HEX = '#111113';
export const MAX_UNDO_STEPS = 25;

export type DiagramTool = 'pen' | 'box' | 'arrow' | 'text' | 'pan';
export type StrokeWidthOption = 1 | 2 | 4;

export interface InnovationDraft {
  title: string;
  tag: string;
  notes: string;
  sketchDataUrl?: string;
}

export interface PendingConceptFile {
  id: string;
  name: string;
  size: number;
  type: string;
  category: string;
  ext: string;
  dataUrl: string;
}

export interface InnovationWorkspaceProps {
  ideaTitle: string;
  setIdeaTitle: (value: string) => void;
  ideaTag: string;
  setIdeaTag: (value: string) => void;
  ideaNotes: string;
  setIdeaNotes: (value: string | ((prev: string) => string)) => void;
  pendingFiles: PendingConceptFile[];
  setPendingFiles: React.Dispatch<React.SetStateAction<PendingConceptFile[]>>;
  isDraggingOver: boolean;
  setIsDraggingOver: (dragging: boolean) => void;
  onDropFiles: (e: React.DragEvent<HTMLDivElement>) => void;
  onUploadFiles: (e: React.ChangeEvent<HTMLInputElement>) => void;
  onSaveConcept: (sketchDataUrl: string | null) => Promise<void> | void;
  classifyAttachmentFile: (
    name: string,
    type: string
  ) => { category: string; color: string; ext: string };
  formatAttachmentBytes: (bytes: number) => string;
  notify: (msg: string, type?: 'ok' | 'err') => void;
}

export const TEMPLATE_SECTIONS: Record<'problem' | 'architecture' | 'mvp', string> = {
  problem: '## Problem\n- ',
  architecture: '## Architecture\n- ',
  mvp: '## MVP Scope\n- ',
};

export function appendTemplateSection(
  currentNotes: string,
  section: keyof typeof TEMPLATE_SECTIONS
): string {
  const snippet = TEMPLATE_SECTIONS[section];
  const trimmedEnd = currentNotes.replace(/\s+$/, '');
  if (!trimmedEnd) return snippet;
  return `${trimmedEnd}\n\n${snippet}`;
}

export function loadInnovationDraft(
  storage?: Pick<Storage, 'getItem'> | null
): InnovationDraft | null {
  const target = storage ?? (typeof window !== 'undefined' ? window.localStorage : null);
  if (!target) return null;
  try {
    const raw = target.getItem(INNOVATION_DRAFT_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<InnovationDraft>;
    if (!parsed || typeof parsed !== 'object') return null;
    return {
      title: typeof parsed.title === 'string' ? parsed.title : '',
      tag: typeof parsed.tag === 'string' && parsed.tag ? parsed.tag : 'Architecture',
      notes: typeof parsed.notes === 'string' ? parsed.notes : '',
      ...(typeof parsed.sketchDataUrl === 'string' && parsed.sketchDataUrl.startsWith('data:image/')
        ? { sketchDataUrl: parsed.sketchDataUrl }
        : {}),
    };
  } catch {
    return null;
  }
}

export function saveInnovationDraft(
  draft: InnovationDraft,
  storage?: Pick<Storage, 'setItem'> | null
): boolean {
  const target = storage ?? (typeof window !== 'undefined' ? window.localStorage : null);
  if (!target) return false;
  try {
    target.setItem(INNOVATION_DRAFT_KEY, JSON.stringify(draft));
    return true;
  } catch {
    // Retry without sketch image if storage quota is tight
    try {
      target.setItem(
        INNOVATION_DRAFT_KEY,
        JSON.stringify({ title: draft.title, tag: draft.tag, notes: draft.notes })
      );
      return true;
    } catch {
      return false;
    }
  }
}

export function clearInnovationDraft(
  storage?: Pick<Storage, 'removeItem'> | null
): void {
  const target = storage ?? (typeof window !== 'undefined' ? window.localStorage : null);
  if (!target) return;
  try {
    target.removeItem(INNOVATION_DRAFT_KEY);
  } catch {
    // Ignore
  }
}

export function clampPadZoom(zoom: number): number {
  if (!Number.isFinite(zoom)) return 1;
  return Math.max(0.6, Math.min(2.5, +zoom.toFixed(2)));
}

export function drawArrowOnContext(
  ctx: CanvasRenderingContext2D,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  color: string,
  width: number
): void {
  const angle = Math.atan2(y2 - y1, x2 - x1);
  const headLen = Math.max(10, width * 4.5);

  ctx.save();
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineWidth = width;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.lineTo(x2, y2);
  ctx.stroke();

  ctx.beginPath();
  ctx.moveTo(x2, y2);
  ctx.lineTo(
    x2 - headLen * Math.cos(angle - Math.PI / 6),
    y2 - headLen * Math.sin(angle - Math.PI / 6)
  );
  ctx.lineTo(
    x2 - headLen * Math.cos(angle + Math.PI / 6),
    y2 - headLen * Math.sin(angle + Math.PI / 6)
  );
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

const PEN_SWATCHES = [
  { c: '#FAFAFA', label: 'White' },
  { c: '#10B981', label: 'Emerald' },
  { c: '#F59E0B', label: 'Amber' },
  { c: '#F43F5E', label: 'Red' },
  { c: PAD_BG_HEX, label: 'Eraser' },
] as const;

const DIAGRAM_TOOLS: Array<{ id: DiagramTool; label: string; title: string }> = [
  { id: 'pen', label: 'Pen', title: 'Freehand Pen' },
  { id: 'box', label: 'Box', title: 'Rectangle / Box' },
  { id: 'arrow', label: 'Arrow', title: 'Arrow Line' },
  { id: 'text', label: 'Text', title: 'Stamp Text Label' },
  { id: 'pan', label: 'Pan', title: 'Pan Canvas View' },
];

export const InnovationWorkspace: React.FC<InnovationWorkspaceProps> = ({
  ideaTitle,
  setIdeaTitle,
  ideaTag,
  setIdeaTag,
  ideaNotes,
  setIdeaNotes,
  pendingFiles,
  setPendingFiles,
  isDraggingOver,
  setIsDraggingOver,
  onDropFiles,
  onUploadFiles,
  onSaveConcept,
  classifyAttachmentFile,
  formatAttachmentBytes,
  notify,
}) => {
  const [tool, setTool] = useState<DiagramTool>('pen');
  const [penColor, setPenColor] = useState<string>('#FAFAFA');
  const [strokeSize, setStrokeSize] = useState<StrokeWidthOption>(2);
  const [hasSketched, setHasSketched] = useState(false);
  const [isExpanded, setIsExpanded] = useState(false);
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [undoCount, setUndoCount] = useState(0);
  const [shapePreview, setShapePreview] = useState<{
    kind: 'box' | 'arrow';
    x1: number;
    y1: number;
    x2: number;
    y2: number;
  } | null>(null);
  const [textDraft, setTextDraft] = useState<{ x: number; y: number; value: string } | null>(null);

  const backingCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const canvasElRef = useRef<HTMLCanvasElement | null>(null);
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const notesRef = useRef<HTMLTextAreaElement | null>(null);
  const textInputRef = useRef<HTMLInputElement | null>(null);

  const undoStackRef = useRef<string[]>([]);
  const isDrawingRef = useRef(false);
  const dragOriginRef = useRef<{ x: number; y: number; panX: number; panY: number } | null>(null);
  const hasRestoredDraftRef = useRef(false);
  const sketchSnapshotRef = useRef<string | null>(null);

  const getBackingCanvas = useCallback((): HTMLCanvasElement | null => {
    if (typeof document === 'undefined') return null;
    if (!backingCanvasRef.current) {
      const c = document.createElement('canvas');
      c.width = PAD_BASE_WIDTH;
      c.height = PAD_BASE_HEIGHT;
      const ctx = c.getContext('2d');
      if (ctx) {
        ctx.clearRect(0, 0, c.width, c.height);
      }
      backingCanvasRef.current = c;
    }
    return backingCanvasRef.current;
  }, []);

  const syncVisibleCanvas = useCallback(() => {
    const visible = canvasElRef.current;
    const backing = getBackingCanvas();
    if (!visible || !backing) return;
    const vctx = visible.getContext('2d');
    if (!vctx) return;
    vctx.clearRect(0, 0, visible.width, visible.height);
    vctx.drawImage(backing, 0, 0);
  }, [getBackingCanvas]);

  const pushUndoSnapshot = useCallback(() => {
    const backing = getBackingCanvas();
    if (!backing) return;
    try {
      const url = backing.toDataURL('image/png');
      const stack = undoStackRef.current;
      stack.push(url);
      if (stack.length > MAX_UNDO_STEPS) {
        stack.shift();
      }
      setUndoCount(stack.length);
    } catch {
      // Ignore canvas serialization error
    }
  }, [getBackingCanvas]);

  const drawDataUrlToBacking = useCallback(
    (dataUrl: string, resetStack = false) => {
      const backing = getBackingCanvas();
      if (!backing) return;
      const img = new Image();
      img.onload = () => {
        const ctx = backing.getContext('2d');
        if (!ctx) return;
        ctx.clearRect(0, 0, backing.width, backing.height);
        ctx.drawImage(img, 0, 0, backing.width, backing.height);
        sketchSnapshotRef.current = backing.toDataURL('image/png');
        if (resetStack) {
          undoStackRef.current = [];
          setUndoCount(0);
        }
        syncVisibleCanvas();
      };
      img.src = dataUrl;
    },
    [getBackingCanvas, syncVisibleCanvas]
  );

  // Restore saved draft once on initial mount if editor is empty
  useEffect(() => {
    if (hasRestoredDraftRef.current) return;
    hasRestoredDraftRef.current = true;
    const saved = loadInnovationDraft();
    if (!saved) return;
    if (!ideaTitle && saved.title) setIdeaTitle(saved.title);
    if (saved.tag && ideaTag === 'Architecture') setIdeaTag(saved.tag);
    if (!ideaNotes && saved.notes) setIdeaNotes(saved.notes);
    if (saved.sketchDataUrl) {
      setHasSketched(true);
      drawDataUrlToBacking(saved.sketchDataUrl, true);
    }
  }, [drawDataUrlToBacking, ideaNotes, ideaTag, ideaTitle, setIdeaNotes, setIdeaTag, setIdeaTitle]);

  // Re-sync visible canvas bitmap whenever expanded modal mounts/unmounts
  useEffect(() => {
    syncVisibleCanvas();
  }, [isExpanded, syncVisibleCanvas]);

  // Debounced auto-save for notes, title, category tag, and canvas drawing
  useEffect(() => {
    if (!hasRestoredDraftRef.current) return;
    const timer = window.setTimeout(() => {
      if (!ideaTitle.trim() && !ideaNotes.trim() && !hasSketched) {
        clearInnovationDraft();
        return;
      }
      saveInnovationDraft({
        title: ideaTitle,
        tag: ideaTag,
        notes: ideaNotes,
        ...(hasSketched && sketchSnapshotRef.current ? { sketchDataUrl: sketchSnapshotRef.current } : {}),
      });
    }, 350);
    return () => window.clearTimeout(timer);
  }, [ideaTitle, ideaTag, ideaNotes, hasSketched, undoCount]);

  const handleUndo = useCallback(() => {
    const stack = undoStackRef.current;
    if (stack.length === 0) return;
    const prevUrl = stack.pop();
    setUndoCount(stack.length);
    if (!prevUrl) return;
    drawDataUrlToBacking(prevUrl, false);
    if (stack.length === 0) {
      sketchSnapshotRef.current = null;
    }
  }, [drawDataUrlToBacking]);

  const handleClearCanvas = useCallback(() => {
    const backing = getBackingCanvas();
    if (!backing) return;
    pushUndoSnapshot();
    const ctx = backing.getContext('2d');
    if (ctx) {
      ctx.clearRect(0, 0, backing.width, backing.height);
    }
    sketchSnapshotRef.current = null;
    setHasSketched(false);
    setShapePreview(null);
    setTextDraft(null);
    syncVisibleCanvas();
  }, [getBackingCanvas, pushUndoSnapshot, syncVisibleCanvas]);

  // Ctrl+Z Undo & Escape collapse inside Innovation Canvas
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (textDraft) {
          setTextDraft(null);
          return;
        }
        if (isExpanded) {
          setIsExpanded(false);
          return;
        }
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && !e.shiftKey) {
        const active = document.activeElement as HTMLElement | null;
        const tag = active?.tagName?.toLowerCase();
        if (tag === 'input' || tag === 'textarea' || active?.isContentEditable) return;
        if (undoStackRef.current.length > 0) {
          e.preventDefault();
          handleUndo();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleUndo, isExpanded, textDraft]);

  useEffect(() => {
    if (textDraft) {
      window.setTimeout(() => textInputRef.current?.focus(), 0);
    }
  }, [textDraft]);

  const getWorldCoords = (clientX: number, clientY: number): { x: number; y: number } => {
    const canvas = canvasElRef.current;
    if (!canvas) return { x: 0, y: 0 };
    const rect = canvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return { x: 0, y: 0 };
    return {
      x: Math.max(0, Math.min(PAD_BASE_WIDTH, ((clientX - rect.left) * PAD_BASE_WIDTH) / rect.width)),
      y: Math.max(0, Math.min(PAD_BASE_HEIGHT, ((clientY - rect.top) * PAD_BASE_HEIGHT) / rect.height)),
    };
  };

  const commitTextStamp = useCallback(() => {
    if (!textDraft) return;
    const clean = textDraft.value.trim();
    if (clean) {
      const backing = getBackingCanvas();
      const ctx = backing?.getContext('2d');
      if (backing && ctx) {
        pushUndoSnapshot();
        const fontSize = strokeSize === 1 ? 14 : strokeSize === 4 ? 22 : 17;
        ctx.save();
        ctx.font = `600 ${fontSize}px ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace`;
        ctx.fillStyle = penColor === PAD_BG_HEX ? '#FAFAFA' : penColor;
        ctx.textBaseline = 'middle';
        ctx.fillText(clean, textDraft.x, textDraft.y);
        ctx.restore();
        sketchSnapshotRef.current = backing.toDataURL('image/png');
        setHasSketched(true);
        syncVisibleCanvas();
      }
    }
    setTextDraft(null);
  }, [getBackingCanvas, penColor, pushUndoSnapshot, strokeSize, syncVisibleCanvas, textDraft]);

  const handleCanvasPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (e.button === 1 || tool === 'pan') {
      e.preventDefault();
      e.currentTarget.setPointerCapture(e.pointerId);
      dragOriginRef.current = { x: e.clientX, y: e.clientY, panX: pan.x, panY: pan.y };
      return;
    }

    if (e.button !== 0 && e.pointerType === 'mouse') return;
    e.preventDefault();
    const { x, y } = getWorldCoords(e.clientX, e.clientY);

    if (tool === 'text') {
      if (textDraft) commitTextStamp();
      setTextDraft({ x, y, value: '' });
      return;
    }

    const backing = getBackingCanvas();
    const ctx = backing?.getContext('2d');
    if (!backing || !ctx) return;

    e.currentTarget.setPointerCapture(e.pointerId);
    pushUndoSnapshot();
    isDrawingRef.current = true;
    setHasSketched(true);

    if (tool === 'pen') {
      dragOriginRef.current = { x, y, panX: pan.x, panY: pan.y };
      ctx.save();
      if (penColor === PAD_BG_HEX) {
        ctx.globalCompositeOperation = 'destination-out';
        ctx.strokeStyle = 'rgba(0,0,0,1)';
        ctx.lineWidth = Math.max(12, strokeSize * 4);
      } else {
        ctx.strokeStyle = penColor;
        ctx.lineWidth = strokeSize;
      }
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + 0.01, y + 0.01);
      ctx.stroke();
      ctx.restore();
      syncVisibleCanvas();
    } else if (tool === 'box' || tool === 'arrow') {
      dragOriginRef.current = { x, y, panX: pan.x, panY: pan.y };
      setShapePreview({ kind: tool, x1: x, y1: y, x2: x, y2: y });
    }
  };

  const handleCanvasPointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (dragOriginRef.current && (tool === 'pan' || e.buttons === 4)) {
      const dx = e.clientX - dragOriginRef.current.x;
      const dy = e.clientY - dragOriginRef.current.y;
      setPan({
        x: Math.max(-400, Math.min(400, dragOriginRef.current.panX + dx)),
        y: Math.max(-260, Math.min(260, dragOriginRef.current.panY + dy)),
      });
      return;
    }

    if (!isDrawingRef.current) return;
    const { x, y } = getWorldCoords(e.clientX, e.clientY);

    if (tool === 'pen' && dragOriginRef.current) {
      const backing = getBackingCanvas();
      const ctx = backing?.getContext('2d');
      if (!ctx) return;
      ctx.save();
      if (penColor === PAD_BG_HEX) {
        ctx.globalCompositeOperation = 'destination-out';
        ctx.strokeStyle = 'rgba(0,0,0,1)';
        ctx.lineWidth = Math.max(12, strokeSize * 4);
      } else {
        ctx.strokeStyle = penColor;
        ctx.lineWidth = strokeSize;
      }
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.beginPath();
      ctx.moveTo(dragOriginRef.current.x, dragOriginRef.current.y);
      ctx.lineTo(x, y);
      ctx.stroke();
      ctx.restore();
      dragOriginRef.current.x = x;
      dragOriginRef.current.y = y;
      syncVisibleCanvas();
    } else if ((tool === 'box' || tool === 'arrow') && dragOriginRef.current) {
      setShapePreview({
        kind: tool,
        x1: dragOriginRef.current.x,
        y1: dragOriginRef.current.y,
        x2: x,
        y2: y,
      });
    }
  };

  const handleCanvasPointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }

    if (tool === 'pan' || !isDrawingRef.current) {
      dragOriginRef.current = null;
      return;
    }

    const backing = getBackingCanvas();
    const ctx = backing?.getContext('2d');
    if (backing && ctx && shapePreview) {
      const drawColor = penColor === PAD_BG_HEX ? '#FAFAFA' : penColor;
      if (shapePreview.kind === 'box') {
        ctx.save();
        ctx.strokeStyle = drawColor;
        ctx.lineWidth = strokeSize;
        ctx.lineJoin = 'miter';
        const rx = Math.min(shapePreview.x1, shapePreview.x2);
        const ry = Math.min(shapePreview.y1, shapePreview.y2);
        const rw = Math.abs(shapePreview.x2 - shapePreview.x1);
        const rh = Math.abs(shapePreview.y2 - shapePreview.y1);
        ctx.strokeRect(rx, ry, rw, rh);
        ctx.restore();
      } else if (shapePreview.kind === 'arrow') {
        drawArrowOnContext(
          ctx,
          shapePreview.x1,
          shapePreview.y1,
          shapePreview.x2,
          shapePreview.y2,
          drawColor,
          strokeSize
        );
      }
      syncVisibleCanvas();
    }

    if (backing) {
      sketchSnapshotRef.current = backing.toDataURL('image/png');
    }

    isDrawingRef.current = false;
    dragOriginRef.current = null;
    setShapePreview(null);
  };

  const handleSendImageToCanvas = (att: PendingConceptFile) => {
    const backing = getBackingCanvas();
    if (!backing) return;
    const img = new Image();
    img.onload = () => {
      const ctx = backing.getContext('2d');
      if (!ctx) return;
      pushUndoSnapshot();
      const pad = 28;
      const availW = backing.width - pad * 2;
      const availH = backing.height - pad * 2;
      const scale = Math.min(availW / (img.width || 1), availH / (img.height || 1), 1);
      const drawW = Math.max(40, Math.round((img.width || 200) * scale));
      const drawH = Math.max(40, Math.round((img.height || 150) * scale));
      const drawX = Math.round((backing.width - drawW) / 2);
      const drawY = Math.round((backing.height - drawH) / 2);
      ctx.drawImage(img, drawX, drawY, drawW, drawH);
      sketchSnapshotRef.current = backing.toDataURL('image/png');
      setHasSketched(true);
      syncVisibleCanvas();
      notify(`Placed ${att.name} on Wireframe Pad`);
    };
    img.src = att.dataUrl;
  };

  const handleInsertTemplate = (section: keyof typeof TEMPLATE_SECTIONS) => {
    setIdeaNotes((prev) => appendTemplateSection(prev, section));
    window.setTimeout(() => {
      const el = notesRef.current;
      if (el) {
        el.focus();
        el.setSelectionRange(el.value.length, el.value.length);
      }
    }, 0);
  };

  const handleCommitConcept = async () => {
    let exportedSketch: string | null = null;
    if (hasSketched) {
      const backing = getBackingCanvas();
      if (backing) {
        const exportCanvas = document.createElement('canvas');
        exportCanvas.width = backing.width;
        exportCanvas.height = backing.height;
        const ectx = exportCanvas.getContext('2d');
        if (ectx) {
          ectx.fillStyle = PAD_BG_HEX;
          ectx.fillRect(0, 0, exportCanvas.width, exportCanvas.height);
          // Subtle dot grid on exported sketch image
          ectx.fillStyle = 'rgba(255,255,255,0.12)';
          for (let gx = 16; gx < exportCanvas.width; gx += 24) {
            for (let gy = 16; gy < exportCanvas.height; gy += 24) {
              ectx.fillRect(gx, gy, 1.2, 1.2);
            }
          }
          ectx.drawImage(backing, 0, 0);
          exportedSketch = exportCanvas.toDataURL('image/png');
        }
      }
    }

    await onSaveConcept(exportedSketch);
    clearInnovationDraft();
    const backing = getBackingCanvas();
    const ctx = backing?.getContext('2d');
    if (backing && ctx) {
      ctx.clearRect(0, 0, backing.width, backing.height);
    }
    undoStackRef.current = [];
    setUndoCount(0);
    sketchSnapshotRef.current = null;
    setHasSketched(false);
    setZoom(1);
    setPan({ x: 0, y: 0 });
    syncVisibleCanvas();
  };

  const activeStrokeColor = penColor === PAD_BG_HEX ? '#FAFAFA' : penColor;

  const renderWireframePad = (expandedModal: boolean) => (
    <div
      className={
        expandedModal
          ? 'fixed inset-2 sm:inset-6 z-50 arch-panel rounded-xl p-3 sm:p-5 flex flex-col gap-3 max-w-full max-h-[94vh] overflow-hidden shadow-2xl'
          : 'lg:col-span-6 arch-panel rounded-xl p-4 sm:p-5 space-y-3 min-w-0 max-w-full overflow-hidden flex flex-col'
      }
    >
      {/* Header + Expand/Collapse */}
      <div className="flex flex-wrap items-center justify-between gap-2 min-w-0">
        <span className="font-mono text-[11px] uppercase tracking-wider" style={{ color: 'var(--ink-muted)' }}>
          02 // WIREFRAME PAD
        </span>

        <div className="flex flex-wrap items-center gap-1.5">
          {/* Pan & Zoom Controls */}
          <div
            className="inline-flex items-center border rounded px-1 py-0.5 gap-1 font-mono text-[10px]"
            style={{ borderColor: 'var(--border-hairline)', backgroundColor: 'var(--bg-elevated)' }}
          >
            <button
              type="button"
              onClick={() => setZoom((z) => clampPadZoom(z - 0.2))}
              className="px-1 hover:opacity-75 cursor-pointer"
              title="Zoom out"
            >
              −
            </button>
            <span className="tabular-nums w-10 text-center">{Math.round(zoom * 100)}%</span>
            <button
              type="button"
              onClick={() => setZoom((z) => clampPadZoom(z + 0.2))}
              className="px-1 hover:opacity-75 cursor-pointer"
              title="Zoom in"
            >
              +
            </button>
            {(zoom !== 1 || pan.x !== 0 || pan.y !== 0) && (
              <button
                type="button"
                onClick={() => {
                  setZoom(1);
                  setPan({ x: 0, y: 0 });
                }}
                className="px-1 border-l text-[9px] uppercase cursor-pointer"
                style={{ borderColor: 'var(--border-hairline)', color: 'var(--ink-muted)' }}
                title="Reset pan & zoom"
              >
                Fit
              </button>
            )}
          </div>

          <button
            type="button"
            data-testid="wireframe-undo-btn"
            disabled={undoCount === 0}
            onClick={handleUndo}
            title="Undo (Ctrl+Z)"
            className="arch-btn-ghost px-2 py-0.5 rounded text-[10px] font-mono disabled:opacity-40 cursor-pointer"
          >
            Undo ({undoCount})
          </button>
          <button
            type="button"
            onClick={handleClearCanvas}
            className="arch-btn-ghost px-2 py-0.5 rounded text-[10px] font-mono cursor-pointer"
          >
            Clear
          </button>
          <button
            type="button"
            data-testid="wireframe-expand-btn"
            onClick={() => setIsExpanded((v) => !v)}
            title={isExpanded ? 'Collapse Wireframe Pad' : 'Expand Wireframe Pad'}
            aria-label={isExpanded ? 'Collapse Wireframe Pad' : 'Expand Wireframe Pad'}
            className="arch-btn-ghost px-2 py-0.5 rounded text-xs font-mono cursor-pointer border"
            style={{ borderColor: 'var(--border-elevated)' }}
          >
            {isExpanded ? '⤡' : '⤢'}
          </button>
        </div>
      </div>

      {/* Diagramming Tool & Swatch Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 min-w-0">
        <div className="flex flex-wrap items-center gap-1">
          {DIAGRAM_TOOLS.map((item) => (
            <button
              key={item.id}
              type="button"
              data-testid={`wireframe-tool-${item.id}`}
              onClick={() => setTool(item.id)}
              title={item.title}
              className={`px-2 py-0.5 rounded text-[10px] font-mono border cursor-pointer ${
                tool === item.id ? 'arch-btn-primary' : 'arch-btn-ghost'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-1">
          {PEN_SWATCHES.map((pen) => (
            <button
              key={pen.label}
              type="button"
              onClick={() => {
                setPenColor(pen.c);
                if (pen.label === 'Eraser' && (tool === 'box' || tool === 'arrow' || tool === 'text' || tool === 'pan')) {
                  setTool('pen');
                }
              }}
              className={`px-2 py-0.5 rounded text-[10px] font-mono border inline-flex items-center gap-1 cursor-pointer ${
                penColor === pen.c ? 'arch-btn-primary' : 'arch-btn-ghost'
              }`}
            >
              <span
                className="w-2 h-2 rounded-full border inline-block shrink-0"
                style={{
                  backgroundColor: pen.c,
                  borderColor: pen.c === '#FAFAFA' ? '#71717A' : 'rgba(255,255,255,0.35)',
                }}
              />
              <span>{pen.label}</span>
            </button>
          ))}
        </div>

        {/* Stroke Width Toggle */}
        <div
          className="inline-flex items-center rounded border overflow-hidden"
          style={{ borderColor: 'var(--border-hairline)' }}
        >
          {([1, 2, 4] as StrokeWidthOption[]).map((sz) => (
            <button
              key={sz}
              type="button"
              onClick={() => setStrokeSize(sz)}
              className={`px-2 py-0.5 font-mono text-[10px] cursor-pointer ${
                strokeSize === sz ? 'arch-btn-primary' : 'arch-btn-ghost border-0'
              }`}
            >
              {sz}px
            </button>
          ))}
        </div>
      </div>

      {/* Deep Charcoal Dot-Grid Pan & Zoom Canvas Viewport */}
      <div
        ref={viewportRef}
        onWheel={(e) => {
          if (e.ctrlKey || e.metaKey || isExpanded) {
            e.preventDefault();
            const delta = e.deltaY < 0 ? 0.12 : -0.12;
            setZoom((z) => clampPadZoom(z + delta));
          }
        }}
        className={`relative w-full max-w-full overflow-hidden touch-none overscroll-none rounded-lg border ${
          expandedModal ? 'flex-1 min-h-[260px]' : 'h-60 sm:h-64'
        }`}
        style={{
          backgroundColor: PAD_BG_HEX,
          backgroundImage: 'radial-gradient(rgba(255,255,255,0.12) 1px, transparent 1px)',
          backgroundSize: `${Math.round(20 * zoom)}px ${Math.round(20 * zoom)}px`,
          backgroundPosition: `${pan.x}px ${pan.y}px`,
          borderColor: 'var(--border-hairline)',
          touchAction: 'none',
          overscrollBehavior: 'contain',
        }}
      >
        <div
          style={{
            transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`,
            transformOrigin: '0 0',
          }}
          className="relative w-full h-full"
        >
          <canvas
            ref={canvasElRef}
            data-testid="wireframe-pad-canvas"
            width={PAD_BASE_WIDTH}
            height={PAD_BASE_HEIGHT}
            onPointerDown={handleCanvasPointerDown}
            onPointerMove={handleCanvasPointerMove}
            onPointerUp={handleCanvasPointerUp}
            onPointerCancel={handleCanvasPointerUp}
            style={{ touchAction: 'none', overscrollBehavior: 'contain' }}
            className={`w-full h-full block touch-none ${
              tool === 'pan' ? 'cursor-grab active:cursor-grabbing' : tool === 'text' ? 'cursor-text' : 'cursor-crosshair'
            }`}
          />

          {/* Live Vector Shape Preview (Box / Arrow while dragging) */}
          {shapePreview && (
            <svg
              className="absolute inset-0 w-full h-full pointer-events-none"
              viewBox={`0 0 ${PAD_BASE_WIDTH} ${PAD_BASE_HEIGHT}`}
              preserveAspectRatio="none"
            >
              {shapePreview.kind === 'box' ? (
                <rect
                  x={Math.min(shapePreview.x1, shapePreview.x2)}
                  y={Math.min(shapePreview.y1, shapePreview.y2)}
                  width={Math.abs(shapePreview.x2 - shapePreview.x1)}
                  height={Math.abs(shapePreview.y2 - shapePreview.y1)}
                  fill="none"
                  stroke={activeStrokeColor}
                  strokeWidth={strokeSize}
                  strokeDasharray="4 3"
                />
              ) : (
                <line
                  x1={shapePreview.x1}
                  y1={shapePreview.y1}
                  x2={shapePreview.x2}
                  y2={shapePreview.y2}
                  stroke={activeStrokeColor}
                  strokeWidth={strokeSize}
                  strokeDasharray="4 3"
                />
              )}
            </svg>
          )}

          {/* Floating Monospace Text Tool Stamp Input */}
          {textDraft && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                commitTextStamp();
              }}
              style={{
                left: `${(textDraft.x / PAD_BASE_WIDTH) * 100}%`,
                top: `${(textDraft.y / PAD_BASE_HEIGHT) * 100}%`,
              }}
              className="absolute -translate-y-1/2 z-20 flex items-center gap-1"
            >
              <input
                ref={textInputRef}
                type="text"
                value={textDraft.value}
                onChange={(e) => setTextDraft({ ...textDraft, value: e.target.value })}
                onKeyDown={(e) => {
                  if (e.key === 'Escape') {
                    e.stopPropagation();
                    setTextDraft(null);
                  }
                }}
                placeholder="Label..."
                className="px-2 py-0.5 text-xs font-mono rounded border bg-[#18181B] text-white outline-none w-32"
                style={{ borderColor: activeStrokeColor }}
              />
              <button
                type="submit"
                className="px-1.5 py-0.5 text-[10px] font-mono rounded bg-white text-black font-semibold cursor-pointer"
              >
                ✓
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );

  return (
    <>
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 min-w-0 max-w-full">
        {/* LEFT COLUMN: 01 // CONCEPT & FILES */}
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setIsDraggingOver(true);
          }}
          onDragLeave={() => setIsDraggingOver(false)}
          onDrop={onDropFiles}
          className={`lg:col-span-6 arch-panel rounded-xl p-4 sm:p-5 space-y-3.5 min-w-0 max-w-full overflow-hidden transition-colors ${
            isDraggingOver ? 'ring-2 ring-emerald-500/60' : ''
          }`}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-mono text-[11px] uppercase tracking-wider" style={{ color: 'var(--ink-muted)' }}>
              01 // CONCEPT &amp; FILES
            </span>
            <span className="font-mono text-[10px]" style={{ color: 'var(--ink-muted)' }}>
              AUTO-SAVED
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 min-w-0">
            <input
              value={ideaTitle}
              onChange={(e) => setIdeaTitle(e.target.value)}
              placeholder="Concept title..."
              className="sm:col-span-8 min-w-0 arch-input rounded-md px-3 py-2 text-xs"
            />
            <select
              value={ideaTag}
              onChange={(e) => setIdeaTag(e.target.value)}
              className="sm:col-span-4 min-w-0 arch-input rounded-md px-2.5 py-2 text-xs font-mono"
            >
              <option>Architecture</option>
              <option>Startup / Product</option>
              <option>Hardware / IoT</option>
              <option>Algorithm</option>
              <option>UI / Wireframe</option>
              <option>Research / PDF</option>
              <option>Spreadsheet / Model</option>
              <option>Specification Doc</option>
            </select>
          </div>

          {/* Quick-Insert Template Pills */}
          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                { id: 'problem', label: '+ Problem' },
                { id: 'architecture', label: '+ Architecture' },
                { id: 'mvp', label: '+ MVP Scope' },
              ] as const
            ).map((tpl) => (
              <button
                key={tpl.id}
                type="button"
                data-testid={`concept-tpl-${tpl.id}`}
                onClick={() => handleInsertTemplate(tpl.id)}
                className="px-2 py-0.5 rounded font-mono text-[10px] border arch-btn-ghost cursor-pointer"
                style={{ borderColor: 'var(--border-hairline)', color: 'var(--ink-secondary)' }}
              >
                {tpl.label}
              </button>
            ))}
          </div>

          <textarea
            ref={notesRef}
            rows={5}
            value={ideaNotes}
            onChange={(e) => setIdeaNotes(e.target.value)}
            placeholder="Architecture notes or paste files..."
            className="w-full min-w-0 arch-input rounded-md p-3 text-xs leading-relaxed font-mono"
          />

          {/* Universal File Drop & Preview Chips Zone */}
          <div
            className="rounded-lg border border-dashed p-3 min-w-0 max-w-full transition-colors"
            style={{
              borderColor: isDraggingOver ? '#10B981' : 'var(--border-strong)',
              backgroundColor: 'var(--bg-elevated)',
            }}
          >
            <div className="flex flex-wrap items-center justify-between gap-2 min-w-0">
              <span className="font-mono text-[11px] uppercase tracking-wider" style={{ color: 'var(--ink-secondary)' }}>
                DROP OR PASTE FILES
              </span>
              <label className="arch-btn-ghost px-3 py-1.5 rounded-md text-xs font-mono cursor-pointer inline-flex items-center gap-1.5 shrink-0">
                <span>+ Attach</span>
                <input type="file" multiple onChange={onUploadFiles} className="hidden" />
              </label>
            </div>

            {pendingFiles.length > 0 && (
              <div className="mt-3 pt-2.5 border-t space-y-2" style={{ borderColor: 'var(--border-hairline)' }}>
                <div className="flex items-center justify-between">
                  <span className="font-mono text-[10px] uppercase tracking-wider" style={{ color: 'var(--ink-muted)' }}>
                    ATTACHED ({pendingFiles.length})
                  </span>
                  <button
                    type="button"
                    onClick={() => setPendingFiles([])}
                    className="font-mono text-[10px] hover:underline cursor-pointer"
                    style={{ color: 'var(--ink-muted)' }}
                  >
                    Clear all
                  </button>
                </div>
                <div className="flex flex-wrap gap-2 min-w-0">
                  {pendingFiles.map((att) => {
                    const info = classifyAttachmentFile(att.name, att.type);
                    const isImage = info.category === 'IMG';
                    return (
                      <div
                        key={att.id}
                        className="flex items-center gap-2 px-2 py-1.5 rounded-md border text-xs min-w-0 max-w-full"
                        style={{
                          borderColor: 'var(--border-hairline)',
                          backgroundColor: 'var(--bg-surface)',
                        }}
                      >
                        {isImage ? (
                          <img
                            src={att.dataUrl}
                            alt={att.name}
                            className="w-8 h-8 rounded object-cover border shrink-0"
                            style={{ borderColor: 'var(--border-hairline)' }}
                          />
                        ) : (
                          <span
                            className="font-mono text-[9px] font-bold px-1.5 py-0.5 rounded shrink-0"
                            style={{ backgroundColor: `${info.color}20`, color: info.color }}
                          >
                            {info.category}
                          </span>
                        )}
                        <div className="min-w-0 max-w-[130px]">
                          <div className="truncate text-[11px] font-medium" title={att.name}>
                            {att.name}
                          </div>
                          <div className="font-mono text-[9px]" style={{ color: 'var(--ink-muted)' }}>
                            {formatAttachmentBytes(att.size)}
                          </div>
                        </div>
                        {isImage && (
                          <button
                            type="button"
                            onClick={() => handleSendImageToCanvas(att)}
                            className="px-2 py-0.5 rounded text-[10px] font-mono border arch-btn-ghost shrink-0 cursor-pointer"
                            style={{ borderColor: 'var(--border-elevated)' }}
                            title="Send image to Wireframe Pad for annotation"
                          >
                            Send to Canvas
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => setPendingFiles((prev) => prev.filter((x) => x.id !== att.id))}
                          className="arch-btn-ghost px-1.5 py-0.5 rounded text-[10px] font-mono shrink-0 cursor-pointer"
                          title="Remove file"
                        >
                          &times;
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>

          <div className="flex justify-end pt-1">
            <button
              type="button"
              data-testid="save-concept-btn"
              onClick={handleCommitConcept}
              className="arch-btn-primary px-4 py-1.5 rounded-md text-xs font-mono cursor-pointer"
            >
              Save Concept{pendingFiles.length > 0 ? ` (${pendingFiles.length})` : ''}
            </button>
          </div>
        </div>

        {/* RIGHT COLUMN: 02 // WIREFRAME PAD (Inline when collapsed) */}
        {!isExpanded ? renderWireframePad(false) : <div className="lg:col-span-6 hidden lg:block" />}
      </div>

      {/* Expanded Workspace Backdrop & Modal for 02 // WIREFRAME PAD */}
      {isExpanded && (
        <>
          <div
            onClick={() => setIsExpanded(false)}
            className="fixed inset-0 z-40 bg-black/75"
            aria-hidden="true"
          />
          {renderWireframePad(true)}
        </>
      )}
    </>
  );
};

export default InnovationWorkspace;
