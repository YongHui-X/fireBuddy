import { CURRENCIES, createCurrencySettings } from '@firebuddy/shared';
import { useEffect, useState } from 'react';
import { View } from 'react-native';

import { useFireBuddy } from '@/lib/fire-buddy-store';
import { useRegion, useUserProfile } from '@/lib/user-profile';
import { ActionSheet } from '../ui/ActionSheet';
import { BottomSheet } from '../ui/BottomSheet';
import { Button } from '../ui/Button';
import { AppText } from '../ui/Text';
import { SelectField, TextField } from '../ui/TextField';

/** Edit the reporting currency and its rate. The account currency is fixed once set. */
export function CurrencySettingsSheet({ onClose }: { onClose: () => void }) {
  const { currencySettings, setCurrencySettings } = useFireBuddy();
  const region = useRegion();
  const [account, setAccount] = useState(currencySettings?.accountCurrency ?? region.currency);
  const [reporting, setReporting] = useState(currencySettings?.reportingCurrency ?? account);
  const [rate, setRate] = useState(currencySettings?.reportingRate ?? '1');
  const [picker, setPicker] = useState<'account' | 'reporting' | null>(null);
  const [error, setError] = useState('');

  /** Validate before dispatch so bad manual rates remain visible and editable. */
  function save() {
    try {
      createCurrencySettings(account, reporting, rate);
      setCurrencySettings(account, reporting, rate);
      onClose();
    } catch (problem) { setError(problem instanceof Error ? problem.message : 'Check the rate.'); }
  }

  return <>
    <BottomSheet open onClose={onClose} title="Currency settings" footer={<Button label="Save" variant="primary" block onPress={save} />}>
      <View style={{ gap: 16 }}>
        <SelectField label="Account currency" value={account} onPress={() => { if (!currencySettings) setPicker('account'); }} />
        <SelectField label="Reporting currency" value={reporting} onPress={() => setPicker('reporting')} />
        {reporting !== account ? <TextField label={`1 ${account} = ? ${reporting}`} value={rate} onChangeText={(text) => { setRate(text); setError(''); }} keyboardType="decimal-pad" /> : null}
        {currencySettings ? <AppText variant="caption" tone="ink2">Rate updated {currencySettings.rateUpdatedAt.replace('T', ' ').slice(0, 16)}</AppText> : null}
        {error ? <AppText variant="bodySmall" tone="danger">{error}</AppText> : null}
      </View>
    </BottomSheet>
    <ActionSheet open={picker !== null} onClose={() => setPicker(null)} title="Currency" actions={CURRENCIES.map((code) => ({ key: code, label: code, onSelect: () => {
      if (picker === 'account') { setAccount(code); setReporting(code); setRate('1'); }
      else { setReporting(code); setRate(code === account ? '1' : ''); }
      setError('');
    } }))} />
  </>;
}

/**
 * An install or restored backup from before currency settings takes the currency the phone already
 * shows, without asking (owner, 15 Nov 2026). Amounts are not changed.
 */
export function CurrencyConfirmation({ hidden }: { hidden: boolean }) {
  const { hydrated, currencySettings, setCurrencySettings } = useFireBuddy();
  const { welcomedAt } = useUserProfile();
  const region = useRegion();
  const needed = !hidden && hydrated && !!welcomedAt && !currencySettings;
  useEffect(() => {
    if (needed) setCurrencySettings(region.currency);
  }, [needed, region.currency, setCurrencySettings]);
  return null;
}
