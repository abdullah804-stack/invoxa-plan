import * as FileSystem from 'expo-file-system/legacy';
import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import { Platform } from 'react-native';

/**
 * PDF export. The document is printed from the same HTML the preview shows, so
 * the file and the preview cannot drift, and nothing is rendered on a server.
 *
 * The printer writes its output into the host app's cache directory
 * (`.../cache/Print/print-8f2c.pdf`). Inside Expo Go that is outside this
 * project's file scope: reading it fails, and the share sheet refuses it with
 * "Not allowed to read file under given URL". So the PDF is asked for together
 * with its bytes, and written again by us under the document number
 * ("INV-0001.pdf") in a directory this project owns.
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

/** Writes the printed PDF's bytes into `directory` as `name`. */
async function writeBytes(
  base64: string,
  directory: string | null,
  name: string,
): Promise<string | null> {
  const target = joinDirectory(directory, name);
  if (!target) return null;

  try {
    await FileSystem.deleteAsync(target, { idempotent: true });
    await FileSystem.writeAsStringAsync(target, base64, {
      encoding: FileSystem.EncodingType.Base64,
    });
    return target;
  } catch {
    return null;
  }
}

/**
 * Copies the printer's own file into `directory` as `name`, for when the
 * printer did not return any bytes. Only usable where that file is readable.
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
    return await writeBytes(base64, directory, name);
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
    return target;
  } catch {
    return null;
  }
}

export async function shareInvoicePdf(
  html: string,
  fileName: string,
  dialogTitle?: string,
): Promise<void> {
  // The bytes come back over the bridge, so nothing here has to read the
  // printer's file, which Expo Go keeps out of this project's reach.
  const { uri, base64 } = await Print.printToFileAsync({ html, base64: true });
  if (!(await Sharing.isAvailableAsync())) {
    throw new Error('Sharing is not available on this device.');
  }

  const name = documentName(fileName);
  const options = {
    mimeType: 'application/pdf',
    UTI: 'com.adobe.pdf',
    dialogTitle: dialogTitle ?? fileName,
  };

  // Built lazily so nothing is written once an earlier location has worked.
  const locations = [
    () => (base64 ? writeBytes(base64, FileSystem.cacheDirectory, name) : null),
    () => (base64 ? writeBytes(base64, FileSystem.documentDirectory, name) : null),
    () => (base64 ? null : writeCopy(uri, FileSystem.cacheDirectory, name)),
    () => (base64 ? null : writeCopy(uri, FileSystem.documentDirectory, name)),
    () => (base64 ? null : renameBeside(uri, name)),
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

/**
 * Saves the PDF where the user chooses. Android asks for a folder through the
 * system file picker (Downloads, Documents, Drive...); elsewhere it goes to the
 * app's own document directory. Returns the saved URI, or null when the picker
 * was dismissed.
 */
export async function saveInvoicePdf(html: string, fileName: string): Promise<string | null> {
  const { uri, base64 } = await Print.printToFileAsync({ html, base64: true });
  const name = documentName(fileName);
  const bytes =
    base64 ??
    (await FileSystem.readAsStringAsync(uri, { encoding: FileSystem.EncodingType.Base64 }));

  if (Platform.OS === 'android') {
    const permission = await FileSystem.StorageAccessFramework.requestDirectoryPermissionsAsync();
    if (!permission.granted) return null;

    const target = await FileSystem.StorageAccessFramework.createFileAsync(
      permission.directoryUri,
      name.replace(/\.pdf$/i, ''),
      'application/pdf',
    );
    await FileSystem.writeAsStringAsync(target, bytes, {
      encoding: FileSystem.EncodingType.Base64,
    });
    return target;
  }

  return await writeBytes(bytes, FileSystem.documentDirectory, name);
}
