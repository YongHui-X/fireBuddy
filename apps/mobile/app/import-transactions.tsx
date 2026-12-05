import { formatShortDate, getDeviceDateKey, hasNegativeAmounts, importSkipLabels, plainCategoryName, type DateOrder, type ImportField, type ImportInvestmentMode, type ImportSkipReason, type ImportTypeMode, type Transaction, type TransactionType } from '@firebuddy/shared';
import { useRouter } from 'expo-router';
import { FileSpreadsheet, FileUp, Sheet } from 'lucide-react-native';
import { useMemo, useState } from 'react';
import { Keyboard, StyleSheet, View } from 'react-native';

import { CategorySheet } from '@/components/categories/CategorySheet';
import { Screen } from '@/components/layout/Screen';
import { TransactionRow } from '@/components/transactions/TransactionRow';
import { ActionSheet, type SheetAction } from '@/components/ui/ActionSheet';
import { Button } from '@/components/ui/Button';
import { Card, CardHeader } from '@/components/ui/Card';
import { SettingRow } from '@/components/ui/ListRow';
import { PageToolbar } from '@/components/ui/PageToolbar';
import { AppText } from '@/components/ui/Text';
import { ToggleRow } from '@/components/ui/ToggleRow';
import { spacing } from '@/constants/tokens';
import { useTransactionImport } from '@/hooks/use-transaction-import';
import { shareImportTemplate } from '@/lib/import-file';
import { useFireBuddy } from '@/lib/fire-buddy-store';
import { usePrivacy } from '@/lib/privacy';

const PREVIEW_ROWS = 20;

const fieldLabels: Record<Exclude<ImportField, 'type'>, string> = {
  date: 'Date',
  amount: 'Amount',
  category: 'Category',
  description: 'Note',
  account: 'Account',
  currency: 'Currency',
};
const requiredFields = new Set<ImportField>(['date', 'amount']);

const typeModeLabels: Record<ImportTypeMode, { label: string; detail: string }> = {
  column: { label: 'A column says it', detail: 'Like a Type column with Income or Expense' },
  signed: { label: 'Amounts below zero are expenses', detail: 'The rest are income' },
  expense: { label: 'Every row is an expense', detail: 'Money you spent' },
  income: { label: 'Every row is income', detail: 'Money you received' },
};

const investmentModeLabels: Record<ImportInvestmentMode, { label: string; detail: string; value: string }> = {
  contribution: { label: 'Contributions in Wealth', detail: 'Money put into a holding. Not counted as spending.', value: 'Wealth' },
  skip: { label: 'Leave them out', detail: 'Nothing is recorded.', value: 'Left out' },
  expense: { label: 'Spending', detail: 'Counts in your expenses and savings rate.', value: 'Spending' },
};

const dateOrderLabels: Record<DateOrder, string> = {
  dmy: 'Day first, like 07/11/2026',
  mdy: 'Month first, like 11/07/2026',
  ymd: 'Year first, like 2026/11/07',
};

type Picker =
  | { kind: 'sheet' }
  | { kind: 'year' }
  | { kind: 'column'; field: ImportField }
  | { kind: 'type' }
  | { kind: 'date' }
  | { kind: 'account' }
  | { kind: 'investment' }
  | { kind: 'holding' }
  | { kind: 'category'; key: string; name: string; transactionType: TransactionType };

/**
 * Import transactions from a CSV, an Excel file or a Money Manager backup (PRD 8.2): pick a file, check the guessed columns,
 * map category names FireBuddy doesn't have, review what will be added, then add it all at once.
 * The file is read on this phone only.
 */
