import {
  buildImportPreview,
  detectDateOrder,
  getDeviceDateKey,
  guessColumnMapping,
  guessTypeMode,
  latestSnapshotByPosition,
  prepareImportSheet,
  summariseImport,
  toImportContributions,
  toImportInputs,
  type DateOrder,
  type ImportField,
  type ImportInvestmentMode,
  type ImportMapping,
  type ImportSheet,
  type ImportSheetLayout,
  type ImportTypeMode,
} from '@firebuddy/shared';
import { useCallback, useMemo, useState } from 'react';

import { pickImportFile } from '@/lib/import-file';
import { useFireBuddy } from '@/lib/fire-buddy-store';
import { usePrivacy } from '@/lib/privacy';

export interface ImportFileState {
  name: string;
  headers: string[];
  rows: string[][];
  layout: ImportSheetLayout;
  /** Monthly totals only: false when the sheet names no year and the person picks one. */
  yearFound: boolean;
}

/** A picked file with its sheets, so the person can switch sheets without picking the file again. */
export interface ImportWorkbook {
  name: string;
  sheets: ImportSheet[];
  /** For each sheet: what FireBuddy finds in it, shown in the sheet picker. */
  details: string[];
}

const thisYear = () => Number(getDeviceDateKey().slice(0, 4));

/** One line for the sheet picker: monthly totals, rows with dates and amounts, or neither. */
function describeSheet(sheet: ImportSheet) {
  const prepared = prepareImportSheet(sheet.rows, thisYear());
  if ('error' in prepared) return prepared.error.startsWith('This sheet has months') ? 'Monthly totals, none filled in yet' : 'Nothing to import';
  const count = prepared.rows.length.toLocaleString('en-SG');
  if (prepared.layout === 'monthly') return `Monthly totals, ${count} to import`;
  return prepared.recognised ? `${count} rows with dates and amounts` : 'No date and amount columns found';
}

/** The sheet to open first: the first FireBuddy can read, else the first. */
function firstReadableSheet(sheets: readonly ImportSheet[]) {
  const index = sheets.findIndex((sheet) => {
    const prepared = prepareImportSheet(sheet.rows, thisYear());
    return !('error' in prepared) && prepared.recognised;
  });
  return Math.max(index, 0);
}

/**
 * The import screen's state (PRD 8.2): the picked file, the column choices (guessed, then the
 * person's), the category choices for names FireBuddy doesn't have, and the preview built from
 * them. Nothing is saved until `commit`.
 */
