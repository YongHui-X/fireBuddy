import { describeActiveFilters, formatDateLabel, formatMonthLabel, formatShortDate, type ActiveFilterKey, type LedgerFilters, type Transaction } from '@firebuddy/shared';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { ArrowRightLeft, Copy, Download, EllipsisVertical, FileUp, Pencil, Repeat, SlidersHorizontal, Tags, Trash2, Wallet } from 'lucide-react-native';
import { useMemo, useState } from 'react';
import { Pressable, SectionList, StyleSheet, View } from 'react-native';

import { HeroBand } from '@/components/layout/HeroBand';
import { Screen, useScreenInsets } from '@/components/layout/Screen';
import { ActiveFilters } from '@/components/transactions/ActiveFilters';
import { FiltersSheet, type LedgerFilterDraft } from '@/components/transactions/FiltersSheet';
import { RecurringSheet } from '@/components/transactions/RecurringSheet';
import { TagsSheet } from '@/components/transactions/TagsSheet';
import { TransactionDetailsSheet } from '@/components/transactions/TransactionDetailsSheet';
import { TransactionRow } from '@/components/transactions/TransactionRow';
import { ActionSheet } from '@/components/ui/ActionSheet';
import { BottomSheet } from '@/components/ui/BottomSheet';
import { Button } from '@/components/ui/Button';
import { DateField } from '@/components/ui/DateField';
import { Card } from '@/components/ui/Card';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { EmptyState } from '@/components/ui/EmptyState';
import { IconButton } from '@/components/ui/IconButton';
import { MonthStepper } from '@/components/ui/MonthStepper';
import { PageToolbar } from '@/components/ui/PageToolbar';
import { SearchField } from '@/components/ui/SearchField';
import { AppText } from '@/components/ui/Text';
import { SelectField, TextField } from '@/components/ui/TextField';
import { layout, radii, spacing } from '@/constants/tokens';
import { transferSideId } from '@/lib/transfers';
import { isRepayment, isTransfer, useCurrentMonth, useFilteredLedger, useTransactionMonths, type LedgerRepayment, type LedgerTransfer } from '@/hooks/use-ledger';
import { shareTransactionsCsv } from '@/lib/export-csv';
import { useFireBuddy } from '@/lib/fire-buddy-store';
import { usePrivacy } from '@/lib/privacy';
import { useTheme } from '@/lib/theme';
import { useResetWhen } from '@/hooks/use-reset-when';

const emptyFilters: LedgerFilterDraft = { transactionType: null, categoryId: null, accountId: null, tagId: null, startDate: null, endDate: null };

