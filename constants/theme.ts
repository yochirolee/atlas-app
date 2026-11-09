/**
 * Luma Design System — shadcn base-luma parity (OKLCH → hex)
 * Visual reference: neutral dark bg, elevated cards, white primary CTA, soft radii.
 *
 * Web token          → Mobile field
 * --background       → bg
 * --card             → card / surface
 * --border           → cardBorder
 * --primary          → primary (white btn dark / black btn light)
 * --primary-fg       → primaryText
 * --secondary        → elevated / chipBg
 * --muted-fg         → textMuted
 * --foreground       → textPrimary
 * --destructive      → red
 * --success          → green
 * --warning          → amber
 * --info             → cyan
 * --management       → purple
 * --input            → input
 * --popover          → popover
 */

// ─── Dark Theme (.dark) ──────────────────────────────────────────────────────
export const DarkColors = {
  // Core surfaces
  bg: '#0A0A0A',
  surface: '#171717',
  card: '#171717',
  cardBorder: 'rgba(255,255,255,0.10)',
  elevated: '#262626',
  popover: '#171717',
  input: 'rgba(255,255,255,0.15)',

  // Primary — inverted in dark (light button on dark bg). Use primaryText for labels/icons ON primary.
  primary: '#FAFAFA',
  primaryText: '#171717',
  secondary: '#262626',
  secondaryText: '#FAFAFA',

  // Interactive states
  chipBg: '#262626',
  hoverGray: '#262626',
  hoverLight: '#171717',

  // Semantic status colors
  green: '#00A63E',
  greenDim: 'rgba(0,166,62,0.15)',
  amber: '#FD9A00',
  amberDim: 'rgba(253,154,0,0.15)',
  red: '#FF6467',
  redDim: 'rgba(255,100,103,0.15)',
  purple: '#C27AFF',
  purpleDim: 'rgba(194,122,255,0.15)',

  // Text hierarchy
  textPrimary: '#FAFAFA',
  textSecondary: '#D4D4D4',
  textMuted: '#A3A3A3',

  // Tab bar
  tabBar: '#0A0A0A',
  tabBarBorder: 'rgba(255,255,255,0.10)',

  // Shadows — Luma is mostly flat; borders do the layering
  shadowColor: 'rgba(0,0,0,0.25)',

  // Switch (shadcn Luma: inverted thumb when ON)
  switchTrackOff: '#262626',
  switchTrackOn: '#FAFAFA',
  switchThumbOff: '#FAFAFA',
  switchThumbOn: '#171717',

  // Legacy aliases (info blue)
  cyan: '#51A2FF',
  cyanLight: '#7AB8FF',
  cyanDim: 'rgba(81,162,255,0.12)',
  cyanBorder: 'rgba(81,162,255,0.25)',
};

// ─── Light Theme (:root) ─────────────────────────────────────────────────────
// Apple-style grouped surfaces: soft gray canvas + pure white cards.
export const LightColors = {
  // Core surfaces
  bg: '#F2F2F7',
  surface: '#F2F2F7',
  card: '#FFFFFF',
  cardBorder: 'rgba(0,0,0,0.06)',
  elevated: '#EBEBF0',
  popover: '#FFFFFF',
  input: '#E5E5EA',

  // Primary — near-black neutral
  primary: '#171717',
  primaryText: '#FAFAFA',
  secondary: '#EBEBF0',
  secondaryText: '#171717',

  // Interactive states
  chipBg: '#EBEBF0',
  hoverGray: '#EBEBF0',
  hoverLight: '#FFFFFF',

  // Semantic status colors
  green: '#008236',
  greenDim: 'rgba(0,130,54,0.12)',
  amber: '#E17100',
  amberDim: 'rgba(225,113,0,0.12)',
  red: '#E7000B',
  redDim: 'rgba(231,0,11,0.12)',
  purple: '#8200DB',
  purpleDim: 'rgba(130,0,219,0.12)',

  // Text hierarchy
  textPrimary: '#0A0A0A',
  textSecondary: '#525252',
  textMuted: '#737373',

  // Tab bar
  tabBar: '#FFFFFF',
  tabBarBorder: 'rgba(0,0,0,0.08)',

  // Shadows — light separation; bg/card contrast does most of the work
  shadowColor: 'rgba(0,0,0,0.05)',

  // Switch
  switchTrackOff: '#E5E5EA',
  switchTrackOn: '#171717',
  switchThumbOff: '#FFFFFF',
  switchThumbOn: '#FAFAFA',

  // Legacy aliases (info blue)
  cyan: '#1447E6',
  cyanLight: '#3B6FF0',
  cyanDim: 'rgba(20,71,230,0.08)',
  cyanBorder: 'rgba(20,71,230,0.20)',
};

// Default static export for files that haven't migrated to useTheme() yet
export const Colors = DarkColors;

export const Fonts = {
  heading: 'System',
  body: 'System',
};

export const Spacing = {
  xs: 4,
  sm: 8,
  md: 16,
  lg: 24,
  xl: 32,
  xxl: 48,
};

/** Luma radii — base 10px + scaled 2xl/3xl/4xl from globals.css */
export const Radius = {
  sm: 6,
  md: 8,
  lg: 10,
  xl: 14,
  '2xl': 18,
  '3xl': 22,
  '4xl': 26,
  /** Default for cards/panels (reference uses soft large corners) */
  card: 18,
  /** Shared by text fields + primary buttons so controls feel one family */
  control: 18,
  pill: 999,
  full: 9999,
};

export const Shadows = {
  card: {
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.04,
    shadowRadius: 4,
    elevation: 1,
  },
  elevated: {
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.06,
    shadowRadius: 8,
    elevation: 2,
  },
  subtle: {
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0,
    shadowRadius: 0,
    elevation: 0,
  },
};

export type AppColors = typeof DarkColors;
