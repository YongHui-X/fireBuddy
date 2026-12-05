import { isSingapore } from './region';

export interface DoudouStarter {
  title: string;
  description: string;
  question: string;
}

const SINGAPORE_STARTERS: readonly DoudouStarter[] = [
  { title: 'Review my spending', description: 'Summarise this month and identify the largest categories.', question: 'How much have I spent this month, and which categories are highest?' },
  { title: 'Check my FIRE timeline', description: 'Explain the projection from your saved FireBuddy assumptions.', question: 'How long more to FIRE based on my current FireBuddy data?' },
  { title: 'Understand CPF rates', description: 'How contribution rates work and what changes by age.', question: 'What are the CPF contribution rates for 2026, and how do they vary by age?' },
  { title: 'Compare retirement sums', description: 'The role of the Basic, Full and Enhanced Retirement Sums.', question: 'How do the Basic, Full, and Enhanced Retirement Sums differ?' },
  { title: 'Review Savings Bonds', description: 'How Singapore Savings Bonds work and what to compare.', question: 'How do Singapore Savings Bonds work, and what should I understand before applying?' },
  { title: 'Size my emergency fund', description: 'Compare your reserves with MoneySense guidance.', question: 'Is my emergency fund large enough compared with MoneySense guidance?' },
];

const INTERNATIONAL_STARTERS: readonly DoudouStarter[] = [
  SINGAPORE_STARTERS[0]!,
  SINGAPORE_STARTERS[1]!,
  { title: 'Plan pension income', description: 'See how pension income fits your retirement plan.', question: 'How should I include pension income in my retirement plan?' },
  { title: 'Size my emergency fund', description: 'Think through a buffer for essential expenses.', question: 'How can I size my emergency fund using my essential expenses?' },
  { title: 'Review my savings rate', description: 'See how much of your income you are saving.', question: 'What is my savings rate this month?' },
];

/** Starter questions follow the selected country without changing saved chats. */
export function doudouStartersForCountry(country: string | null | undefined): readonly DoudouStarter[] {
  return isSingapore(country) ? SINGAPORE_STARTERS : INTERNATIONAL_STARTERS;
}
