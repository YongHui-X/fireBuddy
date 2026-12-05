/** One field shown in the "Save changes?" pop up: its label and the old and new values as text. */
export interface EditField {
  label: string;
  from: string;
  to: string;
}

/**
 * The lines of the "Save changes?" pop up shown before an edit is saved (owner, 29 Nov 2026):
 * one "Label: old → new" line per field that changed, in the order given. Empty when nothing
 * changed, so the sheet can close without asking.
 */
export function editSummaryLines(fields: readonly EditField[]): string[] {
  return fields
    .filter((field) => field.from.trim() !== field.to.trim())
    .map((field) => `${field.label}: ${field.from.trim() || 'None'} → ${field.to.trim() || 'None'}`);
}

/** On or Off, for a switch in the summary. */
export const onOff = (value: boolean) => (value ? 'On' : 'Off');
