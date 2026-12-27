import React, { useState, useEffect, useRef, useCallback } from 'react';
import { Text, View, FlatList, TouchableOpacity, StyleSheet, ActivityIndicator, BackHandler, Dimensions } from 'react-native';
import { useRouter } from 'expo-router';
import { useAuth } from '@clerk/clerk-expo';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ChevronLeft, ArrowLeft } from 'lucide-react-native';
import Thumb from '../components/Thumb';
import { useTheme } from '../theme';
import { NewsCard, Idea } from '../types';
import { Image } from 'expo-image';
import { coverOf } from '../components/cards/IdeaCard';
import { getSavedIdeas, IDEA_KIND_LABEL } from '../services/ideas';
import { useFocusEffect } from 'expo-router';
import { fonts, radius } from '../constants/design';
import { BRAND } from '../theme';
import { getBookmarkedCards } from '../services/bookmarks';
import NewsCardComponent from '../components/cards/NewsCard';
import CommentsSheet from '../components/CommentsSheet';

const SCREEN_H = Dimensions.get('window').height;
const SCREEN_W = Dimensions.get('window').width;
const NUM_COLS = 3;
const ITEM_GAP = 2;
const ITEM_SIZE = (SCREEN_W - ITEM_GAP * (NUM_COLS - 1)) / NUM_COLS;

