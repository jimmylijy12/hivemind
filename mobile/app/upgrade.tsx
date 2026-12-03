import React, { useState, useEffect } from 'react';
import { Text, View, Image, TouchableOpacity, ScrollView, StyleSheet, Alert, ActivityIndicator, Linking, Platform } from 'react-native';
import { useRouter, useLocalSearchParams } from 'expo-router';
import Purchases from 'react-native-purchases';
import GradientButton from '../components/GradientButton';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ChevronLeft, Check } from 'lucide-react-native';
import { useTheme } from '../theme';

const FEATURES = [
  {
    image: require('../assets/ad-block.png'),
    title: 'No ads',
    desc: 'Browse without sponsored cards interrupting your feed',
  },
  {
    image: require('../assets/infinity.png'),
    title: 'Unlimited scrolling',
    desc: 'Read as many cards as you want, every single day',
  },
  {
    image: require('../assets/democracy.png'),
    title: 'Unlimited voting',
    desc: 'Vote on every prediction you see, no daily cap',
  },
  {
    image: require('../assets/user.png'),
    title: 'Personalised feed',
    desc: 'More personalised posts based on what you engage with',
  },
];

export default function UpgradeScreen() {
  const router = useRouter();
  const { fromOnboarding } = useLocalSearchParams<{ fromOnboarding?: string }>();
  const isFromOnboarding = fromOnboarding === 'true';
  const insets = useSafeAreaInsets();
  const { isDark } = useTheme();

  const handleSkip = () => {
    if (isFromOnboarding) router.replace('/(tabs)');
    else router.back();
  };

  const bg = isDark ? '#0D0D0D' : '#F5F3F0';
  const primaryText = isDark ? '#FFFFFF' : '#000000';
  const mutedText = isDark ? 'rgba(255,255,255,0.45)' : 'rgba(0,0,0,0.42)';
  const featureCardBg = isDark ? 'rgba(255,255,255,0.05)' : '#FFFFFF';
  const featureCardBorder = isDark ? 'rgba(255,255,255,0.09)' : 'rgba(0,0,0,0.07)';
  const dividerColor = isDark ? 'rgba(255,255,255,0.07)' : 'rgba(0,0,0,0.06)';
  const ctaBg = isDark ? '#FFFFFF' : '#0E0E12';
  const ctaText = isDark ? '#000000' : '#FFFFFF';

  const store = Platform.OS === 'ios'
    ? { account: 'Apple Account', settings: 'App Store account settings' }
    : { account: 'Google Play account', settings: 'Google Play account settings' };
  const renewalDisclosure = `Payment will be charged to your ${store.account} at confirmation of purchase. The subscription automatically renews unless it is cancelled at least 24 hours before the end of the current period. Your account will be charged for renewal within 24 hours prior to the end of the current period. You can manage and cancel subscriptions in your ${store.settings}.`;

  const [loading, setLoading] = useState(false);
  const [restoring, setRestoring] = useState(false);
  const [priceString, setPriceString] = useState('$5');
  const cachedPkg = React.useRef<any>(null);

  useEffect(() => {
    Purchases.getOfferings().then(offerings => {
      const monthly = offerings.current?.monthly;
      if (monthly) {
        cachedPkg.current = monthly;
        setPriceString(monthly.product.priceString);
      }
    }).catch(() => {});
  }, []);

  const handleRestore = async () => {
    setRestoring(true);
    try {
      const customerInfo = await Purchases.restorePurchases();
      if (customerInfo.entitlements.active['premium']) {
        Alert.alert('Restored!', 'Your subscription has been restored.');
        router.replace('/upgrade-success');
      } else {
        Alert.alert('Nothing to restore', 'No active subscription found for this account.');
      }
    } catch (e: any) {
      Alert.alert('Restore failed', e.message ?? 'Something went wrong.');
    } finally {
      setRestoring(false);
    }
  };

  const handleUpgrade = async () => {
    setLoading(true);
    try {
      const pkg = cachedPkg.current ?? (await Purchases.getOfferings()).current?.monthly;
      if (!pkg) {
        Alert.alert('Unavailable', 'No subscription package found. Please try again later.');
        return;
      }
      const { customerInfo } = await Purchases.purchasePackage(pkg);
      if (customerInfo.entitlements.active['premium']) {
        router.replace('/upgrade-success');
      }
    } catch (e: any) {
      if (!e.userCancelled) {
        Alert.alert('Purchase failed', e.message ?? 'Something went wrong.');
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <View style={[styles.screen, { backgroundColor: bg, paddingTop: insets.top }]}>
      {/* Header */}
      <View style={styles.header}>
        {!isFromOnboarding ? (
          <TouchableOpacity onPress={handleSkip} style={styles.backBtn} activeOpacity={0.7}>
            <ChevronLeft size={24} color={primaryText} strokeWidth={2} />
          </TouchableOpacity>
        ) : (
          <View style={styles.backBtn} />
        )}
        <TouchableOpacity onPress={handleSkip} activeOpacity={0.7}>
          <Text style={[styles.skipText, { color: mutedText }]}>Skip</Text>
        </TouchableOpacity>
      </View>

      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + 230 }]}
      >
        {/* Title */}
        <Text style={[styles.title, { color: primaryText }]}>
          say hello to a{'\n'}more informed you.
        </Text>
        <Text style={[styles.subtitle, { color: mutedText }]}>
          Unlock the full HiveMind experience and stay ahead of what matters.
        </Text>

        {/* Premium card */}
        <View style={[styles.premiumCard, { backgroundColor: isDark ? '#F5F3F0' : '#0E0E12' }]}>
          <View style={[styles.orb, styles.orbPurple]} />
          <View style={[styles.orb, styles.orbTeal]} />
          <View style={styles.cardInner}>
            <View style={styles.cardTop}>
              <Text style={[styles.cardTitle, { color: isDark ? '#000000' : '#FFFFFF' }]}>HiveMind Premium</Text>
              <View style={[styles.valueBadge, isDark && { backgroundColor: 'rgba(0,0,0,0.08)', borderColor: 'rgba(0,0,0,0.18)' }]}>
                <Text style={[styles.valueBadgeText, { color: isDark ? '#000000' : '#FFFFFF' }]}>BEST VALUE</Text>
              </View>
            </View>
            <Text style={[styles.cardPrice, { color: isDark ? '#000000' : '#FFFFFF' }]}>{priceString}</Text>
            <Text style={[styles.cardPriceSub, { color: isDark ? 'rgba(0,0,0,0.45)' : 'rgba(255,255,255,0.5)' }]}>per month · cancel anytime</Text>
          </View>
        </View>

        {/* Features */}
        <Text style={[styles.sectionLabel, { color: primaryText }]}>What you get</Text>
        <View style={[styles.featuresCard, { backgroundColor: featureCardBg, borderColor: featureCardBorder }]}>
          {FEATURES.map((f, i) => (
            <View key={f.title}>
              <View style={styles.featureRow}>
                <Image source={f.image} style={styles.featureIcon} resizeMode="contain" />
                <View style={styles.featureText}>
                  <Text style={[styles.featureTitle, { color: primaryText }]}>{f.title}</Text>
                  <Text style={[styles.featureDesc, { color: mutedText }]}>{f.desc}</Text>
                </View>
                <Check size={18} color="#22C55E" strokeWidth={2.5} />
              </View>
              {i < FEATURES.length - 1 && (
                <View style={[styles.divider, { backgroundColor: dividerColor }]} />
              )}
            </View>
          ))}
        </View>

        {/* Legal — scrolls with content so CTA stays compact */}
        <Text style={[styles.renewalText, { color: mutedText }]}>
          Subscription auto-renews monthly unless cancelled at least 24 hours before the end of the current period. Manage in Settings.
        </Text>
        <View style={styles.legalRow}>
          <TouchableOpacity onPress={() => Linking.openURL('https://www.hivemindnews.xyz/privacy')} activeOpacity={0.7}>
            <Text style={[styles.legalText, { color: mutedText }]}>Privacy Policy</Text>
          </TouchableOpacity>
          <Text style={[styles.legalText, { color: mutedText }]}>·</Text>
          <TouchableOpacity onPress={() => Linking.openURL('https://www.hivemindnews.xyz/terms')} activeOpacity={0.7}>
            <Text style={[styles.legalText, { color: mutedText }]}>Terms of Use</Text>
          </TouchableOpacity>
        </View>
      </ScrollView>

      {/* CTA pinned to bottom */}
      <View style={[styles.ctaWrap, { paddingBottom: insets.bottom + 16, backgroundColor: bg }]}>
        <GradientButton onPress={handleUpgrade} disabled={loading} style={styles.ctaBtn}>
          {loading
            ? <ActivityIndicator color="#FFFFFF" />
            : <Text style={styles.ctaBtnText}>Get HiveMind Premium · {priceString} / mo</Text>
          }
        </GradientButton>
        <TouchableOpacity onPress={handleRestore} disabled={restoring} activeOpacity={0.7} style={styles.restoreBtn}>
          {restoring
            ? <ActivityIndicator size="small" color={mutedText} />
            : <Text style={[styles.restoreText, { color: mutedText }]}>Restore purchases</Text>
          }
        </TouchableOpacity>
        <View style={styles.legalRow}>
          <TouchableOpacity onPress={() => Linking.openURL('https://www.hivemindnews.xyz/privacy')} activeOpacity={0.7}>
            <Text style={[styles.legalText, { color: mutedText }]}>Privacy Policy</Text>
          </TouchableOpacity>
          <Text style={[styles.legalText, { color: mutedText }]}>·</Text>
          <TouchableOpacity onPress={() => Linking.openURL('https://www.hivemindnews.xyz/terms')} activeOpacity={0.7}>
            <Text style={[styles.legalText, { color: mutedText }]}>Terms of Use</Text>
          </TouchableOpacity>
        </View>
        <Text style={[styles.renewalText, { color: mutedText }]}>
          {renewalDisclosure}
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },

  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  backBtn: {
    width: 40,
    height: 40,
    alignItems: 'center',
    justifyContent: 'center',
  },
  skipText: {
    fontSize: 16,
    fontWeight: '500',
  },

  content: {
    paddingHorizontal: 20,
    paddingTop: 8,
  },

  title: {
    fontSize: 32,
    fontWeight: '900',
    letterSpacing: -0.8,
    lineHeight: 38,
    marginBottom: 12,
  },
  subtitle: {
    fontSize: 15,
    lineHeight: 22,
    marginBottom: 28,
  },

  // Premium card
  premiumCard: {
    borderRadius: 24,
    backgroundColor: '#0E0E12',
    overflow: 'hidden',
    marginBottom: 32,
    height: 160,
  },
  orb: {
    position: 'absolute',
    width: 160,
    height: 160,
    borderRadius: 80,
    opacity: 0.45,
  },
  orbPurple: {
    backgroundColor: '#7B61FF',
    top: -40,
    right: 10,
  },
  orbTeal: {
    backgroundColor: '#38B2AC',
    top: 20,
    right: 80,
  },
  cardInner: {
    flex: 1,
    padding: 24,
    justifyContent: 'space-between',
  },
  cardTop: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
  },
  cardTitle: {
    color: '#FFFFFF',
    fontSize: 26,
    fontWeight: '900',
    letterSpacing: -0.5,
  },
  valueBadge: {
    backgroundColor: 'rgba(255,255,255,0.15)',
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.25)',
  },
  valueBadgeText: {
    color: '#FFFFFF',
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.5,
  },
  cardPrice: {
    color: '#FFFFFF',
    fontSize: 36,
    fontWeight: '900',
    letterSpacing: -1,
  },
  cardPriceSub: {
    color: 'rgba(255,255,255,0.5)',
    fontSize: 13,
    fontWeight: '500',
    marginTop: -4,
  },

  sectionLabel: {
    fontSize: 18,
    fontWeight: '800',
    marginBottom: 14,
    letterSpacing: -0.3,
  },

  featuresCard: {
    borderRadius: 20,
    borderWidth: 1,
    overflow: 'hidden',
  },
  featureRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 18,
    paddingVertical: 16,
    gap: 14,
  },
  featureIcon: {
    width: 32,
    height: 32,
  },
  featureText: {
    flex: 1,
    gap: 3,
  },
  featureTitle: {
    fontSize: 15,
    fontWeight: '700',
  },
  featureDesc: {
    fontSize: 13,
    lineHeight: 18,
  },
  divider: {
    height: StyleSheet.hairlineWidth,
    marginLeft: 64,
  },

  ctaWrap: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    paddingHorizontal: 20,
    paddingTop: 12,
  },
  ctaBtn: {
    borderRadius: 16,
    paddingVertical: 17,
    marginBottom: 8,
  },
  ctaBtnText: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '800',
    letterSpacing: -0.2,
  },
  restoreBtn: {
    paddingVertical: 6,
    alignItems: 'center',
  },
  restoreText: {
    fontSize: 13,
    fontWeight: '500',
  },
  renewalText: {
    fontSize: 10,
    textAlign: 'center',
    lineHeight: 13,
    paddingHorizontal: 4,
    paddingTop: 6,
  },
  legalRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingTop: 8,
  },
  legalText: {
    fontSize: 11,
    fontWeight: '500',
  },
});
