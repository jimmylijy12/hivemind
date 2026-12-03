import React, { useEffect, useRef, useState } from 'react';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { ClerkProvider, useAuth } from '@clerk/clerk-expo';
import * as SecureStore from 'expo-secure-store';
import { Stack, useRouter, useSegments } from 'expo-router';
import { ThemeProvider, useTheme } from '../theme';
import SplashScreen from '../components/SplashScreen';
import * as WebBrowser from 'expo-web-browser';
import Purchases, { CustomerInfo } from 'react-native-purchases';
import { Platform } from 'react-native';
import { db } from '../services/supabase';

WebBrowser.maybeCompleteAuthSession();

// Initialise RevenueCat once at startup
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
  const { isSignedIn, isLoaded, userId, getToken } = useAuth();
  const segments = useSegments();
  const router = useRouter();
  const { colors } = useTheme();

  // Keep RevenueCat user ID in sync with Clerk so webhooks can map RC → Supabase user
  useEffect(() => {
    if (!isLoaded) return;
    if (isSignedIn && userId) {
      Purchases.logIn(userId)
        .then(({ customerInfo }) => {
          console.log('[RC] logIn ok, appUserID:', customerInfo.originalAppUserId);
        })
        .catch((e) => console.warn('[RC] logIn failed:', e?.message ?? e));
    } else if (!isSignedIn) {
      Purchases.logOut().catch((e) => console.warn('[RC] logOut failed:', e?.message ?? e));
    }
  }, [isSignedIn, isLoaded, userId]);

  // Mirror RC subscription changes to Supabase in real-time so cancellation
  // reverts the UI within the same session (no restart required)
  useEffect(() => {
    if (!isSignedIn || !userId) return;
    const listener = (info: CustomerInfo) => {
      const isPremium = !!info.entitlements.active['premium'];
      (async () => {
        try {
          const token = await getToken({ template: 'supabase' });
          await db(token).from('profiles')
            .upsert({ user_id: userId, is_subscribed: isPremium }, { onConflict: 'user_id' });
        } catch {}
      })();
    };
    Purchases.addCustomerInfoUpdateListener(listener);
    return () => { Purchases.removeCustomerInfoUpdateListener(listener); };
  }, [isSignedIn, userId]);

  useEffect(() => {
    if (!isLoaded) return;
    const inAuthGroup = segments[0] === '(auth)';
    if (!isSignedIn && !inAuthGroup) {
      router.replace('/(auth)/sign-in');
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
    />
  );
}

function ThemedRoot() {
  const { colors, themeLoaded } = useTheme();
  const [showSplash, setShowSplash] = useState(false);
  const splashTriggered = useRef(false);

  // Wait for theme to load from AsyncStorage before mounting splash
  // so we always show the correct background colour without a flash.
  useEffect(() => {
    if (!themeLoaded || splashTriggered.current) return;
    splashTriggered.current = true;
    setShowSplash(true);
  }, [themeLoaded]);

  return (
    <GestureHandlerRootView style={{ flex: 1, backgroundColor: colors.bg }}>
      <SafeAreaProvider>
        <ClerkProvider
          publishableKey={process.env.EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY!}
          tokenCache={tokenCache}
        >
          <AuthGate />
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
