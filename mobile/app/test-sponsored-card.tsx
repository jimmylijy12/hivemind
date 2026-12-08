import React from 'react';
import { View, TouchableOpacity, Text, StyleSheet, Dimensions } from 'react-native';
import { useRouter, useLocalSearchParams, Redirect } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ChevronLeft } from 'lucide-react-native';
import SponsoredCard from '../components/cards/SponsoredCard';
import { SPONSORED_CARDS } from '../constants/sponsored';
import { useTheme } from '../theme';

const SCREEN_H = Dimensions.get('window').height;

export default function TestSponsoredCardScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { colors } = useTheme();
  const { i } = useLocalSearchParams<{ i?: string }>();
  const card = SPONSORED_CARDS[Math.min(SPONSORED_CARDS.length - 1, Number(i ?? 0) || 0)];
  if (!__DEV__) return <Redirect href="/" />;

  return (
    <View style={[styles.container, { backgroundColor: colors.bg }]}>
      <View style={{ height: SCREEN_H - insets.bottom - 60 }}>
        <SponsoredCard card={card} />
      </View>
      <View style={[styles.nav, { paddingBottom: insets.bottom + 8, borderTopColor: colors.border }]}>
        <TouchableOpacity onPress={() => router.back()} style={styles.navBtn}>
          <ChevronLeft size={20} color={colors.text} strokeWidth={2} />
          <Text style={[styles.navLabel, { color: colors.text }]}>Back</Text>
        </TouchableOpacity>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  nav: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingTop: 12,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  navBtn: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  navLabel: { fontSize: 15 },
});
