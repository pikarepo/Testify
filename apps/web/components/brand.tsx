import Link from "next/link";
import { cn } from "@/lib/utils";

/** Google-style multicolor lettering for the go-quiz wordmark. */
const LETTERS = [
  { char: "G", color: "text-[#4285F4]" }, // Google blue
  { char: "o", color: "text-[#EA4335]" }, // Google red
  { char: "+", color: "text-muted-foreground" },
  { char: "q", color: "text-[#E8A200]" }, // Google yellow, darkened for contrast
  { char: "u", color: "text-[#34A853]" }, // Google green
  { char: "i", color: "text-[#4285F4]" },
  { char: "z", color: "text-[#EA4335]" },
] as const;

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
      className={cn(
        "inline-flex items-center rounded-lg font-bold leading-none tracking-tight transition-opacity hover:opacity-80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background",
        compact ? "text-base" : "text-lg",
        className,
      )}
      aria-label="go-quiz home"
    >
      <span aria-hidden="true" className="inline-flex">
        {LETTERS.map((letter, index) => (
          <span key={`${letter.char}-${index}`} className={letter.color}>
            {letter.char}
          </span>
        ))}
      </span>
    </Link>
  );
}
