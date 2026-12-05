/** AsyncStorage keys for the local demo dataset. Versioned separately from the web keys because the record shapes differ. */
export const STORAGE_KEYS = {
  currencySettings: 'firebuddy_mobile_currency_settings_v1',
  // v3 identifies the twelve-month demo ledger; seededOn now handles calendar refreshes.
  // Builds before 14 Nov 2026 kept the whole ledger in this one row. It is now read once, moved
  // to one row per month (see below) and removed.
  transactions: 'firebuddy_mobile_transactions_v3',
  seededOn: 'firebuddy_mobile_demo_seeded_on_v1',
  categories: 'firebuddy_mobile_categories_v1',
  accounts: 'firebuddy_mobile_accounts_v1',
  tags: 'firebuddy_mobile_tags_v1',
  // v2: demo balance sheet reseeded at about S$80,000 net worth on 2026-09-30.
  positions: 'firebuddy_mobile_wealth_positions_v2',
  snapshots: 'firebuddy_mobile_wealth_snapshots_v2',
  contributions: 'firebuddy_mobile_wealth_contributions_v2',
  // v3: demo plan reseeded for the S$80,000 saver (retire at 60, S$2,000 a month) on 2026-09-30.
  retirementPlan: 'firebuddy_mobile_retirement_plan_v3',
  essentialCategories: 'firebuddy_mobile_essential_categories_v1',
  recurringRules: 'firebuddy_mobile_recurring_rules_v1',
  cardRepayments: 'firebuddy_mobile_card_repayments_v1',
  accountTransfers: 'firebuddy_mobile_account_transfers_v1',
  // One-off category additions already applied, such as the built-in Insurance (PRD 6.6.1, 26).
  categoryMigrations: 'firebuddy_mobile_category_migrations_v1',
} as const;

export const DEMO_STORAGE_KEYS = Object.values(STORAGE_KEYS);

/**
 * The ledger is saved as one row per month (PRD 2.4): Android cannot read back a single row
 * larger than about 2 MB, and an edit then rewrites only its own month. This row lists the months.
 */
export const TRANSACTION_MONTHS_KEY = 'firebuddy_mobile_transaction_months_v1';
/** Bucket for a transaction whose date is not YYYY-MM-DD, so it is still saved. */
export const UNDATED_MONTH = 'undated';

export function transactionMonthKey(month: string) {
  return `firebuddy_mobile_transactions_month_v1_${month}`;
}
