import { CURRENCIES, type TransactionDraft } from '@firebuddy/shared';
import { useState } from 'react';
import { selectTransactionCurrency } from '../../lib/transaction-entry';
import { ActionSheet } from '../ui/ActionSheet';
import { SelectField } from '../ui/TextField';

/** Select the entry currency without adding another amount field or clearing the typed value. */
export function ForeignAmountFields({ draft, currency, onChange }: { draft: TransactionDraft; currency: string; onChange: (next: TransactionDraft) => void }) {
  const [open, setOpen] = useState(false);
  return <>
    <SelectField label="Currency" optional value={draft.originalCurrency || currency} onPress={() => setOpen(true)} />
    <ActionSheet open={open} onClose={() => setOpen(false)} title="Currency" actions={CURRENCIES.map((code) => ({
      key: code, label: code, selected: code === (draft.originalCurrency || currency),
      onSelect: () => onChange(selectTransactionCurrency(draft, code, currency)),
    }))} />
  </>;
}
