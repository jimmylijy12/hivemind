import React, { useState, useEffect, useRef } from 'react';
import { Text, View, Image, TouchableOpacity, StyleSheet, Share, Pressable } from 'react-native';
import * as WebBrowser from 'expo-web-browser';
import { Heart, MessageCircle, Share2, Bookmark } from 'lucide-react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAuth } from '@clerk/clerk-expo';
import { NewsCard as NewsCardType } from '../../types';
import { CATEGORY_COLORS } from '../../constants/categories';
import { getCommentCount } from '../../services/comments';
import { checkBookmark, addBookmark, removeBookmark } from '../../services/bookmarks';
import { useTheme } from '../../theme';

function timeAgo(dateStr: string): string {
  const diff = (Date.now() - new Date(dateStr).getTime()) / 1000;
  if (diff < 60) return `${Math.floor(diff)}s ago`;
  if (diff < 3600) return `${Math.floor(diff / 60)}m ago`;
  if (diff < 86400) return `${Math.floor(diff / 3600)}h ago`;
  return `${Math.floor(diff / 86400)}d ago`;
}

function fmtCount(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}K`;
  return String(n);
}

interface Props {
  card: NewsCardType;
  onOpenComments: (cardId: string, onCommentAdded: () => void) => void;
}

export default function NewsCard({ card, onOpenComments }: Props) {
  const { isDark, colors } = useTheme();
  const insets = useSafeAreaInsets();
  const { getToken, userId } = useAuth();
  const newsColor = CATEGORY_COLORS[card.category];

  const [liked, setLiked] = useState(false);
  const [likeCount, setLikeCount] = useState(0);
  const [bookmarked, setBookmarked] = useState(false);
  const [commentCount, setCommentCount] = useState(0);

  const panelBg = colors.bg;
  const primaryText = isDark ? '#FFFFFF' : '#000000';
  const secondaryText = isDark ? 'rgba(255,255,255,0.55)' : 'rgba(0,0,0,0.5)';
  const bodyText = isDark ? 'rgba(255,255,255,0.8)' : 'rgba(0,0,0,0.75)';

  useEffect(() => {
    getCommentCount(null, card.id).then(setCommentCount).catch(() => {});
  }, [card.id]);

  useEffect(() => {
    if (!userId) return;
    getToken({ template: 'supabase' })
      .then((tok) => checkBookmark(tok, userId, card.id))
      .then(setBookmarked)
      .catch(() => {});
  }, [card.id, userId]);

  const handleBookmark = async () => {
    if (!userId) return;
    const next = !bookmarked;
    setBookmarked(next);
    try {
      const token = await getToken({ template: 'supabase' });
      if (next) await addBookmark(token, userId, card.id);
      else await removeBookmark(token, userId, card.id);
    } catch {
      setBookmarked(!next);
    }
  };

  const lastTapRef = useRef<number>(0);

  const handleLike = () => {
    setLiked((v) => {
      setLikeCount((c) => (v ? c - 1 : c + 1));
      return !v;
    });
  };

  const handleImageTap = () => {
    const now = Date.now();
    if (now - lastTapRef.current < 300) handleLike();
    lastTapRef.current = now;
  };

  const handleShare = async () => {
    try { await Share.share({ message: `${card.headline}\n\n${card.source_url}` }); } catch {}
  };

  return (
    <View style={styles.card}>
      {/* Image area — top 46% of the card */}
      <View style={styles.imageArea}>
        {card.image_url ? (
          <Image source={{ uri: card.image_url }} style={StyleSheet.absoluteFillObject} resizeMode="cover" />
        ) : (
          <View style={[StyleSheet.absoluteFillObject, { backgroundColor: newsColor + '33', alignItems: 'center', justifyContent: 'center' }]}>
            <Text style={{ color: newsColor, fontSize: 28, fontWeight: '900', letterSpacing: 6 }}>
              {card.category.toUpperCase()}
            </Text>
          </View>
        )}
      </View>

      {/* Transparent touch layer over image for double-tap to like */}
      <Pressable style={styles.imageTouchLayer} onPress={handleImageTap} />

      {/* Right action bar — shifted up so all icons sit within the image zone */}
      <View style={[styles.rightBar, { top: insets.top + 56 }]}>
        <View style={styles.actionItem}>
          <TouchableOpacity onPress={handleLike} activeOpacity={0.8} style={styles.actionBtn}>
            <Heart size={28} color={liked ? '#EF4444' : '#FFFFFF'} fill={liked ? '#EF4444' : 'none'} strokeWidth={1.8} />
          </TouchableOpacity>
          <Text style={styles.actionCount}>{fmtCount(likeCount)}</Text>
        </View>

        <View style={styles.actionItem}>
          <TouchableOpacity onPress={() => onOpenComments(card.id, () => setCommentCount(c => c + 1))} activeOpacity={0.8} style={styles.actionBtn}>
            <MessageCircle size={28} color="#FFFFFF" strokeWidth={1.8} />
          </TouchableOpacity>
          <Text style={styles.actionCount}>{fmtCount(commentCount)}</Text>
        </View>

        <View style={styles.actionItem}>
          <TouchableOpacity onPress={handleBookmark} activeOpacity={0.8} style={styles.actionBtn}>
            <Bookmark size={26} color={bookmarked ? '#F5C518' : '#FFFFFF'} fill={bookmarked ? '#F5C518' : 'none'} strokeWidth={1.8} />
          </TouchableOpacity>
        </View>

        <View style={styles.actionItem}>
          <TouchableOpacity onPress={handleShare} activeOpacity={0.8} style={styles.actionBtn}>
            <Share2 size={26} color="#FFFFFF" strokeWidth={1.8} />
          </TouchableOpacity>
        </View>
      </View>

      {/* Text panel — 56% from bottom, starts at 44% (2% overlap with 46% image) */}
      <View style={[styles.textPanel, { backgroundColor: panelBg, paddingBottom: insets.bottom + 80 }]}>
        <View style={styles.metaRow}>
          <View style={[styles.categoryBadge, { backgroundColor: newsColor }]}>
            <Text style={styles.categoryBadgeText}>{card.category.toUpperCase()}</Text>
          </View>
          <Text style={[styles.sourceMeta, { color: secondaryText }]} numberOfLines={1}>
            {card.source_name} · {timeAgo(card.published_at)}
          </Text>
        </View>

        <Text style={[styles.headline, { color: primaryText }]}>{card.headline}</Text>
        <Text style={[styles.body, { color: bodyText }]}>{card.body}</Text>

        <TouchableOpacity
          style={[styles.readMoreBtn, { borderColor: isDark ? 'rgba(255,255,255,0.2)' : 'rgba(0,0,0,0.15)' }]}
          onPress={() => WebBrowser.openBrowserAsync(card.source_url)}
          activeOpacity={0.7}
        >
          <Text style={[styles.readMoreText, { color: primaryText }]}>Read Full Story →</Text>
        </TouchableOpacity>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    flex: 1,
    overflow: 'hidden',
    backgroundColor: '#111',
  },
  // Image occupies the top 46% of the card
  imageArea: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: '54%',
    overflow: 'hidden',
  },
  imageTouchLayer: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: '54%',
  },
  // Action bar sits in the image zone with extra bottom margin so all icons clear the text panel
  rightBar: {
    position: 'absolute',
    right: 14,
    bottom: '60%',
    alignItems: 'center',
    justifyContent: 'flex-end',
    gap: 6,
  },
  actionItem: {
    alignItems: 'center',
    gap: 3,
    marginBottom: 10,
  },
  actionBtn: {
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.5,
    shadowRadius: 3,
  },
  actionCount: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '700',
    textShadowColor: 'rgba(0,0,0,0.6)',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 3,
  },
  // Text panel: 56% from bottom, starts at 44% — 2% overlap with the 46% image
  textPanel: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    top: '44%',
    paddingHorizontal: 18,
    paddingTop: 16,
    borderTopLeftRadius: 12,
    borderTopRightRadius: 12,
    overflow: 'hidden',
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 10,
  },
  categoryBadge: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
    flexShrink: 0,
  },
  categoryBadgeText: {
    color: '#FFFFFF',
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.5,
  },
  sourceMeta: {
    fontSize: 12,
    fontWeight: '500',
    flex: 1,
  },
  headline: {
    fontSize: 22,
    fontWeight: '800',
    lineHeight: 28,
    marginBottom: 10,
  },
  body: {
    fontSize: 14,
    lineHeight: 21,
  },
  readMoreBtn: {
    alignSelf: 'flex-start',
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 14,
    paddingVertical: 9,
    marginTop: 10,
  },
  readMoreText: {
    fontSize: 13,
    fontWeight: '600',
  },
});
