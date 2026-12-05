import { useCallback, useEffect, useRef, type ComponentRef } from 'react';
import { AccessibilityInfo, Keyboard, type LayoutChangeEvent, type ScrollView, type TextInput } from 'react-native';
import type { TransactionDraftErrors } from '@firebuddy/shared';

const FIELD_TOP_GAP = 16;

/** Reveal the first missing required field inside the transaction sheet after validation lays out. */
export function useTransactionValidationFocus() {
  const scrollRef = useRef<ComponentRef<typeof ScrollView>>(null);
  const amountInputRef = useRef<ComponentRef<typeof TextInput>>(null);
  const positions = useRef({ form: 0, amount: 0, accountId: 0, categoryId: 0 });
  const frames = useRef<number[]>([]);

  useEffect(() => {
    const pending = frames.current;
    return () => pending.forEach(cancelAnimationFrame);
  }, []);

  const onFormLayout = useCallback((event: LayoutChangeEvent) => { positions.current.form = event.nativeEvent.layout.y; }, []);
  const onAmountLayout = useCallback((event: LayoutChangeEvent) => { positions.current.amount = event.nativeEvent.layout.y; }, []);
  const onAccountLayout = useCallback((event: LayoutChangeEvent) => { positions.current.accountId = event.nativeEvent.layout.y; }, []);
  const onCategoryLayout = useCallback((event: LayoutChangeEvent) => { positions.current.categoryId = event.nativeEvent.layout.y; }, []);

  const revealFirstError = useCallback((errors: TransactionDraftErrors) => {
    const field = errors.amount ? 'amount' : errors.accountId ? 'accountId' : errors.categoryId ? 'categoryId' : null;
    if (!field) return null;
    frames.current.forEach(cancelAnimationFrame);
    frames.current.length = 0;
    if (field !== 'amount') Keyboard.dismiss();

    // Wait for error text and the expanded account list to commit before reading their positions.
    frames.current.push(requestAnimationFrame(() => {
      frames.current.push(requestAnimationFrame(() => {
        scrollRef.current?.scrollTo({ y: Math.max(0, positions.current.form + positions.current[field] - FIELD_TOP_GAP), animated: true });
        if (field === 'amount') amountInputRef.current?.focus();
        AccessibilityInfo.announceForAccessibility(errors[field]!);
      }));
    }));
    return field;
  }, []);

  return { scrollRef, amountInputRef, onFormLayout, onAmountLayout, onAccountLayout, onCategoryLayout, revealFirstError };
}
