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
      colors: {
        // Near-black surfaces (warm-neutral, NOT blue). Depth comes from hairline
        // borders, not gradients.
        noir: {
          950: '#0a0a0b',
          900: '#0f0f11',
          850: '#151517',
          800: '#1b1b1f',
          700: '#2a2a30', // hairline borders
          600: '#3c3c44',
          500: '#52525b',
        },
        // Interrogation-lamp amber — the single hot accent.
        amber: {
          DEFAULT: '#f5a623',
          300: '#f9c662',
          400: '#f7b84b',
          500: '#f5a623',
          600: '#d2860f',
          700: '#9c6309',
        },
        // Alert red — used sparingly (eliminate / spy reveal).
        alert: {
          DEFAULT: '#e0524a',
          400: '#e86a63',
          500: '#e0524a',
          600: '#b3322b',
        },
        // Warm off-white "paper" text + muted tiers. dim and faint both stay
        // >= 4.5:1 on every noir surface (800 and darker), so secondary text
        // is still readable; ghost is for decoration only, never for text.
        paper: {
          DEFAULT: '#ece8df',
          dim: '#a29e94',
          faint: '#8a867e',
          ghost: '#5f5c57',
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
          '0%, 100%': { boxShadow: '0 0 0 0 rgba(245,166,35,0)' },
          '30%': { boxShadow: '0 0 0 6px rgba(245,166,35,0.28)' },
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
  plugins: [],
};
