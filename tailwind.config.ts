import type { Config } from 'tailwindcss';

const config: Config = {
  content: [
    './src/pages/**/*.{js,ts,jsx,tsx,mdx}',
    './src/components/**/*.{js,ts,jsx,tsx,mdx}',
    './src/app/**/*.{js,ts,jsx,tsx,mdx}',
  ],
  theme: {
    extend: {
      colors: {
        seedora: {
          950: '#022b1c',
          900: '#034f33',
          800: '#056340',
          700: '#0a7a50',
          100: '#e6f3ec',
          50: '#f3f9f6',
          cream: '#fae5be',
          creamDark: '#f0cf92',
          creamLight: '#fdf7eb',
        },
      },
      fontFamily: {
        sans: ['Cairo', 'system-ui', 'sans-serif'],
      },
    },
  },
  plugins: [],
};

export default config;
