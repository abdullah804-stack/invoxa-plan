/**
 * "Continue with Google" is one button for both cases. Google proves the email
 * address, and this module decides what that means: an email that already has an
 * account signs in, an email with no account gets one, with its first business.
 *
 * The flow is the authorisation-code flow, so the client secret never leaves the
 * server and the ID token arrives straight from Google over TLS. The claims are
 * still checked here: issuer, audience, expiry and a verified email.
 */

import { createPublicKey, randomBytes, verify as verifySignature } from 'node:crypto';
import jwt from 'jsonwebtoken';
import { API_BASE_PATH } from '@invoxa/shared';
import type { ApiConfig } from '../config.js';
import { errors } from '../errors.js';
import { Membership } from '../models/membership.js';
import { Business } from '../models/business.js';
import { User } from '../models/user.js';
import { defaultBusinessFields } from '../services/business.js';
import { hashPassword } from './password.js';

const AUTHORIZE_ENDPOINT = 'https://accounts.google.com/o/oauth2/v2/auth';
const TOKEN_ENDPOINT = 'https://oauth2.googleapis.com/token';
const ISSUERS = new Set(['https://accounts.google.com', 'accounts.google.com']);
const STATE_TTL_SECONDS = 600;
const GOOGLE_CERTS_ENDPOINT = 'https://www.googleapis.com/oauth2/v3/certs';
const GOOGLE_CERTS_FALLBACK_TTL_MS = 5 * 60 * 1000;

/** Where a callback goes when the app did not say (a hand-opened link). */
export const DEFAULT_GOOGLE_REDIRECT = 'invoxa://auth';

export interface GoogleProfile {
  subject: string;
  email: string;
  name: string;
}

export interface GoogleSignIn {
  userId: string;
  created: boolean;
}

/** A deployment without all three settings simply does not offer the button. */
export function googleConfigured(config: ApiConfig): boolean {
  return Boolean(config.googleClientId && config.googleClientSecret && config.publicApiUrl);
}

export function googleRedirectUri(config: ApiConfig): string {
  const base = (config.publicApiUrl ?? '').replace(/\/+$/, '');
  return `${base}${API_BASE_PATH}/auth/google/callback`;
}

/**
 * The app's return address travels through Google in the state parameter, signed
 * so it cannot be swapped for someone else's address on the way.
 */
export function signGoogleState(redirect: string, secret: string, nonce?: string): string {
  return jwt.sign(
    { redirect, ...(nonce ? { nonce } : {}) },
    secret,
    { expiresIn: STATE_TTL_SECONDS },
  );
}

export function verifyGoogleStateNonce(state: string, secret: string): string {
  try {
    const decoded = jwt.verify(state, secret);
    if (typeof decoded === 'string' || typeof decoded['nonce'] !== 'string') {
      throw new Error('missing nonce');
    }
    return decoded['nonce'];
  } catch {
    throw errors.unauthenticated('That sign-in link has expired. Try again.');
  }
}

export function verifyGoogleState(state: string, secret: string): string {
  try {
    const decoded = jwt.verify(state, secret);
    if (typeof decoded === 'string' || typeof decoded['redirect'] !== 'string') {
      throw new Error('missing redirect');
    }
    return decoded['redirect'];
  } catch {
    throw errors.unauthenticated('That sign-in link has expired. Try again.');
  }
}

/**
 * Only this app may be the destination: its own scheme, Expo Go in development,
 * or a web origin already trusted for CORS. No open redirect.
 */
export function isAllowedRedirect(config: ApiConfig, value: string): boolean {
  try {
    const url = new URL(value);
    if (url.protocol === 'invoxa:') {
      return url.hostname === 'auth' && !url.username && !url.password;
    }
    if (url.protocol === 'exp:') return config.nodeEnv !== 'production';
    return config.corsOrigins.includes(url.origin);
  } catch {
    return false;
  }
}

export function buildGoogleAuthorizeUrl(
  config: ApiConfig,
  state: string,
  nonce?: string,
): string {
  const url = new URL(AUTHORIZE_ENDPOINT);
  url.searchParams.set('client_id', config.googleClientId ?? '');
  url.searchParams.set('redirect_uri', googleRedirectUri(config));
  url.searchParams.set('response_type', 'code');
  url.searchParams.set('scope', 'openid email profile');
  url.searchParams.set('state', state);
  if (nonce) url.searchParams.set('nonce', nonce);
  // Always let the user pick the account, so a shared phone is not stuck on the
  // last person's Google session.
  url.searchParams.set('prompt', 'select_account');
  return url.toString();
}

