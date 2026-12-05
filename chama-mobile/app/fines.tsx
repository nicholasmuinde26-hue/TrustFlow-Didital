import React from 'react';
import { Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from '@/src/settings/haptics';
import { useQuery } from '@tanstack/react-query';
import api, { unwrap } from '../src/api/client';
import ScreenHeader from '../src/components/ScreenHeader';
import EmptyState from '../src/components/EmptyState';
import { Card, colors, formatKes, PrimaryButton, Screen, themedSheet } from '../src/components/ui';
import { CHIP_TONES } from '../src/components/kit';
import { useWorkspace } from '../src/workspace/WorkspaceContext';
import { useI18n } from '../src/i18n/LanguageContext';
import { ThemeTokens } from '../src/theme/tokens';

// Member-facing fines screen — mirrors GET /workspaces/:id/fines. Members
// see only their own fines; officials see the whole book plus a link to
// the leadership console where fines are issued/reminded/share-out.

type Fine = {
  id: string;
  memberId?: string;
  memberName?: string;
  reasonType?: string;
  reason?: string;
  amount?: number;
  dueDate?: string;
  status?: 'outstanding' | 'paid' | 'waived' | string;
  issuedAt?: string;
  paidAmount?: number;
  outstanding?: number;
};

type FinesResponse = {
  fines?: Fine[];
  totals?: {
    assessed?: number;
    collected?: number;
    outstanding?: number;
    count?: number;
  };
};

function fmtDate(value?: string): string {
  if (!value) return '';
  const d = new Date(value);
  return Number.isNaN(d.getTime())
    ? ''
    : d.toLocaleDateString('en-KE', { day: 'numeric', month: 'short', year: 'numeric' });
}

const STATUS_STYLE: Record<string, { bg: string; fg: string }> = {
  outstanding: CHIP_TONES.red,
  paid: CHIP_TONES.green,
  waived: { bg: '#E8F0EA', fg: '#4F6455' },
};

export default function FinesScreen() {
  const { t } = useI18n();
  const { activeWorkspace, type, isOfficial, isReadOnly } = useWorkspace();
  const workspaceId = activeWorkspace?._id || activeWorkspace?.id;
  const isChama = type === 'chama';

  const finesQuery = useQuery<FinesResponse>({
    queryKey: ['member-fines', workspaceId],
    enabled: Boolean(workspaceId) && isChama,
    queryFn: async () => {
      const res = unwrap<FinesResponse>(await api.get(`/workspaces/${workspaceId}/fines`));
      return res || {};
    },
    staleTime: 30_000,
  });

  const fines = Array.isArray(finesQuery.data?.fines) ? finesQuery.data!.fines! : [];
  const totals = finesQuery.data?.totals || {};

  const goPay = async () => {
    try { await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light); } catch {}
    // Fines post as contribution obligations — the contribute flow is the
    // receipted way to settle them.
    router.push('/contribute' as any);
  };

  const openConsole = async () => {
    try { await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light); } catch {}
    router.push('/leadership/fines' as any);
  };

  return (
    <Screen>
      <ScreenHeader title={t('finesTitle')} subtitle={t('finesSub')} assistant />
      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.content}
        refreshControl={
          <RefreshControl
            refreshing={finesQuery.isRefetching}
            onRefresh={async () => { await finesQuery.refetch(); }}
            tintColor={colors.green}
          />
        }
      >
        {!isChama ? (
          <EmptyState
            icon="alert-circle-outline"
            title={t('finesChamaOnly')}
            description={t('finesChamaOnlyDesc')}
          />
        ) : finesQuery.isLoading ? (
          <Card><Text style={styles.muted}>{t('loading')}</Text></Card>
        ) : finesQuery.isError ? (
          <Card>
            <Text style={styles.errorText}>{t('notifLoadError')}</Text>
            <Pressable onPress={() => finesQuery.refetch()}>
              <Text style={styles.retry}>{t('tapToRetry')}</Text>
            </Pressable>
          </Card>
        ) : (
          <>
            {/* Totals strip */}
            <View style={styles.totalsRow}>
              <Card style={styles.totalCard}>
                <Text style={styles.totalLabel}>{t('finesOutstanding')}</Text>
                <Text style={[styles.totalValue, { color: colors.red }]}>
                  {formatKes(totals.outstanding ?? 0)}
                </Text>
              </Card>
              <Card style={styles.totalCard}>
                <Text style={styles.totalLabel}>{t('finesAssessed')}</Text>
                <Text style={styles.totalValue}>{formatKes(totals.assessed ?? 0)}</Text>
              </Card>
              <Card style={styles.totalCard}>
                <Text style={styles.totalLabel}>{t('finesCount')}</Text>
                <Text style={styles.totalValue}>{totals.count ?? fines.length}</Text>
              </Card>
            </View>

            {isOfficial && (
              <Pressable
                style={({ pressed }) => [styles.consoleBtn, pressed && { opacity: 0.85 }]}
                onPress={openConsole}
                accessibilityRole="button"
              >
                <Ionicons name="shield-checkmark" size={16} color={colors.green} />
                <Text style={styles.consoleText}>{t('finesOpenConsole')}</Text>
                <Ionicons name="chevron-forward" size={16} color={colors.muted} />
              </Pressable>
            )}

            {fines.length === 0 ? (
              <EmptyState
                icon="shield-checkmark-outline"
                title={t('finesNoneTitle')}
                description={t('finesNoneDesc')}
              />
            ) : (
              fines.map((fine) => {
                const status = String(fine.status || 'outstanding');
                const tone = STATUS_STYLE[status] || STATUS_STYLE.outstanding;
                const outstanding = Number(fine.outstanding ?? Math.max(0, Number(fine.amount || 0) - Number(fine.paidAmount || 0)));
                return (
                  <Card key={fine.id} style={styles.fineCard}>
                    <View style={styles.fineTop}>
                      <View style={[styles.fineIcon, { backgroundColor: tone.bg }]}>
                        <Ionicons
                          name={status === 'paid' ? 'checkmark' : status === 'waived' ? 'remove' : 'alert'}
                          size={16}
                          color={tone.fg}
                        />
                      </View>
                      <View style={{ flex: 1 }}>
                        <Text style={styles.fineReason} numberOfLines={2}>
                          {fine.reason || t('fineFallbackReason')}
                        </Text>
                        <Text style={styles.fineMeta}>
                          {[
                            fine.dueDate ? `${t('duePrefix', { date: fmtDate(fine.dueDate) })}` : null,
                            fine.issuedAt ? fmtDate(fine.issuedAt) : null,
                            isOfficial && fine.memberName ? fine.memberName : null,
                          ].filter(Boolean).join(' · ')}
                        </Text>
                      </View>
                      <View style={styles.fineAmountWrap}>
                        <Text style={styles.fineAmount}>{formatKes(outstanding)}</Text>
                        <View style={[styles.statusPill, { backgroundColor: tone.bg }]}>
                          <Text style={[styles.statusText, { color: tone.fg }]}>{t(`fineStatus_${status}` as any)}</Text>
                        </View>
                      </View>
                    </View>
                    {status === 'outstanding' && outstanding > 0 && !isReadOnly && (
                      <PrimaryButton title={t('finePayNow')} onPress={goPay} />
                    )}
                    {Number(fine.paidAmount || 0) > 0 && status !== 'paid' && (
                      <Text style={styles.paidNote}>
                        {t('finePartPaid', { amount: formatKes(fine.paidAmount) })}
                      </Text>
                    )}
                  </Card>
                );
              })
            )}
          </>
        )}
      </ScrollView>
    </Screen>
  );
}

