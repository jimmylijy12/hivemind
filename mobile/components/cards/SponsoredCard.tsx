import React, { memo, useContext } from 'react';
import { Text, View, StyleSheet, Linking, Share } from 'react-native';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import { BRAND, useTheme } from '../../theme';
import { SponsoredCard as SponsoredCardType } from '../../types';
import { radius, space, type } from '../../constants/design';
import PressableScale from '../ui/PressableScale';
import { CardBottomSpace, cardLayout } from './CardParts';

function SponsoredCard({ card }: { card: SponsoredCardType }) {
  const { colors, isDark } = useTheme();
  const insets = useSafeAreaInsets();
  const barSpace = useContext(CardBottomSpace);
  const router = useRouter();
  const accent = card.accent ?? colors.accent;

  const onPress = () => {
    const url = card.cta_url;
    if (!url) return;
    if (url === 'share:') {
      Share.share({ message: 'I’ve been reading tech news and the stories behind it on HiveMind. Two minutes each: https://www.hivemindnews.xyz' }).catch(() => {});
    } else if (url.startsWith('/')) {
      router.push(url as any);
    } else {
      Linking.openURL(url).catch(() => {});
    }
  };

  return (
    <View style={[cardLayout.card, { backgroundColor: colors.bg }]}>
      <LinearGradient
        colors={[accent + (isDark ? '55' : '40'), accent + '10']}
        style={[cardLayout.imageArea, styles.hero]}
      >
        {card.emoji ? (
          <Text style={styles.heroEmoji} maxFontSizeMultiplier={1.1}>{card.emoji}</Text>
        ) : null}
        <View style={[styles.badge, { top: insets.top + 66 }]}>
          <Text style={[type.overline, styles.badgeText]} maxFontSizeMultiplier={1.2}>
            {card.house ? 'From HiveMind' : 'Sponsored'}
          </Text>
        </View>
      </LinearGradient>

      <View style={[cardLayout.textPanel, styles.panel, { backgroundColor: colors.bg, paddingBottom: insets.bottom + barSpace + space.md }]}>
        <Text style={[type.overline, { color: accent }]} numberOfLines={1} maxFontSizeMultiplier={1.2}>
          {card.source_name}
        </Text>
        <Text style={[type.headline, { color: colors.text }]} numberOfLines={3} maxFontSizeMultiplier={1.25}>
          {card.headline}
        </Text>
        <Text style={[type.body, styles.body, { color: colors.muted }]} numberOfLines={4} maxFontSizeMultiplier={1.25}>
          {card.body}
        </Text>
        <PressableScale
          style={[styles.cta, { backgroundColor: accent }]}
          haptic
          onPress={onPress}
          accessibilityRole={card.cta_url.startsWith('http') ? 'link' : 'button'}
          accessibilityLabel={card.house ? card.cta_label : `${card.cta_label}, sponsored by ${card.source_name}`}
        >
          <Text style={[type.callout, { color: card.accent ? BRAND.onHoney : colors.bg }]} maxFontSizeMultiplier={1.2}>
            {card.cta_label}
          </Text>
        </PressableScale>
      </View>
    </View>
  );
}

export default memo(SponsoredCard);

const styles = StyleSheet.create({
  hero: { alignItems: 'center', justifyContent: 'center' },
  heroEmoji: { fontSize: 96 },
  badge: {
    position: 'absolute',
    left: space.lg,
    backgroundColor: 'rgba(0,0,0,0.5)',
    paddingHorizontal: space.sm,
    paddingVertical: 5,
    borderRadius: radius.pill,
  },
  badgeText: { color: '#FFFFFF' },
  panel: { gap: space.sm },
  body: { flex: 1 },
  cta: { borderRadius: radius.pill, minHeight: 52, alignItems: 'center', justifyContent: 'center' },
});
