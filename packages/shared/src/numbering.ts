import type { DocumentType } from './status.js';

/**
 * Numbers are assigned only on issue, from separate series, padded to 4 digits.
 * Numbers are never reused: a failed issue may leave a gap, and voided numbers
 * stay used.
 */

export const SERIES_PREFIXES: Record<DocumentType, string> = {
  invoice: 'INV',
  estimate: 'EST',
  credit_note: 'CN',
};

export const NUMBER_PAD = 4;

/**
 * A prefix is what the business calls its series: "INV", "2026", "AB-". It is
 * uppercase letters and digits, may contain dashes, and starts with a letter or
 * digit so a bare dash is never a prefix.
 */
export const NUMBER_PREFIX_PATTERN = /^[A-Z0-9][A-Z0-9-]{0,11}$/;

/** "INV" prints as "INV-0001"; a prefix that already ends in a dash is not doubled. */
function joinNumber(prefix: string, sequence: number): string {
  const glue = prefix.endsWith('-') ? '' : '-';
  return `${prefix}${glue}${String(sequence).padStart(NUMBER_PAD, '0')}`;
}

export function formatDocumentNumber(prefix: string, sequence: number): string {
  if (!NUMBER_PREFIX_PATTERN.test(prefix)) {
    throw new Error('prefix must be 1 to 12 uppercase letters, digits or dashes');
  }
  if (!Number.isInteger(sequence) || sequence < 1) {
    throw new Error('sequence must be a positive integer');
  }
  if (sequence > 999_999) {
    throw new Error('sequence is too large');
  }
  return joinNumber(prefix, sequence);
}

export function formatSeriesNumber(docType: DocumentType, sequence: number): string {
  return formatDocumentNumber(SERIES_PREFIXES[docType], sequence);
}

const NUMBER_PATTERN = /^([A-Z0-9][A-Z0-9-]*?)-(\d{4,6})$/;

export function parseDocumentNumber(value: string): { prefix: string; sequence: number } | null {
  const match = NUMBER_PATTERN.exec(value);
  if (!match) return null;
  const prefix = match[1];
  const digits = match[2];
  if (!prefix || !digits) return null;
  return { prefix, sequence: Number(digits) };
}
