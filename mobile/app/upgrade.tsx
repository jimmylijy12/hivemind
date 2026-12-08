import React, { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Alert, Linking, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Purchases, { PurchasesPackage } from 'react-native-purchases';
import * as Haptics from 'expo-haptics';
import Animated, { FadeIn, FadeInDown } from 'react-native-reanimated';
import { Check, Heart, Infinity as InfinityIcon, Mic, Minus, Sparkles, X, Zap } from 'lucide-react-native';
import { BRAND, useTheme } from '../theme';
import { fonts, radius, space, type } from '../constants/design';
import PressableScale from '../components/ui/PressableScale';
import { FREE_DAILY_LIMIT } from '../services/dailyLimit';
import { getPaywallVariant, PaywallVariant } from '../services/paywallVariant';

/**
 * Full-screen paywall.
 *
 * Structure follows what converts in subscription apps (RevenueCat / Adapty paywall data):
 * one benefit-led headline, a simple visual, 3–4 concrete benefits, the billed price as the
 * most prominent price (App Store 3.1.2), one primary button, then Restore / Terms / Privacy.
 * Only claims the app delivers. If the offering has an annual plan it is shown next to
 * monthly with the saving; a free trial, if configured on the product, changes the button
 * and adds a "nothing today" line.
 *
 * A/B test (services/paywallVariant.ts): 'list' shows benefits, 'compare' shows a
 * Free vs Premium table.
 */

const BENEFITS = [
  { Icon: InfinityIcon, title: 'Unlimited stories', desc: `No daily cap. Free accounts get ${FREE_DAILY_LIMIT} a day.` },
  { Icon: Zap, title: 'No promo cards', desc: 'Just the news, nothing in between.' },
  { Icon: Sparkles, title: '50 Ask questions a day', desc: 'Ask about any story. Free accounts get 5.' },
  { Icon: Mic, title: 'Choose your narrator', desc: '13 AI voices for your audio briefing, plus Hype, Calm and sped-up styles.' },
  { Icon: Heart, title: 'Support independent news', desc: 'Helps keep HiveMind independent.' },
];

const COMPARE: { label: string; free: string | boolean; premium: string | boolean }[] = [
  { label: 'Stories a day', free: String(FREE_DAILY_LIMIT), premium: 'Unlimited' },
  { label: 'Ask questions a day', free: '5', premium: '50' },
  { label: 'Promo cards', free: true, premium: false },
  { label: 'Narrator voices', free: '1', premium: '13' },
  { label: 'Audio briefing & polls', free: true, premium: true },
];

type Plan = { pkg: PurchasesPackage; kind: 'annual' | 'monthly' };

function trialText(pkg: PurchasesPackage | undefined): string | null {
  const intro = pkg?.product.introPrice;
  if (!intro || intro.price !== 0) return null;
  const n = intro.periodNumberOfUnits;
  const unit = intro.periodUnit.toLowerCase().replace(/s$/, '');
  return `${n} ${unit}${n === 1 ? '' : 's'} free`;
}

export default function UpgradeScreen() {
  const router = useRouter();
  const { fromOnboarding } = useLocalSearchParams<{ fromOnboarding?: string }>();
  const insets = useSafeAreaInsets();
  const { isDark, colors } = useTheme();

  const [plans, setPlans] = useState<Plan[] | null>(null);
  const [selected, setSelected] = useState<'annual' | 'monthly'>('annual');
  const [variant, setVariant] = useState<PaywallVariant | null>(null);
  const [loading, setLoading] = useState(false);
  const [restoring, setRestoring] = useState(false);

  useEffect(() => {
    getPaywallVariant().then(setVariant);
    Purchases.getOfferings()
      .then((o) => {
        const list: Plan[] = [];
        if (o.current?.annual) list.push({ pkg: o.current.annual, kind: 'annual' });
        if (o.current?.monthly) list.push({ pkg: o.current.monthly, kind: 'monthly' });
        setPlans(list);
        if (!o.current?.annual) setSelected('monthly');
      })
      .catch(() => setPlans([]));
  }, []);

  const close = () => {
    if (fromOnboarding === 'true') router.replace('/(tabs)');
    else router.back();
  };

  const plan = plans?.find((p) => p.kind === selected) ?? plans?.[0];
  const monthly = plans?.find((p) => p.kind === 'monthly');
  const annual = plans?.find((p) => p.kind === 'annual');
  const saving = useMemo(() => {
    if (!annual || !monthly) return null;
    const pct = Math.round((1 - annual.pkg.product.price / (monthly.pkg.product.price * 12)) * 100);
    return pct >= 5 ? pct : null;
  }, [annual, monthly]);
  const trial = trialText(plan?.pkg);
  const per = plan?.kind === 'annual' ? 'year' : 'month';
  const price = plan?.pkg.product.priceString;

  const cta = trial ? `Start ${trial}` : 'Continue';
  const ctaSub = !price
    ? ''
    : trial
      ? `then ${price}/${per}. Cancel anytime.`
      : `${price}/${per}. Cancel anytime.`;

  const purchase = async () => {
    if (!plan) {
      Alert.alert('Unavailable', 'Subscriptions couldn’t be loaded. Check your connection and try again.');
      return;
    }
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    setLoading(true);
    try {
      const { customerInfo } = await Purchases.purchasePackage(plan.pkg);
      if (customerInfo.entitlements.active['premium']) router.replace('/upgrade-success');
    } catch (e: any) {
      if (!e.userCancelled) Alert.alert('Purchase failed', e.message ?? 'Something went wrong.');
    } finally {
      setLoading(false);
    }
  };

  const restore = async () => {
    setRestoring(true);
    try {
      const info = await Purchases.restorePurchases();
      if (info.entitlements.active['premium']) router.replace('/upgrade-success');
      else Alert.alert('Nothing to restore', 'No active subscription was found for this account.');
    } catch (e: any) {
      Alert.alert('Restore failed', e.message ?? 'Something went wrong.');
    } finally {
      setRestoring(false);
    }
  };

  const account = Platform.OS === 'ios' ? 'Apple Account' : 'Google Play account';
  const disclosure =
    `Payment is charged to your ${account} at confirmation of purchase. The subscription renews automatically ` +
    `unless cancelled at least 24 hours before the end of the current period, and your account is charged for ` +
    `renewal within 24 hours before the period ends. Manage or cancel any time in your account settings.`;

  const tint = isDark ? 'rgba(245,165,36,0.14)' : 'rgba(245,165,36,0.16)';
  const surface = colors.card;

  return (
    <View style={[styles.screen, { backgroundColor: colors.bg }]}>
      <ScrollView
        contentContainerStyle={{ paddingTop: insets.top + space.xl, paddingBottom: insets.bottom + 210, paddingHorizontal: space.lg }}
        showsVerticalScrollIndicator={false}
      >
        {/* Hero: a stack of story cards with an "unlimited" mark. */}
        <Animated.View entering={FadeIn.duration(400)} style={styles.hero}>
          <View style={[styles.heroCard, styles.heroBack, { backgroundColor: surface, borderColor: colors.border }]} />
          <View style={[styles.heroCard, styles.heroMid, { backgroundColor: surface, borderColor: colors.border }]} />
          <View style={[styles.heroCard, styles.heroFront, { backgroundColor: surface, borderColor: colors.border }]}>
            <View style={[styles.heroImg, { backgroundColor: tint }]} />
            <View style={[styles.heroLine, { backgroundColor: colors.text, width: '82%' }]} />
            <View style={[styles.heroLine, { backgroundColor: colors.text, width: '60%' }]} />
            <View style={[styles.heroLineThin, { backgroundColor: colors.muted, width: '90%' }]} />
            <View style={[styles.heroLineThin, { backgroundColor: colors.muted, width: '70%' }]} />
          </View>
          <View style={[styles.heroBadge, { backgroundColor: BRAND.honey, borderColor: colors.bg }]}>
            <InfinityIcon size={22} color={BRAND.onHoney} strokeWidth={2.6} />
          </View>
        </Animated.View>

        <Animated.View entering={FadeInDown.duration(450).delay(80)}>
          <Text style={[styles.kicker, { color: colors.brand }]}>HIVEMIND PREMIUM</Text>
          <Text style={[styles.title, { color: colors.text }]}>Read without limits.</Text>
          <Text style={[type.body, styles.subtitle, { color: colors.muted }]}>
            Every story and every poll, with no daily cap.
          </Text>
        </Animated.View>

        {/* Benefits (variant A) or Free vs Premium (variant B) */}
        <Animated.View entering={FadeInDown.duration(450).delay(160)} style={{ marginTop: space.xl }}>
          {variant === 'compare' ? (
            <View style={[styles.table, { backgroundColor: surface, borderColor: colors.border }]}>
              <View style={styles.tableHead}>
                <Text style={[styles.tableLabel, { color: colors.muted }]} />
                <Text style={[styles.tableCol, styles.tableHeadText, { color: colors.muted }]}>Free</Text>
                <View style={[styles.tableCol, styles.premiumHead, { backgroundColor: tint }]}>
                  <Text style={[styles.tableHeadText, { color: colors.brand }]}>Premium</Text>
                </View>
              </View>
              {COMPARE.map((row, i) => (
                <View key={row.label} style={[styles.tableRow, i > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border }]}>
                  <Text style={[styles.tableLabel, { color: colors.text }]}>{row.label}</Text>
                  <Cell value={row.free} color={colors.muted} />
                  <View style={[styles.tableCol, styles.premiumCell, { backgroundColor: tint }]}>
                    <Cell value={row.premium} color={colors.text} bold />
                  </View>
                </View>
              ))}
            </View>
          ) : variant === 'list' ? (
            <View style={{ gap: space.md }}>
              {BENEFITS.map(({ Icon, title, desc }) => (
                <View key={title} style={styles.benefit}>
                  <View style={[styles.benefitIcon, { backgroundColor: tint }]}>
                    <Icon size={18} color={colors.brand} strokeWidth={2.4} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.benefitTitle, { color: colors.text }]}>{title}</Text>
                    <Text style={[type.caption, { color: colors.muted, fontSize: 13 }]}>{desc}</Text>
                  </View>
                </View>
              ))}
            </View>
          ) : null}
        </Animated.View>

        {/* Plans: annual + monthly when both exist; otherwise the single plan. */}
        {plans && plans.length > 1 && (
          <Animated.View entering={FadeInDown.duration(450).delay(240)} style={styles.plans}>
            {plans.map((p) => {
              const on = selected === p.kind;
              const perMonth = p.kind === 'annual' ? p.pkg.product.pricePerMonthString : null;
              return (
                <Pressable
                  key={p.kind}
                  onPress={() => { Haptics.selectionAsync(); setSelected(p.kind); }}
                  style={[styles.plan, { backgroundColor: surface, borderColor: on ? BRAND.honey : colors.border, borderWidth: on ? 2 : 1 }]}
                  accessibilityRole="radio"
                  accessibilityState={{ selected: on }}
                >
                  <View style={[styles.radio, { borderColor: on ? BRAND.honey : colors.border, backgroundColor: on ? BRAND.honey : 'transparent' }]}>
                    {on && <Check size={12} color={BRAND.onHoney} strokeWidth={3.5} />}
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.planName, { color: colors.text }]}>{p.kind === 'annual' ? 'Yearly' : 'Monthly'}</Text>
                    {perMonth && <Text style={[type.caption, { color: colors.muted }]}>{perMonth}/month</Text>}
                  </View>
                  <Text style={[styles.planPrice, { color: colors.text }]}>
                    {p.pkg.product.priceString}<Text style={{ color: colors.muted, fontWeight: '500' }}>/{p.kind === 'annual' ? 'yr' : 'mo'}</Text>
                  </Text>
                  {p.kind === 'annual' && saving && (
                    <View style={[styles.saveBadge, { backgroundColor: BRAND.honey }]}>
                      <Text style={styles.saveText}>SAVE {saving}%</Text>
                    </View>
                  )}
                </Pressable>
              );
            })}
          </Animated.View>
        )}

        {trial && (
          <Text style={[type.caption, styles.center, { color: colors.muted, marginTop: space.md }]}>
            Nothing to pay today. We’ll remind you before your trial ends.
          </Text>
        )}

        <Text style={[styles.disclosure, { color: colors.muted }]}>{disclosure}</Text>
      </ScrollView>

      {/* Close: top right, quiet but always reachable (Apple: dismissal must be clear). */}
      <Pressable
        onPress={close}
        hitSlop={12}
        style={[styles.close, { top: insets.top + space.sm, backgroundColor: isDark ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.05)' }]}
        accessibilityRole="button"
        accessibilityLabel="Close"
      >
        <X size={18} color={colors.muted} strokeWidth={2.4} />
      </Pressable>

      {/* Pinned purchase area */}
      <View style={[styles.footer, { paddingBottom: insets.bottom + space.sm, backgroundColor: colors.bg, borderTopColor: colors.border }]}>
        <PressableScale
          onPress={purchase}
          disabled={loading || plans === null}
          style={[styles.cta, { backgroundColor: BRAND.honey, opacity: plans === null ? 0.6 : 1 }]}
          accessibilityRole="button"
          accessibilityLabel={`${cta}. ${ctaSub}`}
        >
          {loading ? <ActivityIndicator color={BRAND.onHoney} /> : <Text style={styles.ctaText}>{cta}</Text>}
        </PressableScale>
        <Text style={[styles.ctaSub, { color: colors.text }]}>
          {plans === null ? ' ' : ctaSub || 'Subscriptions unavailable right now.'}
        </Text>
        <View style={styles.links}>
          <Pressable onPress={restore} disabled={restoring} hitSlop={8}>
            <Text style={[styles.link, { color: colors.muted }]}>{restoring ? 'Restoring…' : 'Restore'}</Text>
          </Pressable>
          <Text style={[styles.link, { color: colors.muted }]}>·</Text>
          <Pressable onPress={() => Linking.openURL('https://www.hivemindnews.xyz/terms')} hitSlop={8}>
            <Text style={[styles.link, { color: colors.muted }]}>Terms</Text>
          </Pressable>
          <Text style={[styles.link, { color: colors.muted }]}>·</Text>
          <Pressable onPress={() => Linking.openURL('https://www.hivemindnews.xyz/privacy')} hitSlop={8}>
            <Text style={[styles.link, { color: colors.muted }]}>Privacy</Text>
          </Pressable>
        </View>
      </View>
    </View>
  );
}

