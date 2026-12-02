/**
 * Design tokens. One monochrome palette pair (white on black, black on white)
 * with a single neon accent, one spacing scale, one radius scale and one type
 * scale, so screens never invent values. The brand colour for the documents
 * themselves comes from the business profile.
 */

export type ThemeMode = 'light' | 'dark' | 'system';
export type ResolvedTheme = 'light' | 'dark';

/**
 * The four accents the Appearance setting offers. `fill` is the neon itself,
 * `textLight` is the readable version on white and `textDark` the readable
 * version on black, so accent text always clears 4.5:1.
 */
export type AccentId = 'mint' | 'blue' | 'lime' | 'violet';

export interface AccentOption {
  id: AccentId;
  label: string;
  fill: string;
  textLight: string;
  textDark: string;
}

export const ACCENTS: AccentOption[] = [
  { id: 'mint', label: 'Cyan mint', fill: '#27E8C8', textLight: '#00806B', textDark: '#27E8C8' },
  {
    id: 'blue',
    label: 'Electric blue',
    fill: '#3B8BFF',
    textLight: '#1B5AC4',
    textDark: '#6FABFF',
  },
  { id: 'lime', label: 'Lime', fill: '#B6F23A', textLight: '#4F6E00', textDark: '#B6F23A' },
  { id: 'violet', label: 'Violet', fill: '#9B7BFF', textLight: '#5F3CC9', textDark: '#B9A3FF' },
];

export const DEFAULT_ACCENT: AccentId = 'mint';

/** Text on a neon fill is always near-black: every accent here is a light tint. */
const ON_NEON = '#021412';

export interface Palette {
  background: string;
  surface: string;
  surfaceMuted: string;
  border: string;
  text: string;
  textMuted: string;
  /** Monochrome action colour, kept for quiet selected states. */
  accent: string;
  accentSoft: string;
  onAccent: string;
  danger: string;
  dangerSoft: string;
  warning: string;
  warningSoft: string;
  success: string;
  successSoft: string;
  skeleton: string;
  overlay: string;
  /** Inverse surface used for hero cards: black in light mode, white in dark. */
  inverse: string;
  onInverse: string;
  inverseMuted: string;
  /** Hairline on an inverse surface, faint enough not to glare on a hero. */
  inverseBorder: string;
  /** Fill only: primary buttons, active tab dot, rings, progress, focus border. */
  neon: string;
  /** Accent text and icons on the page background, contrast-checked per theme. */
  neonText: string;
  /** Chip and tile backgrounds. */
  neonSoft: string;
  /** Glows and shadows. */
  neonGlow: string;
  /** Text on a neon fill. */
  onNeon: string;
  /** Faint top highlight on a card in dark mode; transparent in light mode. */
  sheen: string;
}

/** Everything except the accent, which is layered on per appearance choice. */
type NeutralPalette = Omit<Palette, 'neon' | 'neonText' | 'neonSoft' | 'neonGlow' | 'onNeon'>;

