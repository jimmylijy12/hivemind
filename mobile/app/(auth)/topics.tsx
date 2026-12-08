import React, { useEffect, useState } from 'react';
import { useRouter } from 'expo-router';
import TopicsStep from '../../components/onboarding/TopicsStep';
import { loadDraft, saveDraft } from '../../services/onboardingDraft';
import { Category } from '../../types';

/** Onboarding step 1 (signed out): topics are kept on the device until sign-up. */
export default function TopicsScreen() {
  const router = useRouter();
  const [initial, setInitial] = useState<Category[] | null>(null);
  useEffect(() => { loadDraft().then((d) => setInitial(d?.topics ?? [])); }, []);
  if (!initial) return null;

  return (
    <TopicsStep
      initial={initial}
      step={1}
      total={5}
      onDone={async (topics) => {
        await saveDraft({ topics });
        router.push('/(auth)/story');
      }}
    />
  );
}
