import React, { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import * as Haptics from 'expo-haptics';
import { Category } from '../../types';
import { ALL_CATEGORIES } from '../../constants/categories';
import TopicTile from '../TopicTile';
import OnboardingShell from './OnboardingShell';

const MIN = 2;

/** "What are you into?" Used before sign-up (saved on the device) and after it. */
export default function TopicsStep({
  initial = [], step, total, back = true, onDone,
}: {
  initial?: Category[]; step?: number; total?: number; back?: boolean;
  onDone: (topics: Category[]) => Promise<string | void>;
}) {
  const [selected, setSelected] = useState<Set<Category>>(new Set(initial));
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const toggle = (cat: Category) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    setSelected((prev) => {
      const next = new Set(prev);
      next.has(cat) ? next.delete(cat) : next.add(cat);
      return next;
    });
  };

  const left = MIN - selected.size;
  const confirm = async () => {
    setLoading(true);
    setError('');
    try {
      const err = await onDone(Array.from(selected));
      if (err) setError(err);
    } catch {
      setError('Something went wrong. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <OnboardingShell
      step={step}
      total={total}
      back={back}
      title="What tech do you follow?"
      subtitle="Pick at least 2. Your feed only shows these, and you can change them any time."
      cta={left > 0 ? `Pick ${left} more` : 'Continue'}
      ctaDisabled={left > 0}
      onCta={confirm}
      loading={loading}
      error={error}
      scroll
    >
      <View style={styles.grid}>
        {ALL_CATEGORIES.map((cat) => (
          <TopicTile key={cat} cat={cat} selected={selected.has(cat)} onToggle={() => toggle(cat)} />
        ))}
      </View>
    </OnboardingShell>
  );
}

const styles = StyleSheet.create({
  grid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', rowGap: 12 },
});
