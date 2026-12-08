import React from 'react';
import { useRouter } from 'expo-router';
import { useAuth } from '@clerk/clerk-expo';
import TopicsStep from '../components/onboarding/TopicsStep';
import { completeOnboarding } from '../services/profile';

/** Topic picker for a signed-in account that hasn't chosen topics yet. */
export default function OnboardingScreen() {
  const { getToken, userId } = useAuth();
  const router = useRouter();

  return (
    <TopicsStep
      back={false}
      onDone={async (topics) => {
        if (!userId) return 'Not signed in.';
        const token = await getToken({ template: 'supabase' });
        const res = await completeOnboarding(token, userId, topics);
        if (res.error) return res.error;
        router.replace('/onboarding-about');
      }}
    />
  );
}
