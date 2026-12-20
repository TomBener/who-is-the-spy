/*
 * Two palettes behind one set of class names. Names follow the dark theme:
 * `noir` = surfaces (950 is the page; higher numbers sit further from it),
 * `paper` = text, `amber` = accent ink, `alert` = red ink.
 *
 * Dark is the default. Light applies when the phone prefers light (unless the
 * player pinned dark) or when the player pinned light; the pin is the
 * `data-theme` attribute on <html> (src/lib/theme.ts, index.html).
 *
 * Text tiers keep >= 4.5:1 on every surface from the page to noir-800 in both
 * themes (paper-ghost is decoration only, never text).
 */
const palettes = {
  dark: {
    // Near-black surfaces (warm-neutral, NOT blue); depth comes from hairline
    // borders, not gradients.
    'noir-950': '#0a0a0b',
    'noir-900': '#0f0f11',
    'noir-850': '#151517',
    'noir-800': '#1b1b1f',
    'noir-700': '#2a2a30',
    'noir-600': '#3c3c44',
    'noir-500': '#52525b',
    // Interrogation-lamp amber: the single hot accent.
    amber: '#f5a623',
    'amber-300': '#f9c662',
    'amber-400': '#f7b84b',
    'amber-600': '#d2860f',
    'amber-700': '#9c6309',
    // Alert red: used sparingly (eliminate / spy reveal).
    alert: '#e0524a',
    'alert-400': '#e86a63',
    'alert-600': '#b3322b',
    // Warm off-white "paper" text and its muted tiers.
    paper: '#ece8df',
    'paper-dim': '#a29e94',
    'paper-faint': '#8a867e',
    'paper-ghost': '#5f5c57',
  },
  light: {
    // Warm paper; surfaces step darker the further they sit from the page.
    'noir-950': '#f6f3ec',
    'noir-900': '#f0ece4',
    'noir-850': '#ebe6dc',
    'noir-800': '#e3ddd1',
    'noir-700': '#d3ccbe',
    'noir-600': '#a9a090',
    'noir-500': '#8f8676',
    // Amber and red are deepened so they still read as ink on paper. The
    // 300 tier points toward the text color in both themes.
    amber: '#8a4e00',
    'amber-300': '#6f3d00',
    'amber-400': '#7c4600',
    'amber-600': '#a35d00',
    'amber-700': '#b86c08',
    alert: '#b42318',
    'alert-400': '#c33a2e',
    'alert-600': '#8e1c13',
    paper: '#1f1c17',
    'paper-dim': '#555048',
    'paper-faint': '#67615a',
    'paper-ghost': '#a69e8f',
  },
};

// Lamp glow at the top of the page (body::before), per theme.
const spotlight = { dark: '0.09', light: '0.08' };

const channels = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)).join(' ');
const themeVars = (name) => ({
  ...Object.fromEntries(Object.entries(palettes[name]).map(([k, hex]) => [`--${k}`, channels(hex)])),
  '--spotlight-alpha': spotlight[name],
});
const v = (name) => `rgb(var(--${name}) / <alpha-value>)`;

