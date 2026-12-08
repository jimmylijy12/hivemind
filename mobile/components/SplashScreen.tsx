import React, { useEffect, useRef, useState } from 'react';
import { View, Text, Animated, StyleSheet, LayoutChangeEvent, Dimensions } from 'react-native';
import { useTheme } from '../theme';
import { fonts } from '../constants/design';

const WORD = 'HiveMind';
const CHARS = WORD.split('');
const SCREEN_H = Dimensions.get('window').height;

interface Props {
  onFinish: () => void;
}

export default function SplashScreen({ onFinish }: Props) {
  const { colors } = useTheme();

  // Character measurement
  const charWidths = useRef<number[]>(new Array(CHARS.length).fill(0));
  const measuredCount = useRef(0);
  const [offsets, setOffsets] = useState<number[] | null>(null);

  // Phase: 'drop' → H falls from top; 'expand' → full word slides out
  const [phase, setPhase] = useState<'drop' | 'expand'>('drop');

  const hDropY    = useRef(new Animated.Value(-SCREEN_H * 0.55)).current;
  const hOpacity  = useRef(new Animated.Value(0)).current;
  const progress  = useRef(new Animated.Value(0)).current;
  const screenOpacity = useRef(new Animated.Value(1)).current;
  const timerRef  = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Measure each character so slide offsets are pixel-perfect
  const onCharLayout = (i: number, e: LayoutChangeEvent) => {
    charWidths.current[i] = e.nativeEvent.layout.width;
    if (++measuredCount.current === CHARS.length) {
      const totalW = charWidths.current.reduce((s, w) => s + w, 0);
      const halfW  = totalW / 2;
      let cursor = 0;
      setOffsets(
        CHARS.map((_, idx) => {
          const center = cursor + charWidths.current[idx] / 2;
          cursor += charWidths.current[idx];
          return halfW - center; // positive = starts right of final pos (slides left)
        })
      );
    }
  };

  useEffect(() => {
    if (!offsets) return;

    // ── Phase 1: H fades in while dropping from above ──────────────────────
    timerRef.current = setTimeout(() => {
      Animated.parallel([
        Animated.timing(hOpacity, { toValue: 1, duration: 100, useNativeDriver: true }),
        Animated.spring(hDropY, {
          toValue: 0,
          tension: 80,
          friction: 7,
          useNativeDriver: true,
        }),
      ]).start(() => {
        timerRef.current = setTimeout(() => {
          setPhase('expand');

          // ── Phase 2: all letters spring out from centre ─────────────────
          Animated.spring(progress, {
            toValue: 1,
            tension: 130,
            friction: 9,
            useNativeDriver: true,
          }).start(() => {
            timerRef.current = setTimeout(() => {
              Animated.timing(screenOpacity, {
                toValue: 0,
                duration: 350,
                useNativeDriver: true,
              }).start(() => onFinish());
            }, 850);
          });
        }, 20);
      });
    }, 60);

    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, [offsets]);

  // Other chars fade in during the first 30% of the spring
  const othersOpacity = progress.interpolate({
    inputRange: [0, 0.3],
    outputRange: [0, 1],
    extrapolate: 'clamp',
  });

  return (
    <Animated.View
      pointerEvents="none"
      style={[StyleSheet.absoluteFillObject, styles.center, { backgroundColor: colors.bg, opacity: screenOpacity }]}
    >
      {/* Invisible measurement row — always rendered on first pass */}
      {!offsets && (
        <View style={styles.row}>
          {CHARS.map((char, i) => (
            <Text
              key={i}
              style={[styles.wordmark, { color: 'transparent' }]}
              onLayout={(e) => onCharLayout(i, e)}
            >
              {char}
            </Text>
          ))}
        </View>
      )}

      {/* Phase 1 — H drops from top */}
      {phase === 'drop' && offsets && (
        <Animated.Text
          style={[styles.wordmark, {
            color: colors.text,
            opacity: hOpacity,
            transform: [{ translateY: hDropY }],
          }]}
        >
          H
        </Animated.Text>
      )}

      {/* Phase 2 — full word slides out from centre */}
      {phase === 'expand' && offsets && (
        <View style={styles.row}>
          {CHARS.map((char, i) => {
            const translateX = progress.interpolate({
              inputRange: [0, 1],
              outputRange: [offsets[i], 0],
            });
            return (
              <Animated.Text
                key={i}
                style={[styles.wordmark, {
                  color: colors.text,
                  opacity: i === 0 ? 1 : othersOpacity,
                  transform: [{ translateX }],
                }]}
              >
                {char}
              </Animated.Text>
            );
          })}
        </View>
      )}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  center: {
    zIndex: 9999,
    alignItems: 'center',
    justifyContent: 'center',
  },
  row: {
    flexDirection: 'row',
    alignItems: 'baseline',
  },
  wordmark: {
    fontFamily: fonts.wordmark,
    fontSize: 56,
    letterSpacing: -1.5,
  },
});
