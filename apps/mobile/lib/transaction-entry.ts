import { createTransactionDraft, validateTransactionDraft, type Account, type TransactionDraft } from '@firebuddy/shared';

/** Show the entered currency amount while retaining the account equivalent for ledger maths. */
export function enteredTransactionAmount(draft: TransactionDraft): string {
  return draft.originalCurrency ? draft.originalAmount ?? '' : draft.amount;
}

/** Changing currency preserves the visible number; a foreign equivalent must be estimated anew. */
export function selectTransactionCurrency(draft: TransactionDraft, code: string, accountCurrency: string): TransactionDraft {
  if (code === (draft.originalCurrency || accountCurrency)) return draft;
  const entered = enteredTransactionAmount(draft);
  return { ...draft, accountCurrency, amount: code === accountCurrency ? entered : '', originalCurrency: code === accountCurrency ? null : code, originalAmount: code === accountCurrency ? null : entered };
}

/** New mobile entries require explicit account and category choices. */
export function createMobileTransactionDraft(options: Parameters<typeof createTransactionDraft>[0]): TransactionDraft {
  const draft = createTransactionDraft(options);
  return options.from ? { ...draft, categoryId: options.from.categoryId ?? '' } : { ...draft, accountId: '', categoryId: '' };
}

/** Validate required amount/account/category fields and reject unavailable accounts. */
export function validateMobileTransactionDraft(draft: TransactionDraft, accounts: readonly Pick<Account, 'id'>[]) {
  const errors = validateTransactionDraft(draft);
  if (!accounts.some((account) => account.id === draft.accountId)) errors.accountId = 'Select an account.';
  return errors;
}
