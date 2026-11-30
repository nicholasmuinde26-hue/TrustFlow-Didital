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
  mint: '#eff6ff', // primary-soft

  // Brand / actions (web light: --color-primary #2563eb)
  green: '#2563eb',   // primary action (kept key name for compatibility)
  deepGreen: '#1d4ed8',

  // Status
  orange: '#b45309',  // caution
  red: '#b91c1c',     // negative
  positive: '#15803d',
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

  orange: '#e3a542',     // --color-amber-deep-text
  red: '#f87171',
  positive: '#6ee0b6',
} as const;

export type ThemeTokens = { [K in keyof typeof lightTokens]: string };
