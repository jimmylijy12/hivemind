import React, { useState, useEffect, useRef } from 'react';
import { Image, Text, View, TextInput, TouchableOpacity, FlatList, StyleSheet, Modal, Platform, ActivityIndicator, Animated, PanResponder, useWindowDimensions, Keyboard, Alert } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { X, Send, MoreHorizontal } from 'lucide-react-native';
import { useAuth, useUser } from '@clerk/clerk-expo';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Reanimated, { useAnimatedKeyboard, useAnimatedStyle } from 'react-native-reanimated';
import { BRAND, useTheme } from '../theme';
import { fetchComments, addComment, deleteComment, reportComment, containsObjectionable, Comment } from '../services/comments';
import { timeAgo as relTime } from '../lib/format';

const timeAgo = (d: string) => relTime(d, '');
const blockedKey = (uid: string) => `hivemind-blocked-${uid}`;

interface Props {
  cardId: string | null;
  onClose: () => void;
  onCommentAdded?: () => void;
}

export default function CommentsSheet({ cardId, onClose, onCommentAdded }: Props) {
  const { height: screenHeight } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const { isDark } = useTheme();
  const { getToken, userId } = useAuth();
  const { user } = useUser();

  const [comments, setComments] = useState<Comment[]>([]);
  const [loading, setLoading] = useState(false);
  const [newText, setNewText] = useState('');
  const [sending, setSending] = useState(false);
  const [keyboardVisible, setKeyboardVisible] = useState(false);
  const [blocked, setBlocked] = useState<Set<string>>(new Set());

  // Users this person has blocked: their comments are hidden everywhere.
  useEffect(() => {
    if (!userId) return;
    AsyncStorage.getItem(blockedKey(userId))
      .then((raw) => raw && setBlocked(new Set(JSON.parse(raw) as string[])))
      .catch(() => {});
  }, [userId]);
  const inputRef = useRef<TextInput>(null);

  const dragY = useRef(new Animated.Value(0)).current;
  // Bottom padding tracks the keyboard frame-by-frame on the UI thread, so only the
  // input bar lifts above the keyboard (the sheet itself does not move).
  const keyboard = useAnimatedKeyboard();
  const kbStyle = useAnimatedStyle(() => ({ paddingBottom: keyboard.height.value }));

  useEffect(() => {
    const showSub = Keyboard.addListener(
      Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow',
      (e) => {
        setKeyboardVisible(true);
      },
    );
    const hideSub = Keyboard.addListener(
      Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide',
      (e) => {
        setKeyboardVisible(false);
      },
    );
    return () => { showSub.remove(); hideSub.remove(); };
  }, []);

  const panResponder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: (_, gs) => gs.dy > 3,
      onPanResponderMove: (_, gs) => {
        if (gs.dy > 0) dragY.setValue(gs.dy);
      },
      onPanResponderRelease: (_, gs) => {
        if (gs.dy > 150 || gs.vy > 0.5) {
          Animated.timing(dragY, {
            toValue: screenHeight,
            duration: 200,
            useNativeDriver: true,
          }).start(() => {
            // Call onClose immediately — dragY reset happens in the useEffect
            // below when cardId becomes null. Resetting here before the modal
            // hides would flash the sheet back to position 0.
            onClose();
          });
        } else {
          Animated.spring(dragY, {
            toValue: 0,
            useNativeDriver: true,
            tension: 120,
            friction: 10,
            overshootClamping: true,
          }).start();
        }
      },
    })
  ).current;

  // Reset drag position whenever the sheet opens or closes
  useEffect(() => {
    dragY.setValue(0);
  }, [cardId]);

  const bg = isDark ? '#111111' : '#F5F5F5';
  const surface = isDark ? '#1C1C1C' : '#FFFFFF';
  const primaryText = isDark ? '#FFFFFF' : '#000000';
  const secondaryText = isDark ? 'rgba(255,255,255,0.5)' : 'rgba(0,0,0,0.45)';
  const borderColor = isDark ? 'rgba(255,255,255,0.1)' : 'rgba(0,0,0,0.08)';
  const inputBg = isDark ? 'rgba(255,255,255,0.07)' : 'rgba(0,0,0,0.05)';

  useEffect(() => {
    if (!cardId) { setComments([]); return; }
    setLoading(true);
    (async () => {
      try {
        const token = await getToken({ template: 'supabase' });
        const data = await fetchComments(token, cardId);
        setComments(data);
      } catch {}
      setLoading(false);
    })();
  }, [cardId]);

  const handleSend = async () => {
    const text = newText.trim();
    if (!text || !cardId || !userId || sending) return;
    if (containsObjectionable(text)) {
      Alert.alert('Comment not posted', 'Please keep comments respectful. Remove offensive language and try again.');
      return;
    }
    setSending(true);
    try {
      const token = await getToken({ template: 'supabase' });
      const username =
        user?.username ??
        user?.firstName ??
        `user_${userId.slice(-5)}`;
      const comment = await addComment(token, userId, username, cardId, text);
      if (comment) {
        setComments((prev) => [comment, ...prev]);
        setNewText('');
        onCommentAdded?.();
      }
    } catch {}
    setSending(false);
  };

  const blockUser = async (c: Comment) => {
    if (!userId) return;
    const next = new Set(blocked);
    next.add(c.user_id);
    setBlocked(next);
    try { await AsyncStorage.setItem(blockedKey(userId), JSON.stringify(Array.from(next))); } catch {}
    Alert.alert('User blocked', `You won't see comments from ${c.username} anymore.`);
  };

  const submitReport = async (c: Comment, reason: string) => {
    if (!userId || !cardId) return;
    const token = await getToken({ template: 'supabase' });
    const ok = await reportComment(token, userId, c, cardId, reason);
    // Hide it for the reporter right away.
    setComments((prev) => prev.filter((x) => x.id !== c.id));
    Alert.alert(ok ? 'Thanks for reporting' : 'Report failed', ok
      ? 'Our team will review this comment within 24 hours.'
      : 'Please try again.');
  };

  const openCommentMenu = (c: Comment) => {
    if (c.user_id === userId) {
      Alert.alert('Your comment', undefined, [
        {
          text: 'Delete', style: 'destructive', onPress: async () => {
            const token = await getToken({ template: 'supabase' });
            if (await deleteComment(token, userId!, c.id)) {
              setComments((prev) => prev.filter((x) => x.id !== c.id));
            }
          },
        },
        { text: 'Cancel', style: 'cancel' },
      ]);
      return;
    }
    Alert.alert(c.username, undefined, [
      {
        text: 'Report comment', onPress: () => Alert.alert('Why are you reporting this?', undefined, [
          { text: 'Harassment or hate', onPress: () => submitReport(c, 'harassment') },
          { text: 'Spam or scam', onPress: () => submitReport(c, 'spam') },
          { text: 'Misinformation', onPress: () => submitReport(c, 'misinformation') },
          { text: 'Something else', onPress: () => submitReport(c, 'other') },
          { text: 'Cancel', style: 'cancel' },
        ]),
      },
      { text: `Block ${c.username}`, style: 'destructive', onPress: () => blockUser(c) },
      { text: 'Cancel', style: 'cancel' },
    ]);
  };

  const visibleComments = comments.filter((c) => !blocked.has(c.user_id));

  const renderComment = ({ item }: { item: Comment }) => (
    <View style={[styles.commentRow, { borderBottomColor: borderColor }]}>
      {item.is_official ? (
        <View style={[styles.commentAvatar, { backgroundColor: BRAND.honey + '33' }]}>
          <Image source={require('../assets/mascot-happy.png')} style={styles.officialAvatar} resizeMode="contain" />
        </View>
      ) : (
        <View style={[styles.commentAvatar, { backgroundColor: '#E8960F' }]}>
          <Text style={styles.commentAvatarText}>
            {item.username.charAt(0).toUpperCase()}
          </Text>
        </View>
      )}
      <View style={styles.commentBody}>
        <View style={styles.commentHeader}>
          <Text style={[styles.commentUsername, { color: primaryText }]}>
            {item.username}
          </Text>
          {item.is_official ? (
            <View style={[styles.officialBadge, { backgroundColor: BRAND.honey }]} accessibilityLabel="Official HiveMind team account">
              <Text style={[styles.officialBadgeText, { color: BRAND.onHoney }]}>HiveMind team</Text>
            </View>
          ) : null}
          <Text style={[styles.commentTime, { color: secondaryText }]}>
            {timeAgo(item.created_at)}
          </Text>
        </View>
        <Text style={[styles.commentText, { color: isDark ? 'rgba(255,255,255,0.85)' : 'rgba(0,0,0,0.8)' }]}>
          {item.content}
        </Text>
      </View>
      <TouchableOpacity
        onPress={() => openCommentMenu(item)}
        hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
        accessibilityRole="button"
        accessibilityLabel={item.user_id === userId ? 'Comment options' : `Report or block ${item.username}`}
        style={styles.moreBtn}
      >
        <MoreHorizontal size={18} color={secondaryText} />
      </TouchableOpacity>
    </View>
  );

  return (
    <Modal
      visible={cardId !== null}
      transparent
      animationType="slide"
      onRequestClose={onClose}
      statusBarTranslucent
    >
      <View style={styles.overlay}>
        <TouchableOpacity style={styles.backdrop} activeOpacity={1} onPress={onClose} />

        <Animated.View
          style={[
            styles.sheet,
            { height: screenHeight * 0.65, backgroundColor: bg, transform: [{ translateY: dragY }] },
          ]}
        >
          <Reanimated.View style={[styles.kav, kbStyle]}>
            {/* Handle + Header — drag zone */}
            <View
              {...panResponder.panHandlers}
              style={[styles.header, { borderBottomColor: borderColor }]}
            >
              <View style={styles.dragHandle} />
              <Text style={[styles.headerTitle, { color: primaryText }]}>
                {visibleComments.length > 0 ? `${visibleComments.length} Comment${visibleComments.length === 1 ? '' : 's'}` : 'Comments'}
              </Text>
              <TouchableOpacity onPress={onClose} style={styles.closeBtn} activeOpacity={0.7}>
                <X size={20} color={secondaryText} strokeWidth={2} />
              </TouchableOpacity>
            </View>

            {/* Comment list */}
            {loading ? (
              <View style={styles.centered}>
                <ActivityIndicator color="#E8960F" />
              </View>
            ) : (
              <FlatList
                data={visibleComments}
                renderItem={renderComment}
                keyExtractor={(item) => item.id}
                showsVerticalScrollIndicator={false}
                contentContainerStyle={styles.listContent}
                ListEmptyComponent={
                  <View style={styles.emptyState}>
                    <Text style={[styles.emptyText, { color: secondaryText }]}>
                      No comments yet. Be the first!
                    </Text>
                  </View>
                }
              />
            )}

            {/* Input */}
            <View style={[styles.inputRow, { backgroundColor: surface, borderTopColor: borderColor, paddingBottom: keyboardVisible ? 8 : insets.bottom + 8 }]}>
              <TextInput
                ref={inputRef}
                style={[styles.input, { backgroundColor: inputBg, color: primaryText }]}
                placeholder="Add a comment..."
                placeholderTextColor={secondaryText}
                value={newText}
                onChangeText={setNewText}
                multiline
                maxLength={500}
                returnKeyType="send"
                onSubmitEditing={handleSend}
              />
              <TouchableOpacity
                style={[styles.sendBtn, { opacity: newText.trim().length > 0 ? 1 : 0.35 }]}
                onPress={handleSend}
                disabled={sending || newText.trim().length === 0}
                activeOpacity={0.75}
              >
                {sending ? (
                  <ActivityIndicator size="small" color="#E8960F" />
                ) : (
                  <Send size={20} color="#E8960F" strokeWidth={2} />
                )}
              </TouchableOpacity>
            </View>
          </Reanimated.View>
        </Animated.View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  officialAvatar: { width: 26, height: 26 },
  officialBadge: { paddingHorizontal: 6, paddingVertical: 2, borderRadius: 6 },
  officialBadgeText: { fontSize: 10, fontWeight: '800', letterSpacing: 0.2 },
  overlay: {
    flex: 1,
    justifyContent: 'flex-end',
  },
  moreBtn: {
    paddingLeft: 8,
    paddingTop: 2,
    alignSelf: 'flex-start',
  },
  backdrop: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(0,0,0,0.45)',
  },
  sheet: {
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    overflow: 'hidden',
  },
  kav: {
    flex: 1,
  },
  header: {
    alignItems: 'center',
    paddingTop: 12,
    paddingHorizontal: 20,
    paddingBottom: 14,
    borderBottomWidth: StyleSheet.hairlineWidth,
    position: 'relative',
  },
  dragHandle: {
    width: 36,
    height: 4,
    borderRadius: 2,
    backgroundColor: 'rgba(128,128,128,0.35)',
    marginBottom: 10,
  },
  headerTitle: {
    fontSize: 15,
    fontWeight: '700',
  },
  closeBtn: {
    position: 'absolute',
    right: 16,
    top: 18,
    padding: 4,
  },
  centered: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  listContent: {
    paddingHorizontal: 16,
    paddingTop: 8,
    paddingBottom: 12,
    flexGrow: 1,
  },
  emptyState: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingTop: 48,
  },
  emptyText: {
    fontSize: 14,
  },
  commentRow: {
    flexDirection: 'row',
    gap: 12,
    paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  commentAvatar: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  commentAvatarText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '700',
  },
  commentBody: {
    flex: 1,
    gap: 4,
  },
  commentHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  commentUsername: {
    fontSize: 13,
    fontWeight: '700',
  },
  commentTime: {
    fontSize: 11,
  },
  commentText: {
    fontSize: 14,
    lineHeight: 20,
  },
  inputRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 10,
    paddingHorizontal: 16,
    paddingTop: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  input: {
    flex: 1,
    borderRadius: 20,
    paddingHorizontal: 14,
    paddingVertical: 10,
    fontSize: 14,
    maxHeight: 80,
    lineHeight: 20,
  },
  sendBtn: {
    width: 40,
    height: 40,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 2,
  },
});
