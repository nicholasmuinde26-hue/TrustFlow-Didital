import React from 'react';
import { Pressable, RefreshControl, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { Card, colors, Screen, themedSheet } from '../../components/ui';
import { useI18n } from '../../i18n/LanguageContext';
import { useLeadershipSession } from './session';
import { ThemeTokens } from '../../theme/tokens';

// Shared chrome for every Leadership Desk sub-screen: back button,
// title, and a lock button that ends the PIN session and pops back to
// the desk home (which re-arms the biometric/PIN gate via the layout).
export function DeskHeader({ title, subtitle }: { title: string; subtitle?: string }) {
  const { t } = useI18n();
  const session = useLeadershipSession();
  return (
    <View style={styles.header}>
      <View style={styles.headerLeft}>
        <Pressable onPress={() => router.back()} hitSlop={12} style={styles.backBtn} accessibilityLabel={t('back')}>
          <Ionicons name="chevron-back" size={22} color={colors.ink} />
        </Pressable>
        <View style={{ flex: 1 }}>
          <Text style={styles.headerTitle} numberOfLines={1}>{title}</Text>
          {subtitle ? <Text style={styles.headerSub} numberOfLines={1}>{subtitle}</Text> : null}
        </View>
      </View>
      <Pressable
        onPress={() => { session.lock(); router.back(); }}
        hitSlop={12}
        style={styles.closeBtn}
        accessibilityLabel={t('lockCloseA11y')}
      >
        <Ionicons name="lock-closed-outline" size={18} color={colors.ink} />
      </Pressable>
    </View>
  );
}

export function DeskScreen({
  title,
  subtitle,
  children,
  refreshing,
  onRefresh,
}: {
  title: string;
  subtitle?: string;
  children: React.ReactNode;
  refreshing?: boolean;
  onRefresh?: () => void;
}) {
  return (
    <Screen>
      <DeskHeader title={title} subtitle={subtitle} />
      <ScrollView
        contentContainerStyle={styles.scroll}
        showsVerticalScrollIndicator={false}
        refreshControl={
          onRefresh ? (
            <RefreshControl refreshing={Boolean(refreshing)} onRefresh={onRefresh} tintColor={colors.green} />
          ) : undefined
        }
      >
        {children}
        <View style={{ height: 32 }} />
      </ScrollView>
    </Screen>
  );
}

export function SectionLabel({ children }: { children: React.ReactNode }) {
  return <Text style={styles.sectionLabel}>{children}</Text>;
}

export function KvRow({ label, value, danger }: { label: string; value: React.ReactNode; danger?: boolean }) {
  return (
    <View style={styles.kvRow}>
      <Text style={styles.kvLabel}>{label}</Text>
      <Text style={[styles.kvValue, danger && { color: colors.red }]}>{value}</Text>
    </View>
  );
}

export function Pill({ label, tone = 'neutral' }: { label: string; tone?: 'neutral' | 'green' | 'red' | 'amber' | 'sky' | 'violet' }) {
  const tones: Record<string, { bg: string; fg: string }> = {
    neutral: { bg: `${colors.muted}18`, fg: colors.muted },
    green: { bg: `${colors.green}18`, fg: colors.green },
    red: { bg: `${colors.red}18`, fg: colors.red },
    amber: { bg: `${colors.orange}22`, fg: colors.orange },
    sky: { bg: '#e0f2fe', fg: '#0369a1' },
    violet: { bg: '#ede9fe', fg: '#6d28d9' },
  };
  const toneStyle = tones[tone] || tones.neutral;
  return (
    <View style={[styles.pill, { backgroundColor: toneStyle.bg }]}>
      <Text style={[styles.pillText, { color: toneStyle.fg }]}>{label}</Text>
    </View>
  );
}

export function EmptyNote({ text }: { text: string }) {
  return (
    <Card style={styles.emptyCard}>
      <Text style={styles.emptyText}>{text}</Text>
    </Card>
  );
}

export function ActionButton({
  label,
  onPress,
  tone = 'primary',
  disabled,
  icon,
}: {
  label: string;
  onPress: () => void;
  tone?: 'primary' | 'ghost' | 'danger';
  disabled?: boolean;
  icon?: string;
}) {
  const palette = {
    primary: { bg: colors.green, fg: '#fff', border: 'transparent' },
    ghost: { bg: 'transparent', fg: colors.ink, border: colors.line },
    danger: { bg: `${colors.red}12`, fg: colors.red, border: `${colors.red}30` },
  }[tone];
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      style={({ pressed }) => [
        styles.actionBtn,
        { backgroundColor: palette.bg, borderColor: palette.border, opacity: disabled ? 0.5 : pressed ? 0.85 : 1 },
      ]}
    >
      {icon ? <Ionicons name={icon as any} size={14} color={palette.fg} /> : null}
      <Text style={[styles.actionBtnText, { color: palette.fg }]}>{label}</Text>
    </Pressable>
  );
}

