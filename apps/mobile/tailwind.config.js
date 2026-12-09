/** @type {import('tailwindcss').Config} */

/** Maps a CSS variable holding RGB channels to a Tailwind color with opacity support. */
const token = (name) => `rgb(var(--${name}) / <alpha-value>)`;

module.exports = {
  content: ['./src/**/*.{js,ts,tsx}'],
  presets: [require('nativewind/preset')],
  darkMode: 'class',
  theme: {
    extend: {
      colors: {
        background: token('background'),
        surface: token('surface'),
        'surface-muted': token('surface-muted'),
        foreground: token('foreground'),
        'muted-foreground': token('muted-foreground'),
        border: token('border'),
        primary: {
          DEFAULT: token('primary'),
          foreground: token('primary-foreground'),
          soft: token('primary-soft'),
        },
        success: {
          DEFAULT: token('success'),
          soft: token('success-soft'),
        },
        warning: {
          DEFAULT: token('warning'),
          soft: token('warning-soft'),
        },
        destructive: {
          DEFAULT: token('destructive'),
          soft: token('destructive-soft'),
        },
      },
      borderRadius: {
        md: '10px',
        lg: '12px',
        xl: '16px',
        '2xl': '20px',
        '3xl': '26px',
      },
      spacing: {
        18: '72px',
        22: '88px',
      },
      fontSize: {
        // Mobile type scale: 4 sizes, 2 weights. Kept tight on purpose.
        '2xs': ['11px', { lineHeight: '15px' }],
        xs: ['12px', { lineHeight: '17px' }],
        sm: ['14px', { lineHeight: '20px' }],
        base: ['16px', { lineHeight: '23px' }],
        lg: ['18px', { lineHeight: '24px' }],
        xl: ['22px', { lineHeight: '28px' }],
        '2xl': ['28px', { lineHeight: '34px' }],
        '3xl': ['34px', { lineHeight: '40px' }],
      },
    },
  },
  plugins: [],
};
