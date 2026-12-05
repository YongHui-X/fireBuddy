import * as SplashScreen from 'expo-splash-screen';
import { useEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { EmptyState } from '@/components/ui/EmptyState';
import { layout } from '@/constants/tokens';
import { useTheme } from '@/lib/theme';

/**
 * Shown in place of the launch intro when the saved records could not be read (PRD 2.4). The app
 * loads and saves nothing while this is up, so the records in storage stay exactly as they were.
 */
export function LoadError({ onRetry }: { onRetry: () => void }) {
  const { theme } = useTheme();
  const insets = useSafeAreaInsets();

  // The launch intro normally hides the native splash; it never ran, so do it here.
  useEffect(() => {
    SplashScreen.hideAsync().catch(() => undefined);
  }, []);

  return (
    <View style={[styles.screen, { backgroundColor: theme.bg, paddingTop: insets.top, paddingBottom: insets.bottom }]}>
      <EmptyState
        doudou="oops"
        title="Could not open your records"
        message="Nothing was changed. Restart your phone if this keeps happening."
        actionLabel="Try again"
        onAction={onRetry}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: layout.gutter,
  },
});
