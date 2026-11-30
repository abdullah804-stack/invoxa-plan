import { beforeEach, describe, expect, it, vi } from 'vitest';

const runtime = vi.hoisted(() => ({
  files: new Map<string, string>(),
  shareAsync: vi.fn(),
  printToFileAsync: vi.fn(),
  cacheDirectory: 'file:///data/user/0/host.exp.exponent/cache/ExperienceData/invoxa/',
  documentDirectory: 'file:///data/user/0/host.exp.exponent/files/ExperienceData/invoxa/',
  // The printer's own output, in the host app's cache: inside Expo Go this is
  // outside the project's scope, so neither reading nor sharing it works.
  printed: 'file:///data/user/0/host.exp.exponent/cache/Print/print-8f2c.pdf',
  requestDirectory: vi.fn(),
  createFile: vi.fn(),
}));

vi.mock('react-native', () => ({ Platform: { OS: 'android' } }));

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
  StorageAccessFramework: {
    requestDirectoryPermissionsAsync: runtime.requestDirectory,
    createFileAsync: runtime.createFile,
  },
}));

const { saveInvoicePdf, shareInvoicePdf } = await import('../src/lib/pdf');

const REFUSAL =
  "Call to function 'ExpoSharing.shareAsync' has been rejected. → Caused by: Not allowed to read file under given URL.";

beforeEach(() => {
  runtime.files.clear();
  runtime.files.set(runtime.printed, 'JVBERi0xLjQK');
  runtime.shareAsync.mockReset();
  runtime.shareAsync.mockResolvedValue(null);
  runtime.printToFileAsync.mockReset();
  runtime.printToFileAsync.mockResolvedValue({ uri: runtime.printed, base64: 'JVBERi0xLjQK' });
  runtime.requestDirectory.mockReset();
  runtime.requestDirectory.mockResolvedValue({
    granted: true,
    directoryUri: 'content://com.android.externalstorage.documents/tree/downloads',
  });
  runtime.createFile.mockReset();
  runtime.createFile.mockImplementation(
    async (directory: string, name: string) => `${directory}/document/${name}.pdf`,
  );
  vi.spyOn(console, 'warn').mockImplementation(() => undefined);
});

describe('sharing the invoice PDF', () => {
  it('writes the printed bytes into the app cache and shares that copy', async () => {
    await shareInvoicePdf('<html></html>', 'INV-0001.pdf');

    const target = `${runtime.cacheDirectory}INV-0001.pdf`;
    expect(runtime.printToFileAsync).toHaveBeenCalledWith({ html: '<html></html>', base64: true });
    expect(runtime.shareAsync).toHaveBeenCalledTimes(1);
    expect(runtime.shareAsync.mock.calls[0]?.[0]).toBe(target);
    expect(runtime.files.get(target)).toBe('JVBERi0xLjQK');
  });

  it('does not need to read the printer file, which Expo Go keeps out of reach', async () => {
    // The printed path is not readable: only the returned bytes make this work.
    runtime.files.delete(runtime.printed);

    await shareInvoicePdf('<html></html>', 'INV-0001.pdf');

    expect(runtime.shareAsync.mock.calls[0]?.[0]).toBe(`${runtime.cacheDirectory}INV-0001.pdf`);
  });

  it('moves to another location when the phone refuses the first one', async () => {
    runtime.shareAsync.mockRejectedValueOnce(new Error(REFUSAL)).mockResolvedValueOnce(null);

    await shareInvoicePdf('<html></html>', 'INV-0001.pdf');

    expect(runtime.shareAsync).toHaveBeenCalledTimes(2);
    expect(runtime.shareAsync.mock.calls[1]?.[0]).toBe(`${runtime.documentDirectory}INV-0001.pdf`);
  });

  it('copies the printer file when the printer returns no bytes', async () => {
    runtime.printToFileAsync.mockResolvedValue({ uri: runtime.printed });

    await shareInvoicePdf('<html></html>', 'INV-0001.pdf');

    expect(runtime.shareAsync.mock.calls[0]?.[0]).toBe(`${runtime.cacheDirectory}INV-0001.pdf`);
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

  it('uses the app the panel named as the share dialog title', async () => {
    await shareInvoicePdf('<html></html>', 'INV-0001.pdf', 'Send with WhatsApp');

    expect(runtime.shareAsync.mock.calls[0]?.[1]).toMatchObject({
      dialogTitle: 'Send with WhatsApp',
    });
  });
});

describe('saving the invoice PDF', () => {
  const directory = 'content://com.android.externalstorage.documents/tree/downloads';

  it('writes the PDF into the folder the user picks', async () => {
    const saved = await saveInvoicePdf('<html></html>', 'INV-0001.pdf');

    expect(runtime.createFile).toHaveBeenCalledWith(directory, 'INV-0001', 'application/pdf');
    expect(saved).toBe(`${directory}/document/INV-0001.pdf`);
    expect(runtime.files.get(saved as string)).toBe('JVBERi0xLjQK');
  });

  it('saves nothing when the folder picker is dismissed', async () => {
    runtime.requestDirectory.mockResolvedValue({ granted: false });

    await expect(saveInvoicePdf('<html></html>', 'INV-0001.pdf')).resolves.toBeNull();
    expect(runtime.createFile).not.toHaveBeenCalled();
  });
});
