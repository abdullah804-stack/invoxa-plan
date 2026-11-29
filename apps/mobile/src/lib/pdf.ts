import * as FileSystem from 'expo-file-system/legacy';
import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';

/**
 * PDF export. The document is printed from the same HTML the preview shows, so
 * the file and the preview cannot drift, and nothing is rendered on a server.
 * The printer writes a random cache name, so the file is renamed to the document
 * number: a client receives "INV-0001.pdf", not "print-8f2c.pdf".
 *
 * The rename stays inside the printer's own directory. Anything written to a
 * path built from `cacheDirectory` instead can fall outside the directories the
 * app is allowed to hand to the share sheet, and Android then refuses it with
 * "Not allowed to read file under given URL".
 */

/** The directory of a `file://` URI, keeping its exact escaping. */
function directoryOf(uri: string): string | null {
  const cut = uri.lastIndexOf('/');
  return cut > 'file://'.length ? uri.slice(0, cut + 1) : null;
}

async function namedFile(uri: string, fileName: string): Promise<string> {
  const directory = directoryOf(uri);
  if (!directory) return uri;

  const safeName = fileName.replace(/[^A-Za-z0-9._-]/g, '-');
  const target = `${directory}${safeName}`;

  try {
    await FileSystem.deleteAsync(target, { idempotent: true });
    await FileSystem.moveAsync({ from: uri, to: target });
    // Sharing the printer's own file is better than failing to share at all, so
    // the renamed path is used only when the file is really there.
    const info = await FileSystem.getInfoAsync(target);
    return info.exists ? target : uri;
  } catch {
    return uri;
  }
}

export async function shareInvoicePdf(html: string, fileName: string): Promise<void> {
  const { uri } = await Print.printToFileAsync({ html });
  if (!(await Sharing.isAvailableAsync())) {
    throw new Error('Sharing is not available on this device.');
  }
  await Sharing.shareAsync(await namedFile(uri, fileName), {
    mimeType: 'application/pdf',
    UTI: 'com.adobe.pdf',
    dialogTitle: fileName,
  });
}

export async function printInvoiceHtml(html: string): Promise<void> {
  await Print.printAsync({ html });
}
