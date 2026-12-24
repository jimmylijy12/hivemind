import React, { useEffect, useState } from 'react';
import { View, Text, StyleSheet, Pressable, ActivityIndicator } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAuth } from '@clerk/clerk-expo';
import { X } from 'lucide-react-native';
import IdeaCard from '../components/cards/IdeaCard';
import { getIdea } from '../services/ideas';
import { Idea } from '../types';
import { space, type } from '../constants/design';
import { useTheme } from '../theme';

/** One Idea full screen (from the Ideas tab, Saved, a news card's link, or hivemind://idea?id=). */
export default function IdeaScreen() {
  const { id, page } = useLocalSearchParams<{ id: string; page?: string }>();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { colors } = useTheme();
  const { getToken } = useAuth();
  const [idea, setIdea] = useState<Idea | null | undefined>(undefined);

  useEffect(() => {
    if (!id) { setIdea(null); return; }
    getToken({ template: 'supabase' })
      .catch(() => null)
      .then((t) => getIdea(t, String(id)))
      .then(setIdea)
      .catch(() => setIdea(null));
  }, [id]);

  return (
    <View style={[styles.screen, { backgroundColor: colors.bg }]}>
      {idea ? (
        <IdeaCard idea={idea} topInset={40} initialPage={Number(page) || 0} band={false} />
      ) : (
        <View style={styles.center}>
          {idea === undefined
            ? <ActivityIndicator color={colors.muted} />
            : <Text style={[type.bodySm, { color: colors.muted }]}>This idea isn't available.</Text>}
        </View>
      )}
      <Pressable
        onPress={() => (router.canGoBack() ? router.back() : router.replace('/(tabs)/ideas'))}
        style={[styles.close, { top: insets.top + 4, backgroundColor: colors.card, borderColor: colors.border, borderWidth: StyleSheet.hairlineWidth }]}
        hitSlop={12}
        accessibilityRole="button"
        accessibilityLabel="Close"
      >
        <X size={20} color={colors.text} strokeWidth={2.2} />
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  close: { position: 'absolute', right: space.md, width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center', zIndex: 5 },
});
