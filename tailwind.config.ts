import type { Config } from 'tailwindcss';

const config: Config = {
  content: [
    './src/pages/**/*.{js,ts,jsx,tsx,mdx}',
    './src/components/**/*.{js,ts,jsx,tsx,mdx}',
    './src/app/**/*.{js,ts,jsx,tsx,mdx}',
    './src/config/**/*.{js,ts,jsx,tsx,mdx}',
  ],
  theme: {
    extend: {
      colors: {
        paper: 'var(--color-paper)',
        cardwarm: 'var(--color-cardwarm)',
        cocoa: 'var(--color-cocoa)',
        cocoasoft: 'var(--color-cocoasoft)',
        cocoamuted: 'var(--color-cocoamuted)',
        pastelpink: 'var(--color-pastelpink)',
        pastelpinklight: 'var(--color-pastelpinklight)',
        pastelmint: 'var(--color-pastelmint)',
        pastelmintlight: 'var(--color-pastelmintlight)',
        pastelyellow: 'var(--color-pastelyellow)',
        pastelyellowlight: 'var(--color-pastelyellowlight)',
        pastelblue: 'var(--color-pastelblue)',
        pastelbluelight: 'var(--color-pastelbluelight)',
        pastelpeach: 'var(--color-pastelpeach)',
        pastellavender: 'var(--color-pastellavender)',
      },
      fontFamily: {
        display: ['var(--font-fredoka)', 'cursive', 'sans-serif'],
        body: ['var(--font-quicksand)', 'sans-serif'],
      },
      boxShadow: {
        card: '3px 5px 0px rgba(74, 62, 61, 0.14)',
        cardhover: '4px 7px 0px rgba(74, 62, 61, 0.18)',
        sticker: '0 0 0 3px #FFFFFF, 2px 4px 0px rgba(74, 62, 61, 0.18)',
        stickerhover: '0 0 0 3px #FFFFFF, 3px 6px 0px rgba(74, 62, 61, 0.22)',
        fab: '0 0 0 4px #FFFFFF, 4px 6px 0px rgba(74, 62, 61, 0.22)',
      },
    },
  },
  plugins: [],
};

export default config;