interface IdTokenClaims {
  iss?: string;
  aud?: string | string[];
  azp?: string;
  iat?: number;
  exp?: number;
  sub?: string;
  email?: string;
  email_verified?: boolean | string;
  name?: string;
  nonce?: string;
}

interface GoogleSigningKey {
  kid: string;
  kty: string;
  n: string;
  e: string;
  alg?: string;
  use?: string;
}

let googleSigningKeys: { keys: GoogleSigningKey[]; expiresAt: number } | null = null;

async function fetchGoogleSigningKeys(): Promise<GoogleSigningKey[]> {
  let response: Response;
  try {
    response = await fetch(GOOGLE_CERTS_ENDPOINT, {
      headers: { Accept: 'application/json' },
      signal: AbortSignal.timeout(5000),
    });
  } catch {
    throw errors.server('Could not verify the Google sign-in response. Try again.');
  }
  if (!response.ok) {
    throw errors.server('Could not verify the Google sign-in response. Try again.');
  }

  const payload = (await response.json()) as { keys?: unknown };
  if (!Array.isArray(payload.keys)) {
    throw errors.server('Google returned invalid signing keys.');
  }
  const keys = payload.keys.filter(
    (key): key is GoogleSigningKey =>
      typeof key === 'object' &&
      key !== null &&
      typeof (key as GoogleSigningKey).kid === 'string' &&
      (key as GoogleSigningKey).kty === 'RSA' &&
      typeof (key as GoogleSigningKey).n === 'string' &&
      typeof (key as GoogleSigningKey).e === 'string',
  );
  if (keys.length === 0) {
    throw errors.server('Google returned no usable signing keys.');
  }

  const cacheControl = response.headers.get('cache-control') ?? '';
  const maxAge = Number(cacheControl.match(/max-age=(\d+)/i)?.[1] ?? 0);
  const ttl =
    maxAge > 0
      ? Math.min(maxAge * 1000, 6 * 60 * 60 * 1000)
      : GOOGLE_CERTS_FALLBACK_TTL_MS;
  googleSigningKeys = { keys, expiresAt: Date.now() + ttl };
  return keys;
}

async function googlePublicKey(kid: string) {
  let keys =
    googleSigningKeys && googleSigningKeys.expiresAt > Date.now()
      ? googleSigningKeys.keys
      : await fetchGoogleSigningKeys();
  let jwk = keys.find((key) => key.kid === kid);
  if (!jwk) {
    // Google may rotate signing keys before the previous cache expires.
    keys = await fetchGoogleSigningKeys();
    jwk = keys.find((key) => key.kid === kid);
  }
  if (!jwk) {
    throw errors.unauthenticated('Google could not verify that sign-in. Try again.');
  }
  try {
    return createPublicKey({ key: jwk, format: 'jwk' });
  } catch {
    throw errors.unauthenticated('Google could not verify that sign-in. Try again.');
  }
}

async function readClaims(idToken: string): Promise<IdTokenClaims> {
  const [encodedHeader, encodedPayload, encodedSignature, extra] = idToken.split('.');
  if (!encodedHeader || !encodedPayload || !encodedSignature || extra !== undefined) {
    throw errors.unauthenticated('Google could not sign you in. Try again.');
  }

  let header: { alg?: string; kid?: string };
  let claims: IdTokenClaims;
  try {
    header = JSON.parse(Buffer.from(encodedHeader, 'base64url').toString('utf8')) as {
      alg?: string;
      kid?: string;
    };
    claims = JSON.parse(Buffer.from(encodedPayload, 'base64url').toString('utf8')) as IdTokenClaims;
  } catch {
    throw errors.unauthenticated('Google could not sign you in. Try again.');
  }

  if (header.alg !== 'RS256' || !header.kid) {
    throw errors.unauthenticated('Google could not sign you in. Try again.');
  }
  const key = await googlePublicKey(header.kid);
  const valid = verifySignature(
    'RSA-SHA256',
    Buffer.from(`${encodedHeader}.${encodedPayload}`),
    key,
    Buffer.from(encodedSignature, 'base64url'),
  );
  if (!valid) {
    throw errors.unauthenticated('Google could not verify that sign-in. Try again.');
  }
  return claims;
}

