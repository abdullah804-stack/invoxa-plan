import { beforeEach, describe, expect, it, vi } from 'vitest';

const runtime = vi.hoisted(() => ({
  files: new Map<string, string>(),
  shareAsync: vi.fn(),
  printToFileAsync: vi.fn(),
  cacheDirectory: 'file:///data/user/0/host.exp.exponent/cache/ExperienceData/invoxa/',
  documentDirectory: 'file:///data/user/0/host.exp.exponent/files/ExperienceData/invoxa/',
  printed: 'file:///data/user/0/host.exp.exponent/cache/Print/print-8f2c.pdf',
}));

vi.mock('expo-print', () => ({
  printToFileAsync: runtime.printToFileAsync,
  printAsync: vi.fn(),
}));

vi.mock('expo-sharing', () => ({
  isAvailableAsync: async () => true,
  shareAsync: runtime.shareAsync,
}));

vi.mock('expo-file-system/legacy', () => ({
  EncodingType: { Base64: 'base64', UTF8: 'utf8' },
  cacheDirectory: runtime.cacheDirectory,
  documentDirectory: runtime.documentDirectory,
  readAsStringAsync: async (path: string) => {
    const value = runtime.files.get(path);
    if (value === undefined) throw new Error(`no file at ${path}`);
    return value;
  },
  writeAsStringAsync: async (path: string, value: string) => {
    runtime.files.set(path, value);
  },
  deleteAsync: async (path: string) => {
    runtime.files.delete(path);
  },
  moveAsync: async ({ from, to }: { from: string; to: string }) => {
    const value = runtime.files.get(from);
    if (value === undefined) throw new Error(`no file at ${from}`);
    runtime.files.delete(from);
    runtime.files.set(to, value);
  },
  getInfoAsync: async (path: string) => ({ exists: runtime.files.has(path), uri: path }),
}));

const { shareInvoicePdf } = await import('../src/lib/pdf');

const REFUSAL =
  "Call to function 'ExpoSharing.shareAsync' has been rejected. → Caused by: Not allowed to read file under given URL.";

beforeEach(() => {
  runtime.files.clear();
  runtime.files.set(runtime.printed, 'JVBERi0xLjQK');
  runtime.shareAsync.mockReset();
  runtime.shareAsync.mockResolvedValue(null);
  runtime.printToFileAsync.mockReset();
  runtime.printToFileAsync.mockResolvedValue({ uri: runtime.printed });
  vi.spyOn(console, 'warn').mockImplementation(() => undefined);
});

describe('sharing the invoice PDF', () => {
  it('shares a copy named after the document', async () => {
    await shareInvoicePdf('<html></html>', 'INV-0001.pdf');

    const target = `${runtime.cacheDirectory}INV-0001.pdf`;
    expect(runtime.shareAsync).toHaveBeenCalledTimes(1);
    expect(runtime.shareAsync.mock.calls[0]?.[0]).toBe(target);
    expect(runtime.files.get(target)).toBe('JVBERi0xLjQK');
  });

  it('moves to another location when the phone refuses the first one', async () => {
    // This is the reported failure: the printer's cache is outside the scope
    // Expo Go lets the share sheet read.
    runtime.shareAsync.mockRejectedValueOnce(new Error(REFUSAL)).mockResolvedValueOnce(null);

    await shareInvoicePdf('<html></html>', 'INV-0001.pdf');

    expect(runtime.shareAsync).toHaveBeenCalledTimes(2);
    expect(runtime.shareAsync.mock.calls[1]?.[0]).toBe(`${runtime.documentDirectory}INV-0001.pdf`);
  });

  it('does not hide a failure that is not a refusal', async () => {
    runtime.shareAsync.mockRejectedValue(new Error('Failed to share the file: no activity'));

    await expect(shareInvoicePdf('<html></html>', 'INV-0001.pdf')).rejects.toThrow('no activity');
    expect(runtime.shareAsync).toHaveBeenCalledTimes(1);
  });

  it('keeps the document name usable when it has characters Android dislikes', async () => {
    await shareInvoicePdf('<html></html>', 'INV/2026 #4.pdf');

    expect(runtime.shareAsync.mock.calls[0]?.[0]).toBe(`${runtime.cacheDirectory}INV-2026--4.pdf`);
  });
});
