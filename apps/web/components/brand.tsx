import Link from "next/link";
import { cn } from "@/lib/utils";

export function Brand({
  href = "/",
  compact = false,
  className,
}: {
  href?: string;
  compact?: boolean;
  className?: string;
}) {
  return (
    <Link
      href={href}
      className={cn("group inline-flex items-center gap-2", className)}
      aria-label="go-quiz home"
    >
      <span
        className={cn(
          "grid place-items-center rounded-lg bg-primary font-bold uppercase tracking-tight text-primary-foreground shadow-sm transition-transform group-hover:-rotate-3",
          compact ? "size-6 text-[10px]" : "size-7 text-[11px]",
        )}
      >
        go
      </span>
      <span
        className={cn(
          "font-semibold tracking-tight text-foreground",
          compact ? "text-base" : "text-lg",
        )}
      >
        -quiz
      </span>
    </Link>
  );
}
