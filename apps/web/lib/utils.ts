import { type ClassValue, clsx } from 'clsx';
import { extendTailwindMerge } from 'tailwind-merge';

/**
 * The app adds its own `text-fluid-*` font-size utilities in globals.css.
 * tailwind-merge does not know them, so it treats them as text *colours* and
 * drops a real colour class such as `text-primary-foreground`. That left solid
 * buttons with dark inherited text on the brand fill. Declaring the sizes
 * keeps colour and size independent.
 */
const twMerge = extendTailwindMerge({
  extend: {
    classGroups: {
      'font-size': [
        {
          text: [
            'fluid-2xs',
            'fluid-xs',
            'fluid-sm',
            'fluid-base',
            'fluid-lg',
            'fluid-xl',
            'fluid-2xl',
            'fluid-3xl',
          ],
        },
      ],
    },
  },
});

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}
