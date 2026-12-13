'use client';

import { beginGoogleSignIn, type GoogleReturnPath } from 'app-frontend';
import { ChevronDown, GraduationCap, LogIn, type LucideIcon } from 'lucide-react';
import { type ReactNode, useId, useState } from 'react';

import { Button } from '@/components/ui/button';
import { Reveal } from '@/components/ui/motion';
import { focusRing } from '@/components/workspace/primitives';
import { cn } from '@/lib/utils';

/* --------------------------------------------------------------------------
   Workspace shell pieces shared by every (app) route.

   Spacing and type come from the `.card-*`, `.list-row` and `.t-*` utilities
   in globals.css — pages never invent their own padding. That keeps the
   rhythm identical from a 375px phone to a 40" panel.
   -------------------------------------------------------------------------- */

export function WorkspacePage({
  icon: Icon,
  title,
  description,
  meta,
  actions,
  children,
}: {
  icon?: LucideIcon;
  title: string;
  description?: string;
  meta?: ReactNode;
  actions?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <div className="app-container app-gutter py-4 sm:py-6 lg:py-7 4xl:py-9">
      <Reveal>
        <header className="flex min-w-0 flex-wrap items-start justify-between gap-x-3 gap-y-2 sm:gap-x-4 sm:gap-y-2.5">
          <div className="flex min-w-0 flex-1 items-start gap-2 sm:gap-2.5">
            {Icon && (
              <span className="mt-0.5 hidden size-7 shrink-0 place-items-center rounded-lg bg-primary-soft text-primary sm:grid">
                <Icon className="size-4" aria-hidden />
              </span>
            )}
            <div className="min-w-0">
              <h1 className="t-page text-balance">{title}</h1>
              {description && (
                <p className="t-meta mt-0.5 hidden max-w-[76ch] text-pretty text-muted-foreground sm:block">
                  {description}
                </p>
              )}
              {meta && (
                <div className="t-meta mt-1 flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 text-muted-foreground sm:mt-1.5 [&>*]:min-w-0 [&>*]:max-w-full">
                  {meta}
                </div>
              )}
            </div>
          </div>
          {actions && (
            <div className="flex min-w-0 shrink flex-wrap items-center gap-2">{actions}</div>
          )}
        </header>
      </Reveal>
      {children && <div className="app-stack mt-3 sm:mt-3.5">{children}</div>}
    </div>
  );
}

/** A bordered surface. `flush` removes body padding for lists. */
export function Panel({
  title,
  description,
  count,
  actions,
  children,
  footer,
  flush = false,
  className,
  bodyClassName,
}: {
  title?: ReactNode;
  description?: ReactNode;
  count?: number | string;
  actions?: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
  flush?: boolean;
  className?: string;
  bodyClassName?: string;
}) {
  const hasHeader = Boolean(title || description || actions || count != null);
  return (
    <section className={cn('@container surface min-w-0 overflow-hidden shadow-card', className)}>
      {hasHeader && (
        <div className="card-head">
          <div className="min-w-0 flex-1">
            {title && <h2 className="t-panel truncate">{title}</h2>}
            {description && (
              <p className="t-meta mt-0.5 line-clamp-2 text-pretty text-muted-foreground">
                {description}
              </p>
            )}
          </div>
          <div className="flex min-w-0 shrink flex-wrap items-center justify-end gap-2">
            {count != null && (
              <span className="rounded-full bg-muted px-2 py-0.5 text-fluid-2xs font-medium tabular-nums text-muted-foreground">
                {count}
              </span>
            )}
            {actions}
          </div>
        </div>
      )}
      <div className={cn(flush ? 'min-w-0' : 'card-body', bodyClassName)}>{children}</div>
      {footer && <div className="card-foot">{footer}</div>}
    </section>
  );
}

/**
 * A Panel whose header expands and collapses its body. It starts collapsed and
 * keeps each instance's open state independent. Child selections live in the
 * owning page, so collapsing never clears them.
 */
