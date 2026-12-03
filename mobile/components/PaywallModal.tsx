import React, { useState, useEffect } from 'react';
import { Text, View, Modal, TouchableOpacity, StyleSheet, Pressable, Alert, ActivityIndicator, Linking, Platform  } from 'react-native';
import { Image } from 'expo-image';
import Purchases from 'react-native-purchases';
import { useRouter } from 'expo-router';
import { useTheme } from '../theme';
import GradientButton from './GradientButton';

const MASCOT = require('../assets/mascot.png');

interface Props {
  open: boolean;
  onDismiss: () => void;
  onSubscribed?: () => void;
}

export default function PaywallModal({ open, onDismiss, onSubscribed }: Props) {
  const { colors } = useTheme();
  const router = useRouter();
  const [restoring, setRestoring] = useState(false);
  const [priceString, setPriceString] = useState('$5 / month');

  const store = Platform.OS === 'ios'
    ? { account: 'Apple Account', settings: 'App Store account settings' }
    : { account: 'Google Play account', settings: 'Google Play account settings' };
  const renewalDisclosure = `Payment will be charged to your ${store.account} at confirmation of purchase. The subscription automatically renews unless it is cancelled at least 24 hours before the end of the current period. Your account will be charged for renewal within 24 hours prior to the end of the current period. You can manage and cancel subscriptions in your ${store.settings}.`;

  useEffect(() => {
    Purchases.getOfferings().then(offerings => {
      const monthly = offerings.current?.monthly;
      if (monthly) setPriceString(`${monthly.product.priceString} / month`);
    }).catch(() => {});
  }, []);

  const handleUpgrade = () => {
    onDismiss();
    router.push('/upgrade');
  };

  const handleRestore = async () => {
    setRestoring(true);
    try {
      const customerInfo = await Purchases.restorePurchases();
      if (customerInfo.entitlements.active['premium']) {
        Alert.alert('Restored!', 'Your subscription has been restored.');
        onSubscribed?.();
        onDismiss();
      } else {
        Alert.alert('Nothing to restore', 'No active subscription found for this account.');
      }
    } catch (e: any) {
      Alert.alert('Restore failed', e.message ?? 'Something went wrong.');
    } finally {
      setRestoring(false);
    }
  };

  return (
    <>
      {/* Rendered at parent-mount time (before modal opens) so mascot is pre-decoded */}
      <View style={styles.prewarm} pointerEvents="none">
        <Image source={MASCOT} style={{ width: 1, height: 1 }} contentFit="contain" cachePolicy="memory" />
      </View>
    <Modal
      visible={open}
      transparent
      animationType="slide"
      onRequestClose={onDismiss}
    >
      <View style={styles.backdrop}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onDismiss} />
        <View
          style={[
            styles.sheet,
            { backgroundColor: colors.card, borderColor: colors.border },
          ]}
        >
          <Image source={MASCOT} style={styles.mascot} contentFit="contain" cachePolicy="memory" />
          <Text style={[styles.title, { color: colors.text }]}>
            You've hit your daily limit
          </Text>
          <Text style={[styles.subtitle, { color: colors.muted }]}>
            Upgrade to HiveMind Premium for unlimited access
          </Text>

          <View style={[styles.pricePill, { borderColor: colors.accent }]}>
            <Text style={[styles.priceText, { color: colors.accent }]}>{priceString}</Text>
          </View>
          <GradientButton onPress={handleUpgrade} disabled={restoring} style={styles.upgradeBtn}>
            <Text style={styles.upgradeBtnText}>Upgrade Now</Text>
          </GradientButton>
          <TouchableOpacity style={styles.dismissBtn} onPress={onDismiss} disabled={restoring}>
            <Text style={[styles.dismissText, { color: colors.muted }]}>
              Come back tomorrow
            </Text>
          </TouchableOpacity>
          <TouchableOpacity style={styles.restoreBtn} onPress={handleRestore} disabled={restoring}>
            {restoring
              ? <ActivityIndicator size="small" color={colors.muted} />
              : <Text style={[styles.restoreText, { color: colors.muted }]}>Restore purchases</Text>
            }
          </TouchableOpacity>
          <Text style={[styles.renewalText, { color: colors.muted }]}>
            {renewalDisclosure}
          </Text>
          <View style={styles.legalRow}>
            <TouchableOpacity onPress={() => Linking.openURL('https://www.hivemindnews.xyz/privacy')} activeOpacity={0.7}>
              <Text style={[styles.legalText, { color: colors.muted }]}>Privacy Policy</Text>
            </TouchableOpacity>
            <Text style={[styles.legalText, { color: colors.muted }]}>·</Text>
            <TouchableOpacity onPress={() => Linking.openURL('https://www.hivemindnews.xyz/terms')} activeOpacity={0.7}>
              <Text style={[styles.legalText, { color: colors.muted }]}>Terms of Use</Text>
            </TouchableOpacity>
          </View>
        </View>
      </View>
    </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.70)',
    justifyContent: 'flex-end',
    alignItems: 'center',
  },
  sheet: {
    width: '100%',
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    borderWidth: 1,
    paddingHorizontal: 28,
    paddingTop: 32,
    paddingBottom: 48,
    alignItems: 'center',
  },
  prewarm: {
    position: 'absolute',
    width: 0,
    height: 0,
    overflow: 'hidden',
  },
  mascot: {
    width: 110,
    height: 110,
    marginBottom: 12,
  },
  title: {
    fontSize: 22,
    fontWeight: '900',
    textAlign: 'center',
    marginBottom: 12,
  },
  subtitle: {
    fontSize: 15,
    textAlign: 'center',
    marginBottom: 24,
    lineHeight: 22,
  },
  pricePill: {
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 24,
    paddingVertical: 10,
    marginBottom: 24,
  },
  priceText: {
    fontSize: 18,
    fontWeight: '700',
  },
  upgradeBtn: {
    width: '100%',
    borderRadius: 12,
    paddingVertical: 16,
    marginBottom: 16,
  },
  upgradeBtnText: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '700',
  },
  dismissBtn: {
    paddingVertical: 8,
  },
  dismissText: {
    fontSize: 14,
  },
  restoreBtn: {
    paddingVertical: 6,
    marginTop: 4,
  },
  restoreText: {
    fontSize: 12,
  },
  renewalText: {
    fontSize: 10,
    textAlign: 'center',
    lineHeight: 14,
    marginTop: 12,
    paddingHorizontal: 8,
  },
  legalRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 8,
  },
  legalText: {
    fontSize: 11,
    fontWeight: '500',
  },
});