const NEUTRALS: Record<ResolvedTheme, NeutralPalette> = {
  light: {
    background: '#FFFFFF',
    surface: '#FFFFFF',
    surfaceMuted: '#F4F4F4',
    border: '#E5E5E5',
    text: '#0A0A0A',
    textMuted: '#5F5F5F',
    accent: '#0A0A0A',
    accentSoft: '#F2F2F2',
    onAccent: '#FFFFFF',
    danger: '#B3261E',
    dangerSoft: '#F9E9E7',
    warning: '#7A5B00',
    warningSoft: '#F8F2DC',
    success: '#0A0A0A',
    successSoft: '#F2F2F2',
    skeleton: '#EDEDED',
    overlay: 'rgba(10, 10, 10, 0.55)',
    inverse: '#0A0A0A',
    onInverse: '#FFFFFF',
    inverseMuted: 'rgba(255, 255, 255, 0.62)',
    inverseBorder: 'rgba(255, 255, 255, 0.16)',
    sheen: 'transparent',
  },
  dark: {
    background: '#000000',
    surface: '#0B0B0B',
    surfaceMuted: '#151515',
    border: '#262626',
    text: '#FAFAFA',
    textMuted: '#A3A3A3',
    accent: '#FAFAFA',
    accentSoft: '#1C1C1C',
    onAccent: '#0A0A0A',
    danger: '#FF7A70',
    dangerSoft: '#2A1412',
    warning: '#E8C877',
    warningSoft: '#2A2410',
    success: '#FAFAFA',
    successSoft: '#1C1C1C',
    skeleton: '#1A1A1A',
    overlay: 'rgba(0, 0, 0, 0.72)',
    inverse: '#FAFAFA',
    onInverse: '#0A0A0A',
    inverseMuted: 'rgba(10, 10, 10, 0.62)',
    inverseBorder: 'rgba(10, 10, 10, 0.14)',
    sheen: 'rgba(255, 255, 255, 0.06)',
  },
};

