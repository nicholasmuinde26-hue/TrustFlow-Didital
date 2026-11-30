import React, { useState } from 'react';
import { ActivityIndicator, Clipboard, Pressable, Share, StyleSheet, Text, View } from 'react-native';
import { appAlert } from '@/src/components/DialogHost';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from '@/src/settings/haptics';
import api, { unwrap } from '../../../api/client';
import { useAuth } from '../../../auth/AuthContext';
import { Card, colors, themedSheet } from '../../../components/ui';
import { useI18n } from '../../../i18n/LanguageContext';
import { ThemeTokens } from '../../../theme/tokens';

export type AuditChainVerification = {
  valid: boolean;
  totalEntries: number;
  verifiedEntries: number;
  chainTip: string | null;
  expectedTotalEntries?: number;
  expectedChainTip?: string | null;
  tipMatchesChainState?: boolean;
  brokenAtSequence?: number;
  reason?: string;
  verifiedAt?: string;
};

type CheckState = 'never_checked' | 'checking' | 'valid' | 'broken' | 'empty' | 'error';

export default function TrustAuditSection() {
  const { t } = useI18n();
  const { workspace } = useAuth();
  const workspaceId = workspace?._id || workspace?.id;

  const [state, setState] = useState<CheckState>('never_checked');
  const [data, setData] = useState<AuditChainVerification | null>(null);
  const [errorMessage, setErrorMessage] = useState<string>('');

  const runVerification = async () => {
    if (!workspaceId) return;
    setState('checking');
    try {
      await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    } catch {}

    try {
      const response = await api.get(`/chamas/${workspaceId}/trust-timeline/verify`);
      const verification = unwrap<AuditChainVerification>(response);
      setData(verification);

      if (!verification) {
        setState('error');
        setErrorMessage(t('auditInvalidResponse'));
        return;
      }

      if (verification.totalEntries === 0) {
        setState('empty');
      } else if (verification.valid) {
        setState('valid');
        try {
          await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
        } catch {}
      } else {
        setState('broken');
        try {
          await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
        } catch {}
      }
    } catch (err: any) {
      setState('error');
      setErrorMessage(err?.response?.data?.message || t('auditServiceError'));
    }
  };

  const copyHash = async () => {
    if (!data?.chainTip) return;
    Clipboard.setString(data.chainTip);
    try {
      await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    } catch {}
    appAlert(t('auditCopiedTitle'), t('auditCopiedMsg'));
  };

  const shareProof = async () => {
    if (!data?.chainTip) return;
    try {
      await Share.share({
        message: t('auditShareMsg', { name: workspace?.name ?? '', tip: data.chainTip, entries: data.verifiedEntries, at: data.verifiedAt ? new Date(data.verifiedAt).toLocaleString('en-KE') : t('auditShareRecent') }),
      });
    } catch {}
  };

  return (
    <Card style={styles.card}>
      <View style={styles.header}>
        <View style={styles.iconWrap}>
          <Ionicons
            name={state === 'valid' ? 'shield-checkmark' : state === 'broken' ? 'alert-circle' : 'shield-outline'}
            size={22}
            color={state === 'valid' ? colors.green : state === 'broken' ? colors.red : colors.muted}
          />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={styles.title}>{t('auditTitle')}</Text>
          <Text style={styles.subtitle}>{t('auditTamper')}</Text>
        </View>
        <View style={[styles.statusPill, state === 'valid' && styles.statusPillValid, state === 'broken' && styles.statusPillBroken]}>
          <Text style={[styles.statusPillText, state === 'valid' && styles.statusPillTextValid, state === 'broken' && styles.statusPillTextBroken]}>
            {state === 'never_checked' ? t('auditStatusNotVerified') : state === 'checking' ? t('auditStatusChecking') : state === 'valid' ? t('auditStatusIntact') : state === 'empty' ? t('auditStatusNoLogs') : t('auditStatusFlagged')}
          </Text>
        </View>
      </View>

      {/* State Renderings */}
      {state === 'never_checked' && (
        <Text style={styles.infoText}>{t('auditInfo')}</Text>
      )}

      {state === 'checking' && (
        <View style={styles.loadingBox}>
          <ActivityIndicator color={colors.green} size="small" />
          <Text style={styles.loadingText}>{t('auditChecking')}</Text>
        </View>
      )}

      {state === 'valid' && data && (
        <View style={styles.resultBox}>
          <View style={styles.metricsRow}>
            <View>
              <Text style={styles.metricLabel}>{t('auditVerifiedEntries').toUpperCase()}</Text>
              <Text style={styles.metricVal}>{t('auditRecords', { n: data.verifiedEntries })}</Text>
            </View>
            <View style={{ alignItems: 'flex-end' }}>
              <Text style={styles.metricLabel}>{t('auditLastChecked').toUpperCase()}</Text>
              <Text style={styles.metricVal}>
                {data.verifiedAt ? new Date(data.verifiedAt).toLocaleTimeString('en-KE', { hour: '2-digit', minute: '2-digit' }) : t('auditJustNow')}
              </Text>
            </View>
          </View>

          {data.chainTip ? (
            <Pressable onPress={copyHash} style={styles.hashRow}>
              <View style={{ flex: 1 }}>
                <Text style={styles.hashLabel}>{t('auditChainTip').toUpperCase()}</Text>
                <Text style={styles.hashValue} numberOfLines={1}>
                  {data.chainTip.slice(0, 16)}...{data.chainTip.slice(-12)}
                </Text>
              </View>
              <Ionicons name="copy-outline" size={16} color={colors.muted} />
            </Pressable>
          ) : null}
        </View>
      )}

      {state === 'empty' && (
        <View style={styles.noticeBox}>
          <Text style={styles.noticeText}>{t('auditNoEntries')}</Text>
        </View>
      )}

      {state === 'broken' && data && (
        <View style={[styles.noticeBox, { backgroundColor: `${colors.red}12`, borderColor: `${colors.red}30` }]}>
          <Text style={[styles.noticeText, { color: colors.red }]}>
            {t('auditBroken', { n: data.brokenAtSequence || '—', reason: data.reason || t('auditHashMismatch') })}
          </Text>
        </View>
      )}

      {state === 'error' && (
        <View style={styles.noticeBox}>
          <Text style={styles.noticeText}>{errorMessage}</Text>
        </View>
      )}

      {/* Actions */}
      <View style={styles.actionsRow}>
        <Pressable
          style={({ pressed }) => [styles.verifyBtn, pressed && styles.pressed]}
          onPress={runVerification}
          disabled={state === 'checking'}
        >
          <Ionicons name="refresh-outline" size={16} color={colors.white} />
          <Text style={styles.verifyBtnText}>
            {state === 'never_checked' ? t('auditVerifyBtn') : t('auditReverifyBtn')}
          </Text>
        </Pressable>

        {state === 'valid' && (
          <Pressable
            style={({ pressed }) => [styles.shareBtn, pressed && styles.pressed]}
            onPress={shareProof}
          >
            <Ionicons name="share-social-outline" size={18} color={colors.ink} />
          </Pressable>
        )}
      </View>
    </Card>
  );
}

