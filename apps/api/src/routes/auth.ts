import type { FastifyPluginAsync } from 'fastify';
import { createHash, randomBytes } from 'node:crypto';
import { z } from 'zod';
import { deleteAccountSchema, loginSchema, registerSchema, type Role } from '@invoxa/shared';
import type { ApiConfig } from '../config.js';
import { errors } from '../errors.js';
import { authenticate } from '../auth/authenticate.js';
import {
  buildGoogleAuthorizeUrl,
  completeGoogleSignIn,
  DEFAULT_GOOGLE_REDIRECT,
  googleConfigured,
  isAllowedRedirect,
  signGoogleState,
  verifyGoogleState,
  verifyGoogleStateNonce,
} from '../auth/google.js';
import { hashPassword, verifyPassword } from '../auth/password.js';
import { signToken } from '../auth/token.js';
import { Business } from '../models/business.js';
import { Membership } from '../models/membership.js';
import { AiDailyUsage } from '../models/aiDailyUsage.js';
import { AiUsage } from '../models/aiUsage.js';
import { GoogleAuthCode } from '../models/googleAuthCode.js';
import { User } from '../models/user.js';
import { defaultBusinessFields } from '../services/business.js';
import { purgeBusiness } from '../services/purge.js';
import { parseOrThrow } from '../validation.js';

const googleExchangeSchema = z.object({ code: z.string().min(32).max(128) });

function googleStateCookie(value: string, maxAge: number, secure: boolean): string {
  return [
    `invoxa_google_state=${value}`,
    'Path=/api/v1/auth/google',
    `Max-Age=${maxAge}`,
    'HttpOnly',
    'SameSite=Lax',
    ...(secure ? ['Secure'] : []),
  ].join('; ');
}

interface AuthRouteOptions {
  config: ApiConfig;
}

function serializeUser(user: { _id: unknown; name: string; email: string; createdAt?: Date }) {
  return {
    id: String(user._id),
    name: user.name,
    email: user.email,
    ...(user.createdAt ? { createdAt: user.createdAt.toISOString() } : {}),
  };
}

async function businessesFor(userId: string) {
  const memberships = await Membership.find({ userId }).sort({ createdAt: 1 });
  const ids = memberships.map((membership) => membership.business);
  const businesses = await Business.find({ _id: { $in: ids } });
  const byId = new Map(businesses.map((business) => [String(business._id), business]));

  return memberships
    .map((membership) => {
      const business = byId.get(String(membership.business));
      if (!business) return null;
      return {
        id: String(business._id),
        name: business.name,
        role: membership.role as Role,
      };
    })
    .filter((entry): entry is { id: string; name: string; role: Role } => entry !== null);
}