export function useTransactionImport() {
  const { accounts, categories, transactions, positions, snapshots, contributions, currencySettings, addTransactions, addSnapshot, notify } = useFireBuddy();
  // Holdings that money put into investments can be recorded against.
  const holdings = useMemo(() => positions.filter((position) => !position.isArchived && position.positionKind === 'asset' && position.positionType === 'investment'), [positions]);
  const { currency } = usePrivacy();
  const accountCurrency = currencySettings?.accountCurrency ?? currency;
  const defaultAccountId = (accounts.find((account) => account.isDefault) ?? accounts[0])?.id ?? '';

  const [workbook, setWorkbook] = useState<ImportWorkbook | null>(null);
  const [sheetIndex, setSheetIndex] = useState(0);
  // The year for monthly totals when the sheet names none.
  const [year, setYearState] = useState(thisYear);
  const [file, setFile] = useState<ImportFileState | null>(null);
  const [mapping, setMappingState] = useState<ImportMapping | null>(null);
  const [typeMode, setTypeMode] = useState<ImportTypeMode>('expense');
  const [dateOrder, setDateOrder] = useState<DateOrder>('dmy');
  const [batchAccountId, setBatchAccountId] = useState(defaultAccountId);
  const [categoryChoices, setCategoryChoices] = useState<Record<string, string | null>>({});
  const [includeDuplicates, setIncludeDuplicates] = useState(false);
  // Investments default to Wealth contributions when there is a holding to put them in.
  const [investmentChoice, setInvestmentMode] = useState<ImportInvestmentMode | null>(null);
  const [holdingChoice, setHoldingId] = useState<string | null>(null);
  // Whether to add imported contributions to the holding's value; null follows the default.
  const [addToValueChoice, setAddToValue] = useState<boolean | null>(null);
  const holdingId = holdings.some((holding) => holding.id === holdingChoice) ? holdingChoice! : holdings[0]?.id ?? null;
  const investmentMode: ImportInvestmentMode = investmentChoice === 'contribution' && !holdingId ? 'skip' : investmentChoice ?? (holdingId ? 'contribution' : 'skip');
  const [picking, setPicking] = useState(false);

  /** Open one sheet: guess its columns and start the choices afresh. Returns false when it has nothing to import. */
  const openSheet = useCallback((book: ImportWorkbook, index: number) => {
    const name = book.sheets.length > 1 ? `${book.name}, ${book.sheets[index].name}` : book.name;
    const fallbackYear = thisYear();
    const prepared = prepareImportSheet(book.sheets[index].rows, fallbackYear);
    setSheetIndex(index);
    setYearState(fallbackYear);
    if ('error' in prepared) { setFile(null); setMappingState(null); notify(prepared.error, 'error'); return false; }
    const guessed = guessColumnMapping(prepared.headers);
    setFile({ name, headers: prepared.headers, rows: prepared.rows, layout: prepared.layout, yearFound: prepared.yearFound });
    setMappingState(guessed);
    setTypeMode(guessTypeMode(prepared.rows, guessed));
    setDateOrder(detectDateOrder(guessed.date === null ? [] : prepared.rows.map((row) => row[guessed.date!] ?? '')));
    setCategoryChoices({});
    setIncludeDuplicates(false);
    setInvestmentMode(null);
    setAddToValue(null);
    if (!accounts.some((account) => account.id === batchAccountId)) setBatchAccountId(defaultAccountId);
    return true;
  }, [accounts, batchAccountId, defaultAccountId, notify]);

  const pick = useCallback(async () => {
    if (picking) return;
    setPicking(true);
    try {
      const picked = await pickImportFile();
      if (!picked) return;
      if ('error' in picked) { notify(picked.error, 'error'); return; }
      const book: ImportWorkbook = { ...picked, details: picked.sheets.length > 1 ? picked.sheets.map(describeSheet) : [] };
      setWorkbook(book);
      openSheet(book, firstReadableSheet(book.sheets));
    } catch {
      notify('This file could not be opened.', 'error');
    } finally {
      setPicking(false);
    }
  }, [notify, openSheet, picking]);

  const chooseSheet = useCallback((index: number) => {
    if (workbook && index !== sheetIndex) openSheet(workbook, index);
  }, [openSheet, sheetIndex, workbook]);

  /** Date a monthly totals sheet that names no year. The columns and choices stay as they are. */
  const chooseYear = useCallback((next: number) => {
    if (!workbook || !file || file.layout !== 'monthly') return;
    const prepared = prepareImportSheet(workbook.sheets[sheetIndex].rows, next);
    if ('error' in prepared) return;
    setYearState(next);
    setFile({ ...file, rows: prepared.rows });
  }, [file, sheetIndex, workbook]);

  const setColumn = useCallback((field: ImportField, index: number | null) => {
    setMappingState((current) => {
      if (!current) return current;
      // One column feeds one field: taking a column releases it from any other field.
      const next = { ...current };
      if (index !== null) for (const key of Object.keys(next) as ImportField[]) if (next[key] === index) next[key] = null;
      next[field] = index;
      return next;
    });
    if (field === 'type') setTypeMode(index === null ? 'expense' : 'column');
    if (field === 'date' && index !== null && file) setDateOrder(detectDateOrder(file.rows.map((row) => row[index] ?? '')));
  }, [file]);

  const chooseTypeMode = useCallback((mode: ImportTypeMode) => {
    setTypeMode(mode);
    if (mode !== 'column') setMappingState((current) => (current ? { ...current, type: null } : current));
  }, []);

  const ready = Boolean(file && mapping && mapping.date !== null && mapping.amount !== null && batchAccountId && (typeMode !== 'column' || mapping.type !== null));

  const preview = useMemo(() => (file && mapping && ready
    ? buildImportPreview(file.rows, mapping, { dateOrder, typeMode, batchAccountId, accounts, categories, existing: transactions, accountCurrency, investments: investmentMode })
    : null), [file, mapping, ready, dateOrder, typeMode, batchAccountId, accounts, categories, transactions, accountCurrency, investmentMode]);

  const inputs = useMemo(() => (preview ? toImportInputs(preview, categoryChoices, includeDuplicates, accountCurrency) : []), [preview, categoryChoices, includeDuplicates, accountCurrency]);
  const summary = useMemo(() => summariseImport(inputs), [inputs]);
  const contributionInputs = useMemo(() => (preview && investmentMode === 'contribution' && holdingId ? toImportContributions(preview, holdingId, contributions) : []), [preview, investmentMode, holdingId, contributions]);
  const contributionTotal = contributionInputs.reduce((sum, item) => sum + Number(item.amount), 0);
  // The holding's value now. Adding the contributions to it is on by default only for a holding still at $0,
  // so a value the person already entered (which may include this money) isn't counted twice.
  const holdingValue = useMemo(() => (holdingId ? Number(latestSnapshotByPosition(snapshots).get(holdingId)?.amount ?? 0) || 0 : 0), [holdingId, snapshots]);
  const addToValue = addToValueChoice ?? holdingValue === 0;

  /** Adds everything at once; returns how many transactions and contributions were added. */
  const commit = useCallback(() => {
    if (!inputs.length && !contributionInputs.length) return { transactions: 0, contributions: 0 };
    addTransactions(inputs, contributionInputs);
    if (addToValue && holdingId && contributionInputs.length) {
      addSnapshot(holdingId, { valueDate: getDeviceDateKey(), amount: (holdingValue + contributionTotal).toFixed(2) });
    }
    return { transactions: inputs.length, contributions: contributionInputs.length };
  }, [addTransactions, addSnapshot, addToValue, holdingId, holdingValue, contributionTotal, inputs, contributionInputs]);

  const reset = useCallback(() => {
    setWorkbook(null);
    setFile(null);
    setMappingState(null);
    setCategoryChoices({});
  }, []);

  return {
    workbook, sheetIndex, year, chooseSheet, chooseYear,
    file, mapping, typeMode, dateOrder, batchAccountId, categoryChoices, includeDuplicates, picking,
    preview, inputs, summary, ready, accountCurrency,
    holdings, holdingId, investmentMode, contributionInputs, contributionTotal, holdingValue, addToValue, setInvestmentMode, setAddToValue,
    setHoldingId: (id: string) => { setHoldingId(id); setAddToValue(null); },
    pick, reset, setColumn, chooseTypeMode, setDateOrder, setBatchAccountId, setIncludeDuplicates,
    chooseCategory: (key: string, categoryId: string | null) => setCategoryChoices((current) => ({ ...current, [key]: categoryId })),
    commit,
  };
}
