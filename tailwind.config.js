/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  darkMode: 'class',
  theme: {
    extend: {
      fontFamily: {
        sans: ['"Nunito"', 'system-ui', '-apple-system', 'sans-serif'],
        mono: ['"JetBrains Mono"', 'ui-monospace', 'monospace'],
      },
      boxShadow: {
        toy: '0 4px 0 0 rgba(15, 23, 42, 0.14), 0 10px 24px -6px rgba(15, 23, 42, 0.12)',
        'toy-dark': '0 4px 0 0 rgba(0, 0, 0, 0.45), 0 12px 28px -6px rgba(0, 0, 0, 0.45)',
      },
    },
  },
  plugins: [],
};
