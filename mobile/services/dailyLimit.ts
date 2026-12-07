import { useEffect, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import Purchases, { CustomerInfo } from 'react-native-purchases';
import { Profile } from '../types';

/** Free cards per day. Single source of truth (was duplicated in four screens). */
export const FREE_DAILY_LIMIT = 10;

// ─── Premium status ─────────────────────────────────────────────────────────
// RevenueCat on the device is the source of truth for whether this user is paying.
// profiles.is_subscribed is set server-side by the RevenueCat webhook; the app no
// longer writes it (a client that can write it can give itself Premium).

let rcPremium = false;
const premiumListeners = new Set<(v: boolean) => void>();

function setRcPremium(v: boolean) {
  if (v === rcPremium) return;
  rcPremium = v;
  premiumListeners.forEach((fn) => fn(v));
}

export function premiumFromCustomerInfo(info: CustomerInfo): boolean {
  return !!info.entitlements.active['premium'];
}

export function handleCustomerInfo(info: CustomerInfo) {
  setRcPremium(premiumFromCustomerInfo(info));
}

export async function refreshPremium(): Promise<boolean> {
  try {
    handleCustomerInfo(await Purchases.getCustomerInfo());
  } catch {}
  return rcPremium;
}

export function resetPremium() {
  setRcPremium(false);
}

/** Premium if either RevenueCat (instant, on device) or the webhook-backed profile says so. */
export function isPremium(profile: Pick<Profile, 'is_subscribed'> | null | undefined): boolean {
  return rcPremium || !!profile?.is_subscribed;
}

export function useRcPremium(): boolean {
  const [v, setV] = useState(rcPremium);
  useEffect(() => {
    premiumListeners.add(setV);
    setV(rcPremium);
    return () => { premiumListeners.delete(setV); };
  }, []);
  return v;
}

// ─── Cards counted toward today's limit ─────────────────────────────────────
// Shared by every feed screen and persisted per user per local day, so a card that was
// counted in the main feed is free to re-read from a category, search or trending feed
// (previously each screen kept its own set and could charge for the same card twice).

function localDateStr() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

const countedKey = (uid: string) => `hivemind-counted-${uid}`;
let counted: { uid: string; date: string; ids: Set<string> } | null = null;

export async function loadCountedIds(uid: string): Promise<Set<string>> {
  const today = localDateStr();
  if (counted && counted.uid === uid && counted.date === today) return counted.ids;
  let ids = new Set<string>();
  try {
    const raw = await AsyncStorage.getItem(countedKey(uid));
    if (raw) {
      const parsed = JSON.parse(raw) as { date: string; ids: string[] };
      if (parsed.date === today) ids = new Set(parsed.ids);
    }
  } catch {}
  counted = { uid, date: today, ids };
  return ids;
}

export async function isCounted(uid: string, cardId: string): Promise<boolean> {
  return (await loadCountedIds(uid)).has(cardId);
}

export async function markCounted(uid: string, cardId: string): Promise<void> {
  const ids = await loadCountedIds(uid);
  ids.add(cardId);
  try {
    await AsyncStorage.setItem(countedKey(uid), JSON.stringify({ date: localDateStr(), ids: Array.from(ids) }));
  } catch {}
}

export async function unmarkCounted(uid: string, cardId: string): Promise<void> {
  (await loadCountedIds(uid)).delete(cardId);
}

/** Synchronous check for render-time decisions; call loadCountedIds() once first. */
export function isCountedSync(uid: string, cardId: string): boolean {
  return !!counted && counted.uid === uid && counted.ids.has(cardId);
}
