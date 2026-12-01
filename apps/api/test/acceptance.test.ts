import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { addDays } from '@invoxa/shared';
import {
  closeTestDb,
  connectTestDb,
  headersFor,
  makeApp,
  randomSuffix,
  registerAccount,
  resetTestDb,
  type TestAccount,
  type TestApp,
} from './helpers.js';

/**
 * The owner's acceptance script, one test per promise the app makes to a shop
 * owner. Every expected number here is written by hand, not read back from the
 * code under test.
 */

let testApp: TestApp;

function today(): string {
  return new Date().toISOString().slice(0, 10);
}

async function createClient(owner: TestAccount, name = 'Acme Studio'): Promise<string> {
  const response = await testApp
    .request()
    .post('/api/v1/clients')
    .set(headersFor(owner))
    .send({ name });
  expect(response.status).toBe(201);
  return response.body.client.id as string;
}

interface DraftOptions {
  docType?: 'invoice' | 'estimate' | 'credit_note';
  clientId?: string;
  items?: { description: string; quantity: number; unitPrice: number; unit?: string }[];
  discount?: { type: 'percent'; valueBp: number } | { type: 'fixed'; valueMinor: number } | null;
  taxRateBp?: number;
  taxMode?: 'added' | 'included' | 'exempt';
  issueDate?: string;
  dueDate?: string;
  validUntil?: string;
}

async function createDraft(owner: TestAccount, options: DraftOptions = {}) {
  const response = await testApp
    .request()
    .post('/api/v1/invoices')
    .set(headersFor(owner))
    .send({
      clientUuid: `accept-${randomSuffix()}`,
      docType: options.docType ?? 'invoice',
      ...(options.clientId ? { clientId: options.clientId } : {}),
      items: options.items ?? [{ description: 'Design', quantity: 1, unitPrice: 10_000 }],
      currency: 'USD',
      ...(options.discount !== undefined ? { discount: options.discount } : {}),
      taxRateBp: options.taxRateBp ?? 0,
      taxMode: options.taxMode ?? 'added',
      ...(options.issueDate ? { issueDate: options.issueDate } : {}),
      ...(options.dueDate ? { dueDate: options.dueDate } : {}),
      ...(options.validUntil ? { validUntil: options.validUntil } : {}),
    });
  expect(response.status).toBe(201);
  return response.body.document as {
    id: string;
    totals: { subtotal: number; discount: number; tax: number; total: number; balance: number };
  };
}

async function issue(
  owner: TestAccount,
  id: string,
  body: { issueDate?: string; dueDate?: string } = {},
) {
  const response = await testApp
    .request()
    .post(`/api/v1/invoices/${id}/issue`)
    .set(headersFor(owner))
    .send(body);
  expect(response.status).toBe(200);
  return response.body.document as { id: string; number: string; shownStatus: string };
}

