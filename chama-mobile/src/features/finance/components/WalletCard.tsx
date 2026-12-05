import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from '@/src/settings/haptics';
import { colors, formatKes, themedSheet } from '../../../components/ui';
import { useI18n } from '../../../i18n/LanguageContext';
import { toggleWalletVisibility, useWalletVisibility, walletActivity } from '../walletVisibility';
import { ThemeTokens } from '../../../theme/tokens';

type Props = {
  balance: number;
  pendingWithdrawal?: number;
  contributedTotal?: number;
  savingsBalance?: number;
  loanOutstanding?: number;
  onTopUp: () => void;
  onWithdraw: () => void;
  onStatements?: () => void;
  onManagePin?: () => void;
  onOpen?: () => void;
};

export default function WalletCard({
  balance,
  pendingWithdrawal = 0,
  contributedTotal = 0,
  savingsBalance = 0,
  loanOutstanding,
  onTopUp,
  onWithdraw,
  onStatements,
  onManagePin,
  onOpen,
}: Props) {
  const { t } = useI18n();
  const revealed = useWalletVisibility();
  const hidden = !revealed;
  const fmt = (n: number) => (hidden ? '••••••' : formatKes(n));

  const handle = async (fn: () => void) => {
    walletActivity();
    try {
      await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    } catch {}
    fn();
  };

  const displayBalance = hidden ? '••••••' : formatKes(balance);

  return (
    <View style={styles.card} onTouchStart={walletActivity}>
      {/* Decorative circles */}
      <View style={styles.decorCircleLarge} />
      <View style={styles.decorCircleSmall} />

      {/* Header row */}
      <View style={styles.headerRow}>
        <View style={styles.walletBadge}>
          <Ionicons name="wallet" size={16} color="#ffffff" />
        </View>
        <Text style={styles.caption}>{t('compWallet')}</Text>
        {onOpen ? (
          <Pressable
            style={styles.eyeBtn}
            onPress={() => handle(onOpen)}
            accessibilityRole="button"
            accessibilityLabel={t('compWallet')}
            hitSlop={8}
          >
            <Ionicons name="chevron-forward" size={18} color="rgba(255,255,255,0.85)" />
          </Pressable>
        ) : null}
        {onManagePin ? (
          <Pressable
            style={styles.eyeBtn}
            onPress={() => handle(onManagePin)}
            accessibilityRole="button"
            accessibilityLabel={t('walletPinTitle')}
            hitSlop={8}
          >
            <Ionicons name="keypad-outline" size={18} color="rgba(255,255,255,0.85)" />
          </Pressable>
        ) : null}
        <Pressable
          style={styles.eyeBtn}
          onPress={() => { void toggleWalletVisibility(t('bioPromptWallet')); }}
          accessibilityRole="button"
          accessibilityLabel={hidden ? t('walletShowBalance') : t('walletHideBalance')}
          hitSlop={8}
        >
          <Ionicons name={hidden ? 'eye-off-outline' : 'eye-outline'} size={18} color="rgba(255,255,255,0.85)" />
        </Pressable>
      </View>

      {/* Balance */}
      <Text style={styles.balance} numberOfLines={1} adjustsFontSizeToFit>
        {displayBalance}
      </Text>
      {pendingWithdrawal > 0 ? (
        <View style={styles.pendingChip}>
          <Ionicons name="time-outline" size={11} color="#ffd8a8" />
          <Text style={styles.pendingText}>{hidden ? '••••••' : t('walletPending', { amount: formatKes(pendingWithdrawal) })}</Text>
        </View>
      ) : null}

      {/* Mini stats */}
      <View style={styles.statsRow}>
        {[
          { label: t('compTotalContributed'), value: fmt(contributedTotal) },
          { label: t('savings'), value: fmt(savingsBalance) },
          ...(loanOutstanding !== undefined
            ? [{ label: t('loanDue'), value: loanOutstanding > 0 ? fmt(loanOutstanding) : '—' }]
            : []),
        ].map((stat, i) => (
          <React.Fragment key={stat.label}>
            {i > 0 ? <View style={styles.statDivider} /> : null}
            <View style={styles.statCol}>
              <Text style={styles.statLabel}>{stat.label}</Text>
              <Text style={styles.statValue}>{stat.value}</Text>
            </View>
          </React.Fragment>
        ))}
      </View>

      {/* Quick actions */}
      <View style={styles.actionsRow}>
        <Pressable
          style={({ pressed }) => [styles.actionBtn, pressed && styles.pressed]}
          onPress={() => handle(onTopUp)}
          accessibilityRole="button"
          accessibilityLabel={t('compTopUp')}
        >
          <View style={styles.actionIcon}>
            <Ionicons name="add" size={18} color={colors.green} />
          </View>
          <Text style={styles.actionText}>{t('compTopUp')}</Text>
        </Pressable>

        <Pressable
          style={({ pressed }) => [styles.actionBtn, pressed && styles.pressed]}
          onPress={() => handle(onWithdraw)}
          accessibilityRole="button"
          accessibilityLabel={t('compWithdraw')}
        >
          <View style={styles.actionIcon}>
            <Ionicons name="arrow-up-outline" size={18} color={colors.green} />
          </View>
          <Text style={styles.actionText}>{t('compWithdraw')}</Text>
        </Pressable>

        {onStatements ? (
          <Pressable
            style={({ pressed }) => [styles.actionBtn, pressed && styles.pressed]}
            onPress={() => handle(onStatements)}
            accessibilityRole="button"
            accessibilityLabel={t('compStatements')}
          >
            <View style={styles.actionIcon}>
              <Ionicons name="document-text-outline" size={18} color={colors.green} />
            </View>
            <Text style={styles.actionText}>{t('compStatements')}</Text>
          </Pressable>
        ) : null}
      </View>
    </View>
  );
}

