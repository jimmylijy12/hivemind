import AsyncStorage from '@react-native-async-storage/async-storage';
import Purchases from 'react-native-purchases';

/**
 * Paywall A/B test. Each install gets one variant for good:
 *  - 'list':    benefit list (what you get)
 *  - 'compare': Free vs Premium table (what changes)
 * The variant is saved on the RevenueCat customer as the `paywall_variant` attribute, so
 * conversion per variant can be compared in RevenueCat (Customers → filter by attribute,
 * or Charts segmented by attribute). Change WEIGHT_COMPARE to stop the test.
 */
export type PaywallVariant = 'list' | 'compare';

const KEY = 'hivemind-paywall-variant';
const WEIGHT_COMPARE = 0.5;

let cached: PaywallVariant | null = null;

export async function getPaywallVariant(): Promise<PaywallVariant> {
  if (cached) return cached;
  try {
    const saved = (await AsyncStorage.getItem(KEY)) as PaywallVariant | null;
    if (saved === 'list' || saved === 'compare') return (cached = saved);
  } catch {}
  const v: PaywallVariant = Math.random() < WEIGHT_COMPARE ? 'compare' : 'list';
  cached = v;
  AsyncStorage.setItem(KEY, v).catch(() => {});
  Purchases.setAttributes({ paywall_variant: v }).catch?.(() => {});
  return v;
}
