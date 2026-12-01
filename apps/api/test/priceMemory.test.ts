import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { Types } from 'mongoose';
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

describe('price memory', () => {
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
    owner = await registerAccount(testApp.request, { businessName: 'Memory Ltd' });
  });

  afterAll(async () => {
    await app.close();
    await closeTestDb();
  });

  async function createClient(name: string): Promise<string> {
    const response = await testApp
      .request()
      .post('/api/v1/clients')
      .set(headersFor(owner))
      .send({ name });
    expect(response.status).toBe(201);
    return response.body.client.id as string;
  }

  async function issueInvoice(
    clientId: string,
    items: { description: string; quantity: number; unitPrice: number }[],
  ): Promise<void> {
    const created = await testApp
      .request()
      .post('/api/v1/invoices')
      .set(headersFor(owner))
      .send({
        clientUuid: `price-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        docType: 'invoice',
        currency: 'USD',
        clientId,
        items,
      });
    expect(created.status).toBe(201);
    const issued = await testApp
      .request()
      .post(`/api/v1/invoices/${created.body.document.id as string}/issue`)
      .set(headersFor(owner))
      .send({});
    expect(issued.status).toBe(200);
  }

  it('remembers the usual price of each line, newest last price', async () => {
    const acme = await createClient('Acme Studio');
    await issueInvoice(acme, [{ description: 'Design', quantity: 1, unitPrice: 45_000 }]);
    await issueInvoice(acme, [{ description: 'Design', quantity: 1, unitPrice: 40_000 }]);

    const response = await testApp
      .request()
      .get(`/api/v1/price-memory?clientId=${acme}`)
      .set(headersFor(owner));

    expect(response.status).toBe(200);
    expect(response.body.currency).toBe('USD');
    expect(response.body.clientName).toBe('Acme Studio');
    expect(response.body.invoiceCount).toBe(2);
    const design = response.body.lines.find(
      (line: { description: string }) => line.description === 'Design',
    );
    expect(design).toBeTruthy();
    expect(design.times).toBe(2);
    // The middle of 40,000 and 45,000.
    expect(design.usualPrice).toBe(42_500);
    expect(design.lastPrice).toBe(40_000);
  });

  it("keeps one client's lines out of another client's memory", async () => {
    const acme = await createClient('Acme Studio');
    const beta = await createClient('Beta Works');
    await issueInvoice(acme, [{ description: 'Design', quantity: 1, unitPrice: 45_000 }]);
    await issueInvoice(beta, [{ description: 'Build', quantity: 1, unitPrice: 99_000 }]);

    const response = await testApp
      .request()
      .get(`/api/v1/price-memory?clientId=${acme}`)
      .set(headersFor(owner));

    expect(response.status).toBe(200);
    const descriptions = response.body.lines.map(
      (line: { description: string }) => line.description,
    );
    expect(descriptions).toContain('Design');
    expect(descriptions).not.toContain('Build');
  });

  it('returns nothing rather than failing for an unknown client', async () => {
    const response = await testApp
      .request()
      .get(`/api/v1/price-memory?clientId=${new Types.ObjectId().toString()}`)
      .set(headersFor(owner));

    expect(response.status).toBe(200);
    expect(response.body.lines).toEqual([]);
    expect(response.body.invoiceCount).toBe(0);
  });

  it('rejects an id that is not a client id', async () => {
    const response = await testApp
      .request()
      .get('/api/v1/price-memory?clientId=nope')
      .set(headersFor(owner));

    expect(response.status).toBe(404);
  });
});
