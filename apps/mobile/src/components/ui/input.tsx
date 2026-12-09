import { TextInput, type TextInputProps, View } from 'react-native';
import { cn } from '@/lib/cn';
import { AppText } from './text';

export interface FieldProps extends TextInputProps {
  label?: string;
  error?: string;
  hint?: string;
  className?: string;
}

/** Labelled text input with inline validation messaging. */
export function Field({ label, error, hint, className, ...props }: FieldProps) {
  return (
    <View className={cn('gap-1.5', className)}>
      {label ? <AppText variant="label">{label}</AppText> : null}
      <TextInput
        placeholderTextColor="#8b94a6"
        className={cn(
          'h-12 rounded-xl border bg-surface px-4 text-base text-foreground',
          error ? 'border-destructive' : 'border-border',
        )}
        {...props}
      />
      {error ? (
        <AppText className="text-xs text-destructive">{error}</AppText>
      ) : hint ? (
        <AppText variant="caption">{hint}</AppText>
      ) : null}
    </View>
  );
}
