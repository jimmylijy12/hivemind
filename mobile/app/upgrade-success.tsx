import React, { useEffect, useRef } from 'react';
import { type } from '../constants/design';
import { View, Text, StyleSheet, Animated, TouchableOpacity } from 'react-native';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import { Check } from 'lucide-react-native';
import { useTheme, ACCENT_GRADIENT } from '../theme';
import * as Haptics from 'expo-haptics';

export default function UpgradeSuccessScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { colors, isDark } = useTheme();

  const scale = useRef(new Animated.Value(0)).current;
  const opacity = useRef(new Animated.Value(0)).current;
  const slideY = useRef(new Animated.Value(30)).current;

  useEffect(() => {
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);

    Animated.sequence([
      Animated.delay(100),
      Animated.parallel([
        Animated.spring(scale, { toValue: 1, tension: 80, friction: 8, useNativeDriver: true }),
        Animated.timing(opacity, { toValue: 1, duration: 400, useNativeDriver: true }),
        Animated.spring(slideY, { toValue: 0, tension: 80, friction: 9, useNativeDriver: true }),
      ]),
    ]).start();
  }, []);

  const bg = isDark ? '#0D0D0D' : '#F5F3F0';
  const textColor = isDark ? '#FFFFFF' : '#000000';
  const mutedColor = isDark ? 'rgba(255,255,255,0.45)' : 'rgba(0,0,0,0.42)';

  return (
    <View style={[styles.container, { backgroundColor: bg, paddingTop: insets.top, paddingBottom: insets.bottom }]}>
      <Animated.View style={[styles.content, { opacity, transform: [{ translateY: slideY }] }]}>

        {/* Animated check circle */}
        <Animated.View style={[styles.iconWrap, { transform: [{ scale }] }]}>
          <LinearGradient
            colors={ACCENT_GRADIENT}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            style={styles.iconGradient}
          >
            <Check size={44} color="#1C1405" strokeWidth={3} />
          </LinearGradient>
        </Animated.View>

        <Text style={[styles.title, { color: textColor }]}>Welcome to HiveMind Premium!</Text>
        <Text style={[styles.subtitle, { color: mutedColor }]}>
          No daily limit, no promo cards, 50 Ask questions a day and your choice of narrator. Thanks for supporting HiveMind.
        </Text>

        {/* Perks list */}
        <View style={styles.perks}>
          {[
            'Unlimited daily cards',
            'No promo cards',
            '50 questions a day with Ask',
            'Choose your briefing narrator',
            'Supporting an independent news app',
          ].map((perk) => (
            <View key={perk} style={styles.perkRow}>
              <LinearGradient
                colors={ACCENT_GRADIENT}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 0 }}
                style={styles.perkDot}
              />
              <Text style={[styles.perkText, { color: textColor }]}>{perk}</Text>
            </View>
          ))}
        </View>
      </Animated.View>

      {/* CTA */}
      <Animated.View style={[styles.ctaWrap, { opacity }]}>
        <TouchableOpacity
          activeOpacity={0.85}
          onPress={() => {
            Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
            router.replace('/(tabs)');
          }}
          style={styles.ctaBtn}
        >
          <LinearGradient
            colors={ACCENT_GRADIENT}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 0 }}
            style={styles.ctaGradient}
          >
            <Text style={styles.ctaBtnText}>Start Reading</Text>
          </LinearGradient>
        </TouchableOpacity>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    justifyContent: 'space-between',
  },
  content: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 32,
    gap: 20,
  },
  iconWrap: {
    marginBottom: 8,
  },
  iconGradient: {
    width: 100,
    height: 100,
    borderRadius: 50,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: {
    ...type.display,
    textAlign: 'center',
  },
  subtitle: {
    fontSize: 15,
    textAlign: 'center',
    lineHeight: 22,
    marginHorizontal: 8,
  },
  // A left-aligned list, centred as a block, so the bullets line up.
  perks: {
    marginTop: 8,
    gap: 12,
    alignSelf: 'center',
    alignItems: 'flex-start',
  },
  perkRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  perkDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  perkText: {
    fontSize: 15,
    fontWeight: '500',
  },
  ctaWrap: {
    paddingHorizontal: 24,
    paddingBottom: 16,
  },
  ctaBtn: {
    borderRadius: 14,
    overflow: 'hidden',
  },
  ctaGradient: {
    paddingVertical: 16,
    alignItems: 'center',
  },
  ctaBtnText: {
    color: '#1C1405',
    fontSize: 17,
    fontWeight: '700',
    letterSpacing: 0.2,
  },
});
