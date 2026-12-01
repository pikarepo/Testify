"use client";

import { beginGoogleSignIn } from "app-frontend";
import { GraduationCap, LogIn, type LucideIcon } from "lucide-react";
import type { ReactNode } from "react";

import { Button } from "@/components/ui/button";
import { focusRing } from "@/components/workspace/primitives";
import { cn } from "@/lib/utils";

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
    <div className="app-container app-gutter py-8 lg:py-10 4xl:py-12">
      <header className="flex min-w-0 flex-wrap items-start justify-between gap-x-4 gap-y-2.5">
        <div className="flex min-w-0 flex-1 items-start gap-2.5">
          {Icon && (
            <span className="mt-0.5 grid size-7 shrink-0 place-items-center rounded-lg bg-primary-soft text-primary">
              <Icon className="size-4" aria-hidden />
            </span>
          )}
          <div className="min-w-0">
            <h1 className="t-page text-balance">{title}</h1>
            {description && (
              <p className="t-body mt-0.5 line-clamp-2 max-w-[76ch] text-pretty text-muted-foreground sm:line-clamp-none">
                {description}
              </p>
            )}
            {meta && (
              <div className="t-meta mt-1.5 flex min-w-0 flex-wrap items-center gap-1.5 text-muted-foreground">
                {meta}
              </div>
            )}
          </div>
        </div>
        {actions && (
          <div className="flex min-w-0 shrink-0 flex-wrap items-center gap-1.5">{actions}</div>
        )}
      </header>
      {children && <div className="app-stack mt-4">{children}</div>}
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
    <section
      className={cn(
        "@container surface min-w-0 overflow-hidden shadow-card",
        className,
      )}
    >
      {hasHeader && (
        <div className="card-head">
          <div className="min-w-0 flex-1">
            {title && <h2 className="t-panel truncate">{title}</h2>}
            {description && (
              <p className="t-meta mt-0.5 line-clamp-2 text-pretty text-muted-foreground">{description}</p>
            )}
          </div>
          <div className="flex shrink-0 items-center gap-2">
            {count != null && (
              <span className="rounded-full bg-muted px-2 py-0.5 text-fluid-2xs font-medium tabular-nums text-muted-foreground">
                {count}
              </span>
            )}
            {actions}
          </div>
        </div>
      )}
      <div className={cn(flush ? "min-w-0" : "card-body", bodyClassName)}>{children}</div>
      {footer && <div className="card-foot">{footer}</div>}
    </section>
  );
}

const toneClass: Record<string, string> = {
  primary: "bg-primary-soft text-primary",
  success: "bg-success-soft text-success",
  warning: "bg-warning-soft text-warning",
  danger: "bg-destructive-soft text-destructive",
  muted: "bg-muted text-muted-foreground",
};

export function Kpi({
  label,
  value,
  icon: Icon,
  hint,
  tone = "primary",
  loading = false,
}: {
  label: string;
  value: ReactNode;
  icon: LucideIcon;
  hint?: string;
  tone?: keyof typeof toneClass;
  loading?: boolean;
}) {
  return (
    <div className="surface min-w-0 p-4 sm:p-5">
      <div className="flex items-center justify-between gap-2">
        <p className="t-label truncate">{label}</p>
        <span className={cn("grid size-6 shrink-0 place-items-center rounded-md", toneClass[tone])}>
          <Icon className="size-3" aria-hidden />
        </span>
      </div>
      {loading ? (
        <span className="mt-1.5 block h-5 w-14 animate-pulse rounded bg-muted" />
      ) : (
        <p className="mt-1.5 truncate text-fluid-lg font-semibold tabular-nums tracking-tight 4xl:text-xl">
          {value}
        </p>
      )}
      {hint && <p className="t-meta mt-0.5 truncate text-muted-foreground">{hint}</p>}
    </div>
  );
}

export function KpiRow({ children }: { children: ReactNode }) {
  return <div className="grid grid-cols-2 gap-3.5 lg:grid-cols-4">{children}</div>;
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
    <div className="flex flex-col items-center justify-center gap-2.5 rounded-xl border border-dashed border-border bg-surface-muted/40 px-5 py-10 text-center">
      {Icon && (
        <span className="grid size-10 place-items-center rounded-xl bg-surface text-muted-foreground ring-1 ring-border">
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
}: {
  icon?: LucideIcon;
  title: string;
  description: string;
  action: "signin" | "class";
}) {
  return (
    <div className="app-container app-gutter flex min-h-[70dvh] items-center justify-center py-10 sm:py-16">
      <div className="w-full max-w-md rounded-xl border border-border bg-card p-6 text-center shadow-card sm:p-7">
        <span className="mx-auto grid size-11 place-items-center rounded-xl bg-primary-soft text-primary">
          <Icon className="size-5" aria-hidden />
        </span>
        <h1 className="t-page mt-3.5 text-balance">{title}</h1>
        <p className="t-body mx-auto mt-2 max-w-[36ch] text-pretty text-muted-foreground">
          {description}
        </p>
        <div className="mt-5">
          {action === "signin" ? (
            <Button
              className={cn(focusRing, "h-10 min-h-11 w-full rounded-lg text-fluid-2xs sm:min-h-10")}
              onClick={() => beginGoogleSignIn("/")}
            >
              <LogIn aria-hidden /> Sign in with Google
            </Button>
          ) : (
            <p className="t-meta rounded-lg border border-border bg-surface-muted px-3 py-2 text-muted-foreground">
              Ask an administrator to assign your class.
            </p>
          )}
        </div>
      </div>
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
    <div className="inline-flex rounded-lg border border-border bg-surface-muted p-0.5">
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
              "cursor-pointer rounded-md px-2.5 py-1 text-fluid-2xs font-medium capitalize transition-all",
              active
                ? "bg-surface text-foreground shadow-2xs ring-1 ring-border/60"
                : "text-muted-foreground hover:text-foreground",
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
        "inline-flex min-h-9 sm:min-h-7.5 max-w-full cursor-pointer items-center gap-1.5 rounded-full border px-3 py-1 text-fluid-2xs font-medium transition-all active:scale-[0.98]",
        active
          ? "border-primary/35 bg-primary-soft text-primary shadow-2xs"
          : "border-border bg-surface text-muted-foreground hover:border-primary/30 hover:text-foreground",
        className,
      )}
    >
      {children}
    </button>
  );
}
