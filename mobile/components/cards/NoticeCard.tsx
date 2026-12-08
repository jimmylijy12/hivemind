import React, { useContext } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ChevronsDown } from 'lucide-react-native';
import { useTheme } from '../../theme';
import { space, type } from '../../constants/design';
import { CardBottomSpace } from './CardParts';

/** Full-screen divider card, e.g. "You're all caught up" before the feed loops back to
 * stories the user has already seen. */
export default function NoticeCard({ title, body, emoji }: { title: string; body: string; emoji: string }) {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const barSpace = useContext(CardBottomSpace);
  return (
    <View
      style={[styles.card, { backgroundColor: colors.bg, paddingBottom: insets.bottom + barSpace + space.md }]}
      accessible
      accessibilityLabel={`${title}. ${body}`}
    >
      <Text style={styles.emoji} maxFontSizeMultiplier={1.2}>{emoji}</Text>
      <Text style={[styles.title, { color: colors.text }]} maxFontSizeMultiplier={1.3}>{title}</Text>
      <Text style={[styles.body, { color: colors.muted }]} maxFontSizeMultiplier={1.3}>{body}</Text>
      <View style={styles.hint}>
        <ChevronsDown size={22} color={colors.muted} strokeWidth={1.8} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 36, gap: 10 },
  emoji: { fontSize: 64, marginBottom: 6 },
  title: { ...type.title, fontSize: 26, lineHeight: 32, textAlign: 'center' },
  body: { fontSize: 15, lineHeight: 22, textAlign: 'center' },
  hint: { marginTop: 18 },
});
