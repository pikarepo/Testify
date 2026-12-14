import Link from 'next/link';
import { cn } from '@/lib/utils';

/** Google-style multicolor lettering for the go-quiz wordmark. */
const LETTERS = [
  { char: 'G', color: 'text-[#4285F4]', onDark: 'text-[#8ab4f8]' }, // Google blue
  { char: 'o', color: 'text-[#EA4335]', onDark: 'text-[#f28b82]' }, // Google red
  { char: '+', color: 'text-muted-foreground', onDark: 'text-footer-muted' },
  { char: 'q', color: 'text-[#E8A200]', onDark: 'text-[#fdd663]' }, // Google yellow
  { char: 'u', color: 'text-[#34A853]', onDark: 'text-[#81c995]' }, // Google green
  { char: 'i', color: 'text-[#4285F4]', onDark: 'text-[#8ab4f8]' },
  { char: 'z', color: 'text-[#EA4335]', onDark: 'text-[#f28b82]' },
] as const;

export function Brand({
  href = '/',
  compact = false,
  tone = 'default',
  className,
}: {
  href?: string;
  compact?: boolean;
  /** `on-dark` lightens the lettering for the near-black footer band. */
  tone?: 'default' | 'on-dark';
  className?: string;
}) {
  return (
    <Link
      href={href}
      className={cn(
        'inline-flex items-center rounded-md py-2 font-bold leading-none tracking-tight transition-opacity hover:opacity-80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background',
        compact ? 'text-base' : 'text-lg',
        className,
      )}
      aria-label="go-quiz home"
    >
      <span aria-hidden="true" className="inline-flex">
        {LETTERS.map((letter) => (
          <span key={letter.char} className={tone === 'on-dark' ? letter.onDark : letter.color}>
            {letter.char}
          </span>
        ))}
      </span>
    </Link>
  );
}
