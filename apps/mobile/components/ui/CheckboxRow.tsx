import { Check } from 'lucide-react-native';
import { Pressable, StyleSheet, View } from 'react-native';

import { radii, spacing } from '@/constants/tokens';
import { useTheme } from '@/lib/theme';

import { AppText } from './Text';

/**
 * A tick box with a separate, accessible link. Only the box toggles agreement.
 */
export function CheckboxRow({
  checked,
  onChange,
  accessibilityLabel,
  label,
  linkLabel,
  onLinkPress,
}: {
  checked: boolean;
  onChange: (checked: boolean) => void;
  accessibilityLabel: string;
  label: string;
  linkLabel?: string;
  onLinkPress?: () => void;
}) {
  const { theme } = useTheme();
  return (
    <View style={styles.row}>
      <Pressable
        accessibilityRole="checkbox"
        accessibilityState={{ checked }}
        accessibilityLabel={accessibilityLabel}
        onPress={() => onChange(!checked)}
        hitSlop={9}
        style={[styles.box, { borderColor: checked ? theme.accent : theme.lineStrong, backgroundColor: checked ? theme.accent : 'transparent' }]}
      >
        {checked ? <Check size={16} color={theme.surface} strokeWidth={3} /> : null}
      </Pressable>
      <View style={styles.label}>
        <AppText variant="body" tone="ink2">{label}</AppText>
        {linkLabel && onLinkPress ? (
          <Pressable accessibilityRole="link" accessibilityLabel={linkLabel} onPress={onLinkPress} hitSlop={6}>
            <AppText variant="bodyMedium" tone="accentText" style={styles.link}>{linkLabel}</AppText>
          </Pressable>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    minHeight: 44,
  },
  box: {
    width: 26,
    height: 26,
    borderRadius: radii.chip + 2,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  label: {
    flex: 1,
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    columnGap: 4,
  },
  link: {
    textDecorationLine: 'underline',
  },
});