export function CollapsiblePanel({
  title,
  description,
  children,
  flush = false,
  className,
  bodyClassName,
  defaultOpen = false,
}: {
  title: ReactNode;
  description?: ReactNode;
  children: ReactNode;
  flush?: boolean;
  className?: string;
  bodyClassName?: string;
  defaultOpen?: boolean;
}) {
  const [open, setOpen] = useState(defaultOpen);
  const bodyId = useId();

  return (
    <section className={cn('@container surface min-w-0 overflow-hidden shadow-card', className)}>
      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        aria-expanded={open}
        aria-controls={bodyId}
        className={cn(
          focusRing,
          'card-head w-full cursor-pointer text-left transition-[color,background-color,border-color,box-shadow] duration-200 ease-out hover:bg-muted/30',
        )}
      >
        <span className="min-w-0 flex-1">
          <span className="t-panel block truncate">{title}</span>
          {description && (
            <span className="t-meta mt-0.5 line-clamp-2 text-pretty text-muted-foreground">
              {description}
            </span>
          )}
        </span>
        <span className="flex min-w-0 shrink items-center justify-end gap-2">
          <ChevronDown
            className={cn(
              'size-4 shrink-0 text-muted-foreground transition-transform duration-200 ease-out',
              open && 'rotate-180',
            )}
            aria-hidden
          />
        </span>
      </button>
      <div
        id={bodyId}
        aria-hidden={!open}
        className={cn(
          'grid transition-[grid-template-rows,opacity] duration-200 ease-out motion-reduce:transition-none',
          open ? 'grid-rows-[1fr] opacity-100' : 'grid-rows-[0fr] opacity-0',
        )}
      >
        <div className="min-h-0 overflow-hidden">
          <div className={cn(flush ? 'min-w-0' : 'card-body', bodyClassName)}>{children}</div>
        </div>
      </div>
    </section>
  );
}

const toneClass: Record<string, string> = {
  primary: 'bg-primary-soft text-primary',
  success: 'bg-success-soft text-success',
  warning: 'bg-warning-soft text-warning',
  danger: 'bg-destructive-soft text-destructive',
  muted: 'bg-muted text-muted-foreground',
};