const styles = themedSheet((c: ThemeTokens) => StyleSheet.create({
  card: {
    padding: 16,
    gap: 14,
    backgroundColor: c.white,
    borderWidth: 1,
    borderColor: c.line,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  iconWrap: {
    width: 38,
    height: 38,
    borderRadius: 12,
    backgroundColor: c.mint,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: {
    fontSize: 16,
    fontWeight: '800',
    color: c.ink,
  },
  subtitle: {
    fontSize: 12,
    color: c.muted,
    marginTop: 2,
  },
  statusPill: {
    paddingVertical: 4,
    paddingHorizontal: 8,
    borderRadius: 100,
    backgroundColor: c.paper,
  },
  statusPillValid: {
    backgroundColor: c.mint,
  },
  statusPillBroken: {
    backgroundColor: `${c.red}18`,
  },
  statusPillText: {
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.5,
    color: c.muted,
  },
  statusPillTextValid: {
    color: c.green,
  },
  statusPillTextBroken: {
    color: c.red,
  },
  infoText: {
    fontSize: 13,
    color: c.muted,
    lineHeight: 18,
  },
  loadingBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 12,
    backgroundColor: c.paper,
    borderRadius: 12,
  },
  loadingText: {
    flex: 1,
    fontSize: 13,
    color: c.muted,
  },
  resultBox: {
    gap: 10,
  },
  metricsRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: 8,
    borderTopWidth: 1,
    borderBottomWidth: 1,
    borderColor: c.line,
  },
  metricLabel: {
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.8,
    color: c.muted,
  },
  metricVal: {
    fontSize: 15,
    fontWeight: '800',
    color: c.ink,
    marginTop: 2,
  },
  hashRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: c.paper,
    padding: 10,
    borderRadius: 10,
  },
  hashLabel: {
    fontSize: 9,
    fontWeight: '800',
    color: c.muted,
  },
  hashValue: {
    fontSize: 12,
    fontFamily: 'monospace',
    color: c.ink,
    marginTop: 2,
  },
  noticeBox: {
    padding: 12,
    backgroundColor: c.paper,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: c.line,
  },
  noticeText: {
    fontSize: 13,
    color: c.muted,
    lineHeight: 18,
  },
  actionsRow: {
    flexDirection: 'row',
    gap: 8,
  },
  verifyBtn: {
    flex: 1,
    minHeight: 44,
    borderRadius: 12,
    backgroundColor: c.green,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  verifyBtnText: {
    color: c.white,
    fontSize: 14,
    fontWeight: '800',
  },
  shareBtn: {
    width: 44,
    height: 44,
    borderRadius: 12,
    backgroundColor: c.paper,
    borderWidth: 1,
    borderColor: c.line,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pressed: {
    opacity: 0.85,
    transform: [{ scale: 0.99 }],
  },
}));
