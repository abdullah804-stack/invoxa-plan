import Constants from 'expo-constants';
import { API_URL } from '../api/client';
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

/** expo-dev-menu 58 added this supported way to hide the button at runtime. */
interface DevMenuModule {
  setToolsButtonVisible?: (visible: boolean) => void;
}

function devMenuPreferences(): DevMenuPreferencesModule | null {
  try {
    return requireOptionalNativeModule<DevMenuPreferencesModule>('DevMenuPreferences');
  } catch {
    return null;
  }
}

function devMenuNative(): DevMenuModule | null {
  try {
    return requireOptionalNativeModule<DevMenuModule>('DevMenu');
  } catch {
    return null;
  }
}

/**
 * Hides the floating dev-tools button when the binary can show one. Called once
 * after mount rather than at import time, because the native module is not
 * registered until the runtime has finished starting.
 *
 * Two paths, because the preference and the runtime method arrived in different
 * versions: `DevMenuPreferences.setPreferencesAsync({ showFloatingActionButton })`
 * (the stored setting the button reads) and `DevMenu.setToolsButtonVisible`
 * (the API expo-dev-menu 58 added, which also updates a button that is already
 * on screen). Either one succeeding is enough.
 */
export async function hideDevMenuButton(): Promise<boolean> {
  let hidden = false;

  const native = devMenuNative();
  if (native?.setToolsButtonVisible) {
    try {
      native.setToolsButtonVisible(false);
      hidden = true;
    } catch {
      // An older binary without the method: the preference below still applies.
    }
  }

  const preferences = devMenuPreferences();
  if (preferences) {
    try {
      await preferences.setPreferencesAsync({ showFloatingActionButton: false });
      hidden = true;
    } catch {
      // Keep whatever the first path achieved.
    }
  }

  return hidden;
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

/** The server this build talks to, e.g. "invoxa-api-t3yj.onrender.com", so a wrong address is visible on screen. */
export function serverHost(): string {
  try {
    return new URL(API_URL).host;
  } catch {
    return API_URL;
  }
}