export function Kpi({
  label,
  value,
  icon: Icon,
  hint,
  tone = 'primary',
  loading = false,
  details,
}: {
  label: string;
  value: ReactNode;
  icon: LucideIcon;
  hint?: string;
  tone?: keyof typeof toneClass;
  loading?: boolean;
  details?: ReactNode;
}) {
  const [open, setOpen] = useState(false);

  return (
    <div className="surface min-w-0 px-3.5 py-2.5 sm:px-4 sm:py-3">
      <div className="flex items-center justify-between gap-2">
        <p className="t-label truncate">{label}</p>
        <span className={cn('grid size-6 shrink-0 place-items-center rounded-lg', toneClass[tone])}>
          <Icon className="size-3.5" aria-hidden />
        </span>
      </div>
      {loading ? (
        <span className="mt-1 block h-5 w-14 animate-pulse rounded bg-muted" />
      ) : (
        <p className="mt-1 truncate text-fluid-lg font-semibold tabular-nums tracking-tight 4xl:text-xl">
          {value}
        </p>
      )}
      {(hint || details) && (
        <div className="mt-1 flex items-center justify-between gap-2">
          {hint ? (
            <p className="t-meta min-w-0 truncate text-muted-foreground">{hint}</p>
          ) : (
            <span />
          )}
          {details && (
            <button
              type="button"
              onClick={() => setOpen((value) => !value)}
              aria-expanded={open}
              className={cn(
                focusRing,
                'inline-flex shrink-0 cursor-pointer items-center gap-1 rounded px-1 py-0.5 text-fluid-2xs font-medium text-primary transition-[color,background-color,border-color,box-shadow] duration-200 ease-out hover:bg-primary-soft',
              )}
            >
              {open ? 'Hide details' : 'View details'}
              <ChevronDown
                className={cn(
                  'size-3 transition-transform duration-200 ease-out motion-reduce:transition-none',
                  open && 'rotate-180',
                )}
                aria-hidden
              />
            </button>
          )}
        </div>
      )}
      {details && (
        <div
          aria-hidden={!open}
          className={cn(
            'grid transition-[grid-template-rows,opacity] duration-200 ease-out motion-reduce:transition-none',
            open ? 'grid-rows-[1fr] opacity-100' : 'grid-rows-[0fr] opacity-0',
          )}
        >
          <div className="min-h-0 overflow-hidden">
            <div className="mt-2 border-t border-border/50 pt-2 text-fluid-2xs text-muted-foreground">
              {details}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export function KpiRow({ children, cols = 4 }: { children: ReactNode; cols?: 2 | 3 | 4 }) {
  let columnsClass = 'lg:grid-cols-4';
  if (cols === 3) {
    columnsClass = 'lg:grid-cols-3';
  } else if (cols === 2) {
    columnsClass = 'sm:grid-cols-2';
  }

  return <div className={cn('grid grid-cols-2 gap-3', columnsClass)}>{children}</div>;
}

/**
 * Controlled collapsible panel for secondary/advanced statistics, breakdowns,
 * and optional filter groups. Keeps primary surfaces scannable by default.
 */
export function ExpandablePanel({
  title,
  description,
  summary,
  count,
  defaultOpen = false,
  openLabel = 'View details',
  closeLabel = 'Hide details',
  flush = false,
  className,
  children,
}: {
  title: ReactNode;
  description?: ReactNode;
  summary?: ReactNode;
  count?: number | string;
  defaultOpen?: boolean;
  openLabel?: string;
  closeLabel?: string;
  flush?: boolean;
  className?: string;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(defaultOpen);

  return (
    <section className={cn('@container surface min-w-0 overflow-hidden shadow-card', className)}>
      <div className="card-head">
        <div className="min-w-0 flex-1">
          <div className="flex min-w-0 items-center gap-2">
            <h2 className="t-panel truncate">{title}</h2>
            {count != null && (
              <span className="shrink-0 rounded-full bg-muted px-2 py-0.5 text-fluid-2xs font-medium tabular-nums text-muted-foreground">
                {count}
              </span>
            )}
          </div>
          {description && (
            <p className="t-meta mt-0.5 line-clamp-2 text-pretty text-muted-foreground">
              {description}
            </p>
          )}
        </div>
        <div className="flex min-w-0 shrink items-center gap-2">
          {!open && summary && (
            <span className="t-meta hidden truncate text-muted-foreground sm:inline">
              {summary}
            </span>
          )}
          <Button
            variant="outline"
            size="xs"
            onClick={() => setOpen((value) => !value)}
            aria-expanded={open}
          >
            {open ? closeLabel : openLabel}
            <ChevronDown
              className={cn(
                'transition-transform duration-200 ease-out motion-reduce:transition-none',
                open && 'rotate-180',
              )}
              aria-hidden
            />
          </Button>
        </div>
      </div>
      <div
        aria-hidden={!open}
        className={cn(
          'grid transition-[grid-template-rows,opacity] duration-200 ease-out motion-reduce:transition-none',
          open ? 'grid-rows-[1fr] opacity-100' : 'grid-rows-[0fr] opacity-0',
        )}
      >
        <div className="min-h-0 overflow-hidden">
          <div className={cn(flush ? 'min-w-0' : 'card-body')}>{children}</div>
        </div>
      </div>
    </section>
  );
}

export function Empty({
  icon: Icon,
  title,
  description,
  action,
}: {
  icon?: LucideIcon;
  title: ReactNode;
  description?: ReactNode;
  action?: ReactNode;
}) {
  return (
    <div className="flex flex-col items-center justify-center gap-2.5 rounded-2xl border border-dashed border-border/60 bg-surface-muted/40 px-5 py-10 text-center">
      {Icon && (
        <span className="grid size-10 place-items-center rounded-xl bg-surface text-muted-foreground ring-1 ring-border/50">
          <Icon className="size-4.5" aria-hidden />
        </span>
      )}
      <p className="t-body font-medium">{title}</p>
      {description && (
        <p className="t-meta max-w-[48ch] text-pretty text-muted-foreground">{description}</p>
      )}
      {action && <div className="mt-1">{action}</div>}
    </div>
  );
}

export function AccessGate({
  icon: Icon = GraduationCap,
  title,
  description,
  action,
  redirectTo = '/',
}: {
  icon?: LucideIcon;
  title: string;
  description: string;
  action: 'signin' | 'class';
  /** Where to land after sign-in; defaults to the workspace root. */
  redirectTo?: GoogleReturnPath;
}) {
  return (
    <div className="app-container app-gutter flex min-h-[70dvh] items-center justify-center py-10 sm:py-16">
      <Reveal>
        <div className="w-full max-w-md rounded-2xl border border-border/60 bg-card p-6 text-center shadow-card sm:p-7">
          <span className="mx-auto grid size-11 place-items-center rounded-xl bg-primary-soft text-primary">
            <Icon className="size-5" aria-hidden />
          </span>
          <h1 className="t-page mt-3.5 text-balance">{title}</h1>
          <p className="t-body mx-auto mt-2 max-w-[36ch] text-pretty text-muted-foreground">
            {description}
          </p>
          <div className="mt-5">
            {action === 'signin' ? (
              <Button
                className={cn(focusRing, 'h-10 min-h-11 w-full text-fluid-2xs sm:min-h-10')}
                onClick={() => beginGoogleSignIn(redirectTo)}
              >
                <LogIn aria-hidden /> Sign in with Google
              </Button>
            ) : (
              <p className="t-meta rounded-xl border border-border/60 bg-surface-muted px-3 py-2 text-muted-foreground">
                Enter your class enrollment code to continue, or ask an administrator to assign your
                class.
              </p>
            )}
          </div>
        </div>
      </Reveal>
    </div>
  );
}

/** Label/value pair used in compact detail grids. */
export function Detail({ label, children }: { label: ReactNode; children: ReactNode }) {
  return (
    <div className="min-w-0">
      <p className="t-label truncate">{label}</p>
      <p className="t-body mt-0.5 truncate font-medium">{children}</p>
    </div>
  );
}

/** Segmented control used for small in-panel switches. */
export function Segmented<T extends string>({
  value,
  onChange,
  options,
}: {
  value: T;
  onChange: (value: T) => void;
  options: Array<{ value: T; label: string }>;
}) {
  return (
    <div className="inline-flex rounded-xl border border-border/60 bg-surface-muted p-0.5">
      {options.map((option) => {
        const active = value === option.value;
        return (
          <button
            key={option.value}
            type="button"
            onClick={() => onChange(option.value)}
            aria-pressed={active}
            className={cn(
              focusRing,
              'cursor-pointer rounded-lg px-2.5 py-1 text-fluid-2xs font-medium capitalize transition-[color,background-color,border-color,box-shadow] duration-200 ease-out',
              active
                ? 'bg-surface text-foreground shadow-2xs ring-1 ring-border/50'
                : 'text-muted-foreground hover:bg-muted/60 hover:text-foreground',
            )}
          >
            {option.label}
          </button>
        );
      })}
    </div>
  );
}

/** Toggleable filter chip shared by Question bank, Study content, and similar filter bars. */
export function FilterChip({
  active,
  onClick,
  children,
  className,
}: {
  active: boolean;
  onClick: () => void;
  children: ReactNode;
  className?: string;
}) {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className={cn(
        focusRing,
        'inline-flex min-h-8 sm:min-h-7.5 max-w-full cursor-pointer items-center gap-1.5 rounded-xl border px-2.5 py-1 text-fluid-2xs font-medium transition-[color,background-color,border-color,box-shadow,transform] duration-200 ease-out active:scale-[0.98] motion-reduce:transform-none',
        active
          ? 'border-primary/30 bg-primary-soft text-primary shadow-2xs'
          : 'border-border/60 bg-surface text-muted-foreground hover:border-primary/30 hover:bg-primary-soft/60 hover:text-foreground',
        className,
      )}
    >
      {children}
    </button>
  );
}
