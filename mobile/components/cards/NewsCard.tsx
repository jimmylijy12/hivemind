import React, { memo, useContext, useState } from 'react';
import { Text, View, StyleSheet, Pressable } from 'react-native';
import { useRouter } from 'expo-router';
import { Lightbulb, ChevronRight } from 'lucide-react-native';
import { useRelatedIdea } from '../../services/ideas';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAuth } from '@clerk/clerk-expo';
import { NewsCard as NewsCardType } from '../../types';
import { useCardEngagement } from '../../services/engagement';
import { space, type } from '../../constants/design';
import { useTheme } from '../../theme';
import Animated from 'react-native-reanimated';
import { ActionRow, CardImage, DoubleTapLayer, MetaRow, CardBottomSpace, EXPANDED_TOP, PANEL_TRANSITION, SummaryBody, cardLayout } from './CardParts';

interface Props {
  card: NewsCardType;
  onOpenComments: (cardId: string, onCommentAdded: () => void) => void;
}


function NewsCard({ card, onOpenComments }: Props) {
  const { isDark, colors } = useTheme();
  const insets = useSafeAreaInsets();
  const barSpace = useContext(CardBottomSpace);
  const { getToken, userId } = useAuth();
  const eng = useCardEngagement(card.id, userId, getToken);
  const [expanded, setExpanded] = useState(false);
  const related = useRelatedIdea(card.headline, card.body);
  const router = useRouter();

  const primaryText = isDark ? '#FFFFFF' : '#111111';
  const secondaryText = isDark ? 'rgba(255,255,255,0.55)' : 'rgba(0,0,0,0.5)';
  const bodyText = isDark ? 'rgba(255,255,255,0.82)' : 'rgba(0,0,0,0.74)';

  return (
    <View style={cardLayout.card}>
      <View style={cardLayout.imageArea}>
        <CardImage news={card} />
      </View>

      <DoubleTapLayer style={cardLayout.imageTouchLayer} onDoubleTap={eng.like} />


      <Animated.View
        layout={PANEL_TRANSITION}
        style={[cardLayout.textPanel, { backgroundColor: colors.bg, paddingBottom: insets.bottom + barSpace + space.md }, expanded && { top: insets.top + EXPANDED_TOP }]}
      >
        <MetaRow news={card} muted={secondaryText} />
        <Text
          maxFontSizeMultiplier={1.25}
          style={[type.headline, styles.headline, { color: primaryText }]}
          numberOfLines={4}
          accessibilityRole="header"
        >
          {card.headline}
        </Text>
        <SummaryBody
          text={card.body}
          color={bodyText}
          bg={colors.bg}
          accent={colors.brand}
          textStyle={type.body}
          expanded={expanded}
          onToggle={() => setExpanded((v) => !v)}
        />
        {related && !expanded && (
          <Pressable
            onPress={() => router.push({ pathname: '/idea', params: { id: related.id } })}
            style={[styles.related, { backgroundColor: isDark ? 'rgba(247,178,59,0.10)' : 'rgba(245,165,36,0.12)' }]}
            accessibilityRole="button"
            accessibilityLabel={`Related idea: ${related.title}`}
          >
            <Lightbulb size={15} color={colors.brand} strokeWidth={2.2} />
            <Text style={[styles.relatedText, { color: primaryText }]} numberOfLines={1}>
              <Text style={{ color: colors.brand, fontWeight: '700' }}>Related idea · </Text>{related.title}
            </Text>
            <ChevronRight size={15} color={secondaryText} />
          </Pressable>
        )}
        <View style={{ height: space.md }} />
        <ActionRow
          news={card}
          isDark={isDark}
          liked={eng.liked}
          likeCount={eng.likeCount}
          bookmarked={eng.bookmarked}
          commentCount={eng.commentCount}
          onLike={eng.toggleLike}
          onBookmark={eng.toggleBookmark}
          onComments={() => onOpenComments(card.id, eng.commentAdded)}
        />
      </Animated.View>
    </View>
  );
}

export default memo(NewsCard);

const styles = StyleSheet.create({
  headline: { marginBottom: space.sm },
  related: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: space.sm, paddingHorizontal: space.sm, paddingVertical: 9, borderRadius: 12 },
  relatedText: { flex: 1, fontSize: 13.5, lineHeight: 18 },
});
