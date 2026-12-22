/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './*.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      colors: {
        canvas: '#FFFFFF',
        surface: '#F5F5F7',
        ink: {
          DEFAULT: '#111111',
          muted: '#6E6E73',
          subtle: '#86868B',
        },
        line: {
          DEFAULT: '#E5E5E7',
          strong: '#D1D1D6',
        },
        brand: {
          50: '#FFFFFF',
          100: '#F5F5F7',
          200: '#E5E5E7',
          300: '#D1D1D6',
          400: '#86868B',
          500: '#6E6E73',
          600: '#111111',
          700: '#111111',
          800: '#111111',
          900: '#111111',
          950: '#111111',
        },
        paper: {
          DEFAULT: '#F5F5F7',
          dark: '#E5E5E7',
        },
      },
      fontFamily: {
        sans: ['Inter', '-apple-system', 'BlinkMacSystemFont', '"SF Pro Text"', 'system-ui', 'sans-serif'],
        display: ['Inter', '-apple-system', 'BlinkMacSystemFont', '"SF Pro Display"', 'system-ui', 'sans-serif'],
        mono: ['"IBM Plex Mono"', 'ui-monospace', 'SFMono-Regular', 'monospace'],
      },
      boxShadow: {
        card: 'none',
        lift: '0 8px 24px rgba(17, 17, 17, 0.08)',
        glow: 'none',
      },
    },
  },
  plugins: [],
};