describe('acceptance: the owner’s 38-point script', () => {
  let app: FastifyInstance;
  let owner: TestAccount;

  beforeAll(async () => {
    await connectTestDb();
    testApp = await makeApp();
    app = testApp.app;
  });

  beforeEach(async () => {
    await resetTestDb();
    owner = await registerAccount(testApp.request, { businessName: 'Acceptance Ltd' });
  });

  afterAll(async () => {
    await app.close();
    await closeTestDb();
  });

  it('1. totals: 2 lines, 10% discount and 20% tax added, then tax included', async () => {
    const items = [
      { description: 'Design', quantity: 1.5, unitPrice: 1_000 },
      { description: 'Print', quantity: 2, unitPrice: 500 },
    ];

    const added = await createDraft(owner, {
      items,
      discount: { type: 'percent', valueBp: 1_000 },
      taxRateBp: 2_000,
    });
    expect(added.totals).toMatchObject({
      subtotal: 2_500,
      discount: 250,
      tax: 450,
      total: 2_700,
      balance: 2_700,
    });

    const included = await createDraft(owner, {
      items,
      discount: { type: 'percent', valueBp: 1_000 },
      taxRateBp: 2_000,
      taxMode: 'included',
    });
    expect(included.totals).toMatchObject({
      subtotal: 2_500,
      discount: 250,
      tax: 375,
      total: 2_250,
    });
  });

  it('2. a fixed discount larger than the subtotal is capped, never negative', async () => {
    const capped = await createDraft(owner, {
      items: [{ description: 'Design', quantity: 1, unitPrice: 2_500 }],
      discount: { type: 'fixed', valueMinor: 999_999 },
      taxRateBp: 2_000,
    });
    expect(capped.totals).toMatchObject({ subtotal: 2_500, discount: 2_500, tax: 0, total: 0 });
  });

  it('3. estimates expire after validUntil and credit notes are never overdue', async () => {
    const estimate = await createDraft(owner, {
      docType: 'estimate',
      validUntil: addDays(today(), -1),
      issueDate: addDays(today(), -10),
      dueDate: addDays(today(), 5),
    });
    const issuedEstimate = await issue(owner, estimate.id, {
      issueDate: addDays(today(), -10),
      dueDate: addDays(today(), 5),
    });
    expect(issuedEstimate.shownStatus).toBe('expired');

    const credit = await createDraft(owner, {
      docType: 'credit_note',
      issueDate: addDays(today(), -30),
      dueDate: addDays(today(), -20),
    });
    const issuedCredit = await issue(owner, credit.id, {
      issueDate: addDays(today(), -30),
      dueDate: addDays(today(), -20),
    });
    expect(issuedCredit.shownStatus).toBe('sent');
  });

  it('4. numbers are never reused after a void, and each business starts at 0001', async () => {
    const numbers: string[] = [];
    const ids: string[] = [];
    for (let index = 0; index < 3; index += 1) {
      const draft = await createDraft(owner);
      ids.push(draft.id);
      numbers.push((await issue(owner, draft.id)).number);
    }
    expect(numbers).toEqual(['INV-0001', 'INV-0002', 'INV-0003']);

    const voided = await testApp
      .request()
      .post(`/api/v1/invoices/${ids[1]}/status`)
      .set(headersFor(owner))
      .send({ status: 'void' });
    expect(voided.status).toBe(200);

    const fourth = await createDraft(owner);
    expect((await issue(owner, fourth.id)).number).toBe('INV-0004');

    const second = await testApp
      .request()
      .post('/api/v1/businesses')
      .set(headersFor(owner))
      .send({ name: 'Second Shop' });
    expect(second.status).toBe(201);
    const secondId = second.body.business.id as string;

    const secondDraft = await testApp
      .request()
      .post('/api/v1/invoices')
      .set(headersFor(owner, secondId))
      .send({
        clientUuid: `accept-${randomSuffix()}`,
        docType: 'invoice',
        items: [{ description: 'Work', quantity: 1, unitPrice: 5_000 }],
        currency: 'USD',
      });
    expect(secondDraft.status).toBe(201);
    const secondIssue = await testApp
      .request()
      .post(`/api/v1/invoices/${secondDraft.body.document.id}/issue`)
      .set(headersFor(owner, secondId))
      .send({});
    expect(secondIssue.body.document.number).toBe('INV-0001');
  });

  it('5. an issued invoice refuses a price change but still takes notes, terms and a due date', async () => {
    const draft = await createDraft(owner);
    await issue(owner, draft.id);

    const priceChange = await testApp
      .request()
      .put(`/api/v1/invoices/${draft.id}`)
      .set(headersFor(owner))
      .send({ items: [{ description: 'Design', quantity: 1, unitPrice: 999_999 }] });
    expect(priceChange.status).toBe(409);

    const softChange = await testApp
      .request()
      .put(`/api/v1/invoices/${draft.id}`)
      .set(headersFor(owner))
      .send({ notes: 'Thanks', terms: 'Net 14', dueDate: addDays(today(), 30) });
    expect(softChange.status).toBe(200);
    expect(softChange.body.document).toMatchObject({
      notes: 'Thanks',
      terms: 'Net 14',
      dueDate: addDays(today(), 30),
    });
  });

  it('6. payments: 40% is partial, more than the balance is refused, the rest settles it', async () => {
    const draft = await createDraft(owner, {
      items: [{ description: 'Work', quantity: 1, unitPrice: 10_000 }],
    });
    await issue(owner, draft.id);

    const partial = await testApp
      .request()
      .post(`/api/v1/invoices/${draft.id}/payments`)
      .set(headersFor(owner))
      .send({ amount: 4_000, method: 'bank_transfer' });
    expect(partial.status).toBe(201);
    expect(partial.body.document).toMatchObject({
      shownStatus: 'partial',
      totals: { paid: 4_000, balance: 6_000 },
    });

    const tooMuch = await testApp
      .request()
      .post(`/api/v1/invoices/${draft.id}/payments`)
      .set(headersFor(owner))
      .send({ amount: 6_001, method: 'cash' });
    expect(tooMuch.status).toBe(400);
    expect(JSON.stringify(tooMuch.body)).toMatch(/balance/i);

    const rest = await testApp
      .request()
      .post(`/api/v1/invoices/${draft.id}/payments`)
      .set(headersFor(owner))
      .send({ amount: 6_000, method: 'cash' });
    expect(rest.status).toBe(201);
    expect(rest.body.document).toMatchObject({
      shownStatus: 'paid',
      totals: { paid: 10_000, balance: 0 },
    });
  });

  it('7. a sent invoice past its due date is overdue; a part-paid one is partial', async () => {
    const unpaid = await createDraft(owner, {
      issueDate: addDays(today(), -20),
      dueDate: addDays(today(), -5),
    });
    const overdue = await issue(owner, unpaid.id, {
      issueDate: addDays(today(), -20),
      dueDate: addDays(today(), -5),
    });
    expect(overdue.shownStatus).toBe('overdue');

    const partPaid = await createDraft(owner, {
      issueDate: addDays(today(), -20),
      dueDate: addDays(today(), -5),
    });
    await issue(owner, partPaid.id, {
      issueDate: addDays(today(), -20),
      dueDate: addDays(today(), -5),
    });
    const paid = await testApp
      .request()
      .post(`/api/v1/invoices/${partPaid.id}/payments`)
      .set(headersFor(owner))
      .send({ amount: 4_000, method: 'cash' });
    expect(paid.body.document.shownStatus).toBe('partial');
  });

  it('8. a late fee is applied once, raises the total, and a second attempt is refused', async () => {
    await testApp
      .request()
      .put('/api/v1/profile')
      .set(headersFor(owner))
      .send({ lateFee: { enabled: true, type: 'percent', value: 1_500, graceDays: 0 } });

    const draft = await createDraft(owner, {
      items: [{ description: 'Work', quantity: 1, unitPrice: 10_000 }],
      issueDate: addDays(today(), -30),
      dueDate: addDays(today(), -3),
    });
    await issue(owner, draft.id, {
      issueDate: addDays(today(), -30),
      dueDate: addDays(today(), -3),
    });

    const applied = await testApp
      .request()
      .post(`/api/v1/invoices/${draft.id}/late-fee`)
      .set(headersFor(owner))
      .send({});
    expect(applied.status).toBe(200);
    expect(applied.body.amount).toBe(1_500);
    expect(applied.body.document.totals.total).toBe(11_500);

    const again = await testApp
      .request()
      .post(`/api/v1/invoices/${draft.id}/late-fee`)
      .set(headersFor(owner))
      .send({});
    expect(again.status).toBe(409);
  });

  it('9. a saved line item is reused with the same price and unit', async () => {
    const saved = await testApp
      .request()
      .post('/api/v1/saved-items')
      .set(headersFor(owner))
      .send({ description: 'Consulting', unitPrice: 12_000, currency: 'USD', unit: 'hours' });
    expect(saved.status).toBe(201);
    expect(saved.body.savedItem).toMatchObject({ unitPrice: 12_000, unit: 'hours' });

    const listed = await testApp.request().get('/api/v1/saved-items').set(headersFor(owner));
    expect(listed.body.savedItems[0]).toMatchObject({ unitPrice: 12_000, unit: 'hours' });

    const draft = await createDraft(owner, {
      items: [
        {
          description: listed.body.savedItems[0].description,
          quantity: 1,
          unitPrice: listed.body.savedItems[0].unitPrice,
          unit: listed.body.savedItems[0].unit,
        },
      ],
    });
    const single = await testApp
      .request()
      .get(`/api/v1/invoices/${draft.id}`)
      .set(headersFor(owner));
    expect(single.body.document.items[0]).toMatchObject({ unitPrice: 12_000, unit: 'hours' });
  });

  it('10. the dashboard counts invoices only, never estimates or credit notes', async () => {
    const invoice = await createDraft(owner, {
      items: [{ description: 'Work', quantity: 1, unitPrice: 10_000 }],
    });
    await issue(owner, invoice.id);

    const estimate = await createDraft(owner, {
      docType: 'estimate',
      items: [{ description: 'Quote', quantity: 1, unitPrice: 50_000 }],
    });
    await issue(owner, estimate.id);

    const credit = await createDraft(owner, {
      docType: 'credit_note',
      items: [{ description: 'Credit', quantity: 1, unitPrice: 20_000 }],
    });
    await issue(owner, credit.id);

    const summary = await testApp.request().get('/api/v1/reports/summary').set(headersFor(owner));
    expect(summary.status).toBe(200);
    expect(summary.body.currencies).toEqual([
      { currency: 'USD', billed: 10_000, paid: 0, outstanding: 10_000, overdue: 0 },
    ]);
  });

  it('11. a weekly schedule makes one draft per due date, and a second run adds nothing', async () => {
    const source = await createDraft(owner, {
      items: [{ description: 'Retainer', quantity: 1, unitPrice: 15_000 }],
    });
    const schedule = await testApp
      .request()
      .post('/api/v1/recurring')
      .set(headersFor(owner))
      .send({ documentId: source.id, interval: 'weekly', startDate: today() });
    expect(schedule.status).toBe(201);

    const first = await testApp
      .request()
      .post('/api/v1/recurring/run')
      .set(headersFor(owner))
      .send({});
    expect(first.status).toBe(200);
    expect(first.body.created).toBe(1);

    const second = await testApp
      .request()
      .post('/api/v1/recurring/run')
      .set(headersFor(owner))
      .send({});
    expect(second.status).toBe(200);
    expect(second.body.created).toBe(0);

    const drafts = await testApp
      .request()
      .get('/api/v1/invoices?status=draft')
      .set(headersFor(owner));
    expect(drafts.body.documents).toHaveLength(2);
  });

  it('12. a client shows both invoices in its history', async () => {
    const clientId = await createClient(owner);
    const first = await createDraft(owner, { clientId });
    const second = await createDraft(owner, { clientId });
    await issue(owner, first.id);
    await issue(owner, second.id);

    const client = await testApp
      .request()
      .get(`/api/v1/clients/${clientId}`)
      .set(headersFor(owner));
    expect(client.status).toBe(200);
    expect(client.body.documents).toHaveLength(2);
    expect(client.body.currencies).toEqual([
      { currency: 'USD', billed: 20_000, paid: 0, outstanding: 20_000, overdue: 0 },
    ]);
  });

  it('13. an expense with a category and tax is listed and exported to CSV', async () => {
    const expense = await testApp.request().post('/api/v1/expenses').set(headersFor(owner)).send({
      date: today(),
      category: 'travel',
      description: 'Train to the client',
      amount: 4_500,
      taxMinor: 450,
      currency: 'USD',
    });
    expect(expense.status).toBe(201);

    const list = await testApp.request().get('/api/v1/expenses').set(headersFor(owner));
    expect(list.status).toBe(200);
    expect(list.body.expenses[0]).toMatchObject({
      category: 'travel',
      amount: 4_500,
      taxMinor: 450,
    });

    const csv = await testApp
      .request()
      .get('/api/v1/reports/export/expenses.csv')
      .set(headersFor(owner));
    expect(csv.status).toBe(200);
    expect(csv.text.startsWith('\uFEFF')).toBe(true);
    expect(csv.text).toContain('Train to the client');
    expect(csv.text).toContain('Travel');
    expect(csv.text).toContain('45.00');
  });

  it('14. a statement opens with a balance and closes at opening + billed − paid', async () => {
    const clientId = await createClient(owner);

    const january = await createDraft(owner, {
      clientId,
      items: [{ description: 'January', quantity: 1, unitPrice: 10_000 }],
      issueDate: '2026-01-15',
      dueDate: '2026-01-29',
    });
    await issue(owner, january.id, { issueDate: '2026-01-15', dueDate: '2026-01-29' });
    const paid = await testApp
      .request()
      .post(`/api/v1/invoices/${january.id}/payments`)
      .set(headersFor(owner))
      .send({ amount: 4_000, method: 'bank_transfer', paidAt: '2026-01-20T10:00:00.000Z' });
    expect(paid.status).toBe(201);

    const february = await createDraft(owner, {
      clientId,
      items: [{ description: 'February', quantity: 1, unitPrice: 5_000 }],
      issueDate: '2026-02-10',
      dueDate: '2026-02-24',
    });
    await issue(owner, february.id, { issueDate: '2026-02-10', dueDate: '2026-02-24' });

    const statement = await testApp
      .request()
      .get(`/api/v1/clients/${clientId}/statement`)
      .query({ from: '2026-02-01', to: '2026-02-28' })
      .set(headersFor(owner));

    expect(statement.status).toBe(200);
    const section = statement.body.sections[0];
    expect(section).toMatchObject({
      currency: 'USD',
      openingBalance: 6_000,
      billed: 5_000,
      paid: 0,
    });
    expect(section.closingBalance).toBe(section.openingBalance + section.billed - section.paid);
    expect(section.rows).toHaveLength(1);
    expect(section.rows[0]).toMatchObject({ total: 5_000, balance: 5_000 });
  });

  it('15. a viewer reads but is refused every write; staff cannot void, rebrand, manage members or back up', async () => {
    async function join(role: 'staff' | 'viewer') {
      const invite = await testApp
        .request()
        .post('/api/v1/invites')
        .set(headersFor(owner))
        .send({ role });
      expect(invite.status).toBe(201);
      const member = await registerAccount(testApp.request, {
        businessName: `Home ${randomSuffix()}`,
      });
      const accepted = await testApp
        .request()
        .post('/api/v1/invites/accept')
        .set(headersFor(member))
        .send({ code: invite.body.invite.code });
      expect(accepted.status).toBe(200);
      return member;
    }

    const viewer = await join('viewer');
    const viewerHeaders = headersFor(viewer, owner.businessId);
    expect((await testApp.request().get('/api/v1/invoices').set(viewerHeaders)).status).toBe(200);
    expect(
      (
        await testApp
          .request()
          .post('/api/v1/clients')
          .set(viewerHeaders)
          .send({ name: 'Nope Ltd' })
      ).status,
    ).toBe(403);
    expect(
      (
        await testApp
          .request()
          .post('/api/v1/invoices')
          .set(viewerHeaders)
          .send({
            clientUuid: `accept-${randomSuffix()}`,
            docType: 'invoice',
            items: [{ description: 'Nope', quantity: 1, unitPrice: 100 }],
            currency: 'USD',
          })
      ).status,
    ).toBe(403);
    expect(
      (await testApp.request().put('/api/v1/profile').set(viewerHeaders).send({ name: 'Nope Ltd' }))
        .status,
    ).toBe(403);
    expect((await testApp.request().get('/api/v1/activity').set(viewerHeaders)).status).toBe(403);
    expect((await testApp.request().get('/api/v1/backup').set(viewerHeaders)).status).toBe(403);

    const staff = await join('staff');
    const staffHeaders = headersFor(staff, owner.businessId);
    const draft = await testApp
      .request()
      .post('/api/v1/invoices')
      .set(staffHeaders)
      .send({
        clientUuid: `accept-${randomSuffix()}`,
        docType: 'invoice',
        items: [{ description: 'Staff work', quantity: 1, unitPrice: 8_000 }],
        currency: 'USD',
      });
    expect(draft.status).toBe(201);
    const staffInvoiceId = draft.body.document.id as string;
    expect(
      (
        await testApp
          .request()
          .post(`/api/v1/invoices/${staffInvoiceId}/issue`)
          .set(staffHeaders)
          .send({})
      ).status,
    ).toBe(200);
    expect(
      (
        await testApp
          .request()
          .post(`/api/v1/invoices/${staffInvoiceId}/status`)
          .set(staffHeaders)
          .send({ status: 'void' })
      ).status,
    ).toBe(403);
    expect(
      (
        await testApp
          .request()
          .put('/api/v1/profile')
          .set(staffHeaders)
          .send({ branding: { color: '#112233' } })
      ).status,
    ).toBe(403);
    expect(
      (await testApp.request().post('/api/v1/invites').set(staffHeaders).send({ role: 'viewer' }))
        .status,
    ).toBe(403);
    expect((await testApp.request().get('/api/v1/backup').set(staffHeaders)).status).toBe(403);
    expect((await testApp.request().get('/api/v1/activity').set(staffHeaders)).status).toBe(200);
  });
});
