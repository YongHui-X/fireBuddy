import { accountTypeLabels, categoryColors, findAccountNamed, type Account, type AccountType, type CreateAccountInput } from '@firebuddy/shared';
import { Banknote, Building2, Check, CreditCard, EllipsisVertical, Smartphone, WalletCards, type LucideIcon } from 'lucide-react-native';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { glyphColor, radii, spacing, tint } from '@/constants/tokens';
import { useFireBuddy } from '@/lib/fire-buddy-store';
import { usePrivacy } from '@/lib/privacy';
import { useTheme } from '@/lib/theme';
import { useResetWhen } from '@/hooks/use-reset-when';
import { editSummaryLines } from '@/lib/edit-summary';

import { BottomSheet } from '../ui/BottomSheet';
import { Button } from '../ui/Button';
import { ConfirmDialog } from '../ui/ConfirmDialog';
import { IconButton } from '../ui/IconButton';
import { AppText } from '../ui/Text';
import { TextField } from '../ui/TextField';

/** Icon per payment account type, shared by the sheet, the Accounts list and the ledger. */
export const accountTypeIcons: Record<AccountType, LucideIcon> = {
  bank: Building2,
  credit_card: CreditCard,
  debit_card: WalletCards,
  cash: Banknote,
  ewallet: Smartphone,
};

const accountTypes = Object.keys(accountTypeLabels) as AccountType[];

export interface AccountSheetProps {
  open: boolean;
  mode: 'add' | 'edit';
  initial?: Account | null;
  onClose: () => void;
  onSave: (input: CreateAccountInput, openingDebtAmount?: string) => void;
  /** Edit mode: opens the account's ⋯ menu (transfer, make default, delete) beside Close. */
  onMore?: () => void;
  allowedTypes?: readonly AccountType[];
}

