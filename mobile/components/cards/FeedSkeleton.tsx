import React, { useEffect, useRef } from 'react';
import { Animated, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '../../theme';

/** Placeholder shaped like a news card, shown while the feed loads. A layout that matches
 * what's coming feels faster than a centred spinner and avoids a jump when cards arrive. */
export default function FeedSkeleton({ height }: { height?: number }) {
  const { colors, isDark } = useTheme();
  const insets = useSafeAreaInsets();
  const pulse = useRef(new Animated.Value(0.55)).current;

  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, { toValue: 1, duration: 700, useNativeDriver: true }),
        Animated.timing(pulse, { toValue: 0.55, duration: 700, useNativeDriver: true }),
      ])
    );
    loop.start();
    return () => loop.stop();
  }, [pulse]);

  const block = isDark ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.07)';
  const bar = isDark ? 'rgba(255,255,255,0.12)' : 'rgba(0,0,0,0.09)';

  return (
    <View
      style={[styles.card, height ? { height } : { flex: 1 }, { backgroundColor: colors.bg }]}
      accessible
      accessibilityLabel="Loading stories"
      accessibilityRole="progressbar"
    >
      <Animated.View style={[styles.image, { backgroundColor: block, opacity: pulse }]} />
      <View style={[styles.panel, { backgroundColor: colors.bg, paddingBottom: insets.bottom + 66 }]}>
        <Animated.View style={{ opacity: pulse, gap: 12 }}>
          <View style={styles.metaRow}>
            <View style={[styles.chip, { backgroundColor: bar }]} />
            <View style={[styles.line, { width: 120, backgroundColor: bar }]} />
          </View>
          <View style={[styles.headline, { width: '92%', backgroundColor: bar }]} />
          <View style={[styles.headline, { width: '70%', backgroundColor: bar }]} />
          <View style={{ height: 6 }} />
          {['100%', '96%', '98%', '88%', '60%'].map((w, i) => (
            <View key={i} style={[styles.line, { width: w as any, backgroundColor: bar }]} />
          ))}
        </Animated.View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { overflow: 'hidden' },
  image: { position: 'absolute', top: 0, left: 0, right: 0, bottom: '52%' },
  panel: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    top: '45%',
    paddingHorizontal: 20,
    paddingTop: 20,
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
  },
  metaRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  chip: { width: 64, height: 20, borderRadius: 6 },
  headline: { height: 24, borderRadius: 6 },
  line: { height: 12, borderRadius: 4 },
});
