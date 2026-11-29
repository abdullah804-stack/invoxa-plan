import * as FileSystem from 'expo-file-system/legacy';
import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';

/**
 * PDF export. The document is printed from the same HTML the preview shows, so
 * the file and the preview cannot drift, and nothing is rendered on a server.
 *
 * The printer writes a random cache name ("print-8f2c.pdf"), so the bytes are
 * written again as the document number: a client receives "INV-0001.pdf".
 *
 * Which directories may be handed to the share sheet cannot be known in
 * advance: Expo Go scopes them to the running experience, and the printer's own
 * output path is not always inside that scope, which Android reports as "Not
 * allowed to read file under given URL". So each location is tried in turn and
 * only that error moves on to the next one.
 */

/** Android's refusal to hand a file to the share sheet. */
const REFUSED = /not allowed to read/i;

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function documentName(fileName: string): string {
  const safe = fileName.replace(/[^A-Za-z0-9._-]/g, '-').replace(/^-+/, '');
  return safe || 'invoice.pdf';
}

function joinDirectory(directory: string | null, name: string): string | null {
  if (!directory) return null;
  return `${directory}${directory.endsWith('/') ? '' : '/'}${name}`;
}

/** The directory of a `file://` URI, keeping its exact escaping. */
function directoryOf(uri: string): string | null {
  const cut = uri.lastIndexOf('/');
  return cut > 'file://'.length ? uri.slice(0, cut + 1) : null;
}

/**
 * Writes the printed PDF into `directory` as `name`. Writing through
 * expo-file-system (rather than moving the printer's file) keeps the copy in a
 * place this app owns, with the name a client should see.
 */
async function writeCopy(
  printedUri: string,
  directory: string | null,
  name: string,
): Promise<string | null> {
  const target = joinDirectory(directory, name);
  if (!target) return null;

  try {
    const base64 = await FileSystem.readAsStringAsync(printedUri, {
      encoding: FileSystem.EncodingType.Base64,
    });
    if (!base64) return null;

    await FileSystem.deleteAsync(target, { idempotent: true });
    await FileSystem.writeAsStringAsync(target, base64, {
      encoding: FileSystem.EncodingType.Base64,
    });
    return (await FileSystem.getInfoAsync(target)).exists ? target : null;
  } catch {
    return null;
  }
}

/** Renames the printer's own file, for when no copy can be written. */
async function renameBeside(printedUri: string, name: string): Promise<string | null> {
  const target = joinDirectory(directoryOf(printedUri), name);
  if (!target) return null;

  try {
    await FileSystem.deleteAsync(target, { idempotent: true });
    await FileSystem.moveAsync({ from: printedUri, to: target });
    return (await FileSystem.getInfoAsync(target)).exists ? target : null;
  } catch {
    return null;
  }
}

export async function shareInvoicePdf(html: string, fileName: string): Promise<void> {
  const { uri } = await Print.printToFileAsync({ html });
  if (!(await Sharing.isAvailableAsync())) {
    throw new Error('Sharing is not available on this device.');
  }

  const name = documentName(fileName);
  const options = { mimeType: 'application/pdf', UTI: 'com.adobe.pdf', dialogTitle: fileName };

  // Built lazily so nothing is written once an earlier location has worked.
  const locations = [
    () => writeCopy(uri, FileSystem.cacheDirectory, name),
    () => writeCopy(uri, FileSystem.documentDirectory, name),
    () => renameBeside(uri, name),
  ];

  let refusal: unknown = null;

  for (const locate of locations) {
    const candidate = await locate();
    if (!candidate) continue;

    try {
      await Sharing.shareAsync(candidate, options);
      return;
    } catch (error) {
      if (!REFUSED.test(messageOf(error))) throw error;
      // Logged so a refused location is visible in the Metro terminal.
      console.warn(`[pdf] the share sheet refused ${candidate}`);
      refusal = error;
    }
  }

  // The printer's own file is the last thing left to try.
  try {
    await Sharing.shareAsync(uri, options);
    return;
  } catch (error) {
    refusal = error;
  }

  throw refusal instanceof Error ? refusal : new Error('The PDF could not be shared.');
}

export async function printInvoiceHtml(html: string): Promise<void> {
  await Print.printAsync({ html });
}
