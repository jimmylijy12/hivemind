import React, { useEffect, useState } from 'react';
import { View, Text, StyleSheet, Dimensions } from 'react-native';
import { Redirect, useLocalSearchParams } from 'expo-router';
import { useAuth } from '@clerk/clerk-expo';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import CombinedCard from '../components/cards/CombinedCard';
import FeedSkeleton from '../components/cards/FeedSkeleton';
import { db } from '../services/supabase';
import { NewsCard, Prediction } from '../types';
import { useTheme } from '../theme';

const SCREEN_H = Dimensions.get('window').height;

/** Dev-only: renders the newest prediction card so the vote UI can be checked without
 * scrolling the feed. hivemind://test-combined-card (optional ?q=text picks a question) */
export default function TestCombinedCardScreen() {
  const { getToken } = useAuth();
  const insets = useSafeAreaInsets();
  const { colors } = useTheme();
  const { q } = useLocalSearchParams<{ q?: string }>();
  const [card, setCard] = useState<{ news: NewsCard; prediction: Prediction & { news_card: NewsCard } } | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!__DEV__) return;
    (async () => {
      const client = db(await getToken({ template: 'supabase' }));
      let query = client
        .from('predictions').select('*').eq('status', 'live')
        .or(`resolves_at.is.null,resolves_at.gt.${new Date().toISOString()}`).eq('type', 'prediction');
      if (q) query = query.ilike('question', `%${q}%`);
      const { data: preds, error: e } = await query.order('created_at', { ascending: false }).limit(1);
      if (e || !preds?.length) { setError(e?.message ?? 'No live predictions'); return; }
      const { data: news } = await client.from('news_cards').select('*').eq('id', preds[0].news_card_id).single();
      if (news) setCard({ news, prediction: { ...preds[0], news_card: news } });
    })().catch((e) => setError(String(e)));
  }, [q]);

  if (!__DEV__) return <Redirect href="/" />;
  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <View style={{ height: SCREEN_H }}>
        {card ? (
          <CombinedCard card={card} onOpenComments={() => {}} />
        ) : error ? (
          <Text style={[styles.error, { color: colors.text, marginTop: insets.top + 80 }]}>{error}</Text>
        ) : (
          <FeedSkeleton />
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({ error: { textAlign: 'center', fontSize: 15 } });
