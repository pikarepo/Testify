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
      className={cn("group inline-flex items-center", className)}
      aria-label="go-quiz home"
    >
      <span
        className={cn(
          "font-semibold tracking-tight",
          compact ? "text-base" : "text-lg",
        )}
      >
        go-quiz
      </span>
    </Link>
  );
}
