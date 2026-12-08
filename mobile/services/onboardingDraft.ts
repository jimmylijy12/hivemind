/**
 * What a new user picks before they have an account (topics and the sample vote).
 * It lives on the device until they sign up or sign in, then applyOnboardingDraft()
 * saves it to their account and clears it.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Category } from '../types';
import { completeOnboarding } from './profile';
import { recordChoiceAndGetResults } from './feed';

const KEY = 'onboarding_draft_v1';

export interface OnboardingDraft {
  topics: Category[];
  vote?: { predictionId: string; choice: 'a' | 'b' };
}

export async function loadDraft(): Promise<OnboardingDraft | null> {
  try {
    const raw = await AsyncStorage.getItem(KEY);
    return raw ? (JSON.parse(raw) as OnboardingDraft) : null;
  } catch {
    return null;
  }
}

export async function saveDraft(patch: Partial<OnboardingDraft>): Promise<void> {
  const current = (await loadDraft()) ?? { topics: [] };
  await AsyncStorage.setItem(KEY, JSON.stringify({ ...current, ...patch }));
}

export async function clearDraft(): Promise<void> {
  await AsyncStorage.removeItem(KEY).catch(() => {});
}

/**
 * Saves the draft to the signed-in account. Returns true when it completed onboarding
 * (topics saved), so the caller can continue to the optional questions instead of the
 * topic picker. An account that already finished onboarding keeps its own topics.
 */
export async function applyOnboardingDraft(
  token: string | null,
  userId: string,
  alreadyComplete: boolean,
): Promise<boolean> {
  const draft = await loadDraft();
  if (!draft) return false;
  let completed = false;
  if (!alreadyComplete && draft.topics.length >= 2) {
    const res = await completeOnboarding(token, userId, draft.topics);
    if (res.error) return false; // keep the draft so the next launch can retry
    completed = true;
  }
  if (draft.vote) {
    await recordChoiceAndGetResults(token, userId, draft.vote.predictionId, draft.vote.choice).catch(() => {});
  }
  await clearDraft();
  return completed;
}
