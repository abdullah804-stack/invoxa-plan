import Constants from 'expo-constants';
import { requireOptionalNativeModule } from 'expo';

/**
 * The grey gear some builds show on top of the app is Expo's development-menu
 * button, not Invoxa: nothing in `app/` or `src/` renders a floating button.
 *
 * The preference lives in a native module that only exists when the installed
 * binary is an Expo development client (`expo-dev-client`). Plain preview and
 * production builds have no such module and no button, so `null` here is the
 * expected answer for a store-shaped build, not an error.
 */
interface DevMenuPreferencesModule {
  setPreferencesAsync: (preferences: { showFloatingActionButton: boolean }) => Promise<void>;
}

function devMenuPreferences(): DevMenuPreferencesModule | null {
  try {
    return requireOptionalNativeModule<DevMenuPreferencesModule>('DevMenuPreferences');
  } catch {
    return null;
  }
}

/**
 * Hides the floating dev-tools button when the binary can show one. Called once
 * after mount rather than at import time, because the native module is not
 * registered until the runtime has finished starting.
 */
export async function hideDevMenuButton(): Promise<boolean> {
  const preferences = devMenuPreferences();
  if (!preferences) return false;
  try {
    await preferences.setPreferencesAsync({ showFloatingActionButton: false });
    return true;
  } catch {
    return false;
  }
}

/** Which kind of binary this is, in words, for the More screen's about line. */
export function buildKind(): string {
  const environment = Constants.executionEnvironment as string;
  if (environment === 'storeClient') return 'Expo Go';
  if (environment === 'standalone') {
    return devMenuPreferences() ? 'Development build' : 'Installed build';
  }
  return 'Development build';
}
