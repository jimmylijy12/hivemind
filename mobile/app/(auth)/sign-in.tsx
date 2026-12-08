import React, { useState } from 'react';
import { Text, View, TextInput, TouchableOpacity, StyleSheet, ActivityIndicator, KeyboardAvoidingView, Platform, ScrollView, Image } from 'react-native';
import { useSignIn, useSSO, useSignInWithApple } from '@clerk/clerk-expo';
import { useRouter, Link } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as WebBrowser from 'expo-web-browser';
import * as Linking from 'expo-linking';
import * as AppleAuthentication from 'expo-apple-authentication';
import { ChevronLeft } from 'lucide-react-native';
import { useTheme } from '../../theme';
import { fonts, type } from '../../constants/design';

WebBrowser.maybeCompleteAuthSession();

export default function SignInScreen() {
  const { signIn, setActive, isLoaded } = useSignIn();
  const { startAppleAuthenticationFlow } = useSignInWithApple();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { colors } = useTheme();
  const { startSSOFlow } = useSSO();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [googleLoading, setGoogleLoading] = useState(false);
  const [appleLoading, setAppleLoading] = useState(false);

  const handleSignIn = async () => {
    if (!isLoaded) return;
    setLoading(true);
    setError('');
    try {
      const result = await signIn.create({ identifier: email, password });
      if (result.status === 'complete') {
        await setActive({ session: result.createdSessionId });
        router.replace('/(tabs)');
      } else {
        setError(`Sign in incomplete: ${result.status}`);
      }
    } catch (err: any) {
      const msg = err.errors?.[0]?.message ?? err.message ?? JSON.stringify(err);
      setError(msg || 'Sign in failed. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  const handleGoogleSignIn = async () => {
    setGoogleLoading(true);
    try {
      const { createdSessionId, setActive: setActiveSSO } = await startSSOFlow({
        strategy: 'oauth_google',
        redirectUrl: Linking.createURL('/'),
      });
      if (createdSessionId) {
        await setActiveSSO!({ session: createdSessionId });
        router.replace('/(tabs)');
      }
    } catch (err: any) {
      if (__DEV__) console.warn('Google SSO error:', err?.errors?.[0]?.message ?? err?.message);
      setError(err.errors?.[0]?.message ?? err.message ?? 'Google sign in failed.');
    } finally {
      setGoogleLoading(false);
    }
  };

  const handleAppleSignIn = async () => {
    setAppleLoading(true);
    try {
      const { createdSessionId, setActive: setActiveApple } = await startAppleAuthenticationFlow();
      if (createdSessionId) {
        await setActiveApple!({ session: createdSessionId });
        router.replace('/(tabs)');
      }
    } catch (err: any) {
      if (err.code === 'ERR_REQUEST_CANCELED') return;
      setError(err.errors?.[0]?.message ?? err.message ?? 'Apple sign in failed.');
    } finally {
      setAppleLoading(false);
    }
  };

  return (
    <KeyboardAvoidingView
      style={{ flex: 1, backgroundColor: colors.bg }}
      behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
    >
      <ScrollView
        contentContainerStyle={[
          styles.container,
          { paddingTop: insets.top + (router.canGoBack() ? 8 : 32), paddingBottom: insets.bottom + 24 },
        ]}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        {router.canGoBack() && (
          <TouchableOpacity onPress={() => router.back()} hitSlop={10} style={styles.navBack} accessibilityRole="button" accessibilityLabel="Back">
            <ChevronLeft size={24} color={colors.text} />
          </TouchableOpacity>
        )}
        {/* Wordmark */}
        <Text style={[styles.wordmark, { color: colors.brand }]}>HiveMind</Text>

        {/* Header */}
        <View style={styles.headerWrap}>
          <Text style={[styles.pageTitle, { color: colors.text }]}>Welcome back</Text>
          <Text style={[styles.pageSubtitle, { color: colors.muted }]}>
            Sign in to your account
          </Text>
        </View>

        <View style={styles.form}>
          <TextInput
            style={[styles.input, { backgroundColor: colors.card, borderColor: colors.border, color: colors.text }]}
            placeholder="Email"
            placeholderTextColor={colors.muted}
            value={email}
            onChangeText={setEmail}
            keyboardType="email-address"
            autoCapitalize="none"
            autoComplete="email"
          />
          <TextInput
            style={[styles.input, { backgroundColor: colors.card, borderColor: colors.border, color: colors.text }]}
            placeholder="Password"
            placeholderTextColor={colors.muted}
            value={password}
            onChangeText={setPassword}
            secureTextEntry
            autoComplete="password"
          />

          {error ? <Text style={styles.errorText}>{error}</Text> : null}

          <TouchableOpacity
            style={[styles.primaryBtn, { backgroundColor: colors.accent, opacity: loading || !isLoaded || !email || !password ? 0.45 : 1 }]}
            onPress={handleSignIn}
            disabled={loading || !isLoaded || !email || !password}
            activeOpacity={0.8}
          >
            {loading || !isLoaded ? (
              <ActivityIndicator color={colors.bg} />
            ) : (
              <Text style={[styles.primaryBtnText, { color: colors.bg }]}>Sign In</Text>
            )}
          </TouchableOpacity>

          <View style={styles.dividerRow}>
            <View style={[styles.dividerLine, { backgroundColor: colors.border }]} />
            <Text style={[styles.dividerText, { color: colors.muted }]}>or</Text>
            <View style={[styles.dividerLine, { backgroundColor: colors.border }]} />
          </View>

          <TouchableOpacity
            style={[styles.oauthBtn, { backgroundColor: colors.card, borderColor: colors.border }]}
            onPress={handleGoogleSignIn}
            disabled={googleLoading}
            activeOpacity={0.8}
          >
            {googleLoading ? (
              <ActivityIndicator color={colors.text} />
            ) : (
              <View style={styles.oauthBtnInner}>
                <View style={styles.googleLogoWrap}>
                  <Image
                    source={require('../../assets/google-g.png')}
                    style={styles.googleLogo}
                    resizeMode="contain"
                  />
                </View>
                <Text style={[styles.oauthBtnText, { color: colors.text }]}>Continue with Google</Text>
              </View>
            )}
          </TouchableOpacity>

          {Platform.OS === 'ios' && (
            <AppleAuthentication.AppleAuthenticationButton
              buttonType={AppleAuthentication.AppleAuthenticationButtonType.CONTINUE}
              buttonStyle={AppleAuthentication.AppleAuthenticationButtonStyle.BLACK}
              cornerRadius={14}
              style={styles.appleBtn}
              onPress={handleAppleSignIn}
            />
          )}
        </View>

        <View style={styles.footer}>
          <Text style={[styles.footerText, { color: colors.muted }]}>New here? </Text>
          <Link href="/(auth)/topics" asChild>
            <TouchableOpacity>
              <Text style={[styles.footerLink, { color: colors.accent }]}>Get started</Text>
            </TouchableOpacity>
          </Link>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: {
    flexGrow: 1,
    paddingHorizontal: 24,
  },
  navBack: { alignSelf: 'flex-start', marginLeft: -4, marginBottom: 16, padding: 4 },
  wordmark: {
    fontFamily: fonts.wordmark,
    fontSize: 26,
    letterSpacing: -0.4,
    marginBottom: 40,
  },
  headerWrap: {
    marginBottom: 36,
  },
  pageTitle: {
    ...type.display,
    marginBottom: 6,
  },
  pageSubtitle: {
    fontSize: 14,
    lineHeight: 20,
  },
  form: {
    gap: 14,
  },
  input: {
    borderWidth: 1,
    borderRadius: 14,
    paddingHorizontal: 16,
    paddingVertical: 15,
    fontSize: 15,
  },
  errorText: {
    color: '#EF4444',
    fontSize: 13,
    textAlign: 'center',
  },
  primaryBtn: {
    borderRadius: 14,
    paddingVertical: 16,
    alignItems: 'center',
  },
  primaryBtnText: {
    fontSize: 16,
    fontWeight: '800',
  },
  dividerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginVertical: 2,
  },
  dividerLine: {
    flex: 1,
    height: StyleSheet.hairlineWidth,
  },
  dividerText: {
    fontSize: 13,
  },
  oauthBtn: {
    borderWidth: 1,
    borderRadius: 14,
    paddingVertical: 14,
    paddingHorizontal: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  oauthBtnInner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  googleLogoWrap: {
    width: 22,
    height: 22,
    borderRadius: 3,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  googleLogo: {
    width: 18,
    height: 18,
  },
  oauthBtnText: {
    fontSize: 15,
    fontWeight: '600',
  },
  appleBtn: {
    width: '100%',
    height: 50,
  },
  appleLogo: {
    fontSize: 18,
    color: '#FFFFFF',
    lineHeight: 22,
  },
  appleBtnText: {
    fontSize: 15,
    fontWeight: '600',
    color: '#FFFFFF',
  },
  footer: {
    flexDirection: 'row',
    justifyContent: 'center',
    marginTop: 36,
  },
  footerText: {
    fontSize: 14,
  },
  footerLink: {
    fontSize: 14,
    fontWeight: '700',
  },
});
