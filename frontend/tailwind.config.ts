import type { Config } from 'tailwindcss'

const config: Config = {
  content: [
    './src/pages/**/*.{js,ts,jsx,tsx,mdx}',
    './src/components/**/*.{js,ts,jsx,tsx,mdx}',
    './src/app/**/*.{js,ts,jsx,tsx,mdx}',
  ],
  theme: {
    extend: {
      colors: {
        // Base backgrounds
        'bg-base': '#0f1412',
        'bg-surface': '#161e1b',
        'bg-elevated': '#1e2d29',
        // Borders
        'border-subtle': '#2a3d38',
        // Accent / brand
        'accent-primary': '#7fb5a0',
        'accent-secondary': '#4d8c74',
        'accent-glow': '#a8d4c2',
        // Text
        'text-primary': '#dce8e3',
        'text-secondary': '#7fa898',
        'text-muted': '#4d6b62',
        // Message bubbles
        'user-bubble': '#1e3a33',
        'assistant-card': '#182421',
        // Semantic
        danger: '#c97070',
        warning: '#c9a870',
      },
      fontFamily: {
        sans: ['var(--font-inter)', 'Inter', 'system-ui', 'sans-serif'],
        mono: ['var(--font-jetbrains)', 'JetBrains Mono', 'monospace'],
      },
      borderRadius: {
        DEFAULT: '8px',
        sm: '4px',
        md: '8px',
        lg: '12px',
        xl: '16px',
      },
      animation: {
        'fade-up': 'fadeUp 0.3s ease-out',
        'fade-in': 'fadeIn 0.25s ease-out',
        'pulse-slow': 'pulse 2.5s cubic-bezier(0.4, 0, 0.6, 1) infinite',
        'vine-drift': 'vineDrift 20s ease-in-out infinite',
        'grow-in': 'growIn 0.4s cubic-bezier(0.34, 1.56, 0.64, 1)',
      },
      keyframes: {
        fadeUp: {
          '0%': { opacity: '0', transform: 'translateY(8px)' },
          '100%': { opacity: '1', transform: 'translateY(0)' },
        },
        fadeIn: {
          '0%': { opacity: '0' },
          '100%': { opacity: '1' },
        },
        vineDrift: {
          '0%, 100%': { transform: 'translateY(0) rotate(0deg)' },
          '25%': { transform: 'translateY(-8px) rotate(1deg)' },
          '75%': { transform: 'translateY(6px) rotate(-1deg)' },
        },
        growIn: {
          '0%': { opacity: '0', transform: 'scale(0.85)' },
          '100%': { opacity: '1', transform: 'scale(1)' },
        },
      },
      boxShadow: {
        glow: '0 0 12px 2px rgba(127, 181, 160, 0.25)',
        'glow-sm': '0 0 6px 1px rgba(127, 181, 160, 0.15)',
      },
    },
  },
  plugins: [],
}

export default config
