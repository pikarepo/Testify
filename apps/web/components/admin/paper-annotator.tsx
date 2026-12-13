'use client';

import { useSavePageAnnotations } from 'app-frontend';
import type { PaperStroke, PaperSubmissionPage } from 'app-shared';
import { Eraser, Redo2, Save, Undo2 } from 'lucide-react';
import { useRef, useState } from 'react';
import { StrokeOverlay } from '@/components/paper/stroke-overlay';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { focusRing } from '@/components/workspace/primitives';
import { cn } from '@/lib/utils';

const COLORS = ['#dc2626', '#16a34a', '#2563eb', '#111827'] as const;
const WIDTHS = [2, 4, 6] as const;

/**
 * Pencil review over one uploaded page. Strokes are stored normalised (0..1)
 * so the student sees the same marks on any screen; thin/medium/thick map to
 * CSS pixels through the overlay's non-scaling stroke.
 */
export function PaperAnnotator({ page }: { page: PaperSubmissionPage }) {
  const save = useSavePageAnnotations();
  const [strokes, setStrokes] = useState<PaperStroke[]>(page.annotations?.strokes ?? []);
  const [color, setColor] = useState<string>(COLORS[0]);
  const [width, setWidth] = useState<number>(WIDTHS[1]);
  const [drawing, setDrawing] = useState(false);
  const [error, setError] = useState('');
  const [savedAt, setSavedAt] = useState<string | null>(page.annotatedAt);
  const surfaceRef = useRef<HTMLDivElement>(null);

  function pointFrom(event: React.PointerEvent<HTMLDivElement>) {
    const rect = surfaceRef.current?.getBoundingClientRect();
    if (!rect || rect.width === 0 || rect.height === 0) return null;
    return {
      x: Math.min(1, Math.max(0, (event.clientX - rect.left) / rect.width)),
      y: Math.min(1, Math.max(0, (event.clientY - rect.top) / rect.height)),
    };
  }

  function startStroke(event: React.PointerEvent<HTMLDivElement>) {
    const point = pointFrom(event);
    if (!point) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    setDrawing(true);
    setStrokes((current) => [...current, { color, width, points: [point] }]);
  }

  function extendStroke(event: React.PointerEvent<HTMLDivElement>) {
    if (!drawing) return;
    const point = pointFrom(event);
    if (!point) return;
    setStrokes((current) => {
      if (current.length === 0) return current;
      const next = [...current];
      const last = next[next.length - 1];
      if (!last) return current;
      next[next.length - 1] = { ...last, points: [...last.points, point] };
      return next;
    });
  }

  function endStroke() {
    setDrawing(false);
  }

  async function saveAnnotations() {
    setError('');
    try {
      const saved = await save.mutateAsync({ pageId: page.id, annotations: { strokes } });
      setSavedAt(saved.annotatedAt);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not save the annotations.');
    }
  }

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-xs font-medium text-muted-foreground">Pencil</span>
          {COLORS.map((value) => (
            <button
              key={value}
              type="button"
              aria-label={`Use ${value}`}
              aria-pressed={color === value}
              onClick={() => setColor(value)}
              className={cn(
                focusRing,
                'size-6 rounded-full border-2 transition-transform',
                color === value ? 'scale-110 border-foreground' : 'border-transparent',
              )}
              style={{ backgroundColor: value }}
            />
          ))}
          <span className="mx-1 h-4 w-px bg-border" aria-hidden />
          {WIDTHS.map((value) => {
            let label = 'Thick';
            if (value === 2) {
              label = 'Thin';
            } else if (value === 4) {
              label = 'Medium';
            }
            return (
              <button
                key={value}
                type="button"
                aria-pressed={width === value}
                onClick={() => setWidth(value)}
                className={cn(
                  focusRing,
                  'rounded-lg px-2 py-0.5 text-xs font-medium',
                  width === value ? 'bg-primary-soft text-primary' : 'text-muted-foreground',
                )}
              >
                {label}
              </button>
            );
          })}
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <Button
            variant="ghost"
            size="sm"
            onClick={() => setStrokes((current) => current.slice(0, -1))}
            disabled={strokes.length === 0 || drawing}
          >
            <Undo2 /> Undo
          </Button>
          <Button
            variant="ghost"
            size="sm"
            onClick={() => setStrokes([])}
            disabled={strokes.length === 0 || drawing}
          >
            <Eraser /> Clear
          </Button>
          <Button
            size="sm"
            onClick={() => void saveAnnotations()}
            disabled={save.isPending || drawing}
          >
            <Save /> {save.isPending ? 'Saving…' : 'Save marks'}
          </Button>
        </div>
      </div>

      <div
        ref={surfaceRef}
        onPointerDown={startStroke}
        onPointerMove={extendStroke}
        onPointerUp={endStroke}
        onPointerCancel={endStroke}
        onPointerLeave={endStroke}
        className="relative touch-none overflow-hidden rounded-xl border border-border bg-surface-muted select-none"
      >
        {page.url ? (
          // eslint-disable-next-line @next/next/no-img-element -- signed local storage URL, not a next/image loader
          <img
            src={page.url}
            alt={`Submitted page ${page.pageIndex + 1}`}
            className="block w-full"
            draggable={false}
          />
        ) : (
          <p className="p-8 text-center text-sm text-muted-foreground">
            This page image is no longer available.
          </p>
        )}
        <StrokeOverlay strokes={strokes} />
      </div>

      <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
        <Badge variant="muted" size="sm">
          Page {page.pageIndex + 1}
        </Badge>
        <span>
          {strokes.length} stroke{strokes.length === 1 ? '' : 's'}
        </span>
        <span aria-hidden>·</span>
        <span>{savedAt ? `Saved ${new Date(savedAt).toLocaleString()}` : 'Not annotated yet'}</span>
        {drawing ? (
          <span className="flex items-center gap-1 text-primary">
            <Redo2 className="size-3" aria-hidden /> drawing…
          </span>
        ) : null}
      </div>
      {error ? (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      ) : null}
    </div>
  );
}
