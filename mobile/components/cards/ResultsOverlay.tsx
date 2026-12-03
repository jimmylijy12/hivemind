import React, { useEffect, useState } from 'react';
import { Text, View, StyleSheet, Animated } from 'react-native';
import { useTheme } from '../../theme';

interface Props {
  percentage: number;
  visible: boolean;
}

export default function ResultsOverlay({ percentage, visible }: Props) {
  const { colors } = useTheme();
  const [display, setDisplay] = useState(0);

  useEffect(() => {
    if (!visible) {
      setDisplay(0);
      return;
    }
    const val = new Animated.Value(0);
    const listener = val.addListener(({ value }) => setDisplay(Math.round(value)));
    Animated.timing(val, {
      toValue: percentage,
      duration: 1000,
      useNativeDriver: false,
    }).start();
    return () => {
      val.removeListener(listener);
    };
  }, [visible, percentage]);

  if (!visible) return null;

  return (
    <View style={styles.overlay}>
      <View style={[styles.pill, { backgroundColor: colors.card }]}>
        <Text style={[styles.text, { color: colors.accent }]}>
          {display}% of users chose the same as you
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  overlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(0,0,0,0.55)',
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 10,
  },
  pill: {
    paddingHorizontal: 32,
    paddingVertical: 20,
    borderRadius: 999,
    marginHorizontal: 32,
  },
  text: {
    fontSize: 16,
    fontWeight: '700',
    textAlign: 'center',
  },
});
