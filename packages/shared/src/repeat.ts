/**
 * What we already know before asking anything about a repeat invoice.
 *
 * A client who has been invoiced before rarely needs the whole form again: the
 * lines, rates, tax, terms and even the payment window are usually the same, and
 * only the "what is different this time" part is new. This turns a client's past
 * documents into one suggestion the new-draft flow can pre-fill from.
 *
 * It is deliberately deterministic: no model, no network, and the same history
 * always produces the same suggestion. The user still confirms every number, and
 * nothing is written until they save.
 */

export type RepeatDocType = 'invoice' | 'estimate' | 'credit_note';
export type RepeatTaxMode = 'added' | 'included' | 'exempt';
export type RepeatDiscount =
  { type: 'percent'; valueBp: number } | { type: 'fixed'; valueMinor: number };

export interface RepeatItem {
  description: string;
  quantity: number;
  unitPrice: number;
  discountBp?: number | null;
  unit?: string | null;
  /** Links to the old document's tracked time or expense; never carried over. */
  timeEntryIds?: string[];
  expenseIds?: string[];
}

/** The fields of a stored document this suggestion reads. */
export interface RepeatDocument {
  id: string;
  docType: RepeatDocType;
  status: string;
  number: string | null;
  createdAt: string | null;
  issueDate: string | null;
  dueDate: string | null;
  items: RepeatItem[];
  currency: string;
  discount: RepeatDiscount | null;
  taxRateBp: number;
  taxMode: RepeatTaxMode;
  terms?: string | null;
  projectId?: string | null;
}

export interface RepeatSuggestion {
  source: {
    id: string;
    number: string | null;
    docType: RepeatDocType;
    issuedOn: string | null;
    status: string;
  };
  /** Invoices already issued to this client, so the copy can say "as usual". */
  invoiceCount: number;
  items: RepeatItem[];
  currency: string;
  discount: RepeatDiscount | null;
  taxRateBp: number;
  taxMode: RepeatTaxMode;
  terms: string | null;
  projectId: string | null;
  /** Days from issue to due on the source document, when it had both dates. */
  dueDays: number | null;
  /** Every invoice so far charged exactly the same lines. */
  sameLinesEachTime: boolean;
}

const DAY_MS = 24 * 60 * 60 * 1000;

function isIsoDate(value: string | null): value is string {
  return Boolean(value && /^\d{4}-\d{2}-\d{2}$/.test(value));
}

/** Whole days between two calendar dates, or null when either is unusable. */
export function daysBetweenDates(from: string | null, to: string | null): number | null {
  if (!isIsoDate(from) || !isIsoDate(to)) return null;
  const start = Date.parse(`${from}T00:00:00Z`);
  const end = Date.parse(`${to}T00:00:00Z`);
  if (!Number.isFinite(start) || !Number.isFinite(end)) return null;
  const days = Math.round((end - start) / DAY_MS);
  return days >= 0 && days <= 365 ? days : null;
}

function usableItems(items: RepeatItem[]): RepeatItem[] {
  return items.filter(
    (item) =>
      item.description.trim().length > 0 &&
      Number.isFinite(item.quantity) &&
      item.quantity > 0 &&
      Number.isInteger(item.unitPrice),
  );
}

/** Which document is the most recent: created time first, then issue date. */
function recency(document: RepeatDocument): number {
  const created = document.createdAt ? Date.parse(document.createdAt) : Number.NaN;
  if (Number.isFinite(created)) return created;
  const issued = isIsoDate(document.issueDate) ? Date.parse(document.issueDate) : Number.NaN;
  return Number.isFinite(issued) ? issued : 0;
}

function lineSignature(items: RepeatItem[]): string {
  return usableItems(items)
    .map((item) => item.description.trim().toLowerCase())
    .sort()
    .join('|');
}

/**
 * The newest usable document for the client, preferring invoices over estimates
 * and credit notes. Void documents are ignored: they are not something to repeat.
 */
export function suggestRepeatDraft(documents: RepeatDocument[]): RepeatSuggestion | null {
  const usable = documents
    .filter((document) => document.status !== 'void' && usableItems(document.items).length > 0)
    .sort((a, b) => recency(b) - recency(a));

  const source = usable.find((document) => document.docType === 'invoice') ?? usable[0];
  if (!source) return null;

  const invoices = documents.filter(
    (document) => document.docType === 'invoice' && document.status !== 'void',
  );
  const invoiced = invoices.filter((document) => usableItems(document.items).length > 0);
  const signature = lineSignature(source.items);
  const sameLinesEachTime =
    source.docType === 'invoice' &&
    invoiced.length >= 2 &&
    invoiced.every((document) => lineSignature(document.items) === signature);

  return {
    source: {
      id: source.id,
      number: source.number,
      docType: source.docType,
      issuedOn: source.issueDate,
      status: source.status,
    },
    invoiceCount: invoices.length,
    // Lines are copied fresh: their tracked-time and expense links belong to the
    // old document and must never be billed twice through a new one.
    items: usableItems(source.items).map((item) => ({
      description: item.description.trim(),
      quantity: item.quantity,
      unitPrice: item.unitPrice,
      ...(item.discountBp ? { discountBp: item.discountBp } : {}),
      ...(item.unit ? { unit: item.unit } : {}),
    })),
    currency: source.currency,
    discount: source.discount ?? null,
    taxRateBp: source.taxRateBp,
    taxMode: source.taxMode,
    terms: source.terms?.trim() ? source.terms.trim() : null,
    projectId: source.projectId ?? null,
    dueDays: daysBetweenDates(source.issueDate, source.dueDate),
    sameLinesEachTime,
  };
}
