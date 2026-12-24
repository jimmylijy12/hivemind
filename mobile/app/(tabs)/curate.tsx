import React, { useEffect, useRef, useState } from 'react';
import { Text, View, ScrollView, StyleSheet, Animated } from 'react-native';
import { useAuth } from '@clerk/clerk-expo';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as Haptics from 'expo-haptics';
import Reanimated, { FadeIn } from 'react-native-reanimated';
import { getInterests, updateInterest } from '../../services/profile';
import { Category } from '../../types';
import { ALL_CATEGORIES } from '../../constants/categories';
import { radius, space, type } from '../../constants/design';
import { catLabel } from '../../lib/format';
import { useTheme } from '../../theme';
import TopicTile from '../../components/TopicTile';
import { useTabEntranceAnimation } from './_layout';

const MIN_TOPICS = 2;

export default function CurateScreen() {
  const { getToken, userId, isLoaded } = useAuth();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { colors } = useTheme();
  const tabEntranceX = useTabEntranceAnimation();

  const [interests, setInterests] = useState<Set<Category>>(new Set());
  const [loaded, setLoaded] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [shakes, setShakes] = useState<Record<string, number>>({});
  const noticeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (!isLoaded || !userId) return;
    (async () => {
      try {
        const token = await getToken({ template: 'supabase' });
        setInterests(new Set(await getInterests(token, userId)));
      } catch {}
      setLoaded(true);
    })();
  }, [isLoaded, userId]);

  const flash = (msg: string) => {
    setNotice(msg);
    if (noticeTimer.current) clearTimeout(noticeTimer.current);
    noticeTimer.current = setTimeout(() => setNotice(null), 2400);
  };

  // Optimistic: the tile flips instantly and the save happens in the background. If it
  // fails, the tile flips back and the user is told (it used to fail silently).
  const toggle = async (cat: Category) => {
    const removing = interests.has(cat);
    if (removing && interests.size <= MIN_TOPICS) {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
      setShakes((s) => ({ ...s, [cat]: (s[cat] ?? 0) + 1 }));
      flash(`Keep at least ${MIN_TOPICS} topics in your feed`);
      return;
    }
    Haptics.selectionAsync();
    const apply = (remove: boolean) =>
      setInterests((prev) => {
        const next = new Set(prev);
        remove ? next.delete(cat) : next.add(cat);
        return next;
      });
    apply(removing);
    try {
      const token = await getToken({ template: 'supabase' });
      const { error } = await updateInterest(token, userId ?? '', cat, removing ? 'remove' : 'add');
      if (error) throw new Error(error);
    } catch {
      apply(!removing);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
      flash('Couldn’t save that change. Check your connection.');
    }
  };

  return (
    <Animated.View style={[styles.container, { backgroundColor: colors.bg, paddingTop: insets.top, transform: [{ translateX: tabEntranceX }] }]}>
      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + 110 }]}
      >
        <Text style={[styles.title, { color: colors.text }]}>your topics.</Text>
        <Text style={[type.bodySm, { color: colors.muted }]}>
          Pick the tech you want. For You only shows these topics, and each one gets its own tab in the feed. Tap the arrow to browse one on its own.
        </Text>
        <Text style={[type.label, styles.count, { color: colors.text }]}>
          {loaded ? `${interests.size} of ${ALL_CATEGORIES.length} topics` : ' '}
        </Text>

        <View style={styles.grid}>
          {ALL_CATEGORIES.map((cat) => (
            <TopicTile
              key={cat}
              cat={cat}
              selected={interests.has(cat)}
              onToggle={() => loaded && toggle(cat)}
              onExplore={() => router.push(`/feed-category?category=${cat}`)}
              shakeKey={shakes[cat] ?? 0}
            />
          ))}
        </View>
      </ScrollView>

      {notice && (
        <Reanimated.View
          entering={FadeIn.duration(150)}
          style={[styles.toast, { bottom: insets.bottom + 96, backgroundColor: colors.text }]}
          accessibilityLiveRegion="polite"
        >
          <Text style={[type.label, { color: colors.bg }]}>{notice}</Text>
        </Reanimated.View>
      )}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  content: { paddingHorizontal: space.lg, paddingTop: space.xxl },
  title: { ...type.display, marginBottom: space.xs },
  count: { marginTop: space.lg, marginBottom: space.sm },
  grid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', rowGap: space.sm },
  toast: {
    position: 'absolute',
    alignSelf: 'center',
    paddingHorizontal: space.md,
    paddingVertical: space.sm,
    borderRadius: radius.pill,
  },
});
