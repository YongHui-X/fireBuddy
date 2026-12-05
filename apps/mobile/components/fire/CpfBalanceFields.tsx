import { groupThousands, sanitizeAmountInput } from '@firebuddy/shared';
import { type CpfBalanceDraft, type CpfBalanceKey } from '@/lib/plan-inputs';
import { TextField } from '../ui/TextField';

/** Editable CPF balances keep the existing labels for both Wealth and manual figures. */
export function CpfBalanceFields({ value, currency, fromWealth, onChange, error }: {
  value: CpfBalanceDraft;
  currency: string;
  fromWealth: boolean;
  onChange: (key: CpfBalanceKey, value: string) => void;
  error: (key: CpfBalanceKey) => string | undefined;
}) {
  return <>{(['oa', 'sa', 'ma'] as const).map((key) => <TextField
    key={key}
    label={`${key.toUpperCase()} (${currency})`}
    info={key === 'oa' ? (fromWealth ? 'From your CPF positions in Wealth. Update them there.' : 'Today\u2019s balances, from the CPF app.') : undefined}
    value={groupThousands(value[key])}
    onChangeText={(text) => onChange(key, sanitizeAmountInput(text))}
    error={error(key)}
    keyboardType="decimal-pad"
  />)}</>;
}
