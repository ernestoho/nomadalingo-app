import { router, Stack, type Href } from 'expo-router';
import { Pressable, Text, View } from 'react-native';
import { useThemeColor } from 'heroui-native';
import { ChevronLeft } from 'lucide-react-native';
import { BRAND_FONTS } from '@/lib/brand';
import { ClubButton, useWide } from '@/components/ClubChrome';

export function RouteHeader({
  title,
  fallback,
  fallbackLabel,
}: {
  title: string;
  fallback: Href;
  fallbackLabel: string;
}) {
  const [background, foreground, accent] = useThemeColor(['background', 'foreground', 'accent']);
  // A deep link — a shared meetup, a notification, a pasted URL — opens these
  // screens with nothing behind them, so the native header has no back button.
  // The fallback used to render as a link *inside the scroll body*, which put a
  // stray "Explorar" under the title and moved with the content. It belongs in
  // the header, where a back button is expected.
  const canGoBack = router.canGoBack();
  const wide = useWide();
  // On a wide screen the club header is already above this screen, so a second
  // native bar stacked under it reads as two apps. The reference puts its way
  // back inside the page as a quiet pill (the event page), so do the same.
  if (wide) {
    return (
      <>
        <Stack.Screen options={{ headerShown: false }} />
        <View style={{ flexDirection: 'row' }}>
          <ClubButton quiet label={`← ${fallbackLabel}`} onPress={() => router.replace(fallback)} />
        </View>
      </>
    );
  }
  return (
    <Stack.Screen
      options={{
        headerShown: true,
        title,
        // Without this the back button borrows the previous screen's title,
        // which for a tab route is the raw group name ("(tabs)").
        headerBackButtonDisplayMode: 'minimal',
        headerStyle: { backgroundColor: background },
        headerTintColor: foreground,
        headerShadowVisible: false,
        headerTitleStyle: { fontFamily: BRAND_FONTS.bold, fontSize: 17 },
        contentStyle: { backgroundColor: background },
        headerLeft: canGoBack
          ? undefined
          : () => (
              <Pressable
                onPress={() => router.replace(fallback)}
                accessibilityRole="button"
                accessibilityLabel={fallbackLabel}
                hitSlop={12}
                style={({ pressed }) => ({
                  flexDirection: 'row',
                  alignItems: 'center',
                  paddingRight: 10,
                  opacity: pressed ? 0.6 : 1,
                })}
              >
                <ChevronLeft size={24} color={accent} />
                <Text style={{ color: accent, fontFamily: BRAND_FONTS.bold, fontSize: 15 }}>
                  {fallbackLabel}
                </Text>
              </Pressable>
            ),
      }}
    />
  );
}
