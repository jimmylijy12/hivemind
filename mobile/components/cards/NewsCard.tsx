import React, { memo, useState } from 'react';
import { Text, View, StyleSheet } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAuth } from '@clerk/clerk-expo';
import { NewsCard as NewsCardType } from '../../types';
import { useCardEngagement } from '../../services/engagement';
import { scaledLineHeight, space, type } from '../../constants/design';
import { useTheme } from '../../theme';
import { ActionRow, CardImage, DoubleTapLayer, MetaRow, cardLayout } from './CardParts';

interface Props {
  card: NewsCardType;
  onOpenComments: (cardId: string, onCommentAdded: () => void) => void;
}


function NewsCard({ card, onOpenComments }: Props) {
  const { isDark, colors } = useTheme();
  const insets = useSafeAreaInsets();
  const { getToken, userId } = useAuth();
  const eng = useCardEngagement(card.id, userId, getToken);
  const [bodyLines, setBodyLines] = useState<number | undefined>(undefined);

  const primaryText = isDark ? '#FFFFFF' : '#111111';
  const secondaryText = isDark ? 'rgba(255,255,255,0.55)' : 'rgba(0,0,0,0.5)';
  const bodyText = isDark ? 'rgba(255,255,255,0.82)' : 'rgba(0,0,0,0.74)';

  return (
    <View style={cardLayout.card}>
      <View style={cardLayout.imageArea}>
        <CardImage news={card} />
      </View>

      <DoubleTapLayer style={cardLayout.imageTouchLayer} onDoubleTap={eng.like} />


      <View style={[cardLayout.textPanel, { backgroundColor: colors.bg, paddingBottom: insets.bottom + 66 }]}>
        <MetaRow news={card} muted={secondaryText} />
        <Text
          maxFontSizeMultiplier={1.25}
          style={[type.headline, styles.headline, { color: primaryText }]}
          numberOfLines={4}
          accessibilityRole="header"
        >
          {card.headline}
        </Text>
        {/* Body takes whatever space is left and truncates on a whole line. */}
        <View
          style={styles.bodyWrap}
          onLayout={(e) => setBodyLines(Math.max(1, Math.floor(e.nativeEvent.layout.height / scaledLineHeight(type.body.lineHeight))))}
        >
          <Text
            maxFontSizeMultiplier={1.25}
            style={[type.body, { color: bodyText }]}
            numberOfLines={bodyLines}
            ellipsizeMode="tail"
          >
            {card.body}
          </Text>
        </View>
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
      </View>
    </View>
  );
}

export default memo(NewsCard);

const styles = StyleSheet.create({
  headline: { marginBottom: space.sm },
  bodyWrap: { flex: 1, overflow: 'hidden', marginBottom: space.md },
});
