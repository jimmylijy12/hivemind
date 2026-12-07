import React, { forwardRef } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { NewsCard } from '../types';
import { fonts } from '../constants/design';
import { BRAND } from '../theme';
import { CATEGORY_ICONS } from '../constants/categories';
import { catLabel, displaySource } from '../lib/format';

/**
 * Image shared with a story (captured off-screen with react-native-view-shot). 4:5, so
 * Instagram, iMessage and WhatsApp show it uncropped. Photo on top, serif headline below,
 * brand at the foot. The link is shared alongside it as text.
 */
const ShareNewsCard = forwardRef<View, { news: NewsCard; onImageReady?: () => void }>(({ news, onImageReady }, ref) => (
  <View ref={ref} collapsable={false} style={styles.card}>
    <View style={styles.photo}>
      {news.image_url ? (
        <Image
          source={{ uri: news.image_url }}
          style={StyleSheet.absoluteFillObject}
          contentFit="cover"
          cachePolicy="memory-disk"
          onLoad={onImageReady}
          onError={onImageReady}
        />
      ) : (
        <View style={[StyleSheet.absoluteFillObject, styles.fallback]}>
          <Text style={styles.fallbackEmoji}>{CATEGORY_ICONS[news.category] ?? '📰'}</Text>
        </View>
      )}
      <LinearGradient colors={['rgba(11,11,12,0)', '#0B0B0C']} style={styles.photoFade} />
    </View>
    <View style={styles.body}>
      <Text style={styles.kicker}>{catLabel(news.category)} · {displaySource(news.source_name)}</Text>
      <Text style={styles.headline} numberOfLines={4}>{news.headline}</Text>
    </View>
    <View style={styles.footer}>
      <Text style={styles.brand}>HiveMind</Text>
      <Text style={styles.url}>hivemindnews.xyz</Text>
    </View>
  </View>
));

export default ShareNewsCard;

const styles = StyleSheet.create({
  card: { width: 360, height: 450, backgroundColor: '#0B0B0C', borderRadius: 28, overflow: 'hidden' },
  photo: { height: 210 },
  photoFade: { position: 'absolute', left: 0, right: 0, bottom: 0, height: 90 },
  fallback: { alignItems: 'center', justifyContent: 'center', backgroundColor: '#1A1A1C' },
  fallbackEmoji: { fontSize: 72 },
  body: { flex: 1, paddingHorizontal: 26, paddingTop: 4, gap: 10 },
  kicker: { fontSize: 12, fontWeight: '800', letterSpacing: 1, textTransform: 'uppercase', color: BRAND.honey },
  headline: { fontFamily: fonts.serifBold, fontSize: 27, lineHeight: 32, color: '#FFFFFF', letterSpacing: -0.4 },
  footer: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 26,
    paddingBottom: 24,
  },
  brand: { fontFamily: fonts.serifBold, fontSize: 18, color: '#FFFFFF' },
  url: { fontSize: 12, fontWeight: '600', color: 'rgba(255,255,255,0.5)' },
});