export function Field({
  label,
  value,
  onChangeText,
  placeholder,
  keyboardType,
  multiline,
}: {
  label: string;
  value: string;
  onChangeText: (v: string) => void;
  placeholder?: string;
  keyboardType?: 'default' | 'numeric' | 'phone-pad';
  multiline?: boolean;
}) {
  return (
    <View style={{ gap: 4 }}>
      <Text style={styles.fieldLabel}>{label}</Text>
      <Card style={[styles.fieldCard, multiline && { minHeight: 80 }]}>
        <TextInput
          value={value}
          onChangeText={onChangeText}
          placeholder={placeholder}
          placeholderTextColor={colors.muted}
          keyboardType={keyboardType}
          multiline={multiline}
          style={styles.fieldInput}
        />
      </Card>
    </View>
  );
}

export function money(n: number | string | null | undefined): string {
  const num = Number(n || 0);
  return `KES ${num.toLocaleString('en-KE', { maximumFractionDigits: 0 })}`;
}

export function fmtDate(d?: string | null): string {
  if (!d) return '—';
  const dt = new Date(d);
  if (Number.isNaN(dt.getTime())) return '—';
  return dt.toLocaleDateString('en-KE', { day: 'numeric', month: 'short', year: 'numeric' });
}

const styles = themedSheet((c: ThemeTokens) => StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingBottom: 12,
    borderBottomWidth: 1,
    borderBottomColor: c.line,
    marginBottom: 4,
  },
  headerLeft: { flexDirection: 'row', alignItems: 'center', gap: 4, flex: 1 },
  backBtn: { padding: 6 },
  headerTitle: { fontSize: 17, fontWeight: '900', color: c.ink },
  headerSub: { fontSize: 11, color: c.muted, marginTop: 1 },
  closeBtn: { padding: 8 },
  scroll: { paddingTop: 14, gap: 14 },
  sectionLabel: {
    color: c.muted, fontSize: 11, fontWeight: '800',
    letterSpacing: 1, paddingLeft: 4,
  },
  kvRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 8 },
  kvLabel: { color: c.muted, fontSize: 13, fontWeight: '700', flex: 1 },
  kvValue: { color: c.ink, fontSize: 14, fontWeight: '900' },
  pill: { borderRadius: 100, paddingVertical: 3, paddingHorizontal: 9, alignSelf: 'flex-start' },
  pillText: { fontSize: 10, fontWeight: '800', textTransform: 'uppercase', letterSpacing: 0.4 },
  emptyCard: { paddingVertical: 24, alignItems: 'center' },
  emptyText: { color: c.muted, fontSize: 13, fontWeight: '600', textAlign: 'center' },
  actionBtn: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6,
    borderRadius: 12, paddingVertical: 11, paddingHorizontal: 16,
    borderWidth: 1, borderColor: 'transparent',
  },
  actionBtnText: { fontSize: 13, fontWeight: '800' },
  fieldLabel: { color: c.muted, fontSize: 11, fontWeight: '800', paddingLeft: 4 },
  fieldCard: { paddingHorizontal: 12, paddingVertical: 4 },
  fieldInput: { color: c.ink, fontSize: 14, fontWeight: '600', paddingVertical: 8 },
}));
