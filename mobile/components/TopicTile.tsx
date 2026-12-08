import React, { useEffect, useRef } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Reanimated, { FadeIn, useAnimatedStyle, useSharedValue, withSequence, withTiming } from 'react-native-reanimated';
import { Check, ChevronRight } from 'lucide-react-native';
import { Category } from '../types';
import { CATEGORY_DESCRIPTIONS, CATEGORY_ICONS } from '../constants/categories';
import { radius, space, type } from '../constants/design';
import { catLabel } from '../lib/format';
import { useTheme } from '../theme';
import PressableScale from './ui/PressableScale';

/** One topic tile. Tap toggles it; the arrow opens that topic's feed. */
export default function TopicTile({
  cat, selected, onToggle, onExplore, shakeKey = 0,
}: {
  cat: Category; selected: boolean; onToggle: () => void; onExplore?: () => void; shakeKey?: number;
}) {
  const { colors, isDark } = useTheme();
  const shake = useSharedValue(0);
  const first = useRef(true);

  // Small horizontal shake when the user tries to drop below the minimum.
  useEffect(() => {
    if (first.current) { first.current = false; return; }
    shake.value = withSequence(
      withTiming(-6, { duration: 50 }), withTiming(6, { duration: 50 }),
      withTiming(-4, { duration: 50 }), withTiming(0, { duration: 50 }),
    );
  }, [shakeKey]);
  const shakeStyle = useAnimatedStyle(() => ({ transform: [{ translateX: shake.value }] }));

  // Monochrome, light touch: a selected tile gets a faint ink tint, a solid ink border and
  // a filled tick. Emoji and text keep full contrast in both states.
  const ink = colors.text;
  const bg = selected ? (isDark ? 'rgba(255,255,255,0.10)' : 'rgba(0,0,0,0.055)') : colors.card;
  const border = selected ? ink : colors.border;
  const fg = colors.text;
  const sub = colors.muted;

  return (
    <Reanimated.View style={[styles.tileWrap, shakeStyle]}>
      <PressableScale
        onPress={onToggle}
        style={[styles.tile, { backgroundColor: bg, borderColor: border }]}
        accessibilityRole="checkbox"
        accessibilityState={{ checked: selected }}
        accessibilityLabel={`${catLabel(cat)}. ${CATEGORY_DESCRIPTIONS[cat]}`}
      >
        <View style={styles.tileTop}>
          <Text style={styles.tileEmoji} maxFontSizeMultiplier={1.2}>{CATEGORY_ICONS[cat]}</Text>
          <View style={[styles.check, selected ? { backgroundColor: ink, borderColor: ink } : { borderColor: colors.border }]}>
            {selected && (
              <Reanimated.View entering={FadeIn.duration(150)}>
                <Check size={13} color={colors.bg} strokeWidth={3.2} />
              </Reanimated.View>
            )}
          </View>
        </View>
        <Text style={[type.callout, styles.tileName, { color: fg }]} maxFontSizeMultiplier={1.3}>
          {catLabel(cat)}
        </Text>
        <Text style={[type.caption, { color: sub }]} numberOfLines={2} maxFontSizeMultiplier={1.3}>
          {CATEGORY_DESCRIPTIONS[cat]}
        </Text>
      </PressableScale>
      {onExplore && <PressableScale
        onPress={onExplore}
        style={styles.explore}
        hitSlop={8}
        accessibilityRole="link"
        accessibilityLabel={`Open ${catLabel(cat)} feed`}
      >
        <ChevronRight size={16} color={colors.muted} strokeWidth={2.2} />
      </PressableScale>}
    </Reanimated.View>
  );
}

const styles = StyleSheet.create({
  tileWrap: { width: '48.5%' },
  tile: {
    borderWidth: 1.5,
    borderRadius: radius.lg,
    padding: space.md,
    minHeight: 124,
    gap: 2,
  },
  tileTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: space.xs },
  tileEmoji: { fontSize: 26 },
  check: {
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tileName: { fontSize: 16 },
  explore: { position: 'absolute', right: space.xs, bottom: space.xs, padding: space.xs },
});
