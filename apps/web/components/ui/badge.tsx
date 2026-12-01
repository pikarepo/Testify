import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

const badgeVariants = cva(
  "inline-flex items-center gap-1.5 rounded-full font-medium tabular-nums transition-colors ring-1 ring-inset",
  {
    variants: {
      variant: {
        default: "bg-primary text-primary-foreground ring-primary/20",
        secondary: "bg-secondary text-secondary-foreground ring-secondary-foreground/10",
        outline: "border border-border bg-surface text-foreground ring-transparent",
        primary: "bg-primary-soft text-primary ring-primary/15",
        success: "bg-success-soft text-success ring-success/20",
        warning: "bg-warning-soft text-warning ring-warning/25",
        destructive: "bg-destructive-soft text-destructive ring-destructive/20",
        muted: "bg-muted text-muted-foreground ring-border/60",
      },
      size: {
        sm: "px-2 py-0.5 text-fluid-2xs",
        default: "px-2.5 py-0.5 text-xs",
      },
    },
    defaultVariants: { variant: "default", size: "default" },
  },
);

export interface BadgeProps
  extends React.HTMLAttributes<HTMLSpanElement>,
    VariantProps<typeof badgeVariants> {}

export function Badge({ className, variant, size, ...props }: BadgeProps) {
  return (
    <span className={cn(badgeVariants({ variant, size }), className)} {...props} />
  );
}