const styles = themedSheet((c: ThemeTokens) => StyleSheet.create({
  card: {
    backgroundColor: c.deepGreen,
    borderRadius: 24,
    padding: 20,
    overflow: 'hidden',
    gap: 14,
  },
  decorCircleLarge: {
    position: 'absolute',
    top: -60,
    right: -60,
    width: 180,
    height: 180,
    borderRadius: 90,
    backgroundColor: 'rgba(255,255,255,0.06)',
  },
  decorCircleSmall: {
    position: 'absolute',
    bottom: -40,
    left: -30,
    width: 120,
    height: 120,
    borderRadius: 60,
    backgroundColor: 'rgba(255,255,255,0.05)',
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  walletBadge: {
    width: 30,
    height: 30,
    borderRadius: 10,
    backgroundColor: 'rgba(255,255,255,0.16)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  caption: {
    color: 'rgba(255,255,255,0.85)',
    fontSize: 13,
    fontWeight: '700',
    flex: 1,
  },
  eyeBtn: {
    width: 32,
    height: 32,
    borderRadius: 10,
    backgroundColor: 'rgba(255,255,255,0.12)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  balance: {
    color: '#ffffff',
    fontSize: 32,
    fontWeight: '900',
    letterSpacing: -0.5,
    fontVariant: ['tabular-nums'],
  },
  pendingChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    alignSelf: 'flex-start',
    backgroundColor: 'rgba(255,216,168,0.15)',
    borderRadius: 100,
    paddingVertical: 4,
    paddingHorizontal: 10,
  },
  pendingText: {
    color: '#ffd8a8',
    fontSize: 11,
    fontWeight: '700',
  },
  statsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    borderTopWidth: 1,
    borderTopColor: 'rgba(255,255,255,0.14)',
    paddingTop: 12,
  },
  statCol: { flex: 1, gap: 2 },
  statDivider: {
    width: 1,
    height: 28,
    backgroundColor: 'rgba(255,255,255,0.18)',
    marginHorizontal: 12,
  },
  statLabel: {
    color: 'rgba(255,255,255,0.6)',
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 0.4,
    textTransform: 'uppercase',
  },
  statValue: {
    color: '#ffffff',
    fontSize: 14,
    fontWeight: '800',
    fontVariant: ['tabular-nums'],
  },
  actionsRow: {
    flexDirection: 'row',
    gap: 10,
    borderTopWidth: 1,
    borderTopColor: 'rgba(255,255,255,0.14)',
    paddingTop: 14,
  },
  actionBtn: {
    flex: 1,
    alignItems: 'center',
    gap: 6,
  },
  actionIcon: {
    width: 42,
    height: 42,
    borderRadius: 14,
    backgroundColor: '#ffffff',
    alignItems: 'center',
    justifyContent: 'center',
  },
  actionText: {
    color: 'rgba(255,255,255,0.9)',
    fontSize: 11,
    fontWeight: '800',
  },
  pressed: {
    opacity: 0.7,
  },
}));
