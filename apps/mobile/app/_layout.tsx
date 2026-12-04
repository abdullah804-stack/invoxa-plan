import { Inter_400Regular, Inter_500Medium, Inter_600SemiBold } from '@expo-google-fonts/inter';
import {
  Manrope_500Medium,
  Manrope_600SemiBold,
  Manrope_700Bold,
} from '@expo-google-fonts/manrope';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useFonts } from 'expo-font';
import {
  DarkTheme,
  DefaultTheme,
  Stack,
  ThemeProvider as NavigationThemeProvider,
  useRouter,
  useSegments,
} from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useMemo } from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import { AppLockGate } from '../src/auth/AppLockGate';
import { SessionProvider, useSession } from '../src/auth/SessionProvider';
import { AppSync } from '../src/components/AppSync';
import { PrivacyShield } from '../src/components/PrivacyShield';
import { ToastProvider } from '../src/components/Toast';
import { hideDevMenuButton } from '../src/lib/devMenu';
import { motion } from '../src/theme/tokens';
import { ThemeProvider, useTheme } from '../src/theme/ThemeProvider';

void SplashScreen.preventAutoHideAsync().catch(() => {
  // The splash screen may already be hidden during fast refresh.
});

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: 1,
      // A screen seen a minute ago still has its data, so coming back to it
      // shows the numbers at once and refreshes behind them instead of
      // replacing them with a skeleton.
      staleTime: 60_000,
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

  // React Navigation paints its own background behind every screen while it
  // animates. Without a theme that background is the default light one, which
  // is the white flash a dark screen leaves behind when it slides away. These
  // colours are the app's own, so the gap between two screens is invisible.
  const navigationTheme = useMemo(() => {
    const base = theme === 'dark' ? DarkTheme : DefaultTheme;
    return {
      ...base,
      colors: {
        ...base.colors,
        primary: colors.neonText,
        background: colors.background,
        card: colors.background,
        text: colors.text,
        border: colors.border,
        notification: colors.neon,
      },
    };
  }, [colors, theme]);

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

  // The development-menu gear, when a binary has one: hide it after mount, so
  // the native module is registered. Invoxa itself renders no floating button.
  useEffect(() => {
    void hideDevMenuButton();
  }, []);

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
    <NavigationThemeProvider value={navigationTheme}>
      <View style={[styles.root, { backgroundColor: colors.background }]}>
        <StatusBar style={theme === 'dark' ? 'light' : 'dark'} />
        <AppSync />
        <ToastProvider>
          <AppLockGate>
            <Stack
              screenOptions={{
                headerShown: false,
                // iPhone keeps the platform's push; Android gets the short
                // fade-and-slide it feels native with, at the same duration.
                animation: Platform.OS === 'android' ? 'simple_push' : 'slide_from_right',
                animationDuration: motion.screen,
                fullScreenGestureEnabled: true,
                contentStyle: { backgroundColor: colors.background },
              }}
            >
              <Stack.Screen name="(tabs)" />
              <Stack.Screen name="more/money" />
              <Stack.Screen name="more/business" />
              <Stack.Screen name="more/people" />
              <Stack.Screen name="more/data" />
              <Stack.Screen name="more/you" />
              <Stack.Screen name="more/security" />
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
              <Stack.Screen
                name="client/new"
                options={{ presentation: 'modal', animation: 'slide_from_bottom' }}
              />
              <Stack.Screen
                name="onboarding"
                options={{ presentation: 'modal', animation: 'slide_from_bottom' }}
              />
              <Stack.Screen name="backup" />
              <Stack.Screen name="privacy" />
              <Stack.Screen name="account/delete" />
              <Stack.Screen name="auth" options={{ animation: 'fade' }} />
            </Stack>
            <PrivacyShield />
          </AppLockGate>
        </ToastProvider>
      </View>
    </NavigationThemeProvider>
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
  root: {
    flex: 1,
  },
  blank: {
    flex: 1,
  },
});
