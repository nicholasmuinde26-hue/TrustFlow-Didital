// Design tokens — mobile mirror of the web app's src/styles/variables.css.
// Web is canonical: light = slate/blue, dark = obsidian/mint.
// Keep key names stable; screens consume these via `colors` in ui.tsx.

export const lightTokens = {
  // Surfaces & text (web light: --background #f8fafc, --card #fff, --ink #0f172a)
  ink: '#0f172a',
  muted: '#64748b',
  paper: '#f8fafc',
  white: '#ffffff',
  line: '#e2e8f0',
  mint: '#DDF1E1', // primary-soft (green tint; legacy alias of chipGreen)

  // Brand / actions — VeriCircle forest green (was blue; renamed semantics
  // live alongside for new code: brand/brandStrong/surface/warning/danger)
  green: '#0F7A2A',     // primary action
  deepGreen: '#0A3F22', // dark banner / strong text-on-light
  brand: '#0F7A2A',
  brandStrong: '#0A3F22',
  surface: '#ffffff',
  surfaceAlt: '#F3F9F4',
  chipGreen: '#DDF1E1',
  chipTeal: '#D9F3EF',
  chipAmber: '#FDEBD3',
  chipRed: '#FBE3DC',
  inkGreen: '#0F6B26',
  mutedGreen: '#4F6455',

  // Status
  orange: '#b45309',  // caution
  red: '#b91c1c',     // negative
  positive: '#15803d',
  warning: '#9A4A0B',
  danger: '#A3330F',
} as const;

export const darkTokens = {
  // Web dark: obsidian canvas/cards, mint accent
  ink: '#e8f5ef',        // --color-mist
  muted: '#8aa79b',      // --color-mist-muted
  paper: '#0d1917',      // --color-obsidian canvas
  white: '#172623',      // --color-obsidian-card
  line: '#20342f',       // --color-obsidian-border
  mint: '#16352d',       // --color-mint-deep subtle fill

  green: '#6ee0b6',      // --color-mint accent
  deepGreen: '#59cfa0',  // --color-mint-hover
  brand: '#6ee0b6',
  brandStrong: '#59cfa0',
  surface: '#172623',
  surfaceAlt: '#16352d',
  chipGreen: '#16352d',
  chipTeal: '#14332f',
  chipAmber: '#3a2c14',
  chipRed: '#3a1d1d',
  inkGreen: '#6ee0b6',
  mutedGreen: '#8aa79b',

  orange: '#e3a542',     // --color-amber-deep-text
  red: '#f87171',
  positive: '#6ee0b6',
  warning: '#e3a542',
  danger: '#f87171',
} as const;

export type ThemeTokens = { [K in keyof typeof lightTokens]: string };
