/** @type {import('tailwindcss').Config} */
// Colors point at the design tokens in src/index.css, so there is one source of truth.
export default {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      colors: {
        ground: 'var(--ground)',
        surface: 'var(--surface)',
        card: 'var(--surface)',
        border: 'var(--line)',
        line: 'var(--line)',
        ink: 'var(--ink)',
        mute: 'var(--mute)',
        accent: 'var(--accent)',
        teal: 'var(--teal)',
        deep: 'var(--deep)',
        pos: 'var(--pos)',
        neg: 'var(--neg)',
      },
      fontFamily: {
        sans: ['Hanken Grotesk', 'system-ui', 'sans-serif'],
        // Figures use the body face with tabular numbers, not a separate monospace.
        mono: ['Hanken Grotesk', 'system-ui', 'sans-serif'],
        display: ['Bricolage Grotesque', 'Arial Narrow', 'system-ui', 'sans-serif'],
      },
    },
  },
  plugins: [],
}
