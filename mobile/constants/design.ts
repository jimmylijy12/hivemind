import { PixelRatio, TextStyle } from 'react-native';

/**
 * HiveMind design tokens. Use these instead of one-off numbers so spacing, type and
 * motion stay consistent across screens.
 *
 * Spacing is a 4pt grid (most values are multiples of 8). UI text uses the iOS system
 * font (SF Pro: best rendering and Dynamic Type support); headlines and screen titles use
 * Newsreader, a serif designed for news, which gives the app an editorial voice.
 */

export const space = {
  xxs: 4,
  xs: 8,
  sm: 12,
  md: 16,
  lg: 20,
  xl: 24,
  xxl: 32,
  xxxl: 40,
} as const;

/** Height of the bottom tab bar above the home-indicator inset (see app/(tabs)/_layout). */
export const TAB_BAR_HEIGHT = 54;

export const radius = {
  xs: 6,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 20,
  xxl: 28,
  pill: 999,
} as const;

export const fonts = {
  serifMedium: 'Newsreader_500Medium',
  serifSemiBold: 'Newsreader_600SemiBold',
  serifBold: 'Newsreader_700Bold',
  serifItalic: 'Newsreader_500Medium_Italic',
  /** Logo wordmark: Fraunces Black with the Soft axis at 100 (assets/fonts, OFL). */
  wordmark: 'HiveMindWordmark',
} as const;

/** Type scale. Serif styles set fontFamily (custom fonts ignore fontWeight on iOS). */
export const type = {
  /** Screen titles ("Predictions", "Search") */
  display: { fontFamily: fonts.serifBold, fontSize: 34, lineHeight: 40, letterSpacing: -0.6 },
  /** Card headline on a news card */
  headline: { fontFamily: fonts.serifSemiBold, fontSize: 25, lineHeight: 30, letterSpacing: -0.3 },
  /** Card headline on a prediction card (less space) */
  headlineSm: { fontFamily: fonts.serifSemiBold, fontSize: 21, lineHeight: 26, letterSpacing: -0.2 },
  /** Section and sheet titles */
  title: { fontFamily: fonts.serifSemiBold, fontSize: 22, lineHeight: 28, letterSpacing: -0.2 },
  /** Prediction question */
  question: { fontSize: 15, lineHeight: 20, fontWeight: '600', letterSpacing: -0.1 },
  body: { fontSize: 16, lineHeight: 23 },
  bodySm: { fontSize: 15, lineHeight: 21 },
  callout: { fontSize: 14, lineHeight: 19, fontWeight: '600' },
  label: { fontSize: 13, lineHeight: 17, fontWeight: '600' },
  caption: { fontSize: 12, lineHeight: 16, fontWeight: '500' },
  overline: { fontSize: 10.5, lineHeight: 13, fontWeight: '800', letterSpacing: 0.8, textTransform: 'uppercase' },
} satisfies Record<string, TextStyle>;

/** Motion. Springs for anything the finger moves or presses, timing for fades. */
export const motion = {
  /** Press-down: quick, so the tap feels instant */
  pressIn: { duration: 90 },
  /** Release / settle: lightly damped, no visible bounce */
  spring: { damping: 18, stiffness: 260, mass: 0.8 },
  /** Larger moves (tab pill, sheets) */
  springGentle: { damping: 22, stiffness: 180, mass: 1 },
  /** Playful pop (like heart, vote confirm) */
  springPop: { damping: 11, stiffness: 320, mass: 0.7 },
  pressScale: 0.97,
  duration: { fast: 150, base: 220, slow: 360, reveal: 700 },
} as const;

/** Line height after Dynamic Type, for code that fits text by counting lines. Matches the
 * maxFontSizeMultiplier cap used on card text. */
export function scaledLineHeight(lineHeight: number, maxMultiplier = 1.25): number {
  return lineHeight * Math.min(PixelRatio.getFontScale(), maxMultiplier);
}