function claimsProfile(config: ApiConfig, claims: IdTokenClaims): GoogleProfile {
  const issuer = claims.iss ?? '';
  if (!ISSUERS.has(issuer)) {
    throw errors.unauthenticated('Google could not sign you in. Try again.');
  }
  const audiences = Array.isArray(claims.aud) ? claims.aud : [claims.aud];
  if (
    !config.googleClientId ||
    !audiences.includes(config.googleClientId) ||
    (audiences.length > 1 && claims.azp !== config.googleClientId)
  ) {
    throw errors.unauthenticated('Google could not sign you in. Try again.');
  }
  const now = Math.floor(Date.now() / 1000);
  if (
    typeof claims.exp !== 'number' ||
    claims.exp <= now ||
    typeof claims.iat !== 'number' ||
    claims.iat > now + 60
  ) {
    throw errors.unauthenticated('Google could not sign you in. Try again.');
  }
  if (
    typeof claims.sub !== 'string' ||
    typeof claims.email !== 'string' ||
    !claims.sub ||
    !claims.email
  ) {
    throw errors.unauthenticated('Google did not share an email address for that account.');
  }
  if (claims.email_verified !== true && claims.email_verified !== 'true') {
    throw errors.unauthenticated('Confirm your Google email address first.');
  }

  const name =
    (typeof claims.name === 'string' ? claims.name : claims.email).trim().slice(0, 200) ||
    claims.email;
  return { subject: claims.sub, email: claims.email.trim().toLowerCase(), name };
}

/**
 * Trades the one-time code for an ID token. The token is read from Google's own
 * response over TLS. Its signature is also verified against Google's published
 * signing keys before any identity claims are trusted.
 */
export async function exchangeGoogleCode(
  config: ApiConfig,
  code: string,
  expectedNonce?: string,
): Promise<GoogleProfile> {
  const body = new URLSearchParams({
    code,
    client_id: config.googleClientId ?? '',
    client_secret: config.googleClientSecret ?? '',
    redirect_uri: googleRedirectUri(config),
    grant_type: 'authorization_code',
  });

  let response: Response;
  try {
    response = await fetch(TOKEN_ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' },
      body: body.toString(),
      signal: AbortSignal.timeout(10_000),
    });
  } catch {
    throw errors.server('Could not reach Google. Try again in a moment.');
  }

  if (!response.ok) {
    throw errors.unauthenticated('Google could not sign you in. Try again.');
  }

  const payload = (await response.json()) as { id_token?: string };
  if (!payload.id_token) {
    throw errors.unauthenticated('Google could not sign you in. Try again.');
  }

  const claims = await readClaims(payload.id_token);
  if (expectedNonce && claims.nonce !== expectedNonce) {
    throw errors.unauthenticated('Google could not verify that sign-in. Try again.');
  }
  return claimsProfile(config, claims);
}

/**
 * Signs the email in, or creates the account. A password account that later uses
 * Google is linked to it rather than duplicated, so one person stays one account.
 */
export async function findOrCreateGoogleUser(profile: GoogleProfile): Promise<GoogleSignIn> {
  const existing = await User.findOne({ email: profile.email });
  if (existing) {
    if (existing.googleId && existing.googleId !== profile.subject) {
      throw errors.unauthenticated('That Google account is not linked to this Invoxa account.');
    }
    if (!existing.googleId) {
      existing.googleId = profile.subject;
      await existing.save();
    }
    return { userId: String(existing._id), created: false };
  }

  // A Google account has no password anyone can type: the hash is of random
  // bytes, so password sign-in cannot succeed even if the email is guessed.
  const passwordHash = await hashPassword(randomBytes(32).toString('hex'));

  let user;
  try {
    user = await User.create({
      name: profile.name,
      email: profile.email,
      passwordHash,
      googleId: profile.subject,
    });
  } catch (error) {
    // Two taps of the button racing each other: the other one won, sign in to it.
    const raced = await User.findOne({ email: profile.email });
    if (raced) {
      if (raced.googleId && raced.googleId !== profile.subject) {
        throw errors.unauthenticated('That Google account is not linked to this Invoxa account.');
      }
      if (!raced.googleId) {
        raced.googleId = profile.subject;
        await raced.save();
      }
      return { userId: String(raced._id), created: false };
    }
    throw error;
  }

  try {
    const business = await Business.create(defaultBusinessFields(profile.name));
    await Membership.create({ userId: user._id, business: business._id, role: 'owner' });
  } catch (error) {
    // Never leave a user without a business behind.
    await User.deleteOne({ _id: user._id });
    throw error;
  }

  return { userId: String(user._id), created: true };
}

export async function completeGoogleSignIn(
  config: ApiConfig,
  code: string,
  expectedNonce?: string,
): Promise<GoogleSignIn> {
  return findOrCreateGoogleUser(await exchangeGoogleCode(config, code, expectedNonce));
}
