import React, { memo, useContext, useState } from 'react';
import { Text, View, StyleSheet } from 'react-native';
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
});
