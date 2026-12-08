import React, { useEffect, useRef, useCallback } from 'react';
import { Text, View, StyleSheet, Animated, TouchableOpacity, PanResponder } from 'react-native';
import { Image } from 'expo-image';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

interface Props {
  streakCount: number;
  visitedDates: string[];
  frozenDates?: string[];
  /** Extra line, e.g. "A streak freeze saved your streak". */
  note?: string | null;
  onDismiss: () => void;
}

const DAY_LABELS = ['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'];

function localDateString(date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function getMondayOfWeek(dateStr: string): string {
  const [y, mo, d] = dateStr.split('-').map(Number);
  const date = new Date(y, mo - 1, d);
  const dow = date.getDay();
  const diff = dow === 0 ? -6 : 1 - dow;
  date.setDate(date.getDate() + diff);
  return localDateString(date);
}

function addDays(dateStr: string, n: number): string {
  const [y, mo, d] = dateStr.split('-').map(Number);
  const date = new Date(y, mo - 1, d);
  date.setDate(date.getDate() + n);
  return localDateString(date);
}

function DayBadge({
  isToday,
  isVisited,
  isFrozen,
  fillAnim,
  badgeScale,
  checkScale,
}: {
  isToday: boolean;
  isVisited: boolean;
  isFrozen?: boolean;
  fillAnim: Animated.Value | null;
  badgeScale: Animated.Value | null;
  checkScale: Animated.Value | null;
}) {
  if (isToday && fillAnim && badgeScale && checkScale) {
    const bg = fillAnim.interpolate({
      inputRange: [0, 0.15, 1],
      outputRange: [
        'rgba(245,165,36,0)',
        'rgba(245,165,36,0.2)',
        'rgba(245,165,36,1)',
      ],
    });
    return (
      // outer: native driver (scale pop)
      <Animated.View style={{ transform: [{ scale: badgeScale }] }}>
        {/* middle: non-native driver (background color fill) */}
        <Animated.View style={[styles.badge, styles.badgeToday, { backgroundColor: bg }]}>
          {/* inner: native driver (checkmark spring in) */}
          <Animated.View style={{ transform: [{ scale: checkScale }] }}>
            <Text style={styles.checkmark}>✓</Text>
          </Animated.View>
        </Animated.View>
      </Animated.View>
    );
  }
  if (isFrozen) {
    return (
      <View style={[styles.badge, styles.badgeFrozen]} accessibilityLabel="Covered by a streak freeze">
        <Text style={styles.frozenIcon}>❄️</Text>
      </View>
    );
  }
  if (isVisited) {
    return (
      <View style={[styles.badge, styles.badgeFilled]}>
        <Text style={styles.checkmark}>✓</Text>
      </View>
    );
  }
  return <View style={[styles.badge, styles.badgeEmpty]} />;
}

export default function StreakBanner({ streakCount, visitedDates, frozenDates = [], note, onDismiss }: Props) {
  const insets = useSafeAreaInsets();

  // Entry slide-in + exit slide-out (native)
  const slideAnim = useRef(new Animated.Value(-260)).current;
  // Exit fade (native)
  const exitOpacity = useRef(new Animated.Value(1)).current;
  // Swipe gesture translation (native)
  const panY = useRef(new Animated.Value(0)).current;

  // Badge fill color — must be non-native (color interpolation)
  const fillAnim = useRef(new Animated.Value(0)).current;
  // Badge pop scale (native)
  const badgeScale = useRef(new Animated.Value(1)).current;
  // Checkmark spring-in scale (native)
  const checkScale = useRef(new Animated.Value(0)).current;

  const isDismissed = useRef(false);
  // Keep onDismiss current via ref so PanResponder closure never goes stale
  const onDismissRef = useRef(onDismiss);
  useEffect(() => { onDismissRef.current = onDismiss; }, [onDismiss]);

  // Single dismiss path: slide up + fade, then unmount
  const triggerDismiss = useCallback(() => {
    if (isDismissed.current) return;
    isDismissed.current = true;
    Animated.parallel([
      Animated.timing(slideAnim, {
        toValue: -280,
        duration: 260,
        useNativeDriver: true,
      }),
      Animated.timing(exitOpacity, {
        toValue: 0,
        duration: 200,
        useNativeDriver: true,
      }),
    ]).start(() => onDismissRef.current());
  }, []);

  // PanResponder: swipe up to dismiss, rubber-band if not enough
  const panResponder = useRef(
    PanResponder.create({
      // Don't steal tap — let TouchableOpacity handle it
      onStartShouldSetPanResponder: () => false,
      // Claim upward vertical drags
      onMoveShouldSetPanResponder: (_, gs) =>
        gs.dy < -6 && Math.abs(gs.dy) > Math.abs(gs.dx) * 1.2,
      onPanResponderMove: (_, gs) => {
        if (gs.dy < 0) panY.setValue(gs.dy);
      },
      onPanResponderRelease: (_, gs) => {
        if (isDismissed.current) return;
        if (gs.dy < -55 || gs.vy < -0.7) {
          // Crossed threshold — dismiss with swipe momentum
          isDismissed.current = true;
          Animated.parallel([
            Animated.timing(panY, {
              toValue: -300,
              duration: 200,
              useNativeDriver: true,
            }),
            Animated.timing(exitOpacity, {
              toValue: 0,
              duration: 160,
              useNativeDriver: true,
            }),
          ]).start(() => onDismissRef.current());
        } else {
          // Snap back
          Animated.spring(panY, {
            toValue: 0,
            useNativeDriver: true,
            tension: 120,
            friction: 10,
          }).start();
        }
      },
    })
  ).current;

  useEffect(() => {
    // Phase 1: banner springs in
    Animated.spring(slideAnim, {
      toValue: 0,
      useNativeDriver: true,
      tension: 70,
      friction: 9,
    }).start(() => {
      // Phase 2: badge fills teal, then pops, then checkmark springs in
      Animated.parallel([
        // Non-native: color fill
        Animated.timing(fillAnim, {
          toValue: 1,
          duration: 950,
          useNativeDriver: false,
        }),
        // Native: pop at ~75% of fill, then checkmark
        Animated.sequence([
          Animated.delay(700),
          Animated.spring(badgeScale, {
            toValue: 1.28,
            useNativeDriver: true,
            tension: 240,
            friction: 5,
          }),
          Animated.spring(badgeScale, {
            toValue: 1,
            useNativeDriver: true,
            tension: 240,
            friction: 9,
          }),
          Animated.spring(checkScale, {
            toValue: 1,
            useNativeDriver: true,
            tension: 180,
            friction: 6,
          }),
        ]),
      ]).start();
    });

    const timer = setTimeout(triggerDismiss, 6000);
    return () => { clearTimeout(timer); };
  }, []);

  const today = localDateString();
  const monday = getMondayOfWeek(today);
  const weekDates = DAY_LABELS.map((_, i) => addDays(monday, i));
  const visitedSet = new Set(visitedDates);
  const frozenSet = new Set(frozenDates);

  return (
    <Animated.View
      style={[
        styles.wrapper,
        {
          top: insets.top + 10,
          opacity: exitOpacity,
          transform: [{ translateY: slideAnim }, { translateY: panY }],
        },
      ]}
      {...panResponder.panHandlers}
    >
      <TouchableOpacity onPress={triggerDismiss} activeOpacity={0.97} style={styles.card}>
        {/* Header row */}
        <View style={styles.headerRow}>
          <View style={styles.flameWrap}>
            <Image
              source={require('../assets/fire.gif')}
              style={styles.flameImg}
              contentFit="contain"
            />
            <View style={styles.flameBadge}>
              <Text style={styles.flameBadgeText}>{streakCount}</Text>
            </View>
          </View>
          <View style={styles.titleBlock}>
            <Text style={styles.title}>Day {streakCount}</Text>
            <Text style={styles.subtitle}>{note ?? 'of your reading streak'}</Text>
          </View>
        </View>

        {/* 7-day week strip */}
        <View style={styles.weekRow}>
          {DAY_LABELS.map((label, i) => {
            const dateStr = weekDates[i];
            const isToday = dateStr === today;
            const isVisited = visitedSet.has(dateStr);
            return (
              <View key={label} style={styles.dayCol}>
                <Text style={[styles.dayLabel, isToday && styles.dayLabelToday]}>
                  {label}
                </Text>
                <DayBadge
                  isToday={isToday}
                  isVisited={isVisited}
                  isFrozen={!isVisited && frozenSet.has(dateStr)}
                  fillAnim={isToday ? fillAnim : null}
                  badgeScale={isToday ? badgeScale : null}
                  checkScale={isToday ? checkScale : null}
                />
              </View>
            );
          })}
        </View>
      </TouchableOpacity>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  badgeFrozen: { backgroundColor: 'rgba(125,211,252,0.25)', alignItems: 'center', justifyContent: 'center' },
  frozenIcon: { fontSize: 13 },
  wrapper: {
    position: 'absolute',
    left: 14,
    right: 14,
    zIndex: 1000,
  },
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: 22,
    paddingHorizontal: 18,
    paddingTop: 18,
    paddingBottom: 16,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 12 },
    shadowOpacity: 0.15,
    shadowRadius: 28,
    elevation: 16,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 18,
    gap: 14,
  },
  flameWrap: {
    width: 58,
    height: 64,
    alignItems: 'center',
    justifyContent: 'center',
  },
  flameImg: {
    width: 54,
    height: 54,
    backgroundColor: 'transparent',
  },
  flameBadge: {
    position: 'absolute',
    bottom: -2,
    right: -6,
    backgroundColor: '#FF6B35',
    borderRadius: 11,
    minWidth: 22,
    height: 22,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 5,
    borderWidth: 2.5,
    borderColor: '#FFFFFF',
  },
  flameBadgeText: {
    color: '#FFFFFF',
    fontSize: 11,
    fontWeight: '800',
  },
  titleBlock: {
    flex: 1,
  },
  title: {
    fontSize: 20,
    fontWeight: '800',
    color: '#111111',
    lineHeight: 24,
  },
  subtitle: {
    fontSize: 14,
    fontWeight: '500',
    color: '#666666',
    marginTop: 1,
  },
  weekRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  dayCol: {
    alignItems: 'center',
    gap: 8,
  },
  dayLabel: {
    fontSize: 11,
    fontWeight: '600',
    color: '#BBBBBB',
  },
  dayLabelToday: {
    color: '#F5A524',
    fontWeight: '800',
  },
  badge: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeEmpty: {
    backgroundColor: '#F0F0F0',
  },
  badgeFilled: {
    backgroundColor: '#F5A524',
  },
  badgeToday: {
    borderWidth: 2.5,
    borderColor: '#F5A524',
  },
  checkmark: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '800',
  },
});
