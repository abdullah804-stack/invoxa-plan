import { Inter_400Regular, Inter_500Medium, Inter_600SemiBold } from '@expo-google-fonts/inter';
import {
  Manrope_500Medium,
  Manrope_600SemiBold,
  Manrope_700Bold,
} from '@expo-google-fonts/manrope';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { requireOptionalNativeModule } from 'expo';
import { useFonts } from 'expo-font';
import { Stack, useRouter, useSegments } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import { AppLockGate } from '../src/auth/AppLockGate';
import { SessionProvider, useSession } from '../src/auth/SessionProvider';
import { AppSync } from '../src/components/AppSync';
import { PrivacyShield } from '../src/components/PrivacyShield';
import { motion } from '../src/theme/tokens';
import { ThemeProvider, useTheme } from '../src/theme/ThemeProvider';

void SplashScreen.preventAutoHideAsync().catch(() => {
  // The splash screen may already be hidden during fast refresh.
});

// Expo's floating Tools button (the grey gear) is part of the development menu,
// not this app. Hide it so it never sits on top of a screen; shaking the phone
// still opens the menu. No effect in a production build.
type DevMenuPreferences = {
  setPreferencesAsync: (preferences: { showFloatingActionButton: boolean }) => Promise<void>;
};

if (__DEV__) {
  const preferences = requireOptionalNativeModule<DevMenuPreferences>('DevMenuPreferences');
  void preferences?.setPreferencesAsync({ showFloatingActionButton: false }).catch(() => undefined);
}

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: 1,
      staleTime: 15_000,
      refetchOnWindowFocus: false,
    },
    mutations: { retry: 0 },
  },
});

const AUTH_ROUTES = new Set(['welcome', 'login', 'register', 'auth']);

function RootNavigator({ fontsReady }: { fontsReady: boolean }) {
  const { status } = useSession();
  const { colors, theme } = useTheme();
  const segments = useSegments();
  const router = useRouter();

  // The auth gate: signed-out users only see welcome, login and register;
  // signed-in users are never left on an auth screen.
  useEffect(() => {
    if (status === 'loading') return;
    const root = segments[0];
    const inAuth = typeof root === 'string' && AUTH_ROUTES.has(root);

    if (status === 'signedOut' && !inAuth) {
      router.replace('/welcome');
    } else if (status === 'signedIn' && inAuth) {
      router.replace('/');
    }
  }, [status, segments, router]);

  useEffect(() => {
    if (fontsReady && status !== 'loading') {
      void SplashScreen.hideAsync().catch(() => {
        // Hiding twice is harmless.
      });
    }
  }, [fontsReady, status]);

  if (!fontsReady || status === 'loading') {
    return <View style={[styles.blank, { backgroundColor: colors.background }]} />;
  }

  return (
    <>
      <StatusBar style={theme === 'dark' ? 'light' : 'dark'} />
      <AppSync />
      <AppLockGate>
        <Stack
          screenOptions={{
            headerShown: false,
            animation: 'slide_from_right',
            animationDuration: motion.screen,
            contentStyle: { backgroundColor: colors.background },
          }}
        >
          <Stack.Screen name="(tabs)" />
          <Stack.Screen name="document/new" />
          <Stack.Screen name="document/ai" />
          <Stack.Screen name="recurring/index" />
          <Stack.Screen name="recurring/new" />
          <Stack.Screen name="expenses" />
          <Stack.Screen name="expense/new" />
          <Stack.Screen name="expense/report" />
          <Stack.Screen name="business/index" />
          <Stack.Screen name="business/new" />
          <Stack.Screen name="business/join" />
          <Stack.Screen name="business/team" />
          <Stack.Screen name="activity" />
          <Stack.Screen name="ask" />
          <Stack.Screen name="write" />
          <Stack.Screen name="quick" />
          <Stack.Screen name="projects/index" />
          <Stack.Screen name="project/new" />
          <Stack.Screen name="project/[id]" />
          <Stack.Screen name="time/new" />
          <Stack.Screen name="document/preview" />
          <Stack.Screen name="document/[id]" />
          <Stack.Screen name="client/[id]" />
          <Stack.Screen name="client/new" options={{ presentation: 'modal' }} />
          <Stack.Screen name="onboarding" options={{ presentation: 'modal' }} />
          <Stack.Screen name="backup" />
          <Stack.Screen name="privacy" />
          <Stack.Screen name="account/delete" />
          <Stack.Screen name="auth" options={{ animation: 'fade' }} />
        </Stack>
        <PrivacyShield />
      </AppLockGate>
    </>
  );
}

export default function RootLayout() {
  const [fontsLoaded, fontError] = useFonts({
    Manrope_500Medium,
    Manrope_600SemiBold,
    Manrope_700Bold,
    Inter_400Regular,
    Inter_500Medium,
    Inter_600SemiBold,
  });

  return (
    <QueryClientProvider client={queryClient}>
      <ThemeProvider>
        <SessionProvider>
          <RootNavigator fontsReady={fontsLoaded || Boolean(fontError)} />
        </SessionProvider>
      </ThemeProvider>
    </QueryClientProvider>
  );
}

const styles = StyleSheet.create({
  blank: {
    flex: 1,
  },
});