/** Create or edit a payment account: type, name, optional last four digits and a colour. Balances are never stored. */
export function AccountSheet({ open, mode, initial, onClose, onSave, onMore, allowedTypes = accountTypes }: AccountSheetProps) {
  const { theme, scheme } = useTheme();
  const { currency } = usePrivacy();
  const [name, setName] = useState('');
  const [type, setType] = useState<AccountType>('bank');
  const [color, setColor] = useState<string>(categoryColors[0]);
  const [lastFour, setLastFour] = useState('');
  const [openingDebt, setOpeningDebt] = useState('');
  const [errors, setErrors] = useState<{ name?: string; lastFour?: string; openingDebt?: string }>({});
  // Edit mode: a valid edit waits here while the "Save changes?" pop up lists it (owner, 29 Nov 2026).
  const [pending, setPending] = useState<{ lines: string[]; input: CreateAccountInput } | null>(null);
  const { accounts, transactions, positions, cardRepayments, accountTransfers } = useFireBuddy();
  const typeLocked = Boolean(initial && (transactions.some((item) => item.accountId === initial.id)
    || positions.some((item) => !item.isArchived && item.linkedAccountId === initial.id)
    || cardRepayments.some((item) => item.cardAccountId === initial.id || item.payingAccountId === initial.id)
    || accountTransfers.some((item) => item.fromAccountId === initial.id || item.toAccountId === initial.id)));

  useResetWhen(open, () => {
    setName(initial?.name ?? '');
    setType(initial?.type ?? (allowedTypes.includes('bank') ? 'bank' : allowedTypes[0]));
    setColor(initial?.color ?? categoryColors[0]);
    setLastFour(initial?.lastFour ?? '');
    setOpeningDebt('');
    setErrors({});
    setPending(null);
  });

  function save() {
    const next: typeof errors = {};
    if (!name.trim()) next.name = 'Give the account a name.';
    else if (findAccountNamed(accounts, name, initial?.id)) next.name = `An account called ${findAccountNamed(accounts, name, initial?.id)!.name} already exists.`;
    if (lastFour && !/^\d{4}$/.test(lastFour)) next.lastFour = 'Enter exactly four digits, or leave this empty.';
    if (mode === 'add' && type === 'credit_card' && openingDebt && (!/^\d+(\.\d{0,2})?$/.test(openingDebt) || Number(openingDebt) < 0)) next.openingDebt = 'Enter zero or a positive amount owed, or leave this empty.';
    if (Object.keys(next).length) {
      setErrors(next);
      return;
    }
    const input: CreateAccountInput = { name: name.trim(), type, color, lastFour: lastFour || null };
    if (mode === 'edit' && initial) {
      const lines = editSummaryLines([
        { label: 'Name', from: initial.name, to: input.name },
        { label: 'Type', from: accountTypeLabels[initial.type], to: accountTypeLabels[type] },
        { label: 'Last four digits', from: initial.lastFour ?? '', to: lastFour },
        { label: 'Colour', from: initial.color === color ? '' : 'Old colour', to: initial.color === color ? '' : 'New colour' },
      ]);
      // Nothing changed: close without asking.
      if (!lines.length) return onClose();
      return setPending({ lines, input });
    }
    onSave(input, mode === 'add' && type === 'credit_card' ? openingDebt || undefined : undefined);
  }


  return (
    <BottomSheet
      open={open}
      onClose={onClose}
      title={mode === 'add' ? 'New account' : 'Edit account'}
      description="An account for transactions. Balances stay on this device; FireBuddy never connects to your bank."
      headerAction={mode === 'edit' && onMore ? <IconButton icon={EllipsisVertical} accessibilityLabel="More actions" tone="quiet" onPress={onMore} style={styles.more} /> : undefined}
      footer={(
        <View style={styles.footer}>
          <Button label={mode === 'add' ? 'Save account' : 'Save changes'} variant="primary" block onPress={save} />
        </View>
      )}
    >
      <View style={styles.body}>
        <View style={styles.field}>
          <AppText variant="label">Type</AppText>
          <View style={styles.typeGrid}>
            {allowedTypes.map((option) => {
              const Icon = accountTypeIcons[option];
              const selected = type === option;
              return (
                <Pressable
                  key={option}
                  accessibilityRole="radio"
                  accessibilityState={{ selected, disabled: typeLocked }}
                  disabled={typeLocked}
                  onPress={() => setType(option)}
                  style={[styles.typeChip, { backgroundColor: selected ? theme.accentSoft : theme.surface, borderColor: selected ? theme.accent : theme.lineStrong }]}
                >
                  <Icon size={16} color={selected ? theme.accentText : theme.ink2} strokeWidth={1.9} />
                  <AppText variant="captionMedium" tone={selected ? 'accentText' : 'ink2'}>{accountTypeLabels[option]}</AppText>
                </Pressable>
              );
            })}
          </View>
        </View>
        <TextField
          label="Account name"
          value={name}
          onChangeText={(text) => { setName(text); setErrors((current) => ({ ...current, name: undefined })); }}
          placeholder="e.g. DBS Savings"
          autoCapitalize="words"
          error={errors.name}
          returnKeyType="next"
        />
        <TextField
          label="Last four digits"
          optional
          value={lastFour}
          onChangeText={(text) => { setLastFour(text.replace(/\D/g, '').slice(0, 4)); setErrors((current) => ({ ...current, lastFour: undefined })); }}
          placeholder="4521"
          keyboardType="number-pad"
          maxLength={4}
          error={errors.lastFour}
          help="Shown beside the name so similar accounts are easy to tell apart."
        />
        {mode === 'add' && type === 'credit_card' ? <TextField
          label={`Amount owed now (${currency})`}
          optional
          value={openingDebt}
          onChangeText={(text) => { setOpeningDebt(text.replace(/[^\d.]/g, '')); setErrors((current) => ({ ...current, openingDebt: undefined })); }}
          placeholder="0.00"
          keyboardType="decimal-pad"
          error={errors.openingDebt}
          help="Enter 0 to confirm nothing is owed. Leave blank to add a balance later in Wealth."
        /> : null}
        <View style={styles.field}>
          <AppText variant="label">Colour</AppText>
          <View style={styles.swatches}>
            {categoryColors.map((swatch) => {
              const selected = color === swatch;
              return (
                <Pressable
                  key={swatch}
                  accessibilityRole="radio"
                  accessibilityLabel={`Colour ${swatch}`}
                  accessibilityState={{ selected }}
                  onPress={() => setColor(swatch)}
                  style={[styles.swatch, { backgroundColor: swatch, borderColor: selected ? theme.ink : 'transparent' }]}
                >
                  {selected ? <Check size={16} color="#ffffff" strokeWidth={3} /> : null}
                </Pressable>
              );
            })}
          </View>
        </View>
        <View style={[styles.preview, { backgroundColor: theme.surface2 }]}>
          <View style={[styles.previewIcon, { backgroundColor: tint(color, 0.18) }]}>
            {(() => { const Icon = accountTypeIcons[type]; return <Icon size={20} color={glyphColor(color, scheme)} strokeWidth={1.9} />; })()}
          </View>
          <View style={styles.previewCopy}>
            <AppText variant="bodySemibold" numberOfLines={1}>{name.trim() || 'Account name'}</AppText>
            <AppText variant="caption" tone="ink2">{accountTypeLabels[type]}{lastFour.length === 4 ? ` ···· ${lastFour}` : ''}</AppText>
          </View>
        </View>
      </View>
      <ConfirmDialog
        open={Boolean(pending)}
        title="Save changes?"
        message={pending?.lines.join('\n') ?? ''}
        confirmLabel="Save"
        tone="primary"
        onCancel={() => setPending(null)}
        onConfirm={() => { const input = pending?.input; setPending(null); if (input) onSave(input); }}
      />
    </BottomSheet>
  );
}

const styles = StyleSheet.create({
  more: {
    marginTop: -4,
  },
  body: {
    gap: spacing.lg,
  },
  footer: {
    gap: spacing.sm,
  },
  field: {
    gap: spacing.sm,
  },
  typeGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  typeChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    minHeight: 40,
    paddingHorizontal: 12,
    borderRadius: radii.pill,
    borderWidth: 1,
  },
  swatches: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  swatch: {
    width: 40,
    height: 40,
    borderRadius: radii.pill,
    borderWidth: 3,
    alignItems: 'center',
    justifyContent: 'center',
  },
  preview: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    padding: spacing.md,
    borderRadius: radii.tile,
  },
  previewIcon: {
    width: 40,
    height: 40,
    borderRadius: radii.tile,
    alignItems: 'center',
    justifyContent: 'center',
  },
  previewCopy: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
});
