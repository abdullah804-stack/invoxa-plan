/**
 * "Continue with Google": the app opens the API's start endpoint in the system
 * browser, Google comes back to the API, and the API sends the browser on to this
 * app's /auth route with a session token. Nothing is handed to the browser but
 * the one-time code, so the client secret never leaves the server.
 *
 * It is deliberately the same button for a new and an existing person: the server
 * creates the account on the first sign-in and signs it in on every later one.
 */

import * as Linking from 'expo-linking';
import { Platform } from 'react-native';
import { API_URL } from '../api/client';

/** The address Google's callback should send the browser back to. */
export function googleReturnUrl(): string {
  return Linking.createURL('/auth');
}

export function googleStartUrl(): string {
  return `${API_URL}/auth/google/start?redirect=${encodeURIComponent(googleReturnUrl())}`;
}

export async function startGoogleSignIn(): Promise<void> {
  const url = googleStartUrl();

  // On the web build the browser is already the app, so go there in this tab and
  // come back to /auth; a new tab would leave this one signed out.
  if (Platform.OS === 'web') {
    globalThis.location?.assign(url);
    return;
  }

  const supported = await Linking.canOpenURL(url).catch(() => false);
  if (!supported) {
    throw new Error('This phone cannot open a browser right now. Try again in a moment.');
  }
  await Linking.openURL(url);
}
