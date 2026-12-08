import React, { forwardRef } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { fonts } from '../constants/design';

export interface ShareResult {
  question: string;
  labelA: string;
  labelB: string;
  pctA: number;
  pctB: number;
  mine: 'a' | 'b';
  total: number;
  colorA: string;
  colorB: string;
}

/**
 * The image that gets shared after a vote (rendered off-screen, captured with
 * react-native-view-shot). Always dark, fixed 1080x1350-ish proportions (4:5, what
 * Instagram and most chat apps show uncropped). Wordle-style: the result is the hook,
 * the app name is the call to action.
 */
const ShareResultCard = forwardRef<View, { result: ShareResult }>(({ result }, ref) => {
  const { question, labelA, labelB, pctA, pctB, mine, total, colorA, colorB } = result;
  const myLabel = mine === 'a' ? labelA : labelB;
  const myPct = mine === 'a' ? pctA : pctB;
  const agree = total <= 1 ? 'I’m the first to vote' : `${myPct}% of the hive agrees`;

  const Row = ({ label, pct, color, isMine }: { label: string; pct: number; color: string; isMine: boolean }) => (
    <View style={styles.row}>
      {/* flex split instead of a % width, which stops short of the edge at 100% */}
      <View style={styles.fill}>
        <View style={{ flex: pct, backgroundColor: color + (isMine ? '55' : '26') }} />
        <View style={{ flex: 100 - pct }} />
      </View>
      <Text style={styles.rowLabel} numberOfLines={1}>{isMine ? '✓ ' : ''}{label}</Text>
      <Text style={[styles.rowPct, { color }]}>{pct}%</Text>
    </View>
  );

  return (
    <View ref={ref} collapsable={false} style={styles.card}>
      <Text style={styles.brand}>HiveMind</Text>
      <View style={styles.body}>
        <Text style={styles.kicker}>I said</Text>
        <Text style={styles.answer} numberOfLines={2}>{myLabel}</Text>
        <Text style={styles.question} numberOfLines={5}>{question}</Text>
        <View style={styles.rows}>
          <Row label={labelA} pct={pctA} color={colorA} isMine={mine === 'a'} />
          <Row label={labelB} pct={pctB} color={colorB} isMine={mine === 'b'} />
        </View>
        <Text style={styles.agree}>{agree}</Text>
      </View>
      <Text style={styles.cta}>What do you think? · hivemindnews.xyz</Text>
    </View>
  );
});

export default ShareResultCard;

const styles = StyleSheet.create({
  card: {
    width: 360,
    height: 450,
    backgroundColor: '#0B0B0C',
    borderRadius: 28,
    padding: 28,
    justifyContent: 'space-between',
  },
  brand: { fontFamily: fonts.serifBold, fontSize: 20, color: '#FFFFFF', letterSpacing: -0.2 },
  body: { gap: 10 },
  kicker: { fontSize: 13, fontWeight: '700', letterSpacing: 1, textTransform: 'uppercase', color: 'rgba(255,255,255,0.5)' },
  answer: { fontFamily: fonts.serifBold, fontSize: 40, lineHeight: 44, color: '#FFFFFF', letterSpacing: -0.6 },
  question: { fontSize: 16, lineHeight: 22, fontWeight: '600', color: 'rgba(255,255,255,0.85)' },
  rows: { gap: 8, marginTop: 6 },
  row: {
    height: 44,
    borderRadius: 22,
    backgroundColor: 'rgba(255,255,255,0.06)',
    overflow: 'hidden',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
  },
  fill: { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, flexDirection: 'row' },
  rowLabel: { fontSize: 15, fontWeight: '700', color: '#FFFFFF', flexShrink: 1 },
  rowPct: { fontSize: 15, fontWeight: '800' },
  agree: { fontSize: 14, fontWeight: '600', color: 'rgba(255,255,255,0.6)' },
  cta: { fontSize: 13, fontWeight: '600', color: 'rgba(255,255,255,0.45)' },
});