/** The ledger: month stepper, search, a Filters sheet, totals, then day-grouped rows. */
export default function TransactionsScreen() {
  const router = useRouter();
  const { theme } = useTheme();
  const { money, reportMoney, currency } = usePrivacy();
  const insets = useScreenInsets();
  const { q, month: requestedMonth, saved, from, to } = useLocalSearchParams<{ q?: string; month?: string; saved?: string; from?: string; to?: string }>();
  const { transactions, categories, accounts, positions, tags, recurringRules, getCategoryById, getAccountById, deleteTransaction, updateCardRepayment, deleteCardRepayment, deleteAccountTransfer, duplicateTransaction, addTag, renameTag, deleteTag, updateRecurringRule, deleteRecurringRule, notify } = useFireBuddy();
  const latestMonth = useCurrentMonth();
  const months = useTransactionMonths();
  const [pickedMonth, setMonth] = useState(latestMonth);
  // A month with no entries left (say, after deleting its last one) falls back to the newest month.
  const month = months.includes(pickedMonth) ? pickedMonth : (months[0] ?? latestMonth);
  const [search, setSearch] = useState('');
  const [draft, setDraft] = useState<LedgerFilterDraft>(emptyFilters);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [monthPickerOpen, setMonthPickerOpen] = useState(false);
  const [overflowOpen, setOverflowOpen] = useState(false);
  const [menuFor, setMenuFor] = useState<Transaction | null>(null);
  const [viewing, setViewing] = useState<Transaction | null>(null);
  const [deleting, setDeleting] = useState<Transaction | null>(null);
  const [viewingRepayment, setViewingRepayment] = useState<LedgerRepayment | null>(null);
  const [deletingRepayment, setDeletingRepayment] = useState<LedgerRepayment | null>(null);
  const [deletingTransfer, setDeletingTransfer] = useState<LedgerTransfer | null>(null);
  /** An account or Wealth item on one side of a transfer. */
  const placeName = (id: string) => getAccountById(id)?.name ?? positions.find((item) => item.id === id)?.name ?? 'Deleted item';
  const [repaymentEditing, setRepaymentEditing] = useState(false);
  const [repaymentAmount, setRepaymentAmount] = useState('');
  const [repaymentDate, setRepaymentDate] = useState('');
  const [repaymentPayer, setRepaymentPayer] = useState('');
  const [repaymentPayerOpen, setRepaymentPayerOpen] = useState(false);
  const [repaymentError, setRepaymentError] = useState<string | null>(null);
  const [tagsOpen, setTagsOpen] = useState(false);
  const [recurringOpen, setRecurringOpen] = useState(false);
  const [exporting, setExporting] = useState(false);

  useResetWhen(typeof q === 'string' && q ? q : null, () => setSearch(q as string));

  // Arriving from a save: show that month with no filters so the new entry is on screen.
  const arrival = typeof requestedMonth === 'string' && /^\d{4}-\d{2}$/.test(requestedMonth) ? `${requestedMonth}|${saved ?? ''}` : null;
  useResetWhen(arrival, () => {
    setMonth(requestedMonth as string);
    setDraft(emptyFilters);
    setSearch('');
  });

  // Arriving from Insights for a day, week or year: show that date range with no other filters.
  const isDateKey = (value: unknown): value is string => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value);
  const rangeArrival = isDateKey(from) && isDateKey(to) ? `${from}|${to}|${saved ?? ''}` : null;
  useResetWhen(rangeArrival, () => {
    setMonth((to as string).slice(0, 7));
    setDraft({ ...emptyFilters, startDate: from as string, endDate: to as string });
    setSearch('');
  });

  const filters = useMemo<LedgerFilters>(() => ({ ...draft, search, monthKey: month }), [draft, search, month]);
  const ledger = useFilteredLedger(filters);
  const customRange = Boolean(draft.startDate || draft.endDate);
  // Show the actual dates in the period header; fall back to a generic label when one end is open.
  const customRangeLabel = !customRange
    ? undefined
    : draft.startDate && draft.endDate
      ? draft.startDate === draft.endDate ? formatShortDate(draft.startDate) : `${formatShortDate(draft.startDate)} – ${formatShortDate(draft.endDate)}`
      : draft.startDate
        ? `From ${formatShortDate(draft.startDate)}`
        : `Until ${formatShortDate(draft.endDate as string)}`;

  // The sign stays with its amount (a no break space), and long totals such as a year's step down a size.
  const expensesText = `-\u00a0${reportMoney(ledger.expenses)}`;
  const incomeText = `+\u00a0${reportMoney(ledger.income)}`;

  // One removable chip per active filter, named rather than counted.
  const activeChips = describeActiveFilters(draft, {
    categoryName: (id) => getCategoryById(id)?.name,
    accountName: (id) => getAccountById(id)?.name,
    tagName: (id) => tags.find((tag) => tag.id === id)?.name,
    rangeLabel: customRangeLabel,
  });
  const removeFilter = (key: ActiveFilterKey) =>
    setDraft((current) => (key === 'dates' ? { ...current, startDate: null, endDate: null } : { ...current, [key]: null }));

  const tagUsage = useMemo(() => {
    const counts = new Map<string, number>();
    for (const transaction of transactions) for (const tagId of transaction.tagIds) counts.set(tagId, (counts.get(tagId) ?? 0) + 1);
    return counts;
  }, [transactions]);

  /** Share the rows currently on screen as CSV, so the export always matches what the person is looking at. */
  async function exportCsv() {
    if (exporting) return;
    setExporting(true);
    try {
      const bounds = customRange
        ? { startDate: draft.startDate ?? undefined, endDate: draft.endDate ?? undefined }
        : { startDate: `${month}-01`, endDate: `${month}-${String(new Date(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 0).getDate()).padStart(2, '0')}` };
      const shared = await shareTransactionsCsv(ledger.rows.filter((item): item is Transaction => !isRepayment(item) && !isTransfer(item)), categories, accounts, tags, {
        ...bounds,
        transactionType: draft.transactionType ?? undefined,
        categoryId: draft.categoryId ?? undefined,
        accountId: draft.accountId ?? undefined,
        tagId: draft.tagId ?? undefined,
        search: search || undefined,
      }, ledger.rows.filter(isRepayment), currency, ledger.rows.filter(isTransfer), positions);
      if (!shared) notify('Sharing is not available on this device.', 'error');
    } catch (error) {
      notify(error instanceof Error ? error.message : 'Unable to export transactions.', 'error');
    } finally {
      setExporting(false);
    }
  }

  const header = (
    <View style={styles.header}>
      {/* The navy band holds the title and the period's two totals (DESIGN.md, navy bands on the tab screens). */}
      <HeroBand>
        <PageToolbar
          tone="hero"
          title="Transactions"
          description="Review income and expenses across your accounts."
          trailing={(
            <View style={styles.toolbarActions}>
              <IconButton icon={Repeat} tone="hero" accessibilityLabel={`Recurring, ${recurringRules.length} set up`} onPress={() => setRecurringOpen(true)} />
              <IconButton icon={EllipsisVertical} tone="hero" accessibilityLabel="More actions" onPress={() => setOverflowOpen(true)} />
            </View>
          )}
        />
        <View style={styles.summary}>
          <View style={[styles.summaryCell, { backgroundColor: theme.heroChipBg }]}>
            <AppText variant="overline" tone="heroMuted">Expenses</AppText>
            <AppText variant="metric" numberOfLines={1} style={[fitMetric(expensesText), { color: theme.heroExpenseInk }]}>{expensesText}</AppText>
          </View>
          <View style={[styles.summaryCell, { backgroundColor: theme.heroChipBg }]}>
            <AppText variant="overline" tone="heroMuted">Income</AppText>
            <AppText variant="metric" numberOfLines={1} style={[fitMetric(incomeText), { color: theme.heroIncomeInk }]}>{incomeText}</AppText>
          </View>
        </View>
      </HeroBand>
      <SearchField value={search} onChangeText={setSearch} />
      {/* Filters and the month share one row, so the period and its filters read together. */}
      <View style={styles.filterRow}>
        <Button
          label="Filters"
          icon={SlidersHorizontal}
          variant="secondary"
          onPress={() => setFiltersOpen(true)}
          accessibilityState={{ expanded: filtersOpen }}
        />
        <MonthStepper compact months={months} value={month} onChange={setMonth} onOpenPicker={() => setMonthPickerOpen(true)} valueLabel={customRangeLabel} style={styles.monthStepper} />
      </View>
      {activeChips.length ? (
        <View style={styles.activeRow}>
          <ActiveFilters chips={activeChips} onRemove={removeFilter} onClear={() => setDraft(emptyFilters)} />
        </View>
      ) : null}
    </View>
  );

  return (
    <Screen scroll={false} heroTop>
      <SectionList
        sections={ledger.sections}
        keyExtractor={(item) => item.id}
        stickySectionHeadersEnabled={false}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
        initialNumToRender={12}
        contentContainerStyle={[styles.list, { paddingBottom: insets.contentBottom }]}
        ListHeaderComponent={header}
        renderSectionHeader={({ section }) => (
          <AppText variant="overline" tone="ink2" style={styles.sectionHeader}>{formatDateLabel(section.dateKey)}</AppText>
        )}
        renderItem={({ item, index, section }) => (
          <View style={[styles.rowCard, { backgroundColor: theme.surface, borderColor: theme.line }, index === 0 ? styles.rowFirst : null, index === section.data.length - 1 ? styles.rowLast : null]}>
            {isTransfer(item) ? <Pressable accessibilityRole="button" accessibilityLabel={`Transfer to ${placeName(transferSideId(item, 'to'))}`} onPress={() => setDeletingTransfer(item)} style={styles.transferRow}>
              <ArrowRightLeft size={20} color={theme.accentText} />
              <View style={styles.transferCopy}>
                <AppText variant="bodySemibold" numberOfLines={1}>Transfer</AppText>
                <AppText variant="caption" tone="ink2" numberOfLines={1}>{placeName(transferSideId(item, 'from'))} → {placeName(transferSideId(item, 'to'))}</AppText>
              </View>
              <AppText variant="amount">{money(item.amount)}</AppText>
            </Pressable> : isRepayment(item) ? <Pressable accessibilityRole="button" accessibilityLabel={`Repayment to ${getAccountById(item.cardAccountId)?.name ?? 'card'}`} onPress={() => { setViewingRepayment(item); setRepaymentEditing(false); setRepaymentAmount(item.amount); setRepaymentDate(item.date); setRepaymentPayer(item.payingAccountId); setRepaymentError(null); }} style={styles.transferRow}>
              <ArrowRightLeft size={20} color={theme.accentText} />
              <View style={styles.transferCopy}>
                <AppText variant="bodySemibold" numberOfLines={1}>Card repayment</AppText>
                <AppText variant="caption" tone="ink2" numberOfLines={1}>{getAccountById(item.payingAccountId)?.name ?? 'Account'} → {getAccountById(item.cardAccountId)?.name ?? 'Card'} · Transfer</AppText>
              </View>
              <AppText variant="amount">{money(item.amount)}</AppText>
            </Pressable> : <TransactionRow
              transaction={item}
              category={getCategoryById(item.categoryId)}
              account={getAccountById(item.accountId)}
              onPress={setViewing}
              onMenu={setMenuFor}
              first
            />}
          </View>
        )}
        ListEmptyComponent={(
          <Card>
            {ledger.activeFilterCount || search ? (
              <EmptyState
                doudou="oops"
                title="No transactions match these filters"
                message="Clear the filters to see everything recorded this month."
                actionLabel="Clear filters"
                onAction={() => { setDraft(emptyFilters); setSearch(''); }}
              />
            ) : (
              // Nothing recorded in this month at all, whether or not other months have entries.
              <EmptyState
                doudou="peek"
                title="No transactions were recorded"
                message="Have you written your expenses for today?"
                actionLabel="Add transaction"
                onAction={() => router.push('/add-transaction')}
              />
            )}
          </Card>
        )}
      />

      <FiltersSheet open={filtersOpen} value={draft} onClose={() => setFiltersOpen(false)} onApply={setDraft} />
      <ActionSheet
        open={monthPickerOpen}
        onClose={() => setMonthPickerOpen(false)}
        title="Month"
        actions={months.map((option) => ({ label: formatMonthLabel(option), selected: option === month && !customRange, onSelect: () => { setMonth(option); setDraft((current) => ({ ...current, startDate: null, endDate: null })); } }))}
      />
      <RecurringSheet
        open={recurringOpen}
        rules={recurringRules}
        categories={categories}
        accounts={accounts}
        onClose={() => setRecurringOpen(false)}
        onSave={(rule) => {
          updateRecurringRule(rule);
          notify(rule.paused ? `${rule.template.description} paused.` : `${rule.template.description} updated.`);
        }}
        onStop={(rule) => {
          deleteRecurringRule(rule.id);
          notify(`${rule.template.description} no longer repeats.`);
        }}
      />
      <ActionSheet
        open={overflowOpen}
        onClose={() => setOverflowOpen(false)}
        title="Transactions"
        actions={[
          { label: 'Recurring', detail: recurringRules.length ? `${recurringRules.length} repeating` : 'Salary, rent, subscriptions', icon: Repeat, onSelect: () => setRecurringOpen(true) },
          { label: 'Manage tags', detail: `${tags.length} tag${tags.length === 1 ? '' : 's'}`, icon: Tags, onSelect: () => setTagsOpen(true) },
          { label: 'Export CSV', detail: ledger.rows.length ? `${ledger.rows.length} row${ledger.rows.length === 1 ? '' : 's'} shown` : 'Nothing to export', icon: Download, disabled: exporting || !ledger.rows.length, onSelect: () => void exportCsv() },
          { label: 'Import from a file', detail: 'Excel, CSV or Money Manager', icon: FileUp, onSelect: () => router.push('/import-transactions') },
          { label: 'Accounts', detail: 'Manage payment accounts', icon: Wallet, onSelect: () => router.push('/accounts') },
        ]}
      />
      <TagsSheet
        open={tagsOpen}
        tags={tags}
        usageCounts={tagUsage}
        onClose={() => setTagsOpen(false)}
        onCreate={(name) => { addTag(name); notify(`${name} added.`); }}
        onRename={(id, name) => { renameTag(id, name); notify('Tag renamed.'); }}
        onDelete={(id) => { deleteTag(id); notify('Tag deleted.'); }}
      />
      <ActionSheet
        open={Boolean(menuFor)}
        onClose={() => setMenuFor(null)}
        title={menuFor?.description}
        description={menuFor ? `${formatDateLabel(menuFor.date)} · ${money(menuFor.amount)}` : undefined}
        actions={menuFor ? [
          { label: 'Edit', icon: Pencil, onSelect: () => router.push({ pathname: '/add-transaction', params: { id: menuFor.id } }) },
          { label: 'Duplicate', icon: Copy, onSelect: () => { duplicateTransaction(menuFor.id); notify('Transaction duplicated.'); } },
          { label: 'Delete', icon: Trash2, tone: 'danger', onSelect: () => setDeleting(menuFor) },
        ] : []}
      />
      <TransactionDetailsSheet
        transaction={viewing}
        onClose={() => setViewing(null)}
        onEdit={(transaction) => { setViewing(null); router.push({ pathname: '/add-transaction', params: { id: transaction.id } }); }}
        onDelete={(transaction) => { setViewing(null); setDeleting(transaction); }}
      />
      <BottomSheet open={Boolean(viewingRepayment)} onClose={() => setViewingRepayment(null)} title={repaymentEditing ? 'Edit repayment' : 'Card repayment'} description="A transfer between accounts. It does not count as income or spending." footer={<View style={styles.transferDetails}>
        {repaymentEditing ? <>
          <Button label="Save changes" block onPress={() => {
            if (!viewingRepayment) return;
            const error = updateCardRepayment(viewingRepayment.id, repaymentPayer, repaymentAmount, repaymentDate);
            if (error) return setRepaymentError(error);
            setViewingRepayment(null); notify('Repayment updated.');
          }} />
          <Button label="Cancel" variant="text" block onPress={() => setRepaymentEditing(false)} />
        </> : <>
          <Button label="Edit" variant="secondary" block onPress={() => setRepaymentEditing(true)} />
          <Button label="Delete repayment" variant="danger" block onPress={() => { setDeletingRepayment(viewingRepayment); setViewingRepayment(null); }} />
        </>}
      </View>}>
        {viewingRepayment ? repaymentEditing ? <View style={styles.transferDetails}>
          {repaymentError ? <AppText variant="bodySmall" tone="danger">{repaymentError}</AppText> : null}
          <TextField label={`Repayment amount (${currency})`} value={repaymentAmount} onChangeText={(text) => { setRepaymentAmount(text.replace(/[^\d.]/g, '')); setRepaymentError(null); }} keyboardType="decimal-pad" />
          <DateField label="Date" value={repaymentDate} onChange={setRepaymentDate} maximumDate={new Date()} />
          <SelectField label="Paying account" value={getAccountById(repaymentPayer)?.name ?? ''} onPress={() => setRepaymentPayerOpen(true)} />
        </View> : <View style={styles.transferDetails}>
          <AppText variant="heroFigure">{money(viewingRepayment.amount)}</AppText>
          <AppText variant="bodySmall">{getAccountById(viewingRepayment.payingAccountId)?.name ?? 'Account'} → {getAccountById(viewingRepayment.cardAccountId)?.name ?? 'Card'}</AppText>
          <AppText variant="caption" tone="ink2">{formatDateLabel(viewingRepayment.date)}</AppText>
        </View> : null}
      </BottomSheet>
      <ActionSheet open={repaymentPayerOpen} onClose={() => setRepaymentPayerOpen(false)} title="Paying account" actions={accounts.filter((item) => item.type === 'cash' || item.type === 'bank').map((item) => ({ label: item.name, selected: item.id === repaymentPayer, onSelect: () => setRepaymentPayer(item.id) }))} />
      <ConfirmDialog open={Boolean(deletingTransfer)} title="Delete transfer?" message={deletingTransfer ? `${money(deletingTransfer.amount)} from ${placeName(transferSideId(deletingTransfer, 'from'))} to ${placeName(transferSideId(deletingTransfer, 'to'))} on ${formatDateLabel(deletingTransfer.date)}. Both balances go back.` : ''} confirmLabel="Delete" onCancel={() => setDeletingTransfer(null)} onConfirm={() => { if (deletingTransfer) deleteAccountTransfer(deletingTransfer.id); setDeletingTransfer(null); notify('Transfer deleted.'); }} />
      <ConfirmDialog open={Boolean(deletingRepayment)} title="Delete repayment?" message="This restores the card debt and paying account balance. The transfer will leave your ledger." confirmLabel="Delete" onCancel={() => setDeletingRepayment(null)} onConfirm={() => { if (deletingRepayment) deleteCardRepayment(deletingRepayment.id); setDeletingRepayment(null); notify('Repayment deleted.'); }} />
      <ConfirmDialog
        open={Boolean(deleting)}
        title="Delete transaction?"
        message={deleting ? `Delete “${deleting.description}”? This cannot be undone.` : ''}
        confirmLabel="Delete"
        onCancel={() => setDeleting(null)}
        onConfirm={() => {
          if (deleting) {
            deleteTransaction(deleting.id);
            notify('Transaction deleted.');
          }
          setDeleting(null);
        }}
      />
    </Screen>
  );
}

