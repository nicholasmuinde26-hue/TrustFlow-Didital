import React, { useMemo } from 'react';
import {
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TouchableWithoutFeedback,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as Haptics from '@/src/settings/haptics';
import { colors, formatKes, themedSheet } from '../../../components/ui';
import { MoneyStreamItem } from '../types';
import { useI18n } from '../../../i18n/LanguageContext';
import { ThemeTokens } from '../../../theme/tokens';

type Props = {
  visible: boolean;
  onClose: () => void;
  streams: MoneyStreamItem[];
  onSelect: (stream: MoneyStreamItem) => void;
  onPayAllDue?: (totalAmount: number) => void;
};

export default function SmartPaymentChooserSheet({
  visible,
  onClose,
  streams,
  onSelect,
  onPayAllDue,
}: Props) {
  const { t } = useI18n();
  const insets = useSafeAreaInsets();
  // Sort streams: overdue & due items first, followed by open causes, savings, etc.
  const sorted = useMemo(() => {
    const priority = { overdue: 1, due: 2, open: 3, upcoming: 4, paid: 5 };
    return [...streams].sort((a, b) => (priority[a.status] || 99) - (priority[b.status] || 99));
  }, [streams]);

  const dueItems = sorted.filter(s => s.status === 'due' || s.status === 'overdue');
  const totalDue = dueItems.reduce((acc, curr) => acc + (curr.amountDue || 0), 0);

  if (!visible) return null;

  return (
    <Modal transparent visible={visible} animationType="slide" onRequestClose={onClose}>
      <TouchableWithoutFeedback onPress={onClose}>
        <View style={styles.overlay} />
      </TouchableWithoutFeedback>

      <View style={[styles.sheet, { paddingBottom: Math.max(36, insets.bottom + 20) }]}>
        <View style={styles.handle} />

        <View style={styles.header}>
          <Text style={styles.headerTitle}>{t('compMakePayment')}</Text>
          <Pressable onPress={onClose} hitSlop={12} style={styles.closeBtn}>
            <Ionicons name="close" size={22} color={colors.muted} />
          </Pressable>
        </View>

        <ScrollView contentContainerStyle={styles.list} showsVerticalScrollIndicator={false}>
          {/* Pay All Due Combined Action */}
          {dueItems.length > 1 && totalDue > 0 && onPayAllDue ? (
            <Pressable
              style={({ pressed }) => [styles.payAllCard, pressed && styles.pressed]}
              onPress={async () => {
                try {
                  await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
                } catch {}
                onPayAllDue(totalDue);
                onClose();
              }}
            >
              <View style={styles.payAllIcon}>
                <Ionicons name="flash-outline" size={24} color="#ffffff" />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.payAllTitle}>{t('compPayAllDue', { count: dueItems.length })}</Text>
                <Text style={styles.payAllSub}>{t('compPayAllSub')}</Text>
              </View>
              <Text style={styles.payAllAmount}>{formatKes(totalDue)}</Text>
            </Pressable>
          ) : null}

          <Text style={styles.sectionHeader}>{t('compSelectDestination').toUpperCase()}</Text>

          {sorted.map(stream => {
            const isDue = stream.status === 'due' || stream.status === 'overdue';
            return (
              <Pressable
                key={stream.id}
                style={({ pressed }) => [styles.streamRow, pressed && styles.rowPressed]}
                onPress={async () => {
                  try {
                    await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                  } catch {}
                  onSelect(stream);
                  onClose();
                }}
              >
                <View style={[styles.streamIcon, isDue && styles.streamIconDue]}>
                  <Ionicons name={stream.icon as any} size={20} color={isDue ? colors.orange : colors.green} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.streamTitle}>{stream.title}</Text>
                  <Text style={styles.streamSubtitle}>{stream.subtitle || stream.actionLabel}</Text>
                </View>
                <View style={{ alignItems: 'flex-end' }}>
                  <Text style={[styles.streamAmount, isDue && styles.streamAmountDue]}>
                    {formatKes(stream.amountDue)}
                  </Text>
                  <Text style={styles.streamActionLabel}>{stream.actionLabel} →</Text>
                </View>
              </Pressable>
            );
          })}

          {sorted.length === 0 && (
            <View style={styles.emptyWrap}>
              <Text style={styles.emptyText}>{t('compNoDestinations')}</Text>
            </View>
          )}
        </ScrollView>
      </View>
    </Modal>
  );
}

const styles = themedSheet((c: ThemeTokens) => StyleSheet.create({
  overlay: {
    ...StyleSheet.absoluteFill,
    backgroundColor: 'rgba(0,0,0,0.45)',
  },
  sheet: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    backgroundColor: c.white,
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    paddingBottom: 36,
    maxHeight: '82%',
  },
  handle: {
    width: 40,
    height: 4,
    borderRadius: 2,
    backgroundColor: c.line,
    alignSelf: 'center',
    marginTop: 12,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 22,
    paddingVertical: 16,
    borderBottomWidth: 1,
    borderBottomColor: c.line,
  },
  headerTitle: {
    fontSize: 18,
    fontWeight: '800',
    color: c.ink,
  },
  closeBtn: {
    padding: 4,
  },
  list: {
    padding: 18,
    gap: 12,
  },
  payAllCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: '#7c3aed',
    padding: 16,
    borderRadius: 18,
  },
  payAllIcon: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: 'rgba(255,255,255,0.2)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  payAllTitle: {
    color: '#ffffff',
    fontSize: 15,
    fontWeight: '800',
  },
  payAllSub: {
    color: 'rgba(255,255,255,0.75)',
    fontSize: 12,
    marginTop: 2,
  },
  payAllAmount: {
    color: '#ffffff',
    fontSize: 17,
    fontWeight: '900',
  },
  pressed: {
    opacity: 0.85,
    transform: [{ scale: 0.99 }],
  },
  sectionHeader: {
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 1,
    color: c.muted,
    marginTop: 8,
  },
  streamRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 14,
    borderRadius: 16,
    backgroundColor: c.paper,
  },
  rowPressed: {
    backgroundColor: '#eaf5ef',
  },
  streamIcon: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: c.mint,
    alignItems: 'center',
    justifyContent: 'center',
  },
  streamIconDue: {
    backgroundColor: `${c.orange}18`,
  },
  streamTitle: {
    fontSize: 15,
    fontWeight: '800',
    color: c.ink,
  },
  streamSubtitle: {
    fontSize: 12,
    color: c.muted,
    marginTop: 2,
  },
  streamAmount: {
    fontSize: 15,
    fontWeight: '800',
    color: c.ink,
  },
  streamAmountDue: {
    color: c.orange,
  },
  streamActionLabel: {
    fontSize: 12,
    fontWeight: '700',
    color: c.green,
    marginTop: 2,
  },
  emptyWrap: {
    paddingVertical: 32,
    alignItems: 'center',
  },
  emptyText: {
    color: c.muted,
    fontSize: 14,
  },
}));
