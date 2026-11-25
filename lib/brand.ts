export const BRAND_COLORS = {
  sand: '#FDF8F1',
  surface: '#FFFFFF',
  teal: '#2A9D8F',
  tealDark: '#1F8A7D',
  tealDarker: '#176E63',
  tealLight: '#E3F3F0',
  coral: '#E5735B',
  gold: '#D4A373',
  ink: '#14304F',
  inkSecondary: '#3D5771',
  muted: '#7A8CA0',
  onDark: '#FFFFFF',
  onDarkMuted: 'rgba(255,255,255,0.78)',
  overlayTop: 'rgba(20,48,79,0.18)',
  overlayMiddle: 'rgba(20,48,79,0.16)',
  overlayBottom: 'rgba(20,48,79,0.96)',
  panel: 'rgba(20,48,79,0.88)',
  panelBorder: 'rgba(255,255,255,0.28)',
} as const;

export const BRAND_FONTS = {
  display: 'BricolageGrotesque_700Bold',
  body: 'PlusJakartaSans_400Regular',
  medium: 'PlusJakartaSans_600SemiBold',
  bold: 'PlusJakartaSans_700Bold',
  heavy: 'PlusJakartaSans_800ExtraBold',
} as const;

/**
 * The public web origin. Share links, calendar entries and notification emails
 * all have to point at the same host, so it lives in one place.
 */
export const BRAND_LINKS = {
  web: 'https://nomadalingoapp.expo.app',
} as const;
