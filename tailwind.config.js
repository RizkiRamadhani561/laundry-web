/** @type {import('tailwindcss').Config} */
module.exports = {
  content: [
    "./src/**/*.{js,jsx,ts,tsx}",
    "./public/index.html",
  ],
  theme: {
    extend: {
      colors: {
        primary: '#1E40AF',
        secondary: '#3B82F6',
      },
    },
  },
  plugins: [
    require("tailwindcss-animate"),  // <--- Tambahkan ini
  ],
}