/** A smaller size for long header totals, so the figure fits its half width cell on one line on every platform. */
function fitMetric(text: string) {
  if (text.length <= 12) return null;
  return text.length <= 14 ? { fontSize: 18, lineHeight: 22 } : { fontSize: 15, lineHeight: 20 };
}

const styles = StyleSheet.create({
  transferRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, minHeight: 60, paddingVertical: spacing.sm },
  transferCopy: { flex: 1, minWidth: 0, gap: 2 },
  transferDetails: { gap: spacing.md },
  toolbarActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
  },
  list: {
    paddingHorizontal: layout.gutter,
    paddingTop: spacing.xl,
  },
  header: {
    gap: spacing.lg,
    marginBottom: spacing.sm,
  },
  filterRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  monthStepper: {
    flex: 1,
    minWidth: 0,
  },
  activeRow: {
    marginTop: -spacing.xs,
  },
  summary: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  summaryCell: {
    flex: 1,
    padding: layout.cardPad,
    gap: 4,
    borderRadius: radii.card,
  },
  sectionHeader: {
    marginTop: spacing.lg,
    marginBottom: spacing.sm,
    marginLeft: 2,
  },
  rowCard: {
    paddingHorizontal: 14,
    borderWidth: StyleSheet.hairlineWidth,
    borderTopWidth: 0,
  },
  rowFirst: {
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopLeftRadius: radii.card,
    borderTopRightRadius: radii.card,
  },
  rowLast: {
    borderBottomLeftRadius: radii.card,
    borderBottomRightRadius: radii.card,
  },
});
