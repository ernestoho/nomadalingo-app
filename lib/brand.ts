/**
 * The palette is taken from the club prototype: cream paper, dark green ink,
 * lime for the one thing on the page you are meant to press.
 *
 * The names are the old ones (`teal`, `tealDarker`, `ink`) because two dozen
 * screens import them by name. Only the values changed, so every screen moved
 * to the new palette at once instead of drifting screen by screen.
 */
export const BRAND_COLORS = {
  sand: '#F5F3EA',
  surface: '#FFFEF8',
  teal: '#225448',
  tealDark: '#1C4A3F',
  tealDarker: '#173D35',
  tealLight: '#DCED91',
  lime: '#DCED91',
  line: '#DBDED0',
  coral: '#E5735B',
  gold: '#DCED91',
  ink: '#173D35',
  inkSecondary: '#3C544C',
  muted: '#53655E',
  onDark: '#FFFEF8',
  onDarkMuted: 'rgba(255,254,248,0.78)',
  overlayTop: 'rgba(23,61,53,0.18)',
  overlayMiddle: 'rgba(23,61,53,0.16)',
  overlayBottom: 'rgba(23,61,53,0.96)',
  panel: 'rgba(23,61,53,0.88)',
  panelBorder: 'rgba(255,254,248,0.28)',
} as const;

export const BRAND_FONTS = {
  display: 'BricolageGrotesque_700Bold',
  body: 'PlusJakartaSans_400Regular',
  medium: 'PlusJakartaSans_600SemiBold',
  bold: 'PlusJakartaSans_700Bold',
  heavy: 'PlusJakartaSans_800ExtraBold',
} as const;

/** Public landing layout and type, alongside the shared club brand. */
export const WEB_LANDING = {
  spacing: { xs: 4, sm: 8, md: 16, lg: 24, xl: 32 },
  radius: { notice: 11, photo: 17 },
  flex: 1,
  hairline: 1,
  type: {
    caption: 12,
    small: 13,
    body: 16,
    headline: { compact: 40, wide: 58, compactLine: 46, wideLine: 64, tracking: -1.3 },
    price: { size: 36, lineHeight: 44 },
  },
  photo: { compact: 260, wide: 440 },
} as const;

/**
 * The public web origin. Share links, calendar entries and notification emails
 * all have to point at the same host, so it lives in one place.
 */
export const BRAND_LINKS = {
  web: 'https://staging-web-not-configured.invalid',
  commerce: 'https://staging-commerce-not-configured.invalid',
} as const;
