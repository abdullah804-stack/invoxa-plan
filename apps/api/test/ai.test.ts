import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { Types } from 'mongoose';
import type { FastifyInstance } from 'fastify';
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
import { Document } from '../src/models/document.js';
import { Membership } from '../src/models/membership.js';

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

const GOOD_REPLY = JSON.stringify({
  clientName: 'Acme Trading',
  items: [
    { description: 'Design work', quantity: 3, unitPrice: 450.5 },
    { description: 'Hosting', quantity: 1, unitPrice: 120, unit: 'month' },
  ],
  discountPercent: 5,
  taxPercent: 10,
  notes: 'Draft from your description',
});

describe('AI drafting', () => {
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
    owner = await registerAccount(testApp.request, { businessName: 'AI Studio' });
  });

  afterAll(async () => {
    await app.close();
    await closeTestDb();
  });

  it('turns the reply into minor units, a percent discount and a tax rate', async () => {
    const fetchMock = stubGemini(GOOD_REPLY);

    const response = await testApp.request().post('/api/v1/ai/draft').set(headersFor(owner)).send({
      prompt:
        'Invoice Acme for 3 days of design at 450.50 and hosting 120, mail accounts@acme.test',
    });

    expect(response.status).toBe(200);
    expect(response.body.draft.items[0]).toMatchObject({
      description: 'Design work',
      quantity: 3,
      unitPrice: 45050,
    });
    expect(response.body.draft.items[1].unit).toBe('month');
    expect(response.body.draft.currency).toBe('USD');
    expect(response.body.draft.discount).toEqual({ type: 'percent', valueBp: 500 });
    expect(response.body.draft.taxRateBp).toBe(1000);
    expect(response.body.remaining).toBe(4);

    // The assistant never writes a document.
    expect(await Document.countDocuments()).toBe(0);

    const call = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(call[0]).toContain('gemini-3.5-flash:generateContent');
    const headers = call[1].headers as Record<string, string>;
    expect(headers['x-goog-api-key']).toBe('test-gemini-key');
    const body = JSON.parse(String(call[1].body)) as {
      contents: { parts: { text: string }[] }[];
    };
    const sent = body.contents[0]?.parts[0]?.text ?? '';
    expect(sent).not.toContain('accounts@acme.test');
    expect(sent).toContain('[email removed]');
    expect(sent).toContain('3 days of design');
  });

  it('rejects an unreadable reply without recording usage', async () => {
    stubGemini('I cannot help with that.');
    const first = await testApp
      .request()
      .post('/api/v1/ai/draft')
      .set(headersFor(owner))
      .send({ prompt: 'Design work for Acme' });

    expect(first.status).toBe(502);
    expect(first.body.error.code).toBe('AI_FAILED');

    // The failed attempt was refunded, so a good attempt still fits in the cap.
    stubGemini(GOOD_REPLY);
    const second = await testApp
      .request()
      .post('/api/v1/ai/draft')
      .set(headersFor(owner))
      .send({ prompt: 'Design work for Acme' });
    expect(second.status).toBe(200);
    expect(second.body.remaining).toBe(4);
  });

  it('reports a missing Gemini key instead of calling out', async () => {
    const noKey = await makeApp({ geminiApiKey: undefined });
    try {
      const account = await registerAccount(noKey.request, { businessName: 'No Key Ltd' });
      const mock = stubGemini(GOOD_REPLY);
      const response = await noKey
        .request()
        .post('/api/v1/ai/draft')
        .set(headersFor(account))
        .send({ prompt: 'Design work for Acme' });

      expect(response.status).toBe(502);
      expect(response.body.error.message).toContain('not set up');
      expect(mock).not.toHaveBeenCalled();
    } finally {
      await noKey.app.close();
    }
  });

  it('enforces the daily cap per user', async () => {
    const capped = await makeApp({ geminiApiKey: 'test-gemini-key', aiDailyLimit: 1 });
    try {
      const account = await registerAccount(capped.request, { businessName: 'Capped Ltd' });
      const fetchMock = stubGemini(GOOD_REPLY);

      const first = await capped
        .request()
        .post('/api/v1/ai/draft')
        .set(headersFor(account))
        .send({ prompt: 'Design work for Acme' });
      expect(first.status).toBe(200);
      expect(first.body.remaining).toBe(0);

      const second = await capped
        .request()
        .post('/api/v1/ai/draft')
        .set(headersFor(account))
        .send({ prompt: 'More work for Acme' });
      expect(second.status).toBe(429);
      expect(second.body.error.code).toBe('AI_QUOTA');
      expect(fetchMock).toHaveBeenCalledTimes(1);
    } finally {
      await capped.app.close();
    }
  });

  it('enforces the same daily allowance across a users businesses', async () => {
    const capped = await makeApp({ geminiApiKey: 'test-gemini-key', aiDailyLimit: 1 });
    try {
      const account = await registerAccount(capped.request, { businessName: 'First business' });
      stubGemini(GOOD_REPLY);
      const first = await capped
        .request()
        .post('/api/v1/ai/draft')
        .set(headersFor(account))
        .send({ prompt: 'Design work for Acme' });
      expect(first.status, JSON.stringify(first.body)).toBe(200);

      const created = await capped
        .request()
        .post('/api/v1/businesses')
        .set(headersFor(account))
        .send({ name: 'Second business' });
      expect(created.status).toBe(201);
      const second = await capped
        .request()
        .post('/api/v1/ai/draft')
        .set(headersFor(account, created.body.business.id))
        .send({ prompt: 'More design work' });

      expect(second.status).toBe(429);
      expect(second.body.error.code).toBe('AI_QUOTA');
    } finally {
      await capped.app.close();
    }
  });

  it('allows only one simultaneous AI request when one daily use remains', async () => {
    const capped = await makeApp({ geminiApiKey: 'test-gemini-key', aiDailyLimit: 1 });
    try {
      const account = await registerAccount(capped.request, { businessName: 'Concurrent Ltd' });
      stubGemini(GOOD_REPLY);
      const send = () =>
        capped
          .request()
          .post('/api/v1/ai/draft')
          .set(headersFor(account))
          .send({ prompt: 'Design work for Acme' });
      const responses = await Promise.all([send(), send()]);
      expect(responses.filter((response) => response.status === 200)).toHaveLength(1);
      expect(responses.filter((response) => response.status === 429)).toHaveLength(1);
    } finally {
      vi.unstubAllGlobals();
      await capped.app.close();
    }
  });

  it('forbids a viewer and requires a business membership', async () => {
    const viewer = await registerAccount(testApp.request, {
      businessName: 'Viewer AI Ltd',
      email: `viewer-${randomSuffix()}@example.com`,
    });
    await Membership.create({
      userId: new Types.ObjectId(viewer.userId),
      business: new Types.ObjectId(owner.businessId),
      role: 'viewer',
    });

    const response = await testApp
      .request()
      .post('/api/v1/ai/draft')
      .set(headersFor(viewer, owner.businessId))
      .send({ prompt: 'Design work for Acme' });

    expect(response.status).toBe(403);
  });

  it('retries with the current model when the configured one is retired', async () => {
    const retired = await makeApp({
      geminiApiKey: 'test-gemini-key',
      geminiModel: 'gemini-2.5-flash',
      aiDailyLimit: 5,
    });
    try {
      const account = await registerAccount(retired.request, { businessName: 'Retired Ltd' });
      const mock = vi.fn(async (url: string) =>
        String(url).includes('gemini-2.5-flash')
          ? new Response(JSON.stringify({ error: { code: 404 } }), { status: 404 })
          : geminiReply(GOOD_REPLY),
      );
      vi.stubGlobal('fetch', mock as unknown as typeof fetch);

      const response = await retired
        .request()
        .post('/api/v1/ai/draft')
        .set(headersFor(account))
        .send({ prompt: 'Design work for Acme' });

      // Google retires models; a stale GEMINI_MODEL must not break drafting.
      expect(response.status).toBe(200);
      expect(mock).toHaveBeenCalledTimes(2);
      expect(String(mock.mock.calls[1]?.[0])).toContain('gemini-3.5-flash:generateContent');
    } finally {
      await retired.app.close();
    }
  });

  it('drafts with DeepSeek when it is the configured provider', async () => {
    const deep = await makeApp({
      aiProvider: 'deepseek',
      deepseekApiKey: 'test-deepseek-key',
      aiDailyLimit: 5,
    });
    try {
      const account = await registerAccount(deep.request, { businessName: 'Deep Ltd' });
      const mock = vi.fn(
        async () =>
          new Response(JSON.stringify({ choices: [{ message: { content: GOOD_REPLY } }] }), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          }),
      );
      vi.stubGlobal('fetch', mock as unknown as typeof fetch);

      const response = await deep
        .request()
        .post('/api/v1/ai/draft')
        .set(headersFor(account))
        .send({ prompt: 'Design work for Acme' });

      expect(response.status).toBe(200);
      expect(response.body.draft.items[0].unitPrice).toBe(45050);

      const call = mock.mock.calls[0] as unknown as [string, RequestInit];
      expect(call[0]).toBe('https://api.deepseek.com/chat/completions');
      expect((call[1].headers as Record<string, string>)['Authorization']).toBe(
        'Bearer test-deepseek-key',
      );
    } finally {
      await deep.app.close();
    }
  });

  it('drafts with Groq when it is the configured provider', async () => {
    const groq = await makeApp({
      aiProvider: 'groq',
      groqApiKey: 'test-groq-key',
      aiDailyLimit: 5,
    });
    try {
      const account = await registerAccount(groq.request, { businessName: 'Groq Ltd' });
      const mock = vi.fn(
        async () =>
          new Response(JSON.stringify({ choices: [{ message: { content: GOOD_REPLY } }] }), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          }),
      );
      vi.stubGlobal('fetch', mock as unknown as typeof fetch);

      const response = await groq
        .request()
        .post('/api/v1/ai/draft')
        .set(headersFor(account))
        .send({ prompt: 'Design work for Acme' });

      expect(response.status).toBe(200);
      expect(response.body.draft.items[0].unitPrice).toBe(45050);

      const call = mock.mock.calls[0] as unknown as [string, RequestInit];
      expect(call[0]).toBe('https://api.groq.com/openai/v1/chat/completions');
      expect((call[1].headers as Record<string, string>)['Authorization']).toBe(
        'Bearer test-groq-key',
      );
      expect((JSON.parse(String(call[1].body)) as { model: string }).model).toBe(
        'openai/gpt-oss-120b',
      );
    } finally {
      await groq.app.close();
    }
  });

  it('reads a reply that names its fields differently', async () => {
    // Groq answered with "lines" and "unit_price" instead of the requested
    // keys, and a correct draft was thrown away. The keys are now aliases.
    const groq = await makeApp({
      aiProvider: 'groq',
      groqApiKey: 'test-groq-key',
      aiDailyLimit: 5,
    });
    try {
      const account = await registerAccount(groq.request, { businessName: 'Alias Ltd' });
      const content = JSON.stringify({
        lines: [
          { description: 'Logo design', unit_price: 800 },
          { description: 'Hosting', qty: 12, price: 120 },
        ],
        tax_percent: 10,
      });
      const mock = vi.fn(
        async () =>
          new Response(JSON.stringify({ choices: [{ message: { content } }] }), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          }),
      );
      vi.stubGlobal('fetch', mock as unknown as typeof fetch);

      const response = await groq
        .request()
        .post('/api/v1/ai/draft')
        .set(headersFor(account))
        .send({ prompt: 'Logo 800, hosting 120 a month, 10% tax' });

      expect(response.status).toBe(200);
      expect(response.body.draft.items).toHaveLength(2);
      expect(response.body.draft.items[0].unitPrice).toBe(80000);
      expect(response.body.draft.items[1].quantity).toBe(12);
      expect(response.body.draft.taxRateBp).toBe(1000);

      const body = JSON.parse(
        String((mock.mock.calls[0] as unknown as [string, RequestInit])[1].body),
      ) as {
        messages: { role: string; content: string }[];
      };
      // The exact key names are spelled out for providers without a schema.
      expect(body.messages[0]?.content).toContain('"items"');
      expect(body.messages[0]?.content).toContain('"unitPrice"');
    } finally {
      await groq.app.close();
    }
  });

  it('falls back to the next provider when the free tier runs out', async () => {
    const both = await makeApp({
      geminiApiKey: 'test-gemini-key',
      groqApiKey: 'test-groq-key',
      aiDailyLimit: 5,
    });
    try {
      const account = await registerAccount(both.request, { businessName: 'Fallback Ltd' });
      const mock = vi.fn(async (url: string) =>
        String(url).includes('generativelanguage')
          ? new Response(JSON.stringify({ error: { code: 429 } }), { status: 429 })
          : new Response(JSON.stringify({ choices: [{ message: { content: GOOD_REPLY } }] }), {
              status: 200,
              headers: { 'Content-Type': 'application/json' },
            }),
      );
      vi.stubGlobal('fetch', mock as unknown as typeof fetch);

      const response = await both
        .request()
        .post('/api/v1/ai/draft')
        .set(headersFor(account))
        .send({ prompt: 'Design work for Acme' });

      // A rate-limited free tier costs a retry on Groq, not an error.
      expect(response.status).toBe(200);
      expect(response.body.draft.items[0].unitPrice).toBe(45050);
      expect(mock).toHaveBeenCalledTimes(2);
      expect(String(mock.mock.calls[1]?.[0])).toBe(
        'https://api.groq.com/openai/v1/chat/completions',
      );
    } finally {
      await both.app.close();
    }
  });

  it('refines text with the fallback provider when the first one fails', async () => {
    const both = await makeApp({
      geminiApiKey: 'test-gemini-key',
      groqApiKey: 'test-groq-key',
      aiDailyLimit: 5,
    });
    try {
      const account = await registerAccount(both.request, { businessName: 'Refine Ltd' });
      const mock = vi.fn(async (url: string) =>
        String(url).includes('generativelanguage')
          ? new Response(JSON.stringify({ error: { code: 500 } }), { status: 500 })
          : new Response(
              JSON.stringify({ choices: [{ message: { content: '{"text":"Logo design."}' } }] }),
              { status: 200, headers: { 'Content-Type': 'application/json' } },
            ),
      );
      vi.stubGlobal('fetch', mock as unknown as typeof fetch);

      const response = await both
        .request()
        .post('/api/v1/ai/refine')
        .set(headersFor(account))
        .send({ text: 'we did logo design', tone: 'clearer' });

      expect(response.status).toBe(200);
      expect(response.body.text).toBe('Logo design.');
      expect(mock).toHaveBeenCalledTimes(2);
    } finally {
      await both.app.close();
    }
  });

  it('transcribes a spoken sentence into editable text', async () => {
    stubGemini(JSON.stringify({ text: '3 days of design at 450 for Acme' }));

    const response = await testApp
      .request()
      .post('/api/v1/ai/transcribe')
      .set(headersFor(owner))
      .send({ audio: `data:audio/mp4;base64,${'A'.repeat(200)}` });

    expect(response.status).toBe(200);
    expect(response.body.text).toBe('3 days of design at 450 for Acme');
    expect(response.body.remaining).toBe(4);
  });

  it('says voice input needs a Gemini or Groq key instead of calling out', async () => {
    const noKey = await makeApp({ geminiApiKey: undefined });
    try {
      const account = await registerAccount(noKey.request, { businessName: 'No Voice Ltd' });
      const mock = stubGemini(JSON.stringify({ text: 'anything' }));

      const response = await noKey
        .request()
        .post('/api/v1/ai/transcribe')
        .set(headersFor(account))
        .send({ audio: `data:audio/mp4;base64,${'A'.repeat(200)}` });

      expect(response.status).toBe(502);
      expect(response.body.error.message).toContain('GEMINI_API_KEY or GROQ_API_KEY');
      expect(mock).not.toHaveBeenCalled();
    } finally {
      await noKey.app.close();
    }
  });

  it('transcribes with Groq Whisper when Gemini has no key', async () => {
    const groq = await makeApp({ geminiApiKey: undefined, groqApiKey: 'test-groq-key' });
    try {
      const account = await registerAccount(groq.request, { businessName: 'Whisper Ltd' });
      const mock = vi.fn(
        async () =>
          new Response(JSON.stringify({ text: 'two hours of design for Acme' }), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          }),
      );
      vi.stubGlobal('fetch', mock as unknown as typeof fetch);

      const response = await groq
        .request()
        .post('/api/v1/ai/transcribe')
        .set(headersFor(account))
        .send({
          audio: `data:audio/mp4;base64,${'A'.repeat(200)}`,
          language: 'en-GB',
        });

      expect(response.status).toBe(200);
      expect(response.body.text).toBe('two hours of design for Acme');

      const call = mock.mock.calls[0] as unknown as [string, RequestInit];
      expect(call[0]).toBe('https://api.groq.com/openai/v1/audio/transcriptions');
      expect((call[1].headers as Record<string, string>)['Authorization']).toBe(
        'Bearer test-groq-key',
      );
      const form = call[1].body as FormData;
      expect(form.get('model')).toBe('whisper-large-v3-turbo');
      // Whisper takes a two-letter code, not "en-GB".
      expect(form.get('language')).toBe('en');
      expect(form.get('file')).toBeInstanceOf(Blob);
    } finally {
      await groq.app.close();
    }
  });

  it('falls back to Groq Whisper when Gemini is rate limited', async () => {
    const both = await makeApp({
      geminiApiKey: 'test-gemini-key',
      groqApiKey: 'test-groq-key',
      aiDailyLimit: 5,
    });
    try {
      const account = await registerAccount(both.request, { businessName: 'Voice Fallback Ltd' });
      const mock = vi.fn(async (url: string) =>
        String(url).includes('generativelanguage')
          ? new Response(JSON.stringify({ error: { code: 429 } }), { status: 429 })
          : new Response(JSON.stringify({ text: 'ten hours of design' }), {
              status: 200,
              headers: { 'Content-Type': 'application/json' },
            }),
      );
      vi.stubGlobal('fetch', mock as unknown as typeof fetch);

      const response = await both
        .request()
        .post('/api/v1/ai/transcribe')
        .set(headersFor(account))
        .send({ audio: `data:audio/mp4;base64,${'A'.repeat(200)}` });

      // A spent free tier on Gemini still leaves voice input working.
      expect(response.status).toBe(200);
      expect(response.body.text).toBe('ten hours of design');
      expect(mock).toHaveBeenCalledTimes(2);
      expect(String(mock.mock.calls[1]?.[0])).toContain('/audio/transcriptions');
    } finally {
      await both.app.close();
    }
  });

  it('validates the prompt before calling the assistant', async () => {
    const mock = stubGemini(GOOD_REPLY);
    const response = await testApp
      .request()
      .post('/api/v1/ai/draft')
      .set(headersFor(owner))
      .send({ prompt: ' ' });

    expect(response.status).toBe(400);
    expect(mock).not.toHaveBeenCalled();
  });
});
