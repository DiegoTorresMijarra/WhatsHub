/** @type {import('tailwindcss').Config} */
module.exports = {
  content: ['./src/**/*.{html,ts}'],
  // Ionic ya trae su propio reset: desactivamos el preflight de Tailwind.
  corePlugins: { preflight: false },
  theme: { extend: {} },
  plugins: [],
};