/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  future: {
    // Touch screens keep :hover after a tap ("sticky hover"); only apply
    // hover styles on devices that can really hover.
    hoverOnlyWhenSupported: true,
  },
  theme: {
    extend: {
      // Every palette color is an `r g b` custom property (see `palettes`
      // below), so one class name serves both themes and alpha modifiers
      // like `border-amber/40` still work.
      colors: {
        noir: {
          950: v('noir-950'),
          900: v('noir-900'),
          850: v('noir-850'),
          800: v('noir-800'),
          700: v('noir-700'), // hairline borders
          600: v('noir-600'),
          500: v('noir-500'),
        },
        amber: {
          DEFAULT: v('amber'),
          300: v('amber-300'),
          400: v('amber-400'),
          500: v('amber'),
          600: v('amber-600'),
          700: v('amber-700'),
          // Fills that carry text (primary button, "your turn" chip): the
          // bright lamp amber in both themes, always with `text-on-amber`.
          fill: '#f5a623',
          'fill-hover': '#f7b84b',
          'fill-press': '#d2860f',
        },
        'on-amber': '#0a0a0b',
        alert: {
          DEFAULT: v('alert'),
          400: v('alert-400'),
          500: v('alert'),
          600: v('alert-600'),
        },
        paper: {
          DEFAULT: v('paper'),
          dim: v('paper-dim'),
          faint: v('paper-faint'),
          ghost: v('paper-ghost'),
        },
      },
      fontFamily: {
        sans: [
          '-apple-system', 'BlinkMacSystemFont', '"PingFang SC"', '"Hiragino Sans GB"',
          '"Microsoft YaHei"', '"Segoe UI"', 'Roboto', 'sans-serif',
        ],
        // The dossier voice. System mono → universal, fast, works offline / in CN.
        mono: [
          'ui-monospace', 'SFMono-Regular', '"SF Mono"', 'Menlo', 'Consolas',
          '"Liberation Mono"', '"PingFang SC"', 'monospace',
        ],
      },
      // Sharp. Override the soft defaults so nothing reads "pillowy".
      borderRadius: {
        none: '0px', sm: '2px', DEFAULT: '2px', md: '3px',
        lg: '4px', xl: '4px', '2xl': '5px', '3xl': '6px', full: '9999px',
      },
      boxShadow: {
        panel: '0 1px 0 0 rgba(0,0,0,0.5)',
      },
      transitionTimingFunction: {
        'out-quart': 'cubic-bezier(0.25, 1, 0.5, 1)',
        'out-expo': 'cubic-bezier(0.16, 1, 0.3, 1)',
      },
      keyframes: {
        'rise-in': {
          '0%': { opacity: '0', transform: 'translateY(8px)' },
          '100%': { opacity: '1', transform: 'translateY(0)' },
        },
        'fade-in': {
          '0%': { opacity: '0' },
          '100%': { opacity: '1' },
        },
        'stamp-in': {
          '0%': { opacity: '0', transform: 'scale(1.6) rotate(-12deg)' },
          '40%': { opacity: '1' },
          '100%': { opacity: '1', transform: 'scale(1) rotate(-6deg)' },
        },
        flicker: {
          '0%,18%,22%,25%,53%,57%,100%': { opacity: '1' },
          '20%,24%,55%': { opacity: '0.45' },
        },
        // "It's your turn": the speaker card's ring flares twice, then rests.
        'turn-flare': {
          '0%, 100%': { boxShadow: '0 0 0 0 rgb(245 166 35 / 0)' },
          '30%': { boxShadow: '0 0 0 6px rgb(245 166 35 / 0.28)' },
        },
        dots: {
          '0%, 100%': { opacity: '0.25' },
          '50%': { opacity: '1' },
        },
        // Bars grow to their own width (implicit end keyframe).
        'grow-x': {
          '0%': { transform: 'scaleX(0)' },
        },
      },
      animation: {
        'rise-in': 'rise-in 0.24s cubic-bezier(0.25, 1, 0.5, 1) both',
        'fade-in': 'fade-in 0.2s ease-out both',
        'stamp-in': 'stamp-in 0.38s cubic-bezier(0.16, 1, 0.3, 1) both',
        flicker: 'flicker 1.8s steps(1,end) 1',
        'turn-flare': 'turn-flare 0.9s cubic-bezier(0.25, 1, 0.5, 1) 2',
        dots: 'dots 1s ease-in-out infinite',
        'grow-x': 'grow-x 0.45s cubic-bezier(0.25, 1, 0.5, 1) backwards',
      },
    },
  },
  plugins: [
    ({ addBase }) => {
      addBase({
        ':root': themeVars('dark'),
        '@media (prefers-color-scheme: light)': {
          ':root:not([data-theme="dark"])': themeVars('light'),
        },
        ':root[data-theme="light"]': themeVars('light'),
        // Pieces that stay dark in both themes (the reveal card's black
        // redaction bar keeps light text on it).
        '.theme-dark': { ...themeVars('dark'), colorScheme: 'dark' },
      });
    },
  ],
};
