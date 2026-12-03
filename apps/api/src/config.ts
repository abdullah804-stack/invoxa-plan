import {
  DEFAULT_DEEPSEEK_MODEL,
  DEFAULT_GEMINI_MODEL,
  DEFAULT_GROQ_MODEL,
  DEFAULT_GROQ_WHISPER_MODEL,
  type AiProvider,
} from './services/ai.js';

export interface RateLimits {
  /** General API limit per minute per user. */
  generalMax: number;
  /** Register and login limit per minute per IP. */
  authMax: number;
}

export interface ApiConfig {
  nodeEnv: 'development' | 'test' | 'production';
  port: number;
  mongoUri: string;
  /** At least 32 characters. There is no fallback value. */
  jwtSecret: string;
  jwtExpiresIn: string;
  corsOrigins: string[];
  jobSecret?: string;
  /** Google OAuth client. Absent means "Continue with Google" is not offered. */
  googleClientId?: string;
  googleClientSecret?: string;
  /** Public origin of this API, used to build the OAuth callback URL. */
  publicApiUrl?: string;
  aiDailyLimit: number;
  /** Which provider is tried first for anything it can do. Receipts always use Gemini. */
  aiProvider: AiProvider;
  geminiApiKey?: string;
  geminiModel: string;
  deepseekApiKey?: string;
  deepseekModel: string;
  groqApiKey?: string;
  groqModel: string;
  groqWhisperModel: string;
  rateLimits: RateLimits;
}

export class ConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ConfigError';
  }
}

export const MIN_JWT_SECRET_LENGTH = 32;
export const JWT_EXPIRY = '7d';

function required(env: NodeJS.ProcessEnv, key: string): string {
  const value = env[key]?.trim();
  if (!value) {
    throw new ConfigError(`${key} is required`);
  }
  return value;
}

function optional(env: NodeJS.ProcessEnv, key: string): string | undefined {
  const value = env[key]?.trim();
  return value ? value : undefined;
}

function intFromEnv(env: NodeJS.ProcessEnv, key: string, fallback: number): number {
  const raw = env[key]?.trim();
  if (!raw) return fallback;
  const value = Number(raw);
  if (!Number.isInteger(value) || value < 0) {
    throw new ConfigError(`${key} must be a non-negative integer`);
  }
  return value;
}

/**
 * Validates startup configuration. The server calls this before it listens and
 * exits on failure, so a missing or short JWT_SECRET can never fall back to a
 * default signing key.
 */
export function loadConfig(env: NodeJS.ProcessEnv = process.env): ApiConfig {
  const jwtSecret = env['JWT_SECRET']?.trim() ?? '';
  if (jwtSecret.length < MIN_JWT_SECRET_LENGTH) {
    throw new ConfigError(
      `JWT_SECRET is required at startup and must be at least ${MIN_JWT_SECRET_LENGTH} characters. No fallback value is used.`,
    );
  }

  const mongoUri = required(env, 'MONGODB_URI');
  const nodeEnv = (env['NODE_ENV']?.trim() || 'development') as ApiConfig['nodeEnv'];
  if (!['development', 'test', 'production'].includes(nodeEnv)) {
    throw new ConfigError('NODE_ENV must be development, test or production');
  }

  const port = intFromEnv(env, 'PORT', 4000);
  if (port > 65535) {
    throw new ConfigError('PORT must be at most 65535');
  }

  const corsOrigins = (optional(env, 'CORS_ORIGINS') ?? 'http://localhost:8081')
    .split(',')
    .map((origin) => origin.trim())
    .filter((origin) => origin.length > 0);

  // Render exposes the service's own public origin, so Google sign-in works
  // there without anyone remembering to set PUBLIC_API_URL by hand.
  const publicApiUrl = optional(env, 'PUBLIC_API_URL') ?? optional(env, 'RENDER_EXTERNAL_URL');

  const geminiApiKey = optional(env, 'GEMINI_API_KEY');
  const deepseekApiKey = optional(env, 'DEEPSEEK_API_KEY');
  const groqApiKey = optional(env, 'GROQ_API_KEY');
  const requestedProvider = optional(env, 'AI_PROVIDER');
  if (requestedProvider && !['gemini', 'deepseek', 'groq'].includes(requestedProvider)) {
    throw new ConfigError('AI_PROVIDER must be gemini, groq or deepseek');
  }

  // An explicit AI_PROVIDER wins. Otherwise the first configured provider in this
  // order is tried first; Gemini comes first because it is the only one that
  // reads receipt photos. The others are still tried when it fails.
  const keys: Record<AiProvider, string | undefined> = {
    gemini: geminiApiKey,
    groq: groqApiKey,
    deepseek: deepseekApiKey,
  };
  const priority: AiProvider[] = ['gemini', 'groq', 'deepseek'];
  const aiProvider: AiProvider = requestedProvider
    ? (requestedProvider as AiProvider)
    : (priority.find((provider) => keys[provider]) ?? 'gemini');

  return {
    nodeEnv,
    port,
    mongoUri,
    jwtSecret,
    jwtExpiresIn: JWT_EXPIRY,
    corsOrigins,
    ...(optional(env, 'JOB_SECRET') ? { jobSecret: optional(env, 'JOB_SECRET') } : {}),
    ...(optional(env, 'GOOGLE_CLIENT_ID')
      ? { googleClientId: optional(env, 'GOOGLE_CLIENT_ID') }
      : {}),
    ...(optional(env, 'GOOGLE_CLIENT_SECRET')
      ? { googleClientSecret: optional(env, 'GOOGLE_CLIENT_SECRET') }
      : {}),
    ...(publicApiUrl ? { publicApiUrl } : {}),
    aiDailyLimit: intFromEnv(env, 'AI_DAILY_LIMIT', 30),
    aiProvider,
    ...(geminiApiKey ? { geminiApiKey } : {}),
    geminiModel: optional(env, 'GEMINI_MODEL') ?? DEFAULT_GEMINI_MODEL,
    ...(deepseekApiKey ? { deepseekApiKey } : {}),
    deepseekModel: optional(env, 'DEEPSEEK_MODEL') ?? DEFAULT_DEEPSEEK_MODEL,
    ...(groqApiKey ? { groqApiKey } : {}),
    groqModel: optional(env, 'GROQ_MODEL') ?? DEFAULT_GROQ_MODEL,
    groqWhisperModel: optional(env, 'GROQ_WHISPER_MODEL') ?? DEFAULT_GROQ_WHISPER_MODEL,
    rateLimits: {
      generalMax: intFromEnv(env, 'RATE_LIMIT_MAX', 120),
      authMax: intFromEnv(env, 'RATE_LIMIT_AUTH_MAX', 10),
    },
  };
}
