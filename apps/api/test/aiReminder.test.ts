import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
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

function geminiReply(text: string) {
  return new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text }] } }] }), {
    status: 200,
    headers: { 'Content-Type': 'application/json' },
  });
}

function stubGemini(text: string) {
  const mock = vi.fn(async () => geminiReply(text));
  vi.stubGlobal('fetch', mock);
  return mock;
}

const REMINDER_REPLY = JSON.stringify({
  subject: 'Invoice reminder',
  text: 'Hi Acme, a quick note that this invoice is still open. Could you let me know when to expect payment? Thank you, Studio.',
});

async function issuedInvoice(
  testApp: TestApp,
  account: TestAccount,
  options: { issueDate: string; dueDate: string; clientName?: string },
): Promise<string> {
  const draft = await testApp
    .request()
    .post('/api/v1/invoices')
    .set(headersFor(account))
    .send({
      clientUuid: `ai-rem-${Math.random().toString(36).slice(2, 12)}`,
      docType: 'invoice',
      items: [{ description: 'Design work', quantity: 1, unitPrice: 30000 }],
      currency: 'USD',
      issueDate: options.issueDate,
      dueDate: options.dueDate,
      ...(options.clientName ? { clientSnapshot: { name: options.clientName } } : {}),
    });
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

describe('AI reminder writer', () => {
  let app: FastifyInstance;
  let testApp: TestApp;
  let owner: TestAccount;

  beforeAll(async () => {
    await connectTestDb();
    testApp = await makeApp({ geminiApiKey: 'test-gemini-key', aiDailyLimit: 10 });
    app = testApp.app;
  });

  beforeEach(async () => {
    await resetTestDb();
    vi.unstubAllGlobals();
    owner = await registerAccount(testApp.request, { businessName: 'Studio Nine' });
  });

  afterAll(async () => {
    await app.close();
    await closeTestDb();
  });

  it('picks the stage from how late the invoice is', async () => {
    stubGemini(REMINDER_REPLY);

    const nudge = await issuedInvoice(testApp, owner, {
      issueDate: addDays(today(), -30),
      dueDate: addDays(today(), -2),
    });
    const followUp = await issuedInvoice(testApp, owner, {
      issueDate: addDays(today(), -30),
      dueDate: addDays(today(), -10),
    });
    const final = await issuedInvoice(testApp, owner, {
      issueDate: addDays(today(), -60),
      dueDate: addDays(today(), -30),
    });

    const stages = await Promise.all(
      [nudge, followUp, final].map(async (documentId) => {
        const response = await testApp
          .request()
          .post('/api/v1/ai/reminder')
          .set(headersFor(owner))
          .send({ documentId });
        expect(response.status).toBe(200);
        return response.body.stage;
      }),
    );

    expect(stages).toEqual(['nudge', 'follow_up', 'final']);
  });

  it('returns the model wording, editable and marked as AI', async () => {
    stubGemini(REMINDER_REPLY);
    const documentId = await issuedInvoice(testApp, owner, {
      issueDate: addDays(today(), -30),
      dueDate: addDays(today(), -3),
      clientName: 'Acme',
    });

    const response = await testApp
      .request()
      .post('/api/v1/ai/reminder')
      .set(headersFor(owner))
      .send({ documentId });

    expect(response.status).toBe(200);
    expect(response.body.source).toBe('ai');
    expect(response.body.subject).toBe('Invoice reminder');
    expect(response.body.text).toBe(JSON.parse(REMINDER_REPLY).text);
    expect(response.body.history).toEqual({ paidInvoices: 0, onTime: 0, averageDaysLate: 0 });
  });

  it('summarises how the client usually pays from their paid invoices', async () => {
    stubGemini(REMINDER_REPLY);

    for (const daysAgo of [30, 20]) {
      const paid = await issuedInvoice(testApp, owner, {
        issueDate: addDays(today(), -40),
        dueDate: addDays(today(), -daysAgo),
        clientName: 'Acme',
      });
      await testApp
        .request()
        .post(`/api/v1/invoices/${paid}/payments`)
        .set(headersFor(owner))
        .send({ amount: 30000, method: 'cash', paidAt: addDays(today(), -daysAgo + 9) });
    }

    const documentId = await issuedInvoice(testApp, owner, {
      issueDate: addDays(today(), -5),
      dueDate: addDays(today(), -1),
      clientName: 'Acme',
    });

    const response = await testApp
      .request()
      .post('/api/v1/ai/reminder')
      .set(headersFor(owner))
      .send({ documentId });

    expect(response.status).toBe(200);
    expect(response.body.history).toEqual({ paidInvoices: 2, onTime: 0, averageDaysLate: 9 });
  });

  it('falls back to standard wording, refunds the request and still allows the next one', async () => {
    const limited = await makeApp({ geminiApiKey: 'test-gemini-key', aiDailyLimit: 1 });
    try {
      const account = await registerAccount(limited.request, { businessName: 'One Shot' });
      const documentId = await issuedInvoice(limited, account, {
        issueDate: addDays(today(), -20),
        dueDate: addDays(today(), -4),
        clientName: 'Acme',
      });

      vi.stubGlobal(
        'fetch',
        vi
          .fn()
          .mockResolvedValueOnce(new Response('nope', { status: 500 }))
          .mockResolvedValueOnce(geminiReply(REMINDER_REPLY)),
      );

      const failed = await limited
        .request()
        .post('/api/v1/ai/reminder')
        .set(headersFor(account))
        .send({ documentId });
      expect(failed.status).toBe(200);
      expect(failed.body.source).toBe('template');
      expect(failed.body.text).toContain('friendly reminder');

      const retried = await limited
        .request()
        .post('/api/v1/ai/reminder')
        .set(headersFor(account))
        .send({ documentId });
      expect(retried.status).toBe(200);
      expect(retried.body.source).toBe('ai');
    } finally {
      await limited.app.close();
    }
  });

  it('refuses an invoice with nothing left to chase', async () => {
    const paid = await issuedInvoice(testApp, owner, {
      issueDate: addDays(today(), -10),
      dueDate: addDays(today(), -2),
    });
    await testApp
      .request()
      .post(`/api/v1/invoices/${paid}/payments`)
      .set(headersFor(owner))
      .send({ amount: 30000, method: 'cash', paidAt: today() });

    const response = await testApp
      .request()
      .post('/api/v1/ai/reminder')
      .set(headersFor(owner))
      .send({ documentId: paid });

    expect(response.status).toBe(404);
  });
});
