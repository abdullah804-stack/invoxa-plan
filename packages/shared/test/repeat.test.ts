import { describe, expect, it } from 'vitest';
import {
  daysBetweenDates,
  suggestRepeatDraft,
  type RepeatDocument,
  type RepeatItem,
} from '../src/index.js';

function item(description: string, unitPrice = 10000, quantity = 1): RepeatItem {
  return { description, quantity, unitPrice };
}

function document(overrides: Partial<RepeatDocument> & { id: string }): RepeatDocument {
  return {
    docType: 'invoice',
    status: 'sent',
    number: null,
    createdAt: '2026-11-01T10:00:00.000Z',
    issueDate: '2026-11-01',
    dueDate: '2026-11-15',
    items: [item('Design')],
    currency: 'USD',
    discount: null,
    taxRateBp: 0,
    taxMode: 'added',
    terms: null,
    projectId: null,
    ...overrides,
  };
}

describe('repeat invoice suggestion', () => {
  it('returns nothing when the client has no usable document', () => {
    expect(suggestRepeatDraft([])).toBeNull();
    expect(suggestRepeatDraft([document({ id: 'a', items: [] })])).toBeNull();
    expect(suggestRepeatDraft([document({ id: 'a', items: [item('   ')] })])).toBeNull();
  });

  it('uses the newest invoice, not a newer estimate', () => {
    const suggestion = suggestRepeatDraft([
      document({
        id: 'invoice',
        number: 'INV-0003',
        createdAt: '2026-10-01T10:00:00.000Z',
        items: [item('Design', 45000, 3)],
        taxRateBp: 1000,
        terms: '14 days',
      }),
      document({
        id: 'estimate',
        docType: 'estimate',
        number: 'EST-0002',
        createdAt: '2026-11-20T10:00:00.000Z',
        items: [item('Something else', 100)],
      }),
    ]);

    expect(suggestion?.source.id).toBe('invoice');
    expect(suggestion?.source.number).toBe('INV-0003');
    expect(suggestion?.items).toEqual([{ description: 'Design', quantity: 3, unitPrice: 45000 }]);
    expect(suggestion?.taxRateBp).toBe(1000);
    expect(suggestion?.terms).toBe('14 days');
  });

  it('falls back to an estimate when the client has never had an invoice', () => {
    const suggestion = suggestRepeatDraft([
      document({ id: 'estimate', docType: 'estimate', number: 'EST-0001' }),
    ]);

    expect(suggestion?.source.docType).toBe('estimate');
    expect(suggestion?.invoiceCount).toBe(0);
    expect(suggestion?.sameLinesEachTime).toBe(false);
  });

  it('never repeats a void document', () => {
    const suggestion = suggestRepeatDraft([
      document({
        id: 'void',
        status: 'void',
        createdAt: '2026-11-20T10:00:00.000Z',
        items: [item('Cancelled work')],
      }),
      document({ id: 'live', createdAt: '2026-11-01T10:00:00.000Z', items: [item('Design')] }),
    ]);

    expect(suggestion?.source.id).toBe('live');
  });

  it('carries the discount, tax, terms and project but not the old links', () => {
    const suggestion = suggestRepeatDraft([
      document({
        id: 'a',
        discount: { type: 'percent', valueBp: 500 },
        taxMode: 'included',
        taxRateBp: 2000,
        terms: '  Net 14  ',
        projectId: 'project-1',
        items: [
          { ...item('Consulting', 9500, 6), timeEntryIds: ['time-1'] },
          { ...item('Hosting', 12000), expenseIds: ['expense-1'] },
        ],
      }),
    ]);

    expect(suggestion?.discount).toEqual({ type: 'percent', valueBp: 500 });
    expect(suggestion?.taxMode).toBe('included');
    expect(suggestion?.taxRateBp).toBe(2000);
    expect(suggestion?.terms).toBe('Net 14');
    expect(suggestion?.projectId).toBe('project-1');
    expect(suggestion?.items[0]).not.toHaveProperty('timeEntryIds');
    expect(suggestion?.items[1]).not.toHaveProperty('expenseIds');
  });

  it('keeps the payment window the client has been given before', () => {
    const suggestion = suggestRepeatDraft([
      document({ id: 'a', issueDate: '2026-11-01', dueDate: '2026-11-22' }),
    ]);

    expect(suggestion?.dueDays).toBe(21);
  });

  it('notices when every invoice charges the same lines', () => {
    const same = suggestRepeatDraft([
      document({ id: 'a', createdAt: '2026-09-01T10:00:00.000Z' }),
      document({ id: 'b', createdAt: '2026-10-01T10:00:00.000Z' }),
      document({
        id: 'c',
        createdAt: '2026-11-01T10:00:00.000Z',
        items: [item('design')],
      }),
    ]);
    expect(same?.sameLinesEachTime).toBe(true);

    const different = suggestRepeatDraft([
      document({ id: 'a', createdAt: '2026-09-01T10:00:00.000Z' }),
      document({
        id: 'b',
        createdAt: '2026-10-01T10:00:00.000Z',
        items: [item('Design'), item('Hosting', 12000)],
      }),
    ]);
    expect(different?.sameLinesEachTime).toBe(false);
  });

  it('counts the invoices already issued to the client', () => {
    const suggestion = suggestRepeatDraft([
      document({ id: 'a' }),
      document({ id: 'b' }),
      document({ id: 'c', docType: 'estimate' }),
      document({ id: 'd', status: 'void' }),
    ]);

    expect(suggestion?.invoiceCount).toBe(2);
  });

  it('only believes real calendar dates', () => {
    expect(daysBetweenDates('2026-11-01', '2026-11-15')).toBe(14);
    expect(daysBetweenDates('2026-11-15', '2026-11-01')).toBeNull();
    expect(daysBetweenDates('', '2026-11-15')).toBeNull();
    expect(daysBetweenDates('not-a-date', '2026-11-15')).toBeNull();
  });
});
