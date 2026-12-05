import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { sanitizeAmountInput } from '@firebuddy/shared';

import { spacing } from '@/constants/tokens';
import { SALARY_GROWTH_OPTIONS, type SalaryDraft } from '@/lib/salary-plan';
import { ActionSheet } from '../ui/ActionSheet';
import { SelectField, TextField } from '../ui/TextField';
import { AppText } from '../ui/Text';

/** Explicit growth choices and optional limits shared by the plan form and its interaction tests. */
export function SalaryFields({ value, inflation, onChange, error }: {
  value: SalaryDraft;
  inflation: string;
  onChange: (updates: Partial<SalaryDraft>) => void;
  error: (key: keyof SalaryDraft) => string | undefined;
}) {
  const [picker, setPicker] = useState<'growth' | null>(null);
  return <View style={styles.fields}>
    <SelectField label="Salary growth" value={SALARY_GROWTH_OPTIONS.find((item) => item.value === value.salaryGrowth)?.label ?? ''} onPress={() => setPicker('growth')} error={error('salaryGrowth')} />
    {value.salaryGrowth === 'flat' ? <AppText variant="caption" tone="ink2">No raises assumed.</AppText> : <>
      {value.salaryGrowth === 'custom' ? <TextField
        label="Annual salary increment (%)" value={value.salaryIncrement} error={error('salaryIncrement')}
        help="Yearly increase. Monthly investing stays separate."
        onChangeText={(text) => onChange({ salaryIncrement: sanitizeAmountInput(text) })} keyboardType="decimal-pad"
      /> : <AppText variant="caption" tone="ink2">Matches inflation: {inflation || 'not set'}% a year.</AppText>}
      <TextField label="Predicted income ceiling at age" optional value={value.salaryRaisesStopAge} error={error('salaryRaisesStopAge')}
        onChangeText={(text) => onChange({ salaryRaisesStopAge: text.replace(/\D/g, '').slice(0, 3) })} keyboardType="number-pad"
        help="Your pay stops rising at this age. Leave it blank to keep raises until you stop working." />
    </>}
    <ActionSheet open={picker !== null} onClose={() => setPicker(null)} title="Salary growth"
      actions={SALARY_GROWTH_OPTIONS.map((item) => ({ label: item.label, selected: value.salaryGrowth === item.value, onSelect: () => { onChange({ salaryGrowth: item.value }); setPicker(null); } }))} />
  </View>;
}

const styles = StyleSheet.create({ fields: { gap: spacing.md } });
