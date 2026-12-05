import { accountTypeLabel, type Account } from '@firebuddy/shared';
import { Check, ChevronDown, ChevronUp, Plus, Wallet } from 'lucide-react-native';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { radii, spacing } from '../../constants/tokens';
import { useTheme } from '../../lib/theme';
import { accountTypeIcons } from '../accounts/AccountSheet';
import { AppText } from '../ui/Text';
import { FieldFrame } from '../ui/TextField';

interface AccountDropdownProps {
  accounts: readonly Account[];
  value: string;
  open: boolean;
  error?: string;
  onToggle: () => void;
  onSelect: (id: string) => void;
  onAdd: () => void;
}

/** Expand account choices in the form so choosing one never opens another sheet. */
export function AccountDropdown({ accounts, value, open, error, onToggle, onSelect, onAdd }: AccountDropdownProps) {
  const { theme } = useTheme();
  const selected = accounts.find((account) => account.id === value);
  return <FieldFrame label="Account" error={error}>
    <View style={styles.container}>
      <Pressable accessibilityRole="button" accessibilityLabel="Account" accessibilityHint={open ? 'Hide accounts' : 'Show accounts'} accessibilityState={{ expanded: open }} accessibilityValue={{ text: selected?.name ?? 'Choose account' }} onPress={onToggle} style={[styles.row, styles.trigger, { backgroundColor: theme.surface, borderColor: error ? theme.danger : theme.lineStrong }]}>
        <Wallet size={18} color={theme.ink2} />
        <AppText style={styles.copy} tone={selected ? 'ink' : 'ink3'}>{selected?.name ?? 'Choose account'}</AppText>
        <View style={[styles.indicator, { backgroundColor: theme.surface2, borderLeftColor: theme.lineStrong }]} pointerEvents="none">
          {open
            ? <ChevronUp testID="account-chevron-up" size={24} color={theme.ink} strokeWidth={2.5} accessible={false} />
            : <ChevronDown testID="account-chevron-down" size={24} color={theme.ink} strokeWidth={2.5} accessible={false} />}
        </View>
      </Pressable>
      {open ? <ScrollView nestedScrollEnabled keyboardShouldPersistTaps="handled" style={[styles.list, { backgroundColor: theme.surface, borderColor: theme.lineStrong }]} accessibilityRole="radiogroup">
        {/* An archived card is hidden from new entries, unless the edited transaction already uses it. */}
        {accounts.filter((account) => !account.archivedAt || account.id === value).map((account) => {
          const active = account.id === value;
          const Icon = accountTypeIcons[account.type];
          return <Pressable key={account.id} accessibilityRole="radio" accessibilityLabel={account.name} accessibilityState={{ checked: active }} onPress={() => onSelect(account.id)} style={[styles.row, active ? { backgroundColor: theme.accentSoft } : null]}>
            <Icon size={20} color={theme.ink2} />
            <View style={styles.copy}>
              <AppText variant={active ? 'bodySemibold' : 'body'}>{account.name}</AppText>
              <AppText variant="caption" tone="ink2">{accountTypeLabel(account.type)}{account.lastFour ? ` ···· ${account.lastFour}` : ''}</AppText>
            </View>
            {active ? <Check size={18} color={theme.accentText} /> : null}
          </Pressable>;
        })}
        <Pressable accessibilityRole="button" accessibilityLabel="Add account" onPress={onAdd} style={styles.row}>
          <Plus size={20} color={theme.ink2} />
          <AppText style={styles.copy}>Add account</AppText>
        </Pressable>
      </ScrollView> : null}
    </View>
  </FieldFrame>;
}

const styles = StyleSheet.create({
  container: { gap: 6 },
  trigger: { borderWidth: 1, borderRadius: radii.control, paddingRight: 56, paddingVertical: spacing.sm, overflow: 'hidden' },
  row: { minHeight: 48, paddingHorizontal: 14, paddingVertical: spacing.sm, flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  copy: { flex: 1, minWidth: 0 },
  list: { maxHeight: 240, flexGrow: 0, borderWidth: 1, borderRadius: radii.control, overflow: 'hidden' },
  // Reserve the trailing space independently of the label so the arrow cannot be pushed outside.
  indicator: { position: 'absolute', right: 0, top: 0, bottom: 0, width: 44, borderLeftWidth: StyleSheet.hairlineWidth, alignItems: 'center', justifyContent: 'center' },
});
