import colors from 'tailwindcss/colors'
import plugin from 'tailwindcss/plugin'
import type { Config } from 'tailwindcss'
import { fontFamily } from 'tailwindcss/defaultTheme'
import typography from '@tailwindcss/typography'

// The pages use light tints such as bg-emerald-50 without dark variants.
// This gives every tint a readable dark version in one place.
const TINTS = ['emerald', 'green', 'rose', 'red', 'amber', 'orange', 'blue', 'indigo', 'violet', 'purple', 'cyan', 'teal', 'sky', 'pink', 'yellow'] as const
const darkTints = plugin(({ addBase }) => {
  for (const name of TINTS) {
    const shade = colors[name]
    const soft = (amount: number) => `color-mix(in srgb, ${shade[500]} ${amount}%, transparent)`
    addBase({
      [`.dark .bg-${name}-50`]: { backgroundColor: soft(12) },
      [`.dark .bg-${name}-50\\/50, .dark .bg-${name}-50\\/30`]: { backgroundColor: soft(5) },
      [`.dark .bg-${name}-100`]: { backgroundColor: soft(20) },
      [`.dark .hover\\:bg-${name}-50:hover, .dark .hover\\:bg-${name}-100:hover`]: { backgroundColor: soft(22) },
      [`.dark .border-${name}-100, .dark .border-${name}-200`]: { borderColor: soft(35) },
      [`.dark .text-${name}-600, .dark .text-${name}-500`]: { color: shade[400] },
      [`.dark .text-${name}-700, .dark .text-${name}-800, .dark .text-${name}-900`]: { color: shade[300] },
      [`.dark .from-${name}-50`]: { '--tw-gradient-from': soft(12) },
      [`.dark .via-${name}-50`]: { '--tw-gradient-stops': `var(--tw-gradient-from), ${soft(10)}, var(--tw-gradient-to)` },
      [`.dark .to-${name}-50`]: { '--tw-gradient-to': soft(8) },
    })
  }
})

const config: Config = {
  darkMode: ['class'],
  content: [
    './pages/**/*.{ts,tsx}',
    './components/**/*.{ts,tsx}',
    './app/**/*.{ts,tsx}',
    './src/**/*.{ts,tsx}',
  ],
  theme: {
    container: {
      center: true,
      padding: '2rem',
      screens: { '2xl': '1400px' },
    },
    extend: {
      colors: {
        border: 'hsl(var(--border))',
        input: 'hsl(var(--input))',
        ring: 'hsl(var(--ring))',
        background: 'hsl(var(--background))',
        foreground: 'hsl(var(--foreground))',
        primary: {
          DEFAULT: 'hsl(var(--primary))',
          foreground: 'hsl(var(--primary-foreground))',
        },
        secondary: {
          DEFAULT: 'hsl(var(--secondary))',
          foreground: 'hsl(var(--secondary-foreground))',
        },
        destructive: {
          DEFAULT: 'hsl(var(--destructive))',
          foreground: 'hsl(var(--destructive-foreground))',
        },
        muted: {
          DEFAULT: 'hsl(var(--muted))',
          foreground: 'hsl(var(--muted-foreground))',
        },
        accent: {
          DEFAULT: 'hsl(var(--accent))',
          foreground: 'hsl(var(--accent-foreground))',
        },
        popover: {
          DEFAULT: 'hsl(var(--popover))',
          foreground: 'hsl(var(--popover-foreground))',
        },
        card: {
          DEFAULT: 'hsl(var(--card))',
          foreground: 'hsl(var(--card-foreground))',
        },
        sidebar: {
          DEFAULT: 'hsl(var(--sidebar-background))',
          foreground: 'hsl(var(--sidebar-foreground))',
          primary: 'hsl(var(--sidebar-primary))',
          'primary-foreground': 'hsl(var(--sidebar-primary-foreground))',
          accent: 'hsl(var(--sidebar-accent))',
          'accent-foreground': 'hsl(var(--sidebar-accent-foreground))',
          border: 'hsl(var(--sidebar-border))',
          ring: 'hsl(var(--sidebar-ring))',
        },
      },
      borderRadius: {
        lg: 'var(--radius)',
        md: 'calc(var(--radius) - 2px)',
        sm: 'calc(var(--radius) - 4px)',
      },
      fontFamily: {
        sans: ['var(--font-inter)', ...fontFamily.sans],
      },
      keyframes: {
        'accordion-down': {
          from: { height: '0' },
          to: { height: 'var(--radix-accordion-content-height)' },
        },
        'accordion-up': {
          from: { height: 'var(--radix-accordion-content-height)' },
          to: { height: '0' },
        },
        'fade-in': {
          from: { opacity: '0', transform: 'translateY(8px)' },
          to: { opacity: '1', transform: 'translateY(0)' },
        },
        'slide-in-left': {
          from: { opacity: '0', transform: 'translateX(-16px)' },
          to: { opacity: '1', transform: 'translateX(0)' },
        },
        shimmer: {
          from: { backgroundPosition: '-200% 0' },
          to: { backgroundPosition: '200% 0' },
        },
      },
      animation: {
        'accordion-down': 'accordion-down 0.2s ease-out',
        'accordion-up': 'accordion-up 0.2s ease-out',
        'fade-in': 'fade-in 0.4s ease-out',
        'slide-in-left': 'slide-in-left 0.3s ease-out',
        shimmer: 'shimmer 2s linear infinite',
      },
    },
  },
  plugins: [darkTints, typography],
}

export default config
