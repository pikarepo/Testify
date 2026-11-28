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
      className={cn("inline-flex items-center", className)}
      aria-label="go-quiz home"
    >
      <span
        className={cn(
          "font-bold tracking-tight text-foreground",
          compact ? "text-base" : "text-lg",
        )}
      >
        go-quiz
      </span>
    </Link>
  );
}
