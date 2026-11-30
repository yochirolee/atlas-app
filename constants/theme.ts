/**
 * Atlas Design System — Apple-style grouped surfaces with a blue accent.
 *
 * Light: soft gray canvas (#F2F2F7) + pure white cards, separated by a whisper shadow.
 * Dark:  true black canvas + #1C1C1E cards, separated by surface contrast.
 *
 * Token          → Usage
 * bg             → screen canvas
 * card / surface → grouped cards, sheets
 * elevated       → nested fills inside cards (chips, inputs, icon wells)
 * primary        → accent: CTAs, active tabs, toggles, links, timeline nodes
 * primaryText    → labels/icons ON primary
 * primaryDim     → tinted accent fill (soft buttons, icon wells, selected rows)
 * green/amber/red/purple → package status semantics only (never the accent)
 */

// ─── Dark Theme ──────────────────────────────────────────────────────────────
export const DarkColors = {
  // Core surfaces
  bg: '#000000',
  surface: '#1C1C1E',
  card: '#1C1C1E',
  cardBorder: 'rgba(255,255,255,0.07)',
  separator: 'rgba(84,84,88,0.55)',
  elevated: '#2C2C2E',
  popover: '#1C1C1E',
  input: '#2C2C2E',

  // Accent
  primary: '#0A84FF',
  primaryText: '#FFFFFF',
  primaryDim: 'rgba(10,132,255,0.18)',
  secondary: '#2C2C2E',
  secondaryText: '#FFFFFF',

  // Interactive states
  chipBg: '#2C2C2E',
  hoverGray: '#2C2C2E',
  hoverLight: '#1C1C1E',

  // Semantic status colors
  green: '#30D158',
  greenDim: 'rgba(48,209,88,0.16)',
  amber: '#FF9F0A',
  amberDim: 'rgba(255,159,10,0.16)',
  red: '#FF453A',
  redDim: 'rgba(255,69,58,0.16)',
  purple: '#BF5AF2',
  purpleDim: 'rgba(191,90,242,0.16)',

  // Text hierarchy
  textPrimary: '#FFFFFF',
  textSecondary: '#D1D1D6',
  textMuted: '#8E8E93',

  // Tab bar
  tabBar: '#121214',
  tabBarBorder: 'rgba(255,255,255,0.08)',

  shadowColor: 'rgba(0,0,0,0.4)',

  // Switch — iOS style: accent track, white thumb
  switchTrackOff: '#39393D',
  switchTrackOn: '#0A84FF',
  switchThumbOff: '#FFFFFF',
  switchThumbOn: '#FFFFFF',

  // Info (aligned with accent)
  cyan: '#64D2FF',
  cyanLight: '#8ADDFF',
  cyanDim: 'rgba(100,210,255,0.14)',
  cyanBorder: 'rgba(100,210,255,0.28)',
};

// ─── Light Theme ─────────────────────────────────────────────────────────────
export const LightColors: AppColors = {
  // Core surfaces
  bg: '#F2F2F7',
  surface: '#F2F2F7',
  card: '#FFFFFF',
  cardBorder: 'rgba(0,0,0,0.05)',
  separator: 'rgba(60,60,67,0.16)',
  elevated: '#F2F2F7',
  popover: '#FFFFFF',
  input: '#F2F2F7',

  // Accent
  primary: '#007AFF',
  primaryText: '#FFFFFF',
  primaryDim: 'rgba(0,122,255,0.10)',
  secondary: '#EBEBF0',
  secondaryText: '#0A0A0A',

  // Interactive states
  chipBg: '#EBEBF0',
  hoverGray: '#EBEBF0',
  hoverLight: '#FFFFFF',

  // Semantic status colors
  green: '#248A3D',
  greenDim: 'rgba(36,138,61,0.12)',
  amber: '#C93400',
  amberDim: 'rgba(201,52,0,0.10)',
  red: '#D70015',
  redDim: 'rgba(215,0,21,0.10)',
  purple: '#8944AB',
  purpleDim: 'rgba(137,68,171,0.12)',

  // Text hierarchy
  textPrimary: '#0A0A0A',
  textSecondary: '#3C3C43',
  textMuted: '#8A8A8E',

  // Tab bar
  tabBar: '#FFFFFF',
  tabBarBorder: 'rgba(0,0,0,0.06)',

  shadowColor: 'rgba(0,0,0,0.06)',

  // Switch
  switchTrackOff: '#E9E9EA',
  switchTrackOn: '#007AFF',
  switchThumbOff: '#FFFFFF',
  switchThumbOn: '#FFFFFF',

  // Info
  cyan: '#0071A4',
  cyanLight: '#32ADE6',
  cyanDim: 'rgba(0,113,164,0.10)',
  cyanBorder: 'rgba(0,113,164,0.22)',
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

export const Radius = {
  sm: 6,
  md: 10,
  lg: 12,
  xl: 16,
  '2xl': 20,
  '3xl': 24,
  '4xl': 28,
  /** Grouped cards / panels */
  card: 22,
  /** Text fields + primary buttons share one radius family */
  control: 14,
  pill: 999,
  full: 9999,
};

export const Shadows = {
  card: {
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 10,
    elevation: 1,
  },
  elevated: {
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.08,
    shadowRadius: 18,
    elevation: 3,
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