export default function SavedScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { colors } = useTheme();
  const { getToken, userId, isLoaded } = useAuth();

  const [cards, setCards] = useState<NewsCard[]>([]);
  const [ideas, setIdeas] = useState<Idea[]>([]);
  const [tab, setTab] = useState<'ideas' | 'stories'>('ideas');
  const [loading, setLoading] = useState(true);
  const [openIndex, setOpenIndex] = useState<number | null>(null);
  const [commentsCardId, setCommentsCardId] = useState<string | null>(null);
  const onCommentAddedRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    if (!isLoaded || !userId) return;
    (async () => {
      try {
        const token = await getToken({ template: 'supabase' });
        const [data, saved] = await Promise.all([getBookmarkedCards(token, userId), getSavedIdeas(token, userId).catch(() => [])]);
        setCards(data);
        setIdeas(saved);
      } catch {}
      setLoading(false);
    })();
  }, [isLoaded, userId]);

  useFocusEffect(useCallback(() => {
    if (!isLoaded || !userId) return;
    getToken({ template: 'supabase' }).then((t) => getSavedIdeas(t, userId)).then(setIdeas).catch(() => {});
  }, [isLoaded, userId]));

  // Hardware back closes feed before exiting screen
  useEffect(() => {
    if (openIndex === null) return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      setOpenIndex(null);
      return true;
    });
    return () => sub.remove();
  }, [openIndex]);

  // ── Feed view ────────────────────────────────────────────────────────────
  if (openIndex !== null) {
    return (
      <View style={[styles.container, { backgroundColor: colors.bg }]}>
        <FlatList
          data={cards}
          keyExtractor={(item) => item.id}
          pagingEnabled
          showsVerticalScrollIndicator={false}
          initialScrollIndex={openIndex}
          getItemLayout={(_, index) => ({
            length: SCREEN_H,
            offset: SCREEN_H * index,
            index,
          })}
          renderItem={({ item }) => (
            <View style={{ height: SCREEN_H }}>
              <NewsCardComponent
                card={item}
                onOpenComments={(id, cb) => { onCommentAddedRef.current = cb; setCommentsCardId(id); }}
              />
            </View>
          )}
        />
        <View
          style={[styles.feedOverlay, { top: insets.top + 8 }]}
          pointerEvents="box-none"
        >
          <TouchableOpacity
            style={styles.overlayBackBtn}
            onPress={() => setOpenIndex(null)}
            activeOpacity={0.8}
            accessibilityRole="button"
            accessibilityLabel="Back to saved"
          >
            <ArrowLeft size={20} color="#FFFFFF" strokeWidth={2.2} />
          </TouchableOpacity>
          <View style={styles.overlayTitlePill}>
            <Text style={styles.overlayTitleText}>Saved</Text>
          </View>
        </View>
        {commentsCardId && (
          <CommentsSheet cardId={commentsCardId} onClose={() => setCommentsCardId(null)} onCommentAdded={() => onCommentAddedRef.current?.()} />
        )}
      </View>
    );
  }

  // ── Grid view ────────────────────────────────────────────────────────────
  return (
    <View style={[styles.container, { backgroundColor: colors.bg, paddingTop: insets.top }]}>
      <View style={[styles.header, { borderBottomColor: colors.border }]}>
        <TouchableOpacity onPress={() => router.back()} style={styles.headerBtn} activeOpacity={0.7} accessibilityRole="button" accessibilityLabel="Back">
          <ChevronLeft size={24} color={colors.text} strokeWidth={2} />
        </TouchableOpacity>
        <Text style={[styles.headerTitle, { color: colors.text }]}>Saved</Text>
        <View style={styles.headerBtn} />
      </View>

      <View style={styles.segment}>
        {(['ideas', 'stories'] as const).map((k) => (
          <TouchableOpacity key={k} onPress={() => setTab(k)} style={[styles.segBtn, { backgroundColor: tab === k ? BRAND.honey : 'transparent', borderColor: colors.border }]} activeOpacity={0.8} accessibilityRole="tab" accessibilityState={{ selected: tab === k }}>
            <Text style={[styles.segText, { color: tab === k ? BRAND.onHoney : colors.text }]}>
              {k === 'ideas' ? `Ideas (${ideas.length})` : `Stories (${cards.length})`}
            </Text>
          </TouchableOpacity>
        ))}
      </View>

      {!loading && tab === 'ideas' ? (
        ideas.length === 0 ? (
          <View style={styles.centered}>
            <Text style={[styles.emptyTitle, { color: colors.text }]}>No saved ideas</Text>
            <Text style={[styles.emptySubtitle, { color: colors.muted }]}>Tap Save at the end of any idea to keep it here.</Text>
          </View>
        ) : (
          <FlatList
            data={ideas}
            keyExtractor={(i) => i.id}
            contentContainerStyle={{ padding: 16, paddingBottom: insets.bottom + 20, gap: 10 }}
            renderItem={({ item }) => (
              <TouchableOpacity onPress={() => router.push({ pathname: '/idea', params: { id: item.id } })} activeOpacity={0.85} style={[styles.ideaRow, { backgroundColor: colors.card, borderColor: colors.border }]} accessibilityRole="button" accessibilityLabel={`${IDEA_KIND_LABEL[item.kind]}: ${item.title}`}>
                <View style={{ flex: 1 }}>
                  <Text style={[styles.ideaKind, { color: colors.brand }]}>{IDEA_KIND_LABEL[item.kind].toUpperCase()}</Text>
                  <Text style={[styles.ideaTitle, { color: colors.text }]} numberOfLines={3}>{item.title}</Text>
                </View>
                {coverOf(item) && <Image source={{ uri: coverOf(item)!.url }} style={styles.ideaThumb} contentFit="cover" transition={150} />}
              </TouchableOpacity>
            )}
          />
        )
      ) : loading ? (
        <View style={styles.centered}>
          <ActivityIndicator color={colors.accent} size="large" />
        </View>
      ) : cards.length === 0 ? (
        <View style={styles.centered}>
          <Text style={[styles.emptyTitle, { color: colors.text }]}>No saved articles</Text>
          <Text style={[styles.emptySubtitle, { color: colors.muted }]}>
            Tap the bookmark icon on any card to save it.
          </Text>
        </View>
      ) : (
        <FlatList
          data={cards}
          numColumns={NUM_COLS}
          keyExtractor={(item) => item.id}
          showsVerticalScrollIndicator={false}
          contentContainerStyle={{ paddingBottom: insets.bottom + 20 }}
          columnWrapperStyle={styles.row}
          renderItem={({ item, index }) => (
            <TouchableOpacity
              style={styles.cell}
              onPress={() => setOpenIndex(index)}
              activeOpacity={0.85}
              accessibilityRole="button"
              accessibilityLabel={item.headline}
            >
              <Thumb uri={item.image_url} category={item.category} recyclingKey={item.id} style={styles.thumb} />
            </TouchableOpacity>
          )}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 8,
    paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  headerBtn: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTitle: {
    fontSize: 17,
    fontWeight: '700',
  },
  centered: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingHorizontal: 32,
  },
  emptyTitle: { fontSize: 17, fontWeight: '700' },
  emptySubtitle: { fontSize: 14, textAlign: 'center' },
  row: { gap: ITEM_GAP, marginBottom: ITEM_GAP },
  segment: { flexDirection: 'row', gap: 8, paddingHorizontal: 16, paddingVertical: 12 },
  segBtn: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: radius.pill, borderWidth: StyleSheet.hairlineWidth },
  segText: { fontSize: 13, fontWeight: '600' },
  ideaRow: { padding: 14, borderRadius: radius.lg, borderWidth: StyleSheet.hairlineWidth, flexDirection: 'row', alignItems: 'center', gap: 12 },
  ideaThumb: { width: 64, height: 64, borderRadius: 10 },
  ideaKind: { fontSize: 10.5, fontWeight: '800', letterSpacing: 0.8 },
  ideaTitle: { fontFamily: fonts.serifSemiBold, fontSize: 19, lineHeight: 24 },
  cell: { width: ITEM_SIZE },
  thumb: { width: ITEM_SIZE, height: ITEM_SIZE },
  // Feed overlay controls
  feedOverlay: {
    position: 'absolute',
    left: 16,
    right: 16,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    zIndex: 100,
    pointerEvents: 'box-none',
  },
  overlayBackBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: 'rgba(0,0,0,0.55)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  overlayTitlePill: {
    backgroundColor: 'rgba(0,0,0,0.45)',
    borderRadius: 20,
    paddingHorizontal: 14,
    paddingVertical: 7,
  },
  overlayTitleText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '700',
  },
});
