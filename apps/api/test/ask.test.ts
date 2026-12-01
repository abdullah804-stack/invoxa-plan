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
  options: { amount: number; clientName: string; taxRateBp?: number },
): Promise<string> {
  const draft = await testApp
    .request()
    .post('/api/v1/invoices')
    .set(headersFor(account))
    .send({
      clientUuid: `ask-${Math.random().toString(36).slice(2, 12)}`,
      docType: 'invoice',
      items: [{ description: 'Work', quantity: 1, unitPrice: options.amount }],
      currency: 'USD',
      issueDate: today(),
      dueDate: addDays(today(), 10),
      taxRateBp: options.taxRateBp ?? 0,
      clientSnapshot: { name: options.clientName },
    });
  const id = draft.body.document.id as string;
  const issued = await testApp
    .request()
    .post(`/api/v1/invoices/${id}/issue`)
    .set(headersFor(account))
    .send({ issueDate: today(), dueDate: addDays(today(), 10) });
  if (issued.status !== 200) {
    throw new Error(`issue failed: ${issued.status} ${JSON.stringify(issued.body)}`);
  }
  return id;
}

describe('ask your books', () => {
  let app: FastifyInstance;
  let testApp: TestApp;
  let owner: TestAccount;

  beforeAll(async () => {
    await connectTestDb();
    // No key on purpose: the common questions must answer without a model call.
    testApp = await makeApp();
    app = testApp.app;
  });

  beforeEach(async () => {
    await resetTestDb();
    owner = await registerAccount(testApp.request, { businessName: 'Ask Ltd' });
  });

  afterAll(async () => {
    await app.close();
    await closeTestDb();
  });

  it('names the client who owes the most from the invoices', async () => {
    await invoice(testApp, owner, { amount: 50000, clientName: 'Acme' });
    await invoice(testApp, owner, { amount: 20000, clientName: 'Beta' });

    const response = await testApp
      .request()
      .post('/api/v1/ask')
      .set(headersFor(owner))
      .send({ question: 'Who owes me the most?' });

    expect(response.status).toBe(200);
    expect(response.body.intent).toBe('who_owes');
    expect(response.body.answer).toContain('Acme owes the most');
    expect(response.body.answer).toContain('500.00');
    expect(response.body.highlights[0]).toEqual({ label: 'Acme', value: '$500.00' });
  });

  it('reads a named client and a period out of the question', async () => {
    const acme = await invoice(testApp, owner, { amount: 50000, clientName: 'Acme' });
    await testApp
      .request()
      .post(`/api/v1/invoices/${acme}/payments`)
      .set(headersFor(owner))
      .send({ amount: 20000, method: 'cash', paidAt: today() });

    const response = await testApp
      .request()
      .post('/api/v1/ask')
      .set(headersFor(owner))
      .send({ question: 'How much did Acme pay me this year?' });

    expect(response.status).toBe(200);
    expect(response.body.intent).toBe('client_paid');
    expect(response.body.period).toBe('year');
    expect(response.body.clientName).toBe('Acme');
    expect(response.body.answer).toContain('Acme paid $200.00');
  });

  it('adds the tax on the invoices of the period', async () => {
    await invoice(testApp, owner, { amount: 50000, clientName: 'Acme', taxRateBp: 1000 });

    const response = await testApp
      .request()
      .post('/api/v1/ask')
      .set(headersFor(owner))
      .send({ question: 'How much tax is on this quarter?' });

    expect(response.status).toBe(200);
    expect(response.body.intent).toBe('tax');
    expect(response.body.period).toBe('quarter');
    expect(response.body.answer).toContain('$50.00');
  });

  it('asks for a clearer question when there is no model to route an unknown one', async () => {
    const response = await testApp
      .request()
      .post('/api/v1/ask')
      .set(headersFor(owner))
      .send({ question: 'What should I have for lunch?' });

    expect(response.status).toBe(502);
    expect(response.body.error.message).toContain('Who owes me the most');
  });
});
