/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{js,ts,jsx,tsx}"],
  theme: {
    extend: {
      colors: {
        turf: {
          deep: "#E6FCE0",
          mid: "#F2FFF0",
          elevated: "#FAFFF9",
          hover: "#CEF7C3",
          green: "#45C428",
          parrot: "#5CE13D",
          dark: "#1B6B32",
        },
        pitch: {
          clay: "#E6CFA7",
          soil: "#8D6234",
          ink: "#3E260E",
        },
        leather: {
          red: "#D92D34",
          dark: "#A91B21",
        },
        sky: {
          day: "#0284C7",
          soft: "#E0F2FE",
        },
        cream: {
          DEFAULT: "#11311E",
          muted: "#4B6B58",
        },
        gold: {
          DEFAULT: "#C27D16",
          bright: "#D97706",
        },
      },
      fontFamily: {
        sans: ["Inter", "Segoe UI", "system-ui", "-apple-system", "sans-serif"],
        mono: ["JetBrains Mono", "Cascadia Code", "ui-monospace", "SFMono-Regular", "monospace"],
      },
    },
  },
  plugins: [],
};
