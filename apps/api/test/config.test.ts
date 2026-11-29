import { spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { ConfigError, loadConfig } from '../src/config.js';

const BASE_ENV = { MONGODB_URI: 'mongodb://127.0.0.1:27017/invoxa' };
const VALID_SECRET = 'a'.repeat(32);

describe('startup configuration', () => {
  it('refuses to load without JWT_SECRET', () => {
    expect(() => loadConfig({ ...BASE_ENV })).toThrow(ConfigError);
    expect(() => loadConfig({ ...BASE_ENV })).toThrow(/JWT_SECRET/);
  });

  it('refuses a JWT_SECRET shorter than 32 characters', () => {
    expect(() => loadConfig({ ...BASE_ENV, JWT_SECRET: 'a'.repeat(31) })).toThrow(
      /at least 32 characters/,
    );
    expect(() => loadConfig({ ...BASE_ENV, JWT_SECRET: '   ' })).toThrow(/JWT_SECRET/);
  });

  it('accepts a 32 character secret and applies defaults', () => {
    const config = loadConfig({ ...BASE_ENV, JWT_SECRET: VALID_SECRET });

    expect(config.jwtSecret).toBe(VALID_SECRET);
    expect(config.port).toBe(4000);
    expect(config.aiDailyLimit).toBe(30);
    expect(config.corsOrigins).toEqual(['http://localhost:8081']);
    expect(config.rateLimits.generalMax).toBe(120);
    expect(config.rateLimits.authMax).toBe(10);
  });

  it('requires a database URI', () => {
    expect(() => loadConfig({ JWT_SECRET: VALID_SECRET })).toThrow(/MONGODB_URI/);
  });

  it('picks the first configured text provider and rejects an unknown one', () => {
    const env = { ...BASE_ENV, JWT_SECRET: VALID_SECRET };

    // Gemini first, because it is the only provider that reads photos and audio.
    expect(loadConfig({ ...env, GEMINI_API_KEY: 'g', GROQ_API_KEY: 'q' }).aiProvider).toBe(
      'gemini',
    );
    // Without Gemini, the free Groq plan is next, then DeepSeek.
    expect(loadConfig({ ...env, GROQ_API_KEY: 'q', DEEPSEEK_API_KEY: 'd' }).aiProvider).toBe(
      'groq',
    );
    expect(loadConfig({ ...env, DEEPSEEK_API_KEY: 'd' }).aiProvider).toBe('deepseek');
    // An explicit AI_PROVIDER always wins.
    expect(
      loadConfig({ ...env, GEMINI_API_KEY: 'g', GROQ_API_KEY: 'q', AI_PROVIDER: 'groq' })
        .aiProvider,
    ).toBe('groq');
    expect(() => loadConfig({ ...env, AI_PROVIDER: 'openai' })).toThrow(/AI_PROVIDER/);
  });

  it('parses a comma-separated CORS list and rejects a bad port', () => {
    const config = loadConfig({
      ...BASE_ENV,
      JWT_SECRET: VALID_SECRET,
      CORS_ORIGINS: 'https://app.example.com, https://admin.example.com',
    });
    expect(config.corsOrigins).toEqual(['https://app.example.com', 'https://admin.example.com']);

    expect(() => loadConfig({ ...BASE_ENV, JWT_SECRET: VALID_SECRET, PORT: 'abc' })).toThrow(
      /PORT/,
    );
  });

  it('the server process exits instead of booting without the secret', () => {
    const result = spawnSync(process.execPath, ['--import', 'tsx', 'src/server.ts'], {
      cwd: join(import.meta.dirname, '..'),
      env: {
        ...process.env,
        NODE_ENV: 'test',
        JWT_SECRET: '',
        MONGODB_URI: 'mongodb://127.0.0.1:27017/invoxa-does-not-exist',
      },
      encoding: 'utf8',
      timeout: 60_000,
    });

    expect(result.status).not.toBe(0);
    expect(`${result.stdout}${result.stderr}`).toContain('JWT_SECRET');
    expect(`${result.stdout}${result.stderr}`).toContain('Refusing to start');
  });
});
