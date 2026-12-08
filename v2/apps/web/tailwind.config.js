/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      // Cores herdadas do app atual (frontend/public/styles/main.css): azul e laranja do Rocket League.
      colors: {
        brand: {
          blue: '#2563eb',
          orange: '#f97316',
          gold: '#eab308',
        },
      },
    },
  },
  plugins: [],
};
