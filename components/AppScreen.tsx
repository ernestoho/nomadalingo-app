import type { PropsWithChildren, ReactNode } from 'react';
import { KeyboardAvoidingView, Platform, RefreshControl, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { CLUB } from '@/components/ClubChrome';
import { layout, ScreenHeading } from '@/components/Coastal';

/**
 * The content column. The club header already sits above it, so the screen no
 * longer pays for the status bar; `topInset` stays for the few surfaces that
 * render without the header (auth, launch).
 */
export function AppScreen({
  title,
  action,
  children,
  refreshing = false,
  onRefresh,
  keyboard = false,
  topInset = false,
}: PropsWithChildren<{
  title?: string;
  action?: ReactNode;
  refreshing?: boolean;
  onRefresh?: () => void;
  keyboard?: boolean;
  topInset?: boolean;
}>) {
  const insets = useSafeAreaInsets();
  return (
    <KeyboardAvoidingView
      style={layout.screen}
      behavior={keyboard && Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <ScrollView
        style={{ flex: 1 }}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={[
          layout.content,
          {
            paddingTop: topInset ? insets.top + 16 : 16,
            paddingBottom: insets.bottom + 32,
          },
        ]}
        refreshControl={
          onRefresh ? (
            <RefreshControl
              tintColor={CLUB.ink}
              refreshing={refreshing}
              onRefresh={onRefresh}
            />
          ) : undefined
        }
      >
        {title ? (
          <ScreenHeading title={title} action={action} />
        ) : action ? (
          <View>{action}</View>
        ) : null}
        {children}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
