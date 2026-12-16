import { Search, X } from 'lucide-react';
import { cn } from '@/lib/utils';

/**
 * Shared skin for text-like controls. It intentionally excludes padding so
 * icon-prefixed inputs (SearchInput) can set their own inline padding.
 */
export const controlBaseClassName =
  'w-full rounded-md border border-input bg-surface text-sm text-foreground shadow-2xs transition-[color,background-color,border-color,box-shadow] duration-150 ease-out placeholder:text-muted-foreground focus-visible:border-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/25 disabled:cursor-not-allowed disabled:opacity-50';

export const controlClassName = cn(controlBaseClassName, 'min-h-10 px-3 py-2');
export const fieldControlClassName = controlClassName;

export interface InputProps extends React.InputHTMLAttributes<HTMLInputElement> {
  error?: string;
}

export function Input({ className, type = 'text', error, id, ...props }: InputProps) {
  return (
    <input
      id={id}
      type={type}
      aria-invalid={Boolean(error)}
      aria-describedby={error ? `${id}-error` : undefined}
      className={cn(
        controlClassName,
        'flex h-10',
        error &&
          'border-destructive focus-visible:border-destructive focus-visible:ring-destructive/20',
        className,
      )}
      {...props}
    />
  );
}

export interface SearchInputProps
  extends Omit<React.InputHTMLAttributes<HTMLInputElement>, 'type' | 'onChange'> {
  value: string;
  onValueChange: (value: string) => void;
  clearLabel?: string;
}

export function SearchInput({
  value,
  onValueChange,
  clearLabel = 'Clear search',
  className,
  placeholder = 'Search...',
  ...props
}: SearchInputProps) {
  return (
    <div className={cn('relative min-w-0', className)}>
      <Search
        className="pointer-events-none absolute start-3 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground"
        aria-hidden
      />
      <input
        type="search"
        value={value}
        onChange={(event) => onValueChange(event.target.value)}
        placeholder={placeholder}
        className={cn(
          controlBaseClassName,
          'flex h-10 min-h-10 ps-9 py-2 [&::-webkit-search-cancel-button]:hidden',
          value ? 'pe-8' : 'pe-3',
        )}
        {...props}
      />
      {value && (
        <button
          type="button"
          onClick={() => onValueChange('')}
          aria-label={clearLabel}
          className="absolute end-1.5 top-1/2 grid size-6 -translate-y-1/2 cursor-pointer place-items-center rounded-sm text-muted-foreground transition-[color,background-color,border-color,box-shadow] duration-150 ease-out hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
        >
          <X className="size-3.5" aria-hidden />
        </button>
      )}
    </div>
  );
}

export function Textarea({
  className,
  error,
  id,
  ...props
}: React.TextareaHTMLAttributes<HTMLTextAreaElement> & { error?: string }) {
  return (
    <textarea
      id={id}
      aria-invalid={Boolean(error)}
      aria-describedby={error ? `${id}-error` : undefined}
      className={cn(
        controlBaseClassName,
        'flex min-h-24 px-3 py-2',
        error &&
          'border-destructive focus-visible:border-destructive focus-visible:ring-destructive/20',
        className,
      )}
      {...props}
    />
  );
}

export function Label({
  className,
  children,
  ...props
}: React.LabelHTMLAttributes<HTMLLabelElement>) {
  return (
    // biome-ignore lint/a11y/noLabelWithoutControl: this reusable wrapper receives htmlFor/children from callers.
    <label className={cn('text-sm font-medium leading-none', className)} {...props}>
      {children}
    </label>
  );
}

export function FieldError({ id, children }: { id?: string; children?: React.ReactNode }) {
  if (!children) return null;
  return (
    <p id={id} role="alert" className="text-xs text-destructive">
      {children}
    </p>
  );
}