function Cell({ value, color, bold }: { value: string | boolean; color: string; bold?: boolean }) {
  if (value === true) return <View style={styles.tableCol}><Check size={18} color={color} strokeWidth={2.6} /></View>;
  if (value === false) return <View style={styles.tableCol}><Minus size={18} color={color} strokeWidth={2.2} /></View>;
  return (
    <View style={styles.tableCol}>
      <Text style={{ color, fontSize: 14, fontWeight: bold ? '800' : '600' }}>{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  center: { textAlign: 'center' },
  close: { position: 'absolute', right: space.lg, width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },

  hero: { height: 150, alignItems: 'center', justifyContent: 'center', marginBottom: space.lg },
  heroCard: { position: 'absolute', width: 118, height: 140, borderRadius: radius.lg, borderWidth: 1 },
  heroBack: { transform: [{ rotate: '-12deg' }, { translateX: -46 }], opacity: 0.55 },
  heroMid: { transform: [{ rotate: '10deg' }, { translateX: 46 }], opacity: 0.75 },
  heroFront: { padding: 10, gap: 6, shadowColor: '#000', shadowOpacity: 0.12, shadowRadius: 16, shadowOffset: { width: 0, height: 8 } },
  heroImg: { height: 56, borderRadius: radius.sm, marginBottom: 2 },
  heroLine: { height: 7, borderRadius: 4, opacity: 0.85 },
  heroLineThin: { height: 5, borderRadius: 3, opacity: 0.35 },
  heroBadge: { position: 'absolute', bottom: -6, right: '30%', width: 44, height: 44, borderRadius: 22, borderWidth: 3, alignItems: 'center', justifyContent: 'center' },

  kicker: { fontSize: 12, fontWeight: '800', letterSpacing: 1.6, textAlign: 'center', marginTop: space.sm },
  title: { fontFamily: fonts.serifBold, fontSize: 34, lineHeight: 40, textAlign: 'center', marginTop: space.xs },
  subtitle: { textAlign: 'center', marginTop: space.xs },

  benefit: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  benefitIcon: { width: 40, height: 40, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  benefitTitle: { fontSize: 16, fontWeight: '700', marginBottom: 1 },

  table: { borderWidth: 1, borderRadius: radius.lg, overflow: 'hidden' },
  tableHead: { flexDirection: 'row', alignItems: 'stretch' },
  tableHeadText: { fontSize: 13, fontWeight: '800', textAlign: 'center' },
  tableRow: { flexDirection: 'row', alignItems: 'stretch', minHeight: 48 },
  tableLabel: { flex: 1.4, fontSize: 14, fontWeight: '600', paddingLeft: space.md, alignSelf: 'center' },
  tableCol: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingVertical: space.sm },
  premiumHead: { paddingVertical: space.sm, alignItems: 'center', justifyContent: 'center' },
  premiumCell: { paddingVertical: 0 },

  plans: { gap: space.sm, marginTop: space.xl },
  plan: { flexDirection: 'row', alignItems: 'center', gap: space.md, borderRadius: radius.lg, paddingHorizontal: space.md, paddingVertical: space.md },
  radio: { width: 22, height: 22, borderRadius: 11, borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
  planName: { fontSize: 16, fontWeight: '700' },
  planPrice: { fontSize: 16, fontWeight: '800' },
  saveBadge: { position: 'absolute', top: -10, right: space.md, borderRadius: radius.pill, paddingHorizontal: 8, paddingVertical: 3 },
  saveText: { fontSize: 11, fontWeight: '800', color: BRAND.onHoney, letterSpacing: 0.4 },

  disclosure: { fontSize: 11, lineHeight: 16, textAlign: 'center', marginTop: space.xl },

  footer: { position: 'absolute', left: 0, right: 0, bottom: 0, paddingHorizontal: space.lg, paddingTop: space.md, borderTopWidth: StyleSheet.hairlineWidth },
  cta: { height: 56, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center' },
  ctaText: { fontSize: 17, fontWeight: '800', color: BRAND.onHoney },
  ctaSub: { fontSize: 14, fontWeight: '600', textAlign: 'center', marginTop: space.sm },
  links: { flexDirection: 'row', justifyContent: 'center', gap: space.sm, marginTop: space.sm },
  link: { fontSize: 12, fontWeight: '500' },
});
