import { afterEach, describe, expect, it, vi } from 'vitest';

const RENDER = 'https://invoxa-api-t3yj.onrender.com/api/v1';

async function apiUrlFor(env: Record<string, string | undefined>): Promise<string> {
  vi.resetModules();
  for (const [key, value] of Object.entries(env)) {
    if (value === undefined) vi.stubEnv(key, '');
    else vi.stubEnv(key, value);
  }
  // An empty stub stands for "not set".
  if (env['EXPO_PUBLIC_API_URL'] === undefined) delete process.env['EXPO_PUBLIC_API_URL'];
  const module = await import('../src/api/client');
  return module.API_URL;
}

describe('API_URL', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('uses the deployed API on a phone even in a development build', async () => {
    const url = await apiUrlFor({ NODE_ENV: 'development', EXPO_OS: 'android' });
    expect(url).toBe(RENDER);
  });

  it('uses the deployed API in a release build with no setting', async () => {
    const url = await apiUrlFor({ NODE_ENV: 'production', EXPO_OS: 'ios' });
    expect(url).toBe(RENDER);
  });

  it('keeps localhost for the web build running on a developer computer', async () => {
    const url = await apiUrlFor({ NODE_ENV: 'development', EXPO_OS: 'web' });
    expect(url).toBe('http://localhost:4000/api/v1');
  });

  it('lets EXPO_PUBLIC_API_URL win, for a local API on a LAN address', async () => {
    const url = await apiUrlFor({
      NODE_ENV: 'development',
      EXPO_OS: 'android',
      EXPO_PUBLIC_API_URL: 'http://192.168.1.20:4000/api/v1/',
    });
    expect(url).toBe('http://192.168.1.20:4000/api/v1');
  });
});
