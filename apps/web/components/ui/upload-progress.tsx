import { cn } from '@/lib/utils';
import { Progress } from './progress';

export function UploadProgress({
  value,
  label = 'Uploading…',
  className,
}: {
  value: number | null;
  label?: string;
  className?: string;
}) {
  if (value === null) return null;
  const clamped = Math.max(0, Math.min(100, Math.round(value)));
  return (
    <div className={cn('space-y-1', className)} role="status" aria-live="polite">
      <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
        <span>{label}</span>
        <span className="tabular-nums">{clamped}%</span>
      </div>
      <Progress value={clamped} label={label} className="h-1.5" />
    </div>
  );
}
