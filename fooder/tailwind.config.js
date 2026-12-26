/** @type {import('tailwindcss').Config} */
const accentVars = {
  50: 'rgb(var(--accent-50) / <alpha-value>)',
  100: 'rgb(var(--accent-100) / <alpha-value>)',
  200: 'rgb(var(--accent-200) / <alpha-value>)',
  300: 'rgb(var(--accent-300) / <alpha-value>)',
  400: 'rgb(var(--accent-400) / <alpha-value>)',
  500: 'rgb(var(--accent-500) / <alpha-value>)',
  600: 'rgb(var(--accent-600) / <alpha-value>)',
  700: 'rgb(var(--accent-700) / <alpha-value>)',
  800: 'rgb(var(--accent-800) / <alpha-value>)',
  900: 'rgb(var(--accent-900) / <alpha-value>)',
  950: 'rgb(var(--accent-950) / <alpha-value>)'
};

export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      borderRadius: {
        DEFAULT: '0.1875rem',
        md: '0.25rem',
        lg: '0.375rem',
        xl: '0.5rem',
        '2xl': '0.75rem',
        '3xl': '1rem'
      },
      colors: {
        orange: accentVars,
        brand: accentVars
      }
    }
  },
  plugins: []
};
