/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        // Paleta pastel dulce (Fresa con leche y malvavisco)
        brand: {
          50: '#fff5f7',
          100: '#ffe8ee',
          200: '#ffd4e0',
          300: '#fbaec5',
          400: '#f680a3',
          500: '#eb5e87', // Fresa pastel vibrante pero suave (no neón)
          600: '#d73e6b',
          700: '#b72851',
          800: '#992344',
          900: '#80213d',
        },
        // Menta pastel (refrescante)
        mint: {
          50: '#f0fdf9',
          100: '#ccfbf1',
          200: '#99f6e4',
          300: '#5eead4',
          400: '#2dd4bf',
          500: '#14b8a6',
        },
        // Acento lavanda pastel dulce
        accent: {
          50: '#fbf7ff',
          100: '#f5eeff',
          200: '#ecddff',
          300: '#dbc0fe',
          400: '#c398fd',
          500: '#a76ff7',
          600: '#8c48eb',
          700: '#7532cf',
          800: '#622aa9',
          900: '#512489',
        },
        // Tonos pastel complementarios para la confitería
        pastel: {
          cream: '#faf7f5',
          peach: '#ffe5d9',
          vanilla: '#fef9ef',
          yellow: '#fef08a',
          rose: '#fce7f3',
          blue: '#e0f2fe',
        },
      },
      fontFamily: {
        sans: ['Inter', 'system-ui', '-apple-system', 'sans-serif'],
      },
      animation: {
        'slide-in': 'slideIn 0.25s ease-out',
        'fade-in': 'fadeIn 0.2s ease-out',
        'scale-in': 'scaleIn 0.2s ease-out',
        'pulse-soft': 'pulseSoft 2s ease-in-out infinite',
      },
      keyframes: {
        slideIn: {
          '0%': { transform: 'translateX(100%)', opacity: '0' },
          '100%': { transform: 'translateX(0)', opacity: '1' },
        },
        fadeIn: {
          '0%': { opacity: '0' },
          '100%': { opacity: '1' },
        },
        scaleIn: {
          '0%': { transform: 'scale(0.95)', opacity: '0' },
          '100%': { transform: 'scale(1)', opacity: '1' },
        },
        pulseSoft: {
          '0%, 100%': { opacity: '1' },
          '50%': { opacity: '0.6' },
        },
      },
    },
  },
  plugins: [],
};
