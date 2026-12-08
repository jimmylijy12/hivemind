import React, { useRef, useState } from 'react';
import { ActivityIndicator, Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useAuth } from '@clerk/clerk-expo';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Reanimated, { FadeIn, FadeInDown, useAnimatedKeyboard, useAnimatedStyle } from 'react-native-reanimated';
import * as Haptics from 'expo-haptics';
import { ArrowUp, Sparkles } from 'lucide-react-native';
import { askAboutStory, AskTurn } from '../services/ask';
import { NewsCard } from '../types';
import { radius, space, type } from '../constants/design';
import { BRAND, useTheme } from '../theme';
import PressableScale from './ui/PressableScale';

const SUGGESTIONS = ['Why does this matter?', 'What happened before this?', 'Who is affected?', 'What happens next?'];

/** "Ask about this story": short answers grounded in the article (ask-story Edge Function). */
export default function AskSheet({ news, open, onClose }: { news: NewsCard; open: boolean; onClose: () => void }) {
  const { getToken } = useAuth();
  const { colors, isDark } = useTheme();
  const insets = useSafeAreaInsets();
  const [turns, setTurns] = useState<AskTurn[]>([]);
  const [pending, setPending] = useState<string | null>(null);
  const [input, setInput] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [remaining, setRemaining] = useState<number | null>(null);
  const scrollRef = useRef<ScrollView>(null);
  const keyboard = useAnimatedKeyboard();
  const kbStyle = useAnimatedStyle(() => ({ paddingBottom: Math.max(keyboard.height.value, insets.bottom) + space.sm }));

  const ask = async (q: string) => {
    const question = q.trim();
    if (question.length < 3 || pending) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    setInput('');
    setError(null);
    setPending(question);
    try {
      const token = await getToken({ template: 'supabase' });
      const { answer, remaining: left } = await askAboutStory(token, news.id, question, turns);
      setTurns((t) => [...t, { q: question, a: answer }]);
      setRemaining(left);
    } catch (e: any) {
      setError(e?.message ?? 'Something went wrong.');
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
    }
    setPending(null);
    setTimeout(() => scrollRef.current?.scrollToEnd({ animated: true }), 50);
  };

  const bubble = isDark ? 'rgba(255,255,255,0.07)' : 'rgba(0,0,0,0.045)';

  return (
    <Modal visible={open} transparent animationType="slide" onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityLabel="Close" />
        <Reanimated.View style={[styles.sheet, { backgroundColor: colors.card }, kbStyle]}>
          <View style={styles.handle} />
          <View style={styles.header}>
            <Sparkles size={16} color={colors.brand} strokeWidth={2.2} />
            <Text style={[type.title, { color: colors.text, fontSize: 19 }]}>Ask about this story</Text>
          </View>
          <Text style={[type.caption, { color: colors.muted }]} numberOfLines={2}>{news.headline}</Text>

          <ScrollView ref={scrollRef} style={styles.thread} contentContainerStyle={{ gap: space.sm }} keyboardShouldPersistTaps="handled">
            {turns.length === 0 && !pending && (
              <View style={styles.suggestions}>
                {SUGGESTIONS.map((s) => (
                  <PressableScale
                    key={s}
                    style={[styles.chip, { borderColor: colors.border }]}
                    onPress={() => ask(s)}
                    accessibilityRole="button"
                  >
                    <Text style={[type.label, { color: colors.text }]}>{s}</Text>
                  </PressableScale>
                ))}
              </View>
            )}
            {turns.map((t, i) => (
              <View key={i} style={{ gap: space.xs }}>
                <Text style={[type.callout, styles.q, { color: colors.text }]}>{t.q}</Text>
                <Reanimated.View entering={FadeInDown.duration(220)} style={[styles.answer, { backgroundColor: bubble }]}>
                  <Text style={[type.bodySm, { color: colors.text }]} selectable>{t.a}</Text>
                </Reanimated.View>
              </View>
            ))}
            {pending && (
              <View style={{ gap: space.xs }}>
                <Text style={[type.callout, styles.q, { color: colors.text }]}>{pending}</Text>
                <View style={[styles.answer, { backgroundColor: bubble }]}>
                  <ActivityIndicator size="small" color={colors.muted} />
                </View>
              </View>
            )}
            {error && (
              <Reanimated.Text entering={FadeIn} style={[type.label, { color: '#DC4C46' }]}>{error}</Reanimated.Text>
            )}
          </ScrollView>

          <View style={[styles.inputRow, { backgroundColor: bubble }]}>
            <TextInput
              style={[styles.input, { color: colors.text }]}
              placeholder="Ask anything about this story…"
              placeholderTextColor={colors.muted}
              value={input}
              onChangeText={setInput}
              onSubmitEditing={() => ask(input)}
              returnKeyType="send"
              maxLength={300}
              editable={!pending}
            />
            <PressableScale
              style={[styles.send, { backgroundColor: input.trim().length >= 3 ? BRAND.honey : 'rgba(128,128,128,0.25)' }]}
              onPress={() => ask(input)}
              disabled={!!pending || input.trim().length < 3}
              accessibilityRole="button"
              accessibilityLabel="Send question"
            >
              <ArrowUp size={18} color={BRAND.onHoney} strokeWidth={2.6} />
            </PressableScale>
          </View>
          <Text style={[type.caption, { color: colors.muted, textAlign: 'center' }]}>
            {remaining !== null ? `${remaining} questions left today · ` : ''}AI answers can be wrong. Check the source.
          </Text>
        </Reanimated.View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.45)', justifyContent: 'flex-end' },
  sheet: { borderTopLeftRadius: radius.xxl, borderTopRightRadius: radius.xxl, paddingHorizontal: space.lg, paddingTop: space.sm, gap: space.sm, maxHeight: '85%' },
  handle: { alignSelf: 'center', width: 36, height: 5, borderRadius: 3, backgroundColor: 'rgba(128,128,128,0.35)', marginBottom: space.xs },
  header: { flexDirection: 'row', alignItems: 'center', gap: space.xs },
  thread: { minHeight: 120 },
  suggestions: { flexDirection: 'row', flexWrap: 'wrap', gap: space.xs },
  chip: { borderWidth: 1, borderRadius: radius.pill, paddingHorizontal: space.md, paddingVertical: space.xs + 2 },
  q: { alignSelf: 'flex-end', maxWidth: '85%' },
  answer: { borderRadius: radius.lg, padding: space.md, alignSelf: 'stretch' },
  inputRow: { flexDirection: 'row', alignItems: 'center', borderRadius: radius.pill, paddingLeft: space.md, paddingRight: 5, minHeight: 46 },
  input: { flex: 1, fontSize: 15, paddingVertical: 10 },
  send: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
});
