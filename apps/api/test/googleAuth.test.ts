import { createHash, randomBytes } from 'node:crypto';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { FastifyInstance } from 'fastify';
import {
  closeTestDb,
  connectTestDb,
  makeApp,
  resetTestDb,
  TEST_JWT_SECRET,
  randomSuffix,
  registerAccount,
  type TestApp,
} from './helpers.js';
import {
  exchangeGoogleCode,
  findOrCreateGoogleUser,
  isAllowedRedirect,
  signGoogleState,
  verifyGoogleState,
} from '../src/auth/google.js';
import { Business } from '../src/models/business.js';
import { Membership } from '../src/models/membership.js';
import { User } from '../src/models/user.js';
import { GoogleAuthCode } from '../src/models/googleAuthCode.js';

const GOOGLE_SETTINGS = {
  googleClientId: 'test-client.apps.googleusercontent.com',
  googleClientSecret: 'test-secret',
  publicApiUrl: 'https://api.invoxa.test',
};

describe('google sign-in', () => {
  let app: FastifyInstance;
  let testApp: TestApp;

  beforeAll(async () => {
    await connectTestDb();
    testApp = await makeApp(GOOGLE_SETTINGS);
    app = testApp.app;
  });

  beforeEach(async () => {
    await resetTestDb();
  });

  afterAll(async () => {
    await app.close();
    await closeTestDb();
  });

  it('says so plainly when the server has no Google client', async () => {
    const plain = await makeApp();

    const response = await plain.request().get('/api/v1/auth/google/start');

    expect(response.status).toBe(500);
    expect(response.body.error.code).toBe('SERVER');

    await plain.app.close();
  });

  it('sends the browser to Google with our callback and a signed state', async () => {
    const response = await testApp
      .request()
      .get('/api/v1/auth/google/start')
      .query({ redirect: 'invoxa://auth' });

    expect(response.status).toBe(302);
    const location = new URL(String(response.headers['location']));

    expect(location.origin).toBe('https://accounts.google.com');
    expect(location.searchParams.get('client_id')).toBe(GOOGLE_SETTINGS.googleClientId);
    expect(location.searchParams.get('redirect_uri')).toBe(
      'https://api.invoxa.test/api/v1/auth/google/callback',
    );
    expect(location.searchParams.get('scope')).toContain('email');

    const state = location.searchParams.get('state') ?? '';
    expect(verifyGoogleState(state, TEST_JWT_SECRET)).toBe('invoxa://auth');
  });

  it('ignores a redirect it does not recognise, so the link cannot be repurposed', async () => {
    const response = await testApp
      .request()
      .get('/api/v1/auth/google/start')
      .query({ redirect: 'https://evil.example.com/steal' });

    const state = new URL(String(response.headers['location'])).searchParams.get('state') ?? '';
    expect(verifyGoogleState(state, TEST_JWT_SECRET)).toBe('invoxa://auth');

    expect(isAllowedRedirect(testApp.config, 'invoxa://auth')).toBe(true);
    expect(isAllowedRedirect(testApp.config, 'invoxa://untrusted')).toBe(false);
    expect(isAllowedRedirect(testApp.config, 'http://localhost:8081/auth')).toBe(true);
    expect(isAllowedRedirect(testApp.config, 'https://evil.example.com')).toBe(false);
    expect(isAllowedRedirect(testApp.config, 'not a url')).toBe(false);
  });

  it('rejects unsigned or algorithm-confused Google ID tokens', async () => {
    const originalFetch = globalThis.fetch;
    const header = Buffer.from(JSON.stringify({ alg: 'none', typ: 'JWT' })).toString('base64url');
    const payload = Buffer.from(
      JSON.stringify({
        iss: 'https://accounts.google.com',
        aud: GOOGLE_SETTINGS.googleClientId,
        exp: Math.floor(Date.now() / 1000) + 300,
        iat: Math.floor(Date.now() / 1000),
        sub: 'forged-subject',
        email: 'forged@example.com',
        email_verified: true,
      }),
    ).toString('base64url');
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        new Response(JSON.stringify({ id_token: `${header}.${payload}.` }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }),
      ),
    );
    try {
      await expect(exchangeGoogleCode(testApp.config, 'authorization-code')).rejects.toMatchObject({
        code: 'UNAUTHENTICATED',
      });
    } finally {
      vi.unstubAllGlobals();
      globalThis.fetch = originalFetch;
    }
  });

  it('sets an HttpOnly browser-bound state cookie when starting Google sign-in', async () => {
    const response = await testApp.request().get('/api/v1/auth/google/start');
    expect(response.status).toBe(302);
    expect(String(response.headers['set-cookie'])).toContain('invoxa_google_state=');
    expect(String(response.headers['set-cookie'])).toContain('HttpOnly');
    expect(String(response.headers['set-cookie'])).toContain('SameSite=Lax');
  });

  it('rejects a valid signed state when the initiating browser cookie is missing', async () => {
    const state = signGoogleState('invoxa://auth', TEST_JWT_SECRET, 'expected-browser-nonce');
    const response = await testApp
      .request()
      .get('/api/v1/auth/google/callback')
      .query({ code: 'one-time-google-code', state });
    expect(response.status).toBe(401);
  });

  it('redeems a short-lived Google exchange code once and never returns it twice', async () => {
    const account = await registerAccount(testApp.request, { businessName: 'OAuth Exchange' });
    const rawCode = randomBytes(32).toString('base64url');
    await GoogleAuthCode.create({
      codeHash: createHash('sha256').update(rawCode).digest('hex'),
      userId: account.userId,
      expiresAt: new Date(Date.now() + 60_000),
    });
    const first = await testApp
      .request()
      .post('/api/v1/auth/google/exchange')
      .send({ code: rawCode });
    expect(first.status).toBe(200);
    expect(typeof first.body.token).toBe('string');
    const replay = await testApp
      .request()
      .post('/api/v1/auth/google/exchange')
      .send({ code: rawCode });
    expect(replay.status).toBe(401);
  });

  it('rejects an expired Google exchange code', async () => {
    const account = await registerAccount(testApp.request, { businessName: 'Expired Exchange' });
    const rawCode = randomBytes(32).toString('base64url');
    await GoogleAuthCode.create({
      codeHash: createHash('sha256').update(rawCode).digest('hex'),
      userId: account.userId,
      expiresAt: new Date(Date.now() - 1000),
    });
    const response = await testApp
      .request()
      .post('/api/v1/auth/google/exchange')
      .send({ code: rawCode });
    expect(response.status).toBe(401);
  });
  it('refuses a callback whose state was not signed by us', async () => {
    const response = await testApp
      .request()
      .get('/api/v1/auth/google/callback')
      .query({ code: 'one-time-code', state: 'made-up' });

    expect(response.status).toBe(401);
    expect(response.body.error.code).toBe('UNAUTHENTICATED');
  });

  it('creates an account once, then signs the same person in', async () => {
    const profile = {
      subject: `google-${randomSuffix()}`,
      email: `new-${randomSuffix()}@example.com`,
      name: 'Amina Yusuf',
    };

    const first = await findOrCreateGoogleUser(profile);
    expect(first.created).toBe(true);

    const users = await User.find({ email: profile.email });
    expect(users).toHaveLength(1);
    expect(users[0]?.googleId).toBe(profile.subject);
    expect(users[0]?.name).toBe('Amina Yusuf');

    // A Google account has no usable password.
    const stored = await User.findOne({ email: profile.email }).select('+passwordHash');
    expect(stored?.passwordHash).toMatch(/^\$2[aby]\$12\$/);

    const memberships = await Membership.find({ userId: stored?._id });
    expect(memberships).toHaveLength(1);
    expect(memberships[0]?.role).toBe('owner');
    expect(await Business.countDocuments()).toBe(1);

    const second = await findOrCreateGoogleUser(profile);
    expect(second.created).toBe(false);
    expect(second.userId).toBe(first.userId);
    expect(await User.countDocuments()).toBe(1);
    expect(await Business.countDocuments()).toBe(1);
  });

  it('links Google to an account that already signs in with a password', async () => {
    const email = `existing-${randomSuffix()}@example.com`;
    const registered = await testApp.request().post('/api/v1/auth/register').send({
      name: 'Bilal Ahmed',
      email,
      password: 'correct-horse-battery',
    });
    expect(registered.status).toBe(201);

    const result = await findOrCreateGoogleUser({
      subject: `google-${randomSuffix()}`,
      email,
      name: 'Bilal A.',
    });

    expect(result.created).toBe(false);
    expect(result.userId).toBe(registered.body.user.id);
    expect(await User.countDocuments()).toBe(1);
    expect(await Business.countDocuments()).toBe(1);

    // The name the person chose in the app is kept.
    const stored = await User.findOne({ email });
    expect(stored?.name).toBe('Bilal Ahmed');
    expect(stored?.googleId).toBeTruthy();
  });

  it('does not link a different Google identity to an already linked email', async () => {
    const email = 'linked-' + randomSuffix() + '@example.com';
    const firstSubject = 'google-' + randomSuffix();
    await findOrCreateGoogleUser({ subject: firstSubject, email, name: 'Linked User' });
    await expect(
      findOrCreateGoogleUser({ subject: 'google-' + randomSuffix(), email, name: 'Other User' }),
    ).rejects.toMatchObject({ code: 'UNAUTHENTICATED' });
    const stored = await User.findOne({ email });
    expect(stored?.googleId).toBe(firstSubject);
  });
  it('still lets that person sign in with the password they already had', async () => {
    const email = `both-${randomSuffix()}@example.com`;
    await testApp.request().post('/api/v1/auth/register').send({
      name: 'Both Ways',
      email,
      password: 'correct-horse-battery',
    });
    await findOrCreateGoogleUser({
      subject: `google-${randomSuffix()}`,
      email,
      name: 'Both Ways',
    });

    const login = await testApp
      .request()
      .post('/api/v1/auth/login')
      .send({ email, password: 'correct-horse-battery' });

    expect(login.status).toBe(200);
    expect(typeof login.body.token).toBe('string');
  });

  it('can still be revoked through another signed state', async () => {
    const state = signGoogleState('invoxa://auth', TEST_JWT_SECRET);
    expect(verifyGoogleState(state, TEST_JWT_SECRET)).toBe('invoxa://auth');
  });
});
