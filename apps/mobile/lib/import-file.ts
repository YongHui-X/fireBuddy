import {
  buildImportTemplateCsv,
  dropBlankRows,
  IMPORT_MAX_ROWS,
  IMPORT_TEMPLATE_FILENAME,
  isMoneyManagerBackupError,
  parseCsv,
  readMoneyManagerBackup,
  type ImportSheet,
} from '@firebuddy/shared';
import * as DocumentPicker from 'expo-document-picker';
import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { Platform } from 'react-native';

/**
 * Reading a file to import (PRD 8.2): the person picks a CSV, an Excel file or a Money Manager
 * backup (.mmbak), it is read into rows of text here on the phone, and any copy the picker made is
 * deleted. Nothing is uploaded.
 */

export const IMPORT_MAX_BYTES = 5 * 1024 * 1024;
/** A Money Manager backup is a whole database with empty pages, so it may be larger for the same records. */
export const BACKUP_MAX_BYTES = 25 * 1024 * 1024;

/** A picked file: its sheets (one for a CSV or a backup), opened with prepareImportSheet; or an error to show. */
export type PickedImport =
  | { name: string; sheets: ImportSheet[] }
  | { error: string };

const isSpreadsheet = (name: string) => /\.(xlsx|xlsm|xls|ods)$/i.test(name);
const isMoneyManagerBackup = (name: string) => /\.mmbak$/i.test(name);

/**
 * On Android the picked file is read straight from its content:// address. Expo Go refuses to read
 * the copy the picker would put in the cache ("Missing 'READ' permission"), and reading in place
 * also leaves no copy behind. Other platforms still read the picker's cache copy, deleted after.
 */
export const PICK_COPIES_TO_CACHE = Platform.OS !== 'android';

/**
 * Read Excel bytes with SheetJS (loaded only here): every sheet with any rows, in order. Date cells
 * become YYYY-MM-DD from the cell itself, so the sheet's display format (often US month first)
 * can't swap day and month; numbers come through unformatted; other cells as displayed.
 */
async function readSpreadsheet(bytes: Uint8Array): Promise<ImportSheet[]> {
  const XLSX = await import('xlsx');
  const workbook = XLSX.read(bytes, { type: 'array', dense: true, cellNF: true });
  const pad = (value: number) => String(value).padStart(2, '0');
  const text = (cell: { t?: string; v?: unknown; w?: string; z?: string | number } | undefined) => {
    if (!cell || cell.v === undefined || cell.v === null) return '';
    if (cell.t === 'n' && cell.z !== undefined && XLSX.SSF.is_date(cell.z)) {
      const date = XLSX.SSF.parse_date_code(Number(cell.v));
      return `${date.y}-${pad(date.m)}-${pad(date.d)}`;
    }
    if (cell.t === 'd' && cell.v instanceof Date) return `${cell.v.getFullYear()}-${pad(cell.v.getMonth() + 1)}-${pad(cell.v.getDate())}`;
    if (cell.t === 'n') return String(cell.v);
    return cell.w ?? String(cell.v);
  };
  const sheets: ImportSheet[] = [];
  for (const name of workbook.SheetNames) {
    const data = (workbook.Sheets[name] as { '!data'?: ({ t?: string; v?: unknown; w?: string; z?: string | number } | undefined)[][] })['!data'] ?? [];
    const rows = dropBlankRows(Array.from(data, (row) => Array.from(row ?? [], text)));
    if (rows.length) sheets.push({ name, rows });
  }
  return sheets;
}

/** Let the person pick a CSV, Excel file or Money Manager backup; returns its sheets, an error to show, or null when they cancel. */
export async function pickImportFile(): Promise<PickedImport | null> {
  const result = await DocumentPicker.getDocumentAsync({
    type: ['text/csv', 'text/comma-separated-values', 'text/plain', 'application/vnd.ms-excel', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'application/vnd.oasis.opendocument.spreadsheet', '*/*'],
    copyToCacheDirectory: PICK_COPIES_TO_CACHE,
    multiple: false,
  });
  if (result.canceled || !result.assets?.[0]) return null;
  const asset = result.assets[0];
  const backup = isMoneyManagerBackup(asset.name);
  if (!backup && !/\.(csv|txt|tsv|xlsx|xlsm|xls|ods)$/i.test(asset.name)) return { error: 'Choose a CSV, Excel or Money Manager backup file (.csv, .xlsx, .xls or .mmbak).' };
  if (backup && (asset.size ?? 0) > BACKUP_MAX_BYTES) return { error: 'That backup is over 25 MB. Export to Excel in Money Manager and import that file instead.' };
  if (!backup && (asset.size ?? 0) > IMPORT_MAX_BYTES) return { error: 'That file is over 5 MB. Split it into smaller files and import each one.' };

  // The browser preview hands over a web File; Android the picked file itself; iOS a cached copy we delete after reading.
  const webFile = (asset as { file?: Blob }).file;
  const cached = webFile ? null : new File(asset.uri);
  const isOwnCopy = PICK_COPIES_TO_CACHE && asset.uri.startsWith('file:');
  try {
    if (backup) {
      const bytes = webFile ? new Uint8Array(await webFile.arrayBuffer()) : await cached!.bytes();
      const read = readMoneyManagerBackup(bytes);
      if (!read.rows.length) return { error: 'This backup has no transactions in it.' };
      if (read.rows.length > IMPORT_MAX_ROWS) return { error: `This backup has ${read.rows.length.toLocaleString('en-SG')} transactions, over the ${IMPORT_MAX_ROWS.toLocaleString('en-SG')} limit. In Money Manager, export a year at a time to Excel and import each file.` };
      return { name: asset.name, sheets: [{ name: asset.name, rows: [read.headers, ...read.rows] }] };
    }
    const sheets = isSpreadsheet(asset.name)
      ? await readSpreadsheet(webFile ? new Uint8Array(await webFile.arrayBuffer()) : await cached!.bytes())
      : [{ name: asset.name, rows: parseCsv(webFile ? await webFile.text() : await cached!.text()) }].filter((sheet) => sheet.rows.length);
    if (!sheets.length) return { error: 'No rows found. The first row should be the column names, with a transaction on each row below.' };
    return { name: asset.name, sheets };
  } catch (error) {
    if (__DEV__) console.warn('[import] could not read', asset.name, error);
    if (isMoneyManagerBackupError(error)) return { error: error.message };
    if (backup) return { error: 'This backup could not be read. In Money Manager, export to Excel and import that file instead.' };
    return { error: 'This file could not be read. Save it again as CSV or .xlsx and try again.' };
  } finally {
    try { if (isOwnCopy && cached?.exists) cached.delete(); } catch { /* the cache is cleared by the system anyway */ }
  }
}

/** Hand the import template to the share sheet, so it can be saved to Files or Drive and filled in. */
export async function shareImportTemplate() {
  if (!(await Sharing.isAvailableAsync())) return false;
  const file = new File(Paths.cache, IMPORT_TEMPLATE_FILENAME);
  if (file.exists) file.delete();
  file.create();
  file.write(buildImportTemplateCsv());
  await Sharing.shareAsync(file.uri, { mimeType: 'text/csv', dialogTitle: 'Save the import template', UTI: 'public.comma-separated-values-text' });
  return true;
}
