import type { Config } from "tailwindcss";

const config: Config = {
  darkMode: ["class"],
  content: [
    "./src/pages/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/components/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/app/**/*.{js,ts,jsx,tsx,mdx}",
    // Category pill helpers live under lib — without this, bg-yellow-200 etc. never ship.
    "./src/lib/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  // Keep performance category pills even if a path is missed by content scan.
  safelist: [
    "border-yellow-600",
    "bg-yellow-200",
    "text-yellow-950",
    "border-purple-600",
    "bg-purple-200",
    "text-purple-950",
    "border-orange-600",
    "bg-orange-200",
    "text-orange-950",
    "border-blue-600",
    "bg-blue-200",
    "text-blue-950",
    "border-slate-600",
    "bg-slate-300",
    "text-slate-950",
    "border-slate-500",
    "bg-slate-200",
    "text-slate-900",
    "border-slate-400",
    "bg-slate-100",
    "text-slate-800",
    "border-green-600",
    "bg-green-200",
    "text-green-950",
    "border-indigo-600",
    "bg-indigo-200",
    "text-indigo-950",
    "border-teal-600",
    "bg-teal-200",
    "text-teal-950",
    "border-pink-500",
    "bg-pink-100",
    "text-pink-950",
    "border-amber-600",
    "bg-amber-200",
    "text-amber-950",
  ],
  theme: {
    extend: {
      colors: {
        border: "hsl(var(--border))",
        input: "hsl(var(--input))",
        ring: "hsl(var(--ring))",
        background: "hsl(var(--background))",
        foreground: "hsl(var(--foreground))",
        primary: {
          DEFAULT: "hsl(var(--primary))",
          foreground: "hsl(var(--primary-foreground))",
        },
        secondary: {
          DEFAULT: "hsl(var(--secondary))",
          foreground: "hsl(var(--secondary-foreground))",
        },
        muted: {
          DEFAULT: "hsl(var(--muted))",
          foreground: "hsl(var(--muted-foreground))",
        },
        accent: {
          DEFAULT: "hsl(var(--accent))",
          foreground: "hsl(var(--accent-foreground))",
        },
        destructive: {
          DEFAULT: "hsl(var(--destructive))",
          foreground: "hsl(var(--destructive-foreground))",
        },
        card: {
          DEFAULT: "hsl(var(--card))",
          foreground: "hsl(var(--card-foreground))",
        },
        navy: {
          950: "#071A36",
          900: "#0B2347",
          800: "#12345F",
          700: "#184A78",
        },
        pink: {
          600: "#B92378",
          500: "#CC2B85",
          400: "#E0449B",
          100: "#FBE4F1",
        },
      },
      boxShadow: {
        soft: "0 18px 50px rgba(7, 26, 54, 0.08)",
      },
      borderRadius: {
        lg: "var(--radius)",
        md: "calc(var(--radius) - 2px)",
        sm: "calc(var(--radius) - 4px)",
      },
    },
  },
  plugins: [],
};

export default config;
