import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { View, Text, StyleSheet, FlatList, Pressable, Animated, RefreshControl, ScrollView } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRouter, useFocusEffect } from 'expo-router';
import { useAuth } from '@clerk/clerk-expo';
import * as Haptics from 'expo-haptics';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { Bookmark } from 'lucide-react-native';
import { Idea, IdeaKind } from '../../types';
import { getAllIdeas, getSeenIdeaIds, IDEA_KINDS, IDEA_KIND_LABEL } from '../../services/ideas';
import { KIND_ICON, coverOf } from '../../components/cards/IdeaCard';
import { fonts, radius, space, type, TAB_BAR_HEIGHT } from '../../constants/design';
import { BRAND, useTheme } from '../../theme';
import { useTabEntranceAnimation } from './_layout';

type Filter = 'all' | IdeaKind;

export default function IdeasScreen() {
  const insets = useSafeAreaInsets();
  const { colors, isDark } = useTheme();
  const router = useRouter();
  const { getToken, userId } = useAuth();
  const tabEntranceX = useTabEntranceAnimation();
  const [ideas, setIdeas] = useState<Idea[] | null>(null);
  const [seen, setSeen] = useState<Set<string>>(new Set());
  const [filter, setFilter] = useState<Filter>('all');
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async (fresh = false) => {
    const token = await getToken({ template: 'supabase' }).catch(() => null);
    setIdeas(await getAllIdeas(token, fresh));
  }, [getToken]);

  useEffect(() => { load(); }, [load]);
  // Refresh the "read" marks when coming back from an idea.
  useFocusEffect(useCallback(() => {
    if (userId) getSeenIdeaIds(userId).then(setSeen);
  }, [userId]));

  const filtered = useMemo(
    () => (ideas ?? []).filter((i) => filter === 'all' || i.kind === filter),
    [ideas, filter],
  );
  // The top pick: the best-ranked unread Idea with a photo, shown large above the list.
  const featured = useMemo(() => filtered.find((i) => !seen.has(i.id) && coverOf(i)) ?? null, [filtered, seen]);
  const shown = useMemo(() => filtered.filter((i) => i !== featured), [filtered, featured]);
  const open = (id: string) => { Haptics.selectionAsync(); router.push({ pathname: '/idea', params: { id } }); };
  const kinds = useMemo(() => IDEA_KINDS.filter((k) => (ideas ?? []).some((i) => i.kind === k)), [ideas]);

  const chipBg = isDark ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.05)';

  const header = (
    <View>
      <View style={styles.headerWrap}>
        <Text style={[type.display, { color: colors.text, marginBottom: 4 }]}>ideas.</Text>
        <Text style={[styles.subtitle, { color: colors.muted }]}>
          Short stories on tech history, how things work and the companies behind them
        </Text>
      </View>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
        {(['all', ...kinds] as Filter[]).map((k) => {
          const on = filter === k;
          return (
            <Pressable
              key={k}
              onPress={() => { Haptics.selectionAsync(); setFilter(k); }}
              style={[styles.chip, { backgroundColor: on ? BRAND.honey : chipBg }]}
              accessibilityRole="button"
              accessibilityState={{ selected: on }}
              accessibilityLabel={`Show ${k === 'all' ? 'all ideas' : IDEA_KIND_LABEL[k]}`}
            >
              <Text style={[type.label, { color: on ? BRAND.onHoney : colors.text }]}>
                {k === 'all' ? 'All' : IDEA_KIND_LABEL[k]}
              </Text>
            </Pressable>
          );
        })}
        <Pressable onPress={() => router.push('/saved')} style={[styles.chip, styles.savedChip, { borderColor: colors.border }]} accessibilityRole="button" accessibilityLabel="Saved ideas and stories">
          <Bookmark size={14} color={colors.text} strokeWidth={2} />
          <Text style={[type.label, { color: colors.text }]}>Saved</Text>
        </Pressable>
      </ScrollView>
      {featured && (() => {
        const Icon = KIND_ICON[featured.kind];
        return (
          <Pressable
            onPress={() => open(featured.id)}
            style={({ pressed }) => [styles.hero, { opacity: pressed ? 0.9 : 1 }]}
            accessibilityRole="button"
            accessibilityLabel={`Top pick. ${IDEA_KIND_LABEL[featured.kind]}: ${featured.title}`}
          >
            <Image source={{ uri: coverOf(featured)!.url }} style={StyleSheet.absoluteFill} contentFit="cover" transition={200} />
            <LinearGradient colors={['rgba(0,0,0,0)', 'rgba(0,0,0,0.25)', 'rgba(0,0,0,0.88)']} locations={[0, 0.4, 1]} style={StyleSheet.absoluteFill} />
            <View style={styles.heroBadge}>
              <Text style={[type.overline, { color: BRAND.onHoney }]}>Top pick</Text>
            </View>
            <View style={styles.heroText}>
              <View style={styles.rowTop}>
                <Icon size={14} color={BRAND.honey} strokeWidth={2.2} />
                <Text style={[type.overline, { color: BRAND.honey }]}>{IDEA_KIND_LABEL[featured.kind]} · {featured.read_minutes} min</Text>
              </View>
              <Text style={styles.heroTitle} numberOfLines={3}>{featured.title}</Text>
            </View>
          </Pressable>
        );
      })()}
      {featured && shown.length > 0 && (
        <Text style={[type.overline, styles.moreLabel, { color: colors.muted }]}>More ideas</Text>
      )}
    </View>
  );

  const renderItem = ({ item }: { item: Idea }) => {
    const Icon = KIND_ICON[item.kind];
    const read = seen.has(item.id);
    const thumb = coverOf(item)?.url;
    return (
      <Pressable
        onPress={() => open(item.id)}
        style={({ pressed }) => [styles.row, { backgroundColor: colors.card, borderColor: colors.border, opacity: pressed ? 0.85 : 1 }]}
        accessibilityRole="button"
        accessibilityLabel={`${IDEA_KIND_LABEL[item.kind]}: ${item.title}${read ? ', read' : ''}`}
      >
        <View style={styles.rowTop}>
          <Icon size={14} color={colors.brand} strokeWidth={2.2} />
          <Text style={[type.overline, { color: colors.brand }]}>{IDEA_KIND_LABEL[item.kind]}</Text>
          <Text style={[type.caption, { color: colors.muted, marginLeft: 'auto' }]}>
            {read ? 'Read' : `${item.read_minutes} min`}
          </Text>
        </View>
        <View style={styles.rowMain}>
          <View style={{ flex: 1, gap: 6 }}>
            <Text style={[styles.rowTitle, { color: colors.text, opacity: read ? 0.6 : 1 }]} numberOfLines={3}>{item.title}</Text>
            <Text style={[type.bodySm, { color: colors.muted }]} numberOfLines={2}>{item.cards[0]?.body}</Text>
          </View>
          {thumb && <Image source={{ uri: thumb }} style={[styles.thumb, { opacity: read ? 0.6 : 1 }]} contentFit="cover" recyclingKey={thumb} transition={150} />}
        </View>
      </Pressable>
    );
  };

  return (
    <Animated.View style={[styles.screen, { backgroundColor: colors.bg, paddingTop: insets.top, transform: [{ translateX: tabEntranceX }] }]}>
      <FlatList
        data={shown}
        keyExtractor={(i) => i.id}
        renderItem={renderItem}
        ListHeaderComponent={header}
        ListEmptyComponent={
          <Text style={[type.bodySm, styles.empty, { color: colors.muted }]}>
            {ideas === null ? 'Loading ideas…' : 'New ideas are on the way. Check back soon.'}
          </Text>
        }
        contentContainerStyle={{ paddingBottom: insets.bottom + TAB_BAR_HEIGHT + space.xl }}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={async () => { setRefreshing(true); await load(true); setRefreshing(false); }} />}
      />
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  headerWrap: { paddingHorizontal: 18, paddingTop: 28, paddingBottom: space.sm },
  subtitle: { fontSize: 14, lineHeight: 20 },
  chips: { paddingHorizontal: 18, gap: space.xs, paddingBottom: space.md },
  chip: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: radius.pill },
  savedChip: { flexDirection: 'row', alignItems: 'center', gap: 6, borderWidth: StyleSheet.hairlineWidth },
  row: { marginHorizontal: 18, marginBottom: space.sm, padding: space.md, borderRadius: radius.lg, borderWidth: StyleSheet.hairlineWidth, gap: 6 },
  rowTop: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  rowMain: { flexDirection: 'row', gap: space.md, alignItems: 'flex-start' },
  thumb: { width: 84, height: 84, borderRadius: radius.md },
  rowTitle: { fontFamily: fonts.serifSemiBold, fontSize: 20, lineHeight: 25, letterSpacing: -0.2 },
  hero: { marginHorizontal: 18, marginBottom: space.lg, height: 300, borderRadius: radius.xl, overflow: 'hidden', backgroundColor: '#1C1917' },
  heroBadge: { position: 'absolute', top: space.md, left: space.md, backgroundColor: BRAND.honey, paddingHorizontal: 10, paddingVertical: 4, borderRadius: radius.pill },
  heroText: { position: 'absolute', left: space.lg, right: space.lg, bottom: space.lg, gap: 6 },
  heroTitle: { fontFamily: fonts.serifBold, fontSize: 26, lineHeight: 31, letterSpacing: -0.4, color: '#FFFFFF' },
  moreLabel: { marginHorizontal: 18, marginBottom: space.sm },
  empty: { textAlign: 'center', marginTop: space.xxxl, paddingHorizontal: space.xl },
});
