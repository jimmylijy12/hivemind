import React, { ReactNode, useEffect } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { ChevronLeft } from 'lucide-react-native';
import { radius, space, type } from '../../constants/design';
import { BRAND, useTheme } from '../../theme';
import PressableScale from '../ui/PressableScale';

/**
 * Shared layout for onboarding steps: back button, progress bar, serif title, scrolling
 * content and a pinned primary button (with an optional secondary "Skip" link).
 */
export default function OnboardingShell({
  step, total, title, subtitle, children, cta, onCta, ctaDisabled, loading,
  secondary, onSecondary, back = true, scroll = true, error,
}: {
  step?: number; total?: number; title: string; subtitle?: string; children: ReactNode;
  cta: string; onCta: () => void; ctaDisabled?: boolean; loading?: boolean;
  secondary?: string; onSecondary?: () => void; back?: boolean; scroll?: boolean; error?: string;
}) {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { colors } = useTheme();
  const canBack = back && router.canGoBack();
  const pct = step && total ? step / total : 0;
  // Start from the previous step's width so the bar visibly grows on each screen.
  const prev = step && total ? (step - 1) / total : 0;
  const progress = useSharedValue(prev);
  useEffect(() => { progress.value = withTiming(pct, { duration: 450 }); }, [pct]);
  const barStyle = useAnimatedStyle(() => ({ transform: [{ scaleX: progress.value }] }));

  const header = (
    <>
      <Text style={[type.display, { color: colors.text }]} accessibilityRole="header">{title}</Text>
      {subtitle ? <Text style={[type.bodySm, styles.subtitle, { color: colors.muted }]}>{subtitle}</Text> : null}
    </>
  );

  return (
    <View style={[styles.container, { backgroundColor: colors.bg, paddingTop: insets.top }]}>
      <View style={styles.topRow}>
        {canBack ? (
          <PressableScale onPress={() => router.back()} hitSlop={10} accessibilityRole="button" accessibilityLabel="Back" style={styles.back}>
            <ChevronLeft size={24} color={colors.text} />
          </PressableScale>
        ) : <View style={styles.back} />}
        {total ? (
          <View
            style={[styles.track, { backgroundColor: colors.border }]}
            accessibilityRole="progressbar"
            accessibilityLabel={`Step ${step} of ${total}`}
          >
            <Animated.View style={[styles.fill, barStyle]} />
          </View>
        ) : <View style={{ flex: 1 }} />}
        <View style={styles.back} />
      </View>

      {scroll ? (
        <ScrollView style={{ flex: 1 }} contentContainerStyle={styles.content} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
          {header}
          <View style={styles.body}>{children}</View>
        </ScrollView>
      ) : (
        <View style={[styles.content, { flex: 1 }]}>
          {header}
          <View style={[styles.body, { flex: 1 }]}>{children}</View>
        </View>
      )}

      <View style={[styles.footer, { paddingBottom: insets.bottom + space.md }]}>
        {error ? <Text style={styles.error}>{error}</Text> : null}
        <PressableScale
          haptic
          onPress={onCta}
          disabled={ctaDisabled || loading}
          style={[styles.cta, { backgroundColor: colors.text, opacity: ctaDisabled ? 0.35 : 1 }]}
          accessibilityRole="button"
          accessibilityState={{ disabled: !!ctaDisabled || !!loading }}
        >
          {loading ? <ActivityIndicator color={colors.bg} /> : <Text style={[styles.ctaText, { color: colors.bg }]}>{cta}</Text>}
        </PressableScale>
        {secondary ? (
          <PressableScale onPress={onSecondary} hitSlop={8} style={styles.secondary} accessibilityRole="button">
            <Text style={[type.callout, { color: colors.muted }]}>{secondary}</Text>
          </PressableScale>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  topRow: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: space.sm, paddingTop: space.xs, gap: space.sm },
  back: { width: 32, height: 32, alignItems: 'center', justifyContent: 'center' },
  track: { flex: 1, height: 4, borderRadius: radius.pill, overflow: 'hidden' },
  fill: { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, backgroundColor: BRAND.honey, transformOrigin: 'left' },
  content: { paddingHorizontal: space.lg, paddingTop: space.xl, paddingBottom: space.xl },
  subtitle: { marginTop: space.xs },
  body: { marginTop: space.xl },
  footer: { paddingHorizontal: space.lg, paddingTop: space.sm },
  error: { color: '#EF4444', fontSize: 14, textAlign: 'center', marginBottom: space.sm },
  cta: { borderRadius: radius.pill, paddingVertical: 17, alignItems: 'center' },
  ctaText: { fontSize: 16, fontWeight: '800' },
  secondary: { alignSelf: 'center', paddingTop: space.md, paddingBottom: space.xxs },
});
