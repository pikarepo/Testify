import { Text, type TextProps } from 'react-native';
import { cn } from '@/lib/cn';

export type TextVariant = 'display' | 'title' | 'heading' | 'body' | 'label' | 'caption';

const VARIANT_CLASS: Record<TextVariant, string> = {
  display: 'text-3xl font-semibold tracking-tight text-foreground',
  title: 'text-xl font-semibold tracking-tight text-foreground',
  heading: 'text-base font-semibold text-foreground',
  body: 'text-sm text-foreground',
  label: 'text-2xs font-semibold uppercase tracking-widest text-muted-foreground',
  caption: 'text-xs text-muted-foreground',
};

export interface AppTextProps extends TextProps {
  variant?: TextVariant;
  className?: string;
}

/** Single text primitive so every screen shares one type scale. */
export function AppText({ variant = 'body', className, ...props }: AppTextProps) {
  return <Text {...props} className={cn(VARIANT_CLASS[variant], className)} />;
}
