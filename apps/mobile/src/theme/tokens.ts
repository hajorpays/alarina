import { Platform, type TextStyle } from 'react-native';

/**
 * Alárinà native design tokens (ADR 0025, redesigned for ADR 0031).
 *
 * Apple HIG structure: system-style neutrals in light and dark variants, one brand accent (a warm
 * coral red, after the product owner's Dribbble reference), and glass materials over photos. The
 * app follows the phone's appearance setting, as HIG expects. Android shares the same look.
 */
const light = {
  tint: '#F2454B', // coral red accent
  tintPressed: '#D6363C',
  onTint: '#FFFFFF',
  tintedFill: 'rgba(242, 69, 75, 0.12)',

  background: '#F6F5F8',
  surface: '#FFFFFF',
  surfacePressed: '#EFEDF2',
  elevated: '#FFFFFF',

  label: '#111114',
  secondaryLabel: 'rgba(17, 17, 20, 0.6)',
  tertiaryLabel: 'rgba(17, 17, 20, 0.3)',
  placeholder: 'rgba(17, 17, 20, 0.32)',
  separator: 'rgba(17, 17, 20, 0.08)',

  fill: 'rgba(17, 17, 20, 0.05)',
  fillStrong: 'rgba(17, 17, 20, 0.09)',
  bubbleTheirs: '#EFEDF2',
  /** Chat (WhatsApp-like): wallpaper and the two bubbles. */
  chatWall: '#F4EFEA',
  bubbleMine: '#FFDCD8',
  bubbleIn: '#FFFFFF',
  readTick: '#34B7F1',

  red: '#E5372F',
  green: '#22B573',
  orange: '#F08A1C',
  yellow: '#F5BE2E',
  blue: '#3A7BF7',
  gray: '#8D8A96',

  ink: '#111114',
  onInk: '#FFFFFF',
  indigo: '#5B4BDB',
  plum: '#8A55D6',
  rose: '#F0607E',
  marigold: '#F5A524',

  peach: '#FFE6DE',
  blush: '#FFE3E6',
  lilac: '#ECE5FF',
  mint: '#DDF5EA',
  sky: '#DDEBFF',
  butter: '#FFF2CC',

  onIndigo: '#111114',
  onIndigoSecondary: 'rgba(17, 17, 20, 0.6)',
  shadow: 'rgba(20, 10, 30, 0.10)',

  /** Glass over content: tint for the blur fallback and the hairline around it. */
  glass: 'rgba(255, 255, 255, 0.55)',
  glassBorder: 'rgba(255, 255, 255, 0.6)',
};

const dark: typeof light = {
  tint: '#FF4F55',
  tintPressed: '#E8434A',
  onTint: '#FFFFFF',
  tintedFill: 'rgba(255, 79, 85, 0.18)',

  background: '#0E0E10',
  surface: '#1A1A1D',
  surfacePressed: '#242428',
  elevated: '#202024',

  label: '#F5F5F7',
  secondaryLabel: 'rgba(245, 245, 247, 0.62)',
  tertiaryLabel: 'rgba(245, 245, 247, 0.32)',
  placeholder: 'rgba(245, 245, 247, 0.34)',
  separator: 'rgba(255, 255, 255, 0.1)',

  fill: 'rgba(255, 255, 255, 0.07)',
  fillStrong: 'rgba(255, 255, 255, 0.12)',
  bubbleTheirs: '#242428',
  chatWall: '#0C0C0E',
  bubbleMine: '#6B2327',
  bubbleIn: '#1F1F23',
  readTick: '#53BDEB',

  red: '#FF453A',
  green: '#30D158',
  orange: '#FF9F0A',
  yellow: '#FFD60A',
  blue: '#0A84FF',
  gray: '#8E8E93',

  ink: '#F5F5F7',
  onInk: '#111114',
  indigo: '#7D6FF0',
  plum: '#A77BEA',
  rose: '#FF7A93',
  marigold: '#FFB340',

  peach: '#3A2620',
  blush: '#3A2226',
  lilac: '#2A2440',
  mint: '#1C3329',
  sky: '#1C2A40',
  butter: '#3A3220',

  onIndigo: '#F5F5F7',
  onIndigoSecondary: 'rgba(245, 245, 247, 0.62)',
  shadow: 'rgba(0, 0, 0, 0.4)',

  glass: 'rgba(30, 30, 34, 0.55)',
  glassBorder: 'rgba(255, 255, 255, 0.12)',
};

