'use client';

import type { PaperStroke } from 'app-shared';

function strokePath(stroke: PaperStroke): string {
  const [first, ...rest] = stroke.points;
  if (!first) return '';
  const start = `M ${first.x * 1000} ${first.y * 1000}`;
  // A single tap still needs a visible mark, so draw a tiny segment.
  if (rest.length === 0) return `${start} l 0.01 0`;
  return `${start} ${rest.map((point) => `L ${point.x * 1000} ${point.y * 1000}`).join(' ')}`;
}

/**
 * Renders instructor ink normalised to the page box, so the same annotations
 * line up at every viewport size. `vector-effect` keeps the pen width in CSS
 * pixels while the path itself scales with the image.
 */
export function StrokeOverlay({
  strokes,
  className,
}: {
  strokes: PaperStroke[];
  className?: string;
}) {
  if (strokes.length === 0) return null;
  return (
    <svg
      viewBox="0 0 1000 1000"
      preserveAspectRatio="none"
      aria-hidden
      className={className ?? 'pointer-events-none absolute inset-0 h-full w-full'}
    >
      {strokes.map((stroke) => (
        <path
          key={`${stroke.color}-${stroke.width}-${stroke.points.map((point) => `${point.x},${point.y}`).join(';')}`}
          d={strokePath(stroke)}
          fill="none"
          stroke={stroke.color}
          strokeWidth={stroke.width}
          strokeLinecap="round"
          strokeLinejoin="round"
          vectorEffect="non-scaling-stroke"
        />
      ))}
    </svg>
  );
}
