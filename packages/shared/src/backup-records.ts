/**
 * Checks the records inside a decrypted backup before they replace what is on the device
 * (PRD 2.4). A restore is saved before any screen draws it, so a damaged or hand-edited file must
 * be turned away here; otherwise it could leave the app unable to open.
 *
 * The checks cover only what screens and calculations rely on (ids, names, dates, amounts and the
 * few fixed choices), so every backup the app has ever written still passes.
 */

type Row = Record<string, unknown>;
type Check = (row: Row) => boolean;

const isText = (value: unknown): value is string => typeof value === 'string';
const isOptionalText = (value: unknown) => value == null || typeof value === 'string';
const isDateKey = (value: unknown) => isText(value) && /^\d{4}-\d{2}-\d{2}$/.test(value);
const isAmount = (value: unknown) => (isText(value) || typeof value === 'number') && value !== '' && Number.isFinite(Number(value));
const isTextList = (value: unknown) => Array.isArray(value) && value.every(isText);
const isRow = (value: unknown): value is Row => typeof value === 'object' && value !== null && !Array.isArray(value);

const checks: { key: string; label: string; optional?: boolean; check: Check }[] = [
  {
    key: 'transactions',
    label: 'transactions',
    check: (row) => isText(row.id) && isText(row.description) && isAmount(row.amount) && isDateKey(row.date)
      && (row.transactionType === 'income' || row.transactionType === 'expense')
      && isOptionalText(row.categoryId) && isOptionalText(row.accountId) && isTextList(row.tagIds),
  },
  {
    key: 'categories',
    label: 'categories',
    check: (row) => isText(row.id) && isText(row.name) && (row.categoryType === 'income' || row.categoryType === 'expense'),
  },
  { key: 'accounts', label: 'accounts', check: (row) => isText(row.id) && isText(row.name) && isText(row.type) },
  { key: 'tags', label: 'tags', check: (row) => isText(row.id) && isText(row.name) },
  {
    key: 'positions',
    label: 'wealth',
    check: (row) => isText(row.id) && isText(row.name) && (row.positionKind === 'asset' || row.positionKind === 'liability') && isText(row.positionType),
  },
  { key: 'snapshots', label: 'wealth values', check: (row) => isText(row.id) && isText(row.wealthPositionId) && isDateKey(row.valueDate) && isAmount(row.amount) },
  { key: 'contributions', label: 'contributions', check: (row) => isText(row.id) && isText(row.wealthPositionId) && isDateKey(row.contributionDate) && isAmount(row.amount) },
  {
    key: 'recurringRules',
    label: 'recurring transactions',
    optional: true,
    check: (row) => isText(row.id) && isText(row.frequency) && isDateKey(row.startDate) && typeof row.nextIndex === 'number'
      && isRow(row.template) && isTextList(row.template.tagIds) && isAmount(row.template.amount),
  },
  {
    key: 'cardRepayments',
    label: 'card repayments',
    optional: true,
    check: (row) => isText(row.id) && isText(row.cardAccountId) && isText(row.payingAccountId) && isAmount(row.amount) && isDateKey(row.date),
  },
  {
    key: 'accountTransfers',
    label: 'transfers',
    optional: true,
    check: (row) => isText(row.id) && isText(row.fromAccountId) && isText(row.toAccountId) && isAmount(row.amount) && isDateKey(row.date),
  },
];

/**
 * Returns a short message naming the first part of a backup that is damaged, or null when every
 * record is usable. Nothing is changed or repaired: a damaged backup is refused whole.
 */
export function findBackupRecordProblem(records: Record<string, unknown>): string | null {
  const damaged = (label: string) => `This backup is damaged (${label}). Nothing was changed.`;
  for (const { key, label, optional, check } of checks) {
    const slice = records[key];
    if (slice == null && optional) continue;
    if (!Array.isArray(slice) || !slice.every((row) => isRow(row) && check(row))) return damaged(label);
  }
  if (!isTextList(records.essentialCategoryIds)) return damaged('budgets');
  if (records.retirementPlan != null && !isRow(records.retirementPlan)) return damaged('FIRE plan');
  return null;
}