export const palette = { light, dark } as const;

/** Soft washes for empty states and tiles. */
export const gradients = {
  aura: ['#FFE6DE', '#FFE3E6', '#ECE5FF'] as const,
  morning: ['#FFF2CC', '#FFE6DE', '#FFE3E6'] as const,
  lavender: ['#ECE5FF', '#DDEBFF', '#F6F5F8'] as const,
  fresh: ['#DDF5EA', '#DDEBFF', '#ECE5FF'] as const,
};
export type GradientName = keyof typeof gradients;

export type Palette = { [K in keyof typeof light]: string };
export type ColorName = keyof Palette;

/**
 * HIG text styles at the default (Large) Dynamic Type size. Tracking values are SF Pro's;
 * they're applied on iOS only, because Android's system font has its own metrics.
 */
const ramp = {
  largeTitle: { fontSize: 34, lineHeight: 41, tracking: 0.4, weight: '700' },
  title1: { fontSize: 28, lineHeight: 34, tracking: 0.38, weight: '700' },
  title2: { fontSize: 22, lineHeight: 28, tracking: -0.26, weight: '700' },
  title3: { fontSize: 20, lineHeight: 25, tracking: -0.45, weight: '600' },
  headline: { fontSize: 17, lineHeight: 22, tracking: -0.43, weight: '600' },
  body: { fontSize: 17, lineHeight: 22, tracking: -0.43, weight: '400' },
  callout: { fontSize: 16, lineHeight: 21, tracking: -0.31, weight: '400' },
  subheadline: { fontSize: 15, lineHeight: 20, tracking: -0.23, weight: '400' },
  footnote: { fontSize: 13, lineHeight: 18, tracking: -0.08, weight: '400' },
  caption1: { fontSize: 12, lineHeight: 16, tracking: 0, weight: '400' },
  caption2: { fontSize: 11, lineHeight: 13, tracking: 0.06, weight: '400' },
} as const;

export type TextVariant = keyof typeof ramp;

export const type: Record<TextVariant, TextStyle> = Object.fromEntries(
  Object.entries(ramp).map(([k, v]) => [
    k,
    {
      fontSize: v.fontSize,
      lineHeight: v.lineHeight,
      fontWeight: v.weight,
      ...(Platform.OS === 'ios' ? { letterSpacing: v.tracking } : {}),
    } satisfies TextStyle,
  ]),
) as Record<TextVariant, TextStyle>;

/** Big, clean headlines on the system font (SF Pro on iOS). */
export const displayRamp = {
  hero: { fontSize: 40, lineHeight: 44 },
  display: { fontSize: 32, lineHeight: 38 },
  title: { fontSize: 26, lineHeight: 32 },
  small: { fontSize: 20, lineHeight: 25 },
} as const;
export type DisplayVariant = keyof typeof displayRamp;

/** A rounded serif for the wordmark only (New York on iOS). */
export const serif = Platform.select({ ios: 'ui-serif', default: 'serif' });
/** SF Rounded for numerals in the code entry. */
export const rounded = Platform.select({ ios: 'ui-rounded', default: undefined });

/** 8-point spacing grid; 16 is the standard HIG content margin. */
export const space = { xxs: 2, xs: 4, sm: 8, md: 12, lg: 16, xl: 20, xxl: 24, xxxl: 32, huge: 48 };

/** Continuous-corner radii in the iOS 26 range. */
export const radius = { sm: 10, md: 14, lg: 20, card: 28, hero: 36, sheet: 30, capsule: 999 };

/** HIG minimum hit target. */
export const MIN_TOUCH = 44;