/** `#RRGGBB` plus an alpha, for the soft accent tints and glows. */
export function hexToRgba(hex: string, alpha: number): string {
  const clean = /^#[0-9a-fA-F]{6}$/.test(hex) ? hex.slice(1) : '27E8C8';
  const r = Number.parseInt(clean.slice(0, 2), 16);
  const g = Number.parseInt(clean.slice(2, 4), 16);
  const b = Number.parseInt(clean.slice(4, 6), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

export function isAccentId(value: string | null): value is AccentId {
  return ACCENTS.some((accent) => accent.id === value);
}

export function accentFor(id: AccentId): AccentOption {
  return ACCENTS.find((accent) => accent.id === id) ?? (ACCENTS[0] as AccentOption);
}

export function paletteFor(theme: ResolvedTheme, accentId: AccentId = DEFAULT_ACCENT): Palette {
  const accent = accentFor(accentId);
  return {
    ...NEUTRALS[theme],
    neon: accent.fill,
    neonText: theme === 'dark' ? accent.textDark : accent.textLight,
    neonSoft: hexToRgba(accent.fill, theme === 'dark' ? 0.12 : 0.1),
    neonGlow: hexToRgba(accent.fill, theme === 'dark' ? 0.35 : 0.25),
    onNeon: ON_NEON,
  };
}

/** The default appearance, for callers that cannot read the provider. */
export const palettes: Record<ResolvedTheme, Palette> = {
  light: paletteFor('light'),
  dark: paletteFor('dark'),
};

export const spacing = {
  xs: 4,
  sm: 8,
  md: 12,
  gutter: 20,
  lg: 16,
  xl: 24,
  xxl: 32,
} as const;

export const radius = {
  sm: 6,
  md: 10,
  input: 14,
  lg: 14,
  card: 20,
  xl: 20,
  pill: 999,
} as const;

/**
 * Every timing in the app. `micro` is a press, `standard` a section arriving,
 * `emphasis` a hero moment; the one spring is what makes presses feel physical.
 */
export const motion = {
  /** One page change, on every platform and in the tab bar. */
  screen: 300,
  micro: 120,
  standard: 240,
  emphasis: 420,
  /** Each section of a staggered entrance. */
  stagger: 60,
  /** Numbers counting up, and rings and sparklines drawing in. */
  countUp: 700,
  drawIn: 700,
  /** The Home centre button's glow pulse. */
  pulse: 3000,
  skeleton: 1400,
  spring: { damping: 18, stiffness: 220, mass: 1 },
} as const;

export const fonts = {
  body: 'Inter_400Regular',
  bodyMedium: 'Inter_500Medium',
  bodySemibold: 'Inter_600SemiBold',
  heading: 'Manrope_700Bold',
  headingSemibold: 'Manrope_600SemiBold',
  headingMedium: 'Manrope_500Medium',
} as const;

export const typeScale = {
  hero: { fontFamily: fonts.heading, fontSize: 46, lineHeight: 52, letterSpacing: -1.8 },
  display: { fontFamily: fonts.heading, fontSize: 32, lineHeight: 38, letterSpacing: -0.7 },
  title: { fontFamily: fonts.heading, fontSize: 26, lineHeight: 32, letterSpacing: -0.5 },
  section: { fontFamily: fonts.headingSemibold, fontSize: 18, lineHeight: 24 },
  body: { fontFamily: fonts.body, fontSize: 15, lineHeight: 22 },
  bodyStrong: { fontFamily: fonts.bodySemibold, fontSize: 15, lineHeight: 22 },
  small: { fontFamily: fonts.bodyMedium, fontSize: 13, lineHeight: 18 },
  tiny: { fontFamily: fonts.bodySemibold, fontSize: 11, lineHeight: 14 },
  eyebrow: {
    fontFamily: fonts.bodySemibold,
    fontSize: 10,
    lineHeight: 14,
    letterSpacing: 1.6,
    textTransform: 'uppercase' as const,
  },
  money: { fontFamily: fonts.heading, fontSize: 34, lineHeight: 40, letterSpacing: -1 },
  moneySmall: { fontFamily: fonts.heading, fontSize: 22, lineHeight: 28, letterSpacing: -0.4 },
} as const;

/** Default brand colour for printed documents, used until a business picks one. */
export const DEFAULT_BRAND_COLOR = '#0A0A0A';

/** An ordered monochrome ramp, so the picker reads as a scale, not a jumble. */
export const BRAND_SWATCHES = [
  '#0A0A0A',
  '#1C1C1C',
  '#2E2E2E',
  '#444444',
  '#5C5C5C',
  '#767676',
] as const;

function channel(value: number): number {
  const srgb = value / 255;
  return srgb <= 0.03928 ? srgb / 12.92 : ((srgb + 0.055) / 1.055) ** 2.4;
}

/** Relative luminance of a #RRGGBB colour, for readable text on brand colours. */
export function luminance(hex: string): number {
  const clean = /^#[0-9a-fA-F]{6}$/.test(hex) ? hex.slice(1) : '0A0A0A';
  const r = Number.parseInt(clean.slice(0, 2), 16);
  const g = Number.parseInt(clean.slice(2, 4), 16);
  const b = Number.parseInt(clean.slice(4, 6), 16);
  return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
}

/** White or near-black text on a brand colour, whichever has more contrast. */
export function readableOn(hex: string): string {
  const l = luminance(hex);
  const onWhite = 1.05 / (l + 0.05);
  const onBlack = (l + 0.05) / 0.05;
  return onWhite >= onBlack ? '#FFFFFF' : '#0A0A0A';
}

/** A darker or lighter variant of a brand colour for borders and tints. */
export function mixWith(hex: string, target: string, amount: number): string {
  const parse = (value: string): [number, number, number] => [
    Number.parseInt(value.slice(1, 3), 16),
    Number.parseInt(value.slice(3, 5), 16),
    Number.parseInt(value.slice(5, 7), 16),
  ];
  const [r1, g1, b1] = parse(hex);
  const [r2, g2, b2] = parse(target);
  const mix = (a: number, b: number): string =>
    Math.round(a + (b - a) * amount)
      .toString(16)
      .padStart(2, '0');
  return `#${mix(r1, r2)}${mix(g1, g2)}${mix(b1, b2)}`;
}

export type StatusTone = 'neutral' | 'accent' | 'success' | 'warning' | 'danger';

const STATUS_TONES: Record<string, StatusTone> = {
  draft: 'neutral',
  sent: 'neutral',
  partial: 'warning',
  overdue: 'danger',
  paid: 'accent',
  void: 'neutral',
  expired: 'warning',
};

export function statusTone(status: string): StatusTone {
  return STATUS_TONES[status] ?? 'neutral';
}
