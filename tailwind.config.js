/** @type {import('tailwindcss').Config} */
export default {
  darkMode: ["class", '[data-theme="dark"]'],
  content: ["./index.html", "./frontend/src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        brand: "#14B8A6",
        ink: "#111827",
        paper: "#FFFFFF",
        mist: "#F3F4F6",
      },
      fontFamily: {
        sans: ["Inter", "Tajawal", "Cairo", "sans-serif"],
      },
      boxShadow: {
        card: "0 16px 48px rgba(17, 24, 39, .08)",
      },
    },
  },
  plugins: [],
};
