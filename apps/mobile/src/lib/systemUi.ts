import { requireOptionalNativeModule } from 'expo';

/**
 * The native window behind the React tree. `app.json` paints it once at launch
 * (#000000); this keeps it in step with the theme while the app is running, so
 * a light-mode app does not show a dark strip when a screen slides away, and a
 * dark-mode app does not show white.
 *
 * It is reached through Expo's optional native module rather than a static
 * import, so the JS bundle has no hard dependency on `expo-system-ui`. The
 * module ships in the native runtime only when that package is in the binary,
 * so this is a no-op in a build made before it was added; the launch screen's
 * own background is what shows there.
 */
interface SystemUIModule {
  setBackgroundColorAsync: (color: string) => Promise<void>;
}

function systemUi(): SystemUIModule | null {
  try {
    return (
      requireOptionalNativeModule<SystemUIModule>('ExpoSystemUI') ??
      requireOptionalNativeModule<SystemUIModule>('SystemUI')
    );
  } catch {
    return null;
  }
}

/** Paints the window behind the app. Returns false when the module is absent. */
export async function setWindowBackground(color: string): Promise<boolean> {
  const module = systemUi();
  if (!module) return false;
  try {
    await module.setBackgroundColorAsync(color);
    return true;
  } catch {
    return false;
  }
}