const styles = themedSheet((c: ThemeTokens) => StyleSheet.create({
  content: { gap: 14, paddingBottom: 32 },
  totalsRow: { flexDirection: 'row', gap: 10 },
  totalCard: { flex: 1, gap: 4, paddingVertical: 14 },
  totalLabel: {
    color: c.muted, fontSize: 10, fontWeight: '800',
    letterSpacing: 0.5, textTransform: 'uppercase',
  },
  totalValue: { color: c.ink, fontSize: 15, fontWeight: '900', fontVariant: ['tabular-nums'] },
  consoleBtn: {
    flexDirection: 'row', alignItems: 'center', gap: 10,
    backgroundColor: c.white, borderRadius: 16,
    borderWidth: 1, borderColor: c.line,
    paddingVertical: 12, paddingHorizontal: 14,
  },
  consoleText: { color: c.green, fontSize: 14, fontWeight: '800', flex: 1 },
  fineCard: { gap: 12 },
  fineTop: { flexDirection: 'row', alignItems: 'flex-start', gap: 12 },
  fineIcon: {
    width: 36, height: 36, borderRadius: 12,
    alignItems: 'center', justifyContent: 'center',
  },
  fineReason: { color: c.ink, fontSize: 15, fontWeight: '800' },
  fineMeta: { color: c.muted, fontSize: 12, marginTop: 3 },
  fineAmountWrap: { alignItems: 'flex-end', gap: 6 },
  fineAmount: { color: c.ink, fontSize: 16, fontWeight: '900', fontVariant: ['tabular-nums'] },
  statusPill: { borderRadius: 100, paddingVertical: 3, paddingHorizontal: 9 },
  statusText: { fontSize: 10, fontWeight: '800', letterSpacing: 0.4, textTransform: 'uppercase' },
  paidNote: { color: c.muted, fontSize: 12 },
  muted: { color: c.muted },
  errorText: { color: c.red, fontSize: 14, fontWeight: '700' },
  retry: { color: c.green, fontSize: 13, fontWeight: '800', marginTop: 6 },
}));
