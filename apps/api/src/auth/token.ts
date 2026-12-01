import jwt from 'jsonwebtoken';
import type { FastifyRequest } from 'fastify';
import { errors } from '../errors.js';

export interface TokenPayload {
  sub: string;
}

export function signToken(userId: string, secret: string, expiresIn: string): string {
  return jwt.sign({ sub: userId }, secret, { expiresIn } as jwt.SignOptions);
}

/** Throws UNAUTHENTICATED for a missing, malformed or expired token. */
export function verifyToken(token: string, secret: string): TokenPayload {
  try {
    const decoded = jwt.verify(token, secret);
    if (typeof decoded === 'string' || typeof decoded.sub !== 'string') {
      throw errors.unauthenticated('Your session is not valid');
    }
    return { sub: decoded.sub };
  } catch (error) {
    if (error instanceof jwt.TokenExpiredError) {
      throw errors.unauthenticated('Your session has expired');
    }
    throw errors.unauthenticated('Your session is not valid');
  }
}

export function bearerToken(request: FastifyRequest): string | null {
  const header = request.headers.authorization;
  if (!header) return null;
  const [scheme, token] = header.split(' ');
  if (!token || scheme?.toLowerCase() !== 'bearer') return null;
  return token.trim() || null;
}

/**
 * Use a verified subject for per-user rate limits. An invalid or forged token
 * must fall back to the request IP rather than choosing its own rate bucket.
 */
export function bucketKey(request: FastifyRequest, secret: string): string {
  const token = bearerToken(request);
  if (token) {
    try {
      return `user:${verifyToken(token, secret).sub}`;
    } catch {
      // Invalid tokens are unauthenticated traffic and share the IP bucket.
    }
  }
  return `ip:${request.ip}`;
}
