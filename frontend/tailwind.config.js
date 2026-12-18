/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        canvas: '#F1F5FD',
        card: '#FFFFFF',
        thead: '#E8EEFC',
        cobalt: '#1D4ED8',
        'cobalt-light': '#DBEAFE',
        lime: '#BEF264',
        ink: '#0F172A',
        muted: '#475569',
        'safe-bg': '#ECFDF5',
        'safe-fg': '#065F46',
        'warn-bg': '#FEF3C7',
        'warn-fg': '#92400E',
        'err-bg': '#FFE4E6',
        'err-fg': '#BE123C',
      },
      fontFamily: {
        display: ['"Plus Jakarta Sans"', 'Inter', 'sans-serif'],
        sans: ['Inter', 'system-ui', 'sans-serif'],
        mono: ['"JetBrains Mono"', 'monospace'],
      },
      boxShadow: {
        card: '4px 4px 0 #0F172A',
        btn: '3px 3px 0 #0F172A',
        pill: '2px 2px 0 #0F172A',
      },
    },
  },
  plugins: [],
};
