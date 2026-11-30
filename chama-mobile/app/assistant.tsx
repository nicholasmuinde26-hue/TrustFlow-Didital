import React, { useEffect, useRef, useState } from 'react';
import {
  Keyboard,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from '@/src/settings/haptics';
import api, { unwrap } from '../src/api/client';
import { useWorkspace } from '../src/workspace/WorkspaceContext';
import ScreenHeader from '../src/components/ScreenHeader';
import { useI18n } from '../src/i18n/LanguageContext';
import { colors, Screen, themedSheet } from '../src/components/ui';
import { ThemeTokens } from '../src/theme/tokens';

type AiMessage = { role: 'user' | 'assistant'; text: string };

const SUGGESTION_KEYS = ['suggOwe', 'suggNextDue', 'suggSavings', 'suggMeeting'] as const;

// Map the screen the FAB was opened from to an assistant "section".
// The backend uses it to orient answers (leadership insights on the
// desk, payment help on Contribute, etc.).
function sectionFromPath(path: string): string {
  if (path.startsWith('/leadership')) return 'leadership';
  if (path.startsWith('/savings')) return 'savings';
  if (path.startsWith('/contribute')) return 'contribute';
  if (path.startsWith('/mgr')) return 'mgr';
  if (path === '/loans' || path.startsWith('/loans')) return 'loans';
  if (path === '/kyc') return 'kyc';
  if (['/payouts', '/withdrawals', '/statements', '/group-fund', '/money'].includes(path)) return 'money';
  if (path === '/chat' || path.startsWith('/dm')) return 'inbox';
  if (path === '/chama' || path.startsWith('/chama/')) return 'chama';
  if (path === '/' || path === '') return 'home';
  return 'general';
}

// Per-section suggestion chips — the first thing a member sees should
// match the area they need help with.
const SECTION_SUGGESTIONS: Record<string, readonly string[]> = {
  leadership: ['suggLeadInsights', 'suggLeadArrears', 'suggLeadActions'],
  savings: ['suggSavBalance', 'suggSavWithdraw', 'suggSavTop'],
  contribute: ['suggOwe', 'suggNextDue', 'suggContribCard'],
  mgr: ['suggMgrStatus', 'suggMgrMine', 'suggMgrUnpaid'],
  loans: ['suggLoanBook', 'suggLoanRisk', 'suggLoanMine'],
  money: ['suggOwe', 'suggMoneyPayouts', 'suggMoneyWithdrawals'],
  home: ['suggPulse', 'suggOwe', 'suggNextDue'],
  chama: ['suggMeeting', 'suggChamaOfficials', 'suggChamaUpdates'],
  inbox: ['suggInboxUnread', 'suggInboxAnn', 'suggInboxMsg'],
  kyc: ['suggKycStatus', 'suggKycDocs', 'suggKycWhy'],
};

export default function AssistantScreen() {
  const { t } = useI18n();
  const { activeWorkspace } = useWorkspace();
  const workspaceId = activeWorkspace?._id || activeWorkspace?.id;
  const params = useLocalSearchParams<{ from?: string }>();
  const section = sectionFromPath(typeof params.from === 'string' ? params.from : '');
  const suggestionKeys = SECTION_SUGGESTIONS[section] || SUGGESTION_KEYS;
  const insets = useSafeAreaInsets();
  const scrollRef = useRef<React.ComponentRef<typeof ScrollView> | null>(null);

  const [messages, setMessages] = useState<AiMessage[]>([]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [keyboardOpen, setKeyboardOpen] = useState(false);

  // Track keyboard visibility so the composer only reserves the system
  // bottom inset (gesture bar / home indicator) while the keyboard is
  // closed — otherwise the input floats a nav-bar-height above the keys.
  useEffect(() => {
    const showEvt = Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow';
    const hideEvt = Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide';
    const show = Keyboard.addListener(showEvt, () => setKeyboardOpen(true));
    const hide = Keyboard.addListener(hideEvt, () => setKeyboardOpen(false));
    return () => { show.remove(); hide.remove(); };
  }, []);

  const send = async (text: string) => {
    const message = text.trim();
    if (!message || !workspaceId || loading) return;
    setInput('');
    setMessages((prev) => [...prev, { role: 'user', text: message }]);
    setLoading(true);
    try {
      await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
      // Send the last few turns so the assistant has conversation context.
      const history = messages
        .slice(-8)
        .map((m) => ({ role: m.role, content: m.text }));
      const res = unwrap<any>(await api.post(`/workspaces/${workspaceId}/ai/chat`, { message, history, section }));
      const reply = res?.reply || res?.message || res?.response || res?.answer || t('assistantNoAnswer');
      setMessages((prev) => [...prev, { role: 'assistant', text: String(reply) }]);
    } catch {
      setMessages((prev) => [...prev, { role: 'assistant', text: t('assistantError') }]);
    } finally {
      setLoading(false);
      setTimeout(() => scrollRef.current?.scrollToEnd({ animated: true }), 60);
    }
  };

  return (
    <Screen>
      <ScreenHeader title={t('assistantTitle')} subtitle={t('assistantSub')} />

      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
        {/* Messages area */}
        <ScrollView
          ref={scrollRef}
          style={styles.messages}
          contentContainerStyle={styles.messagesContent}
          keyboardShouldPersistTaps="handled"
          onContentSizeChange={() => scrollRef.current?.scrollToEnd({ animated: false })}
        >
          {messages.length === 0 && (
            <View style={styles.emptyWrap}>
              <View style={styles.botAvatar}>
                <Ionicons name="sparkles" size={22} color={colors.white} />
              </View>
              <Text style={styles.emptyTitle}>{t('assistantEmptyTitle')}</Text>
              <Text style={styles.emptySub}>{t('assistantEmptySub')}</Text>
              {section !== 'general' && (
                <View style={styles.contextPill}>
                  <Ionicons name="location-outline" size={13} color={colors.green} />
                  <Text style={styles.contextPillText}>
                    {t('assistantContext', { section: t(`assistantSec_${section}` as any) })}
                  </Text>
                </View>
              )}
              <View style={styles.suggestions}>
                {suggestionKeys.map((key) => {
                  const s = t(key);
                  return (
                  <Pressable key={key} style={styles.suggestionChip} onPress={() => send(s)}>
                    <Text style={styles.suggestionText}>{s}</Text>
                  </Pressable>
                  );
                })}
              </View>
            </View>
          )}

          {messages.map((msg, i) => (
            <View
              key={i}
              style={[styles.bubbleRow, msg.role === 'user' ? styles.bubbleRowUser : styles.bubbleRowBot]}
            >
              {msg.role === 'assistant' && (
                <View style={styles.miniAvatar}>
                  <Ionicons name="sparkles" size={12} color={colors.white} />
                </View>
              )}
              <View
                style={[
                  styles.bubble,
                  msg.role === 'user' ? styles.bubbleUser : styles.bubbleBot,
                ]}
              >
                <Text style={[styles.bubbleText, msg.role === 'user' && styles.bubbleTextUser]}>
                  {msg.text}
                </Text>
              </View>
            </View>
          ))}

          {loading && (
            <View style={[styles.bubbleRow, styles.bubbleRowBot]}>
              <View style={styles.miniAvatar}>
                <Ionicons name="sparkles" size={12} color={colors.white} />
              </View>
              <View style={[styles.bubble, styles.bubbleBot, styles.typing]}>
                <Text style={styles.bubbleText}>{t('assistantThinking')}</Text>
              </View>
            </View>
          )}
        </ScrollView>

        {/* Composer — bottom inset keeps it clear of the system nav bar /
            home indicator; dropped while the keyboard is up since the
            keyboard already covers that space. */}
        <View style={[styles.composer, { paddingBottom: keyboardOpen ? 8 : Math.max(insets.bottom, 8) + 8 }]}>
          <TextInput
            style={styles.input}
            placeholder={t('assistantPlaceholder')}
            placeholderTextColor={colors.muted}
            value={input}
            onChangeText={setInput}
            onSubmitEditing={() => send(input)}
            returnKeyType="send"
            multiline
          />
          <Pressable
            style={[styles.sendBtn, (!input.trim() || loading) && { opacity: 0.5 }]}
            onPress={() => send(input)}
            disabled={!input.trim() || loading}
            accessibilityRole="button"
            accessibilityLabel={t('assistantSend')}
          >
            <Ionicons name="send" size={16} color={colors.white} />
          </Pressable>
        </View>
      </KeyboardAvoidingView>
    </Screen>
  );
}

const styles = themedSheet((c: ThemeTokens) => StyleSheet.create({
  messages: { flex: 1 },
  messagesContent: { paddingVertical: 12, gap: 10, flexGrow: 1 },
  emptyWrap: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 24, gap: 8 },
  botAvatar: {
    width: 56, height: 56, borderRadius: 20,
    backgroundColor: c.green,
    alignItems: 'center', justifyContent: 'center',
    marginBottom: 6,
  },
  emptyTitle: { color: c.ink, fontSize: 18, fontWeight: '900' },
  emptySub: { color: c.muted, fontSize: 14, textAlign: 'center', lineHeight: 20 },
  suggestions: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 8, marginTop: 10 },
  suggestionChip: {
    backgroundColor: c.mint, borderRadius: 100,
    paddingVertical: 9, paddingHorizontal: 14,
  },
  suggestionText: { color: c.green, fontSize: 13, fontWeight: '700' },
  contextPill: {
    flexDirection: 'row', alignItems: 'center', gap: 5,
    backgroundColor: c.mint, borderRadius: 100,
    paddingVertical: 5, paddingHorizontal: 12, marginTop: 4,
  },
  contextPillText: { color: c.green, fontSize: 12, fontWeight: '700' },
  bubbleRow: { flexDirection: 'row', alignItems: 'flex-end', gap: 8, paddingHorizontal: 16 },
  bubbleRowUser: { justifyContent: 'flex-end' },
  bubbleRowBot: { justifyContent: 'flex-start' },
  miniAvatar: {
    width: 26, height: 26, borderRadius: 9,
    backgroundColor: c.green,
    alignItems: 'center', justifyContent: 'center',
  },
  bubble: {
    maxWidth: '78%',
    borderRadius: 18,
    paddingVertical: 10,
    paddingHorizontal: 14,
  },
  bubbleUser: {
    backgroundColor: c.green,
    borderBottomRightRadius: 6,
  },
  bubbleBot: {
    backgroundColor: c.white,
    borderWidth: 1,
    borderColor: c.line,
    borderBottomLeftRadius: 6,
  },
  bubbleText: { color: c.ink, fontSize: 14, lineHeight: 20 },
  bubbleTextUser: { color: c.white },
  typing: { opacity: 0.7 },
  composer: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 8,
    paddingTop: 8,
    paddingHorizontal: 16,
    borderTopWidth: 1,
    borderTopColor: c.line,
  },
  input: {
    flex: 1,
    minHeight: 44,
    maxHeight: 120,
    borderWidth: 1,
    borderColor: c.line,
    borderRadius: 22,
    paddingHorizontal: 16,
    paddingVertical: 10,
    backgroundColor: c.white,
    color: c.ink,
    fontSize: 15,
  },
  sendBtn: {
    width: 44, height: 44, borderRadius: 22,
    backgroundColor: c.green,
    alignItems: 'center', justifyContent: 'center',
  },
}));
