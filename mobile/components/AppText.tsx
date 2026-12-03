import React from 'react';
import { Text, TextStyle, StyleSheet } from 'react-native';
import type { TextProps } from 'react-native';

const WEIGHT_TO_FAMILY: Record<string, string> = {
  '100': 'DMSans_400Regular',
  '200': 'DMSans_400Regular',
  '300': 'DMSans_400Regular',
  '400': 'DMSans_400Regular',
  normal: 'DMSans_400Regular',
  '500': 'DMSans_500Medium',
  '600': 'DMSans_600SemiBold',
  '700': 'DMSans_700Bold',
  bold: 'DMSans_700Bold',
  '800': 'DMSans_800ExtraBold',
  '900': 'DMSans_900Black',
};

function resolveFontFamily(style: TextProps['style']): string {
  const flat = StyleSheet.flatten(style) as TextStyle | undefined;
  const weight = flat?.fontWeight;
  return WEIGHT_TO_FAMILY[weight as string] ?? 'DMSans_400Regular';
}

export default function AppText({ style, ...props }: TextProps) {
  const fontFamily = resolveFontFamily(style);
  const flat = StyleSheet.flatten(style) as TextStyle | undefined;
  return <Text {...props} style={[flat, { fontFamily }]} />;
}
