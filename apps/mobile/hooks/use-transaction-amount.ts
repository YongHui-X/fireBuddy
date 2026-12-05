import { convertCurrency, currencyPrecision, effectiveCurrencyRate, roundCurrency, sanitizeAmountInput, type TransactionDraft } from '@firebuddy/shared';
import { useEffect, useEffectEvent, useState } from 'react';

import { getExchangeRate } from '../lib/exchange-rates';
import { enteredTransactionAmount } from '../lib/transaction-entry';

interface Quote {
  key: string;
  rate: string;
  date?: string;
  cached?: boolean;
  savedOriginal?: string;
  savedAccount?: string;
}

/** Reuse a saved transaction's exact equivalent when editing without making a network request. */
function savedQuote(draft: TransactionDraft, key: string): Quote | null {
  if (!draft.originalCurrency || !draft.originalAmount || !draft.amount) return null;
  try {
    return { key, rate: effectiveCurrencyRate(draft.amount, draft.originalAmount), savedOriginal: draft.originalAmount, savedAccount: draft.amount };
  } catch { return null; }
}

/** Own foreign entry conversion so screens render one amount and save an account-currency total. */
export function useTransactionAmount(draft: TransactionDraft, accountCurrency: string, onChange: (next: TransactionDraft) => void, sourceKey = '') {
  const currency = draft.originalCurrency || accountCurrency;
  const foreign = currency !== accountCurrency;
  const key = `${sourceKey}:${currency}:${accountCurrency}`;
  const currentDraft = useEffectEvent(() => draft);
  const [quote, setQuote] = useState<Quote | null>(() => savedQuote(draft, key));
  const [failure, setFailure] = useState<{ key: string; message: string } | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let active = true;
    if (!foreign) return undefined;
    const saved = savedQuote(currentDraft(), key);
    if (saved) { setQuote(saved); setFailure(null); return undefined; }
    setQuote(null);
    setFailure(null);
    getExchangeRate(currency, accountCurrency).then((rate) => {
      if (active) setQuote({ key, rate: rate.rate, date: rate.date, cached: rate.cached });
    }).catch((error: unknown) => {
      if (active) setFailure({ key, message: error instanceof Error ? error.message : 'Exchange estimate unavailable. Retry.' });
    });
    return () => { active = false; };
  }, [foreign, currency, accountCurrency, key, attempt]);

  const value = enteredTransactionAmount(draft);
  const currentQuote = quote?.key === key ? quote : null;
  const error = failure?.key === key ? failure.message : null;
  let amount = foreign ? '' : draft.amount;
  let conversionError: string | null = null;
  if (foreign && currentQuote && value) {
    try {
      amount = currentQuote.savedOriginal === value && currentQuote.savedAccount
        ? currentQuote.savedAccount
        : convertCurrency(roundCurrency(value, currency), currentQuote.rate, accountCurrency);
    } catch (problem) { conversionError = problem instanceof Error ? problem.message : 'Check the amount.'; }
  }

  /** Keep the main input in its chosen currency and never reinterpret it as the account total. */
  function changeAmount(text: string) {
    const entered = sanitizeAmountInput(text, currencyPrecision(currency));
    onChange(foreign ? { ...draft, originalAmount: entered, amount: '' } : { ...draft, amount: entered });
  }

  return {
    value, currency, foreign, changeAmount,
    resolvedDraft: { ...draft, amount, accountCurrency },
    equivalent: foreign && amount ? amount : null,
    loading: foreign && !currentQuote && !error,
    error: error || conversionError,
    rateDate: currentQuote?.date,
    cached: currentQuote?.cached ?? false,
    retry: () => setAttempt((current) => current + 1),
  };
}
