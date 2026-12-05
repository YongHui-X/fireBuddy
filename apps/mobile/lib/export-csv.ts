import { currencyPrecision, buildTransactionCsv, getTransactionExportFilename, type Account, type Category, type Tag, type Transaction, type TransactionExportFilters, type WealthPosition } from '@firebuddy/shared';
import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { repaymentCsvRows, type CardRepayment } from './card-debt';
import { transferCsvRows, type AccountTransfer } from './transfers';

/**
 * Write the portable CSV to the cache directory and hand it to the system share sheet, the phone
 * equivalent of the web download. Returns false when the platform offers no share target.
 */
export async function shareTransactionsCsv(
  transactions: readonly Transaction[],
  categories: readonly Category[],
  accounts: readonly Account[],
  tags: readonly Tag[],
  filters: TransactionExportFilters = {},
  repayments: readonly CardRepayment[] = [],
  accountCurrency = 'SGD',
  transfers: readonly AccountTransfer[] = [],
  /** Wealth items a transfer can move money to or from. */
  positions: readonly Pick<WealthPosition, 'id' | 'name'>[] = [],
) {
  if (!(await Sharing.isAvailableAsync())) return false;
  const file = new File(Paths.cache, getTransactionExportFilename(filters));
  if (file.exists) file.delete();
  file.create();
  const base = buildTransactionCsv(transactions, categories, accounts, tags, accountCurrency);
  const accountNames = new Map([...positions, ...accounts].map((item) => [item.id, item.name]));
  const name = (id: string) => accountNames.get(id) ?? 'Unknown account';
  const transferRows = [
    ...repaymentCsvRows(repayments, name, accountCurrency, currencyPrecision(accountCurrency)),
    ...transferCsvRows(transfers, name, accountCurrency, currencyPrecision(accountCurrency)),
  ];
  file.write(base + (transferRows.length ? `${transferRows.join('\r\n')}\r\n` : ''));
  await Sharing.shareAsync(file.uri, { mimeType: 'text/csv', dialogTitle: 'Export transactions', UTI: 'public.comma-separated-values-text' });
  return true;
}
