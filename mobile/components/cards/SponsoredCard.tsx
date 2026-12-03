import React from 'react';
import { Text, View, TouchableOpacity, StyleSheet, Linking } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '../../theme';
import { SponsoredCard as SponsoredCardType } from '../../types';

export default function SponsoredCard({ card }: { card: SponsoredCardType }) {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();

  return (
    <View style={[styles.card, { backgroundColor: colors.card }]}>
      {/* Image area placeholder */}
      <View style={[styles.imageArea, { backgroundColor: colors.border }]}>
        <View style={[styles.sponsoredBadge, { top: insets.top + 64 }]}>
          <Text style={styles.sponsoredBadgeText}>SPONSORED</Text>
        </View>
      </View>

      {/* Text panel */}
      <View style={[styles.textPanel, { backgroundColor: colors.card, paddingBottom: insets.bottom + 80 }]}>
        <Text style={[styles.source, { color: colors.accent }]} numberOfLines={1}>
          {card.source_name}
        </Text>
        <Text style={[styles.headline, { color: colors.text }]} numberOfLines={3}>
          {card.headline}
        </Text>
        <Text style={[styles.body, { color: colors.muted }]} numberOfLines={4}>
          {card.body}
        </Text>
        <TouchableOpacity
          style={[styles.ctaBtn, { backgroundColor: colors.accent }]}
          activeOpacity={0.8}
          onPress={() => card.cta_url && Linking.openURL(card.cta_url)}
        >
          <Text style={styles.ctaText}>{card.cta_label}</Text>
        </TouchableOpacity>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    flex: 1,
    overflow: 'hidden',
  },
  imageArea: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: '54%',
    overflow: 'hidden',
  },
  sponsoredBadge: {
    position: 'absolute',
    left: 14,
    backgroundColor: 'rgba(0,0,0,0.55)',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 6,
  },
  sponsoredBadgeText: {
    color: '#FFFFFF',
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.5,
  },
  textPanel: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    top: '44%',
    paddingHorizontal: 18,
    paddingTop: 20,
    gap: 10,
  },
  source: {
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: 0.5,
    textTransform: 'uppercase',
  },
  headline: {
    fontSize: 22,
    fontWeight: '800',
    lineHeight: 28,
    letterSpacing: -0.3,
  },
  body: {
    fontSize: 14,
    lineHeight: 21,
    flex: 1,
  },
  ctaBtn: {
    borderRadius: 14,
    paddingVertical: 15,
    alignItems: 'center',
    marginTop: 4,
  },
  ctaText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '800',
  },
});
