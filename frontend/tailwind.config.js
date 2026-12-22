/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        // "Delivery Service" reference theme: white surfaces, sunny yellow + orange headline/accent, red badges, near-black ink.
        sun: { 50: "#FFFBEA", 100: "#FFF3C4", 300: "#FFDD66", 400: "#FFCA28", 500: "#FFB800", 600: "#F2A300" },
        ember: { 400: "#FFA23C", 500: "#FF9100", 600: "#F2780A", 700: "#D9630A" },
        chili: { 500: "#EF3F36", 600: "#D82E26" },
        ink: { 700: "#4A4A4A", 800: "#2B2B2B", 900: "#171717" },
        basil: { 500: "#2F9E52", 600: "#227B40" },
      },
      fontFamily: {
        display: ["Fredoka", "system-ui", "sans-serif"],
        hand: ["Caveat", "cursive"],
        sans: ["Inter", "system-ui", "sans-serif"],
      },
      boxShadow: {
        card: "0 1px 2px rgba(23,23,23,.05), 0 10px 26px -10px rgba(255,145,0,.18)",
        glow: "0 10px 34px -8px rgba(255,145,0,.55)",
      },
      backgroundImage: { "diag-band": "linear-gradient(100deg, #FF9100 0%, #FFB800 55%, #FFCA28 100%)" },
    },
  },
  plugins: [],
};
