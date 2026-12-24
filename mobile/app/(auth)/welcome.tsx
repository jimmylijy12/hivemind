import React from 'react';
import { Image, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Animated, { FadeInDown, FadeIn } from 'react-native-reanimated';
import { fonts, radius, space, type } from '../../constants/design';
import { BRAND, useTheme } from '../../theme';
import PressableScale from '../../components/ui/PressableScale';
import StoryStack from '../../components/onboarding/StoryStack';

/**
 * First screen for anyone signed out. It shows the product (today's real stories and
 * Ideas) instead of a feature list, then one clear call to action.
 */
export default function WelcomeScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { colors } = useTheme();

  return (
    <View style={[styles.container, { backgroundColor: colors.bg, paddingTop: insets.top + space.xs, paddingBottom: insets.bottom + space.md }]}>
      <View style={styles.brandRow}>
        <Image source={require('../../assets/mascot-happy.png')} style={styles.mascot} resizeMode="contain" />
        <Text style={[styles.wordmark, { color: colors.brand }]}>HiveMind</Text>
      </View>

      <StoryStack />

      <Animated.View entering={FadeInDown.delay(150).duration(450)} style={styles.copy}>
        <Text style={[type.display, styles.title, { color: colors.text }]} accessibilityRole="header">
          Tech news in 60 seconds. Ideas that stick.
        </Text>
        <Text style={[type.bodySm, { color: colors.muted }]}>
          Today's AI and tech stories, plus short reads on tech history, how things work and the companies behind them.
        </Text>
      </Animated.View>

      <Animated.View entering={FadeIn.delay(350).duration(400)}>
        <PressableScale
          haptic
          onPress={() => router.push('/(auth)/topics')}
          style={[styles.cta, { backgroundColor: BRAND.honey }]}
          accessibilityRole="button"
        >
          <Text style={[styles.ctaText, { color: BRAND.onHoney }]}>Get started</Text>
        </PressableScale>
        <PressableScale onPress={() => router.push('/(auth)/sign-in')} hitSlop={8} style={styles.signIn} accessibilityRole="button">
          <Text style={[type.callout, { color: colors.muted }]}>
            I already have an account
          </Text>
        </PressableScale>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, paddingHorizontal: space.lg },
  brandRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, paddingVertical: space.xs },
  mascot: { width: 34, height: 34 },
  wordmark: { fontFamily: fonts.wordmark, fontSize: 24, letterSpacing: -0.4 },
  copy: { marginTop: space.xl, marginBottom: space.lg, gap: space.xs },
  title: { fontSize: 32, lineHeight: 37 },
  cta: { borderRadius: radius.pill, paddingVertical: 17, alignItems: 'center' },
  ctaText: { fontSize: 17, fontWeight: '800' },
  signIn: { alignSelf: 'center', paddingTop: space.md, paddingBottom: space.xxs },
});
