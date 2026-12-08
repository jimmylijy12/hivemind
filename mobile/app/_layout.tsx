import React, { useEffect, useRef, useState } from 'react';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { ClerkProvider, useAuth } from '@clerk/clerk-expo';
import * as SecureStore from 'expo-secure-store';
import { Stack, useRouter, useSegments } from 'expo-router';
import { ThemeProvider, useTheme } from '../theme';
import SplashScreen from '../components/SplashScreen';
import * as WebBrowser from 'expo-web-browser';
import Purchases, { CustomerInfo, LOG_LEVEL } from 'react-native-purchases';
import { Platform } from 'react-native';
import { handleCustomerInfo, refreshPremium, resetPremium } from '../services/dailyLimit';
import { clearEngagementCache } from '../services/engagement';
import * as Notifications from 'expo-notifications';
import {
  useFonts,
  Newsreader_500Medium,
  Newsreader_600SemiBold,
  Newsreader_700Bold,
  Newsreader_500Medium_Italic,
} from '@expo-google-fonts/newsreader';

WebBrowser.maybeCompleteAuthSession();

// Initialise RevenueCat once at startup. Its default DEBUG logging floods the console
// with every network request; warnings and errors are enough.
Purchases.setLogLevel(LOG_LEVEL.WARN);
Purchases.configure({
  apiKey: Platform.OS === 'android'
    ? process.env.EXPO_PUBLIC_RC_ANDROID_API_KEY!
    : process.env.EXPO_PUBLIC_RC_IOS_API_KEY!,
  useAmazon: false,
});

const tokenCache = {
  async getToken(key: string) {
    try {
      return await SecureStore.getItemAsync(key);
    } catch {
      return null;
    }
  },
  async saveToken(key: string, value: string) {
    try {
      await SecureStore.setItemAsync(key, value);
    } catch {}
  },
  async clearToken(key: string) {
    try {
      await SecureStore.deleteItemAsync(key);
    } catch {}
  },
};

function AuthGate() {
  const { isSignedIn, isLoaded, userId } = useAuth();
  const segments = useSegments();
  const router = useRouter();
  const { colors } = useTheme();

  // Keep RevenueCat user ID in sync with Clerk so webhooks can map RC → Supabase user
  useEffect(() => {
    if (!isLoaded) return;
    if (isSignedIn && userId) {
      Purchases.logIn(userId)
        .then(({ customerInfo }) => handleCustomerInfo(customerInfo))
        .catch((e) => console.warn('[RC] logIn failed:', e?.message ?? e));
    } else if (!isSignedIn) {
      resetPremium();
      clearEngagementCache();
      // Only log out a RevenueCat user that was actually logged in: calling logOut on an
      // anonymous user (every signed-out launch) makes RevenueCat log an error.
      Purchases.isAnonymous()
        .then((anonymous) => (anonymous ? undefined : Purchases.logOut()))
        .catch(() => {});
    }
  }, [isSignedIn, isLoaded, userId]);

  // Mirror RevenueCat subscription changes into the app in real time, so a purchase or
  // cancellation updates the UI within the same session. The database flag
  // (profiles.is_subscribed) is written only by the RevenueCat webhook: the client must
  // not be able to grant itself Premium.
  useEffect(() => {
    if (!isSignedIn || !userId) return;
    refreshPremium();
    const listener = (info: CustomerInfo) => handleCustomerInfo(info);
    Purchases.addCustomerInfoUpdateListener(listener);
    return () => { Purchases.removeCustomerInfoUpdateListener(listener); };
  }, [isSignedIn, userId]);

  // Tapping a notification opens the screen it points to.
  useEffect(() => {
    const sub = Notifications.addNotificationResponseReceivedListener((resp) => {
      const url = resp.notification.request.content.data?.url;
      if (typeof url === 'string' && isSignedIn) router.push(url as any);
    });
    return () => sub.remove();
  }, [isSignedIn]);

  useEffect(() => {
    if (!isLoaded) return;
    const inAuthGroup = segments[0] === '(auth)';
    if (!isSignedIn && !inAuthGroup) {
      router.replace('/(auth)/welcome');
    } else if (isSignedIn && inAuthGroup) {
      router.replace('/(tabs)');
    }
  }, [isSignedIn, isLoaded, segments]);

  return (
    <Stack
      screenOptions={{
        headerShown: false,
        gestureEnabled: true,
        animation: 'slide_from_right',
        contentStyle: { backgroundColor: colors.bg },
      }}
    >
      {/* Full-screen player slides up from the briefing and swipes down to close. */}
      <Stack.Screen name="briefing-player" options={{ presentation: 'fullScreenModal', animation: 'slide_from_bottom', gestureDirection: 'vertical' }} />
    </Stack>
  );
}

function ThemedRoot() {
  const { colors, themeLoaded } = useTheme();
  const [showSplash, setShowSplash] = useState(false);
  // Headline font. Fonts ship inside the app bundle, so this resolves in a few ms; the
  // app waits for it (or an error) so headlines never flash in the fallback font.
  const [fontsLoaded, fontError] = useFonts({
    Newsreader_500Medium,
    Newsreader_600SemiBold,
    Newsreader_700Bold,
    Newsreader_500Medium_Italic,
    HiveMindWordmark: require('../assets/fonts/Fraunces-SoftBlack.ttf'),
  });
  const fontsReady = fontsLoaded || !!fontError;
  const splashTriggered = useRef(false);

  // Wait for theme to load from AsyncStorage before mounting splash
  // so we always show the correct background colour without a flash.
  useEffect(() => {
    // Wait for fonts too, so the wordmark never animates in the fallback font.
    if (!themeLoaded || !fontsReady || splashTriggered.current) return;
    splashTriggered.current = true;
    setShowSplash(true);
  }, [themeLoaded, fontsReady]);

  return (
    <GestureHandlerRootView style={{ flex: 1, backgroundColor: colors.bg }}>
      <SafeAreaProvider>
        <ClerkProvider
          publishableKey={process.env.EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY!}
          tokenCache={tokenCache}
        >
          {fontsReady && <AuthGate />}
        </ClerkProvider>
      </SafeAreaProvider>

      {/* Splash renders on top of everything, unmounts after animation */}
      {showSplash && (
        <SplashScreen onFinish={() => setShowSplash(false)} />
      )}
    </GestureHandlerRootView>
  );
}

export default function RootLayout() {
  return (
    <ThemeProvider>
      <ThemedRoot />
    </ThemeProvider>
  );
}
