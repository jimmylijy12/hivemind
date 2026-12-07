import React, { useEffect, useState } from 'react';
import { Text, View, Modal, StyleSheet, Pressable, Alert, ActivityIndicator } from 'react-native';
import { Image } from 'expo-image';
import Purchases from 'react-native-purchases';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Infinity as InfinityIcon, EyeOff, Sparkles } from 'lucide-react-native';
import { BRAND, useTheme } from '../theme';
import { radius, space, type } from '../constants/design';
import { FREE_DAILY_LIMIT } from '../services/dailyLimit';
import GradientButton from './GradientButton';
import PressableScale from './ui/PressableScale';

const MASCOT = require('../assets/mascot.png');

interface Props {
  open: boolean;
  onDismiss: () => void;
  onSubscribed?: () => void;
}

const BENEFITS = [
  { Icon: InfinityIcon, text: 'Unlimited stories and predictions' },
  { Icon: EyeOff, text: 'No promo cards' },
  { Icon: Sparkles, text: 'Support an independent news app' },
];

/**
 * Daily-limit gate. It doesn't sell anything itself: "See Premium" opens the upgrade
 * screen, which carries the price, renewal terms, Terms/Privacy links and the purchase
 * (App Store Guideline 3.1.2). So this sheet stays short: why you're here, what Premium
 * adds, the price, and a way out.
 */
export default function PaywallModal({ open, onDismiss, onSubscribed }: Props) {
  const { colors, isDark } = useTheme();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const [restoring, setRestoring] = useState(false);
  const [price, setPrice] = useState<string | null>(null);

  useEffect(() => {
    Purchases.getOfferings()
      .then((o) => {
        const monthly = o.current?.monthly;
        if (monthly) setPrice(monthly.product.priceString);
      })
      .catch(() => {});
  }, []);

  const handleUpgrade = () => {
    onDismiss();
    router.push('/upgrade');
  };

  const handleRestore = async () => {
    setRestoring(true);
    try {
      const info = await Purchases.restorePurchases();
      if (info.entitlements.active['premium']) {
        Alert.alert('Restored', 'Your subscription is active again.');
        onSubscribed?.();
        onDismiss();
      } else {
        Alert.alert('Nothing to restore', 'No active subscription was found for this account.');
      }
    } catch (e: any) {
      Alert.alert('Restore failed', e.message ?? 'Something went wrong.');
    } finally {
      setRestoring(false);
    }
  };

  const muted = colors.muted;

  return (
    <>
      {/* Pre-decode the mascot so the sheet opens without a pop-in. */}
      <View style={styles.prewarm} pointerEvents="none">
        <Image source={MASCOT} style={{ width: 1, height: 1 }} contentFit="contain" cachePolicy="memory" />
      </View>
      <Modal visible={open} transparent animationType="slide" onRequestClose={onDismiss}>
        <View style={styles.backdrop}>
          <Pressable style={StyleSheet.absoluteFill} onPress={onDismiss} accessibilityLabel="Close" />
          <View style={[styles.sheet, { backgroundColor: colors.card, paddingBottom: insets.bottom + space.md }]}>
            <View style={styles.handle} />
            <Image source={MASCOT} style={styles.mascot} contentFit="contain" cachePolicy="memory" />
            <Text style={[type.title, styles.center, { color: colors.text }]}>
              That’s your {FREE_DAILY_LIMIT} for today
            </Text>
            <Text style={[type.bodySm, styles.center, { color: muted }]}>
              New stories unlock tomorrow, or keep going with Premium.
            </Text>

            <View style={[styles.benefits, { backgroundColor: isDark ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.035)' }]}>
              {BENEFITS.map(({ Icon, text }) => (
                <View key={text} style={styles.benefit}>
                  <Icon size={18} color={colors.text} strokeWidth={2} />
                  <Text style={[type.callout, { color: colors.text, fontWeight: '500' }]}>{text}</Text>
                </View>
              ))}
            </View>

            <GradientButton onPress={handleUpgrade} disabled={restoring} style={styles.cta}>
              <Text style={styles.ctaText}>{price ? `See Premium · ${price}/month` : 'See Premium'}</Text>
            </GradientButton>

            <View style={styles.secondaryRow}>
              <PressableScale onPress={onDismiss} disabled={restoring} style={styles.secondaryBtn} accessibilityRole="button">
                <Text style={[type.label, { color: muted }]}>Not now</Text>
              </PressableScale>
              <Text style={[type.label, { color: muted }]}>·</Text>
              <PressableScale onPress={handleRestore} disabled={restoring} style={styles.secondaryBtn} accessibilityRole="button">
                {restoring
                  ? <ActivityIndicator size="small" color={muted} />
                  : <Text style={[type.label, { color: muted }]}>Restore purchase</Text>}
              </PressableScale>
            </View>
          </View>
        </View>
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.55)', justifyContent: 'flex-end' },
  sheet: {
    borderTopLeftRadius: radius.xxl,
    borderTopRightRadius: radius.xxl,
    paddingHorizontal: space.xl,
    paddingTop: space.sm,
    alignItems: 'center',
    gap: space.sm,
  },
  handle: { width: 36, height: 5, borderRadius: 3, backgroundColor: 'rgba(128,128,128,0.35)', marginBottom: space.xs },
  prewarm: { position: 'absolute', width: 0, height: 0, overflow: 'hidden' },
  mascot: { width: 84, height: 84 },
  center: { textAlign: 'center' },
  benefits: { alignSelf: 'stretch', borderRadius: radius.lg, padding: space.md, gap: space.sm, marginTop: space.xs },
  benefit: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  cta: { borderRadius: radius.pill, paddingVertical: 16, marginTop: space.xs },
  ctaText: { color: BRAND.onHoney, fontSize: 16, fontWeight: '700' },
  secondaryRow: { flexDirection: 'row', alignItems: 'center', gap: space.xs },
  secondaryBtn: { minHeight: 44, justifyContent: 'center', paddingHorizontal: space.xs },
});
