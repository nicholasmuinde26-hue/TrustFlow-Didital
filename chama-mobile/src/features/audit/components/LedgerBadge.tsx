import React, { useState } from 'react';
import { Clipboard, Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from '@/src/settings/haptics';
import { appAlert } from '@/src/components/DialogHost';
import { useAuditChainVerify } from '../hooks';
import { useI18n } from '../../../i18n/LanguageContext';
import { themedSheet } from '../../../components/ui';
import { ThemeTokens } from '../../../theme/tokens';

// Glanceable audit-chain status: one pill that says "Ledger verified" (or
// flags a problem), with the technical detail one tap deeper. Shares the
// cached verification query with TrustAuditSection.
export default function LedgerBadge() {
  const { t } = useI18n();
  const verify = useAuditChainVerify();
  const [open, setOpen] = useState(false);

  const data = verify.data;
  const loading = verify.isLoading || verify.isFetching;
  const valid = Boolean(data?.valid) && Number(data?.totalEntries || 0) > 0;
  const empty = !loading && !verify.isError && Number(data?.totalEntries || 0) === 0;

  const tone = verify.isError ? 'amber' : valid ? 'green' : empty ? 'muted' : 'red';
  const icon = valid ? 'shield-checkmark' : verify.isError || empty ? 'shield-outline' : 'alert-circle';
  const label = loading
    ? t('auditStatusChecking')
    : verify.isError
      ? t('auditVerifyBtn')
      : empty
        ? t('auditStatusNoLogs')
        : valid
          ? t('auditStatusIntact')
          : t('auditStatusFlagged');

  const chipBg = tone === 'green' ? '#DDF1E1' : tone === 'red' ? '#FBE3DC' : tone === 'amber' ? '#FDEBD3' : '#E8F0EA';
  const chipFg = tone === 'green' ? '#0F6B26' : tone === 'red' ? '#A3330F' : tone === 'amber' ? '#9A4A0B' : '#4F6455';

  const copyTip = async () => {
    if (!data?.chainTip) return;
    Clipboard.setString(data.chainTip);
    try { await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light); } catch {}
    appAlert(t('auditCopiedTitle'), t('auditCopiedMsg'));
  };

  return (
    <View style={styles.wrap}>
      <Pressable
        style={({ pressed }) => [styles.pill, { backgroundColor: chipBg }, pressed && { opacity: 0.85 }]}
        onPress={() => {
          void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
          setOpen((v) => !v);
        }}
        accessibilityRole="button"
        accessibilityLabel={`${t('auditTitle')}: ${label}`}
      >
        <Ionicons name={icon as any} size={14} color={chipFg} />
        <Text style={[styles.pillText, { color: chipFg }]} numberOfLines={1}>
          {t('auditTitle')} · {label}
        </Text>
        <Ionicons name={open ? 'chevron-up' : 'chevron-down'} size={13} color={chipFg} />
      </Pressable>

      {open && (
        <View style={styles.detail}>
          {verify.isError ? (
            <Text style={styles.detailText}>{t('auditServiceError')}</Text>
          ) : (
            <>
              <View style={styles.metricRow}>
                <Text style={styles.metricLabel}>{t('auditVerifiedEntries').toUpperCase()}</Text>
                <Text style={styles.metricVal}>{t('auditRecords', { n: data?.verifiedEntries ?? 0 })}</Text>
              </View>
              {data?.chainTip ? (
                <Pressable onPress={copyTip} style={styles.tipRow} accessibilityRole="button">
                  <Text style={styles.tipText} numberOfLines={1}>
                    {data.chainTip.slice(0, 18)}…{data.chainTip.slice(-10)}
                  </Text>
                  <Ionicons name="copy-outline" size={13} color="#4F6455" />
                </Pressable>
              ) : null}
              <Text style={styles.detailText}>
                {data?.verifiedAt
                  ? `${t('auditLastChecked')}: ${new Date(data.verifiedAt).toLocaleString('en-KE')}`
                  : ''}
              </Text>
            </>
          )}
          <Pressable
            style={({ pressed }) => [styles.reverify, pressed && { opacity: 0.85 }]}
            onPress={() => { void verify.refetch(); }}
            disabled={loading}
            accessibilityRole="button"
          >
            <Ionicons name="refresh-outline" size={13} color="#0F6B26" />
            <Text style={styles.reverifyText}>{t('auditReverifyBtn')}</Text>
          </Pressable>
        </View>
      )}
    </View>
  );
}

const styles = themedSheet((c: ThemeTokens) => StyleSheet.create({
  wrap: { gap: 8 },
  pill: {
    flexDirection: 'row', alignItems: 'center', gap: 7,
    alignSelf: 'flex-start', borderRadius: 999,
    paddingVertical: 8, paddingHorizontal: 13,
  },
  pillText: { fontSize: 12, fontWeight: '800', flexShrink: 1 },
  detail: {
    backgroundColor: c.white, borderRadius: 16, borderWidth: 1,
    borderColor: '#E8F0EA', padding: 13, gap: 8,
  },
  metricRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  metricLabel: { fontSize: 10, fontWeight: '800', letterSpacing: 0.8, color: '#4F6455' },
  metricVal: { fontSize: 14, fontWeight: '800', color: c.ink },
  tipRow: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    backgroundColor: '#F3F9F4', borderRadius: 10, padding: 9,
  },
  tipText: { fontSize: 12, fontFamily: 'monospace', color: c.ink, flex: 1 },
  detailText: { fontSize: 12, color: '#4F6455' },
  reverify: {
    flexDirection: 'row', alignItems: 'center', gap: 5,
    alignSelf: 'flex-start', paddingVertical: 4, paddingHorizontal: 2,
  },
  reverifyText: { fontSize: 12, fontWeight: '800', color: '#0F6B26' },
}));
