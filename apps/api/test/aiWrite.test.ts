import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { FastifyInstance } from 'fastify';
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

function geminiReply(text: string) {
  return new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text }] } }] }), {
    status: 200,
    headers: { 'Content-Type': 'application/json' },
  });
}

const WRITTEN = JSON.stringify({
  text: 'Scope: five pages, responsive, copy supplied by the client. Not included: photography and hosting. Assumes content is final before build starts.',
});

describe('AI writing assistant', () => {
  let app: FastifyInstance;
  let testApp: TestApp;
  let owner: TestAccount;

  beforeAll(async () => {
    await connectTestDb();
    testApp = await makeApp({ geminiApiKey: 'test-gemini-key', aiDailyLimit: 5 });
    app = testApp.app;
  });

  beforeEach(async () => {
    await resetTestDb();
    vi.unstubAllGlobals();
    owner = await registerAccount(testApp.request, { businessName: 'Write Ltd' });
  });

  afterAll(async () => {
    await app.close();
    await closeTestDb();
  });

  it('returns the text for the chosen kind', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => geminiReply(WRITTEN)),
    );

    const response = await testApp
      .request()
      .post('/api/v1/ai/write')
      .set(headersFor(owner))
      .send({ kind: 'estimate_scope', brief: 'Five page website for Acme' });

    expect(response.status).toBe(200);
    expect(response.body.kind).toBe('estimate_scope');
    expect(response.body.text).toContain('Scope: five pages');
    expect(typeof response.body.remaining).toBe('number');
  });

  it('rejects an unknown kind without calling the provider', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);

    const response = await testApp
      .request()
      .post('/api/v1/ai/write')
      .set(headersFor(owner))
      .send({ kind: 'a_poem', brief: 'Something nice' });

    expect(response.status).toBe(400);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('reports an unusable reply as an AI failure', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => geminiReply('not json')),
    );

    const response = await testApp
      .request()
      .post('/api/v1/ai/write')
      .set(headersFor(owner))
      .send({ kind: 'payment_terms', brief: '50% deposit, balance on delivery' });

    expect(response.status).toBe(502);
  });
});