export default function ImportTransactionsScreen() {
  const router = useRouter();
  const { accounts, addCategory, categories, getAccountById, getCategoryById, notify } = useFireBuddy();
  // A category name from the file that the person chose to add to FireBuddy as a new category.
  const [newCategory, setNewCategory] = useState<{ key: string; name: string; transactionType: TransactionType } | null>(null);
  const { money } = usePrivacy();
  const flow = useTransactionImport();
  const [picker, setPicker] = useState<Picker | null>(null);
  const { file, mapping, preview, summary, inputs } = flow;

  const columnName = (index: number | null | undefined) => (index === null || index === undefined || !file ? 'Not in this file' : file.headers[index]);
  const accountName = (id: string) => getAccountById(id)?.name ?? 'Choose an account';

  // The first rows as they will appear in Transactions, built from the records about to be added.
  const sample = useMemo<Transaction[]>(() => inputs.slice(0, PREVIEW_ROWS).map((input, index) => ({
    ...input, id: `preview-${index}`, userId: 'preview', createdAt: '', updatedAt: '',
  })), [inputs]);

  async function shareTemplate() {
    try {
      if (!(await shareImportTemplate())) notify('Sharing is not available on this device.', 'error');
    } catch {
      notify('Unable to share the template.', 'error');
    }
  }

  function finish() {
    const added = flow.commit();
    if (!added.transactions && !added.contributions) return;
    const parts = [
      added.transactions ? `${added.transactions.toLocaleString('en-SG')} transaction${added.transactions === 1 ? '' : 's'}` : '',
      added.contributions ? `${added.contributions.toLocaleString('en-SG')} contribution${added.contributions === 1 ? '' : 's'} to Wealth` : '',
    ].filter(Boolean);
    notify(`Imported ${parts.join(' and ')}.`);
    router.replace(added.transactions ? '/(tabs)/transactions' : '/wealth');
  }

  const sheet = useMemo((): { title: string; description?: string; actions: SheetAction[] } | null => {
    if (!picker) return null;
    const close = (action: () => void) => () => { action(); setPicker(null); };
    if (picker.kind === 'sheet') {
      if (!flow.workbook) return null;
      return {
        title: 'Sheet',
        description: 'The sheet to import from.',
        actions: flow.workbook.sheets.map((item, index) => ({
          key: `sheet-${index}`,
          label: item.name,
          detail: flow.workbook!.details[index],
          selected: flow.sheetIndex === index,
          onSelect: close(() => flow.chooseSheet(index)),
        })),
      };
    }
    if (!file || !mapping) return null;
    if (picker.kind === 'year') {
      const latest = Number(getDeviceDateKey().slice(0, 4));
      return {
        title: 'Year',
        description: 'This sheet names no year. Pick the year its months are in.',
        actions: Array.from({ length: 8 }, (_, offset) => latest - offset).map((year) => ({ key: String(year), label: String(year), selected: flow.year === year, onSelect: close(() => flow.chooseYear(year)) })),
      };
    }
    if (picker.kind === 'column') {
      const field = picker.field;
      const options: SheetAction[] = file.headers.map((header, index) => ({
        key: `col-${index}`,
        label: header,
        detail: file.rows.find((row) => (row[index] ?? '').trim())?.[index]?.trim().slice(0, 40) ?? 'Empty',
        selected: mapping[field] === index,
        onSelect: close(() => flow.setColumn(field, index)),
      }));
      return {
        title: field === 'type' ? 'Income or expense column' : `${fieldLabels[field as Exclude<ImportField, 'type'>]} column`,
        description: 'The example under each column comes from its first filled row.',
        actions: requiredFields.has(field) ? options : [{ key: 'none', label: 'Not in this file', selected: mapping[field] === null, onSelect: close(() => flow.setColumn(field, null)) }, ...options],
      };
    }
    if (picker.kind === 'type') {
      return {
        title: 'Income or expense',
        description: 'How to tell money in from money spent.',
        // "Below zero" only makes sense when the file has amounts below zero; Money Manager writes every amount as positive.
        actions: (Object.keys(typeModeLabels) as ImportTypeMode[])
          .filter((mode) => mode !== 'signed' || flow.typeMode === 'signed' || hasNegativeAmounts(file.rows, mapping.amount))
          .map((mode) => ({
            key: mode,
            ...typeModeLabels[mode],
            selected: flow.typeMode === mode,
            onSelect: close(() => (mode === 'column' ? setPicker({ kind: 'column', field: 'type' }) : flow.chooseTypeMode(mode))),
          })),
      };
    }
    if (picker.kind === 'date') {
      return {
        title: 'Date order',
        description: 'How dates like 03/04/2026 are written in this file.',
        actions: (Object.keys(dateOrderLabels) as DateOrder[]).map((order) => ({ key: order, label: dateOrderLabels[order], selected: flow.dateOrder === order, onSelect: close(() => flow.setDateOrder(order)) })),
      };
    }
    if (picker.kind === 'account') {
      return {
        title: 'Account',
        description: mapping.account !== null ? 'Used for rows whose account name doesn’t match one of yours.' : 'Every imported row goes to this account.',
        actions: accounts.map((account) => ({ key: account.id, label: account.name, selected: flow.batchAccountId === account.id, onSelect: close(() => flow.setBatchAccountId(account.id)) })),
      };
    }
    if (picker.kind === 'investment') {
      return {
        title: 'Investments',
        description: 'FireBuddy keeps investments in Wealth, apart from spending.',
        actions: (Object.keys(investmentModeLabels) as ImportInvestmentMode[]).map((mode) => ({
          key: mode,
          label: investmentModeLabels[mode].label,
          detail: mode === 'contribution' && !flow.holdings.length ? 'Add an investment holding in Wealth first.' : investmentModeLabels[mode].detail,
          disabled: mode === 'contribution' && !flow.holdings.length,
          selected: flow.investmentMode === mode,
          onSelect: close(() => flow.setInvestmentMode(mode)),
        })),
      };
    }
    if (picker.kind === 'holding') {
      return {
        title: 'Holding',
        description: 'The investment these contributions go to.',
        actions: flow.holdings.map((holding) => ({ key: holding.id, label: holding.name, selected: flow.holdingId === holding.id, onSelect: close(() => flow.setHoldingId(holding.id)) })),
      };
    }
    const key = picker.key;
    const chosen = flow.categoryChoices[key] ?? null;
    return {
      title: picker.name,
      description: `Pick the FireBuddy ${picker.transactionType} category for these rows.`,
      actions: [
        {
          key: 'new',
          label: 'Add as a new category',
          detail: plainCategoryName(picker.name),
          onSelect: close(() => setNewCategory({ key, name: plainCategoryName(picker.name), transactionType: picker.transactionType })),
        },
        { key: 'none', label: 'Uncategorised', selected: chosen === null, onSelect: close(() => flow.chooseCategory(key, null)) },
        ...categories
          .filter((category) => category.categoryType === picker.transactionType)
          .map((category) => ({ key: category.id, label: category.name, selected: chosen === category.id, onSelect: close(() => flow.chooseCategory(key, category.id)) })),
      ],
    };
  }, [picker, file, mapping, flow, accounts, categories]);

  // Investment rows going to Wealth aren't left out; they are listed under Review instead.
  const skipped = preview ? (Object.entries(preview.skippedByReason) as [ImportSkipReason, number][]).filter(([reason]) => reason !== 'investment' || flow.investmentMode !== 'contribution') : [];
  const holdingName = flow.holdings.find((holding) => holding.id === flow.holdingId)?.name ?? '';

  return (
    <Screen>
      <PageToolbar title="Import transactions" description="From Excel, CSV or Money Manager. Read on this phone only." onBack={() => router.back()} />

      <Card padded={false}>
        <SettingRow
          first
          icon={FileUp}
          label={flow.workbook ? flow.workbook.name : 'Choose a file'}
          detail={file
            ? `${file.rows.length.toLocaleString('en-SG')} ${file.layout === 'monthly' ? 'monthly total' : 'row'}${file.rows.length === 1 ? '' : 's'}. Tap to choose another file.`
            : flow.workbook ? 'Tap to choose another file.' : 'CSV, Excel or a Money Manager backup (.mmbak).'}
          chevron
          onPress={() => void flow.pick()}
        />
        {flow.workbook && flow.workbook.sheets.length > 1 ? (
          <SettingRow icon={Sheet} label="Sheet" value={flow.workbook.sheets[flow.sheetIndex]?.name} chevron onPress={() => setPicker({ kind: 'sheet' })} />
        ) : null}
        {/* The template only helps before a file is chosen; once one is open it is just noise. */}
        {!flow.workbook ? (
          <SettingRow icon={FileSpreadsheet} label="Get the template" detail="A CSV with the columns to fill in, and two examples." chevron onPress={() => void shareTemplate()} />
        ) : null}
      </Card>

      {file && mapping && file.layout === 'monthly' ? (
        <Card padded={false}>
          <View style={styles.cardHead}>
            <CardHeader title="Monthly totals" subtitle="Each filled month becomes one transaction on the last day of that month. Totals and rates are left out." />
          </View>
          {!file.yearFound ? <SettingRow first label="Year" value={String(flow.year)} chevron onPress={() => setPicker({ kind: 'year' })} /> : null}
          <SettingRow first={file.yearFound} label="Add to account" value={accountName(flow.batchAccountId)} chevron onPress={() => setPicker({ kind: 'account' })} />
        </Card>
      ) : null}

      {file && mapping && file.layout === 'rows' ? (
        <Card padded={false}>
          <View style={styles.cardHead}>
            <CardHeader title="Columns" subtitle="Guessed from the column names. Tap one to change it." />
          </View>
          {(['date', 'amount'] as const).map((field, index) => (
            <SettingRow key={field} first={index === 0} label={fieldLabels[field]} value={columnName(mapping[field])} chevron onPress={() => setPicker({ kind: 'column', field })} />
          ))}
          <SettingRow
            label="Income or expense"
            value={flow.typeMode === 'column' ? columnName(mapping.type) : typeModeLabels[flow.typeMode].label}
            chevron
            onPress={() => setPicker({ kind: 'type' })}
          />
          {(['category', 'description', 'account', 'currency'] as const).map((field) => (
            <SettingRow key={field} label={fieldLabels[field]} value={columnName(mapping[field])} chevron onPress={() => setPicker({ kind: 'column', field })} />
          ))}
          <SettingRow label="Date order" value={dateOrderLabels[flow.dateOrder].split(',')[0]} chevron onPress={() => setPicker({ kind: 'date' })} />
          <SettingRow label={mapping.account !== null ? 'Other rows go to' : 'Add to account'} value={accountName(flow.batchAccountId)} chevron onPress={() => setPicker({ kind: 'account' })} />
        </Card>
      ) : null}

      {preview && preview.unknownCategories.length ? (
        <Card padded={false}>
          <View style={styles.cardHead}>
            <CardHeader
              title="Categories"
              subtitle={`${preview.unknownCategories.length} name${preview.unknownCategories.length === 1 ? '' : 's'} not in FireBuddy. Pick one of yours for each, or leave it Uncategorised.`}
            />
          </View>
          {preview.unknownCategories.map((item, index) => {
            const chosen = flow.categoryChoices[item.key];
            return (
              <SettingRow
                key={item.key}
                first={index === 0}
                label={item.name}
                detail={`${item.transactionType === 'income' ? 'Income' : 'Expense'}, ${item.count} row${item.count === 1 ? '' : 's'}`}
                value={chosen ? getCategoryById(chosen)?.name ?? 'Uncategorised' : 'Uncategorised'}
                chevron
                onPress={() => setPicker({ kind: 'category', key: item.key, name: item.name, transactionType: item.transactionType })}
              />
            );
          })}
        </Card>
      ) : null}

      {preview && preview.investments.rows ? (
        <Card padded={false}>
          <View style={styles.cardHead}>
            <CardHeader
              title="Investments"
              subtitle={`${preview.investments.rows} row${preview.investments.rows === 1 ? '' : 's'} of money put into investments, ${money(preview.investments.total, 2)}.`}
            />
          </View>
          <SettingRow first label="Record as" value={investmentModeLabels[flow.investmentMode].value} chevron onPress={() => setPicker({ kind: 'investment' })} />
          {flow.investmentMode === 'contribution' ? (
            <SettingRow label="Holding" value={holdingName} chevron onPress={() => setPicker({ kind: 'holding' })} />
          ) : null}
          {flow.investmentMode === 'contribution' && flow.contributionInputs.length ? (
            <View style={styles.toggleWrap}>
              <ToggleRow
                label={`Also add ${money(flow.contributionTotal, 2)} to ${holdingName}'s value`}
                help={`Its value is ${money(flow.holdingValue, 2)} now. Leave this off if that already includes this money.`}
                value={flow.addToValue}
                onChange={flow.setAddToValue}
              />
            </View>
          ) : null}
        </Card>
      ) : null}

      {preview ? (
        <Card>
          <CardHeader title="Review" subtitle={summary.first && summary.last ? `${formatShortDate(summary.first)} to ${formatShortDate(summary.last)}` : 'Nothing to add yet'} />
          <View style={styles.figures}>
            <Figure label="To add" value={inputs.length.toLocaleString('en-SG')} />
            <Figure label="Income" value={money(summary.income, 2)} />
            <Figure label="Expenses" value={money(summary.expenses, 2)} />
          </View>
          {summary.byAccount.size > 1 ? (
            <View style={styles.list}>
              {[...summary.byAccount.entries()].map(([id, entry]) => (
                <AppText key={id} variant="caption" tone="ink2">{accountName(id)}: {entry.count} row{entry.count === 1 ? '' : 's'}</AppText>
              ))}
            </View>
          ) : null}
          {flow.contributionInputs.length ? (
            <AppText variant="caption" tone="ink2">
              {`Also ${flow.contributionInputs.length} contribution${flow.contributionInputs.length === 1 ? '' : 's'} to ${holdingName} in Wealth, ${money(flow.contributionTotal, 2)}${flow.addToValue ? `, raising its value to ${money(flow.holdingValue + flow.contributionTotal, 2)}` : ''}.`}
            </AppText>
          ) : null}
          {preview.typeMismatch ? (
            <AppText variant="caption" tone="warning">
              {`${preview.typeMismatch.rows} row${preview.typeMismatch.rows === 1 ? '' : 's'} (${preview.typeMismatch.names.slice(0, 3).join(', ')}${preview.typeMismatch.names.length > 3 ? ' and more' : ''}) will be added as ${preview.typeMismatch.transactionType}, but ${preview.typeMismatch.names.length === 1 ? 'that is an' : 'those are'} ${preview.typeMismatch.transactionType === 'income' ? 'expense' : 'income'} ${preview.typeMismatch.names.length === 1 ? 'category' : 'categories'} in FireBuddy. Check Income or expense above.`}
            </AppText>
          ) : null}
          {skipped.length ? (
            <View style={styles.list}>
              <AppText variant="captionMedium" tone="ink2">Left out</AppText>
              {skipped.map(([reason, count]) => (
                <AppText key={reason} variant="caption" tone="ink2">{importSkipLabels[reason]}: {count}</AppText>
              ))}
            </View>
          ) : null}
          {preview.duplicates ? (
            <ToggleRow
              label={`Include ${preview.duplicates} possible duplicate${preview.duplicates === 1 ? '' : 's'}`}
              help="Same date, type, amount and note as a transaction you already have."
              value={flow.includeDuplicates}
              onChange={flow.setIncludeDuplicates}
            />
          ) : null}
          {sample.length ? (
            <View>
              <AppText variant="captionMedium" tone="ink2" style={styles.sampleTitle}>
                {inputs.length > PREVIEW_ROWS ? `First ${PREVIEW_ROWS} of ${inputs.length.toLocaleString('en-SG')}` : 'What will be added'}
              </AppText>
              {sample.map((transaction, index) => (
                <TransactionRow
                  key={transaction.id}
                  first={index === 0}
                  transaction={transaction}
                  category={transaction.categoryId ? getCategoryById(transaction.categoryId) : undefined}
                  account={getAccountById(transaction.accountId)}
                />
              ))}
            </View>
          ) : null}
          <Button
            label={inputs.length
              ? `Import ${inputs.length.toLocaleString('en-SG')} transaction${inputs.length === 1 ? '' : 's'}`
              : flow.contributionInputs.length ? `Add ${flow.contributionInputs.length.toLocaleString('en-SG')} contribution${flow.contributionInputs.length === 1 ? '' : 's'} to Wealth` : 'Nothing to import'}
            variant="primary"
            block
            disabled={!inputs.length && !flow.contributionInputs.length}
            onPress={finish}
          />
        </Card>
      ) : file && mapping ? (
        <AppText variant="caption" tone="ink2" style={styles.hint}>Choose the date and amount columns to see what will be added.</AppText>
      ) : null}

      <CategorySheet
        open={Boolean(newCategory)}
        mode="add"
        categoryType={newCategory?.transactionType ?? 'expense'}
        initialName={newCategory?.name}
        onClose={() => setNewCategory(null)}
        onSave={(input) => {
          Keyboard.dismiss();
          if (!newCategory) return;
          const category = addCategory(input);
          // Only rows of the type it was made for take it; a category saved as the other type stays unpicked.
          if (category.categoryType === newCategory.transactionType) flow.chooseCategory(newCategory.key, category.id);
          setNewCategory(null);
          notify(`${category.name} added.`);
        }}
      />
      <ActionSheet open={Boolean(sheet)} onClose={() => setPicker(null)} title={sheet?.title ?? ''} description={sheet?.description} actions={sheet?.actions ?? []} />
    </Screen>
  );
}

/** A small stacked figure: label above value, so long amounts wrap as a unit rather than leave a word alone. */
function Figure({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.figure}>
      <AppText variant="caption" tone="ink2">{label}</AppText>
      <AppText variant="amountSmall" numberOfLines={1} adjustsFontSizeToFit>{value}</AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  cardHead: {
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.lg,
  },
  toggleWrap: {
    paddingHorizontal: spacing.lg,
    paddingBottom: spacing.md,
  },
  figures: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.md,
    marginBottom: spacing.md,
  },
  figure: {
    flexGrow: 1,
    flexBasis: 90,
    gap: 2,
  },
  list: {
    gap: 2,
    marginBottom: spacing.md,
  },
  sampleTitle: {
    marginTop: spacing.sm,
  },
  hint: {
    paddingHorizontal: spacing.lg,
  },
});
