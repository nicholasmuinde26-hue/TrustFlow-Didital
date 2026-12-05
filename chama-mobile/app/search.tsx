import React, { useMemo, useState } from 'react';
import { FlatList, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { router, useLocalSearchParams } from 'expo-router';
import * as Haptics from '@/src/settings/haptics';
import ScreenHeader from '../src/components/ScreenHeader';
import EmptyState from '../src/components/EmptyState';
import { Screen, themedSheet } from '../src/components/ui';
import { IconChip, SectionHeader, ChipTone } from '../src/components/kit';
import { useMobileNav } from '../src/navigation/useMobileNav';
import { useWorkspace } from '../src/workspace/WorkspaceContext';
import { MOBILE_KEY_ROUTES } from '../src/navigation/mobileRoutes';
import { useMembers } from '../src/features/members/hooks';
import { WorkspaceMember } from '../src/features/members/api';
import { useI18n } from '../src/i18n/LanguageContext';
import { ThemeTokens } from '../src/theme/tokens';

type Command = {
  label: string;
  keywords: string;
  icon: keyof typeof Ionicons.glyphMap;
  tone: ChipTone;
  route: string;
};

// Task-first commands — the things people actually open the app to do.
const COMMANDS: Command[] = [
  { label: 'Pay all due', keywords: 'pay contribute contribution mpesa stk due overdue paybill', icon: 'phone-portrait-outline', tone: 'green', route: '/contribute' },
  { label: 'Apply for a loan', keywords: 'loan borrow apply request', icon: 'hand-left-outline', tone: 'teal', route: '/loans' },
  { label: 'Repay a loan', keywords: 'loan repay payment', icon: 'cash-outline', tone: 'teal', route: '/loans' },
  { label: 'Request a withdrawal', keywords: 'withdraw savings payout cash out', icon: 'arrow-down-circle-outline', tone: 'amber', route: '/withdrawals' },
  { label: 'Record a payout', keywords: 'payout disburse send money official', icon: 'swap-horizontal-outline', tone: 'amber', route: '/payouts' },
  { label: 'Top up wallet', keywords: 'topup wallet add money paybill stk', icon: 'wallet-outline', tone: 'green', route: '/wallet' },
  { label: 'Change wallet PIN', keywords: 'pin password security wallet', icon: 'keypad-outline', tone: 'green', route: '/wallet-pin' },
  { label: 'New meeting', keywords: 'meeting schedule agenda create', icon: 'calendar-outline', tone: 'teal', route: '/chama/meetings/create' },
  { label: 'New poll', keywords: 'poll vote survey create', icon: 'bar-chart-outline', tone: 'teal', route: '/chama/polls/create' },
  { label: 'Invite a member', keywords: 'invite join member add', icon: 'person-add-outline', tone: 'green', route: '/chama/members' },
  { label: 'My statements', keywords: 'statement receipt record books', icon: 'document-text-outline', tone: 'amber', route: '/statements' },
  { label: 'Ask the assistant', keywords: 'assistant help ai ask question', icon: 'sparkles-outline', tone: 'green', route: '/assistant' },
];

const TAB_LABEL: Record<string, string> = {
  home: 'Home', money: 'Money', chama: 'Chama', inbox: 'Inbox', me: 'Me',
};

function memberName(m: WorkspaceMember): string {
  const u: any = m.user_id;
  return m.name || (u && typeof u === 'object' ? u.name : '') || m.phone || 'Member';
}

export default function SearchScreen() {
  const { t } = useI18n();
  const params = useLocalSearchParams<{ q?: string }>();
  const [query, setQuery] = useState(typeof params.q === 'string' ? params.q : '');
  const { all } = useMobileNav();
  const { type } = useWorkspace();
  const isBurial = type === 'burial-chama';
  const membersQuery = useMembers();

  const q = query.trim().toLowerCase();

  const commands = useMemo(
    () => COMMANDS
      .filter(c => !(isBurial && (c.route === '/wallet' || c.route === '/wallet-pin')))
      .filter(c => q && (c.label.toLowerCase().includes(q) || c.keywords.includes(q))),
    [q, isBurial]
  );

  const destinations = useMemo(
    () => all
      .filter(i => i.tier !== 3 && MOBILE_KEY_ROUTES[i.key])
      .filter(i => !(isBurial && i.key === 'wallet'))
      .filter(i => !q || i.label.toLowerCase().includes(q)),
    [all, q, isBurial]
  );

  const members = useMemo(() => {
    const list: WorkspaceMember[] = Array.isArray(membersQuery.data) ? membersQuery.data : [];
    if (!q) return [];
    return list
      .filter(m => {
        const name = memberName(m).toLowerCase();
        const phone = String(m.phone || '').toLowerCase();
        const role = String(m.role || '').toLowerCase();
        return name.includes(q) || phone.includes(q) || role.includes(q);
      })
      .slice(0, 8);
  }, [membersQuery.data, q]);

  const go = (route: string) => {
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    router.push(route as any);
  };

  // FlatList data assembled as typed rows for a single scroll surface.
  type Row =
    | { kind: 'header'; key: string; title: string }
    | { kind: 'command'; key: string; cmd: Command }
    | { kind: 'dest'; key: string; item: (typeof destinations)[number] }
    | { kind: 'member'; key: string; member: WorkspaceMember };

  const rows: Row[] = useMemo(() => {
    if (!q) return [];
    const out: Row[] = [];
    if (commands.length) {
      out.push({ kind: 'header', key: 'h-actions', title: 'Actions' });
      commands.forEach(c => out.push({ kind: 'command', key: `cmd-${c.label}`, cmd: c }));
    }
    if (destinations.length) {
      out.push({ kind: 'header', key: 'h-go', title: 'Go to' });
      destinations.forEach(i => out.push({ kind: 'dest', key: `dest-${i.key}`, item: i }));
    }
    if (members.length) {
      out.push({ kind: 'header', key: 'h-people', title: 'People' });
      members.forEach(m => out.push({ kind: 'member', key: `mem-${m._id || m.id}`, member: m }));
    }
    return out;
  }, [q, commands, destinations, members]);

  const renderRow = ({ item }: { item: Row }) => {
    if (item.kind === 'header') {
      return <SectionHeader title={item.title} />;
    }
    if (item.kind === 'command') {
      const c = item.cmd;
      return (
        <Pressable style={({ pressed }) => [styles.row, pressed && styles.pressed]} onPress={() => go(c.route)} accessibilityRole="button">
          <IconChip icon={c.icon} tone={c.tone} />
          <Text style={styles.rowTitle}>{c.label}</Text>
          <Ionicons name="return-down-forward-outline" size={16} color="#4F6455" style={{ transform: [{ scaleX: -1 }] }} />
        </Pressable>
      );
    }
    if (item.kind === 'dest') {
      const i = item.item;
      const route = MOBILE_KEY_ROUTES[i.key];
      return (
        <Pressable style={({ pressed }) => [styles.row, pressed && styles.pressed]} onPress={() => go(route)} accessibilityRole="button">
          <IconChip icon={i.icon as keyof typeof Ionicons.glyphMap} tone="green" />
          <View style={{ flex: 1 }}>
            <Text style={styles.rowTitle}>{i.label}</Text>
            <Text style={styles.rowSub}>{TAB_LABEL[i.tab] || i.tab}</Text>
          </View>
          <Ionicons name="chevron-forward" size={16} color="#4F6455" />
        </Pressable>
      );
    }
    const m = item.member;
    const mid = String(m._id || m.id || '');
    return (
      <Pressable
        style={({ pressed }) => [styles.row, pressed && styles.pressed]}
        onPress={() => mid && go(`/chama/members/${mid}`)}
        accessibilityRole="button"
      >
        <IconChip icon="person-outline" tone="teal" />
        <View style={{ flex: 1 }}>
          <Text style={styles.rowTitle}>{memberName(m)}</Text>
          <Text style={styles.rowSub}>{[m.role, m.phone].filter(Boolean).join(' · ')}</Text>
        </View>
        <Ionicons name="chevron-forward" size={16} color="#4F6455" />
      </Pressable>
    );
  };

  return (
    <Screen padBottom={false}>
      <ScreenHeader title={t('globalSearchTitle')} subtitle={t('globalSearchSubtitle')} />
      <View style={styles.searchWrap}>
        <Ionicons name="search" size={18} color="#4F6455" />
        <TextInput
          style={styles.input}
          placeholder={t('globalSearchPlaceholder')}
          placeholderTextColor="#8aa79b"
          value={query}
          onChangeText={setQuery}
          autoFocus
          autoCorrect={false}
          returnKeyType="search"
          accessibilityLabel={t('globalSearchPlaceholder')}
        />
        {query.length > 0 && (
          <Pressable onPress={() => setQuery('')} hitSlop={8} accessibilityRole="button" accessibilityLabel={t('clearLabel')}>
            <Ionicons name="close-circle" size={18} color="#4F6455" />
          </Pressable>
        )}
      </View>
      <FlatList
        data={rows}
        keyExtractor={(r) => r.key}
        renderItem={renderRow}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={styles.list}
        ListEmptyComponent={
          q ? (
            <EmptyState icon="search-outline" title={t('nothingFound')} description={t('tryDifferentSearch')} />
          ) : (
            <Text style={styles.hint}>{t('globalSearchHint')}</Text>
          )
        }
      />
    </Screen>
  );
}

const styles = themedSheet((c: ThemeTokens) => StyleSheet.create({
  searchWrap: {
    flexDirection: 'row', alignItems: 'center', gap: 10,
    backgroundColor: c.white, borderRadius: 18, borderWidth: 1,
    borderColor: '#E8F0EA', paddingHorizontal: 14, height: 50,
    marginHorizontal: 16, marginBottom: 8,
    shadowColor: '#0A3F22', shadowOpacity: 0.05, shadowRadius: 10,
    shadowOffset: { width: 0, height: 3 }, elevation: 2,
  },
  input: { flex: 1, fontSize: 15, color: c.ink, paddingVertical: 0 },
  list: { paddingHorizontal: 16, paddingBottom: 40, gap: 2 },
  row: {
    flexDirection: 'row', alignItems: 'center', gap: 12,
    backgroundColor: c.white, borderRadius: 16, padding: 12, marginBottom: 6,
  },
  pressed: { opacity: 0.75 },
  rowTitle: { color: c.ink, fontSize: 15, fontWeight: '700' },
  rowSub: { color: '#4F6455', fontSize: 12, marginTop: 1 },
  hint: { color: '#4F6455', fontSize: 13, textAlign: 'center', marginTop: 40, paddingHorizontal: 24 },
}));
