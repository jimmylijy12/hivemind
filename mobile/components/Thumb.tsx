import React, { useState } from 'react';
import { StyleProp, View, Text, ViewStyle, StyleSheet } from 'react-native';
import { Image } from 'expo-image';
import { Category } from '../types';
import { CATEGORY_COLORS, CATEGORY_ICONS } from '../constants/categories';

/** Cached thumbnail that falls back to a category tile when the URL is missing or fails
 * to load (some old cards point at images that have since been cleaned up). */
export default function Thumb({
  uri,
  category,
  recyclingKey,
  style,
  iconSize = 26,
}: {
  uri: string | null | undefined;
  category: Category;
  recyclingKey?: string;
  style?: StyleProp<ViewStyle>;
  iconSize?: number;
}) {
  const [failedUri, setFailedUri] = useState<string | null>(null);
  const color = CATEGORY_COLORS[category] ?? '#888888';
  if (!uri || failedUri === uri) {
    return (
      <View style={[style, styles.fallback, { backgroundColor: color + '33' }]}>
        <Text style={{ fontSize: iconSize }}>{CATEGORY_ICONS[category] ?? '📰'}</Text>
      </View>
    );
  }
  return (
    <Image
      source={{ uri }}
      style={[style as any, { backgroundColor: color + '22' }]}
      contentFit="cover"
      cachePolicy="memory-disk"
      transition={150}
      recyclingKey={recyclingKey}
      onError={() => setFailedUri(uri)}
    />
  );
}

const styles = StyleSheet.create({
  fallback: { alignItems: 'center', justifyContent: 'center' },
});
