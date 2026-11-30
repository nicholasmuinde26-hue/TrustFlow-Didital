import React from 'react';
import { Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { appAlert } from '@/src/components/DialogHost';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from '@/src/settings/haptics';
import ScreenHeader from '../src/components/ScreenHeader';
import { LoadingSkeleton } from '../src/components/LoadingSkeleton';
import EmptyState from '../src/components/EmptyState';
import { Card, colors, Screen, themedSheet } from '../src/components/ui';
import { useWorkspace } from '../src/workspace/WorkspaceContext';
import { useGroupAuditLogs, useGroupAuditVerification } from '../src/features/groupActivity/hooks';
import { GroupAuditLog } from '../src/features/groupActivity/api';
import { useI18n } from '../src/i18n/LanguageContext';
import { ThemeTokens } from '../src/theme/tokens';

function humanizeAction(action?: string): string {
  if (!action) return 'Activity';
  return action
    .toLowerCase()
    .split('_')
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(' ');
}

function actorName(log: GroupAuditLog): string {
  const actor = log.actorUserId;
  if (actor && typeof actor === 'object') return actor.name || actor.phone || actor.email || 'System';
  return 'System';
}

function formatDateTime(value?: string): string {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleString('en-KE', {
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export default function GroupActivityScreen() {
  const { t } = useI18n();
  const { role, type } = useWorkspace();
  // Mirrors backend requireGroupAuditAccess: creator or organizer member.
  const canView = type === 'contribution-group' && role === 'organizer';

  const logsQuery = useGroupAuditLogs(1, 50, canView);
  const verifyQuery = useGroupAuditVerification(canView);
  const [verifying, setVerifying] = React.useState(false);

  const logs = logsQuery.data?.logs || [];

  const handleVerify = async () => {
    if (verifying) return;
    try {
      await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    } catch {}
    setVerifying(true);
    try {
      const result = await verifyQuery.refetch();
      const data = result.data;
      if (data?.valid) {
        appAlert(
          t('auditVerifiedTitle'),
          t('auditVerifiedBody', { count: data?.totalEntries ?? 0 })
        );
      } else {
        appAlert(
          t('auditBrokenTitle'),
          t('auditBrokenBody', { seq: data?.brokenAtSequence ?? '?' })
        );
      }
    } finally {
      setVerifying(false);
    }
  };

  if (!canView) {
    return (
      <Screen>
        <ScreenHeader title={t('groupActivityTitle')} subtitle={t('groupActivitySub')} />
        <EmptyState
          icon="lock-closed-outline"
          title={t('organizersOnly')}
          description={t('auditOrganizerOnly')}
        />
      </Screen>
    );
  }

  return (
    <Screen>
      <ScreenHeader title={t('groupActivityTitle')} subtitle={t('groupActivitySub')} />
      <ScrollView
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={logsQuery.isRefetching}
            onRefresh={async () => { await logsQuery.refetch(); }}
            tintColor={colors.green}
          />
        }
      >
        {/* Integrity verification */}
        <Card style={styles.verifyCard}>
          <View style={{ flex: 1 }}>
            <Text style={styles.verifyTitle}>{t('verifyAuditChain')}</Text>
            <Text style={styles.verifySub}>
              {verifyQuery.data?.valid === false
                ? t('auditBrokenHint')
                : t('auditVerifyHint')}
            </Text>
          </View>
          <Pressable
            style={({ pressed }) => [styles.verifyBtn, pressed && styles.rowPressed]}
            onPress={handleVerify}
            disabled={verifying}
            accessibilityRole="button"
          >
            <Ionicons name="shield-checkmark-outline" size={16} color={colors.white} />
            <Text style={styles.verifyBtnText}>{verifying ? '…' : t('verifyAuditChain')}</Text>
          </Pressable>
        </Card>

        {logsQuery.isLoading ? (
          <>
            <Card><LoadingSkeleton width="100%" height={72} /></Card>
            <Card><LoadingSkeleton width="100%" height={72} /></Card>
          </>
        ) : logs.length === 0 ? (
          <EmptyState
            icon="document-text-outline"
            title={t('noActivityTitle')}
            description={t('noActivityDesc')}
          />
        ) : (
          <View style={styles.listCard}>
            {logs.map((log, idx) => (
              <View key={log._id || idx}>
                <View style={styles.logRow}>
                  <View style={styles.logIcon}>
                    <Ionicons name="ellipse" size={8} color={colors.green} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.logAction}>{humanizeAction(log.action)}</Text>
                    <Text style={styles.logMeta} numberOfLines={1}>
                      {actorName(log)}
                      {log.resourceType ? ` · ${humanizeAction(log.resourceType)}` : ''}
                      {formatDateTime(log.createdAt) ? ` · ${formatDateTime(log.createdAt)}` : ''}
                    </Text>
                  </View>
                </View>
                {idx < logs.length - 1 && <View style={styles.divider} />}
              </View>
            ))}
          </View>
        )}
      </ScrollView>
    </Screen>
  );
}

const styles = themedSheet((c: ThemeTokens) => StyleSheet.create({
  content: { gap: 16, paddingBottom: 36 },
  verifyCard: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  verifyTitle: { color: c.ink, fontSize: 15, fontWeight: '800' },
  verifySub: { color: c.muted, fontSize: 12, marginTop: 2 },
  verifyBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: c.green,
    borderRadius: 12,
    paddingVertical: 10,
    paddingHorizontal: 14,
  },
  verifyBtnText: { color: c.white, fontSize: 13, fontWeight: '800' },
  rowPressed: { opacity: 0.85 },
  listCard: {
    backgroundColor: c.white,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: c.line,
    overflow: 'hidden',
  },
  logRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 13,
    paddingHorizontal: 16,
    minHeight: 56,
  },
  logIcon: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: c.mint,
    alignItems: 'center',
    justifyContent: 'center',
  },
  logAction: { color: c.ink, fontSize: 14, fontWeight: '800' },
  logMeta: { color: c.muted, fontSize: 12, marginTop: 2 },
  divider: { height: 1, backgroundColor: c.line, marginLeft: 56 },
}));