export const authRoutes: FastifyPluginAsync<AuthRouteOptions> = async (app, { config }) => {
  const authenticateRequest = authenticate(config);

  /** Registration creates a user, one business and an owner membership. */
  app.post(
    '/auth/register',
    { config: { rateLimit: { max: config.rateLimits.authMax, timeWindow: '1 minute' } } },
    async (request, reply) => {
      const input = parseOrThrow(registerSchema, request.body);

      const existing = await User.findOne({ email: input.email });
      if (existing) {
        throw errors.conflict('An account with that email already exists');
      }

      const passwordHash = await hashPassword(input.password);
      const user = await User.create({
        name: input.name,
        email: input.email,
        passwordHash,
      });

      let business;
      try {
        business = await Business.create(defaultBusinessFields(input.businessName ?? input.name));
        await Membership.create({
          userId: user._id,
          business: business._id,
          role: 'owner',
        });
      } catch (error) {
        // Never leave a user without a business behind.
        await User.deleteOne({ _id: user._id });
        throw error;
      }

      const token = signToken(String(user._id), config.jwtSecret, config.jwtExpiresIn);

      return reply.code(201).send({
        token,
        user: serializeUser(user),
        business: { id: String(business._id), name: business.name, role: 'owner' as Role },
      });
    },
  );

  app.post(
    '/auth/login',
    { config: { rateLimit: { max: config.rateLimits.authMax, timeWindow: '1 minute' } } },
    async (request) => {
      const input = parseOrThrow(loginSchema, request.body);

      const user = await User.findOne({ email: input.email }).select('+passwordHash');
      const valid = user ? await verifyPassword(input.password, user.passwordHash) : false;

      if (!user || !valid) {
        // The same message for a wrong email and a wrong password.
        throw errors.unauthenticated('Wrong email or password');
      }

      return {
        token: signToken(String(user._id), config.jwtSecret, config.jwtExpiresIn),
        user: serializeUser(user),
      };
    },
  );

  app.get('/auth/me', { preHandler: authenticateRequest }, async (request) => {
    const user = await User.findById(request.userId);
    if (!user) {
      throw errors.unauthenticated('Your account no longer exists');
    }

    return {
      user: serializeUser(user),
      businesses: await businessesFor(String(user._id)),
    };
  });

  /** Deleting an account needs the password and removes everything it solely owns. */
  app.delete('/auth/me', { preHandler: authenticateRequest }, async (request, reply) => {
    const input = parseOrThrow(deleteAccountSchema, request.body ?? {});

    const user = await User.findById(request.userId).select('+passwordHash');
    if (!user) {
      throw errors.unauthenticated('Your account no longer exists');
    }

    const valid = await verifyPassword(input.password, user.passwordHash);
    if (!valid) {
      throw errors.unauthenticated('Wrong password');
    }

    const memberships = await Membership.find({ userId: user._id });

    for (const membership of memberships) {
      if (membership.role !== 'owner') continue;

      const otherMembers = await Membership.countDocuments({
        business: membership.business,
        userId: { $ne: user._id },
      });
      if (otherMembers > 0) {
        throw errors.conflict(
          'Transfer ownership or remove the other members before deleting your account',
        );
      }

      await purgeBusiness(String(membership.business));
    }

    // Memberships in other people's businesses just go; their data stays.
    await Membership.deleteMany({ userId: user._id });
    await AiDailyUsage.deleteMany({ user: user._id });
    await AiUsage.deleteMany({ user: user._id });
    await GoogleAuthCode.deleteMany({ userId: user._id });
    await User.deleteOne({ _id: user._id });

    return reply.code(204).send();
  });

  /**
   * The single "Continue with Google" button. Google proves the email, and the
   * callback either signs the existing account in or creates one, so there is no
   * separate sign-up step for a new person.
   */
  app.get(
    '/auth/google/start',
    { config: { rateLimit: { max: config.rateLimits.authMax, timeWindow: '1 minute' } } },
    async (request, reply) => {
      if (!googleConfigured(config)) {
        throw errors.server('Google sign-in is not set up on this server');
      }

      const query = request.query as Record<string, unknown>;
      const requested = typeof query['redirect'] === 'string' ? query['redirect'] : null;
      const redirect =
        requested && isAllowedRedirect(config, requested) ? requested : DEFAULT_GOOGLE_REDIRECT;

      const nonce = randomBytes(32).toString('base64url');
      const secureCookie =
        new URL(config.publicApiUrl ?? 'https://localhost').protocol === 'https:';
      reply.header('set-cookie', googleStateCookie(nonce, 600, secureCookie));
      return reply.redirect(
        buildGoogleAuthorizeUrl(config, signGoogleState(redirect, config.jwtSecret, nonce), nonce),
      );
    },
  );

  app.post(
    '/auth/google/exchange',
    { config: { rateLimit: { max: config.rateLimits.authMax, timeWindow: '1 minute' } } },
    async (request) => {
      const input = parseOrThrow(googleExchangeSchema, request.body ?? {});
      const codeHash = createHash('sha256').update(input.code).digest('hex');
      const exchange = await GoogleAuthCode.findOneAndDelete({
        codeHash,
        expiresAt: { $gt: new Date() },
      });
      if (!exchange) {
        throw errors.unauthenticated('That Google sign-in code has expired or was already used.');
      }
      return {
        token: signToken(String(exchange.userId), config.jwtSecret, config.jwtExpiresIn),
      };
    },
  );

  app.get(
    '/auth/google/callback',
    { config: { rateLimit: { max: config.rateLimits.authMax, timeWindow: '1 minute' } } },
    async (request, reply) => {
      if (!googleConfigured(config)) {
        throw errors.server('Google sign-in is not set up on this server');
      }

      const query = request.query as Record<string, unknown>;
      const code = typeof query['code'] === 'string' ? query['code'] : '';
      const state = typeof query['state'] === 'string' ? query['state'] : '';
      if (!code || !state) {
        throw errors.validation([], 'Google did not finish signing you in');
      }

      const redirect = verifyGoogleState(state, config.jwtSecret);
      const expectedNonce = verifyGoogleStateNonce(state, config.jwtSecret);
      const cookieHeader = request.headers.cookie ?? '';
      const cookieNonce = cookieHeader
        .split(';')
        .map((part) => part.trim())
        .find((part) => part.startsWith('invoxa_google_state='))
        ?.slice('invoxa_google_state='.length);
      if (!cookieNonce || cookieNonce !== expectedNonce) {
        throw errors.unauthenticated(
          'That Google sign-in was not started in this browser. Try again.',
        );
      }
      const secureCookie =
        new URL(config.publicApiUrl ?? 'https://localhost').protocol === 'https:';
      reply.header('set-cookie', googleStateCookie('', 0, secureCookie));
      const back = new URL(redirect);

      try {
        const { userId, created } = await completeGoogleSignIn(config, code, expectedNonce);
        const exchangeCode = randomBytes(32).toString('base64url');
        await GoogleAuthCode.create({
          codeHash: createHash('sha256').update(exchangeCode).digest('hex'),
          userId,
          expiresAt: new Date(Date.now() + 2 * 60 * 1000),
        });
        // Only a short-lived, one-use code reaches the app URL. The session JWT
        // is returned later over HTTPS by the explicit exchange endpoint.
        back.searchParams.set('code', exchangeCode);
        back.searchParams.set('created', created ? '1' : '0');
      } catch (error) {
        // Back to the app with a flag instead of raw JSON in a browser window.
        request.log.warn({ err: error }, 'Google sign-in failed');
        back.searchParams.set('error', 'google');
      }

      return reply.redirect(back.toString());
    },
  );
};
