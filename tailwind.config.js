/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        /* I valori sono in src/index.css (variabili CSS) e li può cambiare l'admin dalla pagina Configurazione */
        'giallo-logo':    'rgb(var(--giallo-logo) / <alpha-value>)',
        'giallo-sfondo':  'rgb(var(--giallo-sfondo) / <alpha-value>)',
        'blu-logo':       'rgb(var(--blu-logo) / <alpha-value>)',
        'blu-sfondo':     'rgb(var(--blu-sfondo) / <alpha-value>)',
      },
      keyframes: {
        pulse: {
          '0%, 100%': { opacity: '1',   transform: 'scale(1)'    },
          '50%':      { opacity: '0.6', transform: 'scale(0.93)' },
        },
      },
      animation: {
        pulse: 'pulse 2s cubic-bezier(0.4, 0, 0.6, 1) infinite',
      },
    },
  },
  plugins: [],
};