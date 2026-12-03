import React, { useState, useEffect, useRef } from 'react';
import { Text, View, FlatList, Image, TouchableOpacity, StyleSheet, ActivityIndicator, BackHandler, Dimensions } from 'react-native';
import { useRouter } from 'expo-router';
import { useAuth } from '@clerk/clerk-expo';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ChevronLeft, ArrowLeft } from 'lucide-react-native';
import { useTheme } from '../theme';
import { NewsCard } from '../types';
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
  const [loading, setLoading] = useState(true);
  const [openIndex, setOpenIndex] = useState<number | null>(null);
  const [commentsCardId, setCommentsCardId] = useState<string | null>(null);
  const onCommentAddedRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    if (!isLoaded || !userId) return;
    (async () => {
      try {
        const token = await getToken({ template: 'supabase' });
        const data = await getBookmarkedCards(token, userId);
        setCards(data);
      } catch {}
      setLoading(false);
    })();
  }, [isLoaded, userId]);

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
        <TouchableOpacity onPress={() => router.back()} style={styles.headerBtn} activeOpacity={0.7}>
          <ChevronLeft size={24} color={colors.text} strokeWidth={2} />
        </TouchableOpacity>
        <Text style={[styles.headerTitle, { color: colors.text }]}>Saved Articles</Text>
        <View style={styles.headerBtn} />
      </View>

      {loading ? (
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
            >
              {item.image_url ? (
                <Image
                  source={{ uri: item.image_url }}
                  style={styles.thumb}
                  resizeMode="cover"
                />
              ) : (
                <View style={[styles.thumb, styles.thumbPlaceholder, { backgroundColor: colors.border }]}>
                  <Text style={[styles.placeholderLabel, { color: colors.muted }]}>
                    {item.category?.slice(0, 2).toUpperCase() ?? '??'}
                  </Text>
                </View>
              )}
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
  cell: { width: ITEM_SIZE },
  thumb: { width: ITEM_SIZE, height: ITEM_SIZE },
  thumbPlaceholder: { alignItems: 'center', justifyContent: 'center' },
  placeholderLabel: { fontSize: 13, fontWeight: '700' },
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
