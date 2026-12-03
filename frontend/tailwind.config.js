/** @type {import('tailwindcss').Config} */
module.exports = {
  darkMode: 'class',
  content: [
    './app/**/*.{js,jsx,ts,tsx}',
    './components/**/*.{js,jsx,ts,tsx}',
    './componentes/**/*.{js,jsx,ts,tsx}',
    './tema/**/*.{js,jsx,ts,tsx}',
  ],
  presets: [require('nativewind/preset')],
  theme: {
    extend: {
      colors: {
        marca: {
          50: '#EFF6FF',
          100: '#DBEAFE',
          500: '#2563EB',
          600: '#1D4ED8',
          700: '#1E40AF',
          800: '#1E3A8A',
          900: '#0F2942',
          950: '#0B1F3A',
        },
        superficie: '#FFFFFF',
        fondo: '#F1F5F9',
        borde: '#E2E8F0',
      },
    },
  },
  plugins: [],
};
