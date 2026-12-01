import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { addDays } from '@invoxa/shared';
import {
  closeTestDb,
  connectTestDb,
  headersFor,
  makeApp,
  registerAccount,
  resetTestDb,
  type TestAccount,
  type TestApp,
} from './helpers.js';

const today = () => new Date().toISOString().slice(0, 10);

async function invoice(
  testApp: TestApp,
  account: TestAccount,
  options: {
    issueDate: string;
    dueDate: string;
    amount: number;
    currency?: string;
    clientName?: string;
  },
): Promise<string> {
  const draft = await testApp
    .request()
    .post('/api/v1/invoices')
    .set(headersFor(account))
    .send({
      clientUuid: `week-${Math.random().toString(36).slice(2, 12)}`,
      docType: 'invoice',
      items: [{ description: 'Work', quantity: 1, unitPrice: options.amount }],
      currency: options.currency ?? 'USD',
      issueDate: options.issueDate,
      dueDate: options.dueDate,
      ...(options.clientName ? { clientSnapshot: { name: options.clientName } } : {}),
    });
  if (!draft.body?.document?.id) {
    throw new Error(`draft failed: ${draft.status} ${JSON.stringify(draft.body)}`);
  }
  const id = draft.body.document.id as string;

  const issued = await testApp
    .request()
    .post(`/api/v1/invoices/${id}/issue`)
    .set(headersFor(account))
    .send({ issueDate: options.issueDate, dueDate: options.dueDate });
  if (issued.status !== 200) {
    throw new Error(`issue failed: ${issued.status} ${JSON.stringify(issued.body)}`);
  }
  return id;
}

describe('weekly digest', () => {
  let app: FastifyInstance;
  let testApp: TestApp;
  let owner: TestAccount;

  beforeAll(async () => {
    await connectTestDb();
    testApp = await makeApp();
    app = testApp.app;
  });

  beforeEach(async () => {
    await resetTestDb();
    owner = await registerAccount(testApp.request, { businessName: 'Week Ltd' });
  });

  afterAll(async () => {
    await app.close();
    await closeTestDb();
  });

  it('adds up the week, the overdue money and the client to chase', async () => {
    await invoice(testApp, owner, {
      issueDate: addDays(today(), -20),
      dueDate: addDays(today(), -10),
      amount: 50000,
      clientName: 'Acme',
    });
    await invoice(testApp, owner, {
      issueDate: today(),
      dueDate: addDays(today(), 5),
      amount: 20000,
      clientName: 'Beta',
    });
    const partial = await invoice(testApp, owner, {
      issueDate: addDays(today(), -20),
      dueDate: addDays(today(), 5),
      amount: 30000,
      clientName: 'Beta',
    });
    await testApp
      .request()
      .post(`/api/v1/invoices/${partial}/payments`)
      .set(headersFor(owner))
      .send({ amount: 10000, method: 'cash', paidAt: today() });

    const response = await testApp.request().get('/api/v1/reports/week').set(headersFor(owner));

    expect(response.status).toBe(200);
    expect(response.body.currency).toBe('USD');
    expect(response.body.received).toBe(10000);
    expect(response.body.billed).toBe(20000);
    expect(response.body.outstanding).toBe(90000);
    expect(response.body.overdue).toEqual({ count: 1, amount: 50000, oldestDaysLate: 10 });
    expect(response.body.topLate).toEqual({ clientName: 'Acme', amount: 50000, daysLate: 10 });
  });

  it('is empty for a business with no invoices', async () => {
    const response = await testApp.request().get('/api/v1/reports/week').set(headersFor(owner));

    expect(response.status).toBe(200);
    expect(response.body.received).toBe(0);
    expect(response.body.billed).toBe(0);
    expect(response.body.outstanding).toBe(0);
    expect(response.body.overdue).toEqual({ count: 0, amount: 0, oldestDaysLate: 0 });
    expect(response.body.topLate).toBeNull();
  });
});
