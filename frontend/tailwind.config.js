/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    extend: {
      fontFamily: {
        sans: [
          '"Public Sans"',
          '"Noto Sans Devanagari"',
          '"Noto Sans Telugu"',
          '-apple-system',
          'BlinkMacSystemFont',
          '"Segoe UI"',
          'sans-serif',
        ],
        serif: ['"Source Serif 4"', 'Georgia', 'serif'],
        display: ['"Source Serif 4"', 'Georgia', 'serif'],
      },
      colors: {
        nirikshan: {
          navy: '#102A43',
          teal: '#159D98',
          darkTeal: '#0F6E6A',
          page: '#F7F9F8',
          line: '#D9E2E3',
        },
        institutional: {
          ivory: '#F7F9F8',
          white: '#FFFFFF',
          card: '#FFFFFF',
          well: '#F7F9F8',
          border: '#D9E2E3',
          borderDark: '#BCCACE',
          forest: '#0F6E6A',
          forestHover: '#0B5754',
          forestTint: '#E9F5F4',
          ochre: '#B45309',
          ochreHover: '#92400E',
          ochreTint: '#FEF3C7',
          terracotta: '#B91C1C',
          terracottaHover: '#991B1B',
          terracottaTint: '#FEE2E2',
          charcoal: '#102A43',
          charcoalMuted: '#334E68',
          charcoalLight: '#486581',
        },
        priority: {
          low: '#0F6E6A',
          moderate: '#334E68',
          high: '#B45309',
          critical: '#B91C1C',
          neutral: '#486581',
        },
      },
      borderRadius: {
        control: '6px',
        panel: '10px',
      },
      boxShadow: {
        civic: '0 1px 2px rgba(16, 42, 67, 0.04)',
        civicMd: '0 1px 3px rgba(16, 42, 67, 0.06)',
      },
    },
  },
  plugins: [],
};
